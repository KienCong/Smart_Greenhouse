# Tích hợp API Backend cho trang Cảm biến (`sensors.js`)

> **Ngày thực hiện:** 07/11/2026  
> **File thay đổi:** `FE/js/sensors.js`, `FE/js/common.js`  
> **API nguồn:** `backend/telemetry-service` → `TelemetryController.java`

---

## 1. Tổng quan

Trước đây `sensors.js` sử dụng **dữ liệu mẫu tĩnh** (`DATA_SETS`) được hard-code trực tiếp trong file.  
Sau khi tích hợp, trang **Cảm biến** sẽ gọi API thực của backend `telemetry-service` để hiển thị dữ liệu động từ MongoDB.

```
Trước: sensors.js → DATA_SETS (hard-code)
Sau:   sensors.js → fetch() → API Gateway → telemetry-service → MongoDB
```

---

## 2. API được sử dụng

Base URL: `http://localhost:8080/api/telemetry`

| Endpoint | Method | Mục đích | Tham số |
|---|---|---|---|
| `/latest` | WebSocket | Nhận số đo mới nhất (tất cả field) | — |
| `/fields/{fieldId}/history` | GET | Lấy các lần đo cho biểu đồ, mới nhất trước | `from`, `to` (ISO 8601), `page` (mặc định 0), `size` (mặc định 100, tối đa 1000) |
| `/fields/{fieldId}/summary` | GET | Lấy thống kê Min / Max / Avg | `from`, `to` (ISO 8601) |

### Dữ liệu mẫu — WebSocket `/latest`

```json
{
  "id": "664f1a2b3c4d5e6f7a8b9c0d",
  "fieldId": "664f1a2b3c4d5e6f7a8b9c01",
  "raw": {
    "air_temperature": 28.4,
    "air_humidity": 72.3,
    "soil_moisture": 42.7,
    "light_intensity": 562.0
  },
  "measuredAt": "2026-11-07T04:10:00Z",
  "receivedAt": "2026-11-07T04:10:01Z"
}
```

### Response mẫu — `/fields/{fieldId}/history`

```json
{
  "fieldId": "664f1a2b3c4d5e6f7a8b9c01",
  "totalElements": 1024,
  "page": 0,
  "size": 500,
  "readings": [
    {
      "id": "664f1a2b3c4d5e6f7a8b9c0d",
      "fieldId": "664f1a2b3c4d5e6f7a8b9c01",
      "raw": {
        "air_temperature": 25.1,
        "air_humidity": 78.5,
        "soil_moisture": 44.2,
        "light_intensity": 480.0
      },
      "measuredAt": "2026-11-01T06:00:00Z",
      "receivedAt": "2026-11-01T06:00:01Z"
    }
  ]
}
```

### Response mẫu — `/fields/{fieldId}/summary`

```json
{
  "fieldId": "664f1a2b3c4d5e6f7a8b9c01",
  "totalReadings": 1024,
  "statistics": {
    "air_temperature": { "average": 27.6, "min": 23.1, "max": 34.2 },
    "air_humidity":    { "average": 70.8, "min": 56.2, "max": 92.1 },
    "soil_moisture":   { "average": 41.5, "min": 38.6, "max": 46.5 },
    "light_intensity": { "average": 503.0,"min": 0.0,  "max": 985.0 }
  }
}
```

---

## 3. Mapping key cảm biến

Backend lưu dữ liệu trong trường `raw` của `SensorReading` với các key sau:

| Tên hiển thị | Key backend (`raw`) | Key frontend |
|---|---|---|
| Nhiệt độ không khí | `air_temperature` | `temp` |
| Độ ẩm không khí | `air_humidity` | `air` |
| Độ ẩm đất | `soil_moisture` | `soil` |
| Cường độ ánh sáng | `light_intensity` | `light` |

---

## 4. Luồng hoạt động

```mermaid
flowchart TD
    A["Trang sensors.html tải xong\n(DOMContentLoaded)"] --> W["subscribeLatestTelemetry()\nWebSocket /latest"]
    A --> B["loadRange(currentRange)"]
    W --> C["renderLatestValues()\nCập nhật giá trị Current"]
    B --> D["fetchSensorData()\nGọi song song /history và /summary"]
    D --> F["parseChartReadings()"]
    F --> G["renderSensorChart()\nVẽ 4 biểu đồ Chart.js"]
    D --> H["updateStatsFromSummary()\nCập nhật Min / Max / Avg"]
```

