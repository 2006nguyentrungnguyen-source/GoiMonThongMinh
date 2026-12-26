const db = require('../db/knex');
const { ok } = require('../utils/response');

async function check(_req, res) {
  await db.raw('SELECT 1');
  return ok(res, { status: 'ok', database: 'connected', time: new Date().toISOString() });
}

module.exports = { check };
