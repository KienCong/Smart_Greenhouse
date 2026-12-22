#include <Adafruit_Sensor.h>
#include <Arduino.h>
#include <Wire.h>
#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <Adafruit_Sensor.h>
#include <DHT.h>
#include <time.h>

// ================= WIFI CONFIG =================

const char* WIFI_SSID     = "CongKien";
const char* WIFI_PASSWORD = "12345678";

const char* TELEMETRY_URL =
    "http://172.20.10.3/telemetry";

// ================= PIN CONFIG =================

#define DHT_PIN D5
#define DHT_TYPE DHT11

#define SOIL_PIN A0

#define SDA_PIN D2
#define SCL_PIN D1

// ================= SOIL CALIBRATION =================

#define SOIL_DRY 0
#define SOIL_WET 811

// ================= SENSOR =================

DHT dht(DHT_PIN, DHT_TYPE);

uint8_t bh1750Addr = 0x23;
bool lightReady = false;

// ================= TIMING =================

constexpr uint32_t SAMPLE_INTERVAL_MS = 12000;
constexpr uint8_t SAMPLES_PER_WINDOW = 5;

uint32_t lastSampleMs = 0;

uint8_t sampleCount = 0;
uint8_t validCount = 0;

float temperatureSum = 0;
float humiditySum = 0;
float soilSum = 0;
float luxSum = 0;

// ================= BH1750 COMMAND =================

bool sendCommand(uint8_t cmd) {

    Wire.beginTransmission(bh1750Addr);
    Wire.write(cmd);

    uint8_t error = Wire.endTransmission();

    if (error != 0) {

        Serial.printf(
            "BH1750 command 0x%02X failed, error: %d\n",
            cmd, error
        );

        return false;
    }

    return true;
}

// ================= BH1750 INIT =================

bool initBH1750() {

    uint8_t addresses[] = {0x23, 0x5C};

    for (uint8_t addr : addresses) {

        Wire.beginTransmission(addr);

        if (Wire.endTransmission() == 0) {

            bh1750Addr = addr;

            Serial.printf(
                "BH1750 detected at 0x%02X\n",
                bh1750Addr
            );

            // Power ON
            if (!sendCommand(0x01))
                return false;

            delay(10);

            // Reset data register
            if (!sendCommand(0x07))
                return false;

            // Continuous High Resolution Mode
            if (!sendCommand(0x10))
                return false;

            delay(200);

            Serial.println("BH1750 init OK!");

            return true;
        }
    }

    Serial.println("BH1750 not found!");

    return false;
}

// ================= READ BH1750 =================

float readLux() {

    if (!lightReady) {

        lightReady = initBH1750();

        if (!lightReady)
            return -1.0f;
    }

    uint8_t received = Wire.requestFrom(
        bh1750Addr, (uint8_t)2
    );

    if (received != 2 || Wire.available() < 2) {

        Serial.printf(
            "BH1750 received %d/2 bytes\n",
            received
        );

        lightReady = false;

        return -1.0f;
    }

    uint8_t highByte = Wire.read();
    uint8_t lowByte  = Wire.read();

    uint16_t raw =
        ((uint16_t)highByte << 8) | lowByte;

    return raw / 1.2f;
}

// ================= READ SOIL =================

float readSoilRaw() {

    long sum = 0;

    for (int i = 0; i < 10; i++) {

        sum += analogRead(SOIL_PIN);

        delay(10);
    }

    return sum / 10.0f;
}

// ================= READ SAMPLE =================

void readSample() {

    ++sampleCount;

    // 1. Doc DHT11
    float temperature = dht.readTemperature();
    float humidity = dht.readHumidity();

    // 2. Doc do am dat
    float soilRaw = readSoilRaw();

    float soilPct =
        100.0f * (soilRaw - SOIL_DRY) /
        (SOIL_WET - SOIL_DRY);

    soilPct = constrain(
        soilPct, 0.0f, 100.0f
    );

    // 3. Doc anh sang thuc te tu BH1750
    float lux = readLux();

    Serial.println();
    Serial.printf(
        "========== SAMPLE %u/%u ==========\n",
        sampleCount,
        SAMPLES_PER_WINDOW
    );

    // In ket qua DHT11
    Serial.println("[DHT11]");

    if (isnan(temperature) || isnan(humidity)) {

        Serial.println("DHT11 read error!");

    } else {

        Serial.printf(
            "Temperature: %.1f C\n",
            temperature
        );

        Serial.printf(
            "Air humidity: %.1f %%\n",
            humidity
        );
    }

    // In ket qua do am dat
    Serial.println("[SOIL MOISTURE]");

    Serial.printf(
        "Soil ADC: %.1f\n",
        soilRaw
    );

    Serial.printf(
        "Soil moisture: %.1f %%\n",
        soilPct
    );

    // In ket qua BH1750
    Serial.println("[BH1750]");

    if (isnan(lux) || lux < 0) {

        Serial.println("BH1750 read error!");

    } else {

        Serial.printf(
            "Light intensity: %.2f lux\n",
            lux
        );
    }

    // Chi chap nhan mau khi du lieu hop le
    if (isnan(temperature) ||
        isnan(humidity) ||
        isnan(lux) ||
        lux < 0) {

        Serial.println("Invalid sample - skipped!");

        return;
    }

    // Cong don du lieu
    temperatureSum += temperature;
    humiditySum += humidity;
    soilSum += soilPct;
    luxSum += lux;

    ++validCount;

    Serial.printf(
        "Valid samples: %u/%u\n",
        validCount,
        SAMPLES_PER_WINDOW
    );
}

