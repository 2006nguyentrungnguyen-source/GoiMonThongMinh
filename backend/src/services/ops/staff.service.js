/** Nghiệp vụ phục vụ & bếp: phiên bàn, sơ đồ bàn, gộp/tách bàn, đơn hàng, món, yêu cầu của khách */
const S = require('./shared');
const { emit, moveGuests } = require('../../realtime/hub');
const { audit } = require('../../utils/audit');

const { db, fail, invalid, notFound } = S;

/* ---------- yêu cầu của khách ---------- */
function toRequest(r) {
  return {
    id: r.id,
    sessionId: r.table_session_id,
    tableId: r.table_id || null,
    tableName: r.session_type === 'TAKEAWAY' ? r.pickup_code : r.table_number || null,
    type: S.REQUEST_OUT[r.type] || r.type,
    note: r.note || '',
    paymentMethod: r.payment_method || null,
    status: r.status,
    createdAt: r.created_at,
    resolvedAt: r.handled_at,
    resolvedBy: r.handled_by,
  };
}
const requestQuery = (conn = db) =>
  conn('service_requests as r')
    .join('table_sessions as s', 's.id', 'r.table_session_id')
    .leftJoin('tables as t', 't.id', 's.table_id')
    .select('r.*', 't.id as table_id', 't.table_number', 's.session_type', 's.pickup_code');

async function listRequests({ status }) {
  const q = requestQuery().orderBy('r.id', 'desc').limit(100);
  if (status) q.where('r.status', status === 'DONE' ? 'DONE' : status);
  return (await q).map(toRequest);
}

async function resolveRequest(me, id, ip) {
  const r = await db('service_requests').where({ id: Number(id) }).first();
  if (!r) notFound('Yêu cầu');
  await db('service_requests').where({ id: r.id }).update({ status: 'DONE', handled_by: me.id, handled_at: new Date() });
  const out = toRequest(await requestQuery().where('r.id', r.id).first());
  await audit(null, { userId: me.id, action: 'UPDATE', entity: 'request', entityId: r.id, detail: `Xử lý yêu cầu "${out.type}" bàn ${out.tableName}`, ip });
  emit('request.resolved', out, { staff: true, sessionIds: [r.table_session_id] });
  return out;
}

/* ---------- sơ đồ bàn ---------- */
async function tableBoard({ area } = {}) {
  const q = db('tables').orderBy('id');
  if (area) q.where({ area });
  const tables = await q;
  const open = await db('table_sessions').where({ status: 'OPEN', session_type: 'DINE_IN' });
  const ctx = await S.loadContext(db, open);
  const pending = await db('service_requests').where({ status: 'PENDING' }).groupBy('table_session_id').select('table_session_id').count({ n: '*' });
  const pendingBy = new Map(pending.map((p) => [p.table_session_id, Number(p.n)]));
  return tables.map((t) => {
    let c = [...ctx.values()].find((x) => x.session.table_id === t.id);
    const viaMerge = !c && [...ctx.values()].find((x) => x.mergedTables.some((m) => m.id === t.id));
    if (!c) c = viaMerge;
    return {
      id: t.id,
      name: t.table_number,
      area: t.area,
      seats: t.seats,
      qrToken: t.qr_token,
      qrUrl: S.qrUrl(t.qr_token),
      status: S.TABLE_OUT[t.status] || t.status,
      active: true,
      session: c ? S.summary(c) : null,
      mergedInto: viaMerge ? viaMerge.table?.table_number || null : null,
      pendingRequests: c ? pendingBy.get(c.session.id) || 0 : 0,
    };
  });
}

