package com.smartgreenhouse.rules;

import com.mongodb.client.MongoCollection;
import com.mongodb.client.model.FindOneAndUpdateOptions;
import com.mongodb.client.model.ReturnDocument;
import org.bson.Document;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.MongoOperations;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import static com.mongodb.client.model.Filters.eq;

@Service
public class RuleService {
    static final String COLLECTION = "automation_rules";
    private final MongoCollection<Document> rules;

    public RuleService(MongoOperations mongo) {
        rules = mongo.getCollection(COLLECTION);
    }

    private Document fields(RuleDefinition input) {
        if (!Double.isFinite(input.thresholds())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "thresholds must be finite");
        }
        Document fields = new Document("field_id", new ObjectId(input.fieldId()))
                .append("device_id", input.deviceId()).append("thresholds", input.thresholds())
                .append("duration_seconds", input.durationSeconds());
        if (input.enabled() != null) fields.put("enabled", input.enabled());
        return fields;
    }

    public Rule create(RuleDefinition input) {
        Document rule = fields(input).append("_id", new ObjectId());
        rule.putIfAbsent("enabled", true);
        rules.insertOne(rule);
        return response(rule);
    }

    public Rule get(String id) {
        return response(rules.find(eq("_id", objectId(id))).first());
    }

    public Rule update(String id, RuleDefinition input) {
        return change(id, fields(input));
    }

    public Rule setEnabled(String id, boolean enabled) {
        return change(id, new Document("enabled", enabled));
    }

    private Rule change(String id, Document fields) {
        return response(rules.findOneAndUpdate(eq("_id", objectId(id)), new Document("$set", fields),
                new FindOneAndUpdateOptions().returnDocument(ReturnDocument.AFTER)));
    }

    private static ObjectId objectId(String id) {
        if (!ObjectId.isValid(id)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid rule ID");
        return new ObjectId(id);
    }

    private static Rule response(Document rule) {
        if (rule == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Rule not found");
        return new Rule(rule.getObjectId("_id").toHexString(), rule.getObjectId("field_id").toHexString(),
                rule.getString("device_id"), ((Number) rule.get("thresholds")).doubleValue(),
                ((Number) rule.get("duration_seconds")).intValue(), rule.getBoolean("enabled", true));
    }
}
