# AeroHalo hardware build guide

This guide takes you from parts to a working alpha prototype that plugs straight into the web app. The electronics are low-voltage (24 V / 5 V / 3.3 V); **mains only touches the enclosed, earthed 24 V power supply.** Have someone qualified check the mains side.

---

## 1. Parts list (≈ Rs 20,000, deck slide 12)

| # | Part | Notes | Rs |
|---|---|---|---|
| 1 | Printed shells: halo plate Ø760, lower shell Ø600 × 130, plenum with 24 guide vanes | PETG or ASA, 3–4 perimeters, 30 % gyroid; ASA near the motor (creep risk) | 6,000 |
| 2 | Printed impeller Ø230, 11 backward-curved blades, shrouded | PETG, balance it (section 5) | 1,200 |
| 3 | 24 V BLDC outrunner, 80–100 W class | with hall sensors preferred | 2,200 |
| 4 | BLDC driver with PWM speed input + FG/tacho output + enable | e.g. ZS-X11H or similar 6–60 V driver | 1,200 |
| 5 | 24 V 5 A enclosed PSU | earthed metal case, IEC inlet with fuse | 1,100 |
| 6 | 6 × MG90S metal-gear micro servos | zone vanes | 1,320 |
| 7 | ESP32-DevKitC (WROOM-32, 4 MB) | Wi-Fi + Bluetooth | 650 |
| 8 | SHT31 module, INA219 module (R100 shunt), MPU6050 module, 10 kΩ NTC (B 3950), HLK-LD2450 24 GHz radar | 5 sensors | 1,790 |
| 9 | 3 A blade fuse + holder, 100 °C thermal cut-off (in series with motor supply), IRLZ44N logic MOSFET (or a 5 V relay module) | protection | 450 |
| 10 | Washable pre-filter mat, perforated grille (≤ 9.4 mm holes) | intake | 400 |
| 11 | Steel bracket, M8 anchor + nut, steel safety cable rated ≥ 25 kg (5 × weight) | mount | 1,300 |
| 12 | WS2812 24-LED ring, 5 V 3 A buck converter, wire, JST/XT30 connectors, screws, heat-set inserts | wiring | 700 |

Tools: 3D printer, soldering iron, multimeter, USB cable, calipers, scale. Test instruments (thermal anemometer, sound-level meter, true-RMS wattmeter) are separate from the BOM.

---

## 2. Wiring

### Power tree
```
230 V AC ── IEC inlet (fuse, earth) ── 24 V 5 A PSU (enclosed)
                                          │
                       ┌──────────────────┼────────────────────────┐
                       │                  │                        │
                   3 A fuse          5 V 3 A buck             ESP32 VIN (via
                       │              │      │                 the 5 V buck)
              INA219 VIN+ → VIN−      servos  LED ring
                       │
            MOSFET / relay (GPIO26) ── thermal cut-off ── BLDC driver V+ ── motor
```
All grounds are common: PSU −, buck GND, ESP32 GND, driver GND, sensor GND.

### ESP32 pin map (matches `firmware/aerohalo_esp32/config.h`)

| ESP32 | Connects to | Notes |
|---|---|---|
| 3V3 / GND | all sensor VCC / GND | SHT31, INA219, MPU6050 run on 3.3 V |
| GPIO21 SDA, GPIO22 SCL | SHT31 (0x44), INA219 (0x40), MPU6050 (0x68) | one I²C bus; keep wires < 30 cm, twist SDA/SCL with GND |
| GPIO25 | driver PWM / speed input | 20 kHz. If the driver needs 5 V logic, use an NPN level shifter and set `MOTOR_PWM_INVERT 1` |
| GPIO35 | driver FG / tacho out | input-only pin: add a **10 kΩ pull-up to 3.3 V**. Set `TACH_PULSES_PER_REV` |
| GPIO27 | driver EN / STOP | HIGH = run |
| GPIO26 | MOSFET gate (100 Ω series, 100 kΩ to GND) | HIGH = 24 V to driver. Firmware cuts it on every stop-fault |
| GPIO34 | NTC divider midpoint | 10 kΩ from 3.3 V to GPIO34, NTC from GPIO34 to GND. Glue the NTC to the motor stator with thermal epoxy |
| GPIO16 RX ← LD2450 TX, GPIO17 TX → LD2450 RX | radar UART | 256000 baud, radar on 5 V |
| GPIO13, 18, 19, 23, 32, 33 | servo signal Z1…Z6 | servos powered from the 5 V buck, **not** from the ESP32 |
| GPIO4 | WS2812 DIN through 330 Ω | 1000 µF across the ring's 5 V |
| GPIO15 | active buzzer (optional) | |
| GPIO0 (BOOT) | setup button | hold 5 s = Wi-Fi setup portal |

