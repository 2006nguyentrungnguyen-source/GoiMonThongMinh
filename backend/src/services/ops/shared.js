/**
 * Hàm dùng chung cho nghiệp vụ phục vụ / bếp / thu ngân / khách.
 * Dữ liệu trả về theo đúng hợp đồng API mà frontend đang dùng (camelCase, xem frontend/src/mock/server.js).
 */
const db = require('../../db/knex');
const config = require('../../config');
const AppError = require('../../utils/AppError');

/* ---------- lỗi ---------- */
const fail = (status, code, message, details) => {
  throw new AppError(status, code, message, details);
};
const invalid = (details) => fail(422, 'VALIDATION_ERROR', 'Dữ liệu nhập chưa hợp lệ.', details);
const notFound = (what = 'Dữ liệu') => fail(404, 'NOT_FOUND', `${what} không tồn tại.`);

/* ---------- ánh xạ trạng thái CSDL <-> API ---------- */
const ITEM_OUT = { CONFIRMED: 'QUEUED', DONE: 'READY' }; // CSDL -> API
const ITEM_IN = { QUEUED: 'CONFIRMED', READY: 'DONE' }; // API -> CSDL
const itemOut = (s) => ITEM_OUT[s] || s;
const itemIn = (s) => ITEM_IN[s] || s;
const TABLE_OUT = { EMPTY: 'AVAILABLE', OCCUPIED: 'OCCUPIED', WAITING_PAYMENT: 'PAYMENT_REQUESTED' };
const REQUEST_OUT = { REQUEST_PAYMENT: 'PAYMENT', CALL_STAFF: 'CALL_STAFF' };
const REQUEST_IN = { PAYMENT: 'REQUEST_PAYMENT', CALL_STAFF: 'CALL_STAFF' };
const ROLE_OUT = { MANAGER: 'ADMIN' };
const roleOf = (user) => ROLE_OUT[user.role_code] || user.role_code;

const pad6 = (n) => String(n).padStart(6, '0');
const orderCode = (id) => `DH${pad6(id)}`;
const num = (v) => Number(v) || 0;
const strip = (s = '') =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const isPhone = (p) => /^(0|\+84)(3|5|7|8|9)\d{8}$/.test(String(p || '').replace(/\s/g, ''));
const normPhone = (p) => String(p || '').replace(/\s/g, '').replace(/^\+84/, '0');
const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const qrUrl = (token) => `${config.appUrl}/t/${token}`;
const roleName = { WAITER: 'Phục vụ', KITCHEN: 'Bếp', CASHIER: 'Thu ngân', MANAGER: 'Quản lý' };

/* ---------- cài đặt ---------- */
async function getSettings(conn = db) {
  const s = (await conn('restaurant_settings').where({ id: 1 }).first()) || {};
  const bank = (await conn('bank_settings').orderBy('id').first()) || {};
  return {
    bankId: bank.bank_bin || '',
    bankName: bank.bank_name || '',
    accountNo: bank.account_number || '',
    accountName: bank.account_name || '',
    restaurantName: s.restaurant_name || 'Bến Quê Restaurant',
    address: s.address || '',
    phone: s.phone || '',
    qrImage: s.qr_image || '',
    serviceFeePercent: num(s.service_fee_percent),
    vatPercent: num(s.vat_percent),
    noFeeTakeaway: s.no_fee_takeaway === undefined ? true : !!s.no_fee_takeaway,
    expenseApprovalThreshold: s.expense_approval_threshold === undefined ? 200000 : num(s.expense_approval_threshold),
    updatedAt: s.updated_at || null,
    updatedBy: s.updated_by_name || null,
  };
}

/* ---------- phiên phục vụ ---------- */
function sessionStatus(s) {
  if (s.status === 'CLOSED') return 'CLOSED';
  return s.payment_requested ? 'PAYMENT_REQUESTED' : 'ACTIVE';
}

