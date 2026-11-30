// =====================================================================
//  AeroHalo firmware configuration
//  Pins match docs/HARDWARE_BUILD_GUIDE.md. The CONTROL block mirrors
//  web/js/core/constants.js exactly (same numbers => same decisions as
//  the simulator).
// =====================================================================
#pragma once

#define FW_VERSION        "1.0.0"
#define PROTOCOL_VERSION  1

// ---------- Bring-up switches ----------
// 1 = run on a bare ESP32: any sensor that is not found is replaced by a
//     model (like the simulator) so you can test the app link first.
// 0 = real prototype: a missing/failed safety sensor causes a SAFE STOP.
#ifndef ALLOW_MISSING_SENSORS
#define ALLOW_MISSING_SENSORS  1
#endif

// Default cloud relay (can be changed in the Wi-Fi setup portal).
// The team's Render deployment (changeable in the fan's Wi-Fi setup portal)
#define DEFAULT_SERVER_URL "https://aerohalo-server.onrender.com"

#define ENABLE_BLE        1
#define ENABLE_CLOUD      1
#define ENABLE_LOCAL_WS   1

// ---------- Pins (ESP32-DevKitC / WROOM-32) ----------
#define PIN_I2C_SDA       21
#define PIN_I2C_SCL       22
#define PIN_MOTOR_PWM     25    // driver speed input (PWM)
#define PIN_MOTOR_TACH    35    // driver FG output (input-only pin, 10k pull-up to 3V3)
#define PIN_MOTOR_EN      27    // driver enable / stop
#define PIN_POWER_KILL    26    // logic MOSFET gate: HIGH = 24 V to driver
#define PIN_NTC           34    // ADC1, 10k NTC to GND, 10k to 3V3
#define PIN_RADAR_RX      16    // ESP32 RX  <- LD2450 TX
#define PIN_RADAR_TX      17    // ESP32 TX  -> LD2450 RX
#define PIN_LED_RING      4     // WS2812 data (330 ohm series)
#define PIN_BUZZER        15
#define PIN_SETUP_BUTTON  0     // BOOT button: hold 5 s = Wi-Fi setup portal
static const int PIN_SERVO[6] = {13, 18, 19, 23, 32, 33};

// ---------- Motor / driver ----------
#define MOTOR_PWM_FREQ    20000
#define MOTOR_PWM_BITS    10
#define MOTOR_PWM_INVERT  0       // set 1 if your driver's speed input is active-low
#define MOTOR_RPM_FULL    2400.0f // rpm at 100 % duty (measure once, see guide)
#define MOTOR_KI          0.00004f// tach closed-loop trim (duty per rpm-error per step)
#define TACH_PULSES_PER_REV 6     // FG pulses per mechanical revolution (check datasheet)

// ---------- Servos ----------
#define SERVO_CENTER_DEG  90      // servo angle at vane 0 deg (Coanda, along ceiling)
static const int   SERVO_TRIM[6] = {0, 0, 0, 0, 0, 0};    // per-zone mechanical trim (deg)
static const float SERVO_DIR[6]  = {1, 1, 1, 1, 1, 1};    // flip to -1 if a servo is mirrored

// ---------- Sensors ----------
#define INA_SHUNT_OHMS    0.1f    // 0.1 = module default (3.2 A range); 0.05 for 6.4 A
#define NTC_R_SERIES      10000.0f
#define NTC_R0            10000.0f
#define NTC_BETA          3950.0f
#define LED_COUNT         24

// LD2450 radar mounting (room coordinates in metres, origin under the unit)
#define RADAR_X_M         0.0f
#define RADAR_Y_M         0.0f
#define RADAR_YAW_DEG     0.0f    // boresight direction in the floor plane (0 = +X = zone 1)
#define RADAR_TILT_DEG    45.0f   // downward tilt (0 = wall-mounted, horizontal)
#define RADAR_TIMEOUT_MS  2000

// ---------- Aero model (deck sizing equations) ----------
#define RHO               1.2f
#define IMPELLER_DIA      0.23f
#define PSI               0.9f
#define K_CLEAN           3.0f
#define ETA_OVERALL       0.33f
#define ETA_MOTOR         0.80f
#define PSU_EFF           0.90f
#define BUS_V_NOMINAL     24.0f
#define STANDBY_W         0.6f
#define SLIT_LEN          1.78f
#define SLIT_GAP_M        0.004f  // set to the shim actually fitted (0.003 / 0.004 / 0.005)
#define ZONES             6

// ---------- CONTROL (mirror of constants.js) ----------
#define LOOP_MS               100
#define TELEMETRY_MS          200
#define BLE_TELEMETRY_MS      500
#define RPM_MIN               600.0f
#define RPM_PER_PCT           12.0f
#define RPM_MAX               1900.0f
#define RPM_RAMP_PER_S        250.0f
#define COMP_MAX              1.27f
#define K_EST_ALPHA           0.05f
#define I_BLOCK_RATIO         1.30f
#define I_BLOCK_HOLD_S        2.0f
#define I_BLOCK_K             5.5f
#define I_BLOCK_FALLBACK      0.40f
#define I_FILTER_WARN_RATIO   1.15f
#define I_FILTER_WARN_HOLD_S  10.0f
#define I_HARD_LIMIT_A        4.0f
#define T_DERATE_C            70.0f
#define T_DERATE_RELEASE_C    65.0f
#define T_STOP_C              85.0f
#define T_RESET_C             60.0f
#define DERATE_FACTOR         0.70f
#define VIB_WARN              2.8f
#define VIB_TRIP              4.5f
#define VIB_TRIP_HOLD_S       0.5f
#define VIB_LOOSE             7.0f
#define TILT_LOOSE_DEG        1.5f
#define STALL_RPM             100.0f
#define STALL_HOLD_S          2.0f
#define SENSOR_FAIL_COUNT     3
#define VANE_MIN              -35.0f
#define VANE_MAX              40.0f
#define VANE_DEFAULT          8.0f
#define VANE_AVOID            -25.0f
#define VANE_FOCUS            25.0f
#define VANE_RATE_DEG_S       60.0f
#define AUTO_RH_BOOST_PER_PCT 0.3f
#define EMPTY_ROOM_ECO_S      600.0f
#define ECO_MAX_PCT           45.0f
#define SLEEP_PCT             35.0f
static const float AUTO_CURVE[][2] = {{22, 20}, {24, 30}, {26, 45}, {28, 60}, {30, 72}, {32, 75}};
#define AUTO_CURVE_N 6
