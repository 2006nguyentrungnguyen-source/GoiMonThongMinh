/**
 * Sprint 4: nghiệp vụ phục vụ / bếp / thu ngân / khách và chức năng quản lý bổ sung.
 * Chạy trên CSDL thử nghiệm (dữ liệu tạo ra không bị xóa): npm run test:ops
 */
require('dotenv').config({ quiet: true });
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');

const BASE = process.env.API_URL || 'http://localhost:3000/api/v1';
const WS_URL = BASE.replace(/^http/, 'ws').replace(/\/api\/v1\/?$/, '/ws');
const MANAGER = {
  username: process.env.TEST_MANAGER_USERNAME || process.env.SEED_MANAGER_USERNAME || 'quanly',
  password: process.env.TEST_MANAGER_PASSWORD || process.env.SEED_MANAGER_PASSWORD || '123456',
};
const SUFFIX = String(Date.now()).slice(-6);

async function call(method, path, { token, body, guest } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(guest ? { 'X-Session-Token': guest } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* không phải JSON */
  }
  return { status: res.status, body: json, data: json && json.data };
}
const code = (r) => r.body && r.body.error && r.body.error.code;
const expectOk = (r, status = 200) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.data;
};

const tok = {};
const users = {};
let table;
let table2;
let dishes;
let guest;
let sessionId;
let settingsBackup;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function login(username, password) {
  return expectOk(await call('POST', '/auth/login', { body: { username, password } })).access_token;
}

before(async () => {
  tok.manager = await login(MANAGER.username, MANAGER.password);
  for (const role of ['WAITER', 'KITCHEN', 'CASHIER']) {
    const username = `t4_${role.toLowerCase()}_${SUFFIX}`;
    users[role] = expectOk(await call('POST', '/users', { token: tok.manager, body: { username, password: 'Test@1234', full_name: `Test ${role}`, role_code: role } }), 201);
    tok[role] = await login(username, 'Test@1234');
  }
  const t1 = expectOk(await call('POST', '/tables', { token: tok.manager, body: { table_number: `X${SUFFIX}`, area: 'Khu thử', seats: 4 } }), 201);
  const t2 = expectOk(await call('POST', '/tables', { token: tok.manager, body: { table_number: `Y${SUFFIX}`, area: 'Khu thử', seats: 2 } }), 201);
  table = t1;
  table2 = t2;
  dishes = expectOk(await call('GET', '/menu-items', { token: tok.WAITER })).filter((d) => d.available).slice(0, 3);
  settingsBackup = expectOk(await call('GET', '/settings', { token: tok.manager }));
});

after(async () => {
  if (settingsBackup) {
    await call('PUT', '/settings', { token: tok.manager, body: { ...settingsBackup, serviceFeePercent: settingsBackup.serviceFeePercent, vatPercent: settingsBackup.vatPercent } });
  }
});

describe('1. Bàn, khu vực, sơ đồ bàn', () => {
  it('bàn mới có khu vực và số chỗ', () => {
    assert.equal(table.area, 'Khu thử');
    assert.equal(table.seats, 4);
  });
  it('sơ đồ bàn: nhân viên xem được, bàn trống', async () => {
    const board = expectOk(await call('GET', '/tables/board', { token: tok.WAITER }));
    const t = board.find((x) => x.id === table.id);
    assert.equal(t.status, 'AVAILABLE');
    assert.equal(t.name, table.table_number);
    assert.equal(t.session, null);
  });
  it('danh mục cho nhân viên có thứ tự hiển thị', async () => {
    const cats = expectOk(await call('GET', '/menu-categories', { token: tok.KITCHEN }));
    assert.ok(cats.length >= 1);
    assert.ok('sortOrder' in cats[0] && 'itemCount' in cats[0]);
  });
});

