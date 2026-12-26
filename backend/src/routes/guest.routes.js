const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const guestController = require('../controllers/guest.controller');
const { authenticateGuest } = require('../middlewares/auth');

const router = express.Router();

router.get('/tables/:qr_token', asyncHandler(guestController.table));
router.post('/sessions', asyncHandler(guestController.join));
router.get('/session', authenticateGuest, asyncHandler(guestController.current));
router.get('/categories', authenticateGuest, asyncHandler(guestController.categories));
router.get('/menu', authenticateGuest, asyncHandler(guestController.menu));
router.post('/orders', authenticateGuest, asyncHandler(guestController.createOrder));

module.exports = router;
