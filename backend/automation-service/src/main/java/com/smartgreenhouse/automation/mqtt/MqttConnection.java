package com.smartgreenhouse.automation.mqtt;

import jakarta.annotation.PreDestroy;
import org.eclipse.paho.client.mqttv3.IMqttDeliveryToken;
import org.eclipse.paho.client.mqttv3.IMqttMessageListener;
import org.eclipse.paho.client.mqttv3.MqttCallback;
import org.eclipse.paho.client.mqttv3.MqttClient;
import org.eclipse.paho.client.mqttv3.MqttConnectOptions;
import org.eclipse.paho.client.mqttv3.MqttException;
import org.eclipse.paho.client.mqttv3.MqttMessage;
import org.eclipse.paho.client.mqttv3.MqttTopic;
import org.eclipse.paho.client.mqttv3.persist.MemoryPersistence;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class MqttConnection {

    private static final Logger log = LoggerFactory.getLogger(MqttConnection.class);
    private final MqttClient client;
    private final MqttConnectOptions options;
    private final String ackTopic;
    private volatile boolean ready;

    public MqttConnection(
            @Value("${mqtt.broker}") String broker,
            @Value("${mqtt.client-id}") String clientId,
            @Value("${mqtt.username}") String username,
            @Value("${mqtt.password}") String password,
            @Value("${mqtt.topic-prefix}") String topicPrefix
    ) throws MqttException {
        client = new MqttClient(broker, clientId, new MemoryPersistence());
        client.setTimeToWait(10_000);
        ackTopic = topicPrefix + "/+/devices/+/ack";

        options = new MqttConnectOptions();
        if (!username.isEmpty()) {
            options.setUserName(username);
            options.setPassword(password.toCharArray());
        }
        options.setMqttVersion(MqttConnectOptions.MQTT_VERSION_3_1_1);
        options.setConnectionTimeout(5);
        options.setCleanSession(false);
    }

    public void setAckListener(IMqttMessageListener listener) {
        client.setCallback(new MqttCallback() {
            @Override
            public void connectionLost(Throwable cause) {
                ready = false;
                log.warn("MQTT connection lost: {}", cause == null ? "disconnected" : cause.getMessage());
            }

            @Override
            public void messageArrived(String topic, MqttMessage message) throws Exception {
                if (MqttTopic.isMatched(ackTopic, topic)) {
                    listener.messageArrived(topic, message);
                }
            }

            @Override
            public void deliveryComplete(IMqttDeliveryToken token) {
            }
        });
    }

    // A broker that accepts TCP but never sends CONNACK must not block Spring startup.
    @Scheduled(fixedDelay = 5000)
    public synchronized void connect() {
        if (isReady()) {
            return;
        }
        ready = false;
        try {
            if (!client.isConnected()) {
                client.connect(options);
            }
            client.subscribe(ackTopic, 1);
            ready = true;
            log.info("Connected to MQTT broker and subscribed to device ACKs");
        } catch (MqttException e) {
            log.warn("MQTT connection or subscription failed ({}). Retrying in 5 seconds.", e.getMessage());
            try {
                client.disconnectForcibly(0, 0, false);
            } catch (MqttException cleanupError) {
                log.warn("Could not reset MQTT connection", cleanupError);
            }
        }
    }

    public boolean isReady() {
        return ready && client.isConnected();
    }

    public void publish(String topic, MqttMessage message) throws MqttException {
        if (!isReady()) {
            throw new MqttException(MqttException.REASON_CODE_CLIENT_NOT_CONNECTED);
        }
        client.publish(topic, message);
    }

    @PreDestroy
    public synchronized void close() throws MqttException {
        ready = false;
        try {
            if (client.isConnected()) {
                client.disconnect();
            }
        } finally {
            client.close(true);
        }
    }
}
