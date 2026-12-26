const tableService = require('../services/table.service');
const AppError = require('../utils/AppError');
const { ok, paged } = require('../utils/response');
const { auditReq } = require('../utils/audit');

const STATUSES = ['EMPTY', 'OCCUPIED', 'WAITING_PAYMENT'];

function parseId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bàn');
  return id;
}

function parseNumber(body) {
  const tableNumber = typeof body?.table_number === 'string' ? body.table_number.trim() : '';
  if (!tableNumber || tableNumber.length > 20) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
      { field: 'table_number', message: 'Số bàn bắt buộc, tối đa 20 ký tự' },
    ]);
  }
  return tableNumber;
}

/** Số bàn bắt buộc; khu vực và số chỗ là tùy chọn */
function parseInput(raw) {
  const body = raw || {};
  const input = { table_number: parseNumber(body) };
  const details = [];
  if (body.area !== undefined && body.area !== null) {
    if (typeof body.area !== 'string' || !body.area.trim() || body.area.trim().length > 50) {
      details.push({ field: 'area', message: 'Khu vực bắt buộc, tối đa 50 ký tự' });
    } else input.area = body.area.trim();
  }
  if (body.seats !== undefined && body.seats !== null) {
    const n = Number(body.seats);
    if (!Number.isInteger(n) || n < 1 || n > 30) details.push({ field: 'seats', message: 'Số chỗ từ 1 đến 30' });
    else input.seats = n;
  }
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);
  return input;
}

exports.list = async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const { q, status } = req.query;

  if (status && !STATUSES.includes(status)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
      { field: 'status', message: 'Trạng thái phải là EMPTY, OCCUPIED hoặc WAITING_PAYMENT' },
    ]);
  }

  const { rows, total } = await tableService.list({
    q: typeof q === 'string' ? q.trim() : undefined,
    status,
    page,
    limit,
  });
  paged(res, rows, { page, limit, total });
};

exports.detail = async (req, res) => {
  ok(res, await tableService.getById(parseId(req)));
};

exports.create = async (req, res) => {
  const table = await tableService.create(parseInput(req.body));
  await auditReq(req, 'CREATE', 'table', table.id, `Thêm bàn ${table.table_number} (${table.area})`);
  ok(res, table, 201);
};

exports.update = async (req, res) => {
  const id = parseId(req);
  const table = await tableService.update(id, parseInput(req.body));
  await auditReq(req, 'UPDATE', 'table', id, `Cập nhật bàn ${table.table_number}`);
  ok(res, table);
};

exports.remove = async (req, res) => {
  const id = parseId(req);
  const table = await tableService.getById(id);
  await tableService.remove(id);
  await auditReq(req, 'DELETE', 'table', id, `Xóa bàn ${table.table_number}`);
  ok(res, null);
};

exports.qr = async (req, res) => {
  ok(res, await tableService.getQr(parseId(req)));
};

exports.regenerateQr = async (req, res) => {
  const table = await tableService.regenerateQr(parseId(req));
  await auditReq(req, 'UPDATE', 'table', table.id, `Tạo lại mã QR bàn ${table.table_number}`);
  ok(res, table);
};
