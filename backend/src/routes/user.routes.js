const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const userController = require('../controllers/user.controller');
const { authenticate, authorize } = require('../middlewares/auth');

const router = express.Router();

router.use(authenticate, authorize('MANAGER'));

router.get('/', asyncHandler(userController.list));
router.post('/', asyncHandler(userController.create));
router.get('/:id', asyncHandler(userController.detail));
router.put('/:id', asyncHandler(userController.update));
router.delete('/:id', asyncHandler(userController.remove));
router.patch('/:id/lock', asyncHandler(userController.lock));
router.post('/:id/reset-password', asyncHandler(userController.resetPassword));

module.exports = router;
