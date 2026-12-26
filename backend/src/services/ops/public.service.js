/** API cho khách (quét QR): xác thực bằng header X-Session-Token (JWT khách) */
const jwt = require('jsonwebtoken');
const config = require('../../config');
const S = require('./shared');
const { emit } = require('../../realtime/hub');
const { audit } = require('../../utils/audit');
const staff = require('./staff.service');

const { db, fail, invalid, notFound } = S;

// st = thời điểm mở phiên: mã của phiên cũ không dùng được cho phiên mới trùng số (sau khi xóa dữ liệu)
const signGuest = (session, customerId) =>
  jwt.sign({ sub: String(session.id), cid: customerId || null, st: S.sessionStamp(session), typ: 'guest' }, config.jwt.secret, { expiresIn: '24h' });

function tokenPayload(req) {
  const token = req.headers['x-session-token'];
  if (!token) fail(401, 'SESSION_INVALID', 'Phiên ăn không hợp lệ. Vui lòng quét lại mã QR.');
  try {
    const p = jwt.verify(token, config.jwt.secret);
    if (p.typ !== 'guest') throw new Error('typ');
    return p;
  } catch {
    return fail(401, 'SESSION_INVALID', 'Phiên ăn không hợp lệ. Vui lòng quét lại mã QR.');
  }
}

/** Phiên đang dùng của khách; nếu bàn đã được gộp thì dùng phiên của bàn đích */
async function requireGuest(req, { allowClosed = false } = {}) {
  const p = tokenPayload(req);
  let s = await db('table_sessions').where({ id: Number(p.sub) }).first();
  // mã phiên phải được cấp sau khi phiên mở (tránh mã cũ trỏ nhầm phiên mới sau khi xóa dữ liệu)
  if (!s || !S.tokenFitsSession(p, s)) fail(401, 'SESSION_INVALID', 'Phiên ăn không hợp lệ. Vui lòng quét lại mã QR.');
  while (s.status === 'CLOSED' && s.merged_into) {
    const target = await db('table_sessions').where({ id: s.merged_into }).first();
    if (!target) break;
    s = target;
  }
  if (s.status === 'CLOSED' && !allowClosed) fail(410, 'SESSION_CLOSED', 'Phiên ăn đã kết thúc. Cảm ơn quý khách!');
  return s;
}

const tableOut = (t) => ({ id: t.id, name: t.table_number, area: t.area, seats: t.seats });

async function tableInfo(token) {
  const t = await db('tables').where({ qr_token: String(token) }).first();
  if (!t) fail(404, 'TABLE_NOT_FOUND', 'Mã QR không hợp lệ hoặc đã được thay mới.');
  const open = await db('table_sessions').where({ table_id: t.id, status: 'OPEN' }).first();
  const st = await S.getSettings();
  return { table: tableOut(t), hasActiveSession: !!open, restaurantName: st.restaurantName };
}

