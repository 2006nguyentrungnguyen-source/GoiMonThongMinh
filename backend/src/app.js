const express = require('express');
const cors = require('cors');
const config = require('./config');
const routes = require('./routes');
const notFound = require('./middlewares/notFound');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

app.use(cors({ origin: config.corsOrigin }));
app.use('/api/v1/settings', express.json({ limit: '5mb' })); // riêng Cài đặt: có ảnh mã QR
app.use(express.json({ limit: '1mb' }));
app.set('trust proxy', 'loopback');

app.use('/uploads', express.static(config.uploadsDir));
// API trả dữ liệu thay đổi liên tục: cấm trình duyệt lưu đệm (tránh dùng lại kết quả "phiên đã kết thúc" cũ)
app.use('/api/v1', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api/v1', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
