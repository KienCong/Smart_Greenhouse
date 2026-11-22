package com.smartgreenhouse.automation.service;

import com.smartgreenhouse.automation.dto.DeviceActivityResponse;
import com.smartgreenhouse.automation.model.DeviceActivity;
import com.smartgreenhouse.automation.model.DeviceSchedule;
import jakarta.annotation.PostConstruct;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort.Direction;
import org.springframework.data.mongodb.core.MongoOperations;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.data.mongodb.core.aggregation.AggregationOperation;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.data.mongodb.core.index.PartialIndexFilter;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.data.mongodb.core.schema.JsonSchemaObject.Type;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

@Service
public class DeviceActivityService {

    private static final Logger log = LoggerFactory.getLogger(DeviceActivityService.class);

    private final MongoOperations mongo;

    public DeviceActivityService(MongoOperations mongo) {
        this.mongo = mongo;
    }

    public List<DeviceActivityResponse> getByField(String fieldId, String type, int page, int size) {
        if (!ObjectId.isValid(fieldId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid fieldId");
        }
        if (page < 0 || size < 1 || size > 1000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Page must be >= 0 and size must be between 1 and 1000");
        }

        List<AggregationOperation> operations = new ArrayList<>();
        operations.add(Aggregation.match(Criteria.where("field_id").is(new ObjectId(fieldId))));
        operations.add(Aggregation.lookup("devices", "device_id", "_id", "device"));
        operations.add(Aggregation.unwind("device", true));
        if (type != null) {
            String normalizedType = type.trim().toUpperCase(Locale.ROOT);
            if (!normalizedType.equals("PUMP") && !normalizedType.equals("FAN")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Type must be PUMP or FAN");
            }
            operations.add(Aggregation.match(Criteria.where("device.type").is(normalizedType)));
        }
        operations.add(Aggregation.sort(Direction.DESC, "start_time", "_id"));
        operations.add(Aggregation.skip((long) page * size));
        operations.add(Aggregation.limit(size));
        operations.add(Aggregation.project("state")
                .and("field_id").as("fieldId")
                .and("device_id").as("deviceId")
                .and("device.type").as("deviceType")
                .and("start_time").as("startTime")
                .and("end_time").as("endTime")
                .and("duration_seconds").as("durationSeconds")
                .and("trigger_type").as("triggerType"));

        return mongo.aggregate(Aggregation.newAggregation(operations), mongo.getCollectionName(DeviceActivity.class),
                DeviceActivityResponse.class).getMappedResults();
    }

    @PostConstruct
    void createOpenActivityIndex() {
        try {
            mongo.indexOps(DeviceActivity.class).createIndex(new Index()
                    .on("field_id", Direction.ASC)
                    .on("device_id", Direction.ASC)
                    .named("open_activity_by_field_and_device")
                    .unique()
                    .partial(PartialIndexFilter.of(new Document("end_time", null)
                            .append("start_time", new Document("$type", "date")))));
        } catch (DataAccessException e) {
            log.warn("Could not create the open device activity index", e);
        }
    }

    public void record(String fieldId, String deviceCode, String action, Instant at) {
        if (!ObjectId.isValid(fieldId)) {
            log.warn("Cannot record device activity for invalid field ID {}", fieldId);
            return;
        }

        ObjectId fieldRef = new ObjectId(fieldId);
        ObjectId deviceRef = findDeviceRef(fieldRef, deviceCode);
        if (deviceRef == null) {
            log.warn("Cannot record device activity for unregistered device {} in field {}", deviceCode, fieldId);
            return;
        }

        Query openActivity = Query.query(Criteria.where("fieldId").is(fieldRef)
                .and("deviceId").is(deviceRef)
                .and("endTime").isNull()
                .and("startTime").type(Type.DATE));
        switch (action) {
            case "ON" -> startActivity(openActivity, at);
            case "OFF" -> endActivity(openActivity, at);
        }
    }

    public DeviceActivity createScheduledActivity(DeviceSchedule schedule) {
        if (!ObjectId.isValid(schedule.getFieldId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid fieldId");
        }
        ObjectId fieldRef = new ObjectId(schedule.getFieldId());
        ObjectId deviceRef = findDeviceRef(fieldRef, schedule.getDeviceRef());
        if (deviceRef == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Device not found in field");
        }
        // A shared _id links a schedule to its activity across scheduler runs and restarts.
        return mongo.insert(new DeviceActivity(new ObjectId(schedule.getId()), fieldRef, deviceRef,
                schedule.getStartTime(), schedule.getEndTime(), (double) schedule.getDurationSeconds(),
                "AUTO".equals(schedule.getTriggerType()) ? "AUTO" : "MANUAL", DeviceActivity.WAITING));
    }

    public DeviceActivity findScheduledActivity(String scheduleId) {
        return mongo.findById(new ObjectId(scheduleId), DeviceActivity.class);
    }

    public void transitionSchedule(String scheduleId, String currentState, String nextState) {
        Query query = Query.query(Criteria.where("id").is(new ObjectId(scheduleId))
                .and("state").is(currentState));
        mongo.updateFirst(query, new Update().set("state", nextState), DeviceActivity.class);
    }

    public DeviceActivity prepareAutomaticStart(DeviceSchedule schedule, Instant start) {
        Query waiting = Query.query(Criteria.where("id").is(new ObjectId(schedule.getId()))
                .and("state").is(DeviceActivity.WAITING));
        Update update = new Update().set("state", DeviceActivity.STARTING).set("startTime", start)
                .set("endTime", start.plusSeconds(schedule.getDurationSeconds()));
        return mongo.findAndModify(waiting, update,
                FindAndModifyOptions.options().returnNew(true), DeviceActivity.class);
    }

    private ObjectId findDeviceRef(ObjectId fieldRef, String deviceCode) {
        List<String> codes = List.of(deviceCode);
        if (deviceCode.matches("(PUMP|FAN)_[0-9]+")) {
            codes = List.of(deviceCode, deviceCode.toLowerCase(Locale.ROOT).replace('_', '-'));
        }
        Query deviceQuery = Query.query(Criteria.where("field_id").in(fieldRef, fieldRef.toHexString())
                .orOperator(Criteria.where("device_id").in(codes),
                        Criteria.where("device_name").in(codes)));
        deviceQuery.fields().include("_id");
        Document device = mongo.findOne(deviceQuery, Document.class, "devices");
        return device != null && device.get("_id") instanceof ObjectId id ? id : null;
    }

    private void startActivity(Query openActivity, Instant at) {
        Update start = new Update()
                .setOnInsert("startTime", at)
                .setOnInsert("endTime", null)
                .setOnInsert("durationSeconds", null)
                .setOnInsert("triggerType", "MANUAL")
                .set("state", DeviceActivity.RUNNING);
        try {
            mongo.upsert(openActivity, start, DeviceActivity.class);
        } catch (DuplicateKeyException e) {
            // A concurrent ON may have already opened the activity.
            if (!mongo.exists(openActivity, DeviceActivity.class)) {
                throw e;
            }
        }
    }

    private void endActivity(Query openActivity, Instant at) {
        DeviceActivity activity = mongo.findOne(openActivity, DeviceActivity.class);
        if (activity == null || at.isBefore(activity.startTime())) {
            return;
        }

        Query stillOpen = Query.query(Criteria.where("id").is(activity.id()).and("endTime").isNull());
        Update end = new Update()
                .set("endTime", at)
                .set("durationSeconds", Duration.between(activity.startTime(), at).toMillis() / 1000.0)
                .set("state", DeviceActivity.FINISHED);
        mongo.updateFirst(stillOpen, end, DeviceActivity.class);
    }
}
