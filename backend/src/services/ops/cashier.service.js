/** Nghiệp vụ thu ngân: thanh toán, hoàn tiền, đơn mang về, ca làm việc, phiếu thu/chi */
const crypto = require('crypto');
const S = require('./shared');
const { emit } = require('../../realtime/hub');
const { audit } = require('../../utils/audit');

const { db, fail, invalid, notFound, num } = S;
const money = (n) => `${num(n).toLocaleString('vi-VN')}đ`;

/* ---------- thanh toán ---------- */
async function createPayment(me, body) {
  return db.transaction(async (trx) => {
    const s = await trx('table_sessions').where({ id: Number(body.sessionId) }).forUpdate().first();
    if (!s) notFound('Phiên bàn');
    if (s.status === 'CLOSED') fail(409, 'SESSION_CLOSED', 'Phiên đã kết thúc.');
    if (!['CASH', 'VIETQR'].includes(body.method)) invalid([{ field: 'method', message: 'Chỉ nhận tiền mặt (CASH) hoặc chuyển khoản QR (VIETQR).' }]);
    let c = await S.contextOf(trx, s);
    if (body.promoCode !== undefined) {
      const sub = (await S.computeBill(trx, c, '')).subtotal;
      const r = body.promoCode ? await S.promoDiscount(trx, body.promoCode, sub) : { discount: 0 };
      if (r.error) fail(422, 'PROMO_INVALID', r.error, [{ field: 'promoCode', message: r.error }]);
      await trx('table_sessions').where({ id: s.id }).update({ promo_code: r.promotion?.code || null });
      c = await S.contextOf(trx, s.id);
    }
    const bill = await S.computeBill(trx, c);
    if (bill.pendingOrders) fail(409, 'PENDING_ORDERS', 'Còn đơn chờ xác nhận, hãy xác nhận hoặc từ chối trước khi thanh toán.');
    if (bill.total <= 0) fail(409, 'EMPTY_BILL', 'Hóa đơn chưa có món nào.');
    const amount = Math.round(Number(body.amount ?? bill.remaining));
    if (!(amount > 0) || amount > bill.remaining) invalid([{ field: 'amount', message: `Số tiền từ 1đ đến ${bill.remaining.toLocaleString('vi-VN')}đ.` }]);

    // hủy các giao dịch đang chờ của phiên này
    const pending = await trx('invoices as i').join('payments as p', 'p.invoice_id', 'i.id').where('i.table_session_id', s.id).where('p.status', 'PENDING').select('i.id', 'p.id as pay_id');
    for (const x of pending) {
      await trx('payments').where({ id: x.pay_id }).update({ status: 'FAILED' });
      await trx('invoices').where({ id: x.id }).update({ status: 'CANCELLED', cancel_reason: 'Tạo giao dịch mới', cancelled_by: me.id, cancelled_at: new Date() });
    }
    const promo = bill.promoCode ? await trx('promotions').where({ code: bill.promoCode }).first() : null;
    const [invId] = await trx('invoices').insert({
      code: `TMP${crypto.randomBytes(6).toString('hex')}`,
      order_type: s.session_type || 'DINE_IN',
      table_session_id: s.id,
      promotion_id: promo?.id || null,
      promo_code: bill.promoCode,
      subtotal: bill.subtotal,
      discount_amount: bill.discount,
      service_fee: bill.serviceFee,
      vat_amount: bill.vat,
      total: bill.total,
      split_label: body.splitLabel ? String(body.splitLabel).slice(0, 50) : null,
      items_json: JSON.stringify(bill.items.map(({ name, price, quantity }) => ({ name, price, quantity }))),
      status: 'UNPAID',
      cashier_id: me.id,
    });
    const code = `HD${S.pad6(invId)}`;
    await trx('invoices').where({ id: invId }).update({ code });
    await trx('payments').insert({ invoice_id: invId, method: body.method, amount, status: 'PENDING' });
    const [pay] = await S.paymentsOf(trx, (q) => q.where('i.id', invId));
    const st = await S.getSettings(trx);
    return { ...pay, vietqr: { bankId: st.bankId, bankName: st.bankName, accountNo: st.accountNo, accountName: st.accountName, amount, addInfo: `BENQUE ${code}` } };
  });
}

