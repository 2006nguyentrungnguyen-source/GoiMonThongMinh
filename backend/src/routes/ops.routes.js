/**
 * API nghiệp vụ phục vụ / bếp / thu ngân / khách và các chức năng quản lý còn lại.
 * Đường dẫn và dữ liệu theo đúng hợp đồng frontend đang dùng (docs/api/openapi.yaml, frontend/src/mock/server.js).
 * Quản lý (MANAGER) luôn được phép gọi mọi API.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const asyncHandler = require('../utils/asyncHandler');
const c = require('../controllers/ops.controller');
const { authenticate, authorize } = require('../middlewares/auth');

const router = express.Router();
const h = asyncHandler;

const anyStaff = [authenticate];
const waiter = [authenticate, authorize('WAITER')];
const kitchen = [authenticate, authorize('KITCHEN')];
const cashier = [authenticate, authorize('CASHIER')];
const manager = [authenticate, authorize('MANAGER')];
const as = (...roles) => [authenticate, authorize(...roles)];

/* ---------- phục vụ & bếp ---------- */
router.get('/tables/board', anyStaff, h(c.tableBoard));
router.post('/tables/merge', waiter, h(c.mergeTables));
router.post('/tables/split', waiter, h(c.splitTable));

router.get('/sessions', anyStaff, h(c.listSessions));
router.post('/sessions', waiter, h(c.openSession));
router.get('/sessions/:id', anyStaff, h(c.getSession));
router.get('/sessions/:id/bill', as('CASHIER', 'WAITER'), h(c.getBill));
router.post('/sessions/:id/close', cashier, h(c.closeSession));

router.get('/orders', anyStaff, h(c.listOrders));
router.post('/orders', waiter, h(c.staffOrder));
router.post('/orders/:id/confirm', waiter, h(c.confirmOrder));
router.post('/orders/:id/reject', waiter, h(c.rejectOrder));
router.post('/order-items/:id/cancel', as('WAITER', 'KITCHEN'), h(c.cancelItem));
router.patch('/order-items/:id/status', as('KITCHEN', 'WAITER'), h(c.setItemStatus));
router.get('/kitchen/items', as('KITCHEN', 'WAITER'), h(c.kitchenItems));

router.get('/requests', anyStaff, h(c.listRequests));
router.post('/requests/:id/resolve', as('WAITER', 'CASHIER'), h(c.resolveRequest));

router.get('/menu-categories', anyStaff, h(c.menuCategories));
router.get('/menu-items', anyStaff, h(c.menuItems));
router.get('/menu-items/:id', anyStaff, h(c.menuItem));
router.patch('/menu-items/:id/availability', kitchen, h(c.setAvailability));

/* ---------- thu ngân ---------- */
router.post('/promotions/validate', as('CASHIER', 'WAITER'), h(c.validatePromo));
router.post('/payments', cashier, h(c.createPayment));
router.get('/payments', cashier, h(c.listPayments));
router.post('/payments/:id/confirm', cashier, h(c.confirmPayment));
router.post('/payments/:id/refund', cashier, h(c.refundPayment));
router.post('/payments/delete-by-date', cashier, h(c.deleteInvoicesByRange));
router.delete('/payments/:id', cashier, h(c.deleteInvoice));
router.get('/invoices/:id', cashier, h(c.getInvoice));

router.post('/takeaway-orders', as('CASHIER', 'WAITER'), h(c.createTakeaway));
router.get('/takeaway-orders', as('CASHIER', 'WAITER'), h(c.listTakeaway));
router.post('/takeaway-orders/:id/deliver', as('CASHIER', 'WAITER'), h(c.deliverTakeaway));
router.post('/takeaway-orders/:id/cancel', cashier, h(c.cancelTakeaway));

router.get('/shifts/current', cashier, h(c.currentShift));
router.post('/shifts/open', cashier, h(c.openShift));
router.post('/shifts/current/close', cashier, h(c.closeShift));
router.get('/shifts/mine', cashier, h(c.myShifts));
router.post('/shifts/:id/reopen', cashier, h(c.reopenShift));
router.post('/cash-slips', cashier, h(c.createSlip));

/* ---------- quản lý ---------- */
router.get('/shifts', manager, h(c.listShifts));
router.get('/shifts/summary', manager, h(c.shiftSummary));
router.post('/shifts/:id/receive', manager, h(c.receiveShift));
router.post('/shifts/delete-by-date', manager, h(c.deleteShiftsByDate));
router.delete('/shifts/:id', manager, h(c.deleteShift));
router.post('/cash-slips/:id/approve', manager, h(c.approveSlip));
router.post('/cash-slips/:id/reject', manager, h(c.rejectSlip));

router.get('/settings', anyStaff, h(c.getSettings));
router.put('/settings', manager, h(c.updateSettings));

router.get('/reports/summary', manager, h(c.reportSummary));
router.get('/reports/revenue', manager, h(c.reportRevenue));
router.get('/reports/top-items', manager, h(c.reportTopItems));
router.get('/reports/peak-hours', manager, h(c.reportPeakHours));
router.get('/reports/forecast', manager, h(c.reportForecast));
router.get('/reports/cancellations', manager, h(c.reportCancellations));

router.get('/customers', manager, h(c.listCustomers));
router.get('/customers/:id/orders', manager, h(c.customerOrders));
router.delete('/customers/:id/visits/:sessionId', manager, h(c.deleteCustomerVisit));
router.get('/reviews', manager, h(c.listReviews));
router.get('/reviews/stats', manager, h(c.reviewStats));
router.get('/manager/orders', manager, h(c.managerOrders));
router.post('/manager/orders/delete-by-date', manager, h(c.deleteOrdersByDate));
router.delete('/manager/orders/:id', manager, h(c.deleteOrder));
router.get('/activity-logs', manager, h(c.listLogs));
router.post('/activity-logs/delete', manager, h(c.deleteLogs));
router.delete('/activity-logs/:id', manager, h(c.deleteLog));

/* ---------- khách (quét QR) ---------- */
const guestLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { success: false, error: { code: 'RATE_LIMITED', message: 'Bạn thao tác quá nhiều lần. Thử lại sau ít phút.' } } });

router.get('/public/tables/:token', h(c.publicTable));
router.post('/public/sessions', guestLimiter, h(c.publicOpenSession));
router.get('/public/sessions/current', h(c.publicSession));
router.get('/public/menu', h(c.publicMenu));
router.get('/public/recommendations/best-sellers', h(c.publicBestSellers));
router.get('/public/recommendations/frequently-together', h(c.publicTogether));
router.post('/public/orders', guestLimiter, h(c.publicOrder));
router.get('/public/orders', h(c.publicOrders));
router.post('/public/orders/:id/cancel', h(c.publicCancelOrder));
router.post('/public/order-items/:id/cancel', h(c.publicCancelItem));
router.post('/public/requests', guestLimiter, h(c.publicRequest));
router.get('/public/requests', h(c.publicRequests));
router.post('/public/requests/:id/cancel', h(c.publicCancelRequest));
router.post('/public/reviews', h(c.publicReview));

module.exports = router;