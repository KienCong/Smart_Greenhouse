package com.smartgreenhouse.automation.mqtt;

import com.smartgreenhouse.automation.model.deviceCommand;
import org.eclipse.paho.client.mqttv3.MqttMessage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;

@Component
public class MqttCommandPublisher {

    private final MqttConnection connection;
    private final ObjectMapper objectMapper;
    private final String topicPrefix;

    public MqttCommandPublisher(
            MqttConnection connection,
            ObjectMapper objectMapper,
            @Value("${mqtt.topic-prefix}") String topicPrefix) {

        this.connection = connection;
        this.objectMapper = objectMapper;
        this.topicPrefix = topicPrefix;
    }

    public void publish(deviceCommand command) throws Exception {

        String topic = topicPrefix + "/"
                + command.getFieldId()
                + "/devices/"
                + command.getDeviceId()
                + "/command";

        byte[] payload = objectMapper.writeValueAsBytes(
                Map.of(
                        "commandId", command.getId(),
                        "deviceId", command.getDeviceId(),
                        "action", command.getAction()
                )
        );

        MqttMessage message = new MqttMessage(payload);
        message.setQos(1);
        message.setRetained(false);

        connection.publish(topic, message);
    }
}
