const categoryService = require('../services/category.service');
const AppError = require('../utils/AppError');
const { ok, paged } = require('../utils/response');
const { auditReq } = require('../utils/audit');

function parseId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy danh mục');
  }
  return id;
}

function parseName(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 100) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
      { field: 'name', message: 'Tên danh mục bắt buộc, tối đa 100 ký tự' },
    ]);
  }
  return name;
}

/** Tên bắt buộc; mô tả, thứ tự hiển thị, ẩn/hiện là tùy chọn */
function parseInput(raw) {
  const body = raw || {};
  const name = parseName(body);
  const details = [];
  const input = { name };
  if (body.description !== undefined && body.description !== null) {
    if (typeof body.description !== 'string' || body.description.trim().length > 255) {
      details.push({ field: 'description', message: 'Mô tả tối đa 255 ký tự' });
    } else input.description = body.description.trim();
  }
  if (body.sort_order !== undefined && body.sort_order !== null && body.sort_order !== '') {
    const n = Number(body.sort_order);
    if (!Number.isInteger(n) || n < 0 || n > 100000) {
      details.push({ field: 'sort_order', message: 'Thứ tự hiển thị là số nguyên ≥ 0' });
    } else input.sort_order = n;
  }
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== 'boolean') {
      details.push({ field: 'is_active', message: 'is_active phải là true hoặc false' });
    } else input.is_active = body.is_active;
  }
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);
  return input;
}

exports.list = async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const { q } = req.query;

  const { rows, total } = await categoryService.list({
    q: typeof q === 'string' ? q.trim() : undefined,
    page,
    limit,
  });
  paged(res, rows, { page, limit, total });
};

exports.detail = async (req, res) => {
  ok(res, await categoryService.getById(parseId(req)));
};

exports.create = async (req, res) => {
  const category = await categoryService.create(parseInput(req.body));
  await auditReq(req, 'CREATE', 'category', category.id, `Tạo danh mục ${category.name}`);
  ok(res, category, 201);
};

exports.update = async (req, res) => {
  const id = parseId(req);
  const category = await categoryService.update(id, parseInput(req.body));
  await auditReq(req, 'UPDATE', 'category', id, `Cập nhật danh mục ${category.name}`);
  ok(res, category);
};

exports.remove = async (req, res) => {
  const id = parseId(req);
  const category = await categoryService.getById(id);
  await categoryService.remove(id);
  await auditReq(req, 'DELETE', 'category', id, `Xóa danh mục ${category.name}`);
  ok(res, null);
};
