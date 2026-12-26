const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const promotionController = require('../controllers/promotion.controller');
const { authenticate, authorize } = require('../middlewares/auth');

const router = express.Router();

const manager = [authenticate, authorize('MANAGER')];

router.get('/', manager, asyncHandler(promotionController.list));
router.post('/', manager, asyncHandler(promotionController.create));
router.get('/:id', manager, asyncHandler(promotionController.detail));
router.put('/:id', manager, asyncHandler(promotionController.update));
router.delete('/:id', manager, asyncHandler(promotionController.remove));

module.exports = router;