function toItem(i) {
  return {
    id: i.id,
    menuItemId: i.dish_id,
    name: i.dish_name,
    price: num(i.unit_price),
    quantity: i.quantity,
    note: i.note || '',
    status: itemOut(i.status),
    cancelReason: i.cancel_reason || null,
    updatedAt: i.updated_at,
    startedAt: i.started_at,
    readyAt: i.ready_at,
    servedAt: i.served_at,
  };
}

/**
 * Nạp ngữ cảnh cho nhiều phiên cùng lúc: bàn, bàn gộp, khách, đơn + món.
 * Trả về Map(sessionId -> { session, table, mergedTables, orders: [{order, items}] })
 */
async function loadContext(conn, sessions) {
  const ids = sessions.map((s) => s.id);
  const ctx = new Map();
  if (!ids.length) return ctx;
  const tableIds = [...new Set(sessions.map((s) => s.table_id).filter(Boolean))];
  const merged = await conn('session_merged_tables as m').join('tables as t', 't.id', 'm.table_id').whereIn('m.session_id', ids).select('m.session_id', 't.id', 't.table_number');
  const tables = await conn('tables').whereIn('id', [...tableIds, ...merged.map((m) => m.id)]);
  const tById = new Map(tables.map((t) => [t.id, t]));
  const custIds = [...new Set(sessions.map((s) => s.customer_id).filter(Boolean))];
  const customers = custIds.length ? await conn('customers').whereIn('id', custIds) : [];
  const cById = new Map(customers.map((c) => [c.id, c]));
  const orders = await conn('orders').whereIn('table_session_id', ids).orderBy('id');
  const items = orders.length ? await conn('order_items').whereIn('order_id', orders.map((o) => o.id)).orderBy('id') : [];
  const itemsByOrder = new Map();
  items.forEach((i) => {
    if (!itemsByOrder.has(i.order_id)) itemsByOrder.set(i.order_id, []);
    itemsByOrder.get(i.order_id).push(i);
  });
  sessions.forEach((s) =>
    ctx.set(s.id, {
      session: s,
      table: s.table_id ? tById.get(s.table_id) : null,
      customer: s.customer_id ? cById.get(s.customer_id) : null,
      mergedTables: merged.filter((m) => m.session_id === s.id),
      orders: orders.filter((o) => o.table_session_id === s.id).map((o) => ({ order: o, items: itemsByOrder.get(o.id) || [] })),
    }),
  );
  return ctx;
}

const isTakeaway = (s) => s && s.session_type === 'TAKEAWAY';
const placeName = (c) => (isTakeaway(c.session) ? c.session.pickup_code : c.table?.table_number || null);
const placeFields = (c) => ({
  orderType: c.session.session_type || 'DINE_IN',
  pickupCode: c.session.pickup_code || null,
  tableName: placeName(c),
});
const customerNameOf = (c) => c.session.customer_name || c.customer?.full_name || '';

function toOrder(c, { order: o, items }) {
  const total = items.filter((i) => i.status !== 'CANCELLED').reduce((a, i) => a + num(i.unit_price) * i.quantity, 0);
  return {
    id: o.id,
    code: orderCode(o.id),
    sessionId: o.table_session_id,
    tableId: c.session.table_id,
    createdBy: o.created_by,
    status: o.status,
    note: o.note || '',
    rejectReason: o.reject_reason || null,
    createdAt: o.created_at,
    confirmedAt: o.status === 'CONFIRMED' || o.status === 'COMPLETED' ? o.handled_at : null,
    confirmedBy: o.handled_by,
    items: items.map(toItem),
    ...placeFields(c),
    customerName: customerNameOf(c),
    total,
  };
}