/* ---------- phiên bàn ---------- */
async function listSessions({ type, status }) {
  const q = db('table_sessions').orderBy('id', 'desc').limit(300);
  q.where('session_type', type === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINE_IN');
  if (!status || status === 'OPEN' || status === 'ACTIVE') q.where('status', 'OPEN');
  else if (status === 'CLOSED') q.where('status', 'CLOSED');
  const rows = await q;
  const ctx = await S.loadContext(db, rows);
  return rows.map((s) => S.summary(ctx.get(s.id)));
}

async function getSession(id) {
  const c = await S.contextOf(db, id);
  const requests = (await requestQuery().where('r.table_session_id', c.session.id).orderBy('r.id', 'desc')).map(toRequest);
  return { ...S.summary(c), orders: c.orders.map((o) => S.toOrder(c, o)).reverse(), requests };
}

async function openSession(me, body, ip) {
  const tableId = Number(body.tableId);
  const out = await db.transaction(async (trx) => {
    const t = await trx('tables').where({ id: tableId }).forUpdate().first();
    if (!t) notFound('Bàn');
    if (await trx('table_sessions').where({ table_id: t.id, status: 'OPEN' }).first()) fail(409, 'TABLE_OCCUPIED', `Bàn ${t.table_number} đang có khách.`);
    const details = [];
    const name = String(body.customerName || '').trim();
    if (!name || name.length > 100) details.push({ field: 'customerName', message: 'Nhập tên khách (VD: Khách lẻ).' });
    if (body.phone && !S.isPhone(body.phone)) details.push({ field: 'phone', message: 'Số điện thoại không hợp lệ.' });
    const gc = Number(body.guestCount || 1);
    if (!Number.isInteger(gc) || gc < 1 || gc > 50) details.push({ field: 'guestCount', message: 'Số khách từ 1 đến 50.' });
    if (details.length) invalid(details);
    let customerId = null;
    if (body.phone) {
      const phone = S.normPhone(body.phone);
      await trx('customers').insert({ full_name: name, phone }).onConflict('phone').ignore();
      customerId = (await trx('customers').where({ phone }).first()).id;
    }
    const [id] = await trx('table_sessions').insert({ table_id: t.id, customer_id: customerId, customer_name: name, phone: body.phone ? S.normPhone(body.phone) : null, guest_count: gc, opened_by: me.id });
    await trx('tables').where({ id: t.id }).update({ status: 'OCCUPIED' });
    await audit(trx, { userId: me.id, action: 'CREATE', entity: 'session', entityId: id, detail: `Mở phiên bàn ${t.table_number} cho ${name}`, ip });
    return { summary: await S.summaryOf(trx, id), table: t };
  });
  emit('table.updated', { id: out.table.id, status: 'OCCUPIED' });
  emit('session.updated', out.summary);
  return out.summary;
}

async function getBill(id, promoCode) {
  const c = await S.contextOf(db, id);
  return S.computeBill(db, c, promoCode === undefined ? undefined : promoCode || null);
}

async function closeSession(me, id, ip) {
  const result = await db.transaction(async (trx) => {
    const s = await trx('table_sessions').where({ id: Number(id) }).forUpdate().first();
    if (!s) notFound('Phiên bàn');
    if (s.status === 'CLOSED') fail(409, 'SESSION_CLOSED', 'Phiên đã kết thúc.');
    if (S.isTakeaway(s)) fail(409, 'TAKEAWAY_SESSION', 'Đơn mang về kết thúc khi giao món cho khách.');
    const c = await S.contextOf(trx, s);
    const bill = await S.computeBill(trx, c);
    if (bill.remaining > 0) fail(409, 'UNPAID', `Còn ${bill.remaining.toLocaleString('vi-VN')}đ chưa thanh toán.`);
    for (const { order } of c.orders) {
      if (order.status === 'PENDING') {
        await trx('orders').where({ id: order.id }).update({ status: 'CANCELLED' });
        await trx('order_items').where({ order_id: order.id }).update({ status: 'CANCELLED', cancel_reason: 'Phiên đã kết thúc' });
      } else if (order.status === 'CONFIRMED') await trx('orders').where({ id: order.id }).update({ status: 'COMPLETED' });
    }
    await trx('service_requests').where({ table_session_id: s.id, status: 'PENDING' }).update({ status: 'DONE', handled_by: me.id, handled_at: new Date() });
    const tableIds = [s.table_id, ...c.mergedTables.map((m) => m.id)].filter(Boolean);
    await trx('tables').whereIn('id', tableIds).update({ status: 'EMPTY' });
    await trx('table_sessions').where({ id: s.id }).update({ status: 'CLOSED', payment_requested: false, ended_at: new Date() });
    await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'session', entityId: s.id, detail: `Kết thúc phiên bàn ${bill.tableName}, tổng ${bill.total.toLocaleString('vi-VN')}đ`, ip });
    return { tableIds, summary: await S.summaryOf(trx, s.id) };
  });
  result.tableIds.forEach((tid) => emit('table.updated', { id: tid, status: 'AVAILABLE' }));
  emit('session.updated', result.summary, { staff: true, sessionIds: [result.summary.id] });
  return result.summary;
}

