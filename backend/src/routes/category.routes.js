const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const categoryController = require('../controllers/category.controller');
const { authenticate, authorize } = require('../middlewares/auth');

const router = express.Router();

router.use(authenticate, authorize('MANAGER'));

router.get('/', asyncHandler(categoryController.list));
router.post('/', asyncHandler(categoryController.create));
router.get('/:id', asyncHandler(categoryController.detail));
router.put('/:id', asyncHandler(categoryController.update));
router.delete('/:id', asyncHandler(categoryController.remove));

module.exports = router;
