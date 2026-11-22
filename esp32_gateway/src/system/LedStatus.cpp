#include "LedStatus.h"
#include "app_config.h"

void LedStatus::begin() {
    pinMode(PUMP_EN, OUTPUT);
    turnOff(PUMP_EN);

    pinMode(FAN_EN, OUTPUT);
    turnOff(FAN_EN);

    pinMode(PUMP_DIR, OUTPUT);
    digitalWrite(PUMP_DIR, HIGH);
    pinMode(FAN_DIR, OUTPUT);
    digitalWrite(FAN_DIR, HIGH);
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