async function openShiftOf(conn, userId) {
  return conn('shifts').where({ cashier_id: userId, status: 'OPEN' }).orderBy('id', 'desc').first();
}

async function confirmPayment(me, id, ip, body = {}) {
  const out = await db.transaction(async (trx) => {
    const inv = await trx('invoices').where({ id: Number(id) }).forUpdate().first();
    if (!inv) notFound('Thanh toán');
    const pay = await trx('payments').where({ invoice_id: inv.id }).orderBy('id', 'desc').first();
    if (!pay || pay.status !== 'PENDING') fail(409, 'INVALID_STATE', 'Giao dịch đã được xử lý.');
    const shift = await openShiftOf(trx, me.id);
    // khách tự chọn trả tiền mặt hay chuyển khoản sau khi xem hóa đơn: thu ngân ghi đúng hình thức lúc xác nhận
    if (['CASH', 'VIETQR'].includes(body?.method) && body.method !== pay.method) await trx('payments').where({ id: pay.id }).update({ method: body.method });
    await trx('payments').where({ id: pay.id }).update({ status: 'SUCCESS', confirmed_by: me.id, confirmed_at: new Date(), shift_id: shift?.id || null });
    await trx('invoices').where({ id: inv.id }).update({ status: 'PAID', paid_at: new Date(), cashier_id: me.id });
    const s = await trx('table_sessions').where({ id: inv.table_session_id }).first();
    let c = await S.contextOf(trx, s);
    let bill = await S.computeBill(trx, c);
    const released = [];
    if (S.isTakeaway(s) && bill.remaining <= 0) {
      // đơn mang về: thu đủ tiền mới chuyển xuống bếp
      for (const { order } of c.orders.filter((x) => x.order.status === 'AWAITING_PAYMENT')) {
        await trx('orders').where({ id: order.id }).update({ status: 'CONFIRMED', handled_by: me.id, handled_at: new Date() });
        await trx('order_items').where({ order_id: order.id, status: 'PENDING' }).update({ status: 'CONFIRMED' });
        released.push(order.id);
      }
      await trx('table_sessions').where({ id: s.id }).update({ payment_requested: false });
      c = await S.contextOf(trx, s.id);
      bill = await S.computeBill(trx, c);
    }
    const [payment] = await S.paymentsOf(trx, (q) => q.where('i.id', inv.id));
    await audit(trx, { userId: me.id, action: 'PAYMENT', entity: 'payment', entityId: inv.id, detail: `Thu ${money(payment.amount)} (${payment.method}) hóa đơn ${payment.code} bàn ${payment.tableName}`, ip });
    const orders = [];
    for (const oid of released) orders.push(await S.orderView(trx, oid));
    return { payment, bill, orders };
  });
  out.orders.forEach((o) => emit('order.updated', o, { staff: true, sessionIds: [o.sessionId] }));
  emit('payment.completed', { paymentId: out.payment.id, sessionId: out.payment.sessionId, remaining: out.bill.remaining }, { staff: true, sessionIds: [out.payment.sessionId] });
  return { payment: out.payment, bill: out.bill };
}

async function listPayments({ status, from, to }) {
  return S.paymentsOf(db, (q) => {
    q.whereIn('p.status', status === 'REFUNDED' ? ['REFUNDED'] : status === 'PAID' ? ['SUCCESS'] : ['SUCCESS', 'REFUNDED']);
    if (from) q.whereRaw('DATE(i.paid_at) >= ?', [from]);
    if (to) q.whereRaw('DATE(i.paid_at) <= ?', [to]);
    q.orderBy('i.id', 'desc').limit(500);
  });
}

/* ---------- xóa lịch sử hóa đơn ---------- */
// Chỉ xóa hóa đơn của bàn/đơn đã kết thúc phiên; doanh thu và báo cáo trừ đi phần này.
async function removeInvoices(trx, ids) {
  if (!ids.length) return;
  await trx('payments').whereIn('invoice_id', ids).del();
  await trx('invoices').whereIn('id', ids).del();
}

