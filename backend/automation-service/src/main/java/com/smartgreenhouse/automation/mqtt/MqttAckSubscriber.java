package com.smartgreenhouse.automation.mqtt;

import com.smartgreenhouse.automation.service.DeviceCommandService;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;

@Component
public class MqttAckSubscriber {

    private final MqttConnection connection;
    private final ObjectMapper mapper;
    private final DeviceCommandService service;

    public MqttAckSubscriber(
            MqttConnection connection,
            ObjectMapper mapper,
            DeviceCommandService service) {

        this.connection = connection;
        this.mapper = mapper;
        this.service = service;
    }

    @PostConstruct
    public void subscribe() {
        connection.setAckListener((receivedTopic, message) -> {
            try {
                String json = new String(
                        message.getPayload(),
                        StandardCharsets.UTF_8
                );

                JsonNode payload = mapper.readTree(json);

                String commandId =
                        payload.path("commandId").asText();

                String status =
                        payload.path("status").asText();

                service.acknowledge(commandId, status);

            } catch (Exception e) {
                System.err.println(
                        "Invalid MQTT ACK: " + e.getMessage()
                );
            }
        });
    }
}
