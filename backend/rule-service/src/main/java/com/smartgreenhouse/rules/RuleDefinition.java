package com.smartgreenhouse.rules;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;

public record RuleDefinition(
        @JsonProperty("field_id") @NotBlank @Pattern(regexp = "[a-fA-F0-9]{24}") String fieldId,
        @JsonProperty("device_id") @NotBlank @Pattern(regexp = "(?i)(pump|fan)[_-][0-9]+") String deviceId,
        @NotNull Double thresholds,
        @JsonProperty("duration_seconds") @NotNull @Positive Integer durationSeconds,
        Boolean enabled) {}