async function deleteInvoice(me, id, ip) {
  const [pay] = await S.paymentsOf(db, (q) => q.where('i.id', Number(id)));
  if (!pay) notFound('Hóa đơn');
  const inv = await db('invoices').where({ id: Number(id) }).first();
  const s = inv.table_session_id ? await db('table_sessions').where({ id: inv.table_session_id }).first() : null;
  if (s && s.status !== 'CLOSED') fail(409, 'SESSION_OPEN', `${s.session_type === 'TAKEAWAY' ? 'Đơn mang về' : `Bàn ${pay.tableName}`} vẫn đang phục vụ, kết thúc phiên rồi mới xóa được hóa đơn.`);
  await db.transaction((trx) => removeInvoices(trx, [inv.id]));
  await audit(null, { userId: me.id, action: 'DELETE', entity: 'invoice', entityId: inv.id, detail: `Xóa hóa đơn ${pay.code} (${pay.tableName}, ${money(pay.amount)})`, ip });
  emit('payment.completed', { deleted: true });
  return { deleted: 1 };
}

async function deleteInvoicesByRange(me, body, ip) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const from = String(body?.from || '');
  const to = String(body?.to || from);
  if (!re.test(from) || !re.test(to)) invalid([{ field: 'from', message: 'Ngày không hợp lệ' }]);
  const rows = await db('invoices as i')
    .leftJoin('table_sessions as s', 's.id', 'i.table_session_id')
    .whereExists(db('payments as p').whereRaw('p.invoice_id = i.id').whereIn('p.status', ['SUCCESS', 'REFUNDED']))
    .whereRaw('DATE(i.paid_at) BETWEEN ? AND ?', [from, to])
    .select('i.id', 's.status as session_status');
  const ok = rows.filter((r) => !r.session_status || r.session_status === 'CLOSED').map((r) => r.id);
  await db.transaction((trx) => removeInvoices(trx, ok));
  if (ok.length) {
    const d = (x) => x.split('-').reverse().join('/');
    await audit(null, { userId: me.id, action: 'DELETE', entity: 'invoice', entityId: null, detail: `Xóa ${ok.length} hóa đơn ${from === to ? `ngày ${d(from)}` : `từ ${d(from)} đến ${d(to)}`}`, ip });
    emit('payment.completed', { deleted: true });
  }
  return { deleted: ok.length, skippedOpen: rows.length - ok.length };
}

async function getInvoice(id) {
  const [pay] = await S.paymentsOf(db, (q) => q.where('i.id', Number(id)));
  if (!pay) notFound('Hóa đơn');
  const st = await S.getSettings();
  return {
    ...pay,
    restaurant: { name: st.restaurantName, address: st.address, phone: st.phone },
    vietqr: { bankId: st.bankId, bankName: st.bankName, accountNo: st.accountNo, accountName: st.accountName, amount: pay.amount, addInfo: `BENQUE ${pay.code}` },
  };
}

/* ---------- mang về ---------- */
function takeawayView(c, bill) {
  const entry = c.orders[0];
  const items = entry ? entry.items.filter((i) => i.status !== 'CANCELLED') : [];
  let stage = 'AWAITING_PAYMENT';
  const done = (i) => ['DONE', 'SERVED'].includes(i.status);
  if (c.session.cancelled) stage = 'CANCELLED';
  else if (c.session.status === 'CLOSED') stage = 'DELIVERED';
  else if (entry && entry.order.status === 'CONFIRMED') stage = items.length && items.every(done) ? 'READY' : 'PREPARING';
  return {
    ...S.summary(c),
    stage,
    order: entry ? S.toOrder(c, entry) : null,
    readyCount: items.filter(done).length,
    itemCount: items.length,
    total: bill.total,
    paid: bill.paid,
    remaining: bill.remaining,
  };
}

async function takeawayOf(conn, id) {
  const c = await S.contextOf(conn, id);
  if (!S.isTakeaway(c.session)) notFound('Đơn mang về');
  const bill = await S.computeBill(conn, c);
  return { c, bill, view: takeawayView(c, bill) };
}

