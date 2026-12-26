const { isStrongPassword, PASSWORD_MSG } = require('./user.controller');
const authService = require('../services/auth.service');
const AppError = require('../utils/AppError');
const { ok } = require('../utils/response');
const { audit, auditReq, ipOf } = require('../utils/audit');

exports.login = async (req, res) => {
  const { username, password } = req.body || {};
  const details = [];
  if (typeof username !== 'string' || !username.trim()) {
    details.push({ field: 'username', message: 'Vui lòng nhập tên đăng nhập' });
  }
  if (typeof password !== 'string' || !password) {
    details.push({ field: 'password', message: 'Vui lòng nhập mật khẩu' });
  }
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);

  const result = await authService.login(username.trim(), password);
  await audit(null, { userId: result.user.id, action: 'LOGIN', entity: 'auth', detail: 'Đăng nhập hệ thống', ip: ipOf(req) });
  ok(res, result);
};

exports.logout = async (req, res) => {
  await authService.logout(req.user.id);
  await auditReq(req, 'LOGOUT', 'auth', null, 'Đăng xuất');
  ok(res, null);
};

exports.changePassword = async (req, res) => {
  const {
    old_password: oldPassword,
    new_password: newPassword,
    confirm_password: confirmPassword,
  } = req.body || {};
  const details = [];
  if (typeof oldPassword !== 'string' || !oldPassword) {
    details.push({ field: 'old_password', message: 'Vui lòng nhập mật khẩu cũ' });
  }
  if (!isStrongPassword(newPassword)) {
    details.push({ field: 'new_password', message: PASSWORD_MSG });
  } else if (newPassword !== confirmPassword) {
    details.push({ field: 'confirm_password', message: 'Nhập lại mật khẩu không khớp' });
  }
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);

  await authService.changePassword(req.user, oldPassword, newPassword);
  ok(res, null);
};

/** Tự sửa họ tên, số điện thoại, email (dùng được cho cả tài khoản Quản lý cố định) */
exports.updateProfile = async (req, res) => {
  const b = req.body || {};
  const details = [];
  if (typeof b.full_name !== 'string' || !b.full_name.trim() || b.full_name.trim().length > 100) {
    details.push({ field: 'full_name', message: 'Họ tên bắt buộc, tối đa 100 ký tự' });
  }
  if (b.phone && !/^0\d{9}$/.test(b.phone)) details.push({ field: 'phone', message: 'Số điện thoại gồm 10 số, bắt đầu bằng 0' });
  if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) details.push({ field: 'email', message: 'Email không hợp lệ' });
  if (details.length) throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', details);
  ok(res, await authService.updateProfile(req.user.id, { full_name: b.full_name.trim(), phone: b.phone || null, email: b.email || null }));
};

exports.me = async (req, res) => {
  ok(res, authService.toUser(req.user));
};
