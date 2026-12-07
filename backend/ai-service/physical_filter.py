from quality_windows import finite_number

PHYSICAL_LIMITS = {
    "temperature": {"min_value": -40, "max_value": 80},
    "relativeHumidity": {"min_value": 0, "max_value": 100},
    "lightLux": {"min_value": 0, "max_value": 65535},
    "soilMoisture": {"min_value": 0, "max_value": 100},
}


def physical_filter(value, config):
    if not finite_number(value):
        return False
    return config["min_value"] <= value <= config["max_value"]
