const staff = require('../services/ops/staff.service');
const cashier = require('../services/ops/cashier.service');
const guest = require('../services/ops/public.service');
const manager = require('../services/ops/manager.service');
const { ok } = require('../utils/response');
const { ipOf } = require('../utils/audit');

const originOf = (req) => `${req.protocol}://${req.get('host')}`;
const body = (req) => req.body || {};
const pagedOut = (res, r) => res.json({ success: true, data: r.data, meta: r.meta });

module.exports = {
  /* phục vụ & bếp */
  tableBoard: async (req, res) => ok(res, await staff.tableBoard(req.query)),
  mergeTables: async (req, res) => ok(res, await staff.mergeTables(req.user, body(req), ipOf(req))),
  splitTable: async (req, res) => ok(res, await staff.splitTable(req.user, body(req), ipOf(req))),
  listSessions: async (req, res) => ok(res, await staff.listSessions(req.query)),
  getSession: async (req, res) => ok(res, await staff.getSession(req.params.id)),
  openSession: async (req, res) => ok(res, await staff.openSession(req.user, body(req), ipOf(req)), 201),
  getBill: async (req, res) => ok(res, await staff.getBill(req.params.id, req.query.promoCode)),
  closeSession: async (req, res) => ok(res, await staff.closeSession(req.user, req.params.id, ipOf(req))),
  listOrders: async (req, res) => ok(res, await staff.listOrders(req.query)),
  managerOrders: async (req, res) => ok(res, await manager.managerOrders(req.query)),
  deleteOrder: async (req, res) => ok(res, await manager.deleteOrder(req.user, req.params.id, ipOf(req))),
  deleteOrdersByDate: async (req, res) => ok(res, await manager.deleteOrdersByDate(req.user, body(req), ipOf(req))),
  staffOrder: async (req, res) => ok(res, await staff.staffOrder(req.user, body(req), ipOf(req)), 201),
  confirmOrder: async (req, res) => ok(res, await staff.confirmOrder(req.user, req.params.id, ipOf(req))),
  rejectOrder: async (req, res) => ok(res, await staff.rejectOrder(req.user, req.params.id, body(req).reason, ipOf(req))),
  cancelItem: async (req, res) => ok(res, await staff.cancelItem(req.user, req.params.id, body(req).reason, ipOf(req))),
  setItemStatus: async (req, res) => ok(res, await staff.setItemStatus(req.user, req.params.id, body(req).status)),
  kitchenItems: async (req, res) => ok(res, await staff.kitchenItems(req.query)),
  listRequests: async (req, res) => ok(res, await staff.listRequests(req.query)),
  resolveRequest: async (req, res) => ok(res, await staff.resolveRequest(req.user, req.params.id, ipOf(req))),

  /* thu ngân */
  createPayment: async (req, res) => ok(res, await cashier.createPayment(req.user, body(req)), 201),
  confirmPayment: async (req, res) => ok(res, await cashier.confirmPayment(req.user, req.params.id, ipOf(req), req.body)),
  listPayments: async (req, res) => ok(res, await cashier.listPayments(req.query)),
  refundPayment: async (req, res) => ok(res, await cashier.refundPayment(req.user, req.params.id, body(req), ipOf(req))),
  getInvoice: async (req, res) => ok(res, await cashier.getInvoice(req.params.id)),
  createTakeaway: async (req, res) => ok(res, await cashier.createTakeaway(req.user, body(req), ipOf(req)), 201),
  listTakeaway: async (req, res) => ok(res, await cashier.listTakeaway(req.query)),
  deliverTakeaway: async (req, res) => ok(res, await cashier.deliverTakeaway(req.user, req.params.id, ipOf(req))),
  cancelTakeaway: async (req, res) => ok(res, await cashier.cancelTakeaway(req.user, req.params.id, body(req).reason, ipOf(req))),
  currentShift: async (req, res) => ok(res, await cashier.currentShift(req.user)),
  openShift: async (req, res) => ok(res, await cashier.openShift(req.user, body(req), ipOf(req)), 201),
  closeShift: async (req, res) => ok(res, await cashier.closeShift(req.user, body(req), ipOf(req))),
  myShifts: async (req, res) => ok(res, await cashier.myShifts(req.user, req.query)),
  reopenShift: async (req, res) => ok(res, await cashier.reopenShift(req.user, req.params.id, body(req), ipOf(req))),
  createSlip: async (req, res) => ok(res, await cashier.createSlip(req.user, body(req), ipOf(req)), 201),

  /* quản lý */
  listShifts: async (req, res) => ok(res, await cashier.listShifts(req.query)),
  shiftSummary: async (req, res) => ok(res, await cashier.shiftSummary()),
  receiveShift: async (req, res) => ok(res, await cashier.receiveShift(req.user, req.params.id, ipOf(req))),
  deleteInvoice: async (req, res) => ok(res, await cashier.deleteInvoice(req.user, req.params.id, ipOf(req))),
  deleteInvoicesByRange: async (req, res) => ok(res, await cashier.deleteInvoicesByRange(req.user, req.body, ipOf(req))),
  deleteShift: async (req, res) => ok(res, await cashier.deleteShift(req.user, req.params.id, ipOf(req))),
  deleteShiftsByDate: async (req, res) => ok(res, await cashier.deleteShiftsByDate(req.user, req.body, ipOf(req))),
  approveSlip: async (req, res) => ok(res, await cashier.decideSlip(req.user, req.params.id, true, ipOf(req))),
  rejectSlip: async (req, res) => ok(res, await cashier.decideSlip(req.user, req.params.id, false, ipOf(req))),
  getSettings: async (req, res) => ok(res, await manager.getSettings()),
  updateSettings: async (req, res) => ok(res, await manager.updateSettings(req.user, body(req), ipOf(req))),
  reportSummary: async (req, res) => ok(res, await manager.summary(req.query)),
  reportRevenue: async (req, res) => ok(res, await manager.revenue(req.query)),
  reportTopItems: async (req, res) => ok(res, await manager.topItems(req.query)),
  reportPeakHours: async (req, res) => ok(res, await manager.peakHours(req.query)),
  reportForecast: async (req, res) => ok(res, await manager.forecast(req.query)),
  reportCancellations: async (req, res) => ok(res, await manager.cancellations(req.query)),
  listCustomers: async (req, res) => pagedOut(res, await manager.listCustomers(req.query)),
  customerOrders: async (req, res) => ok(res, await manager.customerOrders(req.params.id)),
  deleteCustomerVisit: async (req, res) => ok(res, await manager.deleteCustomerVisit(req.user, req.params.id, req.params.sessionId, ipOf(req))),
  listReviews: async (req, res) => pagedOut(res, await manager.listReviews(req.query)),
  reviewStats: async (req, res) => ok(res, await manager.reviewStats()),
  listLogs: async (req, res) => pagedOut(res, await manager.listLogs(req.query)),
  deleteLog: async (req, res) => ok(res, await manager.deleteLog(req.params.id)),
  deleteLogs: async (req, res) => ok(res, await manager.deleteLogs(body(req))),
  menuCategories: async (req, res) => ok(res, await manager.menuCategories()),
  menuItems: async (req, res) => ok(res, await manager.menuItems(req.query, originOf(req))),
  menuItem: async (req, res) => ok(res, await manager.menuItem(req.params.id, originOf(req))),
  setAvailability: async (req, res) => ok(res, await manager.setAvailability(req.user, req.params.id, body(req).available, originOf(req), ipOf(req))),
  validatePromo: async (req, res) => ok(res, await manager.validatePromo(body(req))),

  /* khách */
  publicTable: async (req, res) => ok(res, await guest.tableInfo(req.params.token)),
  publicOpenSession: async (req, res) => ok(res, await guest.openGuestSession(body(req), ipOf(req)), 201),
  publicSession: async (req, res) => ok(res, await guest.currentSession(req)),
  publicMenu: async (req, res) => ok(res, await guest.publicMenu(originOf(req))),
  publicBestSellers: async (req, res) => ok(res, await guest.bestSellers(req.query.limit, originOf(req))),
  publicTogether: async (req, res) => ok(res, await guest.frequentlyTogether(req.query.itemIds, req.query.limit, originOf(req))),
  publicOrder: async (req, res) => ok(res, await guest.guestOrder(req, body(req), ipOf(req)), 201),
  publicOrders: async (req, res) => ok(res, await guest.guestOrders(req)),
  publicCancelOrder: async (req, res) => ok(res, await guest.guestCancelOrder(req, req.params.id, ipOf(req))),
  publicCancelItem: async (req, res) => ok(res, await guest.guestCancelItem(req, req.params.id, ipOf(req))),
  publicRequest: async (req, res) => ok(res, await guest.guestRequest(req, body(req)), 201),
  publicRequests: async (req, res) => ok(res, await guest.guestRequests(req)),
  publicCancelRequest: async (req, res) => ok(res, await guest.guestCancelRequest(req, req.params.id)),
  publicReview: async (req, res) => ok(res, await guest.guestReview(req, body(req)), 201),
};