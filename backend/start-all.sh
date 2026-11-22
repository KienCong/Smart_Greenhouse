#!/bin/bash
# Usage:
#   ./start-all.sh          # start tất cả service
#   ./start-all.sh stop     # dừng các service đã start
#   ./start-all.sh status   # xem service nào đang chạy

set -u

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
PID_DIR="$PROJECT_DIR/.pids"
WAIT_SECONDS=5   # chờ bao lâu để kiểm tra service còn sống

# Service list (bỏ comment để bật service)
SERVICES=(
    # "auth-service"
    # "field-service"
    # "device-service"
    "telemetry-service"
    "automation-service"
    "rule-service"
    "ai-service"
    # "alert-service"
    "api-gateway"
)

# Dùng mvnw nếu có, không thì dùng mvn cài sẵn
if [ -x "$PROJECT_DIR/mvnw" ]; then
    MVN="$PROJECT_DIR/mvnw"
elif command -v mvn >/dev/null 2>&1; then
    MVN="mvn"
else
    echo "ERROR: không tìm thấy mvnw hoặc mvn" >&2
    exit 1
fi

# Sửa lỗi "cannot read distributionUrl": file thiếu newline ở cuối
WRAPPER_PROPS="$PROJECT_DIR/.mvn/wrapper/maven-wrapper.properties"
if [ -f "$WRAPPER_PROPS" ] && [ -n "$(tail -c1 "$WRAPPER_PROPS")" ]; then
    echo >> "$WRAPPER_PROPS"
fi

is_running() {
    local pidfile="$PID_DIR/$1.pid"
    [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null
}

start_all() {
    mkdir -p "$PID_DIR"

    for SERVICE in "${SERVICES[@]}"; do
        if is_running "$SERVICE"; then
            echo "[$SERVICE] đang chạy (PID $(cat "$PID_DIR/$SERVICE.pid")), bỏ qua"
            continue
        fi

        if [ ! -d "$PROJECT_DIR/$SERVICE" ]; then
            echo "[$SERVICE] ERROR: không có thư mục $PROJECT_DIR/$SERVICE"
            continue
        fi

        echo "[$SERVICE] starting..."

        # Subshell để không đổi thư mục của script
        (
            cd "$PROJECT_DIR/$SERVICE" || exit 1
            if [ "$SERVICE" = "ai-service" ]; then
                if [ -x .venv/bin/python ]; then
                    exec .venv/bin/python -u worker.py
                fi
                exec python3 -u worker.py
            fi
            # Biên dịch lại để tránh dùng class còn sót từ JDK khác.
            rm -rf -- target/classes target/test-classes || exit 1
            exec "$MVN" spring-boot:run
        ) > "$PROJECT_DIR/$SERVICE.log" 2>&1 &
        echo $! > "$PID_DIR/$SERVICE.pid"

        sleep "$WAIT_SECONDS"

        if is_running "$SERVICE"; then
            echo "[$SERVICE] PID $(cat "$PID_DIR/$SERVICE.pid"), log: $SERVICE.log"
        else
            echo "[$SERVICE] ERROR: thoát ngay sau khi start, xem $PROJECT_DIR/$SERVICE.log"
            rm -f "$PID_DIR/$SERVICE.pid"
        fi
    done

    echo "Xong. Xem log: tail -f <service>.log"
}

stop_all() {
    for SERVICE in "${SERVICES[@]}"; do
        if is_running "$SERVICE"; then
            PID="$(cat "$PID_DIR/$SERVICE.pid")"
            echo "[$SERVICE] stopping PID $PID..."
            # Dừng cả cây tiến trình (mvn + java con)
            pkill -P "$PID" 2>/dev/null
            kill "$PID" 2>/dev/null
        else
            echo "[$SERVICE] không chạy"
        fi
        rm -f "$PID_DIR/$SERVICE.pid"
    done
}

status_all() {
    for SERVICE in "${SERVICES[@]}"; do
        if is_running "$SERVICE"; then
            echo "[$SERVICE] RUNNING (PID $(cat "$PID_DIR/$SERVICE.pid"))"
        else
            echo "[$SERVICE] STOPPED"
        fi
    done
}

case "${1:-start}" in
    start)  start_all ;;
    stop)   stop_all ;;
    status) status_all ;;
    *) echo "Usage: $0 [start|stop|status]"; exit 1 ;;
esac
