package com.smartgreenhouse.rules;

import com.fasterxml.jackson.annotation.JsonProperty;

public record Rule(@JsonProperty("_id") String id, @JsonProperty("field_id") String fieldId,
                   @JsonProperty("device_id") String deviceId, double thresholds,
                   @JsonProperty("duration_seconds") int durationSeconds, boolean enabled) {}
