# Smart Greenhouse

## Chạy bằng Docker Compose

Compose chạy frontend và backend. Backend dùng MongoDB và MQTT trên cloud qua các biến trong `.env` ở thư mục gốc. Nếu chưa có `.env`, sao chép `.env.example` thành `.env` rồi điền cấu hình cloud trước khi chạy.

Từ thư mục gốc của dự án, chạy:

```sh
docker compose up --build -d
```

- Mở giao diện tại [http://localhost:3000](http://localhost:3000). Nginx chuyển tiếp API và WebSocket qua cùng địa chỉ này.
- Gọi trực tiếp API Gateway qua [http://localhost:8080](http://localhost:8080). Ví dụ, `/api/devices` trả về danh sách thiết bị.

```sh
docker compose ps
docker compose logs -f frontend api-gateway automation-service ai-service
docker compose down
```

### Cấu hình kết nối

| Biến | Mặc định | Công dụng |
| --- | --- | --- |
| `FE_PORT` | `3000` | Cổng giao diện trên máy chạy Docker. |
| `FE_BIND_ADDRESS` | `127.0.0.1` | Đặt `0.0.0.0` để mở giao diện trong mạng LAN. |
| `API_PORT` | `8080` | Cổng API Gateway trên máy chạy Docker. |
| `SPRING_MONGODB_URI` | Bắt buộc | URI MongoDB cloud chung của các dịch vụ backend. |
| `SPRING_MONGODB_DATABASE` | `smart_greenhouse` | Tên cơ sở dữ liệu. |
| `MQTT_BROKER` | Bắt buộc | Địa chỉ broker cloud dùng chung cho `automation-service` và `ai-service`, theo dạng `tcp://host:port` hoặc `ssl://host:port`. |
| `MQTT_USERNAME`, `MQTT_PASSWORD` | Trống | Tài khoản MQTT nếu dùng broker có xác thực. |
