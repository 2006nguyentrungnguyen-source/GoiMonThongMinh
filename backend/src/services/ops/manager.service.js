/** Chức năng quản lý: cài đặt, báo cáo, dự báo, hủy món, khách hàng, đánh giá, nhật ký; danh sách món cho nhân viên */
const S = require('./shared');
const { emit } = require('../../realtime/hub');
const { audit } = require('../../utils/audit');
const { forecastSeries } = require('../../utils/forecast');

const { db, fail, invalid, notFound, num, dayKey } = S;

const BANKS = [
  ['970436', 'Vietcombank'], ['970415', 'VietinBank'], ['970418', 'BIDV'], ['970405', 'Agribank'], ['970407', 'Techcombank'],
  ['970422', 'MB Bank'], ['970416', 'ACB'], ['970432', 'VPBank'], ['970423', 'TPBank'], ['970403', 'Sacombank'],
  ['970441', 'VIB'], ['970443', 'SHB'], ['970437', 'HDBank'], ['970448', 'OCB'], ['970426', 'MSB'],
  ['970440', 'SeABank'], ['970431', 'Eximbank'], ['970449', 'LPBank'], ['970428', 'Nam A Bank'], ['970409', 'Bac A Bank'],
];

/* ---------- cài đặt ---------- */
async function getSettings() {
  const st = await S.getSettings();
  const row = await db('restaurant_settings as s').leftJoin('users as u', 'u.id', 's.updated_by').where('s.id', 1).select('u.username').first();
  return { ...st, updatedBy: row?.username || null };
}