/* ---------- gộp / chuyển / tách bàn ---------- */
async function mergeTables(me, body, ip) {
  const out = await db.transaction(async (trx) => {
    const source = await trx('tables').where({ id: Number(body.sourceTableId) }).first();
    if (!source) notFound('Bàn nguồn');
    const target = await trx('tables').where({ id: Number(body.targetTableId) }).first();
    if (!target) notFound('Bàn đích');
    if (source.id === target.id) invalid([{ field: 'targetTableId', message: 'Bàn đích phải khác bàn nguồn.' }]);
    const ss = await trx('table_sessions').where({ table_id: source.id, status: 'OPEN' }).forUpdate().first();
    if (!ss) fail(409, 'NO_SESSION', `Bàn ${source.table_number} không có khách.`);
    const ts = await trx('table_sessions').where({ table_id: target.id, status: 'OPEN' }).forUpdate().first();
    if (!ts) {
      // chuyển bàn
      await trx('table_sessions').where({ id: ss.id }).update({ table_id: target.id });
      await trx('tables').where({ id: target.id }).update({ status: source.status });
      await trx('tables').where({ id: source.id }).update({ status: 'EMPTY' });
      await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'table', entityId: target.id, detail: `Chuyển bàn ${source.table_number} → ${target.table_number}`, ip });
      return { moved: true, summary: await S.summaryOf(trx, ss.id), events: [[source.id, 'AVAILABLE'], [target.id, S.TABLE_OUT[source.status]]] };
    }
    // gộp bàn: dồn đơn, yêu cầu, bàn đã gộp sang phiên đích
    await trx('orders').where({ table_session_id: ss.id }).update({ table_session_id: ts.id });
    await trx('service_requests').where({ table_session_id: ss.id }).update({ table_session_id: ts.id });
    await trx('invoices').where({ table_session_id: ss.id }).update({ table_session_id: ts.id });
    const prevMerged = await trx('session_merged_tables').where({ session_id: ss.id });
    await trx('session_merged_tables').where({ session_id: ss.id }).del();
    for (const tid of [source.id, ...prevMerged.map((m) => m.table_id)]) {
      await trx('session_merged_tables').insert({ session_id: ts.id, table_id: tid }).onConflict(['session_id', 'table_id']).ignore();
    }
    await trx('table_sessions').where({ id: ts.id }).update({ guest_count: (ts.guest_count || 1) + (ss.guest_count || 1) });
    await trx('table_sessions').where({ id: ss.id }).update({ status: 'CLOSED', ended_at: new Date(), merged_into: ts.id });
    await trx('tables').where({ id: source.id }).update({ status: 'OCCUPIED' });
    await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'table', entityId: target.id, detail: `Gộp bàn ${source.table_number} vào ${target.table_number}`, ip });
    return { moved: false, from: ss.id, summary: await S.summaryOf(trx, ts.id), closed: await S.summaryOf(trx, ss.id) };
  });
  if (out.moved) {
    out.events.forEach(([id, status]) => emit('table.updated', { id, status }));
    emit('session.updated', out.summary, { staff: true, sessionIds: [out.summary.id] });
  } else {
    emit('session.updated', { ...out.closed, mergedIntoId: out.summary.id }, { staff: true, sessionIds: [out.from] });
    moveGuests(out.from, out.summary.id);
    emit('session.updated', out.summary, { staff: true, sessionIds: [out.summary.id] });
  }
  return out.summary;
}

