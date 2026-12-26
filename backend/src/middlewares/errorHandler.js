const config = require('../config');

const DB_ERRORS = {
  ER_DUP_ENTRY: { status: 409, code: 'CONFLICT', message: 'Dữ liệu đã tồn tại, vui lòng tải lại' },
  ER_ROW_IS_REFERENCED_2: { status: 409, code: 'CONFLICT', message: 'Dữ liệu đang được sử dụng' },
  ER_NO_REFERENCED_ROW_2: {
    status: 400,
    code: 'BAD_REQUEST',
    message: 'Dữ liệu liên quan không tồn tại',
  },
};

const BODY_ERRORS = {
  'entity.parse.failed': {
    status: 400,
    code: 'BAD_REQUEST',
    message: 'Dữ liệu gửi lên không phải JSON hợp lệ',
  },
  'entity.too.large': {
    status: 413,
    code: 'PAYLOAD_TOO_LARGE',
    message: 'Dữ liệu gửi lên quá lớn',
  },
};

module.exports = (err, _req, res, _next) => {
  const known = DB_ERRORS[err.code] || BODY_ERRORS[err.type];
  const status = known ? known.status : err.status || 500;
  if (status >= 500) console.error(err);

  const error = known
    ? { code: known.code, message: known.message }
    : {
        code: status < 500 ? err.code || 'BAD_REQUEST' : 'INTERNAL_ERROR',
        message: status < 500 ? err.message : 'Lỗi hệ thống',
      };
  if (err.details) error.details = err.details;
  if (status >= 500 && config.env === 'development') error.stack = err.stack;

  res.status(status).json({ success: false, error });
};
