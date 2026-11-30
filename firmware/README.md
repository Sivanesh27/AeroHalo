# AeroHalo ESP32 firmware

Same control and safety logic as the web simulator (`Controller.cpp` is a port of `web/js/core/controller.js`) and the same JSON protocol (`docs/PROTOCOL.md`). The web app therefore switches from simulation to this hardware without changes.

| File | Role |
|---|---|
| `aerohalo_esp32.ino` | setup / main loop: 100 ms control step, telemetry, LED, setup button, USB-serial commands |
| `config.h` | pins, calibration, and the CONTROL constants (mirror of `constants.js`) |
| `Physics.h` | deck sizing equations (jet speed, power, loss-factor estimate) |
| `Controller.h/.cpp` | state machine, constant-airflow compensation, zone steering, all safety trips |
| `Sensors.h/.cpp` | SHT31, INA219, MPU6050 (500 Hz vibration task), NTC, tacho, LD2450 radar; bench-mode models |
| `Actuators.h/.cpp` | motor PWM + closed-loop trim, enable, MOSFET power kill, 6 servos, LED ring, buzzer |
| `Protocol.h/.cpp` | identity (ID + pairing key), command queue, JSON hello / telemetry / events / acks |
| `Network.h/.cpp` | WiFiManager captive-portal provisioning, cloud relay client (wss), local WebSocket :81, web page :80, mDNS |
| `BleLink.h/.cpp` | Bluetooth LE Nordic UART service |
| `LocalPage.h` | small offline control page at http://aerohalo.local |

## Build

**Arduino IDE 2:** ESP32 core **2.0.17**, board *ESP32 Dev Module*, partition **Huge APP (3MB No OTA)**. Libraries:

| Library | Version |
|---|---|
| WiFiManager (tzapu) | 2.0.17 |
| ArduinoJson | 7.x |
| WebSockets (Markus Sattler) | 2.6.x |
| NimBLE-Arduino | **1.4.x** (the 2.x API differs) |
| Adafruit SHT31, Adafruit INA219, Adafruit MPU6050, Adafruit NeoPixel | latest |
| ESP32Servo | 3.x |

**PlatformIO:** `pio run -t upload` (everything is pinned in `../platformio.ini`).

## Bench mode

`ALLOW_MISSING_SENSORS 1` (default) replaces any sensor that is not connected with the simulator's model, so a bare ESP32 already talks to the app. Set it to `0` for the real prototype: a missing or failed safety sensor then forces a SAFE STOP.

See `docs/HARDWARE_BUILD_GUIDE.md` for wiring, assembly, calibration and the safety test plan.