const pct = (v) => {
  const n = Number(String(v ?? 0).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : NaN;
};

async function updateSettings(me, body, ip) {
  const details = [];
  const bank = BANKS.find(([bin]) => bin === String(body.bankId));
  if (!bank) details.push({ field: 'bankId', message: 'Chọn ngân hàng.' });
  if (!/^\d{6,19}$/.test(String(body.accountNo || ''))) details.push({ field: 'accountNo', message: 'Số tài khoản gồm 6–19 chữ số.' });
  const accName = S.strip(String(body.accountName || '')).toUpperCase().replace(/\s+/g, ' ').trim();
  if (!/^[A-Z ]{3,50}$/.test(accName)) details.push({ field: 'accountName', message: 'Tên chủ tài khoản 3–50 ký tự, chữ không dấu.' });
  if (!String(body.restaurantName || '').trim()) details.push({ field: 'restaurantName', message: 'Nhập tên nhà hàng.' });
  if (body.phone && !/^[0-9 .+]{8,15}$/.test(body.phone)) details.push({ field: 'phone', message: 'Số điện thoại không hợp lệ.' });
  const fee = pct(body.serviceFeePercent);
  const vat = pct(body.vatPercent);
  if (Number.isNaN(fee)) details.push({ field: 'serviceFeePercent', message: 'Phí phục vụ từ 0 đến 100%.' });
  if (Number.isNaN(vat)) details.push({ field: 'vatPercent', message: 'VAT từ 0 đến 100%.' });
  const threshold = body.expenseApprovalThreshold === undefined ? undefined : Math.round(Number(body.expenseApprovalThreshold));
  if (threshold !== undefined && !(threshold >= 0)) details.push({ field: 'expenseApprovalThreshold', message: 'Ngưỡng duyệt chi không hợp lệ.' });
  if (body.qrImage && (!/^data:image\/(png|jpeg|webp);base64,/.test(body.qrImage) || body.qrImage.length > 900 * 1024)) details.push({ field: 'qrImage', message: 'Ảnh QR phải là PNG/JPG/WEBP và nhỏ hơn khoảng 650KB. Hãy cắt ảnh chỉ còn ô mã QR.' });
  if (details.length) invalid(details);

  await db.transaction(async (trx) => {
    const bankRow = { bank_bin: bank[0], bank_name: bank[1], account_number: String(body.accountNo), account_name: accName, updated_by: me.id };
    const cur = await trx('bank_settings').orderBy('id').first();
    if (cur) await trx('bank_settings').where({ id: cur.id }).update(bankRow);
    else await trx('bank_settings').insert(bankRow);
    const patch = {
      restaurant_name: String(body.restaurantName).trim().slice(0, 150),
      address: String(body.address || '').trim().slice(0, 255) || null,
      phone: String(body.phone || '').trim() || null,
      service_fee_percent: fee,
      vat_percent: vat,
      updated_by: me.id,
    };
    if (body.noFeeTakeaway !== undefined) patch.no_fee_takeaway = !!body.noFeeTakeaway;
    if (threshold !== undefined) patch.expense_approval_threshold = threshold;
    if (body.qrImage !== undefined) patch.qr_image = body.qrImage || null;
    await trx('restaurant_settings').insert({ id: 1, ...patch }).onConflict('id').merge(patch);
  });
  await audit(null, { userId: me.id, action: 'UPDATE', entity: 'settings', detail: `Cập nhật cài đặt: ${bank[1]} ${body.accountNo}, phí phục vụ ${fee}%, VAT ${vat}%`, ip });
  const out = await getSettings();
  emit('settings.updated', { ...out, qrImage: undefined }, { all: true });
  return out;
}

/* ---------- báo cáo ---------- */
function daysBetween(from, to) {
  const out = [];
  for (let t = new Date(`${from}T00:00:00`); dayKey(t) <= to; t.setDate(t.getDate() + 1)) out.push(dayKey(t));
  return out;
}

async function revenueByDay(from, to) {
  const map = Object.fromEntries(daysBetween(from, to).map((d) => [d, { date: d, revenue: 0, dineIn: 0, takeaway: 0, orders: 0, guests: 0 }]));
  const pays = await db('payments as p')
    .join('invoices as i', 'i.id', 'p.invoice_id')
    .where('p.status', 'SUCCESS')
    .whereRaw('DATE(i.paid_at) BETWEEN ? AND ?', [from, to])
    .groupByRaw("DATE_FORMAT(i.paid_at, '%Y-%m-%d'), i.order_type")
    .select(db.raw("DATE_FORMAT(i.paid_at, '%Y-%m-%d') as d"), 'i.order_type')
    .sum({ total: 'p.amount' });
  pays.forEach((r) => {
    const m = map[r.d];
    if (!m) return;
    m.revenue += num(r.total);
    if (r.order_type === 'TAKEAWAY') m.takeaway += num(r.total);
    else m.dineIn += num(r.total);
  });
  const sess = await db('table_sessions')
    .where({ status: 'CLOSED', cancelled: false })
    .whereNull('merged_into')
    .whereRaw('DATE(ended_at) BETWEEN ? AND ?', [from, to])
    .groupByRaw("DATE_FORMAT(ended_at, '%Y-%m-%d')")
    .select(db.raw("DATE_FORMAT(ended_at, '%Y-%m-%d') as d"))
    .count({ n: '*' })
    .sum({ g: 'guest_count' });
  sess.forEach((r) => {
    if (map[r.d]) {
      map[r.d].orders = Number(r.n);
      map[r.d].guests = num(r.g);
    }
  });
  return Object.values(map);
}

function checkRange({ from, to }) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(String(from)) || !re.test(String(to)) || from > to) invalid([{ field: 'from', message: 'Khoảng ngày không hợp lệ (YYYY-MM-DD).' }]);
}

async function summary(params) {
  checkRange(params);
  const { from, to } = params;
  const days = Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 864e5) + 1;
  const pf = new Date(`${from}T00:00:00`);
  pf.setDate(pf.getDate() - days);
  const pt = new Date(`${from}T00:00:00`);
  pt.setDate(pt.getDate() - 1);
  const sum = (rows) => rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, dineIn: a.dineIn + r.dineIn, takeaway: a.takeaway + r.takeaway, orders: a.orders + r.orders, guests: a.guests + r.guests }), { revenue: 0, dineIn: 0, takeaway: 0, orders: 0, guests: 0 });
  const cur = sum(await revenueByDay(from, to));
  const prev = sum(await revenueByDay(dayKey(pf), dayKey(pt)));
  const change = (a, b) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);
  const [rv] = await db('reviews').whereRaw('DATE(created_at) BETWEEN ? AND ?', [from, to]).avg({ a: 'rating' });
  const [{ n: active }] = await db('table_sessions').where({ status: 'OPEN', session_type: 'DINE_IN' }).count({ n: '*' });
  return {
    revenue: cur.revenue,
    dineIn: cur.dineIn,
    takeaway: cur.takeaway,
    bills: cur.orders,
    guests: cur.guests,
    avgBill: cur.orders ? Math.round(cur.revenue / cur.orders) : 0,
    avgRating: rv && rv.a !== null ? Math.round(num(rv.a) * 10) / 10 : null,
    change: { revenue: change(cur.revenue, prev.revenue), bills: change(cur.orders, prev.orders), guests: change(cur.guests, prev.guests) },
    activeTables: Number(active),
  };
}

