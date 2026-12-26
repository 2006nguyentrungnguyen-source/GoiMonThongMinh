const guestService = require('../services/guest.service');
const dishService = require('../services/dish.service');
const categoryService = require('../services/category.service');
const orderService = require('../services/order.service');
const AppError = require('../utils/AppError');
const { ok } = require('../utils/response');

const TAGS = ['VEGETARIAN', 'SPICY'];

exports.table = async (req, res) => {
  ok(res, await guestService.getTable(req.params.qr_token));
};

exports.join = async (req, res) => {
  const body = req.body || {};
  const details = [];
  const qrToken = typeof body.qr_token === 'string' ? body.qr_token.trim() : '';
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';

  if (!qrToken) details.push({ field: 'qr_token', message: 'Thiếu mã QR' });
  if (!fullName || fullName.length > 100) {
    details.push({ field: 'full_name', message: 'Họ tên bắt buộc, tối đa 100 ký tự' });
  }
  if (!/^0\d{9}$/.test(phone)) {
    details.push({ field: 'phone', message: 'Số điện thoại gồm 10 số, bắt đầu bằng 0' });
  }
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);

  ok(res, await guestService.join({ qrToken, fullName, phone }), 201);
};

exports.current = async (req, res) => {
  ok(res, await guestService.current(req.guest));
};

exports.categories = async (_req, res) => {
  ok(res, await categoryService.listAll());
};

exports.menu = async (req, res) => {
  const { q, category_id: categoryId, tag } = req.query;
  const details = [];
  if (categoryId !== undefined && !/^[1-9]\d*$/.test(String(categoryId))) {
    details.push({ field: 'category_id', message: 'category_id không hợp lệ' });
  }
  if (tag !== undefined && !TAGS.includes(tag)) {
    details.push({ field: 'tag', message: 'tag phải là VEGETARIAN hoặc SPICY' });
  }
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);

  ok(
    res,
    await dishService.menu({
      q: typeof q === 'string' ? q.trim() : undefined,
      categoryId: categoryId === undefined ? undefined : Number(categoryId),
      tag,
    }),
  );
};

function parseOrderItems(body) {
  const items = body && body.items;
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
      { field: 'items', message: 'Giỏ hàng đang trống' },
    ]);
  }

  const details = [];
  const lines = items.map((raw, i) => {
    const item = raw && typeof raw === 'object' ? raw : {};
    if (!Number.isInteger(item.dish_id) || item.dish_id < 1) {
      details.push({ field: `items[${i}].dish_id`, message: 'Món không hợp lệ' });
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      details.push({ field: `items[${i}].quantity`, message: 'Số lượng từ 1 đến 99' });
    }
    let note = null;
    if (item.note !== undefined && item.note !== null) {
      if (typeof item.note !== 'string' || item.note.trim().length > 255) {
        details.push({ field: `items[${i}].note`, message: 'Ghi chú tối đa 255 ký tự' });
      } else {
        note = item.note.trim() || null;
      }
    }
    return { dish_id: item.dish_id, quantity: item.quantity, note };
  });
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);
  return lines;
}

exports.createOrder = async (req, res) => {
  ok(res, await orderService.createGuestOrder(req.guest, parseOrderItems(req.body)), 201);
};
