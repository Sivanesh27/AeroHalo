// AeroHalo controller: C++ port of web/js/core/controller.js.
// Keep the two files in step: same rules, same constants (config.h).
#pragma once
#include <Arduino.h>
#include "config.h"

enum Status : uint8_t { ST_OFF, ST_STARTING, ST_RUNNING, ST_DERATED, ST_REDUCED, ST_FAULT, ST_SAFE_STOP };
enum Mode : uint8_t { MODE_AUTO, MODE_MANUAL, MODE_ECO, MODE_SLEEP };
enum Steer : uint8_t { STEER_AVOID, STEER_FOCUS, STEER_OFF };

enum FaultBit : uint16_t {
  F_INTAKE_BLOCKED = 1 << 0, F_VIBRATION_HIGH = 1 << 1, F_LOOSE_MOUNT = 1 << 2, F_MOTOR_OVERTEMP = 1 << 3,
  F_SENSOR_FAIL = 1 << 4, F_STALL = 1 << 5, F_OVERCURRENT = 1 << 6,
};
enum WarnBit : uint8_t { W_FILTER_DIRTY = 1 << 0, W_MOTOR_HOT = 1 << 1, W_VIBRATION_ELEVATED = 1 << 2, W_NO_OCCUPANT = 1 << 3 };

struct Person { float x, y; };

struct SensorSnapshot {
  bool okSht, okIna, okMpu, okNtc, okTach, okRadar;
  float roomC, rh, busV, busA, motorC, vib, tilt, rpm;
  uint8_t nPeople;
  Person people[3];
};

struct Actuation {
  bool motorEnable;
  float rpmCmd;
  float vanes[ZONES];
  uint32_t ledColor;   // 0xRRGGBB
  const char* ledMode; // off | solid | blink | breathe | pulse | dim | rainbow
};

struct Settings {
  bool power = false;
  Mode mode = MODE_AUTO;
  int speed = 60;
  Steer steer = STEER_AVOID;
  bool zoneManual[ZONES] = {false, false, false, false, false, false};
  float zoneAngle[ZONES] = {0, 0, 0, 0, 0, 0};
};

typedef void (*EventFn)(const char* lvl, const char* code, const char* msg);

class Controller {
 public:
  Settings s;
  Status status = ST_OFF;
  uint16_t faults = 0;
  uint8_t warns = 0;
  float rpmCmd = 0, rpmRamp = 0, kEst = K_CLEAN;
  float vanes[ZONES];
  bool occupied[ZONES] = {false};
  float lastSpeedPct = 0, lastMotorC = 25;
  float identify = 0;
  bool hasTiltBaseline = false;
  float tiltBaseline = 0;
  Actuation out;

  void begin(EventFn ev);
  // returns true on success; err gets a short message
  bool command(const char* c, float v, int i, bool hasA, float a, const char* str, String& err);
  const Actuation& step(const SensorSnapshot& sn, float dt);
  bool isLatched() const;

  // estimates reported in telemetry
  float jet(float rpm) const;
  float flow(float rpm) const;
  int filterPct() const;

  static const char* statusName(Status s);
  static const char* modeName(Mode m);
  static const char* steerName(Steer s);

 private:
  EventFn onEvent = nullptr;
  struct { float iBlock, iWarn, vib, stall, empty, start; } T = {0, 0, 0, 0, 0, 0};
  uint8_t failSht = 0, failIna = 0, failMpu = 0, failNtc = 0;
  bool derated = false, reduced = false;
  void raise(uint16_t bit, const char* code, const char* msg);
  void warn(uint8_t bit, bool on, const char* code, const char* title);
  float speedRequest(const SensorSnapshot& sn);
  void clearTimers();
};
