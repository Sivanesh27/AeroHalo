#include "Protocol.h"
#include <ArduinoJson.h>
#include <Preferences.h>
#include <WiFi.h>
#include "Controller.h"
#include "Sensors.h"
#include "Physics.h"

extern Controller ctrl;
extern SensorSnapshot lastSensors;

Identity identity;
static Preferences prefs;

struct Inbound { uint8_t src; int8_t client; char text[400]; };
static QueueHandle_t inboundQ;

/* ---------------- identity ---------------- */
void identityLoad() {
  inboundQ = xQueueCreate(8, sizeof(Inbound));
  prefs.begin("aerohalo", false);
  uint64_t mac = ESP.getEfuseMac();
  char id[16];
  snprintf(id, sizeof(id), "AH-%02X%02X%02X", (uint8_t)(mac >> 24), (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
  identity.id = id;
  identity.key = prefs.getString("key", "");
  if (identity.key.length() != 8) {
    const char* abc = "abcdefghjkmnpqrstuvwxyz23456789";
    identity.key = "";
    for (int i = 0; i < 8; i++) identity.key += abc[esp_random() % 31];
    prefs.putString("key", identity.key);
  }
  identity.serverUrl = prefs.getString("server", DEFAULT_SERVER_URL);
}

void identitySaveServer(const String& url) {
  String u = url; u.trim();
  while (u.endsWith("/")) u.remove(u.length() - 1);
  identity.serverUrl = u;
  prefs.putString("server", u);
}

/* ---------------- user settings persistence ---------------- */
static Settings savedSettings;
void settingsLoad() {
  ctrl.s.mode = (Mode)prefs.getUChar("mode", MODE_AUTO);
  ctrl.s.speed = prefs.getInt("speed", 60);
  ctrl.s.steer = (Steer)prefs.getUChar("steer", STEER_AVOID);
  ctrl.s.power = false;  // ALWAYS boot with the motor off (safety)
  savedSettings = ctrl.s;
}
void settingsSaveIfChanged() {
  if (ctrl.s.mode != savedSettings.mode) prefs.putUChar("mode", ctrl.s.mode);
  if (ctrl.s.speed != savedSettings.speed) prefs.putInt("speed", ctrl.s.speed);
  if (ctrl.s.steer != savedSettings.steer) prefs.putUChar("steer", ctrl.s.steer);
  savedSettings = ctrl.s;
}

/* ---------------- inbound ---------------- */
bool enqueueInbound(uint8_t src, int client, const char* data, size_t len) {
  if (!inboundQ || len == 0 || len >= sizeof(Inbound::text)) return false;
  Inbound m; m.src = src; m.client = client;
  memcpy(m.text, data, len); m.text[len] = 0;
  return xQueueSend(inboundQ, &m, 0) == pdTRUE;
}

void processInbound() {
  Inbound m;
  while (xQueueReceive(inboundQ, &m, 0) == pdTRUE) {
    JsonDocument doc;
    if (deserializeJson(doc, m.text)) continue;
    const char* t = doc["t"] | "";
    if (!strcmp(t, "hello?")) { sendTo(m.src, buildHello(m.src), m.client); continue; }
    if (!strcmp(t, "ping")) { sendTo(m.src, String("{\"t\":\"pong\",\"ts\":") + millis() + "}", m.client); continue; }
    if (strcmp(t, "cmd")) continue;
    const char* c = doc["c"] | "";
    String err;
    bool ok;
    if (!strcmp(c, "sim")) { ok = false; err = "unsupported on hardware"; }
    else {
      float v = 0; const char* str = "";
      if (doc["on"].is<bool>()) v = doc["on"].as<bool>() ? 1 : 0;
      if (doc["v"].is<float>()) v = doc["v"].as<float>();
      if (doc["v"].is<const char*>()) str = doc["v"].as<const char*>();
      bool hasA = doc["a"].is<float>();
      ok = ctrl.command(c, v, doc["i"] | -1, hasA, hasA ? doc["a"].as<float>() : 0, str, err);
    }
    JsonDocument ack;
    ack["t"] = "ack";
    if (doc["id"].isNull()) ack["id"] = nullptr; else ack["id"] = doc["id"];
    ack["c"] = c; ack["ok"] = ok;
    if (!ok) ack["err"] = err;
    String out; serializeJson(ack, out);
    sendTo(m.src, out, m.client);
  }
}

/* ---------------- outbound ---------------- */
String buildHello(uint8_t transport) {
  JsonDocument d;
  d["t"] = "hello"; d["id"] = identity.id; d["fw"] = FW_VERSION; d["proto"] = PROTOCOL_VERSION; d["sim"] = false;
  d["transport"] = transport == SRC_BLE ? "ble" : transport == SRC_LOCAL ? "wifi" : transport == SRC_SERIAL ? "serial" : "cloud";
  JsonObject caps = d["caps"].to<JsonObject>();
  caps["zones"] = ZONES; caps["sim"] = false; caps["gap"] = false;
  d["mock"] = sensors.mockList();
  String s; serializeJson(d, s); return s;
}

String buildEvent(const char* lvl, const char* code, const char* msg) {
  JsonDocument d;
  d["t"] = "evt"; d["id"] = identity.id; d["lvl"] = lvl; d["code"] = code; d["msg"] = msg; d["ts"] = millis();
  String s; serializeJson(d, s); return s;
}

static float r1(float v) { return roundf(v * 10) / 10; }
static float r2(float v) { return roundf(v * 100) / 100; }
static void putNum(JsonDocument& d, const char* k, float v, int digits) {
  if (isnan(v) || isinf(v)) d[k] = nullptr; else d[k] = digits == 1 ? r1(v) : digits == 2 ? r2(v) : roundf(v);
}

String buildTelemetry() {
  const SensorSnapshot& sn = lastSensors;
  JsonDocument d;
  d["t"] = "tel"; d["id"] = identity.id; d["sim"] = false; d["ts"] = millis(); d["up"] = millis() / 1000;
  d["status"] = Controller::statusName(ctrl.status);
  d["mode"] = Controller::modeName(ctrl.s.mode);
  d["power"] = ctrl.s.power;
  d["speedSet"] = (int)ctrl.lastSpeedPct;
  d["steer"] = Controller::steerName(ctrl.s.steer);
  d["rpm"] = (int)roundf(sn.rpm); d["rpmCmd"] = (int)roundf(ctrl.rpmCmd);
  putNum(d, "jet", ctrl.jet(sn.rpm), 2);
  d["flow"] = roundf(ctrl.flow(sn.rpm) * 10000) / 10000;
  d["gap"] = (int)roundf(SLIT_GAP_M * 1000);
  float dcW = sn.busV * sn.busA;
  putNum(d, "busV", sn.okIna ? sn.busV : NAN, 2); putNum(d, "busA", sn.okIna ? sn.busA : NAN, 2);
  putNum(d, "dcW", sn.okIna ? dcW : NAN, 1); putNum(d, "wallW", sn.okIna ? phys::wallPower(dcW, sn.rpm > 20) : NAN, 1);
  putNum(d, "motorC", sn.okNtc ? sn.motorC : NAN, 1);
  putNum(d, "roomC", sn.okSht ? sn.roomC : NAN, 1); putNum(d, "rh", sn.okSht ? sn.rh : NAN, 1);
  putNum(d, "vib", sn.okMpu ? sn.vib : NAN, 2); putNum(d, "tilt", sn.okMpu ? sn.tilt : NAN, 2);
  JsonArray vanes = d["vanes"].to<JsonArray>(), man = d["vanesManual"].to<JsonArray>(), occ = d["occ"].to<JsonArray>();
  for (int i = 0; i < ZONES; i++) {
    vanes.add((int)roundf(ctrl.vanes[i]));
    if (ctrl.s.zoneManual[i]) man.add(ctrl.s.zoneAngle[i]); else man.add(nullptr);
    occ.add(ctrl.occupied[i]);
  }
  JsonArray ppl = d["people"].to<JsonArray>();
  for (int i = 0; i < sn.nPeople; i++) { JsonObject p = ppl.add<JsonObject>(); p["x"] = r2(sn.people[i].x); p["y"] = r2(sn.people[i].y); }
  d["kEst"] = r2(ctrl.kEst); d["filterPct"] = ctrl.filterPct();
  d["noise"] = r1(phys::noiseEstimate(sn.rpm, ctrl.jet(sn.rpm)));
  JsonObject led = d["led"].to<JsonObject>();
  char hex[8]; snprintf(hex, sizeof(hex), "#%06lx", (unsigned long)ctrl.out.ledColor);
  led["color"] = hex; led["mode"] = ctrl.out.ledMode ? ctrl.out.ledMode : "off";
  static const char* FN[] = {"INTAKE_BLOCKED", "VIBRATION_HIGH", "LOOSE_MOUNT", "MOTOR_OVERTEMP", "SENSOR_FAIL", "STALL", "OVERCURRENT"};
  static const char* WN[] = {"FILTER_DIRTY", "MOTOR_HOT", "VIBRATION_ELEVATED", "NO_OCCUPANT"};
  JsonArray f = d["faults"].to<JsonArray>(); for (int b = 0; b < 7; b++) if (ctrl.faults & (1 << b)) f.add(FN[b]);
  JsonArray w = d["warns"].to<JsonArray>(); for (int b = 0; b < 4; b++) if (ctrl.warns & (1 << b)) w.add(WN[b]);
  JsonObject s = d["sensors"].to<JsonObject>();
  s["sht"] = sn.okSht; s["ina"] = sn.okIna; s["mpu"] = sn.okMpu; s["ntc"] = sn.okNtc; s["tach"] = sn.okTach; s["radar"] = sn.okRadar;
  d["mock"] = sensors.mockList();
  if (WiFi.isConnected()) { d["ip"] = WiFi.localIP().toString(); d["rssi"] = WiFi.RSSI(); }
  String out; serializeJson(d, out); return out;
}