// ================= SEND AVERAGE =================

void sendAverage() {

    if (validCount == 0) {

        Serial.println("Khong co mau hop le!");

        return;
    }

    // Kiem tra WiFi
    if (WiFi.status() != WL_CONNECTED) {

        Serial.println("Mat ket noi WiFi!");

        return;
    }

    // Lay thoi gian UTC
    time_t now = time(nullptr);

    if (now < 1704067200) {

        Serial.println("Chua dong bo gio NTP!");

        return;
    }

    struct tm utc;

    gmtime_r(&now, &utc);

    char timestamp[21];

    strftime(
        timestamp,
        sizeof(timestamp),
        "%Y-%m-%dT%H:%M:%SZ",
        &utc
    );

    // Tinh trung binh cac mau hop le
    float avgTemperature =
        temperatureSum / validCount;

    float avgHumidity =
        humiditySum / validCount;

    float avgSoil =
        soilSum / validCount;

    long avgLux =
        lroundf(luxSum / validCount);

    // ================= CREATE JSON =================

    char payload[256];

    snprintf(
        payload,
        sizeof(payload),
        "{"
        "\"timestamp\":\"%s\","
        "\"temperature\":%.1f,"
        "\"relativeHumidity\":%.1f,"
        "\"soilMoisture\":%.1f,"
        "\"lightLux\":%ld"
        "}",
        timestamp,
        avgTemperature,
        avgHumidity,
        avgSoil,
        avgLux
    );

    Serial.println();
    Serial.println("======= JSON PAYLOAD =======");
    Serial.println(payload);
    Serial.println("============================");

    // ================= HTTP POST =================

    WiFiClient client;
    HTTPClient http;

    if (!http.begin(client, TELEMETRY_URL)) {

        Serial.println("Khoi tao HTTP that bai!");

        return;
    }

    http.setTimeout(5000);

    http.addHeader(
        "Content-Type",
        "application/json"
    );

    Serial.printf(
        "POST %s | %u mau hop le\n",
        TELEMETRY_URL,
        validCount
    );

    // Gui JSON sang Node dieu khien
    int status = http.POST(String(payload));

    if (status >= 200 && status < 300) {

        String response = http.getString();

        Serial.printf(
            "Gui thanh cong! HTTP %d\n",
            status
        );

        Serial.printf(
            "Gateway response: %s\n",
            response.c_str()
        );

    } else if (status > 0) {

        Serial.printf(
            "Gateway bao loi: HTTP %d\n",
            status
        );

        Serial.println(http.getString());

    } else {

        Serial.printf(
            "Loi ket noi HTTP: %s\n",
            HTTPClient::errorToString(status).c_str()
        );
    }

    http.end();

    Serial.println();
}

// ================= RESET SAMPLES =================

void resetSamples() {

    sampleCount = 0;
    validCount = 0;

    temperatureSum = 0;
    humiditySum = 0;
    soilSum = 0;
    luxSum = 0;
}

// ================= SETUP =================

void setup() {

    Serial.begin(115200);

    delay(1000);

    Serial.println();
    Serial.println("==============================");
    Serial.println("ESP8266 SENSOR NODE");
    Serial.println("==============================");

    // Khoi tao DHT11
    dht.begin();

    // Khoi tao ADC
    pinMode(SOIL_PIN, INPUT);

    // Khoi tao I2C
    Wire.begin(SDA_PIN, SCL_PIN);
    Wire.setClock(100000);

    // Khoi tao BH1750
    lightReady = initBH1750();

    // ================= CONNECT WIFI =================

    WiFi.mode(WIFI_STA);

    WiFi.setAutoReconnect(true);

    WiFi.begin(
        WIFI_SSID,
        WIFI_PASSWORD
    );

    Serial.print("Connecting WiFi");

    while (WiFi.status() != WL_CONNECTED) {

        delay(500);

        Serial.print(".");
    }

    Serial.println();
    Serial.println("WiFi connected!");

    Serial.print("Sensor Node IP: ");
    Serial.println(WiFi.localIP());

    Serial.print("Gateway URL: ");
    Serial.println(TELEMETRY_URL);

    // ================= NTP =================

    configTime(
        0, 0,
        "pool.ntp.org",
        "time.google.com"
    );

    Serial.println("Synchronizing NTP...");

    uint32_t ntpStart = millis();

    while (time(nullptr) < 1704067200 &&
           millis() - ntpStart < 15000) {

        delay(500);

        Serial.print(".");
    }

    Serial.println();

    if (time(nullptr) >= 1704067200) {

        Serial.println("NTP synchronized!");

    } else {

        Serial.println("NTP not ready!");
    }

    Serial.println("Sensor Node started!");

    lastSampleMs = millis();
}

// ================= LOOP =================

void loop() {

    uint32_t now = millis();

    // Lay mau moi 2 giay
    if (now - lastSampleMs < SAMPLE_INTERVAL_MS) {

        delay(5);

        return;
    }

    lastSampleMs = now;

    // Doc ca 3 cam bien
    readSample();

    // Sau 5 lan lay mau thi gui du lieu
    if (sampleCount >= SAMPLES_PER_WINDOW) {

        sendAverage();

        resetSamples();
    }
}