async function splitTable(me, body, ip) {
  const out = await db.transaction(async (trx) => {
    const s = await trx('table_sessions').where({ id: Number(body.sessionId) }).forUpdate().first();
    if (!s) notFound('Phiên bàn');
    if (s.status === 'CLOSED') fail(409, 'SESSION_CLOSED', 'Phiên đã kết thúc.');
    const target = await trx('tables').where({ id: Number(body.targetTableId) }).first();
    if (!target) notFound('Bàn đích');
    const ids = (body.orderItemIds || []).map(Number).filter(Boolean);
    if (!ids.length) invalid([{ field: 'orderItemIds', message: 'Chọn ít nhất 1 món để tách.' }]);
    if (target.id === s.table_id) invalid([{ field: 'targetTableId', message: 'Bàn đích phải khác bàn hiện tại.' }]);
    if (await trx('table_sessions').where({ table_id: target.id, status: 'OPEN' }).first()) fail(409, 'TABLE_OCCUPIED', `Bàn ${target.table_number} đang có khách.`);
    const items = await trx('order_items as i').join('orders as o', 'o.id', 'i.order_id').where('o.table_session_id', s.id).whereIn('i.id', ids).whereNot('i.status', 'CANCELLED').select('i.*');
    if (!items.length) invalid([{ field: 'orderItemIds', message: 'Món đã chọn không hợp lệ.' }]);
    const src = await trx('tables').where({ id: s.table_id }).first();
    const gc = Math.max(1, Number(body.guestCount) || 1);
    const [nsId] = await trx('table_sessions').insert({ table_id: target.id, customer_id: s.customer_id, customer_name: `${s.customer_name || 'Khách'} (tách)`, phone: s.phone, guest_count: gc, opened_by: me.id });
    const [orderId] = await trx('orders').insert({ order_type: 'DINE_IN', table_session_id: nsId, customer_id: s.customer_id, created_by: me.id, status: 'CONFIRMED', note: `Tách từ bàn ${src?.table_number || ''}`, handled_by: me.id, handled_at: new Date() });
    const oldOrders = [...new Set(items.map((i) => i.order_id))];
    await trx('order_items').whereIn('id', items.map((i) => i.id)).update({ order_id: orderId });
    for (const oid of oldOrders) await S.refreshOrderStatus(trx, oid);
    await trx('session_merged_tables').where({ session_id: s.id, table_id: target.id }).del();
    await trx('table_sessions').where({ id: s.id }).update({ guest_count: Math.max(1, (s.guest_count || 1) - gc) });
    await trx('tables').where({ id: target.id }).update({ status: 'OCCUPIED' });
    await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'table', entityId: target.id, detail: `Tách ${items.length} món từ bàn ${src?.table_number} sang ${target.table_number}`, ip });
    return { source: await S.summaryOf(trx, s.id), target: await S.summaryOf(trx, nsId), targetTableId: target.id };
  });
  emit('table.updated', { id: out.targetTableId, status: 'OCCUPIED' });
  emit('session.updated', out.source, { staff: true, sessionIds: [out.source.id] });
  emit('session.updated', out.target);
  return { source: out.source, target: out.target };
}

/* ---------- đơn hàng ---------- */
async function listOrders({ status, sessionId, today }) {
  const q = db('orders').orderBy('id', 'desc').limit(200);
  if (status) q.whereIn('status', String(status).split(','));
  if (sessionId) q.where({ table_session_id: Number(sessionId) });
  if (today === 'true') q.whereRaw('DATE(created_at) = CURDATE()');
  const orders = await q;
  const sids = [...new Set(orders.map((o) => o.table_session_id).filter(Boolean))];
  const sessions = sids.length ? await db('table_sessions').whereIn('id', sids) : [];
  const ctx = await S.loadContext(db, sessions);
  return orders.map((o) => {
    const c = ctx.get(o.table_session_id);
    return S.toOrder(c, c.orders.find((x) => x.order.id === o.id));
  });
}

function pushOrder(event, order) {
  emit(event, order, { staff: true, sessionIds: [order.sessionId] });
}

