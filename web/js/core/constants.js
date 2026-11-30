/**
 * AeroHalo design constants.
 * ---------------------------------------------------------------
 * Every number here comes from the TECHgium presentation deck
 * (Technical Description + Assumptions slides). The firmware file
 * firmware/aerohalo_esp32/config.h mirrors the CONTROL section 1:1,
 * so the simulator and the real ESP32 make identical decisions.
 *
 * Pure ES module: no browser or Node APIs, so it runs in both.
 */

export const FIRMWARE_VERSION = '1.0.0';
export const PROTOCOL_VERSION = 1;

/* ---------- Air / geometry ---------- */
export const AIR = {
  RHO: 1.2,                 // kg/m3, standard indoor air
};

export const GEOMETRY = {
  HOUSING_DIA: 0.60,        // m
  HOUSING_DEPTH: 0.13,      // m
  HALO_DIA: 0.76,           // m, Coanda halo plate
  IMPELLER_DIA: 0.23,       // m
  IMPELLER_BLADES: 11,
  GUIDE_VANES: 24,
  SLIT_OPEN_LENGTH: 1.78,   // m, after six 16 mm ribs
  SLIT_GAP_DEFAULT: 0.004,  // m (shims: 3, 4, 5 mm)
  SLIT_GAPS: [0.003, 0.004, 0.005],
  ZONES: 6,
  GRILLE_HOLE_MM: 9.4,
  TEST_FINGER_MM: 12.5,
  LIP_ANGLE_DEG: 16,
  MASS_KG: 4.8,
};

/* ---------- Aero / electrical model ---------- */
export const AERO = {
  PSI: 0.9,                 // impeller pressure coefficient
  K_CLEAN: 3.0,             // total loss factor x jet dynamic pressure (clean filter)
  ETA_OVERALL: 0.33,        // impeller x motor x driver
  ETA_MOTOR: 0.80,          // share of losses that heat the motor
  PSU_EFF: 0.90,            // 24 V supply efficiency
  BUS_V: 24.0,
  STANDBY_W: 0.6,           // ESP32 + sensors when fan is off
  ELECTRONICS_W: 0.0,       // included in ETA_OVERALL estimate (keeps deck numbers)
};

/* ---------- Room / comfort ---------- */
export const ROOM = {
  W: 3.0, D: 3.0, H: 2.7,   // m, test room
  OCCUPIED_HEIGHTS: [0.1, 0.6, 1.1],
  GRID_N: 5,                // 5 x 5 = 25 points
  COMFORT_MIN: 0.2,         // m/s ASHRAE 55 elevated air speed
  COMFORT_MAX: 0.8,
};

/* ---------- Targets (Validation slide) ---------- */
export const TARGETS = {
  MEAN_SPEED_MIN: 0.30,     // m/s at 1.1 m
  FRACTION_ABOVE_0_2: 0.80,
  CV_MAX: 0.6,
  NOISE_MAX_DBA: 45,
  POWER_MAX_W: 45,
  VIBRATION_MAX_MMS: 2.0,
  TOUCH_TEMP_MAX_C: 45,
  MASS_MAX_KG: 5.0,
  DEPTH_MAX_MM: 150,
};

/* ---------- Reference fan: 1200 mm 5-star BLDC ---------- */
export const REFERENCE_FAN = {
  NAME: '1200 mm 5-star BLDC ceiling fan',
  SWEEP: 1.2,
  // speed steps 1..5: input power (W) and air delivery (m3/min), typical BEE data
  STEPS: [
    { w: 6,  q: 90 },
    { w: 10, q: 130 },
    { w: 16, q: 165 },
    { w: 23, q: 195 },
    { w: 32, q: 230 },
  ],
};