function summary(c) {
  const s = c.session;
  const active = c.orders.filter(({ order }) => !['REJECTED', 'CANCELLED'].includes(order.status));
  const liveItems = active.flatMap(({ items }) => items).filter((i) => i.status !== 'CANCELLED');
  const total = liveItems.reduce((a, i) => a + num(i.unit_price) * i.quantity, 0);
  return {
    id: s.id,
    type: s.session_type || 'DINE_IN',
    tableId: s.table_id,
    mergedTableIds: c.mergedTables.map((m) => m.id),
    mergedTableNames: c.mergedTables.map((m) => m.table_number),
    customerId: s.customer_id,
    customerName: customerNameOf(c),
    phone: s.phone || c.customer?.phone || '',
    guestCount: s.guest_count || 1,
    status: sessionStatus(s),
    promoCode: s.promo_code || null,
    cancelled: !!s.cancelled,
    cancelReason: s.cancel_reason || null,
    mergedInto: s.merged_into || null,
    openedAt: s.started_at,
    closedAt: s.ended_at,
    openedBy: s.opened_by,
    ...placeFields(c),
    orderCount: c.orders.length,
    pendingOrders: c.orders.filter(({ order }) => order.status === 'PENDING').length,
    itemCount: liveItems.reduce((a, i) => a + i.quantity, 0),
    total,
  };
}

async function sessionRow(conn, id) {
  const s = await conn('table_sessions').where({ id: Number(id) }).first();
  if (!s) notFound('Phiên bàn');
  return s;
}

async function contextOf(conn, sessionOrId) {
  const s = typeof sessionOrId === 'object' ? sessionOrId : await sessionRow(conn, sessionOrId);
  return (await loadContext(conn, [s])).get(s.id);
}

async function summaryOf(conn, sessionOrId) {
  return summary(await contextOf(conn, sessionOrId));
}

async function orderView(conn, orderId) {
  const o = await conn('orders').where({ id: Number(orderId) }).first();
  if (!o) notFound('Đơn hàng');
  const c = await contextOf(conn, o.table_session_id);
  return toOrder(c, c.orders.find((x) => x.order.id === o.id));
}

/* ---------- khuyến mãi ---------- */
async function usedCount(conn, promotionId) {
  const [{ n }] = await conn('invoices').where({ promotion_id: promotionId, status: 'PAID' }).countDistinct({ n: 'table_session_id' });
  return num(n);
}

async function promoDiscount(conn, code, subtotal) {
  if (!code) return { discount: 0 };
  const p = await conn('promotions').whereRaw('UPPER(code) = ?', [String(code).trim().toUpperCase()]).first();
  if (!p || !p.is_active) return { error: 'Mã khuyến mãi không tồn tại hoặc đã ngưng.' };
  const t = Date.now();
  if (new Date(p.start_at).getTime() > t || new Date(p.end_at).getTime() < t) return { error: 'Mã khuyến mãi đã hết hạn hoặc chưa bắt đầu.' };
  if (p.usage_limit && (await usedCount(conn, p.id)) >= p.usage_limit) return { error: 'Mã khuyến mãi đã hết lượt sử dụng.' };
  if (subtotal < num(p.min_order_amount)) return { error: `Hóa đơn tối thiểu ${num(p.min_order_amount).toLocaleString('vi-VN')}đ để dùng mã này.` };
  let discount = p.discount_type === 'PERCENT' ? Math.round((subtotal * num(p.discount_value)) / 100) : num(p.discount_value);
  if (p.max_discount) discount = Math.min(discount, num(p.max_discount));
  return { promotion: p, discount: Math.min(discount, subtotal) };
}

const promoOut = (p) =>
  p && {
    id: p.id,
    code: p.code,
    name: p.description || '',
    type: p.discount_type === 'AMOUNT' ? 'FIXED' : 'PERCENT',
    value: num(p.discount_value),
    maxDiscount: p.max_discount === null ? null : num(p.max_discount),
    minOrder: num(p.min_order_amount),
  };

/* ---------- hóa đơn / thanh toán ---------- */
const PAY_STATUS = (inv, pay) => {
  if (pay.status === 'REFUNDED') return 'REFUNDED';
  if (pay.status === 'FAILED') return 'VOID';
  if (pay.status === 'SUCCESS') return 'PAID';
  return 'PENDING';
};

