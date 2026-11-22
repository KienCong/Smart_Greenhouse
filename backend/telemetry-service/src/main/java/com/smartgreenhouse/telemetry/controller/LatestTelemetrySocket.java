package com.smartgreenhouse.telemetry.controller;

import com.smartgreenhouse.telemetry.service.TelemetryService;
import jakarta.servlet.ServletContext;
import jakarta.websocket.CloseReason;
import jakarta.websocket.DeploymentException;
import jakarta.websocket.Endpoint;
import jakarta.websocket.EndpointConfig;
import jakarta.websocket.Session;
import jakarta.websocket.server.ServerContainer;
import jakarta.websocket.server.ServerEndpointConfig;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Component
public class LatestTelemetrySocket extends Endpoint implements SmartInitializingSingleton {
    private final ServletContext servletContext;
    private final TelemetryService telemetry;
    private final ObjectMapper json;
    private final ConcurrentMap<Session, String> lastSent = new ConcurrentHashMap<>();

    public LatestTelemetrySocket(ServletContext servletContext, TelemetryService telemetry, ObjectMapper json) {
        this.servletContext = servletContext;
        this.telemetry = telemetry;
        this.json = json;
    }

    @Override
    public void afterSingletonsInstantiated() {
        var container = (ServerContainer) servletContext.getAttribute(ServerContainer.class.getName());
        var config = ServerEndpointConfig.Builder.create(LatestTelemetrySocket.class, "/api/telemetry/latest")
                .configurator(new ServerEndpointConfig.Configurator() {
                    @Override
                    public <T> T getEndpointInstance(Class<T> type) {
                        return type.cast(LatestTelemetrySocket.this);
                    }
                }).build();
        try {
            container.addEndpoint(config);
        } catch (DeploymentException e) {
            throw new IllegalStateException("Could not register latest telemetry WebSocket", e);
        }
    }

    @Override
    public void onOpen(Session session, EndpointConfig config) {
        session.getAsyncRemote().setSendTimeout(5000);
        lastSent.put(session, "");
    }

    @Override
    public void onClose(Session session, CloseReason reason) {
        lastSent.remove(session);
    }

    @Scheduled(fixedDelay = 1000)
    public void publishLatest() {
        if (lastSent.isEmpty()) return;

        telemetry.getLatest().ifPresent(reading -> {
            String payload = json.writeValueAsString(reading);
            lastSent.forEach((session, previous) -> {
                if (payload.equals(previous) || !lastSent.replace(session, previous, payload)) return;
                try {
                    session.getAsyncRemote().sendText(payload, result -> {
                        if (!result.isOK()) closeFailedSession(session);
                    });
                } catch (IllegalStateException e) {
                    closeFailedSession(session);
                }
            });
        });
    }

    private void closeFailedSession(Session session) {
        lastSent.remove(session);
        try {
            session.close();
        } catch (IOException ignored) {
            // The peer may already have disconnected.
        }
    }
}
