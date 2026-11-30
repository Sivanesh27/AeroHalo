#include "Sensors.h"
#include <Wire.h>
#include <Adafruit_SHT31.h>
#include <Adafruit_INA219.h>
#include <Adafruit_MPU6050.h>
#include "Physics.h"

Sensors sensors;

enum { S_SHT, S_INA, S_MPU, S_NTC, S_TACH, S_RADAR };

static Adafruit_SHT31 sht;
static Adafruit_INA219 ina;
static Adafruit_MPU6050 mpu;

// ---- shared values written by the sensor task ----
static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
static volatile float vRoomC = NAN, vRh = NAN, vBusV = NAN, vBusA = NAN, vVib = 0, vTilt = 0;
static volatile bool vOkSht = false, vOkIna = false, vOkMpu = false;

// ---- tachometer ----
static volatile uint32_t tachCount = 0;
static void IRAM_ATTR onTach() { tachCount++; }
static float rpmFiltered = 0;
static uint32_t lastTachCount = 0, lastTachMs = 0;

// ---- radar (HLK-LD2450) ----
static uint8_t rbuf[30];
static int rlen = 0;
static Person radarPeople[3];
static uint8_t radarN = 0;
static uint32_t radarLastMs = 0;

static void sensorTask(void*) {
  const float fs = 500.0f, dt = 1.0f / fs;
  float hpX = 0, hpY = 0, hpZ = 0, lpX = 0, lpY = 0, lpZ = 9.81f;
  float velX = 0, velY = 0, velZ = 0, sumSq = 0;
  int n = 0, slow = 0;
  TickType_t last = xTaskGetTickCount();
  for (;;) {
    vTaskDelayUntil(&last, pdMS_TO_TICKS(2));
    // --- MPU6050 @ 500 Hz ---
    if (sensors.present[S_MPU]) {
      sensors_event_t a, g, t;
      bool ok = mpu.getEvent(&a, &g, &t);
      if (ok) {
        float ax = a.acceleration.x, ay = a.acceleration.y, az = a.acceleration.z;
        // gravity (low-pass) for tilt; high-pass for vibration
        lpX += 0.01f * (ax - lpX); lpY += 0.01f * (ay - lpY); lpZ += 0.01f * (az - lpZ);
        hpX = ax - lpX; hpY = ay - lpY; hpZ = az - lpZ;
        // leaky integration -> velocity (m/s), removes drift below ~2 Hz
        velX = 0.985f * velX + hpX * dt; velY = 0.985f * velY + hpY * dt; velZ = 0.985f * velZ + hpZ * dt;
        sumSq += velX * velX + velY * velY + velZ * velZ;
        if (++n >= 500) {  // 1 s window
          float rms = sqrtf(sumSq / n) * 1000.0f;  // mm/s
          float gnorm = sqrtf(lpX * lpX + lpY * lpY + lpZ * lpZ);
          float tilt = gnorm > 1 ? acosf(phys::clampf(fabsf(lpZ) / gnorm, 0, 1)) * 57.2958f : 0;
          portENTER_CRITICAL(&mux); vVib = rms; vTilt = tilt; vOkMpu = true; portEXIT_CRITICAL(&mux);
          sumSq = 0; n = 0;
        }
      } else { portENTER_CRITICAL(&mux); vOkMpu = false; portEXIT_CRITICAL(&mux); }
    }
    // --- slower sensors (shared I2C bus, so read here) ---
    if (++slow >= 50) {  // every 100 ms
      slow = 0;
      if (sensors.present[S_INA]) {
        Wire.beginTransmission(0x40);
        bool ok = Wire.endTransmission() == 0;               // the library cannot report a lost device
        float shunt_mV = ok ? ina.getShuntVoltage_mV() : NAN;
        float bus = ok ? ina.getBusVoltage_V() + shunt_mV / 1000.0f : NAN;
        portENTER_CRITICAL(&mux);
        vBusV = bus; vBusA = ok ? fmaxf(0, shunt_mV / 1000.0f / INA_SHUNT_OHMS) : NAN; vOkIna = ok;
        portEXIT_CRITICAL(&mux);
      }
      static int shtDiv = 0;
      if (sensors.present[S_SHT] && ++shtDiv >= 10) {  // 1 Hz (SHT31 read blocks ~15 ms)
        shtDiv = 0;
        float t = sht.readTemperature(), h = sht.readHumidity();
        portENTER_CRITICAL(&mux);
        vOkSht = !isnan(t) && !isnan(h);
        if (vOkSht) { vRoomC = t; vRh = h; }
        portEXIT_CRITICAL(&mux);
      }
    }
  }
}

void Sensors::begin() {
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL, 400000);
  present[S_SHT] = sht.begin(0x44);
  present[S_INA] = ina.begin();
  if (present[S_INA]) ina.setCalibration_32V_2A();  // PGA /8: +-320 mV shunt range
  present[S_MPU] = mpu.begin();
  if (present[S_MPU]) { mpu.setAccelerometerRange(MPU6050_RANGE_4_G); mpu.setFilterBandwidth(MPU6050_BAND_260_HZ); }
  analogSetPinAttenuation(PIN_NTC, ADC_11db);
  uint32_t mv = analogReadMilliVolts(PIN_NTC);
  present[S_NTC] = mv > 100 && mv < 3200;  // open or shorted NTC reads at the rails
  pinMode(PIN_MOTOR_TACH, INPUT);
  attachInterrupt(digitalPinToInterrupt(PIN_MOTOR_TACH), onTach, FALLING);
  present[S_TACH] = true;  // confirmed once the motor turns
  Serial2.begin(256000, SERIAL_8N1, PIN_RADAR_RX, PIN_RADAR_TX);
  present[S_RADAR] = false;  // set when the first frame arrives

  Serial.printf("[sensors] SHT31:%s INA219:%s MPU6050:%s NTC:%s\n", present[S_SHT] ? "ok" : "MISSING",
                present[S_INA] ? "ok" : "MISSING", present[S_MPU] ? "ok" : "MISSING", present[S_NTC] ? "ok" : "MISSING");
