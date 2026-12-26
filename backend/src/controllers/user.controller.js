const userService = require('../services/user.service');
const { toUser } = require('../services/auth.service');
const AppError = require('../utils/AppError');
const { ok, paged } = require('../utils/response');
const { auditReq } = require('../utils/audit');

const STAFF_ROLES = ['WAITER', 'KITCHEN', 'CASHIER'];
const ALL_ROLES = [...STAFF_ROLES, 'MANAGER'];

function isText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function validate(details) {
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);
}

function parseId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1)
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản');
  return id;
}

function checkProfile(body, details) {
  if (!isText(body.full_name) || body.full_name.trim().length > 100) {
    details.push({ field: 'full_name', message: 'Họ tên bắt buộc, tối đa 100 ký tự' });
  }
  if (
    body.phone !== undefined &&
    body.phone !== null &&
    body.phone !== '' &&
    !/^0\d{9}$/.test(body.phone)
  ) {
    details.push({ field: 'phone', message: 'Số điện thoại gồm 10 số, bắt đầu bằng 0' });
  }
  if (body.email !== undefined && body.email !== null && body.email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
    details.push({ field: 'email', message: 'Email không hợp lệ' });
  }
  if (!STAFF_ROLES.includes(body.role_code)) {
    details.push({ field: 'role_code', message: 'Vai trò phải là WAITER, KITCHEN hoặc CASHIER' });
  }
}

// mật khẩu: chữ cái đầu viết hoa, >= 6 ký tự, có số, có ký tự đặc biệt
const isStrongPassword = (v) => typeof v === 'string' && v.length >= 6 && /^[A-Z]/.test(v) && /\d/.test(v) && /[^A-Za-z0-9]/.test(v);
const PASSWORD_MSG = 'Mật khẩu viết hoa chữ cái đầu, tối thiểu 6 ký tự, có số và ký tự đặc biệt (VD: Smart@1)';

function checkPassword(value, field, details) {
  if (!isStrongPassword(value)) details.push({ field, message: PASSWORD_MSG });
}

exports.list = async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const { q, role, is_locked: isLocked } = req.query;

  const details = [];
  if (role && !ALL_ROLES.includes(role)) {
    details.push({ field: 'role', message: 'Vai trò không hợp lệ' });
  }
  if (isLocked !== undefined && !['true', 'false'].includes(isLocked)) {
    details.push({ field: 'is_locked', message: 'is_locked phải là true hoặc false' });
  }
  validate(details);

  const { rows, total } = await userService.list({
    q: typeof q === 'string' ? q.trim() : undefined,
    role,
    isLocked: isLocked === undefined ? undefined : isLocked === 'true',
    page,
    limit,
  });
  paged(res, rows, { page, limit, total });
};

exports.detail = async (req, res) => {
  ok(res, toUser(await userService.getById(parseId(req))));
};

exports.create = async (req, res) => {
  const body = req.body || {};
  const details = [];
  // tên đăng nhập: nhập tùy ý, tối đa 50 ký tự
  if (!isText(body.username) || body.username.trim().length > 50) {
    details.push({ field: 'username', message: 'Nhập tên đăng nhập (tối đa 50 ký tự)' });
  }
  checkPassword(body.password, 'password', details);
  checkProfile(body, details);
  validate(details);

  const user = await userService.create({
    username: body.username.trim(),
    password: body.password,
    full_name: body.full_name.trim(),
    phone: body.phone,
    email: body.email,
    role_code: body.role_code,
  });
  await auditReq(req, 'CREATE', 'user', user.id, `Tạo tài khoản ${user.username} (${user.role.name})`);
  ok(res, user, 201);
};

exports.update = async (req, res) => {
  const id = parseId(req);
  const body = req.body || {};
  const details = [];
  checkProfile(body, details);
  validate(details);

  const user = await userService.update(id, {
    full_name: body.full_name.trim(),
    phone: body.phone,
    email: body.email,
    role_code: body.role_code,
  });
  await auditReq(req, 'UPDATE', 'user', id, `Cập nhật tài khoản ${user.username}`);
  ok(res, user);
};

exports.remove = async (req, res) => {
  const id = parseId(req);
  const user = await userService.getById(id);
  await userService.remove(id);
  await auditReq(req, 'DELETE', 'user', id, `Xóa tài khoản ${user.username}`);
  ok(res, null);
};

exports.lock = async (req, res) => {
  const id = parseId(req);
  const { is_locked: isLocked } = req.body || {};
  if (typeof isLocked !== 'boolean') {
    validate([{ field: 'is_locked', message: 'is_locked phải là true hoặc false' }]);
  }
  ok(res, await userService.setLocked(id, isLocked, req.user.id));
};

exports.resetPassword = async (req, res) => {
  const id = parseId(req);
  const { new_password: newPassword } = req.body || {};
  const details = [];
  checkPassword(newPassword, 'new_password', details);
  validate(details);

  await userService.resetPassword(id, newPassword);
  await auditReq(req, 'UPDATE', 'user', id, 'Đặt lại mật khẩu tạm thời');
  ok(res, null);
};

exports.roles = async (_req, res) => {
  ok(res, await userService.listRoles());
};

exports.isStrongPassword = isStrongPassword;
exports.PASSWORD_MSG = PASSWORD_MSG;
