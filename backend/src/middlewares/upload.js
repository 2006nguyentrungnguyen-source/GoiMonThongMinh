const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const config = require('../config');
const AppError = require('../utils/AppError');

const DISH_DIR = path.join(config.uploadsDir, 'dishes');
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
const EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

fs.mkdirSync(DISH_DIR, { recursive: true });

const dishImage = multer({
  storage: multer.diskStorage({
    destination: DISH_DIR,
    filename: (req, file, cb) => {
      cb(
        null,
        `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${EXTENSIONS[file.mimetype]}`,
      );
    },
  }),
  limits: { fileSize: MAX_IMAGE_SIZE, files: 1 },
  fileFilter: (req, file, cb) => {
    if (EXTENSIONS[file.mimetype]) return cb(null, true);
    return cb(
      new AppError(
        400,
        'VALIDATION_ERROR',
        'Dữ liệu không hợp lệ',
        imageError('Ảnh phải là JPG, PNG hoặc WEBP'),
      ),
    );
  },
}).single('image');

function imageError(message) {
  return [{ field: 'image', message }];
}

function uploadDishImage(req, res, next) {
  dishImage(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Ảnh tối đa 2MB' : 'Tệp ảnh không hợp lệ';
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', imageError(message)),
      );
    }
    return next(err);
  });
}

module.exports = { uploadDishImage };