async function staffOrder(me, body, ip) {
  const order = await db.transaction(async (trx) => {
    const s = await trx('table_sessions').where({ id: Number(body.sessionId) }).forUpdate().first();
    if (!s) notFound('Phiên bàn');
    if (s.status === 'CLOSED') fail(409, 'SESSION_CLOSED', 'Phiên đã kết thúc.');
    if (S.isTakeaway(s)) fail(409, 'TAKEAWAY_SESSION', 'Đơn mang về không gọi thêm món, hãy tạo đơn mang về mới.');
    const rows = await S.validateCart(trx, body.items);
    const id = await S.insertOrder(trx, s, rows, { createdBy: me.id, status: 'CONFIRMED', note: body.note });
    const o = await S.orderView(trx, id);
    await audit(trx, { userId: me.id, action: 'CREATE', entity: 'order', entityId: id, detail: `Gọi món hộ khách: đơn ${o.code} bàn ${o.tableName}`, ip });
    return o;
  });
  pushOrder('order.created', order);
  return order;
}

async function confirmOrder(me, id, ip) {
  const order = await db.transaction(async (trx) => {
    const o = await trx('orders').where({ id: Number(id) }).forUpdate().first();
    if (!o) notFound('Đơn hàng');
    if (o.status !== 'PENDING') fail(409, 'INVALID_STATE', 'Đơn không ở trạng thái chờ xác nhận.');
    await trx('orders').where({ id: o.id }).update({ status: 'CONFIRMED', handled_by: me.id, handled_at: new Date() });
    await trx('order_items').where({ order_id: o.id, status: 'PENDING' }).update({ status: 'CONFIRMED' });
    await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'order', entityId: o.id, detail: `Xác nhận đơn ${S.orderCode(o.id)}`, ip });
    return S.orderView(trx, o.id);
  });
  pushOrder('order.updated', order);
  return order;
}

async function rejectOrder(me, id, reason, ip) {
  const text = String(reason || '').trim();
  const order = await db.transaction(async (trx) => {
    const o = await trx('orders').where({ id: Number(id) }).forUpdate().first();
    if (!o) notFound('Đơn hàng');
    const live = (await trx('order_items').where({ order_id: o.id }).forUpdate()).filter((i) => i.status !== 'CANCELLED');
    // từ chối được khi đơn chờ xác nhận, hoặc đơn đã xuống bếp nhưng bếp chưa làm món nào (trừ đơn mang về đã thu tiền)
    const notStarted = o.status === 'CONFIRMED' && o.order_type !== 'TAKEAWAY' && live.length > 0 && live.every((i) => i.status === 'CONFIRMED');
    if (o.status !== 'PENDING' && !notStarted) fail(409, 'INVALID_STATE', 'Chỉ từ chối được đơn mà bếp chưa bắt đầu làm món nào.');
    if (!text) invalid([{ field: 'reason', message: 'Vui lòng nhập lý do từ chối.' }]);
    await trx('orders').where({ id: o.id }).update({ status: 'REJECTED', reject_reason: text.slice(0, 255), handled_by: me.id, handled_at: new Date() });
    await trx('order_items').where({ order_id: o.id }).whereNot('status', 'CANCELLED').update({ status: 'CANCELLED', cancel_reason: text.slice(0, 255), cancelled_by: me.id });
    await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'order', entityId: o.id, detail: `Từ chối đơn ${S.orderCode(o.id)}: ${text}`, ip });
    return S.orderView(trx, o.id);
  });
  pushOrder('order.updated', order);
  return order;
}