function toPayment(inv, pay, extra = {}) {
  let items;
  try {
    items = JSON.parse(inv.items_json || '[]');
  } catch {
    items = [];
  }
  return {
    id: inv.id,
    code: inv.code,
    sessionId: inv.table_session_id,
    items,
    subtotal: num(inv.subtotal),
    discount: num(inv.discount_amount),
    serviceFee: num(inv.service_fee),
    vat: num(inv.vat_amount),
    promoCode: inv.promo_code || null,
    total: num(inv.total),
    amount: num(pay.amount),
    method: pay.method,
    status: PAY_STATUS(inv, pay),
    splitLabel: inv.split_label || null,
    cashierId: inv.cashier_id,
    createdAt: inv.created_at,
    paidAt: inv.paid_at,
    refundedAt: pay.refunded_at || null,
    refundReason: pay.refund_reason || null,
    refundMethod: pay.refund_method || null,
    orderType: inv.order_type,
    ...extra,
  };
}

/** Danh sách thanh toán (dạng API) của các phiên, kèm tên bàn / khách */
async function paymentsOf(conn, where) {
  const q = conn('invoices as i')
    .join('payments as p', 'p.invoice_id', 'i.id')
    .leftJoin('table_sessions as s', 's.id', 'i.table_session_id')
    .leftJoin('tables as t', 't.id', 's.table_id')
    .leftJoin('customers as c', 'c.id', 's.customer_id')
    .select('i.*', 'p.id as pay_id', 'p.method', 'p.amount', 'p.status as pay_status', 'p.refunded_at', 'p.refund_reason', 'p.refund_method', 'p.shift_id', 's.session_type', 's.pickup_code', 's.customer_name', 't.table_number', 'c.full_name as cust_name');
  where(q);
  const rows = await q;
  return rows.map((r) =>
    toPayment(r, { method: r.method, amount: r.amount, status: r.pay_status, refunded_at: r.refunded_at, refund_reason: r.refund_reason, refund_method: r.refund_method }, {
      tableName: r.session_type === 'TAKEAWAY' ? r.pickup_code : r.table_number,
      pickupCode: r.pickup_code || null,
      customerName: r.customer_name || r.cust_name || '',
      shiftId: r.shift_id,
    }),
  );
}

/** Tính hóa đơn của một phiên (giống computeBill phía frontend), có phí phục vụ và VAT theo cài đặt */
async function computeBill(conn, c, promoCode) {
  const s = c.session;
  const lines = {};
  c.orders
    .filter(({ order }) => !['REJECTED', 'CANCELLED', 'PENDING'].includes(order.status))
    .forEach(({ items }) =>
      items
        .filter((i) => i.status !== 'CANCELLED')
        .forEach((i) => {
          const k = `${i.dish_id}-${num(i.unit_price)}`;
          lines[k] = lines[k] || { menuItemId: i.dish_id, name: i.dish_name, price: num(i.unit_price), quantity: 0, itemIds: [] };
          lines[k].quantity += i.quantity;
          lines[k].itemIds.push(i.id);
        }),
    );
  const items = Object.values(lines).map((l) => ({ ...l, amount: l.price * l.quantity }));
  const subtotal = items.reduce((a, l) => a + l.amount, 0);
  const code = promoCode === undefined || promoCode === null ? s.promo_code : promoCode;
  const promo = await promoDiscount(conn, code, subtotal);
  const discount = promo.discount || 0;
  const st = await getSettings(conn);
  const base = subtotal - discount;
  const feePct = isTakeaway(s) && st.noFeeTakeaway ? 0 : st.serviceFeePercent;
  const serviceFee = Math.round((base * feePct) / 100);
  const vat = Math.round(((base + serviceFee) * st.vatPercent) / 100);
  const total = base + serviceFee + vat;
  const payments = await paymentsOf(conn, (q) => q.where('i.table_session_id', s.id).orderBy('i.id'));
  const paid = payments.filter((p) => p.status === 'PAID').reduce((a, p) => a + p.amount, 0);
  return {
    sessionId: s.id,
    ...placeFields(c),
    status: sessionStatus(s),
    customerName: customerNameOf(c),
    phone: s.phone || c.customer?.phone || '',
    guestCount: s.guest_count || 1,
    openedAt: s.started_at,
    items,
    subtotal,
    promoCode: promo.promotion ? promo.promotion.code : null,
    promoError: promo.error || null,
    discount,
    serviceFeePercent: feePct,
    serviceFee,
    vatPercent: st.vatPercent,
    vat,
    total,
    paid,
    remaining: Math.max(0, total - paid),
    payments,
    pendingOrders: c.orders.filter(({ order }) => order.status === 'PENDING').length,
  };
}

