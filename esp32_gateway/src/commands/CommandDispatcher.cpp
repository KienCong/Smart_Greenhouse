#include "CommandDispatcher.h"
#include "../system/LedStatus.h"
#include "app_config.h"
void CommandDispatcher::dispatch(
    const String& deviceId,
    const String& action
) {
    Serial.println("[COMMAND] Device: " + deviceId);
    Serial.println("[COMMAND] Action: " + action);

    if (deviceId == "PUMP_01") {
        if (action == "ON") {
            LedStatus::turnOn(PUMP_EN);
        } else if (action == "OFF") {
            LedStatus::turnOff(PUMP_EN);
        } else {
            Serial.println("[COMMAND] Invalid action");
        }
    }
    else if (deviceId == "FAN_01") {
        if (action == "ON") {
            LedStatus::turnOn(FAN_EN);
        } else if (action == "OFF") {
            LedStatus::turnOff(FAN_EN);
        } else {
            Serial.println("[COMMAND] Invalid action");
        }
    }
    else {
        Serial.println("[COMMAND] Unknown device");
    }
}