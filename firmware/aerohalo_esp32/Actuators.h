// Motor (PWM + enable + MOSFET kill), 6 vane servos, WS2812 LED ring, buzzer.
#pragma once
#include <Arduino.h>
#include "Controller.h"

class Actuators {
 public:
  void begin();
  void apply(const Actuation& a, float measuredRpm, float dt);
  void renderLed(uint32_t ms);  // call often (~30 Hz) for smooth animations
  void beep(int ms);
  void allOff();                // emergency: cut motor power immediately
 private:
  float duty = 0;
  uint32_t ledColor = 0;
  const char* ledMode = "off";
  uint32_t beepUntil = 0;
  void writeDuty(float d);
};

extern Actuators actuators;
