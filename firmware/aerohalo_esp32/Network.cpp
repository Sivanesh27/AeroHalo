#include "Network.h"
#include <WiFi.h>
#include <WiFiManager.h>
#include <WebSocketsClient.h>
#include <WebSocketsServer.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include "Protocol.h"
#include "LocalPage.h"

Network network;
static WiFiManager wm;
static WebSocketsClient cloud;
static WebSocketsServer localWs(81);
static WebServer http(80);
static WiFiManagerParameter* pServer = nullptr;
static WiFiManagerParameter* pInfo = nullptr;
static bool localStarted = false;
static char serverBuf[128];
static String infoHtml;

/* ---------------- Wi-Fi provisioning ---------------- */
void Network::begin() {
  WiFi.mode(WIFI_STA);
  WiFi.setHostname("aerohalo");
  strlcpy(serverBuf, identity.serverUrl.c_str(), sizeof(serverBuf));
  infoHtml = "<p style='font-size:15px'><b>AeroHalo " + identity.id + "</b><br>Pairing key: <b>" + identity.key +
             "</b><br>Enter these in the app: Connect &rarr; Cloud.</p>";
  pInfo = new WiFiManagerParameter(infoHtml.c_str());
  pServer = new WiFiManagerParameter("server", "AeroHalo server URL (Render)", serverBuf, 120);
  wm.addParameter(pInfo);
  wm.addParameter(pServer);
  wm.setSaveParamsCallback([]() { identitySaveServer(pServer->getValue()); });
  wm.setSaveConfigCallback([]() { identitySaveServer(pServer->getValue()); });
  wm.setConfigPortalBlocking(false);   // the fan, BLE and safety logic keep running while the portal is open
  wm.setConnectTimeout(20);
  wm.setTitle("AeroHalo setup");
  String ap = "AeroHalo-Setup-" + identity.id.substring(identity.id.length() - 4);
  if (wm.autoConnect(ap.c_str())) Serial.printf("[wifi] connected to %s, IP %s\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str());
  else Serial.printf("[wifi] no saved network: join the hotspot \"%s\" from any phone to set it up\n", ap.c_str());
}

void Network::startPortal() {
  String ap = "AeroHalo-Setup-" + identity.id.substring(identity.id.length() - 4);
  Serial.printf("[wifi] opening setup portal \"%s\"\n", ap.c_str());
  wm.startConfigPortal(ap.c_str());
}

/* ---------------- cloud relay client ---------------- */
void Network::startCloud() {
#if ENABLE_CLOUD
  String url = identity.serverUrl;
  if (url.length() < 8) return;
  bool tls = url.startsWith("https://") || url.startsWith("wss://");
  url.replace("https://", ""); url.replace("http://", ""); url.replace("wss://", ""); url.replace("ws://", "");
  int slash = url.indexOf('/');
  String hostPort = slash >= 0 ? url.substring(0, slash) : url;
  String base = slash >= 0 ? url.substring(slash) : "";
  while (base.endsWith("/")) base.remove(base.length() - 1);
  int colon = hostPort.indexOf(':');
  String host = colon >= 0 ? hostPort.substring(0, colon) : hostPort;
  uint16_t port = colon >= 0 ? hostPort.substring(colon + 1).toInt() : (tls ? 443 : 80);
  String path = base + "/ws/device?id=" + identity.id + "&key=" + identity.key;
  Serial.printf("[cloud] %s://%s:%u%s\n", tls ? "wss" : "ws", host.c_str(), port, base.c_str());
  if (tls) cloud.beginSSL(host.c_str(), port, path.c_str());  // POC: server certificate not pinned
  else cloud.begin(host.c_str(), port, path.c_str());
  cloud.onEvent([](WStype_t type, uint8_t* payload, size_t len) {
    switch (type) {
      case WStype_CONNECTED:
        network.cloudConnected = true;
        Serial.println("[cloud] connected to relay");
        { String h = buildHello(SRC_CLOUD); cloud.sendTXT(h); }
        break;
      case WStype_DISCONNECTED:
        if (network.cloudConnected) Serial.println("[cloud] disconnected, retrying");
        network.cloudConnected = false;
        break;
      case WStype_TEXT: enqueueInbound(SRC_CLOUD, -1, (const char*)payload, len); break;
      default: break;
    }
  });
  cloud.setReconnectInterval(5000);
  cloud.enableHeartbeat(20000, 5000, 2);
  cloudStarted = true;
#endif
}

/* ---------------- local WebSocket + web page ---------------- */
void Network::startLocal() {
#if ENABLE_LOCAL_WS
  localWs.begin();
  localWs.onEvent([](uint8_t num, WStype_t type, uint8_t* payload, size_t len) {
    if (type == WStype_CONNECTED) { String h = buildHello(SRC_LOCAL); localWs.sendTXT(num, h); }
    else if (type == WStype_TEXT) enqueueInbound(SRC_LOCAL, num, (const char*)payload, len);
  });
  http.on("/", []() { http.send_P(200, "text/html", LOCAL_PAGE); });
  http.on("/api/info", []() {
    http.sendHeader("Access-Control-Allow-Origin", "*");
    http.send(200, "application/json", String("{\"id\":\"") + identity.id + "\",\"fw\":\"" FW_VERSION "\",\"ip\":\"" +
              WiFi.localIP().toString() + "\",\"cloud\":" + (network.cloudUp() ? "true" : "false") + "}");
  });
  http.begin();
  if (MDNS.begin("aerohalo")) { MDNS.addService("http", "tcp", 80); MDNS.addService("ws", "tcp", 81); }
  Serial.printf("[local] http://aerohalo.local  (or http://%s)  websocket port 81\n", WiFi.localIP().toString().c_str());
  localStarted = true;
#endif
}

void Network::loop() {
  wm.process();
  if (WiFi.isConnected()) {
    if (!localStarted) startLocal();
    if (!cloudStarted) startCloud();
  }
  if (cloudStarted) cloud.loop();
  if (localStarted) { localWs.loop(); http.handleClient(); }
}

void Network::sendCloud(const String& s) { if (cloudConnected) cloud.sendTXT(s.c_str(), s.length()); }
void Network::sendLocal(const String& s, int client) {
  if (!localStarted) return;
  if (client >= 0) localWs.sendTXT((uint8_t)client, s.c_str(), s.length());
  else localWs.broadcastTXT(s.c_str(), s.length());
}
bool Network::localClients() { return localStarted && localWs.connectedClients() > 0; }
