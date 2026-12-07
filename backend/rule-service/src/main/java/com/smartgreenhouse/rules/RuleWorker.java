package com.smartgreenhouse.rules;

import com.mongodb.MongoWriteException;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.model.UpdateOptions;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoOperations;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Date;
import java.util.Locale;

import static com.mongodb.client.model.Filters.*;
import static com.mongodb.client.model.Sorts.*;

@Component
public class RuleWorker {
    private final MongoCollection<Document> rules;
    private final MongoCollection<Document> states;
    private final MongoCollection<Document> schedules;
    private final MongoCollection<Document> activities;

    public RuleWorker(MongoOperations mongo) {
        rules = mongo.getCollection(RuleService.COLLECTION);
        states = mongo.getCollection("rule_device_state");
        schedules = mongo.getCollection("device_schedules");
        activities = mongo.getCollection("device_activity");
    }

    @Scheduled(fixedDelay = 30000)
    public void recoverPendingSchedules() {
        // Also deliver schedules reserved before a previous process stopped.
        for (Document state : states.find(exists("pending"))) {
            deliver(state.getString("_id"), state.get("pending", Document.class));
        }
    }

    public void accept(Document reading) {
        for (Document rule : rules.find(and(eq("field_id", reading.getObjectId("field_id")),
                ne("enabled", false))).sort(ascending("_id"))) {
            evaluateRule(rule, reading);
        }
    }

    static boolean matches(String device, double threshold, Document reading) {
        boolean pump = device.startsWith("PUMP_");
        if (!pump && !device.startsWith("FAN_")) return false;
        String[] keys = pump ? new String[]{"soilMoisture", "soil_moisture_pct", "soil_moisture"}
                             : new String[]{"temperature", "air_temperature_c", "air_temperature"};
        Document raw = reading.get("raw", Document.class);
        Document quality = reading.get("quality", Document.class);
        if (raw == null || quality == null) return false;
        for (String key : keys) {
            if (raw.get(key) instanceof Number value) {
                if (!(quality.get(key) instanceof String flag) || !"OK".equalsIgnoreCase(flag)) return false;
                double measured = value.doubleValue();
                return Double.isFinite(measured) && (pump ? measured < threshold : measured > threshold);
            }
        }
        return false;
    }

    private void evaluateRule(Document rule, Document reading) {
        String device = rule.getString("device_id").toUpperCase(Locale.ROOT).replace('-', '_');
        Date measured = reading.getDate("measured_at");
        if (measured == null || !matches(device, ((Number) rule.get("thresholds")).doubleValue(), reading)) return;
        String field = rule.getObjectId("field_id").toHexString();
        String key = field + "/" + device;
        Document previous = states.find(eq("_id", key)).first();
        Instant now = Instant.now();
        if (previous != null) {
            if (previous.containsKey("pending") || previous.getDate("busy_until").toInstant().isAfter(now)
                    || !measured.after(previous.getDate("last_measured_at"))) return;
            // A delayed OFF must complete before another automatic run starts.
            if (activities.find(and(eq("_id", previous.get("schedule_id")), in("state", "starting", "running"))).first() != null) return;
        }

        int duration = ((Number) rule.get("duration_seconds")).intValue();
        Date end = Date.from(now.plusSeconds(duration));
        ObjectId scheduleId = new ObjectId();
        Document schedule = new Document("_id", scheduleId).append("field_id", field)
                .append("device_ref", device).append("start_time", Date.from(now)).append("end_time", end)
                .append("duration_seconds", duration).append("trigger_type", "AUTO")
                .append("rule_id", rule.get("_id")).append("reading_id", reading.get("_id"));
        Document reservation = new Document("last_measured_at", measured).append("busy_until", end)
                .append("schedule_id", scheduleId).append("pending", schedule);
        if (previous == null) {
            try {
                states.insertOne(reservation.append("_id", key));
            } catch (MongoWriteException e) {
                if (e.getError().getCode() == 11000) return;
                throw e;
            }
        } else if (states.updateOne(and(eq("_id", key), eq("schedule_id", previous.get("schedule_id"))),
                new Document("$set", reservation)).getModifiedCount() == 0) {
            return;
        }
        deliver(key, schedule);
    }

    private void deliver(String key, Document schedule) {
        // The automation-service executor owns MQTT dispatch, including OFF after restart.
        schedules.updateOne(eq("_id", schedule.get("_id")), new Document("$setOnInsert", schedule),
                new UpdateOptions().upsert(true));
        states.updateOne(and(eq("_id", key), eq("pending._id", schedule.get("_id"))),
                new Document("$unset", new Document("pending", "")));
    }
}
