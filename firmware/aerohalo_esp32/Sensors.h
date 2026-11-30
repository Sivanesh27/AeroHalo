// Sensor drivers: SHT31, INA219, MPU6050 (vibration + tilt), NTC, tachometer, LD2450 radar.
// A dedicated FreeRTOS task owns the I2C bus and samples the MPU6050 at 500 Hz
// to compute RMS vibration velocity (mm/s), the same quantity the simulator reports.
#pragma once
#include <Arduino.h>
#include "Controller.h"

class Sensors {
 public:
  void begin();
  // Fills a consistent snapshot for the 100 ms control step.
  void read(SensorSnapshot& sn, float rpmCmd, bool motorOn, float dt);
  // Which sensors are replaced by models (ALLOW_MISSING_SENSORS bench mode)
  String mockList() const;
  bool present[6] = {false};  // sht, ina, mpu, ntc, tach, radar
 private:
  void pollRadar();
  float modelMotorC = 28, modelRpm = 0;
};

extern Sensors sensors;
