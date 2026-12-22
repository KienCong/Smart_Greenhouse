document.addEventListener('DOMContentLoaded', () => {

  // =========================================================
  // CẤU HÌNH API AUTOMATION-SERVICE
  // =========================================================
  const API_GATEWAY_URL = `${apiGatewayOrigin}/api/automation`;
  const API_DIRECT_URL  = 'http://localhost:8085/api/automation';

  // Mapping tab → deviceId quy ước chuẩn (khớp với firmware esp32_gateway & backend)
  const DEVICE_MAP = {
    'tuoi-cay':      { id: 'PUMP_01', name: 'Máy bơm tưới', type: 'pump', defaultMinutes: 5 },
    'quat-thong-gio': { id: 'FAN_01',  name: 'Quạt thông gió', type: 'fan', defaultMinutes: 15 }
  };

  const POLL_MS = 10000; // chu kỳ cập nhật trạng thái / gửi lại lệnh OFF
  let pollTimer = null;

  // Timer tự động ngắt theo tab
  const autoOffTimers = {
    'tuoi-cay': null,
    'quat-thong-gio': null
  };

  // Helper lấy Field ID hiện tại
  function getActiveFieldId() {
    const state = typeof getAppState === 'function' ? getAppState() : {};
    const zones = state.zones || [];
    const selectedZoneName = state.selectedZone;
    const zone = zones.find(z => z.name === selectedZoneName) || zones[0];
    
    return (zone && zone.fieldId && !zone.fieldId.startsWith('REPLACE'))
      ? zone.fieldId
      : '6ae17860acc00a053d9c7a7e';
  }

  // Khi chạy ngoài Docker, có thể gọi trực tiếp dịch vụ automation nếu Gateway lỗi.
  async function apiFetch(path, options = {}) {
    options.headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };

    if (useSameOriginApi) return fetch(`${API_GATEWAY_URL}${path}`, options);

    try {
      const res = await fetch(`${API_GATEWAY_URL}${path}`, options);
      if (res.ok || res.status < 500) return res;
      throw new Error(`Gateway returned ${res.status}`);
    } catch (gatewayErr) {
      try {
        return await fetch(`${API_DIRECT_URL}${path}`, options);
      } catch (directErr) {
        throw new Error('Không thể kết nối đến automation-service (cả port 8080 và 8085 đều không phản hồi)');
      }
    }
  }

  // =========================================================
  // CÁC PHẦN TỬ GIAO DIỆN
  // =========================================================
  const tabBtns = document.querySelectorAll('.tab-btn');


  const ruleConfigTitle = document.getElementById('ruleConfigTitle');
  const manualListTitle = document.getElementById('manualListTitle');
  const lblManualTime = document.getElementById('lblManualTime');
  const lblManualDuration = document.getElementById('lblManualDuration');
  const durationInput = document.getElementById('manualDuration');
  const manualAlertDesc = document.getElementById('manualAlertDesc');
  const btnScheduleManual = document.getElementById('btnScheduleManual');
  const manualScheduleForm = document.getElementById('manualScheduleForm');
  const manualScheduleTimeInput = document.getElementById('manualScheduleTime');


  function setManualScheduleOpen(open) {
    if (!manualScheduleForm || !btnScheduleManual || !manualScheduleTimeInput) return;

    manualScheduleForm.hidden = !open;
    btnScheduleManual.setAttribute('aria-expanded', String(open));

    if (open) {
      const start = new Date(Date.now() + 5 * 60 * 1000);
      const localStart = new Date(start.getTime() - start.getTimezoneOffset() * 60000);
      manualScheduleTimeInput.value = localStart.toISOString().slice(0, 16);
      manualScheduleTimeInput.focus();
    }
  }

  // Helper lấy active tab hiện tại
  function getActiveTab() {
    return document.querySelector('.tab-btn.active')?.dataset.tab || 'tuoi-cay';
  }

  // Helper kiểm tra thiết bị của tab hiện tại đang bật hay tắt
  function isDeviceRunning(tab) {
    const stateObj = getAppState();
    return tab === 'quat-thong-gio' ? !!stateObj.fanOn : !!stateObj.pumpOn;
  }

  // =========================================================
  // ĐỒNG BỘ NÚT "TƯỚI NGAY / BẬT QUẠT" VÀ "DỪNG"
  // =========================================================
  function updateRunButtonUI() {
    const btn = document.getElementById('btnRunNow');
    if (!btn) return;

    const activeTab = getActiveTab();
    const running = isDeviceRunning(activeTab);

    if (running) {
      // Khi đang hoạt động: Chuyển sang nút DỪNG màu đỏ
      btn.classList.remove('btn-primary');
      btn.classList.add('btn-danger');
      btn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <rect x="5" y="5" width="14" height="14" rx="2"></rect>
        </svg>
        <span id="lblRunNowText">${activeTab === 'quat-thong-gio' ? 'Dừng quạt' : 'Dừng tưới'}</span>
      `;
      btn.title = `Nhấn để dừng ${activeTab === 'quat-thong-gio' ? 'quạt' : 'máy bơm'} ngay lập tức`;
    } else {
      // Khi đang tắt: Trở về nút TƯỚI NGAY / BẬT QUẠT NGAY màu xanh
      btn.classList.remove('btn-danger');
      btn.classList.add('btn-primary');
      btn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
        </svg>
        <span id="lblRunNowText">${activeTab === 'quat-thong-gio' ? 'Bật quạt ngay' : 'Tưới ngay'}</span>
      `;
      btn.title = `Kích hoạt ${activeTab === 'quat-thong-gio' ? 'quạt' : 'máy bơm'} ngay lập tức`;
    }
  }

  // Hai thiết bị dùng chung ô nhập nhưng lưu thời lượng thủ công riêng.
  function saveManualDuration() {
    if (!durationInput.validity.valid) return;
    const state = getAppState();
    state.manualDurationMinutes ??= {};
    state.manualDurationMinutes[DEVICE_MAP[getActiveTab()].id] = durationInput.valueAsNumber;
    saveAppState(state);
  }

  durationInput.addEventListener('change', saveManualDuration);

  // Cập nhật nhãn và mô tả khi chuyển tab ở chế độ MANUAL
  function updateManualTabLabels(tab) {
    const device = DEVICE_MAP[tab];
    durationInput.value = getAppState().manualDurationMinutes?.[device.id] ?? device.defaultMinutes;

    if (tab === 'quat-thong-gio') {
      if (ruleConfigTitle) ruleConfigTitle.textContent = 'Điều khiển quạt thủ công';
      if (manualListTitle) manualListTitle.textContent = 'Lịch quạt thủ công';
      if (lblManualTime) lblManualTime.textContent = 'Thời điểm bật quạt';
      if (lblManualDuration) lblManualDuration.textContent = 'Thời gian chạy quạt (phút)';
      if (manualAlertDesc) {
        manualAlertDesc.textContent = 'Quạt thông gió đang ở chế độ thủ công. Bạn có thể kích hoạt chạy ngay hoặc hẹn giờ thực thi độc lập với cảm biến nhiệt độ.';
      }
    } else {
      if (ruleConfigTitle) ruleConfigTitle.textContent = 'Điều khiển tưới thủ công';
      if (manualListTitle) manualListTitle.textContent = 'Lịch tưới thủ công';
      if (lblManualTime) lblManualTime.textContent = 'Thời điểm tưới';
      if (lblManualDuration) lblManualDuration.textContent = 'Thời gian tưới (phút)';
      if (manualAlertDesc) {
        manualAlertDesc.textContent = 'Máy bơm đang ở chế độ thủ công. Bạn có thể kích hoạt tưới ngay hoặc hẹn giờ thực thi độc lập với cảm biến độ ẩm đất.';
      }
    }
  }

  // Sự kiện chuyển Tab (Tưới cây / Quạt thông gió)
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      if (tab !== getActiveTab()) setManualScheduleOpen(false);
      tabBtns.forEach(b => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', b === btn);
      });
      updateManualTabLabels(tab);
      updateRunButtonUI();
      loadManualSchedules();
    });
  });

  // =========================================================
  // BACKEND API: GỬI LỆNH ĐIỀU KHIỂN THIẾT BỊ (ON / OFF)
  // =========================================================
  async function sendDeviceCommand(deviceId, action, fieldId = getActiveFieldId()) {

    try {
      const res = await apiFetch(`/devices/${deviceId}/commands`, {
        method: 'POST',
        body: JSON.stringify({
          fieldId: fieldId,
          action: action
        })
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Mã lỗi ${res.status}: ${errorText || res.statusText}`);
      }

      const data = await res.json();
      console.log(`[Automation API] Lệnh ${action} gửi thành công:`, data);
      return data;
    } catch (err) {
      console.error('[Automation API] Lỗi gửi lệnh điều khiển:', err);
      throw err;
    }
  }

  // =========================================================
  // BACKEND API: TẠO LỊCH HẸN GIỜ (SCHEDULE)
  // =========================================================
  async function createDeviceSchedule(deviceRef, startTimeIso, durationSeconds) {
    const fieldId = getActiveFieldId();

    try {
      const res = await apiFetch(`/schedules/${fieldId}`, {
        method: 'POST',
        body: JSON.stringify({
          deviceRef: deviceRef,
          startTime: startTimeIso,
          durationSeconds: durationSeconds,
          triggerType: 'MANUAL'
        })
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Mã lỗi ${res.status}: ${errorText || res.statusText}`);
      }

      const data = await res.json();
      console.log('[Automation API] Tạo lịch thành công:', data);
      return data;
    } catch (err) {
      console.error('[Automation API] Lỗi tạo lịch:', err);
      throw err;
    }
  }

  // =========================================================
  // BACKEND API: XÓA LỊCH HẸN GIỜ (HỦY LỊCH PENDING)
  // =========================================================
  async function deleteBackendSchedule(scheduleId) {
    try {
      const res = await apiFetch(`/schedules/${scheduleId}`, { method: 'DELETE' });
      return res.ok;
    } catch (e) {
      console.warn('[Automation API] Lỗi xóa lịch trên backend:', e.message);
      return false;
    }
  }

  // =========================================================
  // TỰ ĐỘNG NGẮT: thời điểm kết thúc được lưu lại, không mất khi tải lại trang
  // =========================================================
  function markStopped(tab) {
    clearTimeout(autoOffTimers[tab]);
    autoOffTimers[tab] = null;
    const s = getAppState();
    if (tab === 'quat-thong-gio') s.fanOn = false;
    else s.pumpOn = false;
    (s.manualSchedules || []).forEach(item => {
      if (item.targetTab === tab && item.status === 'RUNNING') item.status = 'DONE';
    });
    if (s.activeRuns) delete s.activeRuns[tab];
    saveAppState(s);
  }

  function armAutoOff(tab, delay) {
    clearTimeout(autoOffTimers[tab]);
    const run = getAppState().activeRuns?.[tab];
    if (!run) return;

    autoOffTimers[tab] = setTimeout(async () => {
      // Lần chạy có thể đã được dừng hoặc thay mới (ví dụ ở tab trình duyệt khác)
      if (getAppState().activeRuns?.[tab]?.endsAt !== run.endsAt) return;
      const device = DEVICE_MAP[tab];
      try {
        await sendDeviceCommand(device.id, 'OFF', run.fieldId);
      } catch (e) {
        showToast(`⚠️ Chưa tắt được ${device.name.toLowerCase()}, sẽ thử lại.`);
        armAutoOff(tab, POLL_MS);
        return;
      }
      markStopped(tab);
      updateRunButtonUI();
      loadManualSchedules();
      showToast(`Đã hoàn tất chu kỳ ${device.name.toLowerCase()} (${run.minutes} phút)`);
    }, delay ?? Math.max(0, run.endsAt - Date.now()));
  }

  // =========================================================
  // HÀM DỪNG THIẾT BỊ NGAY LẬP TỨC (DÙNG CHO NÚT DỪNG LỚN)
  // =========================================================
  async function stopActiveDevice() {
    const activeTab = getActiveTab();
    const currentDevice = DEVICE_MAP[activeTab];

    showToast(`Đang gửi lệnh dừng ${currentDevice.name.toLowerCase()}...`);

    try {
      await sendDeviceCommand(currentDevice.id, 'OFF', getAppState().activeRuns?.[activeTab]?.fieldId);
      showToast(`Đã dừng ${currentDevice.name.toLowerCase()} thành công!`);
    } catch (err) {
      // Giữ nguyên trạng thái đang chạy để người dùng bấm Dừng lại
      showToast(`⚠️ Chưa dừng được ${currentDevice.name.toLowerCase()}: ${err.message}`);
      return;
    }

    markStopped(activeTab);
    addActivityLog(currentDevice.name, `Dừng ${currentDevice.name.toLowerCase()} thủ công ngay lập tức`, 'Thành công');

    // Cập nhật lại giao diện nút và bảng
    updateRunButtonUI();
    loadManualSchedules();
  }

  // =========================================================
  // RENDER BẢNG DANH SÁCH LỊCH THỦ CÔNG
  // LƯU Ý: Dòng RUNNING không cho click dừng tại đây, mà phải dùng nút Dừng lớn
  // =========================================================
  const PAGE_SIZE = 10; // Số dòng mỗi trang
  let currentPage = 1;  // Trang hiện tại (bắt đầu từ 1)
  let cachedScheduleList = []; // Cache toàn bộ danh sách để phân trang

  // Render phần trang vào DOM
  function renderPagination(totalItems) {
    const paginationEl = document.getElementById('manualPagination');
    const infoEl       = document.getElementById('manualPaginationInfo');
    const numbersEl    = document.getElementById('manualPageNumbers');
    const prevBtn      = document.getElementById('manualPagePrev');
    const nextBtn      = document.getElementById('manualPageNext');
    if (!paginationEl) return;

    const totalPages = Math.ceil(totalItems / PAGE_SIZE);

    if (totalPages <= 1) {
      paginationEl.style.display = 'none';
      return;
    }

    paginationEl.style.display = 'flex';

    const from = Math.min((currentPage - 1) * PAGE_SIZE + 1, totalItems);
    const to   = Math.min(currentPage * PAGE_SIZE, totalItems);
    infoEl.textContent = `${from}–${to} trong ${totalItems} lịch`;

    // Vô hiệu hóa nút Trước / Tiếp
    if (prevBtn) prevBtn.disabled = currentPage <= 1;
    if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

    // Render số trang (hiện tối đa 5 nút số, có dấu "…" khi cần)
    if (numbersEl) {
      const pages = [];
      if (totalPages <= 7) {
        for (let i = 1; i <= totalPages; i++) pages.push(i);
      } else {
        pages.push(1);
        if (currentPage > 3) pages.push('…');
        for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) {
          pages.push(i);
        }
        if (currentPage < totalPages - 2) pages.push('…');
        pages.push(totalPages);
      }

      numbersEl.innerHTML = pages.map(p =>
        p === '…'
          ? `<span style="padding:0 4px; color:#94a3b8;">…</span>`
          : `<button class="btn ${p === currentPage ? 'btn-primary' : 'btn-outline'}"
                     data-page="${p}"
                     style="padding:4px 10px; font-size:12.5px; min-width:32px;">${p}</button>`
      ).join('');

      numbersEl.querySelectorAll('button[data-page]').forEach(btn => {
        btn.addEventListener('click', () => {
          currentPage = Number(btn.dataset.page);
          renderSchedulePage();
        });
      });
    }

    if (prevBtn) {
      prevBtn.onclick = () => { if (currentPage > 1) { currentPage--; renderSchedulePage(); } };
    }
    if (nextBtn) {
      nextBtn.onclick = () => { if (currentPage < totalPages) { currentPage++; renderSchedulePage(); } };
    }
  }

  // Render trang hiện tại từ cachedScheduleList
  function renderSchedulePage() {
    const tbody = document.getElementById('manualScheduleTableBody');
    const activeTab = getActiveTab();
    if (!tbody) return;

    const totalItems = cachedScheduleList.length;

    if (!totalItems) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#94a3b8; padding:24px 16px;">Chưa có lịch điều khiển thủ công nào</td></tr>`;
      const paginationEl = document.getElementById('manualPagination');
      if (paginationEl) paginationEl.style.display = 'none';
      return;
    }

    const start = (currentPage - 1) * PAGE_SIZE;
    const pageItems = cachedScheduleList.slice(start, start + PAGE_SIZE);

    tbody.innerHTML = pageItems.map(item => {
      let badgeHtml = '';
      let actionHtml = '';

      if (item.status === 'RUNNING') {
        const text = activeTab === 'quat-thong-gio' ? 'Đang chạy quạt' : 'Đang tưới';
        badgeHtml = `<span class="badge badge-running">${text}</span>`;
        // KHÔNG cho click Dừng tại đây, hiển thị chỉ báo trạng thái rõ ràng
        actionHtml = `<span style="color:#059669; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:4px;">
          <span style="width:6px; height:6px; border-radius:50%; background:#10b981;"></span>Đang chạy
        </span>`;
      } else if (item.status === 'PENDING') {
        badgeHtml = `<span class="badge badge-blue">Chờ thực thi</span>`;
        actionHtml = `<button type="button" class="btn-secondary-sm" data-action="cancel" data-id="${item.id}" data-is-backend="${!!item.isBackend}">Hủy</button>`;
      } else if (item.status === 'DONE') {
        badgeHtml = `<span class="badge badge-green">Hoàn tất</span>`;
        actionHtml = `<span style="color:#94a3b8; font-size:12px;">—</span>`;
      } else {
        badgeHtml = `<span class="badge badge-yellow">Đã dừng / Hủy</span>`;
        actionHtml = `<span style="color:#94a3b8; font-size:12px;">—</span>`;
      }

      return `
        <tr>
          <td data-label="Thời điểm"><strong style="color:#1e293b;">${item.scheduledTime}</strong></td>
          <td data-label="Thời lượng">${item.durationMinutes == null ? '—' : item.durationMinutes + ' phút'}</td>
          <td data-label="Trạng thái">${badgeHtml}</td>
          <td data-label="Thao tác" style="text-align:right;">${actionHtml}</td>
        </tr>
      `;
    }).join('');

    // Gắn sự kiện CHỈ cho nút HỦY lịch chờ (PENDING)
    tbody.querySelectorAll('button[data-action="cancel"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const isBackend = btn.dataset.isBackend === 'true';
        showToast('Đang hủy lịch hẹn giờ...');
        btn.disabled = true;
        if (isBackend && !await deleteBackendSchedule(id)) {
          btn.disabled = false;
          showToast('Không thể hủy lịch trên máy chủ.');
          return;
        }
        const stateObj = getAppState();
        const localItem = (stateObj.manualSchedules || []).find(x => String(x.id) === String(id));
        if (localItem) localItem.status = 'CANCELLED';
        saveAppState(stateObj);
        showToast('Đã hủy lịch hẹn giờ thành công!');
        loadManualSchedules();
      });
    });

    renderPagination(totalItems);
  }

  let scheduleRequest;
  async function loadManualSchedules({ silent = false } = {}) {
    clearTimeout(pollTimer);
    scheduleRequest?.abort();
    scheduleRequest = new AbortController();
    const { signal } = scheduleRequest;
    const activeTab = getActiveTab();
    const type = DEVICE_MAP[activeTab].type.toUpperCase();
    const fieldId = getActiveFieldId();
    const activities = new Map();
    const states = { waiting: 'PENDING', running: 'RUNNING', finished: 'DONE', cancel: 'CANCELLED' };
    const pageSize = 100;
    const tbody = document.getElementById('manualScheduleTableBody');
    if (!silent) {
      document.getElementById('manualPagination').style.display = 'none';
      tbody.innerHTML = '<tr><td colspan="4">Đang tải lịch thủ công…</td></tr>';
    }

    let loadedFromServer = false;
    try {
      for (let page = 0; ; page++) {
        const items = await fetchDeviceActivityPage(fieldId, { type, page, size: pageSize, signal });
        if (signal.aborted) return false;
        for (const item of items) {
          if (item.triggerType !== 'MANUAL' || item.deviceType !== type) continue;
          const start = Date.parse(item.startTime);
          activities.set(item.id, {
            id: item.id,
            startMs: Number.isFinite(start) ? start : 0,
            scheduledTime: Number.isFinite(start) ? new Date(start).toLocaleString('vi-VN') : '—',
            durationMinutes: Number.isFinite(item.durationSeconds)
              ? Number((item.durationSeconds / 60).toFixed(2)) : null,
            status: states[item.state],
            isBackend: true
          });
        }
        if (items.length < pageSize) break;
      }
      cachedScheduleList = Array.from(activities.values());
      // Backend chưa ghi nhận lần chạy này: vẫn hiển thị dựa trên dữ liệu đã lưu trên máy
      const run = getAppState().activeRuns?.[activeTab];
      const runStart = run ? run.endsAt - run.minutes * 60000 : 0;
      // Bản ghi "running" cũ bị treo không được che mất lần chạy mới
      if (run && !cachedScheduleList.some(i => i.status === 'RUNNING' && Math.abs(i.startMs - runStart) < 60000)) {
        cachedScheduleList.unshift({
          id: `local-${run.endsAt}`,
          startMs: runStart,
          scheduledTime: new Date(run.endsAt - run.minutes * 60000).toLocaleString('vi-VN'),
          durationMinutes: run.minutes,
          status: 'RUNNING'
        });
      }
      // Mới nhất lên đầu, để lần chạy vừa bật không rơi sang trang sau
      cachedScheduleList.sort((a, b) => b.startMs - a.startMs);
      loadedFromServer = true;
    } catch (error) {
      if (signal.aborted) return false;
      console.warn('[Automation API] Không thể tải hoạt động thiết bị:', error.message);
      if (silent) {
        pollTimer = setTimeout(() => loadManualSchedules({ silent: true }), POLL_MS);
        return false;
      }
      cachedScheduleList = (getAppState().manualSchedules || []).filter(item => item.targetTab === activeTab);
      showToast('Không thể tải lịch từ máy chủ. Đang hiển thị lịch lưu trên máy.');
    }

    currentPage = silent
      ? Math.min(currentPage, Math.max(1, Math.ceil(cachedScheduleList.length / PAGE_SIZE)))
      : 1;
    renderSchedulePage();
    // Luôn cập nhật khi trang đang mở, để lịch hẹn tự chuyển trạng thái
    clearTimeout(pollTimer);
    pollTimer = setTimeout(() => loadManualSchedules({ silent: true }), POLL_MS);
    return loadedFromServer;
  }

  // Nút Làm mới danh sách thủ công
  const btnRefresh = document.getElementById('btnRefreshManualList');
  if (btnRefresh) {
    btnRefresh.addEventListener('click', async () => {
      showToast('Đang làm mới danh sách lịch...');
      const loaded = await loadManualSchedules();
      updateRunButtonUI();
      if (loaded) showToast('Đã làm mới danh sách lịch!');
    });
  }

  // =========================================================
  // ĐẶT LỊCH THỦ CÔNG (SCHEDULE MANUAL)
  // =========================================================
  if (btnScheduleManual && manualScheduleForm && manualScheduleTimeInput) {
    btnScheduleManual.addEventListener('click', () => {
      setManualScheduleOpen(manualScheduleForm.hidden);
    });

    document.getElementById('btnCancelManualSchedule')?.addEventListener('click', () => {
      setManualScheduleOpen(false);
      btnScheduleManual.focus();
    });

    manualScheduleForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const activeTab = getActiveTab();
      const currentDevice = DEVICE_MAP[activeTab];
      if (!durationInput.reportValidity()) return;
      const durationVal = durationInput.valueAsNumber;
      const timeVal = manualScheduleTimeInput.value;

      if (!timeVal) {
        showToast('⚠️ Vui lòng chọn thời điểm thực thi');
        return;
      }

      const targetDate = new Date(timeVal);
      const now = new Date();

      if (targetDate <= now) {
        showToast('⚠️ Thời điểm đặt lịch phải ở trong tương lai');
        return;
      }

      // Format ISO có time zone offset (ví dụ +07:00) cho OffsetDateTime của Spring Boot
      const tzOffset = -targetDate.getTimezoneOffset();
      const sign = tzOffset >= 0 ? '+' : '-';
      const pad = n => String(Math.floor(Math.abs(n))).padStart(2, '0');
      const offsetStr = `${sign}${pad(tzOffset / 60)}:${pad(tzOffset % 60)}`;
      const startTimeIso = new Date(targetDate.getTime() - targetDate.getTimezoneOffset() * 60000)
        .toISOString().slice(0, 19) + offsetStr;

      setManualScheduleOpen(false);
      btnScheduleManual.focus();
      showToast(`Đang đặt lịch ${currentDevice.name.toLowerCase()} trên máy chủ...`);

      try {
        await createDeviceSchedule(currentDevice.id, startTimeIso, durationVal * 60);
        showToast(`Đã lưu lịch ${currentDevice.name.toLowerCase()} lên hệ thống tự động!`);
      } catch (err) {
        console.warn('[Automation API] Không thể lưu lịch lên backend:', err);
        showToast(`⚠️ Chưa kết nối được backend (${err.message}). Đã lưu lịch tạm trên máy.`);
      }

      const padNum = n => String(n).padStart(2, '0');
      const formattedTime = `${padNum(targetDate.getDate())}/${padNum(targetDate.getMonth() + 1)}/${targetDate.getFullYear()} ${padNum(targetDate.getHours())}:${padNum(targetDate.getMinutes())}`;

      const stateObj = getAppState();
      stateObj.manualSchedules = stateObj.manualSchedules || [];
      stateObj.manualSchedules.unshift({
        id: Date.now(),
        device: currentDevice.name,
        targetTab: activeTab,
        scheduledTime: formattedTime,
        durationMinutes: durationVal,
        status: 'PENDING'
      });
      saveAppState(stateObj);

      addActivityLog(currentDevice.name, `Đặt lịch ${currentDevice.name.toLowerCase()} vào ${formattedTime} (${durationVal} phút)`, 'Thành công');
      loadManualSchedules();
    });
  }

  // =========================================================
  // XỬ LÝ NÚT CHÍNH (TƯỚI NGAY / BẬT QUẠT NGAY hoặc DỪNG)
  // =========================================================
  const runNowModal = document.getElementById('runNowModal');
  const btnRunNow = document.getElementById('btnRunNow');
  const modalCancelBtn = document.getElementById('modalCancelBtn');
  const modalConfirmBtn = document.getElementById('modalConfirmBtn');

  const modalConfirmTitle = document.getElementById('modalConfirmTitle');
  const modalConfirmDesc = document.getElementById('modalConfirmDesc');
  const modalZoneName = document.getElementById('modalZoneName');
  const modalDeviceName = document.getElementById('modalDeviceName');
  const modalDurationText = document.getElementById('modalDurationText');

  // Khi click vào nút chính (btnRunNow):
  // - Nếu thiết bị đang CHẠY -> Dừng thiết bị ngay (gọi stopActiveDevice)
  // - Nếu thiết bị đang TẮT  -> Mở Modal xác nhận kích hoạt
  if (btnRunNow) {
    btnRunNow.addEventListener('click', async () => {
      const activeTab = getActiveTab();
      const running = isDeviceRunning(activeTab);

      if (running) {
        // ĐANG CHẠY: Nhấn nút Dừng
        await stopActiveDevice();
      } else {
        // ĐANG TẮT: Mở modal xác nhận kích hoạt
        if (!durationInput.reportValidity()) return;
        const durationVal = durationInput.valueAsNumber;
        const stateObj = getAppState();

        if (modalZoneName) modalZoneName.textContent = stateObj.selectedZone || 'Nhà kính số 1';

        if (activeTab === 'quat-thong-gio') {
          if (modalConfirmTitle) modalConfirmTitle.textContent = 'Bật quạt ngay?';
          if (modalConfirmDesc) modalConfirmDesc.textContent = 'Bạn có chắc chắn muốn kích hoạt quạt thông gió ngay bây giờ không?';
          if (modalDeviceName) modalDeviceName.textContent = 'Quạt thông gió';
        } else {
          if (modalConfirmTitle) modalConfirmTitle.textContent = 'Tưới ngay?';
          if (modalConfirmDesc) modalConfirmDesc.textContent = 'Bạn có chắc chắn muốn kích hoạt máy bơm tưới ngay bây giờ không?';
          if (modalDeviceName) modalDeviceName.textContent = 'Máy bơm tưới';
        }

        if (modalDurationText) modalDurationText.textContent = `${durationVal} phút`;
        runNowModal?.showModal();
      }
    });
  }

  function closeModal() {
    runNowModal?.close();
  }

  if (modalCancelBtn) modalCancelBtn.addEventListener('click', closeModal);
  if (runNowModal) {
    runNowModal.addEventListener('click', (e) => {
      if (e.target === runNowModal) closeModal();
    });
  }

  // Kích hoạt ngay lập tức từ Modal
  if (modalConfirmBtn) {
    modalConfirmBtn.addEventListener('click', async () => {
      closeModal();
      const activeTab = getActiveTab();
      const currentDevice = DEVICE_MAP[activeTab];
      saveManualDuration();
      const durationVal = durationInput.valueAsNumber;

      showToast(`Đang gửi lệnh kích hoạt ${currentDevice.name.toLowerCase()} xuống thiết bị...`);

      try {
        await sendDeviceCommand(currentDevice.id, 'ON');
        showToast(`Đã bật ${currentDevice.name.toLowerCase()} thành công!`);
      } catch (err) {
        showToast(`⚠️ Không thể kết nối backend: ${err.message}. Đã bật trạng thái.`);
      }

      // Cập nhật state local sang BẬT
      const stateObj = getAppState();
      stateObj.manualSchedules = stateObj.manualSchedules || [];

      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      const timeStr = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

      // Chuyển các lịch đang chạy cũ thành DONE
      stateObj.manualSchedules.forEach(item => {
        if (item.targetTab === activeTab && item.status === 'RUNNING') {
          item.status = 'DONE';
        }
      });

      // Thêm lịch RUNNING mới vào danh sách
      stateObj.manualSchedules.unshift({
        id: Date.now(),
        device: currentDevice.name,
        targetTab: activeTab,
        scheduledTime: timeStr,
        durationMinutes: durationVal,
        status: 'RUNNING'
      });

      if (activeTab === 'quat-thong-gio') {
        stateObj.fanOn = true;
      } else {
        stateObj.pumpOn = true;
      }

      stateObj.activeRuns ??= {};
      stateObj.activeRuns[activeTab] = {
        fieldId: getActiveFieldId(),
        minutes: durationVal,
        endsAt: Date.now() + durationVal * 60 * 1000
      };

      saveAppState(stateObj);
      addActivityLog(currentDevice.name, `Kích hoạt ${currentDevice.name.toLowerCase()} thủ công ngay lập tức (${durationVal} phút)`, 'Thành công');

      // CẬP NHẬT NÚT SANG TRẠNG THÁI "DỪNG" MÀU ĐỎ NGAY LẬP TỨC
      updateRunButtonUI();
      loadManualSchedules();

      // Hẹn giờ tự động tắt sau khi hết thời gian chạy
      armAutoOff(activeTab);
    });
  }

  // Quay lại tab trình duyệt thì cập nhật ngay (tab chạy nền bị trình duyệt làm chậm timer)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) loadManualSchedules({ silent: true });
  });

  // Khôi phục timer (lần chạy đã quá hạn sẽ được gửi OFF ngay)
  Object.keys(DEVICE_MAP).forEach(tab => armAutoOff(tab));

  updateManualTabLabels(getActiveTab());
  updateRunButtonUI();
  loadManualSchedules();
});