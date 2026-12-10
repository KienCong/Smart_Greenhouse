"""Subscribe to greenhouse telemetry and store sensor readings in MongoDB."""

import json
import logging
import os
import re
import time
from configparser import ConfigParser
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import paho.mqtt.client as mqtt
from bson import ObjectId
from pymongo import MongoClient
from pymongo.errors import PyMongoError

from physical_filter import PHYSICAL_LIMITS, physical_filter
from quality_windows import QualityWindows, finite_number
from rule_delivery import RuleDelivery
from zscore import MODIFIED_ZSCORE_THRESHOLD, ZSCORE_THRESHOLD, modified_zscore, zscore

TOPIC_FILTERS = ("greenhouse/field/+/gateway/telemetry", "greenhouse/field/+/telemetry")
TOPIC = re.compile(r"greenhouse/field/([0-9a-fA-F]{24})/?gateway/telemetry")
LOG = logging.getLogger("ai-service")


def parse_reading(field_id, payload):
    received_at = datetime.now(timezone.utc)
    data = json.loads(payload)
    if not isinstance(data, dict) or not isinstance(data.get("timestamp"), str):
        raise ValueError("expected a JSON object with a timestamp")

    measured_at = datetime.fromisoformat(data["timestamp"].replace("Z", "+00:00"))
    if measured_at.tzinfo is None:
        raise ValueError("timestamp must include a timezone")

    raw = {}
    quality = {}
    for sensor, config in PHYSICAL_LIMITS.items():
        value = data.get(sensor)
        quality[sensor] = "OK" if physical_filter(value, config) else "INVALID"
        raw[sensor] = float(value) if finite_number(value) else None

    return {
        "field_id": ObjectId(field_id),
        "raw": raw,
        "quality": quality,
        "measured_at": measured_at.astimezone(timezone.utc),
        "received_at": received_at,
    }


def on_connect(client, readings, flags, reason_code, properties):
    if reason_code.is_failure:
        LOG.error("MQTT connection refused: %s", reason_code)
        return
    client.subscribe([(topic, 1) for topic in TOPIC_FILTERS])


def on_subscribe(client, readings, mid, reason_codes, properties):
    for topic, code in zip(TOPIC_FILTERS, reason_codes):
        if code.is_failure:
            LOG.error("Broker rejected subscription to %s: %s", topic, code)
        else:
            LOG.info("Subscribed to %s", topic)


def on_message(client, context, message):
    delivery, windows = context
    match = TOPIC.fullmatch(message.topic)
    if not match:
        return
    try:
        reading = parse_reading(match.group(1), message.payload)
    except (ValueError, OverflowError, RecursionError) as exc:
        LOG.warning("Invalid telemetry on %s: %s", message.topic, exc)
        return

    for sensor, value in reading["raw"].items():
        if reading["quality"][sensor] != "OK":
            continue
        history = windows.history(reading["field_id"], sensor)
        z = zscore(value, history)
        modified = modified_zscore(value, history)
        if (z is not None and abs(z) > ZSCORE_THRESHOLD
                and modified is not None and abs(modified) > MODIFIED_ZSCORE_THRESHOLD):
            reading["quality"][sensor] = "ANOMALY"

    if delivery.store(reading):
        windows.update(reading)
    LOG.info("Processed telemetry from %s measured at %s", message.topic, reading["measured_at"].isoformat())


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    # Reuse the backend's connection settings when running from this repository.
    config = ConfigParser(interpolation=None)
    settings = Path(__file__).resolve().parents[1] / "automation-service/src/main/resources/application.properties"
    if settings.is_file():
        config.read_string("[backend]\n" + settings.read_text(encoding="utf-8"))

    def setting(env, key, default=""):
        return os.getenv(env, config.get("backend", key, fallback=default))

    broker = urlsplit(setting("MQTT_BROKER", "mqtt.broker", "tcp://localhost:1883"))
    if not broker.hostname or broker.scheme not in {"tcp", "mqtt", "ssl", "mqtts"}:
        raise ValueError("MQTT_BROKER must be a tcp://, mqtt://, ssl:// or mqtts:// URL")
    secure = broker.scheme in {"ssl", "mqtts"}
    mongo_uri = setting("SPRING_MONGODB_URI", "spring.mongodb.uri", "mongodb://localhost:27017")
    database = setting("SPRING_MONGODB_DATABASE", "spring.mongodb.database", "smart_greenhouse")

    with MongoClient(mongo_uri, serverSelectionTimeoutMS=5000) as mongo:
        delivery = RuleDelivery(mongo[database]["sensor_readings"], os.getenv(
            "RULE_SERVICE_URL", "http://localhost:8086").rstrip("/") + "/internal/labeled-readings")
        client = mqtt.Client(
            mqtt.CallbackAPIVersion.VERSION2,
            client_id=os.getenv("AI_MQTT_CLIENT_ID", "ai-service"),
            clean_session=False,
            userdata=(delivery, QualityWindows()),
        )
        username = setting("MQTT_USERNAME", "mqtt.username")
        if username:
            client.username_pw_set(username, setting("MQTT_PASSWORD", "mqtt.password"))
        if secure:
            client.tls_set()
        client.on_connect = on_connect
        client.on_subscribe = on_subscribe
        client.on_message = on_message
        client.reconnect_delay_set(min_delay=1, max_delay=30)
        delivery.start()
        try:
            while True:
                client.connect_async(broker.hostname, broker.port or (8883 if secure else 1883))
                try:
                    client.loop_forever(retry_first_connection=True)
                    break
                except PyMongoError:
                    # No PUBACK was sent. The broker can redeliver after we reconnect.
                    LOG.exception("Failed to persist telemetry; reconnecting in five seconds")
                finally:
                    client.disconnect()
                time.sleep(5)
        finally:
            delivery.stop()


if __name__ == "__main__":
    main()