async function createTakeaway(me, body, ip) {
  const out = await db.transaction(async (trx) => {
    const rows = await S.validateCart(trx, body.items);
    const details = [];
    const name = String(body.customerName || '').trim() || 'Khách mang về';
    if (name.length > 100) details.push({ field: 'customerName', message: 'Tối đa 100 ký tự.' });
    if (body.phone && !S.isPhone(body.phone)) details.push({ field: 'phone', message: 'Số điện thoại không hợp lệ.' });
    if (details.length) invalid(details);
    const phone = body.phone ? S.normPhone(body.phone) : null;
    let customerId = null;
    if (phone) {
      await trx('customers').insert({ full_name: name, phone }).onConflict('phone').ignore();
      customerId = (await trx('customers').where({ phone }).first()).id;
    }
    // mã nhận món đánh số lại mỗi ngày: MV001, MV002...
    const [{ n }] = await trx('table_sessions').where({ session_type: 'TAKEAWAY' }).whereRaw('DATE(started_at) = CURDATE()').count({ n: '*' });
    const pickup = `MV${String(Number(n) + 1).padStart(3, '0')}`;
    let promoCode = null;
    if (body.promoCode) {
      const sub = rows.reduce((a, r) => a + num(r.d.price) * r.qty, 0);
      const pr = await S.promoDiscount(trx, body.promoCode, sub);
      if (pr.error) fail(422, 'PROMO_INVALID', pr.error, [{ field: 'promoCode', message: pr.error }]);
      promoCode = pr.promotion.code;
    }
    const [sid] = await trx('table_sessions').insert({ session_type: 'TAKEAWAY', table_id: null, pickup_code: pickup, customer_id: customerId, customer_name: name, phone, guest_count: 1, payment_requested: true, promo_code: promoCode, opened_by: me.id });
    const s = await trx('table_sessions').where({ id: sid }).first();
    const orderId = await S.insertOrder(trx, s, rows, { createdBy: me.id, status: 'AWAITING_PAYMENT', note: body.note });
    await audit(trx, { userId: me.id, action: 'CREATE', entity: 'order', entityId: orderId, detail: `Tạo đơn mang về ${pickup} (${S.orderCode(orderId)})`, ip });
    const { view, bill } = await takeawayOf(trx, sid);
    return { ...view, bill };
  });
  emit('session.updated', out);
  return out;
}

async function listTakeaway({ date }) {
  const day = date || S.dayKey(new Date());
  const rows = await db('table_sessions')
    .where({ session_type: 'TAKEAWAY' })
    .andWhere((q) => q.whereRaw('DATE(started_at) = ?', [day]).orWhere('status', 'OPEN'))
    .orderBy('id', 'desc');
  const ctx = await S.loadContext(db, rows);
  const out = [];
  for (const s of rows) {
    const c = ctx.get(s.id);
    out.push(takeawayView(c, await S.computeBill(db, c)));
  }
  return out;
}

async function deliverTakeaway(me, id, ip) {
  const view = await db.transaction(async (trx) => {
    const { c, view: v } = await takeawayOf(trx, id);
    if (v.stage !== 'READY') fail(409, 'NOT_READY', v.stage === 'AWAITING_PAYMENT' ? 'Đơn chưa thanh toán.' : v.stage === 'PREPARING' ? `Bếp mới xong ${v.readyCount}/${v.itemCount} món.` : 'Đơn đã giao hoặc đã hủy.');
    for (const { order } of c.orders) {
      await trx('order_items').where({ order_id: order.id, status: 'DONE' }).update({ status: 'SERVED', served_at: new Date() });
      await S.refreshOrderStatus(trx, order.id);
    }
    await trx('table_sessions').where({ id: c.session.id }).update({ status: 'CLOSED', payment_requested: false, ended_at: new Date() });
    await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'session', entityId: c.session.id, detail: `Giao đơn mang về ${c.session.pickup_code} cho khách`, ip });
    return (await takeawayOf(trx, c.session.id)).view;
  });
  emit('session.updated', view);
  return view;
}

async function cancelTakeawayTx(trx, c, reason, userId) {
  for (const { order } of c.orders) {
    await trx('orders').where({ id: order.id }).update({ status: 'CANCELLED' });
    await trx('order_items').where({ order_id: order.id }).whereNotIn('status', ['SERVED', 'CANCELLED']).update({ status: 'CANCELLED', cancel_reason: reason.slice(0, 255), cancelled_by: userId });
  }
  const pend = await trx('invoices as i').join('payments as p', 'p.invoice_id', 'i.id').where('i.table_session_id', c.session.id).where('p.status', 'PENDING').select('i.id', 'p.id as pay_id');
  for (const x of pend) {
    await trx('payments').where({ id: x.pay_id }).update({ status: 'FAILED' });
    await trx('invoices').where({ id: x.id }).update({ status: 'CANCELLED' });
  }
  await trx('table_sessions').where({ id: c.session.id }).update({ status: 'CLOSED', cancelled: true, cancel_reason: reason.slice(0, 255), payment_requested: false, ended_at: new Date() });
}

