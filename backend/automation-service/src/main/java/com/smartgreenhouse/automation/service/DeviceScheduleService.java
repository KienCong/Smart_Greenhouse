package com.smartgreenhouse.automation.service;

import com.smartgreenhouse.automation.dto.CreateScheduleRequest;
import com.smartgreenhouse.automation.dto.DeviceCommandResponse;
import com.smartgreenhouse.automation.model.DeviceActivity;
import com.smartgreenhouse.automation.model.DeviceSchedule;
import com.smartgreenhouse.automation.mqtt.MqttConnection;
import com.smartgreenhouse.automation.repository.DeviceScheduleRepository;
import org.bson.types.ObjectId;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

import static com.smartgreenhouse.automation.model.DeviceActivity.CANCEL;
import static com.smartgreenhouse.automation.model.DeviceActivity.FINISHED;
import static com.smartgreenhouse.automation.model.DeviceActivity.RUNNING;
import static com.smartgreenhouse.automation.model.DeviceActivity.WAITING;
import static com.smartgreenhouse.automation.model.DeviceActivity.STARTING;

@Service
public class DeviceScheduleService {

    private final DeviceScheduleRepository repository;
    private final DeviceActivityService activityService;
    private final DeviceCommandService commandService;
    private final MqttConnection mqttConnection;

    public DeviceScheduleService(
            DeviceScheduleRepository repository,
            DeviceActivityService activityService,
            DeviceCommandService commandService,
            MqttConnection mqttConnection) {
        this.repository = repository;
        this.activityService = activityService;
        this.commandService = commandService;
        this.mqttConnection = mqttConnection;
    }

    public synchronized DeviceSchedule create(String fieldId, CreateScheduleRequest request) {

        Instant start = request.startTime().toInstant();

        if (!start.isAfter(Instant.now())) {
            throw new IllegalArgumentException(
                    "startTime must be in the future"
            );
        }

        Instant end = start.plusSeconds(
                request.durationSeconds()
        );

        DeviceSchedule schedule = new DeviceSchedule();

        schedule.setId(new ObjectId().toHexString());
        schedule.setFieldId(fieldId);
        schedule.setDeviceRef(request.deviceRef());
        schedule.setStartTime(start);
        schedule.setEndTime(end);
        schedule.setDurationSeconds(request.durationSeconds());
        schedule.setTriggerType(request.triggerType());

        // Persist waiting before the new schedule can be picked up by the executor.
        activityService.createScheduledActivity(schedule);
        try {
            return repository.insert(schedule);
        } catch (DataAccessException e) {
            try {
                if (!repository.existsById(schedule.getId())) {
                    activityService.transitionSchedule(schedule.getId(), WAITING, CANCEL);
                }
            } catch (DataAccessException recoveryError) {
                e.addSuppressed(recoveryError);
            }
            throw e;
        }
    }

    public List<DeviceSchedule> getSchedulesByField(String fieldId) {
        return repository.findByFieldIdOrderByStartTimeDesc(fieldId);
    }

    public synchronized void delete(String scheduleId) {
        repository.findById(scheduleId).ifPresent(schedule -> {
            DeviceActivity activity = activityService.findScheduledActivity(scheduleId);
            if (activity != null) {
                boolean mayBeOn = RUNNING.equals(activity.state()) || STARTING.equals(activity.state());
                if (mayBeOn && !publish(schedule, "OFF")) {
                    throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                            "Could not turn off the device before cancelling the schedule");
                }
                if (WAITING.equals(activity.state()) || mayBeOn) {
                    activityService.transitionSchedule(scheduleId, activity.state(), CANCEL);
                }
            }
            repository.deleteById(scheduleId);
        });
    }

    public synchronized void execute(DeviceSchedule schedule) {
        String id = schedule.getId();
        DeviceActivity activity = activityService.findScheduledActivity(id);
        Instant now = Instant.now();
        if (activity == null) {
            // Schedules from before activity tracking can still run while their window is open.
            if (!now.isBefore(schedule.getEndTime()) || !repository.existsById(id)) {
                return;
            }
            activity = activityService.createScheduledActivity(schedule);
            now = Instant.now();
        }

        if ("AUTO".equals(schedule.getTriggerType())) {
            if (WAITING.equals(activity.state()) && now.isBefore(schedule.getEndTime())) {
                // Persist the OFF deadline before publishing ON, including across a restart.
                activity = activityService.prepareAutomaticStart(schedule, now);
                if (activity == null) return;
            }
            if (STARTING.equals(activity.state()) || RUNNING.equals(activity.state())) {
                if (!now.isBefore(activity.endTime())) {
                    if (publish(schedule, "OFF")) {
                        activityService.transitionSchedule(id, activity.state(), FINISHED);
                    }
                } else if (STARTING.equals(activity.state()) && publish(schedule, "ON")) {
                    activityService.transitionSchedule(id, STARTING, RUNNING);
                }
                return;
            }
        }
        boolean expired = !now.isBefore(schedule.getEndTime());
        if (WAITING.equals(activity.state())) {
            if (expired) {
                activityService.transitionSchedule(id, WAITING, CANCEL);
            } else if (!now.isBefore(schedule.getStartTime()) && publish(schedule, "ON")) {
                activityService.transitionSchedule(id, WAITING, RUNNING);
            }
        } else if (RUNNING.equals(activity.state()) && expired && publish(schedule, "OFF")) {
            activityService.transitionSchedule(id, RUNNING, FINISHED);
        }
    }

    private boolean publish(DeviceSchedule schedule, String action) {
        if (!mqttConnection.isReady()) {
            return false;
        }
        DeviceCommandResponse response = commandService.sendScheduledCommand(
                schedule.getFieldId(), schedule.getDeviceRef(), action);
        return "SENT".equals(response.source()) || "ACKNOWLEDGED".equals(response.source());
    }
}
