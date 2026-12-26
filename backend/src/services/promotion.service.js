const db = require('../db/knex');
const AppError = require('../utils/AppError');

const USED_COUNT = db.raw(
  "(select count(distinct i.table_session_id) from invoices i where i.promotion_id = p.id and i.status = 'PAID') as used_count",
);

function toPromotion(p) {
  return {
    id: p.id,
    code: p.code,
    description: p.description,
    discount_type: p.discount_type,
    discount_value: Number(p.discount_value),
    max_discount: p.max_discount === null ? null : Number(p.max_discount),
    min_order_amount: Number(p.min_order_amount),
    usage_limit: p.usage_limit === null || p.usage_limit === undefined ? null : Number(p.usage_limit),
    start_at: p.start_at,
    end_at: p.end_at,
    is_active: !!p.is_active,
    used_count: Number(p.used_count),
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

async function list({ q, state, page, limit }) {
  const query = db('promotions as p');
  if (q) query.where('p.code', 'like', `%${q}%`);

  const now = new Date();
  if (state === 'ACTIVE') {
    query.where('p.is_active', true).where('p.start_at', '<=', now).where('p.end_at', '>=', now);
  } else if (state === 'UPCOMING') {
    query.where('p.start_at', '>', now);
  } else if (state === 'EXPIRED') {
    query.where('p.end_at', '<', now);
  }

  const [{ total }] = await query.clone().count({ total: '*' });
  const rows = await query
    .select('p.*', USED_COUNT)
    .orderBy('p.id', 'desc')
    .limit(limit)
    .offset((page - 1) * limit);
  return { rows: rows.map(toPromotion), total: Number(total) };
}

async function findById(id) {
  const promotion = await db('promotions as p').select('p.*', USED_COUNT).where('p.id', id).first();
  if (!promotion) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy khuyến mãi');
  return promotion;
}

async function getById(id) {
  return toPromotion(await findById(id));
}

async function assertCodeFree(code, exceptId) {
  const query = db('promotions').where({ code });
  if (exceptId) query.whereNot({ id: exceptId });
  if (await query.first()) {
    throw new AppError(409, 'PROMOTION_CODE_EXISTS', 'Mã khuyến mãi đã tồn tại', [
      { field: 'code', message: 'Mã khuyến mãi đã tồn tại' },
    ]);
  }
}

function toRow(input) {
  return {
    code: input.code,
    description: input.description,
    discount_type: input.discount_type,
    discount_value: input.discount_value,
    max_discount: input.discount_type === 'PERCENT' ? input.max_discount : null,
    min_order_amount: input.min_order_amount,
    ...(input.usage_limit !== undefined ? { usage_limit: input.usage_limit } : {}),
    start_at: input.start_at,
    end_at: input.end_at,
  };
}

async function create(input) {
  await assertCodeFree(input.code);
  const [id] = await db('promotions').insert({
    ...toRow(input),
    is_active: input.is_active ?? true,
  });
  return getById(id);
}

async function update(id, input) {
  const current = await findById(id);
  await assertCodeFree(input.code, id);
  await db('promotions')
    .where({ id })
    .update({ ...toRow(input), is_active: input.is_active ?? !!current.is_active });
  return getById(id);
}

async function remove(id) {
  await findById(id);
  if (await db('invoices').where({ promotion_id: id }).first()) {
    throw new AppError(
      409,
      'PROMOTION_USED',
      'Mã đã được áp dụng cho hóa đơn, hãy tắt mã thay vì xóa',
    );
  }
  await db('promotions').where({ id }).del();
}

module.exports = { list, getById, create, update, remove };