/* ---------- giỏ hàng ---------- */
async function validateCart(conn, items) {
  if (!Array.isArray(items) || items.length === 0) invalid([{ field: 'items', message: 'Đơn hàng phải có ít nhất 1 món.' }]);
  if (items.length > 50) invalid([{ field: 'items', message: 'Tối đa 50 dòng món mỗi đơn.' }]);
  const ids = [...new Set(items.map((it) => Number(it && it.menuItemId)).filter((x) => Number.isInteger(x) && x > 0))];
  const dishes = ids.length ? await conn('dishes').whereIn('id', ids) : [];
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const details = [];
  const rows = items.map((it, idx) => {
    const d = byId.get(Number(it && it.menuItemId));
    const qty = Number(it && it.quantity);
    if (!d) details.push({ field: `items[${idx}].menuItemId`, message: 'Món không tồn tại.' });
    else if (!d.is_available) details.push({ field: `items[${idx}].menuItemId`, message: `"${d.name}" đã hết.` });
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) details.push({ field: `items[${idx}].quantity`, message: 'Số lượng từ 1 đến 50.' });
    const note = String((it && it.note) || '').trim();
    if (note.length > 200) details.push({ field: `items[${idx}].note`, message: 'Ghi chú tối đa 200 ký tự.' });
    return { d, qty, note };
  });
  if (details.length) {
    const unavailable = details.some((x) => x.message.includes('đã hết'));
    fail(
      unavailable ? 409 : 422,
      unavailable ? 'ITEM_UNAVAILABLE' : 'VALIDATION_ERROR',
      unavailable ? 'Một số món đã hết, vui lòng cập nhật giỏ hàng.' : 'Dữ liệu nhập chưa hợp lệ.',
      details,
    );
  }
  return rows;
}

/** Tạo đơn trong phiên. status: PENDING (khách gửi) | CONFIRMED (nhân viên gọi hộ) | AWAITING_PAYMENT (mang về) */
async function insertOrder(conn, s, rows, { createdBy = null, status = 'PENDING', note = '', customerId = null }) {
  const [orderId] = await conn('orders').insert({
    order_type: s.session_type || 'DINE_IN',
    table_session_id: s.id,
    customer_id: customerId ?? s.customer_id ?? null,
    created_by: createdBy,
    status,
    note: String(note || '').slice(0, 300) || null,
    handled_by: status === 'CONFIRMED' ? createdBy : null,
    handled_at: status === 'CONFIRMED' ? new Date() : null,
  });
  await conn('order_items').insert(
    rows.map(({ d, qty, note: n }) => ({
      order_id: orderId,
      dish_id: d.id,
      dish_name: d.name,
      unit_price: d.price,
      quantity: qty,
      note: n || null,
      status: status === 'CONFIRMED' ? 'CONFIRMED' : 'PENDING',
    })),
  );
  return orderId;
}

/** Cập nhật trạng thái đơn theo món: hết món -> CANCELLED; tất cả đã phục vụ -> COMPLETED */
async function refreshOrderStatus(conn, orderId) {
  const o = await conn('orders').where({ id: orderId }).first();
  const items = await conn('order_items').where({ order_id: orderId });
  const active = items.filter((i) => i.status !== 'CANCELLED');
  if (!active.length && o.status !== 'REJECTED') await conn('orders').where({ id: orderId }).update({ status: 'CANCELLED' });
  else if (active.length && active.every((i) => i.status === 'SERVED') && o.status === 'CONFIRMED') await conn('orders').where({ id: orderId }).update({ status: 'COMPLETED' });
}