### Where the sensors go
- **MPU6050:** screwed rigidly to the motor mount plate, not the shell, so it feels imbalance.
- **INA219:** in series with the motor supply after the fuse, so it measures motor current only.
- **SHT31:** in the intake path behind the grille, away from the motor (it measures room air).
- **LD2450:** on the halo-plate rim, tilted 45° down toward the room. Set `RADAR_YAW_DEG` to the direction it faces (0° = zone 1 = +X). Calibrate in section 6.
- **NTC:** on the motor stator.

---

## 3. Mechanical build (deck slide 10 sequence)

1. **Print** the shells, plenum and impeller. Keep the slit lip smooth: sand to 400 grit and fill layer lines, because the lip finish affects whistle.
2. **Post-process and balance the impeller.** Mount it on the motor shaft on a knife-edge or spin it slowly; add small adhesive weights opposite the heavy side until it stops anywhere. Target: housing vibration ≤ 2 mm/s (the dashboard shows it live).
3. **Fit motor, plenum, vanes.** Use heat-set inserts. ASA or a metal spacer between motor and printed parts limits creep.
4. **Wire sensors and servos.** Check that each vane moves freely across −35° (closing the slit) to +40° (deflecting down) and does not touch the impeller.
5. **Close the shell and mount.** M8 anchor into the slab, steel bracket, then clip the **separate steel safety cable** to a second anchor. Pull-test the bracket at 5 × weight (≈ 25 kg) before hanging the unit.
6. **Slit gap:** fit the 4 mm shims (3 / 5 mm for tests) and set `SLIT_GAP_M` in `config.h` to match.

---

## 4. Firmware

### Arduino IDE 2
1. Boards Manager: add `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json` and install **esp32 by Espressif 2.0.17**.
2. Library Manager: install WiFiManager (tzapu) 2.0.17, ArduinoJson 7.x, WebSockets (Markus Sattler) 2.6.x, **NimBLE-Arduino 1.4.x** (not 2.x), Adafruit SHT31, Adafruit INA219, Adafruit MPU6050, ESP32Servo 3.x, Adafruit NeoPixel.
3. Open `firmware/aerohalo_esp32/aerohalo_esp32.ino`. Board: *ESP32 Dev Module*. **Partition scheme: "Huge APP (3MB No OTA)"**, because Wi-Fi + BLE + TLS do not fit the default partition.
4. In `config.h` set `DEFAULT_SERVER_URL` to your Render URL. Leave `ALLOW_MISSING_SENSORS 1` for bring-up.
5. Upload, then open Serial Monitor at 115200.

### PlatformIO
`cd firmware && pio run -t upload && pio device monitor` (versions are pinned in `platformio.ini`).

### First boot
The serial monitor prints:
```
Device ID : AH-1A2B3C
Pairing key: k7m2q9xa
[wifi] no saved network: join the hotspot "AeroHalo-Setup-2B3C" from any phone to set it up
[ble] advertising as "AeroHalo-2B3C"
```
1. With any phone, join the **AeroHalo-Setup-XXXX** Wi-Fi, and the setup page opens. Pick your Wi-Fi (home, college, phone hotspot, any network) and check the server URL. The page also shows the Device ID and key.
2. The fan reboots onto that network and dials out to the relay. Nothing needs configuring on the router.
3. To change networks later, hold **BOOT for 5 s** (or type `setup` in the serial monitor).