async function cancelTakeaway(me, id, reason, ip) {
  const view = await db.transaction(async (trx) => {
    const { c, bill } = await takeawayOf(trx, id);
    if (c.session.status === 'CLOSED') fail(409, 'SESSION_CLOSED', 'Đơn đã giao hoặc đã hủy.');
    if (bill.paid > 0) fail(409, 'PAID_ORDER', 'Đơn đã thu tiền: hãy hoàn tiền hóa đơn để hủy.');
    await cancelTakeawayTx(trx, c, String(reason || 'Khách không lấy nữa'), me.id);
    await audit(trx, { userId: me.id, action: 'UPDATE', entity: 'session', entityId: c.session.id, detail: `Hủy đơn mang về ${c.session.pickup_code}`, ip });
    return (await takeawayOf(trx, c.session.id)).view;
  });
  emit('session.updated', view);
  return view;
}

/* ---------- hoàn tiền / hủy hóa đơn ---------- */
async function refundPayment(me, id, body, ip) {
  const pay = await db.transaction(async (trx) => {
    const inv = await trx('invoices').where({ id: Number(id) }).forUpdate().first();
    if (!inv) notFound('Hóa đơn');
    const p = await trx('payments').where({ invoice_id: inv.id }).orderBy('id', 'desc').first();
    if (!p || p.status !== 'SUCCESS') fail(409, 'INVALID_STATE', p && p.status === 'REFUNDED' ? 'Hóa đơn đã được hoàn tiền.' : 'Chỉ hoàn tiền hóa đơn đã thanh toán.');
    const reason = String(body.reason || '').trim();
    if (reason.length < 3) invalid([{ field: 'reason', message: 'Nhập lý do hủy / hoàn tiền (tối thiểu 3 ký tự).' }]);
    const method = body.refundMethod || p.method;
    if (!['CASH', 'VIETQR'].includes(method)) invalid([{ field: 'refundMethod', message: 'Phương thức hoàn không hợp lệ.' }]);
    await trx('payments').where({ id: p.id }).update({ status: 'REFUNDED', refunded_at: new Date(), refund_reason: reason.slice(0, 255), refund_method: method, refunded_by: me.id });
    await trx('invoices').where({ id: inv.id }).update({ status: 'CANCELLED', cancel_reason: reason.slice(0, 255), cancelled_by: me.id, cancelled_at: new Date() });
    const s = await trx('table_sessions').where({ id: inv.table_session_id }).first();
    if (S.isTakeaway(s) && s.status !== 'CLOSED') await cancelTakeawayTx(trx, await S.contextOf(trx, s), `Hoàn tiền: ${reason}`, me.id);
    const [out] = await S.paymentsOf(trx, (q) => q.where('i.id', inv.id));
    await audit(trx, { userId: me.id, action: 'PAYMENT', entity: 'payment', entityId: inv.id, detail: `Hoàn ${money(out.amount)} hóa đơn ${out.code}: ${reason}`, ip });
    return out;
  });
  emit('payment.completed', { paymentId: pay.id, sessionId: pay.sessionId, refunded: true });
  return pay;
}

/* ---------- ca làm việc ---------- */
const shiftName = (d) => {
  const h = new Date(d).getHours();
  return h < 11 ? 'Ca sáng' : h < 17 ? 'Ca chiều' : 'Ca tối';
};

