#include "MqttManager.h"

#include <ArduinoJson.h>

#include "app_config.h"
#include "TopicBuilder.h"
#include "../commands/CommandDispatcher.h"

#include "../network/WifiManager.h"

MqttManager::MqttManager()
    : mqttClient(wifiClient), lastReconnectAttempt(0) {
}

void MqttManager::begin() {
    mqttClient.setServer(MQTT_HOST, MQTT_PORT);
    mqttClient.setCallback(callback);

    mqttClient.setBufferSize(1024);

    commandTopic = TopicBuilder::commandTopic(
        FIELD_ID,
        "PUMP_01"
    );

    fanCommandTopic = TopicBuilder::commandTopic(
        FIELD_ID,
        "FAN_01"
    );

    Serial.println("[MQTT] Command topic (PUMP_01):");
    Serial.println(commandTopic);
    Serial.println("[MQTT] Command topic (FAN_01):");
    Serial.println(fanCommandTopic);
}

bool MqttManager::isConnected() {
    return mqttClient.connected();
}

bool MqttManager::enqueueTelemetry(const String& payload) {
    if (telemetryCount == telemetryCapacity || payload.length() >= sizeof(telemetryQueue[0])) {
        return false;
    }

    const size_t tail = (telemetryHead + telemetryCount) % telemetryCapacity;
    payload.toCharArray(telemetryQueue[tail], sizeof(telemetryQueue[tail]));
    ++telemetryCount;
    return true;
}

bool MqttManager::reconnect() {
    Serial.println("[MQTT] Connecting...");

    if (mqttClient.connect(MQTT_CLIENT_ID, MQTT_USER, MQTT_PASS)) {
        Serial.println("[MQTT] Connected");

        if (mqttClient.subscribe(commandTopic.c_str(), 1)) {
            Serial.println("[MQTT] Subscribed PUMP_01 successfully");
        } else {
            Serial.println("[MQTT] Subscribe PUMP_01 failed");
        }

        if (mqttClient.subscribe(fanCommandTopic.c_str(), 1)) {
            Serial.println("[MQTT] Subscribed Fan_01 successfully");
        } else {
            Serial.println("[MQTT] Subscribe Fan_01 failed");
        }
        return true;
    } else {
        Serial.print("[MQTT] Failed, state=");
        Serial.println(mqttClient.state());
        return false;
    }
}

void MqttManager::loop() {
    if (!mqttClient.connected()) {
        // Chỉ thử kết nối MQTT khi WiFi đã sẵn sàng
        if (WifiManager::isConnected()) {
            unsigned long now = millis();
            // Thử kết nối lại mỗi 5 giây (non-blocking)
            if (now - lastReconnectAttempt >= 5000) {
                lastReconnectAttempt = now;
                if (reconnect()) {
                    lastReconnectAttempt = 0;
                }
            }
        }
        return;
    }

    // Callback điều khiển GPIO chạy đồng bộ trong mqttClient.loop().
    if (!mqttClient.loop() || telemetryCount == 0 || wifiClient.available() > 0) {
        return;
    }

    // Gửi một mẫu mỗi vòng để kiểm tra lệnh mới giữa hai lần gửi.
    if (mqttClient.publish(MQTT_TOPIC_PREFIX "/field/" FIELD_ID "/gateway/telemetry",
                           telemetryQueue[telemetryHead])) {
        telemetryHead = (telemetryHead + 1) % telemetryCapacity;
        --telemetryCount;
        Serial.println(F("[TELEMETRY] Published"));
    }
}

void MqttManager::callback(
    char* topic,
    byte* payload,
    unsigned int length
) {
    Serial.println();
    Serial.println("[MQTT] Message received");
    Serial.println("[MQTT] Topic: " + String(topic));

    // Chuyển payload thành chuỗi JSON.
    String message;

    for (unsigned int i = 0; i < length; i++) {
        message += (char)payload[i];
    }

    Serial.println("[MQTT] Payload:");
    Serial.println(message);

    JsonDocument doc;

    DeserializationError error = deserializeJson(doc, message);

    if (error) {
        Serial.println("[MQTT] JSON parse failed");
        return;
    }

    String deviceId = doc["deviceId"] | "";
    String action = doc["action"] | "";

    if (deviceId.isEmpty() || action.isEmpty()) {
        Serial.println("[MQTT] Missing deviceId/action");
        return;
    }

    CommandDispatcher::dispatch(deviceId, action);
}