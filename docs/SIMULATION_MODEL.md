# What the simulation computes

The simulation is a **reduced-order engineering model**, not CFD. It is built from the deck's sizing equations and standard jet laws, so it runs in real time in a browser and on a free server. Every constant lives in one place for calibration once CFD and bench data exist.

| Part | File | What it does |
|---|---|---|
| Design constants | `web/js/core/constants.js` | Geometry, aero, targets, control thresholds (mirrored in `firmware/.../config.h`) |
| Fan + motor | `web/js/core/physics.js` | Tip speed, pressure rise, jet velocity, flow, power, momentum, noise estimate |
| Room air speed | `web/js/core/airflow-field.js` | Wall-jet model of the circulation; 25-point grid metrics |
| Controller | `web/js/core/controller.js` | Speed control, zone steering, safety interlocks (ported 1:1 to `Controller.cpp`) |
| Virtual ESP32 | `web/js/core/simulated-device.js` | Plant dynamics, sensors with noise, fault injection, protocol |

## 1. Fan and motor (deck slides 7, 11, 13)

```
U   = π·D·n/60                     tip speed            (D = 0.23 m)
Δp  = ψ·½ρU²                       pressure rise        (ψ = 0.9)
V   = √(2Δp / (Kρ)) = U·√(ψ/K)     slit exit velocity   (K = 3 clean)
Q   = V·gap·L                      primary flow         (L = 1.78 m)
P   = ½ρ·K·A·V³ / η                DC power             (η = 0.33)
P_w = P / 0.9                      wall power
M   = ρ·Q·V                        jet momentum
```
Check at 1500 rpm and a 4 mm gap: V ≈ 9.9 m/s, Q ≈ 0.070 m³/s, P ≈ 38 W DC / 42 W wall, M ≈ 0.84 N, close to the deck's 10 m/s, 0.071 m³/s, 39 / 43 W and 0.85 N.

**Filter loading** raises the loss factor: `K = 3 + 6·load²`. At a fixed rpm a backward-curved impeller then delivers less air and draws *less* power (P ∝ K^-½). The controller therefore runs **constant-airflow compensation**: it estimates K from measured power (`K = K₀·(P_expected/P_measured)²`) and raises rpm by √(K/K₀), capped at 1.27×. Current then rises. The deck's 1.3× current trip, plus a "compensation saturated" trip, catches a blocked intake.

**Thermal:** `C·dT/dt = 0.2·P_dc − (T − T_room)/R_th`, with C = 250 J/K and R_th = 3.2 K/W (≈ 54 °C steady at the design point). "Block motor cooling" multiplies R_th by 2.4 and adds 20 W of friction heat.

**Vibration (RMS velocity):** `0.35·(n/1500)² + 5.5·imbalance·(n/1500)²` mm/s; a loose mount multiplies it by 2.6, adds 1.2 mm/s and tilts the housing by 2.2°.

**Noise:** jet mixing (∝ V⁸ trend) combined with the 11-blade pass tone (275 Hz at 1500 rpm), ~38 dB(A) at the design point. This is a placeholder until it is measured.

## 2. Room air speed (deck slide 8 circulation)

For each zone the jet centreline is built in the (r, z) plane:
1. Leaves the halo plate edge (r₀ = 0.38 m) along the ceiling.
2. Separates earlier when the vane deflects it down (dive angle ≈ 16°·0.3 + 1.6·deflection).
3. Runs down the wall, back across the floor, and rises slowly through the room to the intake.

Velocity decays as a wall jet, `u/V = 1.6·√(b/s)·√(r₀/(r₀+s))`, and spreads with half-width 0.03 + 0.09·s. Turning losses: 18 % at the corner, with lower return flows.
Bulk recirculation is set by **jet momentum flux**: `u_bulk = 0.85·√(M / (ρ·W·H))`. Half of it is shared room-wide and half is sector-local, so a throttled zone leaves its sector calmer. The same momentum argument gives ≈ 0.9 m/s mean for the 1200 mm reference fan (≈ 15 N), which matches typical ceiling-fan data.

The conventional fan is modelled as a downward column (blade sweep 1.2 m, BEE delivery and power for steps 1–5) that spreads with distance, runs out across the floor and rises at the walls.

**Grid metrics** use the deck test plan: 25 points (5 × 5 cell centres) at 0.1 / 0.6 / 1.1 m, giving mean, fraction ≥ 0.2 m/s, coefficient of variation, max, draft fraction (> 0.8 m/s) and an approximate ASHRAE 55 cooling effect.

**Typical results (design point, 4 mm gap, vanes at 8°):** mean ≈ 0.24 m/s at 1.1 m, 96 % of points ≥ 0.2 m/s, CV ≈ 0.12. That is very even, but the mean sits below the 0.30 m/s target, which is exactly the open risk on the Assumptions slide. Raising speed or using the 5 mm shim raises it; the measurements decide.

## 3. Calibrating against real data

1. Run the CFD (k-ω SST, 60° periodic sector) or measure the 25-point grid.
2. Adjust `CAL` in `airflow-field.js` (`CORE`, `SPREAD`, `BULK`, `TURN_LOSS`) until the Compare tab matches.
3. Replace `K_CLEAN` and `ETA_OVERALL` with the manometer and wattmeter results, in **both** `constants.js` and `config.h`.
4. Re-run `npm test` to confirm every safety scenario still trips correctly.