async function revenue(params) {
  checkRange(params);
  return revenueByDay(params.from, params.to);
}

async function topItems(params) {
  checkRange(params);
  const rows = await db('order_items as i')
    .join('orders as o', 'o.id', 'i.order_id')
    .whereNotIn('o.status', ['REJECTED', 'CANCELLED', 'PENDING', 'AWAITING_PAYMENT'])
    .whereNot('i.status', 'CANCELLED')
    .whereRaw('DATE(o.created_at) BETWEEN ? AND ?', [params.from, params.to])
    .groupBy('i.dish_id', 'i.dish_name')
    .select('i.dish_id', 'i.dish_name')
    .sum({ qty: 'i.quantity' })
    .sum({ rev: db.raw('i.quantity * i.unit_price') })
    .orderBy('qty', 'desc')
    .limit(Math.min(50, Number(params.limit) || 10));
  return rows.map((r) => ({ menuItemId: r.dish_id, name: r.dish_name, quantity: num(r.qty), revenue: num(r.rev) }));
}

async function peakHours(params) {
  checkRange(params);
  const rows = await db('table_sessions')
    .whereNull('merged_into')
    .where({ session_type: 'DINE_IN' })
    .whereRaw('DATE(started_at) BETWEEN ? AND ?', [params.from, params.to])
    .select(db.raw('HOUR(started_at) as h'), db.raw('DAYOFWEEK(started_at) - 1 as dow'))
    .count({ n: '*' })
    .sum({ g: 'guest_count' })
    .groupByRaw('HOUR(started_at), DAYOFWEEK(started_at) - 1');
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, sessions: 0, guests: 0 }));
  const heat = Array.from({ length: 7 }, (_, dow) => ({ dow, hours: Array(24).fill(0) }));
  rows.forEach((r) => {
    hours[r.h].sessions += Number(r.n);
    hours[r.h].guests += num(r.g);
    heat[r.dow].hours[r.h] += Number(r.n);
  });
  return { hours: hours.filter((h) => h.hour >= 9 && h.hour <= 23), heatmap: heat };
}

async function forecast(params) {
  const days = Math.min(30, Number(params.days) || 7);
  const to = new Date();
  to.setDate(to.getDate() - 1);
  const from = new Date(to);
  from.setDate(from.getDate() - 41);
  const history = await revenueByDay(dayKey(from), dayKey(to));
  return {
    method: 'Hồi quy tuyến tính + hệ số mùa vụ theo thứ (khoảng tin cậy 80%)',
    history,
    revenue: forecastSeries(history, days, 'revenue'),
    guests: forecastSeries(history, days, 'guests'),
  };
}

