/* ==========================================================================
   Smart Greenhouse Dashboard - Shared State & Layout Helper (js/common.js)
   ========================================================================== */

const STORAGE_KEY = 'SMART_GREENHOUSE_STATE_V1';

const defaultState = {
  selectedZone: 'Nhà kính số 1',
  pumpOn: false,
  pumpRunSec: 30,
  pumpRestMin: 10,
  fanOn: false,
  fanRunMin: 15,
  fanRestMin: 30,
  autoRule: {
    enabled: true,
    mode: 'AUTO',
    minSoilHum: 35,
    maxPumpSec: 30,
    restMin: 10,
    scheduleEnabled: true,
    startTime: '06:00',
    endTime: '18:00',
    days: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
  },
  zones: [
    {
      id: 1,
      // fieldId: MongoDB ObjectId của field này trong collection 'sensor_readings'
      // Lấy từ: db.getCollection('sensor_readings').findOne().field_id
      fieldId: 'REPLACE_WITH_FIELD_OBJECTID_1',
      name: 'Nhà kính số 1',
      area: 100,
      status: 'Hoạt động',
      badgeClass: 'badge-green',
      crop: 'Dưa lưới & Cà chua bi',
      image: 'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=400&q=80'
    },
    {
      id: 2,
      // fieldId: MongoDB ObjectId của field này trong collection 'sensor_readings'
      fieldId: 'REPLACE_WITH_FIELD_OBJECTID_2',
      name: 'Nhà kính số 2',
      area: 150,
      status: 'Bảo trì',
      badgeClass: 'badge-yellow',
      crop: 'Dâu tây giống Nhật',
      image: 'https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?auto=format&fit=crop&w=400&q=80'
    }
  ],
  logs: [
    { time: '28/04/2025 10:12', type: 'Máy bơm', event: 'Bật bơm tưới (30s)', status: 'Thành công' },
    { time: '28/04/2025 10:05', type: 'Máy bơm', event: 'Kích hoạt tưới tự động (Độ ẩm đất < 35%)', status: 'Thành công' },
    { time: '28/04/2025 09:56', type: 'Quạt', event: 'Tắt quạt thông gió', status: 'Thành công' },
    { time: '28/04/2025 08:30', type: 'Quạt', event: 'Bật quạt thông gió (15p)', status: 'Thành công' },
    { time: '28/04/2025 07:21', type: 'Cảnh báo', event: 'Nhiệt độ nhà kính vượt ngưỡng an toàn (34.2°C)', status: 'Đã xử lý' },
    { time: '27/04/2025 18:32', type: 'Quạt', event: 'Bật quạt thông gió (15p)', status: 'Thành công' },
    { time: '27/04/2025 17:15', type: 'Máy bơm', event: 'Tưới cây theo lịch trình buổi chiều (45s)', status: 'Thành công' },
    { time: '27/04/2025 14:20', type: 'Cảnh báo', event: 'Độ ẩm đất giảm xuống dưới ngưỡng 30%', status: 'Đã xử lý' },
    { time: '27/04/2025 12:00', type: 'Quạt', event: 'Bật quạt thông gió trưa hè (20p)', status: 'Thành công' },
    { time: '27/04/2025 11:30', type: 'Máy bơm', event: 'Bật bơm làm mát phun sương (60s)', status: 'Thành công' },
    { time: '27/04/2025 09:10', type: 'Quạt', event: 'Bật quạt thông gió (15p)', status: 'Thành công' },
    { time: '27/04/2025 06:45', type: 'Máy bơm', event: 'Tưới cây theo lịch trình buổi sáng (40s)', status: 'Thành công' },
    { time: '26/04/2025 18:00', type: 'Quạt', event: 'Tắt quạt thông gió cuối ngày', status: 'Thành công' },
    { time: '26/04/2025 15:30', type: 'Cảnh báo', event: 'Nhiệt độ phòng tăng cao (35.1°C)', status: 'Đã xử lý' },
    { time: '26/04/2025 08:00', type: 'Máy bơm', event: 'Kích hoạt tưới buổi sáng (30s)', status: 'Thành công' }
  ]
};

function getAppState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(defaultState));
      return JSON.parse(JSON.stringify(defaultState));
    }
    return Object.assign({}, defaultState, JSON.parse(raw));
  } catch (e) {
    return JSON.parse(JSON.stringify(defaultState));
  }
}

function saveAppState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Could not save state to localStorage', e);
  }
}

function addActivityLog(type, event, status = 'Thành công') {
  const state = getAppState();
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const timeStr = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  state.logs.unshift({ time: timeStr, type, event, status });
  saveAppState(state);
}

function showToast(message) {
  let toast = document.getElementById('app-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.setAttribute('role', 'status');
    toast.className = 'toast-box';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 2600);
}

