package com.smartgreenhouse.automation.dto;

import org.springframework.data.annotation.Id;

import java.time.Instant;

public record DeviceActivityResponse(
        @Id String id,
        String fieldId,
        String deviceId,
        String deviceType,
        Instant startTime,
        Instant endTime,
        Double durationSeconds,
        String triggerType,
        String state
) {
}