/** Báo cáo hủy món & hoàn tiền */
async function cancellations(params) {
  checkRange(params);
  const { from, to } = params;
  const days = Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 864e5) + 1;
  const pf = new Date(`${from}T00:00:00`);
  pf.setDate(pf.getDate() - days);
  const pt = new Date(`${from}T00:00:00`);
  pt.setDate(pt.getDate() - 1);
  const itemsQ = (f, t) =>
    db('order_items as i')
      .join('orders as o', 'o.id', 'i.order_id')
      .leftJoin('table_sessions as s', 's.id', 'o.table_session_id')
      .leftJoin('tables as tb', 'tb.id', 's.table_id')
      .leftJoin('users as u', 'u.id', 'i.cancelled_by')
      .leftJoin('roles as r', 'r.id', 'u.role_id')
      .where('i.status', 'CANCELLED')
      .whereRaw('DATE(i.updated_at) BETWEEN ? AND ?', [f, t]);
  const items = await itemsQ(from, to).select('i.*', 'o.status as order_status', 's.session_type', 's.pickup_code', 'tb.table_number', 'u.full_name', 'r.code as role_code').orderBy('i.updated_at', 'desc');
  const [{ v: prevValue }] = await itemsQ(dayKey(pf), dayKey(pt)).sum({ v: db.raw('i.quantity * i.unit_price') });
  const [{ n: ordered }] = await db('order_items as i').join('orders as o', 'o.id', 'i.order_id').whereRaw('DATE(o.created_at) BETWEEN ? AND ?', [from, to]).sum({ n: 'i.quantity' });
  const refunds = await db('payments as p')
    .join('invoices as i', 'i.id', 'p.invoice_id')
    .leftJoin('table_sessions as s', 's.id', 'i.table_session_id')
    .leftJoin('tables as tb', 'tb.id', 's.table_id')
    .leftJoin('users as u', 'u.id', 'p.refunded_by')
    .leftJoin('roles as r', 'r.id', 'u.role_id')
    .where('p.status', 'REFUNDED')
    .whereRaw('DATE(p.refunded_at) BETWEEN ? AND ?', [from, to])
    .select('p.*', 'i.code', 's.session_type', 's.pickup_code', 'tb.table_number', 'u.full_name', 'r.code as role_code');
  const label = (r) => (r.full_name ? `${r.full_name} (${S.roleName[r.role_code] || r.role_code})` : 'Khách tự hủy');
  const place = (r) => (r.session_type === 'TAKEAWAY' ? r.pickup_code : r.table_number) || '';
  const rowsI = items.map((i) => ({ id: `i${i.id}`, kind: 'ITEM', at: i.updated_at, name: i.dish_name, quantity: i.quantity, place: place(i), reason: i.cancel_reason || 'Không ghi lý do', by: label(i), value: num(i.unit_price) * i.quantity, afterCooking: !!i.started_at, rejected: i.order_status === 'REJECTED' }));
  const rowsR = refunds.map((p) => ({ id: `p${p.id}`, kind: 'REFUND', at: p.refunded_at, name: `${p.code} · hoàn tiền`, quantity: 1, place: place(p), reason: p.refund_reason || 'Không ghi lý do', by: label(p), value: num(p.amount), afterCooking: false }));
  const group = (key) => {
    const m = {};
    rowsI.forEach((c) => {
      m[c[key]] = m[c[key]] || { key: c[key], count: 0, reasons: {} };
      m[c[key]].count += c.quantity;
      m[c[key]].reasons[c.reason] = (m[c[key]].reasons[c.reason] || 0) + c.quantity;
    });
    return Object.values(m).sort((a, b) => b.count - a.count);
  };
  const qty = rowsI.reduce((a, c) => a + c.quantity, 0);
  const value = rowsI.reduce((a, c) => a + c.value, 0);
  return {
    summary: {
      items: qty,
      pctOfOrdered: num(ordered) ? Math.round((qty / num(ordered)) * 1000) / 10 : 0,
      value,
      change: num(prevValue) ? Math.round(((value - num(prevValue)) / num(prevValue)) * 1000) / 10 : null,
      refunds: rowsR.length,
      refundAmount: rowsR.reduce((a, c) => a + c.value, 0),
      afterCooking: rowsI.filter((c) => c.afterCooking).reduce((a, c) => a + c.quantity, 0),
      rejectedOrders: new Set(items.filter((i) => i.order_status === 'REJECTED').map((i) => i.order_id)).size,
    },
    reasons: group('reason').slice(0, 6).map((r) => ({ reason: r.key, count: r.count })),
    dishes: group('name').slice(0, 5).map((r) => ({ name: r.key, count: r.count, topReason: Object.entries(r.reasons).sort((a, b) => b[1] - a[1])[0][0] })),
    rows: [...rowsI, ...rowsR].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 1000),
  };
}

