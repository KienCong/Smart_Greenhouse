package com.smartgreenhouse.automation.service;

import com.smartgreenhouse.automation.dto.CreateCommandRequest;
import com.smartgreenhouse.automation.dto.DeviceCommandResponse;
import com.smartgreenhouse.automation.model.deviceCommand;
import com.smartgreenhouse.automation.mqtt.MqttCommandPublisher;
import com.smartgreenhouse.automation.repository.DeviceCommandRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoOperations;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
public class DeviceCommandService {

    private static final Logger log = LoggerFactory.getLogger(DeviceCommandService.class);

    private final DeviceCommandRepository repository;
    private final MqttCommandPublisher publisher;
    private final MongoOperations mongo;
    private final DeviceActivityService activityService;

    public DeviceCommandService(
            DeviceCommandRepository repository,
            MqttCommandPublisher publisher,
            MongoOperations mongo,
            DeviceActivityService activityService) {
        this.repository = repository;
        this.publisher = publisher;
        this.mongo = mongo;
        this.activityService = activityService;
    }

    public DeviceCommandResponse sendCommand(
            String deviceId,
            CreateCommandRequest request) {

        if (!deviceId.matches("[A-Za-z0-9_-]+")
                || !request.fieldId().matches("[A-Za-z0-9_-]+")) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Invalid deviceId or fieldId");
        }

        return send(new deviceCommand(deviceId, request.fieldId(), request.action(), "MANUAL"), true);
    }

    public DeviceCommandResponse sendScheduledCommand(
            String fieldId,
            String deviceId,
            String action) {
        return send(new deviceCommand(deviceId, fieldId, action, "MANUAL"), false);
    }

    // Keep direct MQTT dispatches and their activity updates in order.
    private synchronized DeviceCommandResponse send(deviceCommand command, boolean recordDirectActivity) {
        command = repository.save(command);
        Instant sentAt = null;
        try {
            publisher.publish(command);
            sentAt = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        } catch (Exception e) {
            log.warn("Could not publish device command {}", command.getId(), e);
        }

        String status = sentAt == null ? "FAILED" : "SENT";
        String commandId = command.getId();
        deviceCommand result = updateStatus(
                Query.query(Criteria.where("id").is(commandId).and("status").is("PENDING")),
                status);
        if (result == null) {
            result = findCommand(commandId);
        }
        if (recordDirectActivity && sentAt != null && !"FAILED".equals(result.getStatus())) {
            try {
                activityService.record(result.getFieldId(), result.getDeviceId(), result.getAction(), sentAt);
            } catch (DataAccessException e) {
                log.error("Could not record device activity for published command {}", commandId, e);
            }
        }
        return DeviceCommandResponse.from(result);
    }

    public DeviceCommandResponse getCommand(String commandId) {
        return DeviceCommandResponse.from(findCommand(commandId));
    }

    private deviceCommand findCommand(String commandId) {
        return repository.findById(commandId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Command not found"));
    }

    public List<DeviceCommandResponse> getDeviceHistory(
            String deviceId) {

        return repository
                .findByDeviceIdOrderByCreatedAtDesc(deviceId)
                .stream()
                .map(DeviceCommandResponse::from)
                .toList();
    }

    public List<DeviceCommandResponse> getFieldHistory(
            String fieldId) {

        return repository
                .findByFieldIdOrderByCreatedAtDesc(fieldId)
                .stream()
                .map(DeviceCommandResponse::from)
                .toList();
    }

    public void acknowledge(
            String commandId,
            String status) {

        if (!"ACKNOWLEDGED".equals(status) && !"FAILED".equals(status)) {
            return;
        }

        Query query = Query.query(Criteria.where("id").is(commandId)
                .and("status").in("PENDING", "SENT", null));
        mongo.updateFirst(query, new Update().set("status", status), deviceCommand.class);
    }

    private deviceCommand updateStatus(Query query, String status) {
        Update update = new Update().set("status", status);
        return mongo.findAndModify(query, update,
                FindAndModifyOptions.options().returnNew(true), deviceCommand.class);
    }
}
