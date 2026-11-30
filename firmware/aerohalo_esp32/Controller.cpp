// AeroHalo controller - line-by-line port of web/js/core/controller.js
#include "Controller.h"
#include "Physics.h"

using phys::clampf;

static const uint32_t LED_OFF = 0x000000, LED_STARTING = 0xE8F4FF, LED_RUNNING = 0x22D3EE, LED_DERATED = 0xFACC15,
                      LED_REDUCED = 0xFB923C, LED_FAULT = 0xEF4444, LED_SAFE = 0xF59E0B, LED_IDENTIFY = 0xA855F7;
static const uint16_t STOP_FAULTS = F_VIBRATION_HIGH | F_LOOSE_MOUNT | F_MOTOR_OVERTEMP | F_STALL | F_OVERCURRENT;

static float wallDistance(float phi) {
  float c = fabsf(cosf(phi)), s = fabsf(sinf(phi));
  float a = c > 1e-6f ? 1.5f / c : 1e9f, b = s > 1e-6f ? 1.5f / s : 1e9f;
  return fminf(a, b);
}
static int zoneOfPoint(float x, float y) {
  float a = atan2f(y, x) * 180.0f / (float)M_PI;
  if (a < 0) a += 360;
  return ((int)lroundf(a / 60.0f)) % ZONES;
}

void Controller::begin(EventFn ev) {
  onEvent = ev;
  for (int i = 0; i < ZONES; i++) vanes[i] = VANE_DEFAULT;
}

void Controller::clearTimers() { T = {0, 0, 0, 0, 0, 0}; failSht = failIna = failMpu = failNtc = 0; }

bool Controller::isLatched() const { return (faults & (STOP_FAULTS | F_SENSOR_FAIL)) != 0; }

void Controller::raise(uint16_t bit, const char* code, const char* msg) {
  if (faults & bit) return;
  faults |= bit;
  if (onEvent) onEvent("fault", code, msg);
}
void Controller::warn(uint8_t bit, bool on, const char* code, const char* title) {
  if (on && !(warns & bit)) { warns |= bit; if (onEvent) onEvent("warn", code, title); }
  if (!on && (warns & bit)) warns &= ~bit;
}

bool Controller::command(const char* c, float v, int i, bool hasA, float a, const char* str, String& err) {
  if (!strcmp(c, "power")) {
    bool on = v > 0.5f;
    if (on && isLatched()) { err = "Clear faults first (reset)"; return false; }
    s.power = on;
    if (onEvent) onEvent("info", on ? "POWER_ON" : "POWER_OFF", on ? "Fan switched on" : "Fan switched off");
    return true;
  }
  if (!strcmp(c, "mode")) {
    if (!strcmp(str, "auto")) s.mode = MODE_AUTO; else if (!strcmp(str, "manual")) s.mode = MODE_MANUAL;
    else if (!strcmp(str, "eco")) s.mode = MODE_ECO; else if (!strcmp(str, "sleep")) s.mode = MODE_SLEEP;
    else { err = "bad mode"; return false; }
    return true;
  }
  if (!strcmp(c, "speed")) { s.speed = (int)clampf(roundf(v), 0, 100); s.mode = MODE_MANUAL; return true; }
  if (!strcmp(c, "steer")) {
    if (!strcmp(str, "avoid")) s.steer = STEER_AVOID; else if (!strcmp(str, "focus")) s.steer = STEER_FOCUS;
    else if (!strcmp(str, "off")) s.steer = STEER_OFF; else { err = "bad steer"; return false; }
    return true;
  }
  if (!strcmp(c, "zone")) {
    if (i < 0 || i >= ZONES) { err = "bad zone"; return false; }
    s.zoneManual[i] = hasA;
    if (hasA) s.zoneAngle[i] = clampf(a, VANE_MIN, VANE_MAX);
    return true;
  }
  if (!strcmp(c, "zonesAuto")) { for (int k = 0; k < ZONES; k++) s.zoneManual[k] = false; return true; }
  if (!strcmp(c, "reset")) {
    if ((faults & F_MOTOR_OVERTEMP) && lastMotorC > T_RESET_C) {
      err = String("Motor still hot (") + String(lastMotorC, 0) + " C). Wait until below 60 C.";
      return false;
    }
    faults = 0; warns = 0; clearTimers();
    reduced = derated = false;
    status = s.power ? ST_STARTING : ST_OFF;
    if (onEvent) onEvent("info", "RESET", "Faults cleared");
    return true;
  }
  if (!strcmp(c, "calibrate")) { hasTiltBaseline = false; if (onEvent) onEvent("info", "CALIBRATE", "Mount tilt baseline re-captured"); return true; }
  if (!strcmp(c, "identify")) { identify = 3; return true; }
  err = "unsupported";
  return false;
}

