// JSON protocol shared by every transport (cloud relay, local Wi-Fi, Bluetooth, USB serial).
// Message formats are documented in docs/PROTOCOL.md and are identical to the
// simulator in web/js/core/simulated-device.js.
#pragma once
#include <Arduino.h>

enum Source : uint8_t { SRC_CLOUD = 1, SRC_LOCAL = 2, SRC_BLE = 4, SRC_SERIAL = 8, SRC_ALL = 15 };

struct Identity {
  String id;         // AH-XXXXXX (from the MAC address)
  String key;        // 8-char pairing key, generated once and kept in flash
  String serverUrl;  // cloud relay, e.g. https://aerohalo-server.onrender.com
};
extern Identity identity;

void identityLoad();
void identitySaveServer(const String& url);

// Thread-safe: called from WebSocket / BLE / serial callbacks.
bool enqueueInbound(uint8_t src, int client, const char* data, size_t len);
// Main loop: parse queued messages, run commands, send acks.
void processInbound();

String buildHello(uint8_t transport);
String buildTelemetry();
String buildEvent(const char* lvl, const char* code, const char* msg);

// Implemented in the .ino: routes a JSON string to one or more transports.
void sendTo(uint8_t mask, const String& json, int client = -1);

void settingsLoad();
void settingsSaveIfChanged();
