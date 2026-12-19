document.addEventListener('DOMContentLoaded', () => {

  // =========================================================
  // CẤU HÌNH API
  // =========================================================
  const API_BASE_URL = `${apiGatewayOrigin}/api/telemetry`;

  const SENSOR_KEY_MAP = {
    temp:  'temperature',
    air:   'relativeHumidity',
    soil:  'soilMoisture',
    light: 'lightLux'
  };

  // Bảng màu chuẩn quy ước theo cảm biến
  const SENSOR_THEMES = {
    temp:  { color: '#ff4d4f', unit: '°C',  name: 'Nhiệt độ không khí' },
    air:   { color: '#1890ff', unit: '%',   name: 'Độ ẩm không khí' },
    soil:  { color: '#13c2c2', unit: '%',   name: 'Độ ẩm đất' },
    light: { color: '#faad14', unit: 'lux', name: 'Cường độ ánh sáng' }
  };

  const chartInstances = {};
  let currentRange = '7d';

  // Dữ liệu hiện tại dùng để xuất CSV (được cập nhật sau mỗi lần fetch)
  let currentChartData = null;

  // =========================================================
  // HELPER: Tính khoảng thời gian từ range key
  // =========================================================
  function getRangeInstants(rangeKey) {
    const now = new Date();
    const days = { '24h': 1, '7d': 7, '30d': 30 }[rangeKey];
    const from = new Date(now - days * 86400000);
    return { from: from.toISOString(), to: now.toISOString() };
  }

  // =========================================================
  // HELPER: Format timestamp thành label hiển thị
  // =========================================================
  function formatLabel(isoString, rangeKey) {
    const d = new Date(isoString);
    const pad = n => String(n).padStart(2, '0');
    if (rangeKey === '24h') {
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  }

  // =========================================================
  // HELPER: Format thời gian cập nhật
  // =========================================================
  function formatUpdateTime(date) {
    const d = date instanceof Date ? date : new Date(date);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // =========================================================
  // HELPER: Tạo Gradient Fill
  // =========================================================
  function createGradient(ctx, colorHex) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 190);
    let r = 0, g = 0, b = 0;
    if (colorHex.length === 7) {
      r = parseInt(colorHex.slice(1, 3), 16);
      g = parseInt(colorHex.slice(3, 5), 16);
      b = parseInt(colorHex.slice(5, 7), 16);
    }
    gradient.addColorStop(0,    `rgba(${r}, ${g}, ${b}, 0.32)`);
    gradient.addColorStop(0.85, `rgba(${r}, ${g}, ${b}, 0.02)`);
    gradient.addColorStop(1,    `rgba(${r}, ${g}, ${b}, 0.0)`);
    return gradient;
  }

  // =========================================================
  // RENDER CHART
  // =========================================================
  function renderSensorChart(canvasId, typeKey, readings) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !window.Chart) return;
    const ctx = canvas.getContext('2d');
    const theme = SENSOR_THEMES[typeKey];

    const data = readings[typeKey];
    const quality = readings.quality[typeKey];
    const gradientBg = createGradient(ctx, theme.color);
    const pointColors = quality.map(flag => SENSOR_QUALITY_STYLES.get(flag)?.point ?? '#64748b');

    chartInstances[canvasId] = new Chart(ctx, {
      type: 'line',
      data: {
        labels: readings.labels,
        datasets: [{
          label: theme.name,
          data,
          borderColor: theme.color,
          backgroundColor: gradientBg,
          borderWidth: 2.2,
          fill: true,
          tension: 0.35,
          pointRadius: quality.map((flag, index) => {
            if (flag === 'INVALID' || flag === 'ANOMALY') return 3;
            const isolated = data[index - 1] == null && data[index + 1] == null;
            return data.length > 32 && !isolated ? 0 : 2.5;
          }),
          pointBackgroundColor: pointColors,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1,
          pointHoverRadius: 6,
          pointHoverBackgroundColor: pointColors,
          pointHoverBorderColor: '#ffffff',
          pointHoverBorderWidth: 2
        }]
      },
      options: {
        responsive: true,
        animation: false,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: true,
            backgroundColor: '#ffffff',
            titleColor: '#0f172a',
            bodyColor: '#334155',
            borderColor: '#e2e8f0',
            borderWidth: 1,
            padding: 10,
            boxPadding: 4,
            usePointStyle: true,
            callbacks: {
              title: ([point]) => formatUpdateTime(readings.times[point.dataIndex]),
              label: ({ parsed, dataIndex }) => {
                const status = SENSOR_QUALITY_STYLES.get(quality[dataIndex]);
                return ` ${parsed.y} ${theme.unit} · ${status?.label ?? 'Chưa rõ chất lượng'}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false, drawBorder: false },
            ticks: {
              color: '#64748b',
              font: { size: 11.5 },
              maxRotation: 0,
              autoSkip: true,
              maxTicksLimit: 6
            }
          },
          y: {
            border: { display: false, dash: [4, 4] },
            grid: { color: '#e2e8f0' },
            ticks: {
              color: '#64748b',
              font: { size: 11 },
              maxTicksLimit: 5,
              callback: (val) => `${val} ${theme.unit}`
            }
          }
        }
      }
    });
  }

  // =========================================================
  // CẬP NHẬT THỐNG KÊ từ Summary API
  // =========================================================
  function updateStatsFromSummary(typeKey, stats) {
    const unit = SENSOR_THEMES[typeKey].unit;
    const format = v => Number.isFinite(v) ? `${Number(v.toFixed(1))} ${unit}` : '—';

    const elMin = document.getElementById(`${typeKey}Min`);
    const elMax = document.getElementById(`${typeKey}Max`);
    const elAvg = document.getElementById(`${typeKey}Avg`);

    if (elMin) elMin.textContent = format(stats?.min);
    if (elMax) elMax.textContent = format(stats?.max);
    if (elAvg) elAvg.textContent = format(stats?.average);
  }

  // =========================================================
  // FETCH: Lấy dữ liệu chart + summary từ API
  // =========================================================
  async function fetchSensorData(fieldId, { from, to }, signal) {
    const options = { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) };
    const range = new URLSearchParams({ from, to });
    const historyParams = new URLSearchParams({ from, to, size: '500' });
    const [historyRes, summaryRes] = await Promise.all([
      fetch(`${API_BASE_URL}/fields/${fieldId}/history?${historyParams}`, options),
      fetch(`${API_BASE_URL}/fields/${fieldId}/summary?${range}`, options)
    ]);

    if (!historyRes.ok) throw new Error(`History API lỗi: ${historyRes.status}`);
    if (!summaryRes.ok) throw new Error(`Summary API lỗi: ${summaryRes.status}`);

    const [{ readings }, summaryData] = await Promise.all([historyRes.json(), summaryRes.json()]);
    return { readings, summaryData };
  }

  // Lịch sử trả bản ghi mới trước. Đảo thứ tự để vẽ từ cũ đến mới.
  function parseChartReadings(readings, rangeKey) {
    const ordered = [...readings].reverse();
    const times = ordered.map(reading => reading.measuredAt);
    const parsed = {
      times,
      labels: times.map(time => formatLabel(time, rangeKey)),
      quality: {}
    };

    for (const [key, rawKeys] of Object.entries(SENSOR_READING_KEYS)) {
      parsed[key] = ordered.map(({ raw }) => {
        const value = rawKeys.map(rawKey => raw?.[rawKey]).find(reading =>
          typeof reading === 'number' || (typeof reading === 'string' && reading.trim() !== ''));
        const number = Number(value);
        return Number.isFinite(number) ? Number(number.toFixed(1)) : null;
      });
      parsed.quality[key] = ordered.map(({ quality }) => getSensorQualityFlag(quality, rawKeys));
    }

    return parsed;
  }

  // =========================================================
  // LOAD CURRENT VALUE từ /latest API
  // =========================================================
  function renderLatestValues({ raw, quality, measuredAt }) {
    for (const [key, rawKeys] of Object.entries(SENSOR_READING_KEYS)) {
      const value = rawKeys.map(rawKey => raw?.[rawKey]).find(reading => reading != null);
      const current = document.getElementById(`${key}Current`);
      const time = document.getElementById(`${key}Time`);
      if (current) current.textContent = value != null && Number.isFinite(Number(value))
        ? Number(Number(value).toFixed(1)) : '—';
      if (time) time.textContent = measuredAt ? formatUpdateTime(measuredAt) : '—';
      renderSensorQualityBadge(document.getElementById(`${key}Quality`), quality, rawKeys);
    }
  }

  // =========================================================
  // HELPER: Lấy Field ID hiện tại (hỗ trợ test & production)
  // =========================================================
  function getFieldId() {
    const state = typeof getAppState === 'function' ? getAppState() : {};
    const zones = state.zones || [];
    const selectedZoneName = state.selectedZone;
    const zone = zones.find(z => z.name === selectedZoneName) || zones[0];

    // TODO: Khi deploy thực tế, thay bằng: return zone ? zone.fieldId : null;
    return '6ae17860acc00a053d9c7a7e'; // Hardcode để test
  }

  // =========================================================
  const start = document.getElementById('sensorStartDate');
  const end = document.getElementById('sensorEndDate');
  const filters = document.querySelectorAll('.time-btn-pill');
  const refreshBtn = document.getElementById('refreshSensorsBtn');
  const exportBtn = document.getElementById('exportSensorBtn');
  const message = document.getElementById('sensorMessage');
  const charts = { temp: 'chartTemp', air: 'chartAir', soil: 'chartSoil', light: 'chartLight' };
  let pending;

  function localDate(iso) {
    const date = new Date(iso);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function setChartMessage(key, text) {
    const placeholder = document.getElementById(key + 'Message');
    placeholder.textContent = text;
    placeholder.hidden = !text;
    document.getElementById(charts[key]).hidden = Boolean(text);
  }

  function resetCharts(text) {
    currentChartData = null;
    exportBtn.disabled = true;
    for (const [key, id] of Object.entries(charts)) {
      chartInstances[id]?.destroy();
      delete chartInstances[id];
      updateStatsFromSummary(key, null);
      setChartMessage(key, text);
    }
  }

  async function loadRange(rangeKey) {
    pending?.abort();
    pending = new AbortController();
    const { signal } = pending;
    currentRange = rangeKey;
    for (const button of filters) {
      const selected = button.dataset.range === currentRange;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', selected);
    }

    let range;
    message.hidden = true;
    refreshBtn.disabled = false;
    if (rangeKey === 'custom') {
      if (!start.value || !end.value || start.value > end.value) {
        resetCharts('Chưa chọn khoảng thời gian hợp lệ');
        message.textContent = 'Chọn đủ hai ngày và đảm bảo ngày bắt đầu không sau ngày kết thúc.';
        message.hidden = false;
        return;
      }
      range = {
        from: new Date(start.value + 'T00:00:00').toISOString(),
        to: new Date(end.value + 'T23:59:59.999').toISOString()
      };
    } else {
      range = getRangeInstants(rangeKey);
      start.value = localDate(range.from);
      end.value = localDate(range.to);
    }

    resetCharts('Đang tải dữ liệu…');
    refreshBtn.disabled = true;
    try {
      const { readings, summaryData } = await fetchSensorData(getFieldId(), range, signal);
      if (signal.aborted) return;
      const parsed = parseChartReadings(readings, rangeKey);
      for (const [key, id] of Object.entries(charts)) {
        updateStatsFromSummary(key, summaryData.statistics?.[SENSOR_KEY_MAP[key]]);
        if (!parsed[key].some(Number.isFinite)) {
          setChartMessage(key, 'Không có số đo trong khoảng đã chọn');
        } else if (!window.Chart) {
          setChartMessage(key, 'Không thể hiển thị biểu đồ');
        } else {
          setChartMessage(key, '');
          renderSensorChart(id, key, parsed);
        }
      }
      currentChartData = parsed;
      exportBtn.disabled = readings.length === 0;
      return true;
    } catch (error) {
      if (signal.aborted) return;
      resetCharts('Chưa có dữ liệu lịch sử');
      message.textContent = 'Không thể tải lịch sử cảm biến. Kiểm tra kết nối và nhấn Làm mới để thử lại.';
      message.hidden = false;
      console.warn('[Sensors]', error.message);
    } finally {
      if (!signal.aborted) refreshBtn.disabled = false;
    }
  }

  filters.forEach(button => button.addEventListener('click', () => loadRange(button.dataset.range)));
  for (const input of [start, end]) input.addEventListener('change', () => loadRange('custom'));
  refreshBtn.addEventListener('click', async () => {
    if (await loadRange(currentRange)) showToast('Đã cập nhật lịch sử cảm biến');
  });
  subscribeLatestTelemetry(renderLatestValues);
  loadRange(currentRange);

  // NÚT XUẤT CSV
  // =========================================================
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const d = currentChartData;
      if (!d || !d.labels || !d.labels.length) {
        showToast('Không có dữ liệu để xuất');
        return;
      }
      let csvContent = 'Moc thoi gian,Nhiet do (C),Do am khong khi (%),Do am dat (%),Anh sang (lux)\n';
      for (let i = 0; i < d.labels.length; i++) {
        csvContent += `${d.labels[i]},${d.temp[i] ?? ''},${d.air[i] ?? ''},${d.soil[i] ?? ''},${d.light[i] ?? ''}\n`;
      }
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smart_greenhouse_sensors_${currentRange}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Đã xuất file dữ liệu cảm biến CSV thành công');
    });
  }
});
