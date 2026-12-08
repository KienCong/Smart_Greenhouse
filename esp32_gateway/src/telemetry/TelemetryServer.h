#pragma once

#include <ESP8266WebServer.h>

class MqttManager;

class TelemetryServer {
public:
    explicit TelemetryServer(MqttManager& mqttManager);
    void begin();
    void loop();

private:
    void handleTelemetry();

    MqttManager& mqttManager;
    ESP8266WebServer httpServer;
};
