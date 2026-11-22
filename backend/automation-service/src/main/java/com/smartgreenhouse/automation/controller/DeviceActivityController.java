package com.smartgreenhouse.automation.controller;

import com.smartgreenhouse.automation.dto.DeviceActivityResponse;
import com.smartgreenhouse.automation.service.DeviceActivityService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/automation/fields/{fieldId}/activities")
@CrossOrigin(origins = "*")
public class DeviceActivityController {

    private final DeviceActivityService service;

    public DeviceActivityController(DeviceActivityService service) {
        this.service = service;
    }

    @GetMapping
    public List<DeviceActivityResponse> getByField(
            @PathVariable String fieldId,
            @RequestParam(required = false) String type,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "100") int size) {
        return service.getByField(fieldId, type, page, size);
    }
}
