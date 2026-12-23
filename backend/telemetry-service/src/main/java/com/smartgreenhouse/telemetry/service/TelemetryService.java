package com.smartgreenhouse.telemetry.service;

import com.smartgreenhouse.telemetry.entity.SensorReading;
import com.smartgreenhouse.telemetry.dto.response.*;

import org.bson.types.ObjectId;

import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;

import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class TelemetryService {

    // Tên trường hiện tại đứng đầu, sau đó là các tên cũ (khớp SENSOR_READING_KEYS ở FE).
    private static final List<List<String>> SENSOR_KEYS = List.of(
            List.of("temperature", "air_temperature_c", "air_temperature"),
            List.of("relativeHumidity", "air_humidity_pct", "air_humidity"),
            List.of("soilMoisture", "soil_moisture_pct", "soil_moisture"),
            List.of("lightLux", "light_lux", "light_intensity")
    );

    private final MongoTemplate mongoTemplate;

    public TelemetryService(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    // =========================================
    // 1. GET LATEST - ALL FIELDS
    // =========================================

    public Optional<TelemetryResponse> getLatest() {

        Query query = new Query();

        query.with(Sort.by(
                Sort.Direction.DESC,
                "measuredAt", "_id"
        ));

        query.limit(1);

        SensorReading reading = mongoTemplate.findOne(
                query,
                SensorReading.class
        );

        return Optional.ofNullable(reading).map(this::toResponse);
    }


    // =========================================
    // 2. GET HISTORY BY FIELD
    // =========================================

    public TelemetryHistoryResponse getHistory(
            String fieldId,
            Instant from,
            Instant to,
            int page,
            int size
    ) {

        ObjectId objectId = validateFieldId(fieldId);

        validateTimeRange(from, to);

        if (page < 0) {
            throw new IllegalArgumentException(
                    "Page must be >= 0"
            );
        }

        if (size < 1 || size > 1000) {
            throw new IllegalArgumentException(
                    "Size must be between 1 and 1000"
            );
        }

        Criteria criteria = Criteria.where("fieldId").is(objectId);

        if (from != null || to != null) {
            criteria = addTimeCriteria(criteria, from, to);
        }

        Query query = new Query(criteria);

        query.with(Sort.by(
                Sort.Direction.DESC,
                "measuredAt"
        ));

        query.skip((long) page * size);
        query.limit(size);

        List<SensorReading> readings = mongoTemplate.find(
                query,
                SensorReading.class
        );

        long totalElements = mongoTemplate.count(
                new Query(criteria),
                SensorReading.class
        );

        List<TelemetryResponse> responses = readings.stream()
                .map(this::toResponse)
                .toList();

        return new TelemetryHistoryResponse(
                fieldId,
                totalElements,
                page,
                size,
                responses
        );
    }


    // =========================================
    // 3. GET SUMMARY
    // =========================================

    public TelemetrySummaryResponse getSummary(
            String fieldId,
            Instant from,
            Instant to
    ) {

        ObjectId objectId = validateFieldId(fieldId);

        validateTimeRange(from, to);

        Criteria criteria = Criteria.where("fieldId").is(objectId);

        if (from != null || to != null) {
            criteria = addTimeCriteria(criteria, from, to);
        }

        List<SensorReading> readings = mongoTemplate.find(
                new Query(criteria),
                SensorReading.class
        );

        Map<String, TelemetrySummaryResponse.SensorStatistics>
                statistics = new LinkedHashMap<>();

        for (List<String> keys : SENSOR_KEYS) {

            String sensor = keys.get(0);

            List<Double> values = readings.stream()
                    .filter(reading -> !isInvalid(reading.getQuality(), keys))
                    .map(reading -> getNumericValue(
                            reading.getRaw(), keys
                    ))
                    .filter(Objects::nonNull)
                    .filter(Double::isFinite)
                    .toList();

            if (values.isEmpty()) {
                statistics.put(
                        sensor,
                        new TelemetrySummaryResponse.SensorStatistics(
                                null, null, null
                        )
                );
                continue;
            }

            double average = values.stream()
                    .mapToDouble(Double::doubleValue)
                    .average()
                    .orElse(0);

            double min = values.stream()
                    .mapToDouble(Double::doubleValue)
                    .min()
                    .orElse(0);

            double max = values.stream()
                    .mapToDouble(Double::doubleValue)
                    .max()
                    .orElse(0);

            statistics.put(
                    sensor,
                    new TelemetrySummaryResponse.SensorStatistics(
                            average,
                            min,
                            max
                    )
            );
        }

        return new TelemetrySummaryResponse(
                fieldId,
                from,
                to,
                readings.size(),
                statistics
        );
    }


    // =========================================
    // HELPER METHODS
    // =========================================

    private ObjectId validateFieldId(String fieldId) {

        if (!ObjectId.isValid(fieldId)) {
            throw new IllegalArgumentException(
                    "Invalid fieldId: " + fieldId
            );
        }

        return new ObjectId(fieldId);
    }


    private void validateTimeRange(Instant from, Instant to) {

        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException(
                    "'from' must be before or equal to 'to'"
            );
        }
    }


    private Criteria addTimeCriteria(
            Criteria criteria,
            Instant from,
            Instant to
    ) {

        Criteria timeCriteria = Criteria.where("measuredAt");

        if (from != null && to != null) {
            timeCriteria.gte(from).lte(to);
        } else if (from != null) {
            timeCriteria.gte(from);
        } else {
            timeCriteria.lte(to);
        }

        return new Criteria().andOperator(
                criteria,
                timeCriteria
        );
    }


    private boolean isInvalid(
            Map<String, ?> quality,
            List<String> keys
    ) {

        return quality != null && keys.stream()
                .map(quality::get)
                .filter(Objects::nonNull)
                .anyMatch(flag -> "INVALID".equalsIgnoreCase(
                        flag.toString().trim()
                ));
    }


    private Double getNumericValue(
            Map<String, Object> raw,
            List<String> keys
    ) {

        if (raw == null) {
            return null;
        }

        for (String key : keys) {
            if (raw.get(key) instanceof Number number) {
                return number.doubleValue();
            }
        }

        return null;
    }


    private TelemetryResponse toResponse(SensorReading reading) {

        return new TelemetryResponse(
                reading.getId() != null
                        ? reading.getId().toHexString()
                        : null,

                reading.getFieldId() != null
                        ? reading.getFieldId().toHexString()
                        : null,

                reading.getMessageId(),

                reading.getRaw(),
                reading.getQuality(),
                reading.getDecisionValues(),

                reading.getMeasuredAt(),
                reading.getReceivedAt()
        );
    }
}