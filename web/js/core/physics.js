/**
 * AeroHalo aero-electrical model (pre-build sizing equations from the deck).
 *
 *   Impeller tip speed        U   = pi * D * n / 60
 *   Impeller pressure rise    dp  = psi * 0.5 * rho * U^2
 *   Jet exit speed            V   = sqrt(2 dp / (K rho)) = U * sqrt(psi / K)
 *   Primary flow              Q   = V * gap * L_slit
 *   Electrical power (DC)     P   = 0.5 * rho * K * A * V^3 / eta
 *   Jet momentum              M   = rho * Q * V
 *
 * Design point check: 1500 rpm, 4 mm gap, K = 3  ->  V ~ 9.9 m/s,
 * Q ~ 0.071 m3/s, P ~ 39 W DC (43 W at the wall), M ~ 0.85 N.  (matches deck)
 */
import { AIR, AERO, GEOMETRY, CONTROL } from './constants.js';

export const tipSpeed = (rpm) => Math.PI * GEOMETRY.IMPELLER_DIA * rpm / 60;

export const pressureRise = (rpm) => AERO.PSI * 0.5 * AIR.RHO * tipSpeed(rpm) ** 2;

export const jetVelocity = (rpm, K = AERO.K_CLEAN) =>
  rpm <= 0 ? 0 : tipSpeed(rpm) * Math.sqrt(AERO.PSI / K);

export const slitArea = (gap = GEOMETRY.SLIT_GAP_DEFAULT) => gap * GEOMETRY.SLIT_OPEN_LENGTH;

export const primaryFlow = (rpm, K, gap) => jetVelocity(rpm, K) * slitArea(gap);

/** Aerodynamic (air) power in W. */
export const airPower = (rpm, K = AERO.K_CLEAN, gap = GEOMETRY.SLIT_GAP_DEFAULT) => {
  const V = jetVelocity(rpm, K);
  return 0.5 * AIR.RHO * K * slitArea(gap) * V ** 3;
};

/** DC bus electrical power in W. */
export const dcPower = (rpm, K = AERO.K_CLEAN, gap = GEOMETRY.SLIT_GAP_DEFAULT) =>
  airPower(rpm, K, gap) / AERO.ETA_OVERALL + AERO.ELECTRONICS_W;

export const wallPower = (dcW, running = true) =>
  dcW / AERO.PSU_EFF + (running ? 0 : AERO.STANDBY_W);

export const jetMomentum = (rpm, K, gap) => {
  const V = jetVelocity(rpm, K);
  return AIR.RHO * V * slitArea(gap) * V;
};

/** Power needed to hit a given jet speed (deck chart: power vs slit velocity). */
export const powerForVelocity = (V, gap, K = AERO.K_CLEAN) =>
  0.5 * AIR.RHO * K * slitArea(gap) * V ** 3 / AERO.ETA_OVERALL;

/** Requested speed % -> base rpm (before compensation / derating). */
export const rpmForSpeed = (pct) =>
  pct <= 0 ? 0 : Math.min(CONTROL.RPM_MAX, CONTROL.RPM_MIN + CONTROL.RPM_PER_PCT * pct);

/** Nominal (clean filter) DC current at a given rpm. */
export const nominalCurrent = (rpm, gap) => dcPower(rpm, AERO.K_CLEAN, gap) / AERO.BUS_V;

/**
 * Invert the power model to estimate the loss factor K from measured power.
 * At fixed rpm, P is proportional to K^-0.5, so K = K0 * (P_expected / P_measured)^2.
 */
export const estimateK = (rpm, measuredDcW, gap) => {
  if (rpm < 300 || measuredDcW < 1) return AERO.K_CLEAN;
  const expected = dcPower(rpm, AERO.K_CLEAN, gap);
  return AERO.K_CLEAN * (expected / measuredDcW) ** 2;
};

/** Filter loading 0..1 -> loss factor K (sim ground truth). */
export const lossFactorFromFilter = (load) => AERO.K_CLEAN + 6 * load * load;
export const filterFromLossFactor = (K) => Math.sqrt(Math.max(0, K - AERO.K_CLEAN) / 6);

/**
 * Sound pressure estimate at 1 m (dB(A)): jet mixing noise (~V^8 law, as 80 log V)
 * combined with impeller blade-pass tone. Pre-build estimate, to be measured.
 */
export const noiseEstimate = (rpm, V) => {
  if (rpm < 50) return 22; // room background
  const jet = 37 + 80 * Math.log10(Math.max(V, 0.5) / 10) / 1.6;
  const bpf = 31 + 50 * Math.log10(Math.max(rpm, 100) / 1500);
  const bg = 22;
  const sum = 10 ** (jet / 10) + 10 ** (bpf / 10) + 10 ** (bg / 10);
  return 10 * Math.log10(sum);
};

/** Blade-pass frequency, Hz */
export const bladePassHz = (rpm) => rpm / 60 * GEOMETRY.IMPELLER_BLADES;

/** Reference BLDC fan electrical + delivery, interpolated on speed 0..5 (float). */
export function referenceFan(step, steps) {
  if (step <= 0) return { w: 0, q: 0 };
  const s = Math.min(steps.length, Math.max(1, step));
  const i = Math.floor(s) - 1;
  const f = s - Math.floor(s);
  const a = steps[i];
  const b = steps[Math.min(steps.length - 1, i + 1)];
  return { w: a.w + (b.w - a.w) * f, q: a.q + (b.q - a.q) * f };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
