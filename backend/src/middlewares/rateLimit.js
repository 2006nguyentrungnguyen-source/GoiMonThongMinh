const rateLimit = require('express-rate-limit');
const AppError = require('../utils/AppError');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(
      new AppError(429, 'TOO_MANY_REQUESTS', 'Đăng nhập sai quá nhiều lần, thử lại sau 15 phút'),
    ),
});

module.exports = { loginLimiter };
