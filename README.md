# AeroHalo – Intelligent Bladeless Ceiling Airflow System

**Live app:** https://aerohalo-server.onrender.com · health: https://aerohalo-server.onrender.com/api/health

**TECHgium 10th Edition · PID TG0900717 · Sri Ramakrishna Engineering College, Coimbatore**

A ceiling air mover with **no reachable moving parts**. A shrouded centrifugal impeller pushes air out of a 4 mm annular slit split into **6 steerable zones**. The jet hugs the ceiling (Coanda effect), entrains room air and circulates the whole room. An ESP32 with **5 sensors** controls speed and zones, and shuts the fan down on blocked intake, imbalance, loose mounting, overheating, stall or sensor loss.

This repository contains the full POC software:

| | What | Where |
|---|---|---|
| 🌐 | **Web app**: guided 3D "How it works" tour, live 3D room with airflow, dashboard, fault injection, comparison with a 5-star BLDC fan, test bench, AI assistant, hardware guide | `web/` |
| 🧠 | **Simulation core**: deck sizing equations, room airflow model, the exact control and safety logic of the firmware, a virtual ESP32 | `web/js/core/` |
| ☁️ | **Server**: relay so the fan can be controlled from any device on any network, shared demo device, assistant API (trained model, or the local Mistral-7B LLM), health check | `server/` |
| 🤖 | **Trained assistant model**: intent classifier trained on AeroHalo questions; 91 % accuracy on unseen questions, ~180 KB, runs on the free server and offline in the browser | `training/` |
| 🔌 | **ESP32 firmware**: same controller and protocol; Wi-Fi captive-portal setup, cloud, local Wi-Fi, Bluetooth, USB serial | `firmware/` |
| 📚 | Docs: hardware build guide, protocol, simulation model, deployment | `docs/` |
| 🧮 | Design calculator (reproduces deck numbers) | `analysis/` |
| ✅ | Tests: 20 safety/control scenarios, assistant-model quality checks, 11 end-to-end relay checks | `tests/` |

## Quick start (local)

Requires Node.js 18+.

```bash
npm install        # server dependencies
npm start          # → http://localhost:8080
npm test           # safety scenarios + end-to-end relay test
```

Open http://localhost:8080. The app starts in **Simulation**; press **Play** on the "How it works" tab for the guided tour.

## Simulation ⇄ hardware: one click

```
            ┌──────────── same JSON protocol (docs/PROTOCOL.md) ────────────┐
 Web app ── DeviceLink ─┬─ Simulation (virtual ESP32 in the browser)
                        ├─ Cloud ──── server relay ──── ESP32 on any Wi-Fi, anywhere
                        ├─ Bluetooth ─────────────────── ESP32 (no network)
                        └─ Local Wi-Fi ───────────────── ESP32 (same network)
```
The simulator and the firmware run the **same controller** (`controller.js` ⇄ `Controller.cpp`) with the **same constants** (`constants.js` ⇄ `config.h`). When the prototype is built:

1. Flash `firmware/aerohalo_esp32` ([guide](docs/HARDWARE_BUILD_GUIDE.md)).
2. Join the **AeroHalo-Setup-XXXX** hotspot from any phone and pick any Wi-Fi network.
3. In the app, click the connection pill → **Cloud** (Device ID + pairing key from the serial monitor) or **Bluetooth**.

Nothing else changes. To rehearse this before the hardware exists: `npm run virtual-device -- --id AH-TEST01 --key test1234`, then Connect → Cloud.

## Hosting (GitHub → Render + Vercel + UptimeRobot)

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). In short: push to GitHub; **Render** → New Blueprint (uses `render.yaml`); **Vercel** → root directory `web` and set `web/app-config.js` → `serverUrl`; **UptimeRobot** → monitor `https://<render-url>/api/health` every 5 min.

## The assistant: trained model + optional LLM

- **Trained model (default, works everywhere).** `npm run train` trains a TF-IDF + softmax-regression intent classifier on ~680 hand-written AeroHalo questions (augmented to ~9,000) plus the knowledge base, with hyper-parameters chosen by grouped cross-validation. It scores **91 % on a fresh set of unseen questions**; see [training/assistant/REPORT.md](training/assistant/REPORT.md). It picks the topic, then answers from the project facts and the live fan telemetry ("why did it slow down?" is answered from the actual fault).
- **Local LLM (optional).** `llm/LLM.gguf` is Mistral-7B-Instruct v0.2. Run `npm run llm`, then `LLM_API_URL=http://127.0.0.1:8081/v1 npm start`. The free Render server cannot fit a 7B model, so hosted deployments use the trained model. See [llm/README.md](llm/README.md).

## Project layout

```
AeroHalo/
├─ web/                      static front-end (Vercel root)
│  ├─ index.html, app-config.js, css/app.css, assets/
│  └─ js/
│     ├─ app.js              wiring + tabs
│     ├─ core/               constants, physics, airflow-field, controller, simulated-device, knowledge-base
│     ├─ transports/         device-link + sim / cloud / ble / wifi transports
│     └─ ui/                 scene3d, unit-model, room-model, airflow-particles, streamlines,
│                            dashboard, story, compare, testbench, assistant, connect-dialog, …
├─ server/src/               index (HTTP+WS), relay-hub, assistant/, tools/virtual-device
├─ firmware/aerohalo_esp32/  ESP32 Arduino sketch (+ platformio.ini)
├─ docs/                     HARDWARE_BUILD_GUIDE, PROTOCOL, SIMULATION_MODEL, DEPLOYMENT
├─ analysis/                 design_calculator.py
├─ training/                 train-assistant.mjs, assistant/ (intents, test sets, REPORT.md)
├─ tests/                    controller-scenarios, assistant-model, relay-e2e
├─ llm/                      LLM.gguf (git-ignored), start script, README
└─ render.yaml, package.json, .env.example
```

## Honesty note

Every performance number shown is a **pre-build estimate** from the deck's equations and a reduced-order airflow model. At the design point the model predicts very even air (CV ≈ 0.12) but a mean of ≈ 0.24 m/s at 1.1 m, below the 0.30 m/s target. That is the open risk already listed on the Assumptions slide, and the physical tests (Test bench tab) will settle it. Model constants are centralised for calibration ([docs/SIMULATION_MODEL.md](docs/SIMULATION_MODEL.md)).
