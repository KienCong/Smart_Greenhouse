#include <Arduino.h>

#include "network/WifiManager.h"
#include "mqtt/MqttManager.h"
#include "system/LedStatus.h"
#include "telemetry/TelemetryServer.h"

MqttManager mqttManager;
TelemetryServer telemetryServer(mqttManager);

void setup() {
    Serial.begin(115200);
    delay(1000);

    Serial.println();
    Serial.println("================================");
    Serial.println(" ESP8266 GREENHOUSE GATEWAY");
    Serial.println("================================");

    // 1. Khởi tạo LED
    LedStatus::begin();

    // 2. Kết nối WiFi
    WifiManager::begin();

    // 3. Khởi tạo MQTT
    mqttManager.begin();
    telemetryServer.begin();
}

void loop() {
    WifiManager::reconnect();

    mqttManager.loop();
    telemetryServer.loop();

    delay(10);
}
