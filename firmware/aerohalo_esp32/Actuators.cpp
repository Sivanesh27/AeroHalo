#include "Actuators.h"
#include <ESP32Servo.h>
#include <Adafruit_NeoPixel.h>
#include "Physics.h"

Actuators actuators;
static Servo servos[ZONES];
static Adafruit_NeoPixel ring(LED_COUNT, PIN_LED_RING, NEO_GRB + NEO_KHZ800);
static const int PWM_MAX = (1 << MOTOR_PWM_BITS) - 1;

#if ESP_ARDUINO_VERSION_MAJOR >= 3
static void pwmInit() { ledcAttach(PIN_MOTOR_PWM, MOTOR_PWM_FREQ, MOTOR_PWM_BITS); }
static void pwmWrite(int v) { ledcWrite(PIN_MOTOR_PWM, v); }
#else
static const int PWM_CH = 8;  // keep clear of the channels ESP32Servo allocates first
static void pwmInit() { ledcSetup(PWM_CH, MOTOR_PWM_FREQ, MOTOR_PWM_BITS); ledcAttachPin(PIN_MOTOR_PWM, PWM_CH); }
static void pwmWrite(int v) { ledcWrite(PWM_CH, v); }
#endif

void Actuators::begin() {
  pinMode(PIN_POWER_KILL, OUTPUT); digitalWrite(PIN_POWER_KILL, LOW);  // motor supply OFF at boot
  pinMode(PIN_MOTOR_EN, OUTPUT); digitalWrite(PIN_MOTOR_EN, LOW);
  pinMode(PIN_BUZZER, OUTPUT); digitalWrite(PIN_BUZZER, LOW);
  pwmInit();
  writeDuty(0);
  ESP32PWM::allocateTimer(1); ESP32PWM::allocateTimer(2);
  for (int i = 0; i < ZONES; i++) {
    servos[i].setPeriodHertz(50);
    servos[i].attach(PIN_SERVO[i], 500, 2400);
    servos[i].write(SERVO_CENTER_DEG + SERVO_TRIM[i] + (int)(VANE_DEFAULT * SERVO_DIR[i]));
  }
  ring.begin(); ring.setBrightness(90); ring.clear(); ring.show();
}

void Actuators::writeDuty(float d) {
  d = phys::clampf(d, 0, 1);
  int v = (int)(d * PWM_MAX);
  pwmWrite(MOTOR_PWM_INVERT ? PWM_MAX - v : v);
}

void Actuators::apply(const Actuation& a, float measuredRpm, float dt) {
  (void)dt;
  if (a.motorEnable && a.rpmCmd > 0) {
    digitalWrite(PIN_POWER_KILL, HIGH);
    digitalWrite(PIN_MOTOR_EN, HIGH);
    // feed-forward from the rpm/duty map + integral trim on the tachometer
    float ff = a.rpmCmd / MOTOR_RPM_FULL;
    if (measuredRpm > 50) duty += MOTOR_KI * (a.rpmCmd - measuredRpm);
    duty = phys::clampf(duty, -0.2f, 0.2f);
    writeDuty(ff + duty);
  } else {
    duty = 0;
    writeDuty(0);
    digitalWrite(PIN_MOTOR_EN, LOW);
    if (!a.motorEnable) digitalWrite(PIN_POWER_KILL, LOW);  // fault or off: cut 24 V to the driver
  }
  for (int i = 0; i < ZONES; i++) {
    int deg = SERVO_CENTER_DEG + SERVO_TRIM[i] + (int)lroundf(a.vanes[i] * SERVO_DIR[i]);
    servos[i].write(constrain(deg, 0, 180));
  }
  if (a.ledColor != ledColor && !strcmp(a.ledMode, "blink")) beep(150);
  ledColor = a.ledColor; ledMode = a.ledMode;
}

void Actuators::allOff() {
  writeDuty(0);
  digitalWrite(PIN_MOTOR_EN, LOW);
  digitalWrite(PIN_POWER_KILL, LOW);
}

void Actuators::beep(int ms) { digitalWrite(PIN_BUZZER, HIGH); beepUntil = millis() + ms; }

void Actuators::renderLed(uint32_t ms) {
  if (beepUntil && (int32_t)(ms - beepUntil) >= 0) { digitalWrite(PIN_BUZZER, LOW); beepUntil = 0; }
  float k = 1;
  const char* m = ledMode;
  if (!strcmp(m, "off")) k = 0;
  else if (!strcmp(m, "blink")) k = (ms / 250) % 2 ? 1 : 0.08f;
  else if (!strcmp(m, "breathe") || !strcmp(m, "pulse")) k = 0.45f + 0.55f * (0.5f + 0.5f * sinf(ms / 1000.0f * 3));
  else if (!strcmp(m, "dim")) k = 0.25f;
  for (int i = 0; i < LED_COUNT; i++) {
    uint32_t c;
    if (!strcmp(m, "rainbow")) c = ring.gamma32(ring.ColorHSV((uint16_t)(ms * 40 + i * 65536 / LED_COUNT)));
    else {
      uint8_t r = ((ledColor >> 16) & 0xFF) * k, g = ((ledColor >> 8) & 0xFF) * k, b = (ledColor & 0xFF) * k;
      c = ring.Color(r, g, b);
    }
    ring.setPixelColor(i, c);
  }
  ring.show();
}
