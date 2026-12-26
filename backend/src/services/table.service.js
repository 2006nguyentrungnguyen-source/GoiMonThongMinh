const crypto = require('crypto');
const QRCode = require('qrcode');
const db = require('../db/knex');
const config = require('../config');
const AppError = require('../utils/AppError');

const qrUrl = (token) => `${config.appUrl}/t/${token}`;

function toTable(t) {
  return {
    id: t.id,
    table_number: t.table_number,
    area: t.area,
    seats: t.seats,
    qr_token: t.qr_token,
    qr_url: qrUrl(t.qr_token),
    status: t.status,
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}

async function list({ q, status, page, limit }) {
  const query = db('tables');
  if (q) query.where('table_number', 'like', `%${q}%`);
  if (status) query.where({ status });

  const [{ total }] = await query.clone().count({ total: '*' });
  const rows = await query
    .select('*')
    .orderBy('id')
    .limit(limit)
    .offset((page - 1) * limit);
  return { rows: rows.map(toTable), total: Number(total) };
}

async function findById(id) {
  const table = await db('tables').where({ id }).first();
  if (!table) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bàn');
  return table;
}

async function getById(id) {
  return toTable(await findById(id));
}

async function assertNumberFree(tableNumber, exceptId) {
  const query = db('tables').where({ table_number: tableNumber });
  if (exceptId) query.whereNot({ id: exceptId });
  if (await query.first()) {
    throw new AppError(409, 'TABLE_NUMBER_EXISTS', 'Số bàn đã tồn tại', [
      { field: 'table_number', message: 'Số bàn đã tồn tại' },
    ]);
  }
}

/** input: { table_number, area?, seats? } (chấp nhận cả chuỗi số bàn như trước) */
const asInput = (input) => (typeof input === 'string' ? { table_number: input } : input);
const extra = (input) => ({
  ...(input.area !== undefined ? { area: input.area } : {}),
  ...(input.seats !== undefined ? { seats: input.seats } : {}),
});

async function create(raw) {
  const input = asInput(raw);
  await assertNumberFree(input.table_number);
  const [id] = await db('tables').insert({
    table_number: input.table_number,
    ...extra(input),
    qr_token: crypto.randomBytes(16).toString('hex'),
  });
  return getById(id);
}

async function update(id, raw) {
  const input = asInput(raw);
  await findById(id);
  await assertNumberFree(input.table_number, id);
  await db('tables')
    .where({ id })
    .update({ table_number: input.table_number, ...extra(input) });
  return getById(id);
}

async function remove(id) {
  const table = await findById(id);
  const openSession = await db('table_sessions').where({ table_id: id, status: 'OPEN' }).first();
  if (table.status !== 'EMPTY' || openSession) {
    throw new AppError(409, 'TABLE_IN_USE', 'Bàn đang có khách, không thể xóa');
  }
  if (await db('table_sessions').where({ table_id: id }).first()) {
    throw new AppError(409, 'TABLE_HAS_HISTORY', 'Bàn đã có lịch sử phiên, không thể xóa');
  }
  await db('tables').where({ id }).del();
}

async function getQr(id) {
  const table = await findById(id);
  const url = qrUrl(table.qr_token);
  return {
    table_number: table.table_number,
    qr_url: url,
    qr_image: await QRCode.toDataURL(url, { width: 400, margin: 2 }),
  };
}

async function regenerateQr(id) {
  await findById(id);
  await db('tables')
    .where({ id })
    .update({ qr_token: crypto.randomBytes(16).toString('hex') });
  return getById(id);
}

module.exports = { list, getById, create, update, remove, getQr, regenerateQr };
