import { http } from './client';
import { config } from '../config';
import { authReal, userReal, categoryReal, menuReal, tableReal, promoReal } from './bridge';
import { dishImage } from '../utils/placeholder';

const q = (params) => ({ params });
/** true khi chạy hoàn toàn bằng backend thật (VITE_USE_MOCK=false) */
export const REAL_BACKEND = !config.useMock;
const isReal = (prefix) => REAL_BACKEND || config.realPrefixes.includes(prefix);
const withImage = (m) => ({ ...m, imageUrl: m.imageUrl || dishImage(m.name, m.id) });

/* ---------- Xác thực ---------- */
const authMock = {
  login: (body) => http.post('/auth/login', body),
  refresh: (refreshToken) => http.post('/auth/refresh', { refreshToken }),
  logout: (refreshToken) => http.post('/auth/logout', { refreshToken }),
  me: () => http.get('/auth/me'),
  updateProfile: (body) => http.put('/auth/profile', body),
  changePassword: (body) => http.post('/auth/change-password', body),
};
export const authApi = isReal('/auth') ? authReal : authMock;

/* ---------- Nhân viên ---------- */
const userMock = {
  list: (params) => http.get('/users', q(params)),
  create: (body) => http.post('/users', body),
  update: (id, body) => http.put(`/users/${id}`, body),
  setActive: (id, active) => http.patch(`/users/${id}/status`, { active }),
  resetPassword: (id) => http.post(`/users/${id}/reset-password`),
  remove: (id) => http.delete(`/users/${id}`),
};
export const userApi = isReal('/users') ? userReal : userMock;

/* ---------- Danh mục & món ---------- */
export const categoryApi = {
  // nhân viên xem danh mục: backend thật dùng /menu-categories (vì /categories chỉ dành cho quản lý)
  list: () => http.get(REAL_BACKEND ? '/menu-categories' : '/categories'),
  create: (body) => http.post('/categories', body),
  update: (id, body) => http.put(`/categories/${id}`, body),
  remove: (id) => http.delete(`/categories/${id}`),
};