async function openGuestSession(body, ip) {
  const out = await db.transaction(async (trx) => {
    const t = await trx('tables').where({ qr_token: String(body.qrToken || '') }).forUpdate().first();
    if (!t) fail(404, 'TABLE_NOT_FOUND', 'Mã QR không hợp lệ hoặc đã được thay mới.');
    const details = [];
    const name = String(body.customerName || '').trim();
    if (name.length < 2 || name.length > 100) details.push({ field: 'customerName', message: 'Họ tên từ 2 đến 100 ký tự.' });
    if (!S.isPhone(body.phone)) details.push({ field: 'phone', message: 'Số điện thoại không hợp lệ (VD: 0912345678).' });
    const gc = Number(body.guestCount || 1);
    if (!Number.isInteger(gc) || gc < 1 || gc > 50) details.push({ field: 'guestCount', message: 'Số khách từ 1 đến 50.' });
    if (details.length) invalid(details);
    const phone = S.normPhone(body.phone);
    await trx('customers').insert({ full_name: name, phone }).onConflict('phone').merge({ full_name: name });
    const cust = await trx('customers').where({ phone }).first();
    let s = await trx('table_sessions').where({ table_id: t.id, status: 'OPEN' }).orderBy('id', 'desc').first();
    let created = false;
    if (!s) {
      const [id] = await trx('table_sessions').insert({ table_id: t.id, customer_id: cust.id, customer_name: name, phone, guest_count: gc });
      await trx('tables').where({ id: t.id }).update({ status: 'OCCUPIED' });
      await audit(trx, { action: 'CREATE', entity: 'session', entityId: id, detail: `Khách ${name} mở phiên bàn ${t.table_number}`, ip });
      s = await trx('table_sessions').where({ id }).first();
      created = true;
    } else if (!s.customer_id) {
      await trx('table_sessions').where({ id: s.id }).update({ customer_id: cust.id, customer_name: s.customer_name || name, phone: s.phone || phone });
    }
    return { s, t, cust, created, summary: await S.summaryOf(trx, s.id) };
  });
  if (out.created) emit('table.updated', { id: out.t.id, status: 'OCCUPIED' });
  emit('session.updated', out.summary);
  return { sessionToken: signGuest(out.s, out.cust.id), session: { ...out.summary, table: tableOut(out.t) } };
}

async function currentSession(req) {
  const s = await requireGuest(req);
  const t = s.table_id ? await db('tables').where({ id: s.table_id }).first() : null;
  return { ...(await S.summaryOf(db, s)), table: t ? tableOut(t) : null };
}

async function publicMenu(origin) {
  const categories = await db('categories').where({ is_active: true }).orderBy(['sort_order', 'id']);
  const dishes = await db('dishes as d').join('categories as c', 'c.id', 'd.category_id').where('c.is_active', true).select('d.*').orderBy(['c.sort_order', 'd.id']);
  return {
    categories: categories.map((c) => ({ id: c.id, name: c.name, description: c.description || '', sortOrder: c.sort_order, active: !!c.is_active })),
    items: await S.menuItemsOut(db, dishes, origin),
  };
}

async function bestSellers(limit, origin) {
  const dishes = await db('dishes');
  const items = await S.menuItemsOut(db, dishes, origin);
  return items.sort((a, b) => b.soldLast30Days - a.soldLast30Days).slice(0, Math.min(20, Number(limit) || 8));
}

/** Gợi ý món hay gọi cùng: confidence(A→B) = số phiên có cả A, B / số phiên có A */
async function frequentlyTogether(itemIds, limit, origin) {
  const base = String(itemIds || '').split(',').map(Number).filter(Boolean);
  if (!base.length) return [];
  const rows = await db('order_items as i').join('orders as o', 'o.id', 'i.order_id').whereNotIn('o.status', ['REJECTED', 'CANCELLED']).whereNot('i.status', 'CANCELLED').whereNotNull('o.table_session_id').whereNotNull('i.dish_id').select('o.table_session_id as sid', 'i.dish_id');
  const bySession = new Map();
  rows.forEach((r) => {
    if (!bySession.has(r.sid)) bySession.set(r.sid, new Set());
    bySession.get(r.sid).add(r.dish_id);
  });
  const co = {};
  let support = 0;
  bySession.forEach((set) => {
    if (!base.some((b) => set.has(b))) return;
    support += 1;
    set.forEach((id) => {
      if (!base.includes(id)) co[id] = (co[id] || 0) + 1;
    });
  });
  const ids = Object.keys(co).map(Number);
  if (!ids.length) return [];
  const items = await S.menuItemsOut(db, await db('dishes').whereIn('id', ids).where('is_available', true), origin);
  return items
    .map((m) => ({ ...m, confidence: support ? Math.round((co[m.id] / support) * 100) / 100 : 0, coCount: co[m.id] }))
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, Math.min(12, Number(limit) || 6));
}

