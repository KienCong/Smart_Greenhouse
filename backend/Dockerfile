# syntax=docker/dockerfile:1
FROM maven:3.9.11-eclipse-temurin-17 AS build
WORKDIR /build

# Read connection settings at runtime and keep the repository defaults out of the jars.
RUN --mount=type=bind,target=/source \
    --mount=type=cache,target=/root/.m2/repository \
    set -eu; \
    cp -R /source/. .; \
    sed -i '/^spring\.mongodb\.uri=/d' \
      automation-service/src/main/resources/application.properties \
      device-service/src/main/resources/application.properties \
      shared-config/greenhouse-mongodb.properties; \
    sed -i -E '/^mqtt\.(broker|username|password)=/d' \
      automation-service/src/main/resources/application.properties; \
    mvn -B -ntp -DskipTests -pl api-gateway,device-service,telemetry-service,automation-service,rule-service package; \
    mkdir -p /jars; \
    for service in api-gateway device-service telemetry-service automation-service rule-service; do \
      cp "$service"/target/"$service"-*.jar "/jars/$service.jar"; \
    done

FROM eclipse-temurin:17-jre AS java-runtime
WORKDIR /app
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s --retries=12 \
    CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/$SERVER_PORT"]

FROM java-runtime AS api-gateway
COPY --from=build /jars/api-gateway.jar app.jar
ENV SERVER_PORT=8080
EXPOSE 8080

FROM java-runtime AS device-service
COPY --from=build /jars/device-service.jar app.jar
ENV SERVER_PORT=8082
EXPOSE 8082

FROM java-runtime AS telemetry-service
COPY --from=build /jars/telemetry-service.jar app.jar
ENV SERVER_PORT=8083
EXPOSE 8083

FROM java-runtime AS automation-service
COPY --from=build /jars/automation-service.jar app.jar
ENV SERVER_PORT=8085
EXPOSE 8085

FROM java-runtime AS rule-service
COPY --from=build /jars/rule-service.jar app.jar
ENV SERVER_PORT=8086
EXPOSE 8086

FROM python:3.12-slim AS ai-service
WORKDIR /app
COPY ai-service/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY ai-service/*.py ai-service/mock_windows.json ./
USER 10001:10001
CMD ["python", "-u", "worker.py"]
