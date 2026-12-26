import { buildSeed, INGREDIENTS } from './seed';

const KEY = 'sm_mock_db_v1';
const REV = 'sm_mock_db_rev';
let cache = null;
let rev = null;

/** CSDL giả lập lưu ở localStorage để nhiều tab (khách / phục vụ / bếp / thu ngân) dùng chung. */
export function db() {
  const current = localStorage.getItem(REV);
  if (!cache || current !== rev) {
    const raw = localStorage.getItem(KEY);
    cache = raw ? JSON.parse(raw) : buildSeed();
    rev = current;
    if (!raw) save();
    else if ((cache.version || 1) < 2) {
      // nâng cấp dữ liệu demo cũ: thêm thành phần chính cho món
      cache.menuItems.forEach((m) => {
        if (!Array.isArray(m.ingredients)) m.ingredients = INGREDIENTS[m.name] || [];
      });
      cache.version = 2;
      save();
    }
    if ((cache.version || 1) < 3) {
      // v3: cài đặt tài khoản nhận tiền + đơn mang về
      cache.settings = cache.settings || buildSeed().settings;
      cache.version = 3;
      save();
    }
    if ((cache.version || 1) < 4) {
      // v4: bỏ VAT và phí phục vụ, tạo lại dữ liệu demo
      cache = buildSeed();
      cache.version = 4;
      save();
    }
    if ((cache.version || 1) < 5) {
      // v5: bắt đầu trống – chỉ có tài khoản quản lý, chưa có nhân viên, đơn, hóa đơn, khách
      cache = buildSeed();
      cache.version = 5;
      save();
    }
    if ((cache.version || 1) < 6) {
      // v6: thực đơn mới 9 danh mục / 126 món
      cache = buildSeed();
      cache.version = 6;
      save();
    }
    if ((cache.version || 1) < 7) {
      // v7: bỏ 3 món trùng ở danh mục Món nướng
      cache = buildSeed();
      cache.version = 7;
      save();
    }
    if ((cache.version || 1) < 8) {
      // v8: mỗi danh mục 5 món
      cache = buildSeed();
      cache.version = 8;
      save();
    }
  }
  return cache;
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch (e) {
    console.warn('[mock] localStorage đầy, dữ liệu chỉ lưu trong bộ nhớ', e);
  }
  rev = `${Date.now()}-${Math.random()}`;
  localStorage.setItem(REV, rev);
}

export function nextId(name) {
  return cache.seq[name]++;
}

export function resetMockDb() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(REV);
  cache = null;
}

/* ---------- Kênh WebSocket giả lập (BroadcastChannel) ---------- */
export const MOCK_WS_CHANNEL = 'sm_mock_ws';
const sender = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(MOCK_WS_CHANNEL) : null;

/**
 * audience: { staff?: boolean, sessionIds?: number[], all?: boolean }
 * Server thật cũng nên định tuyến tương tự: nhân viên nhận tất cả, khách chỉ nhận sự kiện của phiên mình.
 */
export function emit(event, data, audience = { staff: true }) {
  sender?.postMessage({ event, data, audience, ts: new Date().toISOString() });
}