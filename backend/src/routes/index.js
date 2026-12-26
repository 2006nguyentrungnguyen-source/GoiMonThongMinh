const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const healthController = require('../controllers/health.controller');
const userController = require('../controllers/user.controller');
const dishController = require('../controllers/dish.controller');
const { authenticate, authorize } = require('../middlewares/auth');

const router = express.Router();

router.get('/health', asyncHandler(healthController.check));
// API nghiệp vụ + chức năng quản lý bổ sung (gắn trước để /tables/board, /promotions/validate không bị nhầm là /:id)
router.use('/', require('./ops.routes'));
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./user.routes'));
router.use('/categories', require('./category.routes'));
router.use('/tables', require('./table.routes'));
router.use('/promotions', require('./promotion.routes'));
router.use('/dishes', require('./dish.routes'));
router.use('/guest', require('./guest.routes'));
router.get(
  '/tags',
  authenticate,
  authorize('WAITER', 'KITCHEN', 'CASHIER'),
  asyncHandler(dishController.tags),
);
router.get('/roles', authenticate, authorize('MANAGER'), asyncHandler(userController.roles));

module.exports = router;
