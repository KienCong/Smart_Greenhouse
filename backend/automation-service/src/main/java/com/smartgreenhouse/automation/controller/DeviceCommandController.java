package com.smartgreenhouse.automation.controller;

import com.smartgreenhouse.automation.dto.CreateCommandRequest;
import com.smartgreenhouse.automation.dto.DeviceCommandResponse;
import com.smartgreenhouse.automation.service.DeviceCommandService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/automation")
@CrossOrigin(origins = "*")
public class DeviceCommandController {

    private final DeviceCommandService service;

    public DeviceCommandController(DeviceCommandService service) {
        this.service = service;
    }

    // Send ON/OFF command
    @PostMapping("/devices/{deviceId}/commands")
    public ResponseEntity<DeviceCommandResponse> sendCommand(
            @PathVariable String deviceId,
            @Valid @RequestBody CreateCommandRequest request) {

        DeviceCommandResponse response =
                service.sendCommand(deviceId, request);

        return ResponseEntity
                .status(HttpStatus.ACCEPTED)
                .body(response);
    }
}