/* ---------- CONTROL (mirrored in firmware config.h) ---------- */
export const CONTROL = {
  LOOP_MS: 100,             // ESP32 fuses sensors every 100 ms
  TELEMETRY_MS: 200,        // 5 Hz to cloud / Wi-Fi clients
  BLE_TELEMETRY_MS: 500,    // 2 Hz over Bluetooth

  RPM_MIN: 600,             // at speed 1 %
  RPM_PER_PCT: 12,          // 75 % -> 1500 rpm design point
  RPM_MAX: 1900,            // hard cap (impeller / noise)
  RPM_RAMP_PER_S: 250,      // soft start / soft stop

  COMP_MAX: 1.27,           // constant-airflow compensation ceiling
  K_EST_ALPHA: 0.05,        // low-pass for loss-factor estimate

  // Blocked intake (deck: current > 1.3x nominal for 2 s -> ramp down)
  I_BLOCK_RATIO: 1.30,
  I_BLOCK_HOLD_S: 2.0,
  I_BLOCK_K: 5.5,           // or: loss factor beyond what compensation can hold
  I_BLOCK_FALLBACK: 0.40,   // run at 40 % of requested speed afterwards
  I_FILTER_WARN_RATIO: 1.15,
  I_FILTER_WARN_HOLD_S: 10.0,
  I_HARD_LIMIT_A: 4.0,      // electronic over-current -> stop

  // Motor temperature (deck: 70 C derate / 85 C stop)
  T_DERATE_C: 70,
  T_DERATE_RELEASE_C: 65,
  T_STOP_C: 85,
  T_RESET_C: 60,
  DERATE_FACTOR: 0.70,

  // Vibration (RMS velocity, mm/s; ISO 10816 class I boundaries)
  VIB_WARN: 2.8,
  VIB_TRIP: 4.5,
  VIB_TRIP_HOLD_S: 0.5,
  VIB_LOOSE: 7.0,
  TILT_LOOSE_DEG: 1.5,      // housing tilt change vs calibrated baseline

  // Stall
  STALL_RPM: 100,
  STALL_HOLD_S: 2.0,

  // Sensor failure: consecutive failed reads before safe stop
  SENSOR_FAIL_COUNT: 3,

  // Zone vanes
  VANE_MIN: -35,            // negative = flap closes over slit (throttle, "slow")
  VANE_MAX: 40,             // positive = jet deflected downward
  VANE_DEFAULT: 8,          // gentle Coanda ceiling jet
  VANE_AVOID: -25,          // draft-free: throttle the zone above a person
  VANE_FOCUS: 25,           // focus: aim the zone down toward a person
  VANE_RATE_DEG_S: 60,

  // Auto mode: room temperature -> speed %
  AUTO_CURVE: [[22, 20], [24, 30], [26, 45], [28, 60], [30, 72], [32, 75]], // auto never exceeds the 1500 rpm design point
  AUTO_RH_BOOST_PER_PCT: 0.3, // + speed % per % RH above 60
  EMPTY_ROOM_ECO_S: 600,      // no occupant 10 min -> eco
  ECO_MAX_PCT: 45,
  SLEEP_PCT: 35,
};

/* Zone i centre azimuth (deg, top view, from +X toward +Y) */
export const zoneCenterDeg = (i) => i * 60;

/* Fault and warning catalogue: shared wording for UI, assistant and firmware. */
export const FAULTS = {
  INTAKE_BLOCKED: { level: 'fault', action: 'ramp-down', title: 'Intake blocked',
    plain: 'Something is blocking the air intake or the filter is clogged. The fan slowed itself down.' },
  VIBRATION_HIGH: { level: 'fault', action: 'stop', title: 'High vibration',
    plain: 'The impeller is shaking too much (imbalance). The fan stopped itself to stay safe.' },
  LOOSE_MOUNT: { level: 'fault', action: 'stop', title: 'Loose mounting',
    plain: 'The unit moved on its ceiling mount. It stopped; the steel safety cable holds it.' },
  MOTOR_OVERTEMP: { level: 'fault', action: 'stop', title: 'Motor over-temperature',
    plain: 'The motor reached 85 C, so the fan shut down until it cools.' },
  SENSOR_FAIL: { level: 'fault', action: 'safe-stop', title: 'Sensor failure',
    plain: 'A safety sensor stopped responding. The fan does a safe stop (amber light) rather than run blind.' },
  STALL: { level: 'fault', action: 'stop', title: 'Motor stall',
    plain: 'The motor is powered but not turning. Power was cut to protect it.' },
  OVERCURRENT: { level: 'fault', action: 'stop', title: 'Over-current',
    plain: 'The motor drew far too much current (electrical fault). Power was cut.' },
};

export const WARNINGS = {
  FILTER_DIRTY: { title: 'Clean the filter soon', plain: 'Motor current is creeping up; the pre-filter is loading with dust.' },
  MOTOR_HOT: { title: 'Motor warm - derated', plain: 'Motor above 70 C, so speed is reduced to 70 % to cool it.' },
  VIBRATION_ELEVATED: { title: 'Vibration elevated', plain: 'Vibration is above normal. Check impeller balance.' },
  NO_OCCUPANT: { title: 'Room empty - eco', plain: 'Nobody detected for 10 minutes, running in eco.' },
};

export const STATUS = {
  OFF: 'OFF',
  STARTING: 'STARTING',
  RUNNING: 'RUNNING',
  DERATED: 'DERATED',
  REDUCED: 'REDUCED',     // intake-blocked ramp-down
  FAULT: 'FAULT',
  SAFE_STOP: 'SAFE_STOP',
};

export const LED_COLORS = {
  OFF: '#000000',
  STARTING: '#e8f4ff',
  RUNNING: '#22d3ee',
  DERATED: '#facc15',
  REDUCED: '#fb923c',
  FAULT: '#ef4444',
  SAFE_STOP: '#f59e0b',
  IDENTIFY: '#a855f7',
};