/* ---------- khách hàng ---------- */
const VISITS = db.raw("(select count(*) from table_sessions s where s.customer_id = c.id and s.status = 'CLOSED' and s.cancelled = 0 and s.merged_into is null) as visit_count");
const SPENT = db.raw(
  "(select coalesce(sum(p.amount), 0) from payments p join invoices i on i.id = p.invoice_id join table_sessions s on s.id = i.table_session_id where s.customer_id = c.id and p.status = 'SUCCESS') as total_spent",
);
const LAST = db.raw("(select max(s.ended_at) from table_sessions s where s.customer_id = c.id and s.status = 'CLOSED' and s.cancelled = 0) as last_visit_at");
const toCustomer = (c) => ({ id: c.id, fullName: c.full_name, phone: c.phone, createdAt: c.created_at, visitCount: Number(c.visit_count), totalSpent: num(c.total_spent), lastVisitAt: c.last_visit_at });

const pageOf = (params) => ({ page: Math.max(1, Number(params.page) || 1), pageSize: Math.min(100, Math.max(1, Number(params.pageSize) || 20)) });
const meta = (page, pageSize, total) => ({ page, pageSize, total, totalPages: Math.ceil(total / pageSize) });

async function listCustomers(params) {
  const { page, pageSize } = pageOf(params);
  const base = db.from(db('customers as c').select('c.*', VISITS, SPENT, LAST).as('x')).where((q) => q.where('x.visit_count', '>', 0).orWhereNotNull('x.last_visit_at'));
  if (params.q) base.where((q) => q.where('x.full_name', 'like', `%${params.q}%`).orWhere('x.phone', 'like', `%${params.q}%`));
  const [{ total }] = await base.clone().count({ total: '*' });
  const order = params.sort === 'totalSpent' ? 'x.total_spent' : params.sort === 'visitCount' ? 'x.visit_count' : 'x.last_visit_at';
  const rows = await base.select('x.*').orderBy(order, 'desc').limit(pageSize).offset((page - 1) * pageSize);
  return { data: rows.map(toCustomer), meta: meta(page, pageSize, Number(total)) };
}

async function customerOrders(id) {
  const c = await db('customers as c').select('c.*', VISITS, SPENT, LAST).where('c.id', Number(id)).first();
  if (!c) notFound('Khách hàng');
  const sessions = await db('table_sessions').where({ customer_id: c.id }).whereNull('merged_into').orderBy('id', 'desc').limit(50);
  const ctx = await S.loadContext(db, sessions);
  return {
    customer: toCustomer(c),
    sessions: sessions.map((s) => {
      const x = ctx.get(s.id);
      return { ...S.summary(x), items: x.orders.flatMap(({ items }) => items.filter((i) => i.status !== 'CANCELLED').map(S.toItem)) };
    }),
  };
}

/* ---------- đánh giá ---------- */
const reviewQuery = () =>
  db('reviews as r')
    .join('table_sessions as s', 's.id', 'r.table_session_id')
    .leftJoin('tables as t', 't.id', 's.table_id')
    .leftJoin('customers as c', 'c.id', 'r.customer_id')
    .select('r.*', 't.table_number', 's.session_type', 's.pickup_code', 's.customer_name', 'c.full_name');
const toReview = (r) => ({ id: r.id, sessionId: r.table_session_id, customerName: r.customer_name || r.full_name || 'Khách', tableName: r.session_type === 'TAKEAWAY' ? r.pickup_code : r.table_number, rating: r.rating, foodRating: r.food_rating ?? r.rating, serviceRating: r.service_rating ?? r.rating, comment: r.comment || '', createdAt: r.created_at });

async function listReviews(params) {
  const { page, pageSize } = pageOf(params);
  const q = reviewQuery();
  if (params.rating) q.where('r.rating', Number(params.rating));
  if (params.q) q.where((w) => w.where('r.comment', 'like', `%${params.q}%`).orWhere('c.full_name', 'like', `%${params.q}%`).orWhere('s.customer_name', 'like', `%${params.q}%`));
  const [{ total }] = await q.clone().clearSelect().count({ total: '*' });
  const rows = await q.orderBy('r.id', 'desc').limit(pageSize).offset((page - 1) * pageSize);
  return { data: rows.map(toReview), meta: meta(page, pageSize, Number(total)) };
}

