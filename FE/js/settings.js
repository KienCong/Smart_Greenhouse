// Gateway hiện trả OPTIONS cho quy tắc mà thiếu header CORS.
const RULE_API_URL = 'http://localhost:8086/api/automation/rules';
const DEVICE_RULES = {
  pump: {
    id: '6b02817e3fe09a68cdbd779b',
    deviceId: 'PUMP_01',
    thresholdField: 'minSoilHum',
    durationField: 'maxPumpSec',
    secondsPerUnit: 1
  },
  fan: {
    id: '6b0282453fe09a68cdbd779c',
    deviceId: 'FAN_01',
    thresholdField: 'fanOnTemp',
    durationField: 'fanMaxRunMin',
    secondsPerUnit: 60
  }
};

async function requestRule(path, method = 'GET', data) {
  const options = { method, cache: 'no-store', signal: AbortSignal.timeout(10_000) };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }

  const response = await fetch(`${RULE_API_URL}/${path}`, options);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function connectRuleForm(form) {
  const config = DEVICE_RULES[form.dataset.device];
  const enabledSwitch = form.querySelector('input[type="checkbox"]');
  const saveButton = form.querySelector('button[type="submit"]');
  const status = form.querySelector('[data-rule-status]');
  const threshold = form.elements.namedItem(config.thresholdField);
  const duration = form.elements.namedItem(config.durationField);
  const fields = [threshold, duration];
  let rule;
  let busy = false;

  function hasExpectedDevice() {
    return rule?.device_id?.toUpperCase().replace('-', '_') === config.deviceId;
  }

  function showStatus(message) {
    status.hidden = !message;
    status.textContent = message;
  }

  function setBusy(value) {
    busy = value;
    enabledSwitch.disabled = busy || !hasExpectedDevice();
    saveButton.disabled = busy || !rule;
    for (const field of fields) field.disabled = busy || !rule;
  }

  function showRuleValues() {
    threshold.value = rule.thresholds;
    duration.value = rule.duration_seconds / config.secondsPerUnit;
    enabledSwitch.checked = hasExpectedDevice() && rule.enabled;
    showStatus(hasExpectedDevice() ? '' :
      `Quy tắc đang trỏ đến ${rule.device_id}. Lưu cấu hình để gán về ${config.deviceId}, sau đó có thể bật AUTO.`);
  }

  enabledSwitch.addEventListener('change', async () => {
    if (busy || !hasExpectedDevice()) return;
    setBusy(true);
    showStatus('Đang cập nhật AUTO…');

    try {
      rule = await requestRule(`${config.id}/enabled`, 'PATCH', { enabled: enabledSwitch.checked });
      const state = getAppState();
      state.autoRule ??= {};
      state.autoRule[enabledSwitch.name] = rule.enabled;
      saveAppState(state);
      showStatus('');
    } catch (error) {
      showStatus(`Không thể cập nhật AUTO (${error.message}). Hãy thử lại.`);
    } finally {
      enabledSwitch.checked = hasExpectedDevice() && rule.enabled;
      setBusy(false);
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !rule) return;

    const durationSeconds = Math.round(duration.valueAsNumber * config.secondsPerUnit);
    if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 2_147_483_647) {
      showStatus('Thời gian chạy phải quy đổi được sang số giây hợp lệ, tối thiểu 1 giây.');
      return;
    }

    const update = {
      field_id: rule.field_id,
      device_id: config.deviceId,
      thresholds: threshold.valueAsNumber,
      duration_seconds: durationSeconds
    };
    if (!hasExpectedDevice()) update.enabled = false;

    setBusy(true);
    showStatus('Đang lưu cấu hình…');
    try {
      rule = await requestRule(config.id, 'PUT', update);
      showRuleValues();
      const state = getAppState();
      state.autoRule ??= {};
      state.autoRule[config.thresholdField] = rule.thresholds;
      state.autoRule[config.durationField] = rule.duration_seconds / config.secondsPerUnit;
      state.autoRule[enabledSwitch.name] = rule.enabled;
      saveAppState(state);

      const device = form.dataset.device === 'fan' ? 'quạt' : 'tưới';
      addActivityLog(config.deviceId === 'FAN_01' ? 'Quạt' : 'Máy bơm',
        `Đã lưu cấu hình ${device} tự động`, 'Thành công');
      showToast(`Đã lưu cấu hình ${device}.`);
    } catch (error) {
      showStatus(`Không thể lưu cấu hình (${error.message}). Hãy thử lại.`);
    } finally {
      setBusy(false);
    }
  });

  setBusy(true);
  showStatus('Đang tải cấu hình…');
  requestRule(config.id).then(response => {
    rule = response;
    showRuleValues();
  }).catch(error => {
    showStatus(`Không thể tải cấu hình (${error.message}). Tải lại trang để thử lại.`);
  }).finally(() => setBusy(false));
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.auto-settings-layout form').forEach(connectRuleForm);
});
