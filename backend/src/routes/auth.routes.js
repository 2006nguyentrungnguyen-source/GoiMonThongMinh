const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middlewares/auth');
const { loginLimiter } = require('../middlewares/rateLimit');

const router = express.Router();

router.post('/login', loginLimiter, asyncHandler(authController.login));
router.post('/logout', authenticate, asyncHandler(authController.logout));
router.get('/me', authenticate, asyncHandler(authController.me));
router.put('/change-password', authenticate, asyncHandler(authController.changePassword));
router.put('/profile', authenticate, asyncHandler(authController.updateProfile));

module.exports = router;