/* ================= SHARED NAVIGATION ================= */
const SIDEBAR_NAV_ITEMS = [
  ['overview.html', 'Tổng quan', '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'],
  ['sensors.html', 'Cảm biến', '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4m8.4 0a6 6 0 0 0 0-8.4M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14"/>'],
  ['control.html', 'Điều khiển thiết bị', '<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>'],
  ['history.html', 'Lịch sử', '<path d="M3 4v5h5M3.5 9a9 9 0 1 1 .5 7M12 7v5l3 2"/>'],
  ['settings.html', 'Cài đặt', '<circle cx="12" cy="12" r="3"/><path d="m10 2-.6 2.3-2 .9L5 4l-2.5 4 1.9 1.8v4.4L2.5 16 5 20l2.4-1.2 2 .9L10 22h4l.6-2.3 2-.9L19 20l2.5-4-1.9-1.8V9.8L21.5 8 19 4l-2.4 1.2-2-.9L14 2z"/>']
];

function navIcon(shape) {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
}

const mobileMenu = matchMedia('(max-width: 900px)');

function syncSidebar() {
  const root = document.documentElement;
  const sidebar = document.getElementById('sidebar');
  const toggle = document.querySelector('.menu-toggle');
  const open = mobileMenu.matches && root.classList.contains('menu-open');
  const expanded = mobileMenu.matches ? open : !root.classList.contains('sidebar-collapsed');
  document.querySelector('.main-wrapper').inert = open;
  sidebar.inert = mobileMenu.matches && !open;
  toggle.setAttribute('aria-expanded', expanded);
  toggle.title = expanded ? 'Thu gọn menu' : 'Mở menu';
}

function toggleSidebar() {
  const root = document.documentElement;
  if (mobileMenu.matches) {
    const open = root.classList.toggle('menu-open');
    syncSidebar();
    document.querySelector(open ? '.menu-close' : '.menu-toggle').focus();
  } else {
    localStorage.setItem('SIDEBAR_COLLAPSED', root.classList.toggle('sidebar-collapsed'));
    syncSidebar();
  }
}

function setConnectionStatus(label, state) {
  const status = document.querySelector('.system-status');
  if (!status) return;
  status.dataset.state = state;
  status.textContent = label;
  status.title = label;
}

function updateNetworkStatus() {
  setConnectionStatus(navigator.onLine ? 'Có kết nối mạng' : 'Mất kết nối mạng',
    navigator.onLine ? 'online' : 'offline');
}

function initCommonLayout() {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  const page = location.pathname.split('/').pop();
  const title = SIDEBAR_NAV_ITEMS.find(([url]) => url === page)?.[1]
    ?? document.querySelector('h1')?.textContent ?? 'Smart Greenhouse';
  const links = SIDEBAR_NAV_ITEMS.map(([url, name, icon]) => `
    <a href="${url}" class="nav-link" ${page === url ? 'aria-current="page"' : ''} title="${name}">
      ${navIcon(icon)}<span>${name}</span>
    </a>`).join('');

  sidebar.innerHTML = `
    <div class="sidebar-heading">
      <a href="overview.html" class="sidebar-brand" aria-label="Smart Greenhouse">
        <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M4 29V13L18 3l14 10v16H4Z" stroke="#4ade80" stroke-width="2.8" stroke-linejoin="round"/>
          <path d="M18 29c0-7-2-11-9-11 1 6 4 7 8 7m1-2c6-1 9-4 9-10-7 0-10 4-9 10" fill="#4ade80"/>
          <path d="M18 29v-8" stroke="#4ade80" stroke-width="2"/>
        </svg>
        <span>Smart Greenhouse</span>
      </a>
      <button class="menu-close" type="button" title="Đóng menu" onclick="toggleSidebar()">
        ${navIcon('<path d="m6 6 12 12M6 18 18 6"/>')}
      </button>
    </div>
    <nav class="sidebar-nav" aria-label="Menu chính">${links}</nav>
    <div class="sidebar-footer">
      <div class="system-status" role="status"></div>
      <button type="button" class="nav-link" title="Đăng xuất" onclick="logout()">
        ${navIcon('<path d="M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5"/>')}<span>Đăng xuất</span>
      </button>
    </div>`;

  document.getElementById('topbar').innerHTML = `
    <div class="topbar-left">
      <button class="menu-toggle" aria-controls="sidebar" onclick="toggleSidebar()">
        ${navIcon('<path d="M3 6h18M3 12h18M3 18h18"/>')}
      </button>
      <a href="overview.html" class="home-link" title="Trang chủ">
        ${navIcon('<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z"/>')}
      </a>
      <span class="breadcrumb-separator">/</span>
      <span class="breadcrumb">${title}</span>
    </div>
    <div class="topbar-right">
      <span class="topbar-clock">
        ${navIcon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>')}
        <time id="topbarDatetime"></time>
      </span>
      <button class="notif-btn" title="Thông báo" onclick="showToast('Không có thông báo mới')">
        ${navIcon('<path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 6-2.5 8H21c0-2-3-2-3-8m-8 11a2.3 2.3 0 0 0 4 0"/>')}
      </button>
      <a class="user-profile" href="settings.html" title="Cài đặt">
        <span class="user-avatar">A</span><span>admin</span>
        ${navIcon('<path d="m6 9 6 6 6-6"/>')}
      </a>
    </div>`;
  updateTopbarDatetime();
  updateNetworkStatus();
  syncSidebar();
  requestAnimationFrame(() => document.documentElement.classList.remove('preload-transitions'));
}