async function guestOrder(req, body, ip) {
  const s0 = await requireGuest(req);
  const order = await db.transaction(async (trx) => {
    const s = await trx('table_sessions').where({ id: s0.id }).forUpdate().first();
    const rows = await S.validateCart(trx, body.items);
    // đơn của khách chuyển thẳng xuống bếp, không cần phục vụ xác nhận
    const id = await S.insertOrder(trx, s, rows, { status: 'CONFIRMED', note: body.note });
    const o = await S.orderView(trx, id);
    await audit(trx, { action: 'CREATE', entity: 'order', entityId: id, detail: `Khách gửi đơn ${o.code} xuống bếp (bàn ${o.tableName})`, ip });
    return o;
  });
  staff.pushOrder('order.created', order);
  return order;
}

async function guestOrders(req) {
  const s = await requireGuest(req);
  const c = await S.contextOf(db, s);
  return c.orders.map((o) => S.toOrder(c, o)).reverse();
}

/** Khách chỉ hủy được khi bếp chưa bắt đầu làm: đơn/món còn ở trạng thái chờ (PENDING hoặc CONFIRMED = "Chờ bếp") */
const GUEST_CANCELLABLE = ['PENDING', 'CONFIRMED'];

async function guestCancelOrder(req, id, ip) {
  const s = await requireGuest(req);
  const order = await db.transaction(async (trx) => {
    const o = await trx('orders').where({ id: Number(id), table_session_id: s.id }).forUpdate().first();
    if (!o) notFound('Đơn hàng');
    const live = (await trx('order_items').where({ order_id: o.id }).forUpdate()).filter((i) => i.status !== 'CANCELLED');
    if (!GUEST_CANCELLABLE.includes(o.status) || !live.length || live.some((i) => !GUEST_CANCELLABLE.includes(i.status))) {
      fail(409, 'ORDER_NOT_CANCELLABLE', 'Bếp đã bắt đầu làm món, vui lòng gọi nhân viên để hủy.');
    }
    await trx('orders').where({ id: o.id }).update({ status: 'CANCELLED' });
    await trx('order_items').where({ order_id: o.id }).whereNot('status', 'CANCELLED').update({ status: 'CANCELLED', cancel_reason: 'Khách đổi ý', cancelled_by: null });
    await audit(trx, { action: 'UPDATE', entity: 'order', entityId: o.id, detail: `Khách hủy đơn ${S.orderCode(o.id)}`, ip });
    return S.orderView(trx, o.id);
  });
  staff.pushOrder('order.updated', order);
  return order;
}

async function guestCancelItem(req, itemId, ip) {
  const s = await requireGuest(req);
  const order = await db.transaction(async (trx) => {
    const item = await trx('order_items').where({ id: Number(itemId) }).forUpdate().first();
    const o = item && (await trx('orders').where({ id: item.order_id }).first());
    if (!item || !o || o.table_session_id !== s.id) notFound('Món trong đơn');
    if (!GUEST_CANCELLABLE.includes(o.status) || !GUEST_CANCELLABLE.includes(item.status)) fail(409, 'ITEM_NOT_CANCELLABLE', 'Bếp đã bắt đầu làm món này, vui lòng gọi nhân viên.');
    await trx('order_items').where({ id: item.id }).update({ status: 'CANCELLED', cancel_reason: 'Khách đổi ý', cancelled_by: null });
    await S.refreshOrderStatus(trx, o.id);
    await audit(trx, { action: 'UPDATE', entity: 'order_item', entityId: item.id, detail: `Khách hủy món ${item.dish_name} (đơn ${S.orderCode(o.id)})`, ip });
    return S.orderView(trx, o.id);
  });
  staff.pushOrder('order.updated', order);
  return order;
}

