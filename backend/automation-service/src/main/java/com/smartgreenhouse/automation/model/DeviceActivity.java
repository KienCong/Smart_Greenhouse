package com.smartgreenhouse.automation.model;

import org.bson.types.ObjectId;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.data.mongodb.core.mapping.Field;

import java.time.Instant;

@Document(collection = "device_activity")
public record DeviceActivity(
        @Id ObjectId id,
        @Field("field_id") ObjectId fieldId,
        @Field("device_id") ObjectId deviceId,
        @Field("start_time") Instant startTime,
        @Field("end_time") Instant endTime,
        @Field("duration_seconds") Double durationSeconds,
        @Field("trigger_type") String triggerType,
        String state
) {
    public static final String WAITING = "waiting";
    public static final String STARTING = "starting";
    public static final String RUNNING = "running";
    public static final String CANCEL = "cancel";
    public static final String FINISHED = "finished";
}
