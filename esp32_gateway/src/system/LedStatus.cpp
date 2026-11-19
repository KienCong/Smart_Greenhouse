#include "LedStatus.h"
#include "app_config.h"

void LedStatus::begin() {
    pinMode(PUMP_PIN, OUTPUT);
    turnOff(PUMP_PIN);

    pinMode(FAN_PIN, OUTPUT);
    turnOff(FAN_PIN);
}

void LedStatus::turnOn(unsigned int pin) {
#if ACTIVE_HIGH
    digitalWrite(pin, HIGH);
#else
   digitalWrite(pin, LOW);
#endif

    Serial.println("[LED]ON");
}

void LedStatus::turnOff(unsigned int pin) {
#if ACTIVE_HIGH
    digitalWrite(pin, LOW);
#else
    digitalWrite(pin, HIGH);
#endif

    Serial.println("[LED] OFF");
}