async function shiftViews(conn, shifts) {
  if (!shifts.length) return [];
  const ids = shifts.map((s) => s.id);
  const sums = await conn('payments').whereIn('shift_id', ids).where('status', 'SUCCESS').groupBy('shift_id', 'method').select('shift_id', 'method').sum({ total: 'amount' }).count({ n: '*' });
  const slips = await conn('cash_slips as c').leftJoin('users as u', 'u.id', 'c.created_by').whereIn('c.shift_id', ids).orderBy('c.id').select('c.*', 'u.full_name');
  const recv = await conn('users').whereIn('id', shifts.map((s) => s.received_by).filter(Boolean));
  return shifts.map((sh) => {
    const mine = sums.filter((x) => x.shift_id === sh.id);
    const cash = num(mine.find((x) => x.method === 'CASH')?.total);
    const qr = num(mine.find((x) => x.method === 'VIETQR')?.total);
    const sl = slips
      .filter((x) => x.shift_id === sh.id)
      .map((x) => ({ id: x.id, at: x.created_at, type: x.type, amount: num(x.amount), reason: x.reason, by: x.full_name || '', status: x.status }));
    const slipsNet = sl.filter((x) => ['RECORDED', 'APPROVED'].includes(x.status)).reduce((a, x) => a + (x.type === 'IN' ? x.amount : -x.amount), 0);
    const expectedCash = num(sh.opening_cash) + cash + slipsNet;
    return {
      id: sh.id,
      name: shiftName(sh.opened_at),
      cashierId: sh.cashier_id,
      cashierName: sh.cashier_name,
      openedAt: sh.opened_at,
      closedAt: sh.closed_at,
      status: sh.status,
      cash,
      qr,
      total: cash + qr,
      invoiceCount: mine.reduce((a, x) => a + Number(x.n), 0),
      openingCash: num(sh.opening_cash),
      countedCash: sh.counted_cash === null ? null : num(sh.counted_cash),
      leaveCash: sh.leave_cash === null ? null : num(sh.leave_cash),
      submitCash: sh.submit_cash === null ? null : num(sh.submit_cash),
      note: sh.note || '',
      slips: sl,
      slipsNet,
      expectedCash,
      diff: sh.counted_cash === null ? null : num(sh.counted_cash) - expectedCash,
      receivedBy: recv.find((u) => u.id === sh.received_by)?.full_name || null,
      receivedAt: sh.received_at,
    };
  });
}

async function listShifts({ date }) {
  const q = db('shifts').orderBy('opened_at', 'desc').limit(12);
  if (date) q.whereRaw('DATE(opened_at) <= ?', [date]);
  return shiftViews(db, await q);
}

async function shiftSummary() {
  const [{ n: slips }] = await db('cash_slips').where({ status: 'PENDING' }).count({ n: '*' });
  const [{ n: receipts }] = await db('shifts').where({ status: 'PENDING' }).count({ n: '*' });
  return { pendingSlips: Number(slips), pendingReceipts: Number(receipts) };
}

async function shiftById(conn, id) {
  const sh = await conn('shifts').where({ id: Number(id) }).first();
  if (!sh) notFound('Ca làm việc');
  return (await shiftViews(conn, [sh]))[0];
}

async function receiveShift(me, id, ip) {
  const sh = await db('shifts').where({ id: Number(id) }).first();
  if (!sh) notFound('Ca làm việc');
  if (sh.status !== 'PENDING') fail(409, 'INVALID_STATE', 'Ca này không ở trạng thái chờ nhận tiền.');
  await db('shifts').where({ id: sh.id }).update({ status: 'RECEIVED', received_by: me.id, received_at: new Date() });
  const view = await shiftById(db, sh.id);
  await audit(null, { userId: me.id, action: 'UPDATE', entity: 'shift', entityId: sh.id, detail: `Xác nhận nhận ${money(view.submitCash)} · ${view.name} ${view.cashierName}`, ip });
  emit('shift.updated', view);
  return view;
}

// Xóa ca (ví dụ ca chạy thử). Phiếu thu/chi của ca bị xóa theo; hóa đơn vẫn giữ, chỉ bỏ liên kết với ca.
async function removeShifts(me, rows, ip) {
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await db.transaction(async (trx) => {
      await trx('payments').whereIn('shift_id', ids).update({ shift_id: null });
      await trx('cash_slips').whereIn('shift_id', ids).del();
      await trx('shifts').whereIn('id', ids).del();
    });
  }
  return ids;
}

async function deleteShift(me, id, ip) {
  const sh = await db('shifts').where({ id: Number(id) }).first();
  if (!sh) notFound('Ca làm việc');
  if (sh.status === 'OPEN') fail(409, 'SHIFT_OPEN', 'Ca đang mở, thu ngân cần đóng ca trước khi xóa.');
  const view = await shiftById(db, sh.id);
  await removeShifts(me, [sh], ip);
  await audit(null, { userId: me.id, action: 'DELETE', entity: 'shift', entityId: sh.id, detail: `Xóa ${view.name.toLowerCase()} ${new Date(sh.opened_at).toLocaleDateString('vi-VN')} của ${view.cashierName}`, ip });
  emit('shift.updated', { id: sh.id, deleted: true });
  return { deleted: 1 };
}

