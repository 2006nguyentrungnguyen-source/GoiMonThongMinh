const db = require('../db/knex');
const AppError = require('../utils/AppError');

const DISH_COUNT = db.raw(
  '(select count(*) from dishes d where d.category_id = c.id) as dish_count',
);

function toCategory(c) {
  return {
    id: c.id,
    name: c.name,
    description: c.description || '',
    sort_order: c.sort_order,
    is_active: !!c.is_active,
    dish_count: Number(c.dish_count),
    created_at: c.created_at,
    updated_at: c.updated_at,
  };
}

async function list({ q, page, limit }) {
  const query = db('categories as c');
  if (q) query.where('c.name', 'like', `%${q}%`);

  const [{ total }] = await query.clone().count({ total: '*' });
  const rows = await query
    .select('c.*', DISH_COUNT)
    .orderBy([{ column: 'c.sort_order' }, { column: 'c.id' }])
    .limit(limit)
    .offset((page - 1) * limit);
  return { rows: rows.map(toCategory), total: Number(total) };
}

async function listAll() {
  const rows = await db('categories as c').select('c.*', DISH_COUNT).orderBy(['c.sort_order', 'c.id']);
  return rows.map(toCategory);
}

async function getById(id) {
  const category = await db('categories as c').select('c.*', DISH_COUNT).where('c.id', id).first();
  if (!category) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy danh mục');
  return toCategory(category);
}

async function assertNameFree(name, exceptId) {
  const query = db('categories').where({ name });
  if (exceptId) query.whereNot({ id: exceptId });
  if (await query.first()) {
    throw new AppError(409, 'CATEGORY_NAME_EXISTS', 'Tên danh mục đã tồn tại', [
      { field: 'name', message: 'Tên danh mục đã tồn tại' },
    ]);
  }
}

/** input: { name, description?, sort_order?, is_active? } (chấp nhận cả chuỗi tên như trước) */
const asInput = (input) => (typeof input === 'string' ? { name: input } : input);

function extraFields(input) {
  const data = {};
  if (input.description !== undefined) data.description = input.description || null;
  if (input.sort_order !== undefined) data.sort_order = input.sort_order;
  if (input.is_active !== undefined) data.is_active = input.is_active;
  return data;
}

async function create(raw) {
  const input = asInput(raw);
  await assertNameFree(input.name);
  const data = { name: input.name, ...extraFields(input) };
  if (data.sort_order === undefined) {
    const [{ max }] = await db('categories').max({ max: 'sort_order' });
    data.sort_order = (Number(max) || 0) + 1;
  }
  const [id] = await db('categories').insert(data);
  return getById(id);
}

async function update(id, raw) {
  const input = asInput(raw);
  await getById(id);
  await assertNameFree(input.name, id);
  await db('categories')
    .where({ id })
    .update({ name: input.name, ...extraFields(input) });
  return getById(id);
}

async function remove(id) {
  const category = await getById(id);
  if (category.dish_count > 0) {
    throw new AppError(
      409,
      'CATEGORY_HAS_DISHES',
      `Danh mục còn ${category.dish_count} món, hãy chuyển hoặc xóa món trước`,
    );
  }
  await db('categories').where({ id }).del();
}

module.exports = { list, listAll, getById, create, update, remove };