### Các hành động người dùng

```mermaid
flowchart LR
    P1["Nút pill\n24h / 7d / 30d"] -->|click| R1["loadRange(rangeKey)"]
    P2["Date picker\ntùy chỉnh"] -->|change| R2["loadRange('custom')"]
    P3["Nút Làm mới"] -->|click| R3["loadRange(currentRange)"]
    P4["Nút Xuất CSV"] -->|click| R4["Xuất currentChartData\nthành file .csv"]
    R1 & R2 & R3 --> API["/history + /summary API"]
```

---

## 5. Các hàm chính trong `sensors.js`

| Hàm | Mô tả |
|---|---|
| `loadRange(rangeKey)` | Tải lịch sử và thống kê theo khoảng đã chọn, gồm cả `'custom'` |
| `fetchSensorData(fieldId, range, signal)` | Gọi song song `/history` và `/summary` |
| `renderLatestValues(reading)` | Cập nhật giá trị hiện tại từ WebSocket `/latest` |
| `parseChartReadings(readings, rangeKey)` | Đảo thứ tự các lần đo và chuyển thành dữ liệu biểu đồ |
| `renderSensorChart(canvasId, typeKey, readings)` | Vẽ / cập nhật Chart.js |
| `updateStatsFromSummary(typeKey, stats)` | Cập nhật Min/Max/Avg lên DOM |
| `getRangeInstants(rangeKey)` | Tính `from` và `to` (ISO 8601) từ range key `'24h'`, `'7d'`, `'30d'` |
| `formatLabel(isoString, rangeKey)` | Format timestamp → label trục X (`HH:mm` hoặc `dd/MM`) |

---

## 6. Cấu hình `fieldId` trong `common.js`

`fieldId` là **MongoDB ObjectId** của từng nhà kính/vườn, được lưu trong `defaultState.zones`.  
File [`common.js`](../js/common.js) đã được thêm trường `fieldId` vào mỗi zone:

```js
zones: [
  {
    id: 1,
    fieldId: 'REPLACE_WITH_FIELD_OBJECTID_1',  // ← cần điền
    name: 'Nhà kính số 1',
    // ...
  },
  {
    id: 2,
    fieldId: 'REPLACE_WITH_FIELD_OBJECTID_2',  // ← cần điền
    name: 'Nhà kính số 2',
    // ...
  }
]
```

> [!IMPORTANT]
> **Cách lấy `fieldId` thực từ MongoDB:**
> ```js
> // Chạy trong MongoDB Compass hoặc mongosh:
> db.getCollection('sensor_readings').findOne({}, { field_id: 1 })
> // Kết quả: { _id: ..., field_id: ObjectId("664f1a2b3c4d5e6f7a8b9c01") }
> // Dùng chuỗi hex: "664f1a2b3c4d5e6f7a8b9c01"
> ```

> [!NOTE]
> `sensors.js` hiện dùng `fieldId` ghi cứng trong `getFieldId()`, chưa lấy từ `common.js`.

---

## 7. Xử lý lỗi

| Tình huống | Hành vi |
|---|---|
| Backend không chạy / mạng lỗi | Hiện thông báo không thể tải lịch sử cảm biến |
| API trả về lỗi HTTP (4xx/5xx) | Log ra console, hiện thông báo lỗi trên trang |
| Không có dữ liệu để xuất CSV | Hiện toast `Không có dữ liệu để xuất` |

---

## 8. Checklist sau khi triển khai

- [ ] Điền `fieldId` thực cho từng zone trong `common.js`
- [ ] Xác nhận backend `telemetry-service` đang chạy tại `localhost:8080`
- [ ] Kiểm tra CORS trên backend cho phép origin `http://localhost` hoặc `file://`
- [ ] Kiểm tra collection `sensor_readings` có dữ liệu trong MongoDB
- [ ] Test tất cả nút pill thời gian (24h / 7d / 30d)
- [ ] Test date range picker tùy chỉnh
- [ ] Test xuất CSV → đảm bảo file chứa dữ liệu thực

