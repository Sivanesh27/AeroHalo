// Wi-Fi provisioning (any network, via captive portal), cloud relay client,
// local WebSocket server (port 81), small local web page (port 80) and mDNS.
#pragma once
#include <Arduino.h>

class Network {
 public:
  void begin();
  void loop();
  void startPortal();             // re-open the "AeroHalo-Setup" hotspot
  void sendCloud(const String& s);
  void sendLocal(const String& s, int client = -1);
  bool cloudUp() const { return cloudConnected; }
  bool localClients();
  bool cloudConnected = false;   // updated from the WebSocket event callback
 private:
  bool cloudStarted = false;
  void startCloud();
  void startLocal();
};

extern Network network;
