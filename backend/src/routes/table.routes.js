const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const tableController = require('../controllers/table.controller');
const { authenticate, authorize } = require('../middlewares/auth');

const router = express.Router();

const manager = [authenticate, authorize('MANAGER')];

router.get('/', manager, asyncHandler(tableController.list));
router.post('/', manager, asyncHandler(tableController.create));
router.get('/:id', manager, asyncHandler(tableController.detail));
router.put('/:id', manager, asyncHandler(tableController.update));
router.delete('/:id', manager, asyncHandler(tableController.remove));
router.get('/:id/qr', manager, asyncHandler(tableController.qr));
router.post('/:id/regenerate-qr', manager, asyncHandler(tableController.regenerateQr));

module.exports = router;