async function reviewStats() {
  const rows = await db('reviews').select('rating', 'food_rating', 'service_rating', 'created_at');
  const avg = (f) => (rows.length ? Math.round((rows.reduce((a, r) => a + (r[f] ?? r.rating), 0) / rows.length) * 10) / 10 : 0);
  const byWeek = {};
  rows.forEach((r) => {
    const d = new Date(r.created_at);
    d.setDate(d.getDate() - d.getDay());
    const k = dayKey(d);
    byWeek[k] = byWeek[k] || { week: k, sum: 0, count: 0 };
    byWeek[k].sum += r.rating;
    byWeek[k].count += 1;
  });
  return {
    total: rows.length,
    avgRating: avg('rating'),
    avgFood: avg('food_rating'),
    avgService: avg('service_rating'),
    distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: rows.filter((r) => r.rating === star).length })),
    trend: Object.values(byWeek).sort((a, b) => a.week.localeCompare(b.week)).map((w) => ({ week: w.week, avg: Math.round((w.sum / w.count) * 10) / 10, count: w.count })),
  };
}

/* ---------- nhật ký ---------- */
function logQuery(params) {
  const q = db('audit_logs as l').leftJoin('users as u', 'u.id', 'l.user_id');
  if (params.action) q.where('l.action', params.action);
  if (params.username === 'guest') q.whereNull('l.user_id');
  else if (params.username) q.where('u.username', params.username);
  if (params.q) q.where((w) => w.where('l.description', 'like', `%${params.q}%`).orWhere('u.username', 'like', `%${params.q}%`).orWhere('u.full_name', 'like', `%${params.q}%`));
  if (params.from) q.whereRaw('DATE(l.created_at) >= ?', [params.from]);
  if (params.to) q.whereRaw('DATE(l.created_at) <= ?', [params.to]);
  return q;
}

/** Xóa một dòng nhật ký */
async function deleteLog(id) {
  const n = await db('audit_logs').where({ id: Number(id) }).del();
  if (!n) notFound('Dòng nhật ký');
  return { deleted: n };
}

/** Xóa các dòng nhật ký theo ngày (bắt buộc chọn ngày) và bộ lọc đang dùng */
async function deleteLogs(body) {
  const p = body || {};
  const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  if (!isDay(p.from) || !isDay(p.to)) invalid([{ field: 'from', message: 'Chọn ngày cần xóa nhật ký.' }]);
  const ids = (await logQuery(p).select('l.id')).map((r) => r.id);
  let deleted = 0;
  for (let i = 0; i < ids.length; i += 500) deleted += await db('audit_logs').whereIn('id', ids.slice(i, i + 500)).del();
  return { deleted };
}

async function listLogs(params) {
  const { page, pageSize } = pageOf(params);
  const q = logQuery(params);
  const [{ total }] = await q.clone().count({ total: '*' });
  const rows = await q.select('l.*', 'u.username').orderBy('l.id', 'desc').limit(pageSize).offset((page - 1) * pageSize);
  return {
    data: rows.map((l) => ({ id: l.id, userId: l.user_id, username: l.username || 'guest', action: l.action, entity: l.entity_type, entityId: l.entity_id, detail: l.description || '', ip: l.ip || '', createdAt: l.created_at })),
    meta: meta(page, pageSize, Number(total)),
  };
}

/* ---------- món ăn cho nhân viên (phục vụ gọi món hộ, bếp báo hết món) ---------- */
async function menuCategories() {
  const rows = await db('categories as c').select('c.*', db.raw('(select count(*) from dishes d where d.category_id = c.id) as n')).orderBy(['c.sort_order', 'c.id']);
  return rows.map((c) => ({ id: c.id, name: c.name, description: c.description || '', sortOrder: c.sort_order, active: !!c.is_active, itemCount: Number(c.n) }));
}

async function menuItems(params, origin) {
  const q = db('dishes').orderBy('id');
  if (params.categoryId) q.where({ category_id: Number(params.categoryId) });
  if (params.available !== undefined && params.available !== '') q.where({ is_available: String(params.available) === 'true' });
  if (params.q) q.where('name', 'like', `%${params.q}%`);
  return S.menuItemsOut(db, await q, origin);
}

async function menuItem(id, origin) {
  const d = await db('dishes').where({ id: Number(id) }).first();
  if (!d) notFound('Món ăn');
  return (await S.menuItemsOut(db, [d], origin))[0];
}