float Controller::speedRequest(const SensorSnapshot& sn) {
  if (s.mode == MODE_MANUAL) return s.speed;
  if (s.mode == MODE_SLEEP) return SLEEP_PCT;
  float pct = AUTO_CURVE[0][1];
  float t = sn.roomC;
  for (int i = 0; i < AUTO_CURVE_N - 1; i++) {
    float t0 = AUTO_CURVE[i][0], p0 = AUTO_CURVE[i][1], t1 = AUTO_CURVE[i + 1][0], p1 = AUTO_CURVE[i + 1][1];
    if (t >= t0 && t <= t1) pct = p0 + (p1 - p0) * (t - t0) / (t1 - t0);
    else if (t > t1) pct = p1;
  }
  pct += fmaxf(0, sn.rh - 60) * AUTO_RH_BOOST_PER_PCT;
  if (s.mode == MODE_ECO || (warns & W_NO_OCCUPANT)) pct = fminf(pct, ECO_MAX_PCT);
  return clampf(roundf(pct), 0, 100);
}

const Actuation& Controller::step(const SensorSnapshot& snIn, float dt) {
  SensorSnapshot sn = snIn;
  if (!sn.okSht) { sn.roomC = 28; sn.rh = 55; }  // same fallback as the simulator
  lastMotorC = sn.motorC;

  // 1. sensor health
  failSht = sn.okSht ? 0 : failSht + 1; failIna = sn.okIna ? 0 : failIna + 1;
  failMpu = sn.okMpu ? 0 : failMpu + 1; failNtc = sn.okNtc ? 0 : failNtc + 1;
  const char* lost = failSht >= SENSOR_FAIL_COUNT ? "SHT31" : failIna >= SENSOR_FAIL_COUNT ? "INA219"
                   : failMpu >= SENSOR_FAIL_COUNT ? "MPU6050" : failNtc >= SENSOR_FAIL_COUNT ? "NTC" : nullptr;
  if (lost && !(faults & F_SENSOR_FAIL)) {
    raise(F_SENSOR_FAIL, "SENSOR_FAIL", "Sensor failure: a safety sensor stopped responding. Safe stop.");
    if (onEvent) onEvent("fault", "SENSOR_LOST", (String("Sensor not responding: ") + lost).c_str());
  }
  bool running = rpmRamp > 0 && s.power;

  // 2. tilt baseline
  if (sn.okMpu && !hasTiltBaseline) { tiltBaseline = sn.tilt; hasTiltBaseline = true; }

  // 3. motor temperature
  if (sn.okNtc) {
    if (sn.motorC >= T_STOP_C) raise(F_MOTOR_OVERTEMP, "MOTOR_OVERTEMP", "Motor over-temperature: reached 85 C, fan shut down until it cools.");
    if (!derated && sn.motorC >= T_DERATE_C) { derated = true; warn(W_MOTOR_HOT, true, "MOTOR_HOT", "Motor warm - derated"); }
    if (derated && sn.motorC <= T_DERATE_RELEASE_C) { derated = false; warn(W_MOTOR_HOT, false, "MOTOR_HOT", ""); }
  }

  // 4. vibration + loose mount
  if (sn.okMpu) {
    warn(W_VIBRATION_ELEVATED, running && sn.vib > VIB_WARN, "VIBRATION_ELEVATED", "Vibration elevated");
    T.vib = sn.vib > VIB_TRIP ? T.vib + dt : 0;
    float tiltDelta = hasTiltBaseline ? fabsf(sn.tilt - tiltBaseline) : 0;
    if (sn.vib > VIB_LOOSE || tiltDelta > TILT_LOOSE_DEG) raise(F_LOOSE_MOUNT, "LOOSE_MOUNT", "Loose mounting: the unit moved on its mount. Stopped; safety cable holds it.");
    else if (T.vib >= VIB_TRIP_HOLD_S) raise(F_VIBRATION_HIGH, "VIBRATION_HIGH", "High vibration: impeller imbalance. Fan stopped.");
  }

  // 5. electrical
  float baseRpm = phys::rpmForSpeed(lastSpeedPct);
  if (sn.okIna) {
    if (sn.busA > I_HARD_LIMIT_A) raise(F_OVERCURRENT, "OVERCURRENT", "Over-current: electrical fault, power cut.");
    if (running && sn.rpm > 400 && status != ST_STARTING) {
      float k = phys::estimateK(sn.rpm, sn.busV * sn.busA);
      kEst += K_EST_ALPHA * (clampf(k, 2, 20) - kEst);
    }
    float iNom = baseRpm > 0 ? phys::nominalCurrent(baseRpm) : 0;
    float ratio = iNom > 0.05f ? sn.busA / iNom : 0;
    bool steady = running && sn.rpm > 400 && status != ST_STARTING && fabsf(rpmRamp - rpmCmd) < 30;
    bool blocked = ratio > I_BLOCK_RATIO || kEst > I_BLOCK_K;
    T.iBlock = (steady && blocked) ? T.iBlock + dt : 0;
    T.iWarn = (steady && ratio > I_FILTER_WARN_RATIO) ? T.iWarn + dt : fmaxf(0, T.iWarn - dt);
    if (T.iBlock >= I_BLOCK_HOLD_S && !(faults & F_INTAKE_BLOCKED)) {
      raise(F_INTAKE_BLOCKED, "INTAKE_BLOCKED", "Intake blocked: filter clogged or intake covered. Fan slowed itself down.");
      reduced = true;
    }
    if (T.iWarn >= I_FILTER_WARN_HOLD_S) warn(W_FILTER_DIRTY, true, "FILTER_DIRTY", "Clean the filter soon");
  }
  if (sn.okTach) {
    T.stall = (running && rpmRamp > 400 && sn.rpm < STALL_RPM) ? T.stall + dt : 0;
    if (T.stall >= STALL_HOLD_S) raise(F_STALL, "STALL", "Motor stall: powered but not turning. Power cut.");
  }

  // 6. occupancy
  uint8_t nP = sn.okRadar ? sn.nPeople : 0;
  T.empty = nP == 0 ? T.empty + dt : 0;
  warn(W_NO_OCCUPANT, s.power && s.mode == MODE_AUTO && T.empty >= EMPTY_ROOM_ECO_S, "NO_OCCUPANT", "Room empty - eco");

  // 7. state machine
  bool latched = isLatched();
  float pct = speedRequest(sn);
  lastSpeedPct = pct;
  float target = 0;
  if (!s.power || pct <= 0) status = ST_OFF;
  else if (faults & F_SENSOR_FAIL) status = ST_SAFE_STOP;
  else if (latched) status = ST_FAULT;
  else {
    target = phys::rpmForSpeed(pct);
    if (!reduced) target *= clampf(sqrtf(kEst / K_CLEAN), 1, COMP_MAX);
    else target = phys::rpmForSpeed(pct * I_BLOCK_FALLBACK);
    if (derated) target *= DERATE_FACTOR;
    target = fminf(RPM_MAX, target);
    if (rpmRamp < 200 && status != ST_STARTING) { status = ST_STARTING; T.start = 0; }
    if (status == ST_STARTING) {
      T.start += dt;
      if (fabsf(rpmRamp - target) < 40 || T.start > 12) status = ST_RUNNING;
    } else status = reduced ? ST_REDUCED : derated ? ST_DERATED : ST_RUNNING;
  }
  rpmCmd = target;
  float maxStep = RPM_RAMP_PER_S * dt * ((target == 0 && latched) ? 3 : 1);
  rpmRamp += clampf(target - rpmRamp, -maxStep, maxStep);
  if (target == 0 && rpmRamp < 120) rpmRamp = 0;

  // 8. zone vanes
  for (int i = 0; i < ZONES; i++) occupied[i] = false;
  for (int k = 0; k < nP; k++) {
    float r = hypotf(sn.people[k].x, sn.people[k].y);
    if (r < 0.35f || r > wallDistance(atan2f(sn.people[k].y, sn.people[k].x)) + 0.1f) continue;
    occupied[zoneOfPoint(sn.people[k].x, sn.people[k].y)] = true;
  }
  for (int i = 0; i < ZONES; i++) {
    float a = VANE_DEFAULT;
    if (s.zoneManual[i]) a = s.zoneAngle[i];
    else if (occupied[i] && s.steer == STEER_AVOID) a = VANE_AVOID;
    else if (occupied[i] && s.steer == STEER_FOCUS) a = VANE_FOCUS;
    else if (s.mode == MODE_SLEEP) a = 0;
    float d = VANE_RATE_DEG_S * dt;
    vanes[i] += clampf(a - vanes[i], -d, d);
  }

  // 9. LED ring
  if (identify > 0) identify -= dt;
  uint32_t col; const char* mode;
  switch (status) {
    case ST_STARTING: col = LED_STARTING; mode = "breathe"; break;
    case ST_RUNNING: col = LED_RUNNING; mode = s.mode == MODE_SLEEP ? "dim" : "solid"; break;
    case ST_DERATED: col = LED_DERATED; mode = "solid"; break;
    case ST_REDUCED: col = LED_REDUCED; mode = "pulse"; break;
    case ST_FAULT: col = LED_FAULT; mode = "blink"; break;
    case ST_SAFE_STOP: col = LED_SAFE; mode = "solid"; break;
    default: col = LED_OFF; mode = "off";
  }
  if (identify > 0) { col = LED_IDENTIFY; mode = "rainbow"; }

  out.motorEnable = rpmRamp > 0 && !latched && !(faults & F_SENSOR_FAIL);
  out.rpmCmd = rpmRamp;
  for (int i = 0; i < ZONES; i++) out.vanes[i] = vanes[i];
  out.ledColor = col; out.ledMode = mode;
  return out;
}

float Controller::jet(float rpm) const { return phys::jetVelocity(rpm, kEst); }
float Controller::flow(float rpm) const { return jet(rpm) * SLIT_GAP_M * SLIT_LEN; }
int Controller::filterPct() const { return (int)lroundf(100 * clampf(phys::filterFromK(kEst), 0, 1)); }

const char* Controller::statusName(Status s) {
  static const char* n[] = {"OFF", "STARTING", "RUNNING", "DERATED", "REDUCED", "FAULT", "SAFE_STOP"};
  return n[s];
}
const char* Controller::modeName(Mode m) { static const char* n[] = {"auto", "manual", "eco", "sleep"}; return n[m]; }
const char* Controller::steerName(Steer s) { static const char* n[] = {"avoid", "focus", "off"}; return n[s]; }