/** Số lượng bán 30 ngày theo món */
async function soldCounts(conn, days = 30) {
  const since = new Date(Date.now() - days * 864e5);
  const rows = await conn('order_items as i')
    .join('orders as o', 'o.id', 'i.order_id')
    .whereNotIn('o.status', ['REJECTED', 'CANCELLED'])
    .whereNot('i.status', 'CANCELLED')
    .where('o.created_at', '>=', since)
    .groupBy('i.dish_id')
    .select('i.dish_id')
    .sum({ qty: 'i.quantity' });
  return Object.fromEntries(rows.map((r) => [r.dish_id, num(r.qty)]));
}

/** Món ăn theo dạng API của frontend */
async function menuItemsOut(conn, dishes, origin) {
  const ids = dishes.map((d) => d.id);
  const tagRows = ids.length ? await conn('dish_tags as dt').join('tags as t', 't.id', 'dt.tag_id').whereIn('dt.dish_id', ids).select('dt.dish_id', 't.code') : [];
  const sold = await soldCounts(conn, 30);
  return dishes.map((d) => {
    const codes = tagRows.filter((t) => t.dish_id === d.id).map((t) => t.code);
    const tags = [...(d.is_signature ? ['signature'] : []), ...(codes.includes('SPICY') ? ['spicy'] : []), ...(codes.includes('VEGETARIAN') ? ['healthy'] : [])];
    const img = d.image_url ? (/^https?:|^data:/.test(d.image_url) ? d.image_url : `${origin || ''}${d.image_url}`) : null;
    return {
      id: d.id,
      categoryId: d.category_id,
      name: d.name,
      price: num(d.price),
      description: d.description || '',
      tags,
      ingredients: d.ingredients ? d.ingredients.split(',').map((x) => x.trim()).filter(Boolean) : [],
      imageUrl: img,
      available: !!d.is_available,
      active: true,
      prepMinutes: d.prep_minutes || 10,
      soldLast30Days: sold[d.id] || 0,
    };
  });
}

/** Tên hiển thị người hủy món */
async function userLabel(conn, userId) {
  if (!userId) return 'Khách tự hủy';
  const u = await conn('users as u').join('roles as r', 'r.id', 'u.role_id').where('u.id', userId).select('u.full_name', 'r.code').first();
  return u ? `${u.full_name} (${roleName[u.code] || u.code})` : 'Nhân viên';
}

/** Dấu thời điểm mở phiên, ghi vào mã phiên của khách */
const sessionStamp = (session) => new Date(session.started_at).getTime();
/** Mã phiên khách (JWT) chỉ hợp lệ với đúng phiên đã cấp nó */
function tokenFitsSession(payload, session) {
  if (!payload || !session) return false;
  return payload.st === undefined || payload.st === sessionStamp(session);
}

module.exports = {
  sessionStamp,
  tokenFitsSession,
  db,
  fail,
  invalid,
  notFound,
  itemOut,
  itemIn,
  TABLE_OUT,
  REQUEST_OUT,
  REQUEST_IN,
  roleOf,
  roleName,
  pad6,
  orderCode,
  num,
  strip,
  isPhone,
  normPhone,
  dayKey,
  qrUrl,
  getSettings,
  sessionStatus,
  toItem,
  loadContext,
  isTakeaway,
  placeName,
  placeFields,
  toOrder,
  summary,
  sessionRow,
  contextOf,
  summaryOf,
  orderView,
  usedCount,
  promoDiscount,
  promoOut,
  toPayment,
  paymentsOf,
  computeBill,
  validateCart,
  insertOrder,
  refreshOrderStatus,
  soldCounts,
  menuItemsOut,
  userLabel,
};