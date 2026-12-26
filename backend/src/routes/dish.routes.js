const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const dishController = require('../controllers/dish.controller');
const { authenticate, authorize } = require('../middlewares/auth');
const { uploadDishImage } = require('../middlewares/upload');

const router = express.Router();

const staff = [authenticate, authorize('WAITER', 'KITCHEN', 'CASHIER')];
const manager = [authenticate, authorize('MANAGER')];

router.get('/', staff, asyncHandler(dishController.list));
router.post('/', manager, uploadDishImage, asyncHandler(dishController.create));
router.get('/:id', staff, asyncHandler(dishController.detail));
router.put('/:id', manager, uploadDishImage, asyncHandler(dishController.update));
router.delete('/:id', manager, asyncHandler(dishController.remove));

module.exports = router;