async function setAvailability(me, id, available, origin, ip) {
  const d = await db('dishes').where({ id: Number(id) }).first();
  if (!d) notFound('Món ăn');
  await db('dishes').where({ id: d.id }).update({ is_available: !!available });
  await audit(null, { userId: me.id, action: 'UPDATE', entity: 'menu_item', entityId: d.id, detail: `${available ? 'Mở bán lại' : 'Báo hết món'}: ${d.name}`, ip });
  const out = await menuItem(d.id, origin);
  emit('menu_item.updated', out, { all: true });
  return out;
}

async function validatePromo(body) {
  const r = await S.promoDiscount(db, body.code, Number(body.amount) || 0);
  if (r.error) fail(422, 'PROMO_INVALID', r.error, [{ field: 'code', message: r.error }]);
  return { promotion: S.promoOut(r.promotion), discount: r.discount };
}

/* ---------- quản lý xóa đơn hàng ---------- */
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/** Danh sách đơn theo ngày cho quản lý, kèm tình trạng thanh toán của phiên */
async function managerOrders(params) {
  const date = isDay(params.date) ? params.date : null;
  const q = db('orders').orderBy('id', 'desc').limit(1000);
  if (date) q.whereRaw('DATE(created_at) = ?', [date]);
  if (params.status) q.whereIn('status', String(params.status).split(','));
  const orders = await q;
  const sids = [...new Set(orders.map((o) => o.table_session_id).filter(Boolean))];
  const sessions = sids.length ? await db('table_sessions').whereIn('id', sids) : [];
  const ctx = await S.loadContext(db, sessions);
  const paidRows = sids.length ? await db('invoices').whereIn('table_session_id', sids).where('status', 'PAID').groupBy('table_session_id').select('table_session_id').count({ n: '*' }) : [];
  const paid = new Map(paidRows.map((r) => [r.table_session_id, Number(r.n)]));
  return orders.map((o) => {
    const c = ctx.get(o.table_session_id);
    return { ...S.toOrder(c, c.orders.find((x) => x.order.id === o.id)), paid: paid.has(o.table_session_id), sessionClosed: c.session.status === 'CLOSED' };
  });
}

/** Xóa hẳn một phiên (bàn / mang về) cùng mọi dữ liệu của nó */
async function purgeSession(trx, sessionId) {
  const s = await trx('table_sessions').where({ id: sessionId }).first();
  if (!s) return [];
  const invIds = (await trx('invoices').where({ table_session_id: sessionId }).select('id')).map((r) => r.id);
  if (invIds.length) {
    await trx('payments').whereIn('invoice_id', invIds).del();
    await trx('order_items').whereIn('invoice_id', invIds).update({ invoice_id: null });
    await trx('invoices').whereIn('id', invIds).del();
  }
  const orderIds = (await trx('orders').where({ table_session_id: sessionId }).select('id')).map((r) => r.id);
  if (orderIds.length) {
    await trx('order_items').whereIn('order_id', orderIds).del();
    await trx('orders').whereIn('id', orderIds).del();
  }
  await trx('service_requests').where({ table_session_id: sessionId }).del();
  await trx('reviews').where({ table_session_id: sessionId }).del();
  const mergedTables = (await trx('session_merged_tables').where({ session_id: sessionId }).select('table_id')).map((r) => r.table_id);
  if (s.status === 'OPEN' && mergedTables.length) await trx('tables').whereIn('id', mergedTables).update({ status: 'EMPTY' });
  await trx('session_merged_tables').where({ session_id: sessionId }).del();
  const merged = await trx('table_sessions').where({ merged_into: sessionId }).select('id');
  for (const m of merged) await purgeSession(trx, m.id);
  await trx('table_sessions').where({ id: sessionId }).del();
  if (s.status === 'OPEN' && s.table_id) await trx('tables').where({ id: s.table_id }).update({ status: 'EMPTY' });
  return orderIds;
}

/**
 * Xóa các đơn. Đơn của phiên đã có hóa đơn: xóa cả phiên (mọi đơn và hóa đơn của phiên đó) để số liệu không lệch.
 * Đơn của phiên chưa có hóa đơn: chỉ xóa đơn đó; phiên mang về / phiên đã đóng không còn đơn nào thì xóa luôn phiên.
 */
