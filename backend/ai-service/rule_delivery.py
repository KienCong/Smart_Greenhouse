"""Deliver newly labeled sensor readings to the rule service in insertion order."""

import json
import logging
from datetime import timezone
from threading import Event, Thread
from urllib.request import Request, urlopen

from pymongo.errors import PyMongoError

LOG = logging.getLogger("ai-service")


class RuleDelivery:
    def __init__(self, readings, url):
        self.readings = readings
        self.url = url
        self.wake = Event()
        self.stopping = Event()
        self.thread = Thread(target=self._run, name="rule-delivery", daemon=True)

    def start(self):
        self.wake.set()  # Recover unsent readings after a restart.
        self.thread.start()

    def stop(self):
        self.stopping.set()
        self.wake.set()
        self.thread.join(timeout=10)

    def store(self, reading):
        sample = {key: reading[key] for key in ("field_id", "measured_at", "raw")}
        result = self.readings.update_one(sample, {"$setOnInsert": {**reading, "rule_pending": True}}, upsert=True)
        self.wake.set()
        return result.upserted_id is not None

    def _send(self, row):
        # PyMongo returns naive UTC datetimes by default.
        measured_at = row["measured_at"].replace(tzinfo=timezone.utc)
        event = {"_id": str(row["_id"]), "field_id": str(row["field_id"]),
                 "measured_at": measured_at.isoformat(), "raw": row["raw"], "quality": row.get("quality", {})}
        request = Request(self.url, data=json.dumps(event, allow_nan=False).encode(),
                          headers={"Content-Type": "application/json"}, method="POST")
        with urlopen(request, timeout=5) as response:
            if response.status != 204:
                raise OSError(f"Unexpected rule-service status {response.status}")

    def _run(self):
        try:
            self.readings.create_index([("rule_pending", 1), ("_id", 1)],
                                       partialFilterExpression={"rule_pending": True})
        except PyMongoError as exc:
            LOG.warning("Could not create pending-reading index: %s", exc)
        while not self.stopping.is_set():
            self.wake.wait()
            self.wake.clear()
            if self.stopping.is_set():
                return
            try:
                for row in self.readings.find({"rule_pending": True}).sort("_id", 1):
                    if self.stopping.is_set():
                        return
                    self._send(row)
                    self.readings.update_one({"_id": row["_id"]}, {"$unset": {"rule_pending": ""}})
            except (OSError, PyMongoError) as exc:
                LOG.warning("Rule delivery failed, retrying: %s", exc)
                self.stopping.wait(5)
                self.wake.set()
