#pragma once

#include <Arduino.h>

class LedStatus {
public:
    static void begin();

    static void turnOn(unsigned int pin);
    static void turnOff(unsigned int pin);
};