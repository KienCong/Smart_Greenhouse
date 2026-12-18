// =========================================================
// CẤU HÌNH API
// =========================================================
const OV_ACTIVITY_PAGE_SIZE = 1000;
const OV_ACTIVITY_REFRESH_MS = 3_000;
const OV_ACTIVITY_DAY_MS = 24 * 60 * 60_000;
const OV_ACTIVITY_TICK_COUNT = 5;
const OV_VIETNAM_OFFSET_MS = 7 * 60 * 60_000;
const OV_ACTIVITY_TIME_FORMAT = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});
const OV_ACTIVITY_SESSION_FORMAT = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  dateStyle: 'short',
  timeStyle: 'medium',
  hourCycle: 'h23'
});
const OV_ACTIVITY_MINUTE_FORMAT = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

// =========================================================
// LẤY GIÁ TRỊ CẢM BIẾN MỚI NHẤT TỪ API
// =========================================================
const OVERVIEW_SENSOR_METRICS = [
  { id: 'ovTemp', keys: SENSOR_READING_KEYS.temp, decimals: 1, unit: '°C' },
  { id: 'ovAir', keys: SENSOR_READING_KEYS.air, decimals: 1, unit: '%', deltaUnit: ' điểm %' },
  { id: 'ovSoil', keys: SENSOR_READING_KEYS.soil, decimals: 1, unit: '%', deltaUnit: ' điểm %' },
  { id: 'ovLight', keys: SENSOR_READING_KEYS.light, decimals: 0, unit: ' lux' }
];
let currentOverviewReading;

function readOverviewMetric(raw, keys) {
  for (const key of keys) {
    const reading = raw?.[key];
    const number = typeof reading === 'string' && reading.trim() ? Number(reading) : reading;
    if (Number.isFinite(number)) return number;
  }
  return NaN;
}

function renderOverviewSensorData({ raw, quality }, previousRaw) {
  for (const { id, keys, decimals, unit, deltaUnit = unit } of OVERVIEW_SENSOR_METRICS) {
    const value = readOverviewMetric(raw, keys);
    const previous = readOverviewMetric(previousRaw, keys);
    const difference = Number((value - previous).toFixed(decimals));
    const element = document.getElementById(`${id}Value`);
    const delta = document.getElementById(`${id}Delta`);
    element.textContent = Number.isFinite(value) ? value.toFixed(decimals) : '—';
    renderSensorQualityBadge(document.getElementById(`${id}Quality`), quality, keys);
    delta.classList.toggle('delta-increase', difference > 0);
    delta.classList.toggle('delta-decrease', difference < 0);
    if (!Number.isFinite(difference)) {
      delta.textContent = Number.isFinite(value) ? 'Chưa có lần đo trước' : 'Chưa có số đo';
    } else if (difference === 0) {
      delta.textContent = 'Không đổi so với lần trước';
    } else {
      const direction = difference > 0 ? '↑' : '↓';
      delta.textContent = `${direction} ${Math.abs(difference).toFixed(decimals)}${deltaUnit} so với lần trước`;
    }
  }
}

