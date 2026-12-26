const AppError = require('../utils/AppError');

module.exports = (req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', `Không tìm thấy ${req.method} ${req.originalUrl}`));
};
