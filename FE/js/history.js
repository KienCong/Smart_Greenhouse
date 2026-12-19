document.addEventListener('DOMContentLoaded', () => {
  const tbody = document.getElementById('historyTableBody');
  const message = document.getElementById('historyMessage');
  const pagination = document.getElementById('historyPagination');
  const pageNumber = document.getElementById('historyCurrentPage');
  const prevButton = document.getElementById('historyPrevPage');
  const nextButton = document.getElementById('historyNextPage');
  const pills = document.querySelectorAll('#historyFilterPills .pill-btn');

  const headings = Array.from(tbody.closest('table').querySelectorAll('th'), th => th.textContent);
  const PAGE_SIZE = 10;
  const dateFormat = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'medium',
    hourCycle: 'h23'
  });
  const durationFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
  const deviceLabels = new Map([
    ['PUMP', ['Máy bơm', 'badge-blue']],
    ['FAN', ['Quạt', 'badge-yellow']]
  ]);
  const stateLabels = new Map([
    ['waiting', ['Chờ thực thi', 'badge-yellow']],
    ['running', ['Đang chạy', 'badge-blue']],
    ['cancel', ['Đã hủy', 'badge-red']],
    ['finished', ['Hoàn tất', 'badge-green']]
  ]);
  const triggerLabels = new Map([
    ['MANUAL', 'Thủ công'],
    ['AUTO', 'Tự động']
  ]);

  let currentPage = 0;
  let currentFilter = 'ALL';
  let pendingRequest;

  function formatDate(value, planned) {
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) return '—';
    return dateFormat.format(timestamp) + (planned ? ' (dự kiến)' : '');
  }

  function formatDuration(seconds, planned) {
    if (!Number.isFinite(seconds) || seconds < 0) return '—';
    return `${durationFormat.format(seconds)} giây${planned ? ' (dự kiến)' : ''}`;
  }

  function createActivityRow(activity) {
    const plannedStart = activity.state === 'waiting' || activity.state === 'cancel';
    const plannedEnd = plannedStart || (activity.state === 'running' && activity.endTime != null);
    const columns = [
      deviceLabels.get(activity.deviceType) || ['Thiết bị', 'badge-blue'],
      [formatDate(activity.startTime, plannedStart)],
      [formatDate(activity.endTime, plannedEnd)],
      [formatDuration(activity.durationSeconds, plannedEnd)],
      [triggerLabels.get(activity.triggerType) || '—'],
      stateLabels.get(activity.state) || ['Không xác định']
    ];

    const row = document.createElement('tr');
    for (const [label, badgeClass] of columns) {
      const cell = row.insertCell();
      cell.dataset.label = headings[cell.cellIndex];
      if (badgeClass) {
        const badge = document.createElement('span');
        badge.className = `badge ${badgeClass}`;
        badge.textContent = label;
        cell.append(badge);
      } else {
        cell.textContent = label;
      }
    }
    return row;
  }

  function showMessage(text) {
    message.textContent = text;
    message.hidden = text === '';
  }

  async function loadPage(page) {
    pendingRequest?.abort();
    const controller = new AbortController();
    pendingRequest = controller;
    const { signal } = controller;

    tbody.replaceChildren();
    pagination.hidden = true;
    prevButton.disabled = true;
    nextButton.disabled = true;

    const fieldId = getDeviceActivityFieldId();
    if (!fieldId) {
      showMessage('Nhà kính này chưa được cấu hình mã khu vực.');
      return;
    }

    showMessage('Đang tải lịch sử hoạt động…');
    const type = currentFilter === 'ALL' ? undefined : currentFilter;

    try {
      const activities = await fetchDeviceActivityPage(fieldId, { page, size: PAGE_SIZE, type, signal });
      if (signal.aborted) return;

      // API trả danh sách thuần. Kiểm tra một bản ghi ở vị trí đầu trang kế tiếp.
      const hasNext = activities.length === PAGE_SIZE
        && (await fetchDeviceActivityPage(fieldId, { page: (page + 1) * PAGE_SIZE, size: 1, type, signal })).length > 0;
      if (signal.aborted) return;

      tbody.replaceChildren(...activities.map(createActivityRow));
      currentPage = page;
      pageNumber.textContent = String(page + 1);
      prevButton.disabled = page === 0;
      nextButton.disabled = !hasNext;
      pagination.hidden = activities.length === 0 && page === 0;
      showMessage(activities.length ? '' : 'Không có hoạt động thiết bị nào trong mục đã chọn.');
    } catch (error) {
      if (signal.aborted) return;
      console.warn('[History] Không thể tải lịch sử hoạt động thiết bị:', error.message);
      showMessage('Không thể tải lịch sử hoạt động. Bấm bộ lọc để thử lại.');
    }
  }

  prevButton.addEventListener('click', () => loadPage(currentPage - 1));
  nextButton.addEventListener('click', () => loadPage(currentPage + 1));

  pills.forEach(button => {
    button.addEventListener('click', () => {
      for (const pill of pills) {
        const selected = pill === button;
        pill.classList.toggle('active', selected);
        pill.setAttribute('aria-pressed', String(selected));
      }
      currentFilter = button.dataset.filter;
      loadPage(0);
    });
  });

  loadPage(0);
});
