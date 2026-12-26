const jwt = require('jsonwebtoken');
const db = require('../db/knex');
const config = require('../config');
const AppError = require('../utils/AppError');

const QR_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

async function findTable(qrToken) {
  const table = QR_TOKEN_PATTERN.test(qrToken)
    ? await db('tables').where({ qr_token: qrToken }).first()
    : null;
  if (!table) throw new AppError(404, 'NOT_FOUND', 'Mã QR không hợp lệ');
  return table;
}

function findSession(id) {
  return db('table_sessions').where({ id }).first();
}

function signToken(session, customerId) {
  return jwt.sign({ sub: String(session.id), cid: customerId, typ: 'guest' }, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
}

function toGuestSession(token, session, table, customer) {
  return {
    session_token: token,
    session_id: session.id,
    table: { table_number: table.table_number, status: table.status },
    customer: { id: customer.id, full_name: customer.full_name, phone: customer.phone },
    started_at: session.started_at,
  };
}

async function getTable(qrToken) {
  const table = await findTable(qrToken);
  return { table_number: table.table_number, status: table.status };
}

async function saveCustomer(trx, fullName, phone) {
  await trx('customers')
    .insert({ full_name: fullName, phone })
    .onConflict('phone')
    .merge({ full_name: fullName });
  return trx('customers').where({ phone }).first();
}

async function join({ qrToken, fullName, phone }) {
  const found = await findTable(qrToken);

  return db.transaction(async (trx) => {
    const table = await trx('tables').where({ id: found.id }).forUpdate().first();
    if (!table) throw new AppError(404, 'NOT_FOUND', 'Mã QR không hợp lệ');

    const customer = await saveCustomer(trx, fullName, phone);
    let session = await trx('table_sessions')
      .where({ table_id: table.id, status: 'OPEN' })
      .orderBy('id', 'desc')
      .first();

    if (!session) {
      const [id] = await trx('table_sessions').insert({
        table_id: table.id,
        customer_id: customer.id,
      });
      await trx('tables').where({ id: table.id }).update({ status: 'OCCUPIED' });
      table.status = 'OCCUPIED';
      session = await trx('table_sessions').where({ id }).first();
    } else if (!session.customer_id) {
      await trx('table_sessions').where({ id: session.id }).update({ customer_id: customer.id });
    }

    return toGuestSession(signToken(session, customer.id), session, table, customer);
  });
}

async function current({ token, session, customerId }) {
  const table = await db('tables').where({ id: session.table_id }).first();
  const customer = await db('customers').where({ id: customerId }).first();
  if (!table || !customer) throw new AppError(401, 'UNAUTHORIZED', 'Phiên bàn không hợp lệ');
  return toGuestSession(token, session, table, customer);
}

module.exports = { findSession, getTable, join, current };
