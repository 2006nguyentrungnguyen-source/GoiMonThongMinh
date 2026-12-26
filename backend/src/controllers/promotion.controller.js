const promotionService = require('../services/promotion.service');
const AppError = require('../utils/AppError');
const { ok, paged } = require('../utils/response');
const { auditReq } = require('../utils/audit');

const TYPES = ['PERCENT', 'AMOUNT'];
const STATES = ['ACTIVE', 'UPCOMING', 'EXPIRED'];
const MAX_MONEY = 999999999999;

function validate(details) {
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);
}

function parseId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy khuyến mãi');
  }
  return id;
}

function isInt(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function parseDate(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseInput(body) {
  const b = body || {};
  const details = [];

  const code = typeof b.code === 'string' ? b.code.trim() : '';
  if (!/^[A-Za-z0-9_-]{3,30}$/.test(code)) {
    details.push({ field: 'code', message: 'Mã gồm 3–30 ký tự: chữ không dấu, số, dấu - hoặc _' });
  }

  let description = null;
  if (b.description !== undefined && b.description !== null) {
    if (typeof b.description !== 'string' || b.description.trim().length > 255) {
      details.push({ field: 'description', message: 'Mô tả tối đa 255 ký tự' });
    } else {
      description = b.description.trim() || null;
    }
  }

  if (!TYPES.includes(b.discount_type)) {
    details.push({ field: 'discount_type', message: 'Loại giảm phải là PERCENT hoặc AMOUNT' });
  }
  const maxValue = b.discount_type === 'PERCENT' ? 100 : MAX_MONEY;
  if (!isInt(b.discount_value, 1, maxValue)) {
    details.push({
      field: 'discount_value',
      message:
        b.discount_type === 'PERCENT'
          ? 'Mức giảm là số nguyên từ 1 đến 100 (%)'
          : 'Mức giảm là số nguyên dương (VNĐ)',
    });
  }

  let maxDiscount = null;
  if (b.max_discount !== undefined && b.max_discount !== null) {
    if (!isInt(b.max_discount, 1, MAX_MONEY)) {
      details.push({ field: 'max_discount', message: 'Giảm tối đa phải là số nguyên dương' });
    } else {
      maxDiscount = b.max_discount;
    }
  }

  let minOrder = 0;
  if (b.min_order_amount !== undefined && b.min_order_amount !== null) {
    if (!isInt(b.min_order_amount, 0, MAX_MONEY)) {
      details.push({
        field: 'min_order_amount',
        message: 'Hóa đơn tối thiểu phải là số nguyên ≥ 0',
      });
    } else {
      minOrder = b.min_order_amount;
    }
  }

  let usageLimit;
  if (b.usage_limit !== undefined) {
    if (b.usage_limit === null || b.usage_limit === '') usageLimit = null;
    else if (!isInt(Number(b.usage_limit), 1, 1000000)) {
      details.push({ field: 'usage_limit', message: 'Giới hạn lượt dùng là số nguyên dương' });
    } else usageLimit = Number(b.usage_limit);
  }

  const startAt = parseDate(b.start_at);
  const endAt = parseDate(b.end_at);
  if (!startAt) details.push({ field: 'start_at', message: 'Ngày bắt đầu không hợp lệ' });
  if (!endAt) details.push({ field: 'end_at', message: 'Ngày kết thúc không hợp lệ' });
  if (startAt && endAt && endAt <= startAt) {
    details.push({ field: 'end_at', message: 'Ngày kết thúc phải sau ngày bắt đầu' });
  }

  let isActive;
  if (b.is_active !== undefined) {
    if (typeof b.is_active !== 'boolean') {
      details.push({ field: 'is_active', message: 'is_active phải là true hoặc false' });
    } else {
      isActive = b.is_active;
    }
  }

  validate(details);
  return {
    code,
    description,
    discount_type: b.discount_type,
    discount_value: b.discount_value,
    max_discount: maxDiscount,
    min_order_amount: minOrder,
    usage_limit: usageLimit,
    start_at: startAt,
    end_at: endAt,
    is_active: isActive,
  };
}

exports.list = async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const { q, state } = req.query;

  if (state && !STATES.includes(state)) {
    validate([{ field: 'state', message: 'state phải là ACTIVE, UPCOMING hoặc EXPIRED' }]);
  }

  const { rows, total } = await promotionService.list({
    q: typeof q === 'string' ? q.trim() : undefined,
    state,
    page,
    limit,
  });
  paged(res, rows, { page, limit, total });
};

exports.detail = async (req, res) => {
  ok(res, await promotionService.getById(parseId(req)));
};

exports.create = async (req, res) => {
  const promo = await promotionService.create(parseInput(req.body));
  await auditReq(req, 'CREATE', 'promotion', promo.id, `Tạo mã ${promo.code}`);
  ok(res, promo, 201);
};

exports.update = async (req, res) => {
  const id = parseId(req);
  const promo = await promotionService.update(id, parseInput(req.body));
  await auditReq(req, 'UPDATE', 'promotion', id, `Cập nhật mã ${promo.code}`);
  ok(res, promo);
};

exports.remove = async (req, res) => {
  const id = parseId(req);
  const promo = await promotionService.getById(id);
  await promotionService.remove(id);
  await auditReq(req, 'DELETE', 'promotion', id, `Xóa mã ${promo.code}`);
  ok(res, null);
};
