#include "TelemetryServer.h"

#include <ArduinoJson.h>
#include <cmath>
#include "mqtt/MqttManager.h"

TelemetryServer::TelemetryServer(MqttManager& mqttManager)
    : mqttManager(mqttManager), httpServer(80) {
}

void TelemetryServer::begin() {
    httpServer.on("/telemetry", HTTP_POST, [this]() { handleTelemetry(); });
    httpServer.begin();
}

void TelemetryServer::loop() {
    httpServer.handleClient();
}

void TelemetryServer::handleTelemetry() {
    const String& body = httpServer.arg("plain");
    if (body.length() > 512) {
        httpServer.send(413, "application/json", R"({"error":"payload too large"})");
        return;
    }

    JsonDocument doc;
    if (deserializeJson(doc, body) || !doc["timestamp"].is<const char*>() ||
        doc["timestamp"].as<String>().isEmpty()) {
        httpServer.send(400, "application/json", R"({"error":"expected JSON with a timestamp"})");
        return;
    }

    for (const char* field : {"temperature", "relativeHumidity", "soilMoisture", "lightLux"}) {
        if (!doc[field].is<double>() || !std::isfinite(doc[field].as<double>())) {
            httpServer.send(400, "application/json", String("{\"error\":\"expected numeric ") + field + "\"}");
            return;
        }
    }

    Serial.print(F("[TELEMETRY] Received POST /telemetry: "));
    Serial.println(body);

    if (!mqttManager.enqueueTelemetry(body)) {
        httpServer.send(503, "application/json", R"({"error":"telemetry queue full"})");
        return;
    }
    httpServer.send(202, "application/json", R"({"status":"queued"})");
}