function updateTopbarDatetime() {
  const time = document.getElementById('topbarDatetime');
  if (!time) return;
  const now = new Date();
  time.dateTime = now.toISOString();
  time.textContent = now.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) + '   ·   ' +
    now.toLocaleTimeString('vi-VN', { timeStyle: 'short' });
}

document.addEventListener('DOMContentLoaded', () => {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  const backdrop = document.createElement('div');
  backdrop.className = 'menu-backdrop';
  backdrop.addEventListener('click', toggleSidebar);
  sidebar.after(backdrop);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && document.documentElement.classList.contains('menu-open')) toggleSidebar();
  });
  mobileMenu.addEventListener('change', () => {
    document.documentElement.classList.remove('menu-open');
    syncSidebar();
  });
  window.addEventListener('online', updateNetworkStatus);
  window.addEventListener('offline', updateNetworkStatus);
  initCommonLayout();
  setInterval(updateTopbarDatetime, 30000);
});

window.logout = function () {
  if (confirm('Bạn có chắc chắn muốn đăng xuất khỏi hệ thống không?')) {
    localStorage.removeItem('SMART_GREENHOUSE_USER');
    showToast('Đang đăng xuất...');
    setTimeout(() => {
      window.location.href = 'login.html';
    }, 400);
  }
};

const useSameOriginApi = window.SMART_GREENHOUSE_SAME_ORIGIN_API === true;
const apiGatewayOrigin = useSameOriginApi ? '' : 'http://localhost:8080';

const SENSOR_READING_KEYS = {
  temp: ['temperature', 'air_temperature_c', 'air_temperature'],
  air: ['relativeHumidity', 'air_humidity_pct', 'air_humidity'],
  soil: ['soilMoisture', 'soil_moisture_pct', 'soil_moisture'],
  light: ['lightLux', 'light_lux', 'light_intensity']
};

const SENSOR_QUALITY_STYLES = new Map([
  ['OK', { label: 'Hợp lệ', badge: 'badge-green', point: '#15803d' }],
  ['INVALID', { label: 'Không hợp lệ', badge: 'badge-yellow', point: '#ca8a04' }],
  ['ANOMALY', { label: 'Bất thường', badge: 'badge-red', point: '#dc2626' }]
]);

function getSensorQualityFlag(quality, keys) {
  return keys.map(key => String(quality?.[key] ?? '').trim().toUpperCase())
    .find(flag => SENSOR_QUALITY_STYLES.has(flag));
}

function renderSensorQualityBadge(badge, quality, keys) {
  if (!badge) return;
  const flag = getSensorQualityFlag(quality, keys);
  badge.hidden = !flag;
  if (!flag) return;
  badge.title = flag;
  const { label } = SENSOR_QUALITY_STYLES.get(flag);

  if (badge.textContent !== label) badge.textContent = label;
  for (const [status, style] of SENSOR_QUALITY_STYLES) {
    badge.classList.toggle(style.badge, flag === status);
  }
  badge.classList.remove('badge-neutral');
}

// Mỗi trang dùng một kết nối cho các giá trị cảm biến hiện tại.
function subscribeLatestTelemetry(onReading) {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = useSameOriginApi ? location.host : `${location.hostname || 'localhost'}:8080`;
  const url = `${protocol}//${host}/api/telemetry/latest`;
  let socket;
  let retry;
  let delay = 1000;

  window.removeEventListener('online', updateNetworkStatus);
  window.removeEventListener('offline', updateNetworkStatus);
  setConnectionStatus('Đang kết nối…', 'pending');

  function connect() {
    socket = new WebSocket(url);
    socket.onopen = () => {
      delay = 1000;
      setConnectionStatus('Đã kết nối cảm biến', 'online');
    };
    socket.onmessage = event => onReading(JSON.parse(event.data));
    socket.onclose = () => {
      setConnectionStatus('Mất kết nối cảm biến', 'offline');
      retry = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 15000);
    };
  }

  window.addEventListener('pagehide', () => {
    clearTimeout(retry);
    socket.onclose = null;
    socket.close();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) connect();
  });
  connect();
}
