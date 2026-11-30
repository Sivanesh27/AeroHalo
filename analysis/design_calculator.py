"""
AeroHalo design calculator
--------------------------
Reproduces the pre-build sizing numbers on the TECHgium deck (slides 7, 11, 13)
from first principles, and sweeps speed and slit gap. Same equations as
web/js/core/physics.js and firmware Physics.h.

    python analysis/design_calculator.py            # tables
    python analysis/design_calculator.py --plot     # also saves analysis/out/power_vs_velocity.png
"""
import argparse
import math
import os

RHO = 1.2            # kg/m3
D_IMP = 0.23         # m
PSI = 0.9            # pressure coefficient
K = 3.0              # loss factor x jet dynamic pressure
ETA = 0.33           # impeller x motor x driver
PSU = 0.90
L_SLIT = 1.78        # m open length (6 ribs x 16 mm removed)
GAPS = (0.003, 0.004, 0.005)
BLADES = 11


def tip_speed(rpm):
    return math.pi * D_IMP * rpm / 60


def jet_velocity(rpm, k=K):
    return tip_speed(rpm) * math.sqrt(PSI / k)


def dc_power_from_v(v, gap, k=K):
    return 0.5 * RHO * k * gap * L_SLIT * v ** 3 / ETA


def design_point(rpm=1500, gap=0.004):
    v = jet_velocity(rpm)
    q = v * gap * L_SLIT
    p = dc_power_from_v(v, gap)
    return {
        "rpm": rpm, "gap_mm": gap * 1000,
        "tip_speed_ms": tip_speed(rpm),
        "pressure_rise_Pa": PSI * 0.5 * RHO * tip_speed(rpm) ** 2,
        "jet_ms": v, "flow_m3s": q, "flow_m3min": q * 60,
        "momentum_N": RHO * q * v,
        "dc_W": p, "wall_W": p / PSU, "current_A": p / 24,
        "running_Hz": rpm / 60, "blade_pass_Hz": rpm / 60 * BLADES,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plot", action="store_true")
    args = ap.parse_args()

    d = design_point()
    print("AeroHalo design point (deck: 10 m/s, 0.071 m3/s, 0.85 N, 39 W DC / 43 W wall)")
    for k, v in d.items():
        print(f"  {k:18s} {v:10.3f}")

    print("\nSpeed sweep (4 mm gap)")
    print(f"  {'speed%':>6} {'rpm':>6} {'V m/s':>7} {'Q m3/min':>9} {'DC W':>7} {'wall W':>7}")
    for pct in (25, 50, 75, 90, 100):
        rpm = min(1900, 600 + 12 * pct)
        v = jet_velocity(rpm)
        p = dc_power_from_v(v, 0.004)
        print(f"  {pct:6d} {rpm:6.0f} {v:7.2f} {v * 0.004 * L_SLIT * 60:9.2f} {p:7.1f} {p / PSU:7.1f}")

    print("\nVelocity at the 45 W wall-power limit, per gap")
    for g in GAPS:
        v = (45 * PSU * ETA / (0.5 * RHO * K * g * L_SLIT)) ** (1 / 3)
        print(f"  {g * 1000:.0f} mm gap: V = {v:5.2f} m/s")

    if args.plot:
        try:
            import matplotlib.pyplot as plt
        except ImportError:
            print("\nmatplotlib not installed: pip install matplotlib")
            return
        os.makedirs(os.path.join(os.path.dirname(__file__), "out"), exist_ok=True)
        vs = [4 + i * 0.05 for i in range(241)]
        fig, ax = plt.subplots(figsize=(7, 4))
        for g, c in zip(GAPS, ("tab:green", "tab:blue", "tab:orange")):
            ax.plot(vs, [dc_power_from_v(v, g) for v in vs], color=c, label=f"{g * 1000:.0f} mm gap")
        ax.axhline(45, color="red", ls="--", label="AeroHalo limit 45 W")
        ax.axhspan(28, 35, color="green", alpha=0.15, label="BLDC fan 28-35 W")
        ax.plot([10], [d["dc_W"]], "ko")
        ax.annotate(f"design point 10 m/s, {d['dc_W']:.0f} W", (10, d["dc_W"]), (10.4, d["dc_W"] - 12))
        ax.set_ylim(0, 100); ax.set_xlim(4, 16)
        ax.set_xlabel("Slit exit velocity (m/s)"); ax.set_ylabel("Electrical power (W)")
        ax.legend(); ax.grid(alpha=0.3)
        out = os.path.join(os.path.dirname(__file__), "out", "power_vs_velocity.png")
        fig.tight_layout(); fig.savefig(out, dpi=150)
        print(f"\nSaved {out}")


if __name__ == "__main__":
    main()
