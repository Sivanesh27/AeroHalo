// Bluetooth Low Energy link (Nordic UART Service layout) for direct control with
// no network: Web Bluetooth in Chrome/Edge, or any BLE UART app.
#pragma once
#include <Arduino.h>

class BleLink {
 public:
  void begin(const String& name);
  void send(const String& json);  // newline-delimited JSON, chunked to the MTU
  bool connected() const { return isConnected; }
  volatile bool isConnected = false;
  volatile uint16_t mtu = 23;
};

extern BleLink ble;