async function removeOrders(trx, orderIds, { purgeEmptyOpen = false } = {}) {
  const removed = new Set();
  const orders = await trx('orders').whereIn('id', orderIds);
  for (const o of orders) {
    if (removed.has(o.id)) continue;
    const s = o.table_session_id ? await trx('table_sessions').where({ id: o.table_session_id }).first() : null;
    const hasInvoice = s && (await trx('invoices').where({ table_session_id: s.id }).first());
    if (s && hasInvoice) {
      (await purgeSession(trx, s.id)).forEach((id) => removed.add(id));
      continue;
    }
    await trx('order_items').where({ order_id: o.id }).del();
    await trx('orders').where({ id: o.id }).del();
    removed.add(o.id);
    if (s) {
      const left = await trx('orders').where({ table_session_id: s.id }).first();
      if (!left && (purgeEmptyOpen || s.status === 'CLOSED' || s.session_type === 'TAKEAWAY')) await purgeSession(trx, s.id);
    }
  }
  return [...removed];
}

async function deleteOrder(me, id, ip) {
  const o = await db('orders').where({ id: Number(id) }).first();
  if (!o) notFound('Đơn hàng');
  const removed = await db.transaction((trx) => removeOrders(trx, [o.id]));
  await audit(db, { userId: me.id, action: 'DELETE', entity: 'order', entityId: o.id, detail: `Xóa đơn ${removed.map(S.orderCode).join(', ')}`, ip });
  emit('order.updated', { id: o.id, deleted: true });
  emit('table.updated', { deleted: true });
  return { deleted: removed.length, codes: removed.map(S.orderCode) };
}

async function deleteOrdersByDate(me, body, ip) {
  const date = (body || {}).date;
  if (!isDay(date)) invalid([{ field: 'date', message: 'Chọn ngày cần xóa đơn.' }]);
  const ids = (await db('orders').whereRaw('DATE(created_at) = ?', [date]).select('id')).map((r) => r.id);
  const removed = ids.length ? await db.transaction((trx) => removeOrders(trx, ids, { purgeEmptyOpen: true })) : [];
  await audit(db, { userId: me.id, action: 'DELETE', entity: 'order', detail: `Xóa ${removed.length} đơn của ngày ${date.split('-').reverse().join('/')}`, ip });
  emit('order.updated', { deleted: true });
  emit('table.updated', { deleted: true });
  emit('session.updated', { deleted: true }, { all: true });
  return { deleted: removed.length };
}

/**
 * Xóa một lượt ghé của khách (phiên đã kết thúc) cùng đơn, hóa đơn, thanh toán, yêu cầu và đánh giá của lượt đó.
 * Phiên đang phục vụ không xóa được để khỏi làm hỏng bàn đang có khách.
 */
async function deleteCustomerVisit(me, customerId, sessionId, ip) {
  const c = await db('customers').where({ id: Number(customerId) }).first();
  if (!c) notFound('Khách hàng');
  const s = await db('table_sessions').where({ id: Number(sessionId), customer_id: c.id }).whereNull('merged_into').first();
  if (!s) notFound('Lượt ghé');
  if (s.status !== 'CLOSED') fail(409, 'SESSION_OPEN', 'Khách đang được phục vụ, kết thúc phiên rồi mới xóa lượt này.');
  const info = S.summary((await S.loadContext(db, [s])).get(s.id));
  const orderIds = await db.transaction((trx) => purgeSession(trx, s.id));
  await audit(db, { userId: me.id, action: 'DELETE', entity: 'session', entityId: s.id, detail: `Xóa lượt ghé của ${c.full_name} (${info.tableName}, ${num(info.total).toLocaleString('vi-VN')}đ)`, ip });
  emit('order.updated', { deleted: true });
  emit('payment.completed', { deleted: true });
  emit('session.updated', { deleted: true }, { all: true });
  return { deleted: 1, orders: orderIds.length };
}

module.exports = {
  BANKS,
  managerOrders,
  deleteOrder,
  deleteOrdersByDate,
  deleteCustomerVisit,
  deleteLog,
  deleteLogs,
  getSettings,
  updateSettings,
  summary,
  revenue,
  topItems,
  peakHours,
  forecast,
  cancellations,
  listCustomers,
  customerOrders,
  listReviews,
  reviewStats,
  listLogs,
  menuCategories,
  menuItems,
  menuItem,
  setAvailability,
  validatePromo,
};