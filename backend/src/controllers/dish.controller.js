const dishService = require('../services/dish.service');
const AppError = require('../utils/AppError');
const { ok, paged } = require('../utils/response');
const { auditReq } = require('../utils/audit');

const TAGS = ['VEGETARIAN', 'SPICY'];
const MAX_MONEY = 999999999999;

function validate(details) {
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);
}

function parseId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1)
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy món ăn');
  return id;
}

function toInt(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
  return NaN;
}

function toBool(value) {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}

function parseTagIds(body) {
  const raw = body.tag_ids ?? body['tag_ids[]'];
  if (raw === undefined) return undefined;
  let items = raw;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (text === '') items = [];
    else if (text.startsWith('[')) {
      try {
        items = JSON.parse(text);
      } catch {
        return null;
      }
    } else items = text.split(',');
  }
  if (!Array.isArray(items)) items = [items];
  const ids = items.map(toInt);
  if (ids.some((id) => !Number.isInteger(id) || id < 1)) return null;
  return [...new Set(ids)];
}

function parseInput(body) {
  const b = body || {};
  const details = [];

  const name = typeof b.name === 'string' ? b.name.trim() : '';
  if (!name || name.length > 150) {
    details.push({ field: 'name', message: 'Tên món bắt buộc, tối đa 150 ký tự' });
  }

  const price = toInt(b.price);
  if (!Number.isInteger(price) || price < 0 || price > MAX_MONEY) {
    details.push({ field: 'price', message: 'Giá là số nguyên ≥ 0 (VNĐ)' });
  }

  const categoryId = toInt(b.category_id);
  if (!Number.isInteger(categoryId) || categoryId < 1) {
    details.push({ field: 'category_id', message: 'Vui lòng chọn danh mục' });
  }

  let description;
  if (b.description !== undefined && b.description !== null) {
    if (typeof b.description !== 'string' || b.description.trim().length > 1000) {
      details.push({ field: 'description', message: 'Mô tả tối đa 1000 ký tự' });
    } else {
      description = b.description.trim() || null;
    }
  }

  const tagIds = parseTagIds(b);
  if (tagIds === null) details.push({ field: 'tag_ids', message: 'Danh sách nhãn không hợp lệ' });

  let isAvailable;
  if (b.is_available !== undefined && b.is_available !== '') {
    isAvailable = toBool(b.is_available);
    if (isAvailable === undefined) {
      details.push({ field: 'is_available', message: 'is_available phải là true hoặc false' });
    }
  }

  let ingredients;
  const rawIng = b.ingredients ?? b['ingredients[]'];
  if (rawIng !== undefined) {
    let list = rawIng;
    if (typeof rawIng === 'string') {
      const text = rawIng.trim();
      if (text.startsWith('[')) {
        try {
          list = JSON.parse(text);
        } catch {
          list = null;
        }
      } else list = text ? text.split(',') : [];
    }
    if (!Array.isArray(list)) list = list === null ? null : [list];
    if (!list || list.some((x) => typeof x !== 'string')) {
      details.push({ field: 'ingredients', message: 'Thành phần không hợp lệ' });
    } else {
      ingredients = list.map((x) => x.trim()).filter(Boolean);
      if (ingredients.length > 20 || ingredients.some((x) => x.length > 50)) {
        details.push({ field: 'ingredients', message: 'Tối đa 20 thành phần, mỗi thành phần tối đa 50 ký tự' });
      }
    }
  }

  let prepMinutes;
  if (b.prep_minutes !== undefined && b.prep_minutes !== '') {
    prepMinutes = toInt(b.prep_minutes);
    if (!Number.isInteger(prepMinutes) || prepMinutes < 1 || prepMinutes > 120) {
      details.push({ field: 'prep_minutes', message: 'Thời gian chế biến từ 1 đến 120 phút' });
    }
  }

  let isSignature;
  if (b.is_signature !== undefined && b.is_signature !== '') {
    isSignature = toBool(b.is_signature);
    if (isSignature === undefined) details.push({ field: 'is_signature', message: 'is_signature phải là true hoặc false' });
  }

  validate(details);
  return {
    ingredients,
    prep_minutes: prepMinutes,
    is_signature: isSignature,
    name,
    price,
    category_id: categoryId,
    description,
    tag_ids: tagIds,
    is_available: isAvailable,
  };
}

exports.list = async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const { q, category_id: categoryId, tag, is_available: isAvailable } = req.query;

  const details = [];
  if (categoryId !== undefined && !(toInt(categoryId) >= 1)) {
    details.push({ field: 'category_id', message: 'category_id không hợp lệ' });
  }
  if (tag !== undefined && !TAGS.includes(tag)) {
    details.push({ field: 'tag', message: 'tag phải là VEGETARIAN hoặc SPICY' });
  }
  if (isAvailable !== undefined && toBool(isAvailable) === undefined) {
    details.push({ field: 'is_available', message: 'is_available phải là true hoặc false' });
  }
  validate(details);

  const { rows, total } = await dishService.list({
    q: typeof q === 'string' ? q.trim() : undefined,
    categoryId: categoryId === undefined ? undefined : toInt(categoryId),
    tag,
    isAvailable: isAvailable === undefined ? undefined : toBool(isAvailable),
    page,
    limit,
  });
  paged(res, rows, { page, limit, total });
};

exports.detail = async (req, res) => {
  ok(res, await dishService.getById(parseId(req)));
};

exports.create = async (req, res) => {
  const imageUrl = dishService.imageUrlOf(req.file);
  try {
    const dish = await dishService.create(parseInput(req.body), imageUrl);
    await auditReq(req, 'CREATE', 'menu_item', dish.id, `Thêm món ${dish.name}`);
    ok(res, dish, 201);
  } catch (err) {
    await dishService.removeImageFile(imageUrl);
    throw err;
  }
};

exports.update = async (req, res) => {
  const imageUrl = dishService.imageUrlOf(req.file);
  try {
    const id = parseId(req);
    const dish = await dishService.update(id, parseInput(req.body), imageUrl, req.user.id);
    await auditReq(req, 'UPDATE', 'menu_item', id, `Cập nhật món ${dish.name}`);
    ok(res, dish);
  } catch (err) {
    await dishService.removeImageFile(imageUrl);
    throw err;
  }
};

exports.remove = async (req, res) => {
  const id = parseId(req);
  const dish = await dishService.getById(id);
  await dishService.remove(id);
  await auditReq(req, 'DELETE', 'menu_item', id, `Xóa món ${dish.name}`);
  ok(res, null);
};

exports.tags = async (req, res) => {
  ok(res, await dishService.listTags());
};
