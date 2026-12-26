const jwt = require('jsonwebtoken');
const config = require('../config');
const AppError = require('../utils/AppError');
const { findUser } = require('../services/auth.service');
const { findSession } = require('../services/guest.service');

async function authenticate(req, _res, next) {
  const [type, token] = (req.headers.authorization || '').split(' ');
  if (type !== 'Bearer' || !token) throw new AppError(401, 'UNAUTHORIZED', 'Chưa đăng nhập');

  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret);
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ hoặc đã hết hạn');
  }
  if (payload.typ !== 'staff') throw new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ');

  const user = await findUser({ 'u.id': Number(payload.sub) });
  if (!user || user.token_version !== payload.tv) {
    throw new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập đã hết hiệu lực');
  }
  if (user.is_locked) throw new AppError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa');

  req.user = user;
  next();
}

async function authenticateGuest(req, _res, next) {
  const [type, token] = (req.headers.authorization || '').split(' ');
  if (type !== 'Bearer' || !token) throw new AppError(401, 'UNAUTHORIZED', 'Chưa vào phiên bàn');

  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret);
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ hoặc đã hết hạn');
  }
  if (payload.typ !== 'guest') throw new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ');

  const session = await findSession(Number(payload.sub));
  if (!session) throw new AppError(401, 'UNAUTHORIZED', 'Phiên bàn không tồn tại');
  if (session.status !== 'OPEN') {
    throw new AppError(401, 'SESSION_CLOSED', 'Phiên bàn đã kết thúc, vui lòng quét lại mã QR');
  }

  req.guest = { token, session, customerId: payload.cid };
  next();
}

function authorize(...roles) {
  return (req, _res, next) => {
    if (req.user.role_code === 'MANAGER' || roles.includes(req.user.role_code)) return next();
    next(new AppError(403, 'FORBIDDEN', 'Không đủ quyền'));
  };
}

module.exports = { authenticate, authenticateGuest, authorize };