export const menuApi = {
  list: async (params) => (await http.get('/menu-items', q(params))).map(withImage),
  get: async (id) => withImage(await http.get(`/menu-items/${id}`)),
  create: (body) => http.post('/menu-items', body),
  update: (id, body) => http.put(`/menu-items/${id}`, body),
  remove: (id) => http.delete(`/menu-items/${id}`),
  setAvailability: async (id, available) => withImage(await http.patch(`/menu-items/${id}/availability`, { available })),
  uploadImage: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return http.post('/uploads/images', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

export const categoryAdminApi = isReal('/dishes') ? categoryReal : categoryApi;
export const menuAdminApi = isReal('/dishes') ? menuReal : menuApi;

/* ---------- Bàn ---------- */
export const tableApi = {
  // sơ đồ bàn kèm phiên đang phục vụ: backend thật dùng /tables/board
  list: (params) => http.get(REAL_BACKEND ? '/tables/board' : '/tables', q(params)),
  create: (body) => http.post('/tables', body),
  update: (id, body) => http.put(`/tables/${id}`, body),
  remove: (id) => http.delete(`/tables/${id}`),
  regenerateQr: (id) => http.post(`/tables/${id}/regenerate-qr`),
  merge: (body) => http.post('/tables/merge', body),
  split: (body) => http.post('/tables/split', body),
};

export const tableAdminApi = isReal('/dishes') ? tableReal : tableApi;

/* ---------- Khuyến mãi ---------- */
export const promoApi = {
  list: (params) => http.get('/promotions', q(params)),
  create: (body) => http.post('/promotions', body),
  update: (id, body) => http.put(`/promotions/${id}`, body),
  remove: (id) => http.delete(`/promotions/${id}`),
  validate: (body) => http.post('/promotions/validate', body),
};

export const promoAdminApi = isReal('/dishes') ? promoReal : promoApi;

/* ---------- Khách (public, xác thực bằng X-Session-Token) ---------- */
export const publicApi = {
  table: (qrToken) => http.get(`/public/tables/${qrToken}`),
  openSession: (body) => http.post('/public/sessions', body),
  currentSession: () => http.get('/public/sessions/current', { params: { _t: Date.now() } }),
  menu: async () => {
    const d = await http.get('/public/menu');
    return { ...d, items: d.items.map(withImage) };
  },
  bestSellers: async (limit = 8) => (await http.get('/public/recommendations/best-sellers', q({ limit }))).map(withImage),
  together: async (itemIds, limit = 6) =>
    (await http.get('/public/recommendations/frequently-together', q({ itemIds: itemIds.join(','), limit }))).map(withImage),
  placeOrder: (body) => http.post('/public/orders', body),
  orders: () => http.get('/public/orders'),
  cancelOrder: (id) => http.post(`/public/orders/${id}/cancel`),
  cancelItem: (id) => http.post(`/public/order-items/${id}/cancel`),
  request: (body) => http.post('/public/requests', body),
  requests: () => http.get('/public/requests'),
  cancelRequest: (id) => http.post(`/public/requests/${id}/cancel`),
  review: (body) => http.post('/public/reviews', body),
};

/* ---------- Phiên bàn / đơn (nhân viên) ---------- */
export const sessionApi = {
  list: (params) => http.get('/sessions', q(params)),
  get: (id) => http.get(`/sessions/${id}`),
  open: (body) => http.post('/sessions', body),
  bill: (id, params) => http.get(`/sessions/${id}/bill`, q(params)),
  close: (id) => http.post(`/sessions/${id}/close`),
};

export const orderApi = {
  list: (params) => http.get('/orders', q(params)),
  create: (body) => http.post('/orders', body),
  confirm: (id) => http.post(`/orders/${id}/confirm`),
  reject: (id, reason) => http.post(`/orders/${id}/reject`, { reason }),
  cancelItem: (itemId, reason) => http.post(`/order-items/${itemId}/cancel`, { reason }),
  setItemStatus: (itemId, status) => http.patch(`/order-items/${itemId}/status`, { status }),
};

export const kitchenApi = {
  items: (params) => http.get('/kitchen/items', q(params)),
};

export const requestApi = {
  list: (params) => http.get('/requests', q(params)),
  resolve: (id) => http.post(`/requests/${id}/resolve`),
};

/* ---------- Thanh toán ---------- */
export const paymentApi = {
  create: (body) => http.post('/payments', body),
  confirm: (id, body) => http.post(`/payments/${id}/confirm`, body || {}),
  remove: (id) => http.delete(`/payments/${id}`),
  removeRange: (from, to) => http.post('/payments/delete-by-date', { from, to }),
  list: (params) => http.get('/payments', q(params)),
  invoice: (id) => http.get(`/invoices/${id}`),
  refund: (id, body) => http.post(`/payments/${id}/refund`, body),
};

/* ---------- Đơn mang về (tạo tại quầy, thu tiền trước) ---------- */
export const takeawayApi = {
  create: (body) => http.post('/takeaway-orders', body),
  list: (params) => http.get('/takeaway-orders', q(params)),
  deliver: (id) => http.post(`/takeaway-orders/${id}/deliver`),
  cancel: (id, reason) => http.post(`/takeaway-orders/${id}/cancel`, { reason }),
};

/* ---------- Cài đặt: tài khoản nhận tiền, thông tin nhà hàng ---------- */
export const settingsApi = {
  get: () => http.get('/settings'),
  update: (body) => http.put('/settings', body),
};

/* ---------- Báo cáo ---------- */
export const reportApi = {
  summary: (params) => http.get('/reports/summary', q(params)),
  revenue: (params) => http.get('/reports/revenue', q(params)),
  topItems: (params) => http.get('/reports/top-items', q(params)),
  peakHours: (params) => http.get('/reports/peak-hours', q(params)),
  forecast: (params) => http.get('/reports/forecast', q(params)),
  cancellations: (params) => http.get('/reports/cancellations', q(params)),
};

/* ---------- Ca làm việc & phiếu thu/chi ---------- */
export const shiftApi = {
  list: (params) => http.get('/shifts', q(params)),
  summary: () => http.get('/shifts/summary'),
  receive: (id) => http.post(`/shifts/${id}/receive`),
  remove: (id) => http.delete(`/shifts/${id}`),
  mine: () => http.get('/shifts/mine'),
  reopen: (id, reason) => http.post(`/shifts/${id}/reopen`, { reason }),
  removeByDate: (date) => http.post('/shifts/delete-by-date', { date }),
  approveSlip: (id) => http.post(`/cash-slips/${id}/approve`),
  rejectSlip: (id) => http.post(`/cash-slips/${id}/reject`),
  current: () => http.get('/shifts/current'),
  open: (body) => http.post('/shifts/open', body),
  close: (body) => http.post('/shifts/current/close', body),
  createSlip: (body) => http.post('/cash-slips', body),
};

export const customerApi = {
  list: (params) => http.get('/customers', q(params)),
  orders: (id) => http.get(`/customers/${id}/orders`),
  removeVisit: (id, sessionId) => http.delete(`/customers/${id}/visits/${sessionId}`),
};

export const reviewApi = {
  list: (params) => http.get('/reviews', q(params)),
  stats: () => http.get('/reviews/stats'),
};

export const managerOrderApi = {
  list: (params) => http.get('/manager/orders', q(params)),
  remove: (id) => http.delete(`/manager/orders/${id}`),
  removeByDate: (date) => http.post('/manager/orders/delete-by-date', { date }),
};

export const logApi = {
  list: (params) => http.get('/activity-logs', q(params)),
  remove: (id) => http.delete(`/activity-logs/${id}`),
  removeMany: (filters) => http.post('/activity-logs/delete', filters),
};