async function acceptOverviewReading(reading) {
  const previous = currentOverviewReading?.fieldId === reading.fieldId ? currentOverviewReading : undefined;
  const measuredTime = Date.parse(reading.measuredAt);
  if (previous && (reading.id != null && reading.id === previous.id
      || measuredTime < Date.parse(previous.measuredAt))) return;

  currentOverviewReading = reading;
  renderOverviewSensorData(reading, previous?.raw);
  if (previous || !reading.fieldId || !Number.isFinite(measuredTime)) return;

  // Lấy mốc so sánh cho bản ghi đầu tiên khi mở hoặc tải lại trang.
  const query = new URLSearchParams({ to: reading.measuredAt, size: '2' });
  const path = `/api/telemetry/fields/${encodeURIComponent(reading.fieldId)}/history?${query}`;
  try {
    const response = await fetch(`${apiGatewayOrigin}${path}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { readings } = await response.json();
    if (currentOverviewReading !== reading) return;

    const baseline = readings.find(candidate => {
      const candidateTime = Date.parse(candidate.measuredAt);
      return candidateTime < measuredTime
        || (candidateTime === measuredTime && candidate.id && candidate.id < reading.id);
    });
    if (baseline) renderOverviewSensorData(reading, baseline.raw);
  } catch (error) {
    console.warn('[Overview] Không thể tải lần đo trước:', error.message);
  }
}

async function fetchOverviewDeviceActivities(fieldId) {
  const activities = [];
  const seenIds = new Set();
  for (let page = 0; ; page++) {
    const items = await fetchDeviceActivityPage(fieldId, { page, size: OV_ACTIVITY_PAGE_SIZE });
    for (const activity of items) {
      if (activity.id && seenIds.has(activity.id)) continue;
      seenIds.add(activity.id);
      activities.push(activity);
    }
    // Một phiên có thể bắt đầu trước 24 giờ qua và vẫn chạy trong khoảng biểu đồ.
    if (items.length < OV_ACTIVITY_PAGE_SIZE) return activities;
  }
}

function summarizeDeviceActivities(activities, now) {
  const rangeStart = now - OV_ACTIVITY_DAY_MS;
  const todayStart = Math.floor((now + OV_VIETNAM_OFFSET_MS) / OV_ACTIVITY_DAY_MS)
    * OV_ACTIVITY_DAY_MS - OV_VIETNAM_OFFSET_MS;
  const totals = {
    PUMP: { sessions: [], todayMinutes: 0, todayRuns: 0, isRunning: false },
    FAN: { sessions: [], todayMinutes: 0, todayRuns: 0, isRunning: false }
  };

  for (const { deviceType, state, startTime, endTime, durationSeconds } of activities) {
    if (deviceType !== 'PUMP' && deviceType !== 'FAN') continue;
    if (state !== 'finished' && state !== 'running') continue;

    const device = totals[deviceType];
    if (state === 'running') device.isRunning = true;

    const start = Date.parse(startTime);
    const recordedEnd = Date.parse(endTime);
    const fallbackEnd = state === 'running' ? now : start + durationSeconds * 1000;
    const end = Math.min(now, Number.isFinite(recordedEnd) ? recordedEnd : fallbackEnd);
    if (!(end > start)) continue;

    const todayOverlap = end - Math.max(start, todayStart);
    if (todayOverlap > 0) {
      device.todayMinutes += todayOverlap / 60_000;
      device.todayRuns++;
    }

    const visibleStart = Math.max(start, rangeStart);
    if (end > visibleStart) {
      device.sessions.push({ x: visibleStart, y: (end - visibleStart) / 60_000, start });
    }
  }

  return { rangeStart, now, totals };
}

function groupActivityBars(pumpSessions, fanSessions, rangeStart, now, chartWidth) {
  // Dành khoảng trống cho trục dọc và hai cột khi cùng có hoạt động.
  const plotWidth = Math.max(14, chartWidth - 80);
  const minimumGap = 14 * (now - rangeStart) / plotWidth;
  const sessions = [
    ...pumpSessions.map(session => ({ ...session, device: 'pump' })),
    ...fanSessions.map(session => ({ ...session, device: 'fan' }))
  ].sort((first, second) => first.x - second.x);
  const pump = [];
  const fan = [];
  let group;

  for (const session of sessions) {
    if (!group || session.x - group.x >= minimumGap) {
      const emptyBar = { x: session.x, y: null, runs: 0 };
      group = { x: session.x, pump: { ...emptyBar }, fan: { ...emptyBar } };
      pump.push(group.pump);
      fan.push(group.fan);
    }

    const bar = group[session.device];
    bar.y = (bar.y ?? 0) + session.y;
    bar.runs++;
    bar.firstStart = Math.min(bar.firstStart ?? session.start, session.start);
    bar.lastStart = Math.max(bar.lastStart ?? session.start, session.start);
  }

  return { pump, fan };
}

document.addEventListener('DOMContentLoaded', () => {
  const pumpStatuses = document.querySelectorAll('[data-device-status="pump"]');
  const fanStatuses = document.querySelectorAll('[data-device-status="fan"]');

  function updateDeviceStatus(badges, isOn) {
    const label = isOn == null ? 'Chưa rõ' : isOn ? 'Đang bật' : 'Đang tắt';
    for (const badge of badges) {
      if (badge.textContent !== label) badge.textContent = label;
      badge.classList.toggle('badge-green', Boolean(isOn));
      badge.classList.toggle('badge-neutral', !isOn);
    }
  }

  // ================= DEVICE ACTIVITY CHART (BƠM & QUẠT) =================
  let deviceChartInstance = null;
  let chartSessions;
  const canvasActivity = document.getElementById('deviceActivityChart');
  const chartContainer = document.getElementById('ovDeviceActivityChartContainer');
  const activityMessage = document.getElementById('ovDeviceActivityMessage');
  const pumpSummary = document.getElementById('ovPumpRunSummary');
  const fanSummary = document.getElementById('ovFanRunSummary');

  function renderDeviceActivityChart(rangeStart, now, pumpData, fanData) {
    chartSessions = { rangeStart, now, pumpData, fanData };
    if (deviceChartInstance) {
      deviceChartInstance.options.scales.x.min = rangeStart;
      deviceChartInstance.options.scales.x.max = now;
      deviceChartInstance.update('none');
      return;
    }

    deviceChartInstance = new Chart(canvasActivity, {
      type: 'bar',
      data: {
        datasets: [
          {
            label: 'Máy bơm nước',
            data: [],
            backgroundColor: '#1890ff',
            hoverBackgroundColor: '#096dd9'
          },
          {
            label: 'Quạt thông gió',
            data: [],
            backgroundColor: '#fa8c16',
            hoverBackgroundColor: '#d46b08'
          }
        ]
      },
      plugins: [{
        id: 'groupActivityBars',
        beforeUpdate(chart) {
          const { rangeStart, now, pumpData, fanData } = chartSessions;
          const { pump, fan } = groupActivityBars(pumpData, fanData, rangeStart, now, chart.width);
          const range = now - rangeStart;
          let smallestGap = range / (OV_ACTIVITY_TICK_COUNT - 1);
          for (let index = 1; index < pump.length; index++) {
            smallestGap = Math.min(smallestGap, pump[index].x - pump[index - 1].x);
          }
          // Giới hạn cả khoảng cách giữa hai cột khi các nhóm nằm xa nhau.
          const gapPixels = smallestGap / range * chart.width;
          const categoryPercentage = Math.min(0.8, 30 / gapPixels);
          Object.assign(chart.data.datasets[0], { data: pump, categoryPercentage });
          Object.assign(chart.data.datasets[1], { data: fan, categoryPercentage });
        }
      }],
      options: {
        responsive: true,
        animation: false,
        maintainAspectRatio: false,
        datasets: {
          bar: {
            maxBarThickness: 14,
            minBarLength: 2,
            borderRadius: 4,
            skipNull: true,
            clip: { left: 10, right: 10, top: 0, bottom: 0 }
          }
        },
        layout: {
          padding: { right: 10 }
        },
        interaction: {
          mode: 'index',
          axis: 'x',
          intersect: false
        },
        plugins: {
          legend: {
            display: false // Đã có legend tùy chỉnh ở header card
          },
          tooltip: {
            backgroundColor: '#ffffff',
            titleColor: '#0f172a',
            bodyColor: '#334155',
            borderColor: '#e2e8f0',
            borderWidth: 1,
            padding: 10,
            boxPadding: 4,
            usePointStyle: true,
            filter: item => item.raw.y !== null,
            callbacks: {
              title: () => '',
              label: ({ dataset, parsed, raw }) => {
                const runs = raw.runs > 1 ? ` (${raw.runs} phiên)` : '';
                return ` ${dataset.label}: ${OV_ACTIVITY_MINUTE_FORMAT.format(parsed.y)} phút${runs}`;
              },
              afterLabel: ({ raw }) => {
                const first = OV_ACTIVITY_SESSION_FORMAT.format(raw.firstStart);
                if (raw.firstStart === raw.lastStart) return first;
                return first + ' – ' + OV_ACTIVITY_SESSION_FORMAT.format(raw.lastStart);
              }
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            border: { display: false, dash: [4, 4] },
            ticks: {
              color: '#64748b',
              padding: 6,
              font: { size: 11 },
              maxTicksLimit: 6,
              callback: (val) => `${OV_ACTIVITY_MINUTE_FORMAT.format(val)}p`
            },
            grid: {
              color: '#f1f5f9',
              borderDash: [3, 3],
              drawBorder: false
            }
          },
          x: {
            type: 'linear',
            offset: false,
            min: rangeStart,
            max: now,
            grid: {
              display: false,
              drawBorder: false
            },
            ticks: {
              color: '#64748b',
              count: OV_ACTIVITY_TICK_COUNT,
              autoSkip: false,
              callback: value => OV_ACTIVITY_TIME_FORMAT.format(value),
              font: { size: 11.5 }
            }
          }
        }
      }
    });
  }

  function showActivityMessage(message) {
    activityMessage.textContent = message;
    activityMessage.hidden = message === '';
  }

  function clearDeviceActivity(message) {
    deviceChartInstance?.destroy();
    deviceChartInstance = null;
    chartContainer.hidden = true;
    pumpSummary.textContent = '—';
    fanSummary.textContent = '—';
    updateDeviceStatus(pumpStatuses, null);
    updateDeviceStatus(fanStatuses, null);
    showActivityMessage(message);
  }

  function updateDeviceActivitySummary(element, { todayMinutes, todayRuns }) {
    const minutes = OV_ACTIVITY_MINUTE_FORMAT.format(todayMinutes);
    element.innerHTML = `${minutes} phút <span style="font-size:12px; font-weight:400; color:#64748b;">(${todayRuns} lần)</span>`;
  }

  async function loadDeviceActivityChart() {
    const fieldId = getDeviceActivityFieldId();
    if (!fieldId) {
      clearDeviceActivity('Nhà kính này chưa được cấu hình mã khu vực.');
      return false;
    }

    try {
      const activities = await fetchOverviewDeviceActivities(fieldId);
      const { rangeStart, now, totals: { PUMP: pump, FAN: fan } } = summarizeDeviceActivities(activities, Date.now());
      updateDeviceStatus(pumpStatuses, pump.isRunning);
      updateDeviceStatus(fanStatuses, fan.isRunning);
      updateDeviceActivitySummary(pumpSummary, pump);
      updateDeviceActivitySummary(fanSummary, fan);

      if (!window.Chart) {
        showActivityMessage('Không thể hiển thị biểu đồ hoạt động thiết bị.');
        return false;
      }

      const hasActivity = pump.sessions.length > 0 || fan.sessions.length > 0;
      chartContainer.hidden = !hasActivity;
      if (hasActivity) renderDeviceActivityChart(rangeStart, now, pump.sessions, fan.sessions);
      showActivityMessage(hasActivity ? '' : 'Chưa có hoạt động thiết bị trong 24 giờ qua.');
      return true;
    } catch (err) {
      console.warn('[Overview] Không thể tải hoạt động thiết bị:', err.message);
      clearDeviceActivity('Không thể tải dữ liệu hoạt động thiết bị.');
      return false;
    }
  }

  subscribeLatestTelemetry(acceptOverviewReading);

  let overviewRequest = null;
  function refreshOverviewData() {
    overviewRequest ??= loadDeviceActivityChart()
      .finally(() => { overviewRequest = null; });
    return overviewRequest;
  }

  // ================= NÚT LÀM MỚI (REFRESH) =================
  const refreshBtn = document.getElementById('refreshOverviewBtn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      refreshBtn.disabled = true;
      refreshBtn.querySelector('span').textContent = 'Đang tải...';

      const activityLoaded = await refreshOverviewData();

      refreshBtn.disabled = false;
      refreshBtn.querySelector('span').textContent = 'Làm mới';
      showToast(activityLoaded ? 'Đã cập nhật hoạt động thiết bị' : activityMessage.textContent);
    });
  }

  refreshOverviewData();
  setInterval(() => {
    if (!document.hidden) refreshOverviewData();
  }, OV_ACTIVITY_REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshOverviewData();
  });
});
