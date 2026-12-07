"""Per-field FIFO histories of accepted sensor measurements."""

from collections import deque
import json
import math
from pathlib import Path

WINDOW_SIZES = {"temperature": 24, "relativeHumidity": 24, "lightLux": 12, "soilMoisture": 72}


def finite_number(value):
    try:
        return type(value) in (int, float) and math.isfinite(value)
    except OverflowError:
        return False


class QualityWindows:
    def __init__(self, seed_path=Path(__file__).with_name("mock_windows.json")):
        self.seed = json.loads(seed_path.read_text(encoding="utf-8"))
        for sensor, size in WINDOW_SIZES.items():
            values = self.seed.get(sensor)
            if not isinstance(values, list) or len(values) != size or not all(map(finite_number, values)):
                raise ValueError(f"Expected {size} finite seed values for {sensor}")
        self.fields = {}

    def _windows(self, field_id):
        if field_id not in self.fields:
            self.fields[field_id] = {
                sensor: deque(self.seed[sensor], maxlen=size) for sensor, size in WINDOW_SIZES.items()
            }
        return self.fields[field_id]

    def history(self, field_id, sensor):
        """Return a snapshot, oldest first, for use before classifying a new sample."""
        return tuple(self._windows(field_id)[sensor])

    def update(self, reading):
        for sensor, window in self._windows(reading["field_id"]).items():
            value = reading["raw"].get(sensor)
            if reading["quality"].get(sensor) == "OK" and finite_number(value):
                window.append(value)
