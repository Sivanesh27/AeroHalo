// Written against NimBLE-Arduino 1.4.x (see firmware/platformio.ini).
#include "BleLink.h"
#include "config.h"
#include "Protocol.h"
#if ENABLE_BLE
#include <NimBLEDevice.h>

BleLink ble;
static NimBLECharacteristic* txChar = nullptr;
static String rxBuf;

#define NUS_SERVICE "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define NUS_RX      "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
#define NUS_TX      "6e400003-b5a3-f393-e0a9-e50e24dcca9e"

class ServerCb : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer*) override {
    ble.isConnected = true;
    Serial.println("[ble] client connected");
  }
  void onDisconnect(NimBLEServer*) override {
    ble.isConnected = false; ble.mtu = 23;
    Serial.println("[ble] client disconnected, advertising");
    NimBLEDevice::startAdvertising();
  }
  void onMTUChange(uint16_t MTU, ble_gap_conn_desc*) override { ble.mtu = MTU; }
};

class RxCb : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* c) override {
    std::string v = c->getValue();
    rxBuf += String(v.c_str());
    int nl;
    while ((nl = rxBuf.indexOf('\n')) >= 0) {
      String line = rxBuf.substring(0, nl);
      rxBuf.remove(0, nl + 1);
      line.trim();
      if (line.length()) enqueueInbound(SRC_BLE, -1, line.c_str(), line.length());
    }
    if (rxBuf.length() > 1024) rxBuf = "";
  }
};

void BleLink::begin(const String& name) {
  NimBLEDevice::init(name.c_str());
  NimBLEDevice::setMTU(247);
  NimBLEDevice::setPower(ESP_PWR_LVL_P6);
  NimBLEServer* server = NimBLEDevice::createServer();
  server->setCallbacks(new ServerCb());
  NimBLEService* svc = server->createService(NUS_SERVICE);
  txChar = svc->createCharacteristic(NUS_TX, NIMBLE_PROPERTY::NOTIFY);
  NimBLECharacteristic* rx = svc->createCharacteristic(NUS_RX, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR);
  rx->setCallbacks(new RxCb());
  svc->start();
  NimBLEAdvertising* adv = NimBLEDevice::getAdvertising();
  adv->addServiceUUID(NUS_SERVICE);
  adv->setScanResponse(true);
  adv->start();
  Serial.printf("[ble] advertising as \"%s\"\n", name.c_str());
}

void BleLink::send(const String& json) {
  if (!isConnected || !txChar) return;
  String s = json + "\n";
  size_t chunk = mtu > 23 ? mtu - 3 : 20;
  for (size_t i = 0; i < s.length(); i += chunk) {
    size_t n = min(chunk, s.length() - i);
    txChar->setValue((const uint8_t*)s.c_str() + i, n);
    txChar->notify();
    delay(2);  // let the BLE stack drain
  }
}
#else
BleLink ble;
void BleLink::begin(const String&) {}
void BleLink::send(const String&) {}
#endif