async function guestRequest(req, body) {
  const s = await requireGuest(req);
  if (!['CALL_STAFF', 'PAYMENT'].includes(body.type)) invalid([{ field: 'type', message: 'Loại yêu cầu không hợp lệ.' }]);
  const type = S.REQUEST_IN[body.type];
  const out = await db.transaction(async (trx) => {
    if (await trx('service_requests').where({ table_session_id: s.id, type, status: 'PENDING' }).first()) fail(409, 'REQUEST_PENDING', 'Yêu cầu của bạn đã được gửi, nhân viên sẽ đến ngay.');
    const method = ['CASH', 'VIETQR'].includes(body.paymentMethod) ? body.paymentMethod : null;
    const [id] = await trx('service_requests').insert({ table_session_id: s.id, type, note: String(body.note || '').slice(0, 200) || null, payment_method: method });
    if (type === 'REQUEST_PAYMENT') {
      await trx('table_sessions').where({ id: s.id }).update({ payment_requested: true });
      if (s.table_id) await trx('tables').where({ id: s.table_id }).update({ status: 'WAITING_PAYMENT' });
    }
    return staff.toRequest(await staff.requestQuery(trx).where('r.id', id).first());
  });
  if (type === 'REQUEST_PAYMENT' && s.table_id) emit('table.updated', { id: s.table_id, status: 'PAYMENT_REQUESTED' });
  emit('request.created', out, { staff: true, sessionIds: [s.id] });
  return out;
}

/** Khách hủy yêu cầu chưa được nhân viên xử lý */
async function guestCancelRequest(req, id) {
  const s = await requireGuest(req);
  const r = await db('service_requests').where({ id: Number(id), table_session_id: s.id }).first();
  if (!r) notFound('Yêu cầu');
  if (r.status !== 'PENDING') fail(409, 'REQUEST_HANDLED', 'Nhân viên đã nhận yêu cầu này, không thể hủy.');
  const out = { ...staff.toRequest(await staff.requestQuery().where('r.id', r.id).first()), status: 'CANCELLED' };
  let tableFreed = false;
  await db.transaction(async (trx) => {
    await trx('service_requests').where({ id: r.id }).del();
    if (r.type === 'REQUEST_PAYMENT') {
      await trx('table_sessions').where({ id: s.id }).update({ payment_requested: false });
      if (s.table_id) {
        await trx('tables').where({ id: s.table_id, status: 'WAITING_PAYMENT' }).update({ status: 'OCCUPIED' });
        tableFreed = true;
      }
    }
  });
  if (tableFreed) emit('table.updated', { id: s.table_id, status: 'OCCUPIED' });
  emit('request.resolved', out, { staff: true, sessionIds: [s.id] });
  return out;
}

async function guestRequests(req) {
  const s = await requireGuest(req);
  return (await staff.requestQuery().where('r.table_session_id', s.id).orderBy('r.id', 'desc')).map(staff.toRequest);
}

async function guestReview(req, body) {
  const s = await requireGuest(req, { allowClosed: true });
  const details = [];
  ['rating', 'foodRating', 'serviceRating'].forEach((f) => {
    const v = Number(body[f]);
    if (!Number.isInteger(v) || v < 1 || v > 5) details.push({ field: f, message: 'Chọn từ 1 đến 5 sao.' });
  });
  if (body.comment && String(body.comment).length > 500) details.push({ field: 'comment', message: 'Tối đa 500 ký tự.' });
  if (details.length) invalid(details);
  if (await db('reviews').where({ table_session_id: s.id }).first()) fail(409, 'ALREADY_REVIEWED', 'Bạn đã gửi đánh giá cho lượt ăn này. Cảm ơn bạn!');
  const [id] = await db('reviews').insert({ table_session_id: s.id, customer_id: s.customer_id, rating: Number(body.rating), food_rating: Number(body.foodRating), service_rating: Number(body.serviceRating), comment: String(body.comment || '').trim() || null });
  const c = await S.contextOf(db, s);
  return { id, sessionId: s.id, customerName: c.session.customer_name || c.customer?.full_name || '', tableName: S.placeName(c), rating: Number(body.rating), foodRating: Number(body.foodRating), serviceRating: Number(body.serviceRating), comment: String(body.comment || '').trim(), createdAt: new Date() };
}

module.exports = {
  tableInfo,
  openGuestSession,
  currentSession,
  publicMenu,
  bestSellers,
  frequentlyTogether,
  guestOrder,
  guestOrders,
  guestCancelOrder,
  guestCancelItem,
  guestRequest,
  guestRequests,
  guestCancelRequest,
  guestReview,
};
