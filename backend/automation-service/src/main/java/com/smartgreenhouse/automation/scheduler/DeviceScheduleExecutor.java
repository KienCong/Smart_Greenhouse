package com.smartgreenhouse.automation.scheduler;

import com.smartgreenhouse.automation.model.DeviceSchedule;
import com.smartgreenhouse.automation.repository.DeviceScheduleRepository;
import com.smartgreenhouse.automation.service.DeviceScheduleService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;

@Component
public class DeviceScheduleExecutor {

    private static final Logger log = LoggerFactory.getLogger(DeviceScheduleExecutor.class);

    private final DeviceScheduleRepository scheduleRepository;
    private final DeviceScheduleService scheduleService;

    public DeviceScheduleExecutor(
            DeviceScheduleRepository scheduleRepository,
            DeviceScheduleService scheduleService) {
        this.scheduleRepository = scheduleRepository;
        this.scheduleService = scheduleService;
    }

    @Scheduled(fixedDelay = 1000)
    public void executeSchedules() {
        for (DeviceSchedule schedule : scheduleRepository.findByStartTimeLessThanEqual(Instant.now())) {
            try {
                scheduleService.execute(schedule);
            } catch (RuntimeException e) {
                log.warn("Could not execute device schedule {}", schedule.getId(), e);
            }
        }
    }
}