async function deleteShiftsByDate(me, body, ip) {
  const date = String(body?.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) invalid([{ field: 'date', message: 'Ngày không hợp lệ' }]);
  const rows = await db('shifts').whereRaw('DATE(opened_at) = ?', [date]).whereNot({ status: 'OPEN' });
  await removeShifts(me, rows, ip);
  const skipped = await db('shifts').whereRaw('DATE(opened_at) = ?', [date]).where({ status: 'OPEN' }).count({ n: '*' });
  if (rows.length) {
    await audit(null, { userId: me.id, action: 'DELETE', entity: 'shift', entityId: null, detail: `Xóa ${rows.length} ca ngày ${date.split('-').reverse().join('/')}`, ip });
    emit('shift.updated', { deleted: true });
  }
  return { deleted: rows.length, skippedOpen: Number(skipped[0].n) };
}

async function decideSlip(me, id, approve, ip) {
  const slip = await db('cash_slips').where({ id: Number(id) }).first();
  if (!slip) notFound('Phiếu thu/chi');
  if (slip.status !== 'PENDING') fail(409, 'INVALID_STATE', 'Phiếu đã được xử lý.');
  await db('cash_slips').where({ id: slip.id }).update({ status: approve ? 'APPROVED' : 'REJECTED', decided_by: me.id, decided_at: new Date() });
  await audit(null, { userId: me.id, action: 'UPDATE', entity: 'cash_slip', entityId: slip.id, detail: `${approve ? 'Duyệt' : 'Từ chối'} phiếu chi ${money(slip.amount)} · ${slip.reason}`, ip });
  const view = await shiftById(db, slip.shift_id);
  emit('shift.updated', view);
  return view;
}

/* thu ngân tự mở / đóng ca, lập phiếu thu chi */
async function currentShift(me) {
  const sh = await openShiftOf(db, me.id);
  return sh ? shiftById(db, sh.id) : null;
}

async function openShift(me, body, ip) {
  if (await openShiftOf(db, me.id)) fail(409, 'SHIFT_OPEN', 'Bạn đang có ca chưa đóng.');
  const opening = Math.round(Number(body.openingCash ?? 0));
  if (!(opening >= 0)) invalid([{ field: 'openingCash', message: 'Tiền đầu ca không hợp lệ.' }]);
  const [id] = await db('shifts').insert({ cashier_id: me.id, cashier_name: me.full_name, opening_cash: opening });
  await audit(null, { userId: me.id, action: 'CREATE', entity: 'shift', entityId: id, detail: `Mở ca, tiền đầu ca ${money(opening)}`, ip });
  const view = await shiftById(db, id);
  emit('shift.updated', view);
  return view;
}

async function closeShift(me, body, ip) {
  const sh = await openShiftOf(db, me.id);
  if (!sh) fail(409, 'NO_SHIFT', 'Bạn chưa mở ca.');
  const counted = Math.round(Number(body.countedCash));
  const leave = Math.round(Number(body.leaveCash ?? 0));
  const details = [];
  if (!(counted >= 0)) details.push({ field: 'countedCash', message: 'Nhập số tiền đếm được trong két.' });
  if (!(leave >= 0) || leave > counted) details.push({ field: 'leaveCash', message: 'Tiền để lại không được lớn hơn tiền đếm được.' });
  if (details.length) invalid(details);
  const pend = await db('cash_slips').where({ shift_id: sh.id, status: 'PENDING' }).first();
  if (pend) fail(409, 'PENDING_SLIPS', 'Còn phiếu chi chờ quản lý duyệt, chưa thể đóng ca.');
  await db('shifts').where({ id: sh.id }).update({ status: 'PENDING', closed_at: new Date(), counted_cash: counted, leave_cash: leave, submit_cash: counted - leave, note: String(body.note || '').slice(0, 500) || null });
  const view = await shiftById(db, sh.id);
  await audit(null, { userId: me.id, action: 'UPDATE', entity: 'shift', entityId: sh.id, detail: `Đóng ca · đếm ${money(counted)} · lệch ${money(view.diff)} · nộp ${money(counted - leave)}`, ip });
  emit('shift.updated', view);
  return view;
}