async function cancelItem(me, itemId, reason, ip) {
  const order = await db.transaction(async (trx) => {
    const item = await trx('order_items').where({ id: Number(itemId) }).forUpdate().first();
    if (!item) notFound('Món trong đơn');
    if (!['PENDING', 'CONFIRMED'].includes(item.status)) fail(409, 'ITEM_NOT_CANCELLABLE', 'Món đã được bếp chế biến, không thể hủy.');
    const text = String(reason || 'Nhân viên hủy').trim().slice(0, 200) || 'Nhân viên hủy';
    await trx('order_items').where({ id: item.id }).update({ status: 'CANCELLED', cancel_reason: text, cancelled_by: me.id });
    await S.refreshOrderStatus(trx, item.order_id);
    await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'order_item', entityId: item.id, detail: `Hủy món ${item.dish_name} (đơn ${S.orderCode(item.order_id)}): ${text}`, ip });
    const o = await S.orderView(trx, item.order_id);
    const it = o.items.find((x) => x.id === item.id);
    // báo riêng món bị hủy (kèm lý do, ai hủy) cho phục vụ, bếp và khách của bàn
    o.cancelledItem = { ...it, reason: text, byRole: S.roleOf(me), orderId: o.id, orderCode: o.code, orderType: o.orderType, tableName: o.tableName, sessionId: o.sessionId };
    return o;
  });
  const { cancelledItem, ...plain } = order;
  pushOrder('order.updated', plain);
  emit('order_item.updated', cancelledItem, { staff: true, sessionIds: [cancelledItem.sessionId] });
  return plain;
}

const TRANSITIONS = {
  KITCHEN: { QUEUED: ['COOKING'], COOKING: ['READY', 'QUEUED'], READY: ['COOKING'] },
  WAITER: { READY: ['SERVED'] },
  ADMIN: { QUEUED: ['COOKING'], COOKING: ['READY', 'QUEUED'], READY: ['SERVED', 'COOKING'] },
};

async function setItemStatus(me, itemId, status) {
  const out = await db.transaction(async (trx) => {
    const item = await trx('order_items').where({ id: Number(itemId) }).forUpdate().first();
    if (!item) notFound('Món trong đơn');
    const cur = S.itemOut(item.status);
    const allowed = TRANSITIONS[S.roleOf(me)]?.[cur] || [];
    if (!allowed.includes(status)) fail(409, 'INVALID_TRANSITION', `Không thể chuyển từ ${cur} sang ${status}.`);
    const patch = { status: S.itemIn(status) };
    if (status === 'COOKING' && !item.started_at) patch.started_at = new Date();
    if (status === 'READY') patch.ready_at = new Date();
    if (status === 'SERVED') patch.served_at = new Date();
    await trx('order_items').where({ id: item.id }).update(patch);
    await S.refreshOrderStatus(trx, item.order_id);
    const o = await S.orderView(trx, item.order_id);
    const it = o.items.find((x) => x.id === item.id);
    return { item: it, event: { ...it, orderId: o.id, orderCode: o.code, orderType: o.orderType, pickupCode: o.pickupCode, tableName: o.tableName, sessionId: o.sessionId } };
  });
  emit('order_item.updated', out.event, { staff: true, sessionIds: [out.event.sessionId] });
  return out.item;
}

async function kitchenItems({ status }) {
  const statuses = String(status || 'QUEUED,COOKING,READY').split(',').map(S.itemIn);
  const orders = await db('orders').where({ status: 'CONFIRMED' }).orderBy('id');
  if (!orders.length) return [];
  const sessions = await db('table_sessions').whereIn('id', [...new Set(orders.map((o) => o.table_session_id))]);
  const ctx = await S.loadContext(db, sessions);
  const out = [];
  orders.forEach((o) => {
    const c = ctx.get(o.table_session_id);
    const entry = c.orders.find((x) => x.order.id === o.id);
    entry.items
      .filter((i) => statuses.includes(i.status))
      .forEach((i) => out.push({ ...S.toItem(i), orderId: o.id, orderCode: S.orderCode(o.id), orderNote: o.note || '', ...S.placeFields(c), sessionId: o.table_session_id, orderedAt: o.handled_at || o.created_at }));
  });
  return out.sort((a, b) => new Date(a.orderedAt) - new Date(b.orderedAt));
}

module.exports = {
  toRequest,
  requestQuery,
  listRequests,
  resolveRequest,
  tableBoard,
  listSessions,
  getSession,
  openSession,
  getBill,
  closeSession,
  mergeTables,
  splitTable,
  listOrders,
  staffOrder,
  confirmOrder,
  rejectOrder,
  cancelItem,
  setItemStatus,
  kitchenItems,
  pushOrder,
};