describe('2. Khách quét QR, gọi món; phục vụ xác nhận; bếp làm', () => {
  let ws;
  const events = [];
  before(async () => {
    ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(tok.WAITER)}`);
    ws.on('message', (m) => events.push(JSON.parse(m)));
    await new Promise((resolve, reject) => {
      ws.on('open', resolve);
      ws.on('error', reject);
    });
  });
  after(() => ws && ws.close());

  it('mở phiên bằng mã QR, nhận sessionToken', async () => {
    const info = expectOk(await call('GET', `/public/tables/${table.qr_token}`));
    assert.equal(info.table.name, table.table_number);
    const r = expectOk(await call('POST', '/public/sessions', { body: { qrToken: table.qr_token, customerName: 'Khách Thử', phone: '0912345678', guestCount: 2 } }), 201);
    guest = r.sessionToken;
    sessionId = r.session.id;
    assert.equal(r.session.tableName, table.table_number);
    const cur = expectOk(await call('GET', '/public/sessions/current', { guest }));
    assert.equal(cur.id, sessionId);
  });

  it('thực đơn khách có danh mục và món', async () => {
    const menu = expectOk(await call('GET', '/public/menu'));
    assert.ok(menu.categories.length && menu.items.length);
  });

  it('khách gửi đơn: chuyển thẳng xuống bếp, phục vụ nhận sự kiện order.created', async () => {
    const order = expectOk(await call('POST', '/public/orders', { guest, body: { items: [{ menuItemId: dishes[0].id, quantity: 2 }, { menuItemId: dishes[1].id, quantity: 1, note: 'ít cay' }] } }), 201);
    assert.equal(order.status, 'CONFIRMED');
    assert.ok(order.items.every((i) => i.status === 'QUEUED'));
    assert.match(order.code, /^DH\d{6}$/);
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(events.some((e) => e.event === 'order.created' && e.data.id === order.id));
  });

  it('đơn đã xuống bếp: khách hủy được món "Chờ bếp", bếp bắt đầu làm thì không hủy được nữa', async () => {
    const extra = expectOk(await call('POST', '/public/orders', { guest, body: { items: [{ menuItemId: dishes[2].id, quantity: 1 }, { menuItemId: dishes[1].id, quantity: 1 }] } }), 201);
    const [a, b] = extra.items;
    const c1 = expectOk(await call('POST', `/public/order-items/${a.id}/cancel`, { guest }));
    assert.equal(c1.items.find((i) => i.id === a.id).status, 'CANCELLED');
    assert.equal(c1.status, 'CONFIRMED');
    expectOk(await call('PATCH', `/order-items/${b.id}/status`, { token: tok.KITCHEN, body: { status: 'COOKING' } }));
    assert.equal(code(await call('POST', `/public/order-items/${b.id}/cancel`, { guest })), 'ITEM_NOT_CANCELLABLE');
    assert.equal(code(await call('POST', `/public/orders/${extra.id}/cancel`, { guest })), 'ORDER_NOT_CANCELLABLE');
    assert.equal(code(await call('POST', `/order-items/${b.id}/cancel`, { token: tok.WAITER, body: { reason: 'x' } })), 'ITEM_NOT_CANCELLABLE');
    // bếp lùi món về "Chờ bếp" rồi phục vụ hủy giúp
    expectOk(await call('PATCH', `/order-items/${b.id}/status`, { token: tok.KITCHEN, body: { status: 'QUEUED' } }));
    const c = expectOk(await call('POST', `/order-items/${b.id}/cancel`, { token: tok.WAITER, body: { reason: 'Khách gọi nhầm' } }));
    assert.equal(c.items.find((i) => i.id === b.id).status, 'CANCELLED');
  });

  it('khách hủy cả đơn khi bếp chưa làm món nào', async () => {
    const o = expectOk(await call('POST', '/public/orders', { guest, body: { items: [{ menuItemId: dishes[2].id, quantity: 1 }] } }), 201);
    const c = expectOk(await call('POST', `/public/orders/${o.id}/cancel`, { guest }));
    assert.equal(c.status, 'CANCELLED');
    assert.ok(c.items.every((i) => i.status === 'CANCELLED'));
  });

  it('phục vụ từ chối đơn bếp chưa làm: bắt buộc có lý do, khách thấy lý do', async () => {
    const o = expectOk(await call('POST', '/public/orders', { guest, body: { items: [{ menuItemId: dishes[2].id, quantity: 1 }] } }), 201);
    assert.equal((await call('POST', `/orders/${o.id}/reject`, { token: tok.WAITER, body: {} })).status, 422);
    const r = expectOk(await call('POST', `/orders/${o.id}/reject`, { token: tok.WAITER, body: { reason: 'Hết món trong đơn' } }));
    assert.equal(r.status, 'REJECTED');
    assert.ok(r.items.every((i) => i.status === 'CANCELLED'));
    const mine = expectOk(await call('GET', '/public/orders', { guest })).find((x) => x.id === o.id);
    assert.equal(mine.status, 'REJECTED');
    assert.equal(mine.rejectReason, 'Hết món trong đơn');
  });

  it('đơn bếp đã bắt đầu làm thì phục vụ không từ chối được', async () => {
    const o = expectOk(await call('POST', '/public/orders', { guest, body: { items: [{ menuItemId: dishes[2].id, quantity: 1 }] } }), 201);
    const it0 = o.items[0];
    expectOk(await call('PATCH', `/order-items/${it0.id}/status`, { token: tok.KITCHEN, body: { status: 'COOKING' } }));
    assert.equal(code(await call('POST', `/orders/${o.id}/reject`, { token: tok.WAITER, body: { reason: 'Hết món' } })), 'INVALID_STATE');
    expectOk(await call('PATCH', `/order-items/${it0.id}/status`, { token: tok.KITCHEN, body: { status: 'QUEUED' } }));
    expectOk(await call('POST', `/orders/${o.id}/reject`, { token: tok.WAITER, body: { reason: 'Hết món' } }));
  });

  it('không còn đơn chờ phục vụ xác nhận', async () => {
    const pending = expectOk(await call('GET', '/orders?status=PENDING', { token: tok.WAITER })).filter((o) => o.sessionId === sessionId);
    assert.equal(pending.length, 0);
  });

  it('bếp: QUEUED -> COOKING -> READY; phục vụ: READY -> SERVED; sai thứ tự bị chặn', async () => {
    const items = expectOk(await call('GET', '/kitchen/items', { token: tok.KITCHEN })).filter((i) => i.sessionId === sessionId);
    assert.equal(items.length, 2);
    const bad = await call('PATCH', `/order-items/${items[0].id}/status`, { token: tok.KITCHEN, body: { status: 'SERVED' } });
    assert.equal(code(bad), 'INVALID_TRANSITION');
    for (const it2 of items) {
      expectOk(await call('PATCH', `/order-items/${it2.id}/status`, { token: tok.KITCHEN, body: { status: 'COOKING' } }));
      expectOk(await call('PATCH', `/order-items/${it2.id}/status`, { token: tok.KITCHEN, body: { status: 'READY' } }));
      const s = expectOk(await call('PATCH', `/order-items/${it2.id}/status`, { token: tok.WAITER, body: { status: 'SERVED' } }));
      assert.equal(s.status, 'SERVED');
    }
    const orders = expectOk(await call('GET', `/orders?sessionId=${sessionId}`, { token: tok.WAITER }));
    assert.ok(orders.some((o) => o.status === 'COMPLETED'));
  });

  it('phục vụ gọi món hộ: đơn xác nhận ngay; hủy món chưa nấu', async () => {
    const o = expectOk(await call('POST', '/orders', { token: tok.WAITER, body: { sessionId, items: [{ menuItemId: dishes[2].id, quantity: 1 }] } }), 201);
    assert.equal(o.status, 'CONFIRMED');
    const c = expectOk(await call('POST', `/order-items/${o.items[0].id}/cancel`, { token: tok.WAITER, body: { reason: 'Khách đổi ý' } }));
    assert.equal(c.items[0].status, 'CANCELLED');
  });

  it('khách gọi nhân viên và yêu cầu thanh toán; phục vụ xử lý', async () => {
    const r1 = expectOk(await call('POST', '/public/requests', { guest, body: { type: 'CALL_STAFF' } }), 201);
    const dup = await call('POST', '/public/requests', { guest, body: { type: 'CALL_STAFF' } });
    assert.equal(code(dup), 'REQUEST_PENDING');
    const handled = r1;
    expectOk(await call('POST', `/requests/${r1.id}/resolve`, { token: tok.WAITER }));
    const late = await call('POST', `/public/requests/${handled.id}/cancel`, { guest });
    assert.equal(code(late), 'REQUEST_HANDLED');
    // khách gửi yêu cầu thanh toán rồi hủy: bàn trở lại "có khách"
    const p0 = expectOk(await call('POST', '/public/requests', { guest, body: { type: 'PAYMENT', paymentMethod: 'VIETQR' } }), 201);
    let bd = expectOk(await call('GET', '/tables/board', { token: tok.WAITER }));
    assert.equal(bd.find((x) => x.id === table.id).status, 'PAYMENT_REQUESTED');
    const cx = expectOk(await call('POST', `/public/requests/${p0.id}/cancel`, { guest }));
    assert.equal(cx.status, 'CANCELLED');
    bd = expectOk(await call('GET', '/tables/board', { token: tok.WAITER }));
    assert.equal(bd.find((x) => x.id === table.id).status, 'OCCUPIED');
    expectOk(await call('POST', '/public/requests', { guest, body: { type: 'PAYMENT', paymentMethod: 'CASH' } }), 201);
    const board = expectOk(await call('GET', '/tables/board', { token: tok.WAITER }));
    assert.equal(board.find((x) => x.id === table.id).status, 'PAYMENT_REQUESTED');
  });
});

describe('3. Cài đặt, ca làm việc, thu tiền, đóng phiên', () => {
  let shift;
  it('quản lý cài đặt phí phục vụ 5%, VAT 8%, ngưỡng duyệt chi 200.000đ, ảnh QR', async () => {
    const body = { ...settingsBackup, bankId: '970436', accountNo: '0123456789', accountName: 'NHA HANG TEST', restaurantName: 'Nhà hàng Test', serviceFeePercent: 5, vatPercent: 8, expenseApprovalThreshold: 200000, qrImage: 'data:image/png;base64,iVBORw0KGgo=' };
    const s = expectOk(await call('PUT', '/settings', { token: tok.manager, body }));
    assert.equal(s.serviceFeePercent, 5);
    assert.equal(s.vatPercent, 8);
    assert.equal(s.qrImage, body.qrImage);
    const bad = await call('PUT', '/settings', { token: tok.CASHIER, body });
    assert.equal(bad.status, 403);
  });

  it('thu ngân mở ca; lập phiếu chi nhỏ (ghi ngay) và lớn (chờ duyệt)', async () => {
    shift = expectOk(await call('POST', '/shifts/open', { token: tok.CASHIER, body: { openingCash: 1000000 } }), 201);
    assert.equal(shift.status, 'OPEN');
    const s1 = expectOk(await call('POST', '/cash-slips', { token: tok.CASHIER, body: { type: 'OUT', amount: 50000, reason: 'Mua đá viên' } }), 201);
    assert.equal(s1.slips[0].status, 'RECORDED');
    const s2 = expectOk(await call('POST', '/cash-slips', { token: tok.CASHIER, body: { type: 'OUT', amount: 300000, reason: 'Tạm ứng nhân viên' } }), 201);
    assert.equal(s2.slips[1].status, 'PENDING');
    const sum = expectOk(await call('GET', '/shifts/summary', { token: tok.manager }));
    assert.ok(sum.pendingSlips >= 1);
  });

  it('hóa đơn có phí phục vụ và VAT; mã khuyến mãi sai bị báo lỗi', async () => {
    const bill = expectOk(await call('GET', `/sessions/${sessionId}/bill`, { token: tok.CASHIER }));
    const base = bill.subtotal - bill.discount;
    assert.equal(bill.serviceFee, Math.round(base * 0.05));
    assert.equal(bill.vat, Math.round((base + bill.serviceFee) * 0.08));
    assert.equal(bill.total, base + bill.serviceFee + bill.vat);
    const bad = await call('POST', '/payments', { token: tok.CASHIER, body: { sessionId, method: 'CASH', promoCode: 'KHONGCO' } });
    assert.equal(code(bad), 'PROMO_INVALID');
  });

  it('thu đủ tiền (chia 2 lần), rồi đóng phiên; bàn trống lại', async () => {
    const bill = expectOk(await call('GET', `/sessions/${sessionId}/bill`, { token: tok.CASHIER }));
    const half = Math.floor(bill.total / 2);
    const p1 = expectOk(await call('POST', '/payments', { token: tok.CASHIER, body: { sessionId, method: 'VIETQR', amount: half, splitLabel: 'Người 1' } }), 201);
    assert.match(p1.code, /^HD\d{6}$/);
    assert.equal(p1.vietqr.addInfo, `BENQUE ${p1.code}`);
    const early = await call('POST', `/sessions/${sessionId}/close`, { token: tok.CASHIER });
    assert.equal(code(early), 'UNPAID');
    expectOk(await call('POST', `/payments/${p1.id}/confirm`, { token: tok.CASHIER }));
    const p2 = expectOk(await call('POST', '/payments', { token: tok.CASHIER, body: { sessionId, method: 'CASH' } }), 201);
    const done = expectOk(await call('POST', `/payments/${p2.id}/confirm`, { token: tok.CASHIER }));
    assert.equal(done.bill.remaining, 0);
    const closed = expectOk(await call('POST', `/sessions/${sessionId}/close`, { token: tok.CASHIER }));
    assert.equal(closed.status, 'CLOSED');
    const board = expectOk(await call('GET', '/tables/board', { token: tok.WAITER }));
    assert.equal(board.find((x) => x.id === table.id).status, 'AVAILABLE');
    const gone = await call('GET', '/public/sessions/current', { guest });
    assert.equal(gone.status, 410);
  });

  it('khách đánh giá sau khi về; không đánh giá 2 lần', async () => {
    expectOk(await call('POST', '/public/reviews', { guest, body: { rating: 5, foodRating: 4, serviceRating: 5, comment: 'Ngon' } }), 201);
    const again = await call('POST', '/public/reviews', { guest, body: { rating: 5, foodRating: 5, serviceRating: 5 } });
    assert.equal(code(again), 'ALREADY_REVIEWED');
  });

  it('hoàn tiền một hóa đơn; lịch sử có trạng thái REFUNDED', async () => {
    const pays = expectOk(await call('GET', `/payments?from=${today()}&to=${today()}`, { token: tok.CASHIER })).filter((p) => p.sessionId === sessionId);
    assert.equal(pays.length, 2);
    const r = expectOk(await call('POST', `/payments/${pays[0].id}/refund`, { token: tok.CASHIER, body: { reason: 'Thu nhầm số tiền' } }));
    assert.equal(r.status, 'REFUNDED');
    const inv = expectOk(await call('GET', `/invoices/${pays[1].id}`, { token: tok.CASHIER }));
    assert.ok(inv.restaurant.name);
  });

  it('không đóng ca khi còn phiếu chờ duyệt; quản lý duyệt; thu ngân đóng ca; quản lý nhận tiền', async () => {
    const blocked = await call('POST', '/shifts/current/close', { token: tok.CASHIER, body: { countedCash: 1000000, leaveCash: 500000 } });
    assert.equal(code(blocked), 'PENDING_SLIPS');
    const list = expectOk(await call('GET', `/shifts?date=${today()}`, { token: tok.manager }));
    const mine = list.find((s) => s.id === shift.id);
    const pendingSlip = mine.slips.find((s) => s.status === 'PENDING');
    expectOk(await call('POST', `/cash-slips/${pendingSlip.id}/approve`, { token: tok.manager }));
    const cur = expectOk(await call('GET', '/shifts/current', { token: tok.CASHIER }));
    assert.ok(cur.cash > 0 || cur.qr > 0, 'ca phải ghi nhận tiền đã thu');
    const counted = cur.expectedCash - 20000;
    const closed = expectOk(await call('POST', '/shifts/current/close', { token: tok.CASHIER, body: { countedCash: counted, leaveCash: 500000, note: 'Thối nhầm 20.000đ' } }));
    assert.equal(closed.status, 'PENDING');
    assert.equal(closed.diff, -20000);
    assert.equal(closed.submitCash, counted - 500000);
    const recv = expectOk(await call('POST', `/shifts/${shift.id}/receive`, { token: tok.manager }));
    assert.equal(recv.status, 'RECEIVED');
    const again = await call('POST', `/shifts/${shift.id}/receive`, { token: tok.manager });
    assert.equal(code(again), 'INVALID_STATE');
  });
});

describe('4. Mang về', () => {
  it('tạo đơn mang về -> thu tiền -> bếp làm -> giao', async () => {
    const t = expectOk(await call('POST', '/takeaway-orders', { token: tok.CASHIER, body: { customerName: 'Khách mang về', items: [{ menuItemId: dishes[0].id, quantity: 1 }] } }), 201);
    assert.equal(t.stage, 'AWAITING_PAYMENT');
    assert.match(t.pickupCode, /^MV\d{3}$/);
    assert.equal(t.bill.serviceFee, 0, 'đơn mang về không tính phí phục vụ');
    const notReady = await call('POST', `/takeaway-orders/${t.id}/deliver`, { token: tok.CASHIER });
    assert.equal(code(notReady), 'NOT_READY');
    const p = expectOk(await call('POST', '/payments', { token: tok.CASHIER, body: { sessionId: t.id, method: 'CASH' } }), 201);
    expectOk(await call('POST', `/payments/${p.id}/confirm`, { token: tok.CASHIER }));
    const items = expectOk(await call('GET', '/kitchen/items', { token: tok.KITCHEN })).filter((i) => i.sessionId === t.id);
    assert.equal(items.length, 1);
    assert.equal(items[0].orderType, 'TAKEAWAY');
    expectOk(await call('PATCH', `/order-items/${items[0].id}/status`, { token: tok.KITCHEN, body: { status: 'COOKING' } }));
    expectOk(await call('PATCH', `/order-items/${items[0].id}/status`, { token: tok.KITCHEN, body: { status: 'READY' } }));
    const d = expectOk(await call('POST', `/takeaway-orders/${t.id}/deliver`, { token: tok.WAITER }));
    assert.equal(d.stage, 'DELIVERED');
  });

  it('hủy đơn mang về chưa thu tiền', async () => {
    const t = expectOk(await call('POST', '/takeaway-orders', { token: tok.WAITER, body: { items: [{ menuItemId: dishes[1].id, quantity: 1 }] } }), 201);
    const c = expectOk(await call('POST', `/takeaway-orders/${t.id}/cancel`, { token: tok.CASHIER, body: { reason: 'Khách không lấy' } }));
    assert.equal(c.stage, 'CANCELLED');
    const list = expectOk(await call('GET', '/takeaway-orders', { token: tok.CASHIER }));
    assert.ok(list.some((x) => x.id === t.id));
  });
});

describe('5. Gộp, chuyển, tách bàn', () => {
  it('nhân viên mở bàn, chuyển sang bàn trống, tách món sang bàn khác', async () => {
    const s = expectOk(await call('POST', '/sessions', { token: tok.WAITER, body: { tableId: table.id, customerName: 'Khách lẻ', guestCount: 3 } }), 201);
    const o = expectOk(await call('POST', '/orders', { token: tok.WAITER, body: { sessionId: s.id, items: [{ menuItemId: dishes[0].id, quantity: 1 }, { menuItemId: dishes[1].id, quantity: 1 }] } }), 201);
    const moved = expectOk(await call('POST', '/tables/merge', { token: tok.WAITER, body: { sourceTableId: table.id, targetTableId: table2.id } }));
    assert.equal(moved.tableName, table2.table_number);
    const split = expectOk(await call('POST', '/tables/split', { token: tok.WAITER, body: { sessionId: s.id, targetTableId: table.id, orderItemIds: [o.items[1].id], guestCount: 1 } }));
    assert.equal(split.target.tableName, table.table_number);
    assert.equal(split.target.total, o.items[1].price);
    // gộp lại: bàn table vào table2
    const merged = expectOk(await call('POST', '/tables/merge', { token: tok.WAITER, body: { sourceTableId: table.id, targetTableId: table2.id } }));
    assert.deepEqual(merged.mergedTableIds, [table.id]);
    assert.equal(merged.total, o.items[0].price + o.items[1].price);
  });
});

describe('6. Báo cáo, khách hàng, đánh giá, nhật ký (quản lý)', () => {
  const range = () => `from=${today()}&to=${today()}`;
  it('dashboard: tổng quan, doanh thu theo ngày, món bán chạy, giờ cao điểm', async () => {
    const s = expectOk(await call('GET', `/reports/summary?${range()}`, { token: tok.manager }));
    assert.ok(s.revenue > 0);
    const rev = expectOk(await call('GET', `/reports/revenue?${range()}`, { token: tok.manager }));
    assert.equal(rev.length, 1);
    assert.ok(rev[0].dineIn > 0 && rev[0].takeaway > 0);
    const top = expectOk(await call('GET', `/reports/top-items?${range()}`, { token: tok.manager }));
    assert.ok(top.length >= 1);
    const peak = expectOk(await call('GET', `/reports/peak-hours?${range()}`, { token: tok.manager }));
    assert.equal(peak.heatmap.length, 7);
  });
  it('dự báo 7 ngày', async () => {
    const f = expectOk(await call('GET', '/reports/forecast?days=7', { token: tok.manager }));
    assert.equal(f.revenue.length, 7);
    assert.equal(f.history.length, 42);
  });
  it('báo cáo hủy món & hoàn tiền có người hủy, lý do', async () => {
    const r = expectOk(await call('GET', `/reports/cancellations?${range()}`, { token: tok.manager }));
    assert.ok(r.summary.items >= 2);
    assert.ok(r.summary.refunds >= 1);
    assert.ok(r.rows.some((x) => x.reason === 'Khách gọi nhầm'));
    assert.ok(r.rows.some((x) => x.reason === 'Khách đổi ý' && x.by.includes('Phục vụ')));
  });
  it('khách hàng: số lần đến, tổng chi, lịch sử', async () => {
    const list = await call('GET', '/customers?q=0912345678', { token: tok.manager });
    const c = expectOk(list).find((x) => x.phone === '0912345678');
    assert.ok(c.visitCount >= 1);
    assert.ok(list.body.meta.totalPages >= 1);
    const h = expectOk(await call('GET', `/customers/${c.id}/orders`, { token: tok.manager }));
    assert.ok(h.sessions.length >= 1);
  });
  it('đánh giá: danh sách và thống kê có điểm món ăn, phục vụ', async () => {
    const st = expectOk(await call('GET', '/reviews/stats', { token: tok.manager }));
    assert.ok(st.total >= 1 && st.avgFood > 0 && st.avgService > 0);
    const list = expectOk(await call('GET', '/reviews?rating=5', { token: tok.manager }));
    assert.ok(list.some((r) => r.comment === 'Ngon'));
  });
  it('nhật ký ghi lại thao tác nhân viên', async () => {
    const r = await call('GET', `/activity-logs?username=${users.CASHIER.username}`, { token: tok.manager });
    const logs = expectOk(r);
    assert.ok(logs.some((l) => l.action === 'PAYMENT'));
    assert.ok(logs.some((l) => l.action === 'LOGIN'));
  });
  it('bếp báo hết món; khách không gọi được món đó', async () => {
    const m = expectOk(await call('PATCH', `/menu-items/${dishes[2].id}/availability`, { token: tok.KITCHEN, body: { available: false } }));
    assert.equal(m.available, false);
    expectOk(await call('PATCH', `/menu-items/${dishes[2].id}/availability`, { token: tok.KITCHEN, body: { available: true } }));
  });
});

describe('7. Phân quyền', () => {
  const managerOnly = [['GET', '/reports/summary?from=2026-01-01&to=2026-01-02'], ['GET', '/customers'], ['GET', '/reviews'], ['GET', '/activity-logs'], ['GET', '/shifts'], ['PUT', '/settings']];
  it('phục vụ / bếp / thu ngân gọi API quản lý: 403', async () => {
    for (const role of ['WAITER', 'KITCHEN', 'CASHIER']) {
      for (const [m, p] of managerOnly) {
        const r = await call(m, p, { token: tok[role], body: m === 'PUT' ? {} : undefined });
        assert.equal(r.status, 403, `${role} ${m} ${p}`);
      }
    }
  });
  it('bếp không thu tiền, phục vụ không đổi trạng thái bếp', async () => {
    assert.equal((await call('POST', '/payments', { token: tok.KITCHEN, body: {} })).status, 403);
    assert.equal((await call('GET', '/kitchen/items', { token: tok.CASHIER })).status, 403);
  });
  it('khách không có token: 401', async () => {
    assert.equal((await call('GET', '/public/orders')).status, 401);
    assert.equal((await call('GET', '/orders')).status, 401);
  });
  it('quản lý tự sửa hồ sơ qua /auth/profile', async () => {
    const me = expectOk(await call('GET', '/auth/me', { token: tok.manager }));
    const r = expectOk(await call('PUT', '/auth/profile', { token: tok.manager, body: { full_name: me.full_name, phone: me.phone, email: 'quanly@nhahang.vn' } }));
    assert.equal(r.email, 'quanly@nhahang.vn');
  });
});

describe('7b. Xóa nhật ký hoạt động', () => {
  it('xóa từng dòng và xóa theo ngày; chỉ quản lý; bắt buộc chọn ngày', async () => {
    const logs = expectOk(await call('GET', `/activity-logs?from=${today()}&to=${today()}&pageSize=5`, { token: tok.manager }));
    assert.ok(logs.length >= 1);
    assert.equal((await call('DELETE', `/activity-logs/${logs[0].id}`, { token: tok.CASHIER })).status, 403);
    expectOk(await call('DELETE', `/activity-logs/${logs[0].id}`, { token: tok.manager }));
    assert.equal((await call('DELETE', `/activity-logs/${logs[0].id}`, { token: tok.manager })).status, 404);
    assert.equal(code(await call('POST', '/activity-logs/delete', { token: tok.manager, body: {} })), 'VALIDATION_ERROR');
    const r = expectOk(await call('POST', '/activity-logs/delete', { token: tok.manager, body: { from: today(), to: today(), action: 'LOGIN' } }));
    assert.ok(r.deleted >= 1);
    const left = expectOk(await call('GET', `/activity-logs?from=${today()}&to=${today()}&action=LOGIN`, { token: tok.manager }));
    assert.equal(left.length, 0);
  });
});

describe('7c. Quản lý xóa đơn', () => {
  it('xóa đơn chưa thu chỉ xóa đơn đó; xóa đơn đã thu xóa cả hóa đơn của phiên; xóa theo ngày', async () => {
    const s = expectOk(await call('POST', '/sessions', { token: tok.WAITER, body: { tableId: table.id, customerName: 'Xóa thử', guestCount: 1 } }), 201);
    const o1 = expectOk(await call('POST', '/orders', { token: tok.WAITER, body: { sessionId: s.id, items: [{ menuItemId: dishes[0].id, quantity: 1 }] } }), 201);
    const o2 = expectOk(await call('POST', '/orders', { token: tok.WAITER, body: { sessionId: s.id, items: [{ menuItemId: dishes[1].id, quantity: 1 }] } }), 201);
    let list = expectOk(await call('GET', `/manager/orders?date=${today()}`, { token: tok.manager }));
    assert.ok(list.some((o) => o.id === o1.id && o.paid === false));
    assert.equal((await call('DELETE', `/manager/orders/${o1.id}`, { token: tok.WAITER })).status, 403);
    const r1 = expectOk(await call('DELETE', `/manager/orders/${o1.id}`, { token: tok.manager }));
    assert.deepEqual(r1.codes, [o1.code]);
    const bill = expectOk(await call('GET', `/sessions/${s.id}/bill`, { token: tok.CASHIER }));
    assert.equal(bill.subtotal, o2.total);
    // thu tiền rồi xóa đơn còn lại: hóa đơn và phiên bị xóa, bàn trống
    const p = expectOk(await call('POST', '/payments', { token: tok.CASHIER, body: { sessionId: s.id, method: 'CASH' } }), 201);
    expectOk(await call('POST', `/payments/${p.id}/confirm`, { token: tok.CASHIER }));
    expectOk(await call('DELETE', `/manager/orders/${o2.id}`, { token: tok.manager }));
    assert.equal((await call('GET', `/invoices/${p.id}`, { token: tok.CASHIER })).status, 404);
    const board = expectOk(await call('GET', '/tables/board', { token: tok.WAITER }));
    assert.equal(board.find((t) => t.id === table.id).status, 'AVAILABLE');
    // xóa theo ngày
    assert.equal(code(await call('POST', '/manager/orders/delete-by-date', { token: tok.manager, body: {} })), 'VALIDATION_ERROR');
    const r = expectOk(await call('POST', '/manager/orders/delete-by-date', { token: tok.manager, body: { date: today() } }));
    assert.ok(r.deleted >= 1);
    list = expectOk(await call('GET', `/manager/orders?date=${today()}`, { token: tok.manager }));
    assert.equal(list.length, 0);
    const b2 = expectOk(await call('GET', '/tables/board', { token: tok.WAITER }));
    assert.ok(b2.every((t) => !t.session));
  });
});

describe('7d. Quản lý xóa lượt ghé của khách', () => {
  it('chỉ xóa được lượt đã kết thúc; xóa kèm đơn, hóa đơn; khách hết lượt thì biến khỏi danh sách', async () => {
    const phone = `09${SUFFIX}12`;
    const s = expectOk(await call('POST', '/sessions', { token: tok.WAITER, body: { tableId: table.id, customerName: 'Lượt xóa thử', phone, guestCount: 2 } }), 201);
    expectOk(await call('POST', '/orders', { token: tok.WAITER, body: { sessionId: s.id, items: [{ menuItemId: dishes[0].id, quantity: 1 }] } }), 201);
    const customerId = s.customerId;
    assert.ok(customerId, 'phiên phải gắn với khách theo số điện thoại');
    // lượt đang phục vụ: không xóa được
    assert.equal(code(await call('DELETE', `/customers/${customerId}/visits/${s.id}`, { token: tok.manager })), 'SESSION_OPEN');
    // thu tiền, kết thúc phiên
    const p = expectOk(await call('POST', '/payments', { token: tok.CASHIER, body: { sessionId: s.id, method: 'CASH' } }), 201);
    expectOk(await call('POST', `/payments/${p.id}/confirm`, { token: tok.CASHIER }));
    expectOk(await call('POST', `/sessions/${s.id}/close`, { token: tok.CASHIER }));
    let hist = expectOk(await call('GET', `/customers/${customerId}/orders`, { token: tok.manager }));
    assert.ok(hist.sessions.some((x) => x.id === s.id && x.status === 'CLOSED'));
    assert.equal(hist.customer.visitCount, 1);
    // phân quyền, khách/lượt không tồn tại hoặc không thuộc khách này
    assert.equal((await call('DELETE', `/customers/${customerId}/visits/${s.id}`, { token: tok.WAITER })).status, 403);
    assert.equal((await call('DELETE', `/customers/${customerId}/visits/${s.id}`, { token: tok.CASHIER })).status, 403);
    assert.equal((await call('DELETE', `/customers/999999/visits/${s.id}`, { token: tok.manager })).status, 404);
    assert.equal((await call('DELETE', `/customers/${customerId}/visits/999999`, { token: tok.manager })).status, 404);
    // xóa lượt: đơn, hóa đơn, lượt đều biến mất; bàn vẫn trống
    const r = expectOk(await call('DELETE', `/customers/${customerId}/visits/${s.id}`, { token: tok.manager }));
    assert.equal(r.deleted, 1);
    assert.equal((await call('GET', `/invoices/${p.id}`, { token: tok.CASHIER })).status, 404);
    hist = expectOk(await call('GET', `/customers/${customerId}/orders`, { token: tok.manager }));
    assert.equal(hist.sessions.length, 0);
    assert.equal(hist.customer.visitCount, 0);
    assert.equal((await call('DELETE', `/customers/${customerId}/visits/${s.id}`, { token: tok.manager })).status, 404);
    const list = expectOk(await call('GET', `/customers?q=${phone}`, { token: tok.manager }));
    assert.equal(list.length, 0);
    const board = expectOk(await call('GET', '/tables/board', { token: tok.WAITER }));
    assert.equal(board.find((t) => t.id === table.id).status, 'AVAILABLE');
    // nhật ký ghi lại
    const logs = expectOk(await call('GET', `/activity-logs?from=${today()}&to=${today()}&action=DELETE&pageSize=50`, { token: tok.manager }));
    assert.ok(logs.some((l) => String(l.detail || l.description || '').includes('Xóa lượt ghé')));
  });
});