#if ALLOW_MISSING_SENSORS
  Serial.println("[sensors] ALLOW_MISSING_SENSORS=1: missing sensors are modelled (bench mode)");
#endif
  xTaskCreatePinnedToCore(sensorTask, "sensors", 4096, nullptr, 3, nullptr, 1);
}

void Sensors::pollRadar() {
  while (Serial2.available()) {
    uint8_t b = Serial2.read();
    // frame: AA FF 03 00 | 3 x 8 bytes | 55 CC
    static const uint8_t hdr[4] = {0xAA, 0xFF, 0x03, 0x00};
    if (rlen < 4) {
      if (b == hdr[rlen]) rbuf[rlen++] = b;
      else { rlen = (b == hdr[0]) ? 1 : 0; rbuf[0] = b; }
      continue;
    }
    rbuf[rlen++] = b;
    if (rlen < 30) continue;
    rlen = 0;
    if (rbuf[28] != 0x55 || rbuf[29] != 0xCC) continue;
    radarN = 0;
    for (int t = 0; t < 3; t++) {
      const uint8_t* p = rbuf + 4 + t * 8;
      uint16_t rx = p[0] | (p[1] << 8), ry = p[2] | (p[3] << 8);
      if (rx == 0 && ry == 0) continue;
      float x = (rx & 0x8000) ? (rx - 0x8000) : -(float)rx;   // mm, sign-magnitude
      float y = (ry & 0x8000) ? (ry - 0x8000) : -(float)ry;
      x /= 1000.0f; y /= 1000.0f;
      float yh = y * cosf(RADAR_TILT_DEG * DEG_TO_RAD);          // horizontal range
      float yaw = RADAR_YAW_DEG * DEG_TO_RAD;
      Person q;
      q.x = RADAR_X_M + yh * cosf(yaw) + x * sinf(yaw);
      q.y = RADAR_Y_M + yh * sinf(yaw) - x * cosf(yaw);
      radarPeople[radarN++] = q;
    }
    radarLastMs = millis();
    present[S_RADAR] = true;
  }
}

void Sensors::read(SensorSnapshot& sn, float rpmCmd, bool motorOn, float dt) {
  pollRadar();
  // ---- tach ----
  uint32_t now = millis();
  if (now - lastTachMs >= 100) {
    uint32_t c = tachCount;
    float rpm = (c - lastTachCount) * 60000.0f / (TACH_PULSES_PER_REV * (now - lastTachMs));
    lastTachCount = c; lastTachMs = now;
    rpmFiltered += 0.4f * (rpm - rpmFiltered);
  }
  // ---- shared values ----
  portENTER_CRITICAL(&mux);
  sn.roomC = vRoomC; sn.rh = vRh; sn.busV = vBusV; sn.busA = vBusA; sn.vib = vVib; sn.tilt = vTilt;
  sn.okSht = present[S_SHT] && vOkSht; sn.okIna = present[S_INA] && vOkIna; sn.okMpu = present[S_MPU] && vOkMpu;
  portEXIT_CRITICAL(&mux);
  // ---- NTC ----
  if (present[S_NTC]) {
    float mv = analogReadMilliVolts(PIN_NTC);
    bool ok = mv > 50 && mv < 3250;
    float r = NTC_R_SERIES * mv / fmaxf(1, 3300.0f - mv);
    sn.motorC = 1.0f / (1.0f / 298.15f + logf(r / NTC_R0) / NTC_BETA) - 273.15f;
    sn.okNtc = ok;
  } else sn.okNtc = false;
  sn.rpm = rpmFiltered;
  sn.okTach = true;
  sn.okRadar = present[S_RADAR] && (now - radarLastMs) < RADAR_TIMEOUT_MS;
  sn.nPeople = sn.okRadar ? radarN : 0;
  for (int i = 0; i < sn.nPeople; i++) sn.people[i] = radarPeople[i];

#if ALLOW_MISSING_SENSORS
  // ---- bench mode: model whatever is not fitted (same plant model as the simulator) ----
  modelRpm += (motorOn ? rpmCmd - modelRpm : -modelRpm) * (1 - expf(-dt / 0.6f));
  if (!present[S_TACH] || (rpmFiltered < 1 && rpmCmd > 0 && !present[S_INA])) sn.rpm = modelRpm;
  float dcW = sn.rpm > 20 ? phys::dcPower(sn.rpm) : 0;
  if (!present[S_INA]) { sn.busV = 24.0f; sn.busA = dcW / 24.0f; sn.okIna = true; }
  modelMotorC += dt * (dcW * (1 - ETA_MOTOR) - (modelMotorC - 28) / 3.2f) / 250.0f;
  if (!present[S_NTC]) { sn.motorC = modelMotorC; sn.okNtc = true; }
  if (!present[S_MPU]) { float w = sn.rpm / 1500; sn.vib = 0.35f * w * w; sn.tilt = 0.3f; sn.okMpu = true; }
  if (!present[S_SHT]) { sn.roomC = 29.5f; sn.rh = 60; sn.okSht = true; }
#else
  (void)rpmCmd; (void)motorOn; (void)dt;
#endif
}

String Sensors::mockList() const {
  String s;
#if ALLOW_MISSING_SENSORS
  const char* names[] = {"sht", "ina", "mpu", "ntc", "tach", "radar"};
  for (int i = 0; i < 4; i++) if (!present[i]) { if (s.length()) s += ","; s += names[i]; }
#endif
  return s;
}