---

## 5. Bring-up order (bench, before mounting)

| Step | Do | Expect in the app |
|---|---|---|
| 1 | Bare ESP32, USB only | Connect → Cloud with ID/key, or Bluetooth → dashboard shows **HARDWARE** with modelled values (`mock` lists the missing sensors) |
| 2 | Add SHT31 | real room temperature; auto speed follows it |
| 3 | Add INA219, MPU6050, NTC | real current, vibration, motor temperature |
| 4 | Driver + motor, **no impeller**, 24 V via the MOSFET | set Manual 30 %, rpm follows. Measure the rpm at 100 % duty and enter it as `MOTOR_RPM_FULL`. Check `TACH_PULSES_PER_REV` so the app's rpm matches a tachometer |
| 5 | Servos | Dashboard → zone ring → move each zone; fix direction with `SERVO_DIR`, centring with `SERVO_TRIM` |
| 6 | Radar | walk around; people appear in the Live room; tune `RADAR_*` (section 6) |
| 7 | Balanced impeller, shell closed | vibration ≤ 2 mm/s at 1500 rpm, power ≈ 40 W |
| 8 | Set `ALLOW_MISSING_SENSORS 0`, re-flash | unplugging any safety sensor now gives **SAFE STOP** (amber) |

USB bench commands (Serial Monitor, newline): `{"t":"cmd","c":"power","on":true}`, `{"t":"cmd","c":"speed","v":75}`, `tel` (print one telemetry frame), `setup`.

---

## 6. Calibration

- **Motor map:** `MOTOR_RPM_FULL` (rpm at 100 % duty) and `MOTOR_KI` (raise it if rpm lags the command).
- **Loss factor and efficiency:** at 1500 rpm with a clean filter, measure static pressure (manometer) and wall power. Update `K_CLEAN` and `ETA_OVERALL` in **both** `config.h` and `web/js/core/constants.js`.
- **Vibration baseline:** press *Calibrate mount* in the dashboard after mounting.
- **Radar:** stand under each zone in turn. If the app shows you in the wrong zone, adjust `RADAR_YAW_DEG`; if the distance is off, adjust `RADAR_TILT_DEG`.

---

## 7. Safety tests (deck slides 10–11), recorded in the Test bench tab

| Test | How | Pass |
|---|---|---|
| Finger contact | IEC test finger (12.5 mm) at the grille and slit | cannot reach moving parts |
| Blocked intake | cover the grille with card | `INTAKE_BLOCKED` within ~2 s, fan slows to 40 % |
| Imbalance | stick a 2 g weight on one blade | `VIBRATION_HIGH` stop |
| Loose mount | loosen the bracket nut a turn (safety cable attached!) | `LOOSE_MOUNT` stop |
| Overheating | 2 h soak; then heat the NTC with a hot-air gun | derate at 70 °C, stop at 85 °C; touchable surfaces ≤ 45 °C |
| Sensor loss | unplug the MPU6050 while running | `SAFE_STOP`, amber LED |
| Stall | hold the impeller with the shell open, at low speed, with gloves | `STALL` stop within 2 s |
| Electrical | insulation test on the mains side, earth continuity | per IEC 60335 guidance |
| Pull test | 5 × weight on bracket and halo plate | no deformation |

---

## 8. Switching the app from simulation to the prototype

Click the connection pill (top-right), then:
- **Cloud:** enter the server URL, Device ID and pairing key. Works from any phone or laptop on any network.
- **Bluetooth:** Chrome or Edge, choose `AeroHalo-XXXX`. No Wi-Fi needed.
- **Local Wi-Fi:** open `http://aerohalo.local` for the fan's own page, or run the app locally over http and enter the fan's IP.

The 3D view, dashboard, assistant and test bench then show the real fan. The Simulation lab hides itself, because hardware faults are real.

To test the hardware path before the prototype exists: `npm run virtual-device -- --server https://<your-render-url> --id AH-TEST01 --key test1234`.