// Lịch sử ca của chính thu ngân (mới nhất trước)
async function myShifts(me, { limit } = {}) {
  const rows = await db('shifts').where({ cashier_id: me.id }).orderBy('id', 'desc').limit(Math.min(100, Number(limit) || 30));
  return shiftViews(db, rows);
}

// Hủy đóng ca: mở lại ca vừa đóng để sửa (đếm lại tiền, thêm phiếu, thu tiếp) khi quản lý chưa xác nhận nhận tiền
async function reopenShift(me, id, body, ip) {
  if (await openShiftOf(db, me.id)) fail(409, 'SHIFT_OPEN', 'Bạn đang có ca mở, đóng ca đó trước rồi mới hủy đóng ca khác.');
  const sh = await db('shifts').where({ id: Number(id), cashier_id: me.id }).first();
  if (!sh) notFound('Ca làm việc');
  const latest = await db('shifts').where({ cashier_id: me.id }).orderBy('id', 'desc').first();
  if (latest.id !== sh.id) fail(409, 'NOT_LATEST', 'Chỉ hủy đóng được ca gần nhất của bạn.');
  if (sh.status === 'RECEIVED') fail(409, 'SHIFT_RECEIVED', 'Quản lý đã xác nhận nhận tiền ca này, không thể hủy đóng ca. Liên hệ quản lý.');
  if (sh.status !== 'PENDING') fail(409, 'INVALID_STATE', 'Ca này chưa đóng.');
  const reason = String(body?.reason || '').trim();
  if (reason.length < 3) invalid([{ field: 'reason', message: 'Nhập lý do hủy đóng ca (tối thiểu 3 ký tự).' }]);
  await db('shifts').where({ id: sh.id }).update({ status: 'OPEN', closed_at: null, counted_cash: null, leave_cash: null, submit_cash: null, note: null });
  const view = await shiftById(db, sh.id);
  await audit(null, { userId: me.id, action: 'UPDATE', entity: 'shift', entityId: sh.id, detail: `Hủy đóng ca để sửa lại: ${reason.slice(0, 200)}`, ip });
  emit('shift.updated', view);
  return view;
}

async function createSlip(me, body, ip) {
  const sh = await openShiftOf(db, me.id);
  if (!sh) fail(409, 'NO_SHIFT', 'Bạn chưa mở ca.');
  const type = body.type === 'IN' ? 'IN' : body.type === 'OUT' ? 'OUT' : null;
  const amount = Math.round(Number(body.amount));
  const reason = String(body.reason || '').trim();
  const details = [];
  if (!type) details.push({ field: 'type', message: 'Chọn phiếu thu hoặc phiếu chi.' });
  if (!(amount > 0)) details.push({ field: 'amount', message: 'Số tiền phải lớn hơn 0.' });
  if (reason.length < 3) details.push({ field: 'reason', message: 'Nhập lý do (tối thiểu 3 ký tự).' });
  if (details.length) invalid(details);
  const st = await S.getSettings();
  const status = type === 'OUT' && amount >= st.expenseApprovalThreshold ? 'PENDING' : 'RECORDED';
  const [id] = await db('cash_slips').insert({ shift_id: sh.id, type, amount, reason: reason.slice(0, 255), created_by: me.id, status });
  await audit(null, { userId: me.id, action: 'CREATE', entity: 'cash_slip', entityId: id, detail: `${type === 'IN' ? 'Phiếu thu' : 'Phiếu chi'}${status === 'PENDING' ? ' – chờ duyệt' : ''} · ${reason} · ${money(amount)}`, ip });
  const view = await shiftById(db, sh.id);
  emit('shift.updated', view);
  return view;
}

module.exports = {
  myShifts,
  reopenShift,
  createPayment,
  confirmPayment,
  listPayments,
  getInvoice,
  createTakeaway,
  listTakeaway,
  deliverTakeaway,
  cancelTakeaway,
  refundPayment,
  listShifts,
  deleteInvoice,
  deleteInvoicesByRange,
  shiftSummary,
  receiveShift,
  deleteShift,
  deleteShiftsByDate,
  decideSlip,
  currentShift,
  openShift,
  closeShift,
  createSlip,
};