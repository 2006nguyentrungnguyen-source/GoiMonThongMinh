const fs = require('fs/promises');
const path = require('path');
const db = require('../db/knex');
const config = require('../config');
const AppError = require('../utils/AppError');

const IMAGE_PREFIX = '/uploads/dishes/';

function imageUrlOf(file) {
  return file ? `${IMAGE_PREFIX}${file.filename}` : undefined;
}

async function removeImageFile(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith(IMAGE_PREFIX)) return;
  const file = path.join(config.uploadsDir, 'dishes', path.basename(imageUrl));
  await fs.unlink(file).catch(() => {});
}

function toDish(d, tags) {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    ingredients: d.ingredients ? d.ingredients.split(',').map((x) => x.trim()).filter(Boolean) : [],
    prep_minutes: d.prep_minutes,
    is_signature: !!d.is_signature,
    price: Number(d.price),
    image_url: d.image_url,
    is_available: !!d.is_available,
    category: { id: d.category_id, name: d.category_name },
    tags,
    created_at: d.created_at,
    updated_at: d.updated_at,
  };
}

function baseQuery() {
  return db('dishes as d').join('categories as c', 'c.id', 'd.category_id');
}

async function withTags(rows) {
  const ids = rows.map((r) => r.id);
  const tagRows = ids.length
    ? await db('dish_tags as dt')
        .join('tags as t', 't.id', 'dt.tag_id')
        .whereIn('dt.dish_id', ids)
        .select('dt.dish_id', 't.id', 't.code', 't.name')
        .orderBy('t.id')
    : [];
  const byDish = new Map();
  for (const t of tagRows) {
    if (!byDish.has(t.dish_id)) byDish.set(t.dish_id, []);
    byDish.get(t.dish_id).push({ id: t.id, code: t.code, name: t.name });
  }
  return rows.map((r) => toDish(r, byDish.get(r.id) || []));
}

function filtered({ q, categoryId, tag, isAvailable }) {
  const query = baseQuery();
  if (q) query.where('d.name', 'like', `%${q}%`);
  if (categoryId) query.where('d.category_id', categoryId);
  if (isAvailable !== undefined) query.where('d.is_available', isAvailable);
  if (tag) {
    query.whereExists(
      db('dish_tags as dt')
        .join('tags as t', 't.id', 'dt.tag_id')
        .whereRaw('dt.dish_id = d.id')
        .where('t.code', tag),
    );
  }
  return query;
}

async function list({ q, categoryId, tag, isAvailable, page, limit }) {
  const query = filtered({ q, categoryId, tag, isAvailable });

  const [{ total }] = await query.clone().count({ total: '*' });
  const rows = await query
    .select('d.*', 'c.name as category_name')
    .orderBy('d.id')
    .limit(limit)
    .offset((page - 1) * limit);
  return { rows: await withTags(rows), total: Number(total) };
}

async function menu({ q, categoryId, tag }) {
  const rows = await filtered({ q, categoryId, tag })
    .select('d.*', 'c.name as category_name')
    .orderBy(['d.category_id', 'd.id']);
  return withTags(rows);
}

async function findRow(id) {
  const row = await baseQuery().select('d.*', 'c.name as category_name').where('d.id', id).first();
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy món ăn');
  return row;
}

async function getById(id) {
  const [dish] = await withTags([await findRow(id)]);
  return dish;
}

async function assertRefs({ category_id: categoryId, tag_ids: tagIds }) {
  if (!(await db('categories').where({ id: categoryId }).first())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
      { field: 'category_id', message: 'Danh mục không tồn tại' },
    ]);
  }
  if (tagIds && tagIds.length) {
    const [{ found }] = await db('tags').whereIn('id', tagIds).count({ found: '*' });
    if (Number(found) !== tagIds.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
        { field: 'tag_ids', message: 'Nhãn không tồn tại' },
      ]);
    }
  }
}

async function setTags(trx, dishId, tagIds) {
  await trx('dish_tags').where({ dish_id: dishId }).del();
  if (tagIds.length) {
    await trx('dish_tags').insert(tagIds.map((tagId) => ({ dish_id: dishId, tag_id: tagId })));
  }
}

/** Trường tùy chọn: thành phần chính, thời gian chế biến, nhãn Đặc biệt */
function optional(input) {
  const data = {};
  if (input.ingredients !== undefined) data.ingredients = input.ingredients.length ? input.ingredients.join(', ') : null;
  if (input.prep_minutes !== undefined) data.prep_minutes = input.prep_minutes;
  if (input.is_signature !== undefined) data.is_signature = input.is_signature;
  return data;
}

async function create(input, imageUrl) {
  await assertRefs(input);
  const id = await db.transaction(async (trx) => {
    const [dishId] = await trx('dishes').insert({
      category_id: input.category_id,
      name: input.name,
      description: input.description ?? null,
      price: input.price,
      image_url: imageUrl ?? null,
      is_available: input.is_available ?? true,
      ...optional(input),
    });
    await setTags(trx, dishId, input.tag_ids || []);
    return dishId;
  });
  return getById(id);
}

async function update(id, input, imageUrl, actorId) {
  const current = await findRow(id);
  await assertRefs(input);

  const data = { category_id: input.category_id, name: input.name, price: input.price };
  if (input.description !== undefined) data.description = input.description;
  if (input.is_available !== undefined) data.is_available = input.is_available;
  Object.assign(data, optional(input));
  if (imageUrl) data.image_url = imageUrl;

  await db.transaction(async (trx) => {
    await trx('dishes').where({ id }).update(data);
    if (input.tag_ids !== undefined) await setTags(trx, id, input.tag_ids);
    if (Number(current.price) !== input.price) {
      await trx('audit_logs').insert({
        user_id: actorId,
        action: 'CHANGE_PRICE',
        entity_type: 'dish',
        entity_id: id,
        description: `Đổi giá món ${input.name} từ ${Number(current.price)} sang ${input.price}`,
      });
    }
  });

  if (imageUrl) await removeImageFile(current.image_url);
  return getById(id);
}

async function remove(id) {
  const current = await findRow(id);
  await db('dishes').where({ id }).del();
  await removeImageFile(current.image_url);
}

function listTags() {
  return db('tags').select('id', 'code', 'name').orderBy('id');
}

module.exports = {
  list,
  menu,
  getById,
  create,
  update,
  remove,
  listTags,
  imageUrlOf,
  removeImageFile,
};
