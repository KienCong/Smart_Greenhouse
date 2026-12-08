const DEVICE_ACTIVITY_GATEWAY_URL = `${apiGatewayOrigin}/api/automation`;
const DEVICE_ACTIVITY_SERVICE_URL = 'http://localhost:8085/api/automation';

function getDeviceActivityFieldId() {
  const { zones, selectedZone } = getAppState();
  const zone = zones.find(item => item.name === selectedZone) || zones[0];
  if (/^[a-f\d]{24}$/i.test(zone?.fieldId)) return zone.fieldId;

  // Mã khu vực thử nghiệm đang dùng trong trang Điều khiển và firmware.
  if (zone?.id === 1 && (!zone.fieldId || zone.fieldId === 'REPLACE_WITH_FIELD_OBJECTID_1')) {
    return '6ae17860acc00a053d9c7a7e';
  }
  return null;
}

async function fetchDeviceActivityPage(fieldId, { page, size, type, signal }) {
  const query = new URLSearchParams({ page, size });
  if (type) query.set('type', type);
  const path = `/fields/${encodeURIComponent(fieldId)}/activities?${query}`;

  function fetchFrom(baseUrl) {
    const timeout = AbortSignal.timeout(10_000);
    return fetch(`${baseUrl}${path}`, {
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
  }

  let response;
  try {
    response = await fetchFrom(DEVICE_ACTIVITY_GATEWAY_URL);
  } catch (error) {
    if (useSameOriginApi || signal?.aborted) throw error;
  }
  if (!useSameOriginApi && (!response || response.status >= 500)) {
    response = await fetchFrom(DEVICE_ACTIVITY_SERVICE_URL);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const activities = await response.json();
  if (!Array.isArray(activities)) throw new Error('Phản hồi hoạt động thiết bị không hợp lệ');
  return activities;
}
