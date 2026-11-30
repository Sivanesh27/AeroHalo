# AeroHalo device protocol (v1)

One JSON message format is used on **every** link: the in-browser simulation, the cloud relay, local Wi-Fi, Bluetooth LE and USB serial. Both the simulator (`web/js/core/simulated-device.js`) and the firmware (`firmware/aerohalo_esp32/Protocol.cpp`) implement it, so the web app cannot tell them apart.

## Transports

| Link | Endpoint | Framing |
|---|---|---|
| Cloud relay (device side) | `wss://<server>/ws/device?id=AH-XXXXXX&key=<pairing key>` | one JSON object per WebSocket text frame |
| Cloud relay (app side) | `wss://<server>/ws/client`, then send `{"t":"sub","id":"AH-XXXXXX","key":"…"}` | same |
| Local Wi-Fi | `ws://aerohalo.local:81/` (or the fan's IP) | same |
| Bluetooth LE | Nordic UART Service `6e400001-…`; write to RX `6e400002-…`, notifications on TX `6e400003-…` | newline-delimited JSON, chunked to the MTU |
| USB serial | 115200 baud | one JSON object per line |

### Relay rules
- A device ID is bound to the key it first connects with (until the server restarts). A client with a different key gets `{"t":"error"}`.
- The relay forwards messages without interpreting them. It sends `{"t":"device","id":…,"online":true|false}` when the fan connects or drops.
- On subscribe it replies `{"t":"sub-ok","id":…,"online":bool}` and replays the last `hello` and `tel`.

## Device → app

### `hello`
```json
{"t":"hello","id":"AH-1A2B3C","fw":"1.0.0","proto":1,"sim":false,"transport":"cloud",
 "caps":{"zones":6,"sim":false,"gap":false},"mock":""}
```
`mock` lists sensors replaced by models when the firmware runs with `ALLOW_MISSING_SENSORS 1`.

### `tel`: telemetry, 5 Hz (2 Hz over Bluetooth)
| Field | Unit | Meaning |
|---|---|---|
| `status` | – | `OFF` `STARTING` `RUNNING` `DERATED` `REDUCED` `FAULT` `SAFE_STOP` |
| `mode` / `steer` | – | `auto/manual/eco/sleep`; `avoid/focus/off` |
| `power`, `speedSet` | bool, % | user power switch; speed request after mode logic |
| `rpm`, `rpmCmd` | rpm | measured (tacho) / commanded impeller speed |
| `jet`, `flow`, `gap` | m/s, m³/s, mm | estimated slit velocity and primary flow (from rpm and estimated loss factor) |
| `busV`, `busA`, `dcW`, `wallW` | V, A, W | INA219; wall power = DC / 0.9 |
| `motorC`, `roomC`, `rh` | °C, °C, % | NTC, SHT31 |
| `vib`, `tilt` | mm/s RMS, deg | MPU6050 |
| `vanes[6]`, `vanesManual[6]`, `occ[6]` | deg, deg/null, bool | vane angles (− = throttle, + = aim down), manual overrides, radar occupancy per zone |
| `people[]` | m | radar targets `{x,y}` in room coordinates (origin under the unit, zone 1 = +x) |
| `kEst`, `filterPct` | –, % | estimated loss factor and filter loading |
| `noise` | dB(A) | estimate at 1 m |
| `led` | – | `{"color":"#22d3ee","mode":"solid|blink|breathe|pulse|dim|rainbow|off"}` |
| `faults[]`, `warns[]` | – | see below |
| `sensors` | – | `{"sht":true,"ina":true,"mpu":true,"ntc":true,"tach":true,"radar":true}` |
| `sim`, `simState` | – | simulator only |

Missing readings are sent as `null`.

### `evt`
```json
{"t":"evt","id":"AH-1A2B3C","lvl":"fault","code":"VIBRATION_HIGH","msg":"High vibration: …","ts":123456}
```

### `ack`
```json
{"t":"ack","id":7,"c":"speed","ok":true}
{"t":"ack","id":8,"c":"reset","ok":false,"err":"Motor still hot (78 C). Wait until below 60 C."}
```

## App → device

All commands: `{"t":"cmd","id":<number>,"c":"<name>", …args}`. The device answers every command with an `ack` carrying the same `id`.

| `c` | Args | Effect |
|---|---|---|
| `power` | `on: bool` | switch on/off (refused while a stop-fault is latched) |
| `mode` | `v: "auto"|"manual"|"eco"|"sleep"` | operating mode |
| `speed` | `v: 0..100` | manual speed (switches to manual) |
| `steer` | `v: "avoid"|"focus"|"off"` | zone steering policy when a person is under a zone |
| `zone` | `i: 0..5`, `a: -35..40` or `null` | manual vane angle for one zone, `null` = automatic |
| `zonesAuto` | – | all zones automatic |
| `reset` | – | clear latched faults (refused if the motor is still above 60 °C) |
| `calibrate` | – | re-capture the mount tilt baseline |
| `identify` | – | flash the LED ring for 3 s |
| `sim` | `k`, `v` | simulator only (fault injection); hardware replies `ok:false` |

Other messages: `{"t":"hello?"}` → device replies `hello`; `{"t":"ping"}` → `{"t":"pong"}`.

## Fault and warning codes

| Code | Trigger (mirrors deck slide 8) | Action |
|---|---|---|
| `INTAKE_BLOCKED` | current > 1.3× nominal for 2 s, or loss factor beyond what compensation can hold | ramp down to 40 % (`REDUCED`) |
| `VIBRATION_HIGH` | vibration > 4.5 mm/s for 0.5 s | stop |
| `LOOSE_MOUNT` | vibration > 7 mm/s or tilt change > 1.5° | stop |
| `MOTOR_OVERTEMP` | motor ≥ 85 °C | stop until < 60 °C and reset |
| `SENSOR_FAIL` | SHT31 / INA219 / MPU6050 / NTC missing 3 reads in a row | safe stop, amber LED |
| `STALL` | commanded > 400 rpm but measured < 100 rpm for 2 s | stop |
| `OVERCURRENT` | bus current > 4 A | stop |
| `FILTER_DIRTY` (warn) | current > 1.15× nominal for 10 s | message only |
| `MOTOR_HOT` (warn) | motor ≥ 70 °C | derate to 70 % until < 65 °C |
| `VIBRATION_ELEVATED` (warn) | vibration > 2.8 mm/s | message only |
| `NO_OCCUPANT` (warn) | auto mode, nobody for 10 min | eco (≤ 45 %) |
