// Aero-electrical sizing equations (port of web/js/core/physics.js)
#pragma once
#include <math.h>
#include "config.h"

namespace phys {
inline float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
inline float tipSpeed(float rpm) { return (float)M_PI * IMPELLER_DIA * rpm / 60.0f; }
inline float jetVelocity(float rpm, float K = K_CLEAN) { return rpm <= 0 ? 0 : tipSpeed(rpm) * sqrtf(PSI / K); }
inline float slitArea(float gap = SLIT_GAP_M) { return gap * SLIT_LEN; }
inline float airPower(float rpm, float K = K_CLEAN, float gap = SLIT_GAP_M) {
  float V = jetVelocity(rpm, K);
  return 0.5f * RHO * K * slitArea(gap) * V * V * V;
}
inline float dcPower(float rpm, float K = K_CLEAN, float gap = SLIT_GAP_M) { return airPower(rpm, K, gap) / ETA_OVERALL; }
inline float wallPower(float dcW, bool running) { return dcW / PSU_EFF + (running ? 0 : STANDBY_W); }
inline float rpmForSpeed(float pct) { return pct <= 0 ? 0 : fminf(RPM_MAX, RPM_MIN + RPM_PER_PCT * pct); }
inline float nominalCurrent(float rpm, float gap = SLIT_GAP_M) { return dcPower(rpm, K_CLEAN, gap) / BUS_V_NOMINAL; }
inline float estimateK(float rpm, float measuredDcW, float gap = SLIT_GAP_M) {
  if (rpm < 300 || measuredDcW < 1) return K_CLEAN;
  float r = dcPower(rpm, K_CLEAN, gap) / measuredDcW;
  return K_CLEAN * r * r;
}
inline float filterFromK(float K) { return sqrtf(fmaxf(0, K - K_CLEAN) / 6.0f); }
inline float noiseEstimate(float rpm, float V) {
  if (rpm < 50) return 22;
  float jet = 37 + 80 * log10f(fmaxf(V, 0.5f) / 10) / 1.6f;
  float bpf = 31 + 50 * log10f(fmaxf(rpm, 100.0f) / 1500);
  return 10 * log10f(powf(10, jet / 10) + powf(10, bpf / 10) + powf(10, 2.2f));
}
}  // namespace phys
