#pragma once

// WiFi
#define WIFI_SSID       "CongKien"
#define WIFI_PASSWORD   "12345678"

// MQTT
// Phải là IP LAN của máy tính chạy Mosquitto,
// KHÔNG sử dụng localhost hoặc 127.0.0.1.
#define MQTT_HOST       "112.137.129.218"
#define MQTT_PORT       1883
#define MQTT_USER       "esp32_gh"
#define MQTT_PASS       "uet12345"

// Gateway
#define FIELD_ID        "6ae17860acc00a053d9c7a7e"
#define GATEWAY_ID      "gateway01"

// Pump
#define PUMP_EN       D1
#define PUMP_DIR        D3

// Fan
#define FAN_EN        D2
#define FAN_DIR        D4

#define ACTIVE_HIGH 1

// MQTT
#define MQTT_CLIENT_ID  "esp32-gateway-01"
#define MQTT_TOPIC_PREFIX "greenhouse"