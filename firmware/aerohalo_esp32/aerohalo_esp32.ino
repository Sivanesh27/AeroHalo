/*
 * =====================================================================
 *  AeroHalo – Intelligent Bladeless Ceiling Airflow System
 *  ESP32 firmware  (TECHgium PID TG0900717)
 * ---------------------------------------------------------------------
 *  Runs the SAME control + safety logic as the web simulator
 *  (web/js/core/controller.js  <->  Controller.cpp) and speaks the SAME
 *  JSON protocol, so the web app switches from simulation to this
 *  hardware with no code changes.
 *
 *  Links (all at once):
 *    - Cloud relay  : wss://<server>/ws/device  (control from anywhere)
 *    - Local Wi-Fi  : ws://aerohalo.local:81  + page at http://aerohalo.local
 *    - Bluetooth LE : "AeroHalo-XXXX", Nordic UART Service
 *    - USB serial   : JSON lines at 115200 baud (bench testing)
 *
 *  First boot: join the "AeroHalo-Setup-XXXX" Wi-Fi hotspot from any
 *  phone, choose your network, enter the server URL. Hold BOOT 5 s to
 *  open the setup portal again.
 * =====================================================================
 */
#include <Arduino.h>
#include "config.h"
#include "Controller.h"
#include "Sensors.h"
#include "Actuators.h"
#include "Protocol.h"
#include "Network.h"
#include "BleLink.h"

Controller ctrl;
SensorSnapshot lastSensors = {};

static uint32_t tLoop = 0, tTel = 0, tBle = 0, tLed = 0, tSave = 0, btnDown = 0;
static String serialLine;

/* Route a JSON message to the chosen transports. */
void sendTo(uint8_t mask, const String& json, int client) {
  if (mask & SRC_CLOUD) network.sendCloud(json);
  if (mask & SRC_LOCAL) network.sendLocal(json, client);
  if (mask & SRC_BLE) ble.send(json);
  if (mask & SRC_SERIAL) Serial.println(json);
}

/* Controller events -> every link + serial log. */
static void onEvent(const char* lvl, const char* code, const char* msg) {
  Serial.printf("[event] %s %s: %s\n", lvl, code, msg);
  sendTo(SRC_CLOUD | SRC_LOCAL | SRC_BLE, buildEvent(lvl, code, msg));
  if (!strcmp(lvl, "fault")) actuators.beep(400);
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== AeroHalo firmware " FW_VERSION " ===");
  identityLoad();
  actuators.begin();          // motor power is OFF until the controller says otherwise
  sensors.begin();
  ctrl.begin(onEvent);
  settingsLoad();
  Serial.printf("Device ID : %s\nPairing key: %s\nServer    : %s\n", identity.id.c_str(), identity.key.c_str(), identity.serverUrl.c_str());
  Serial.println("Use these in the app: Connect -> Cloud.  Or Connect -> Bluetooth.");
  pinMode(PIN_SETUP_BUTTON, INPUT_PULLUP);
#if ENABLE_BLE
  ble.begin("AeroHalo-" + identity.id.substring(identity.id.length() - 4));
#endif
  network.begin();
}

void loop() {
  uint32_t now = millis();
  network.loop();
  processInbound();

  // ---- USB serial: JSON commands for bench tests, e.g. {"t":"cmd","c":"power","on":true}
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\n' || ch == '\r') {
      serialLine.trim();
      if (serialLine.startsWith("{")) enqueueInbound(SRC_SERIAL, -1, serialLine.c_str(), serialLine.length());
      else if (serialLine == "tel") Serial.println(buildTelemetry());
      else if (serialLine == "setup") network.startPortal();
      serialLine = "";
    } else if (serialLine.length() < 390) serialLine += ch;
  }

  // ---- 100 ms control step: sensors -> controller -> actuators
  if (now - tLoop >= LOOP_MS) {
    float dt = (now - tLoop) / 1000.0f;
    if (dt > 0.5f) dt = LOOP_MS / 1000.0f;
    tLoop = now;
    sensors.read(lastSensors, ctrl.out.rpmCmd, ctrl.out.motorEnable, dt);
    const Actuation& a = ctrl.step(lastSensors, dt);
    actuators.apply(a, lastSensors.rpm, dt);
  }

  // ---- telemetry
  if (now - tTel >= TELEMETRY_MS) {
    tTel = now;
    if (network.cloudUp() || network.localClients()) {
      String tel = buildTelemetry();
      sendTo(SRC_CLOUD | SRC_LOCAL, tel);
    }
  }
  if (now - tBle >= BLE_TELEMETRY_MS) {
    tBle = now;
    if (ble.connected()) ble.send(buildTelemetry());
  }

  // ---- LED ring animation (~30 Hz)
  if (now - tLed >= 33) { tLed = now; actuators.renderLed(now); }

  // ---- persist user settings every 5 s if changed
  if (now - tSave >= 5000) { tSave = now; settingsSaveIfChanged(); }

  // ---- BOOT button held 5 s -> Wi-Fi setup portal
  if (digitalRead(PIN_SETUP_BUTTON) == LOW) {
    if (!btnDown) btnDown = now;
    else if (now - btnDown > 5000) { btnDown = 0; network.startPortal(); }
  } else btnDown = 0;
}
