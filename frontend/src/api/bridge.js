import { http, ApiError } from './client';
import { config } from '../config';
import { dishImage } from '../utils/placeholder';

const ROLE_IN = { MANAGER: 'ADMIN' };
const ROLE_OUT = { ADMIN: 'MANAGER' };

const toUser = (u) => ({
  id: u.id,
  username: u.username,
  fullName: u.full_name,
  phone: u.phone || '',
  email: u.email || '',
  role: ROLE_IN[u.role.code] || u.role.code,
  active: !u.is_locked,
  isFixed: u.is_fixed,
  createdAt: u.created_at,
  lastLoginAt: u.last_login_at || null,
});

const randomPassword = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `Sm${Array.from(bytes, (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')}1@`;
};

export const authReal = {
  login: async (body) => {
    const r = await http.post('/auth/login', body);
    return { accessToken: r.access_token, refreshToken: null, user: toUser(r.user) };
  },
  refresh: () => Promise.reject(new Error('no refresh token')),
  logout: () => http.post('/auth/logout'),
  me: async () => toUser(await http.get('/auth/me')),
  updateProfile: async (v) => toUser(await http.put('/auth/profile', { full_name: v.fullName, phone: v.phone || null, email: v.email || null })),
  changePassword: ({ currentPassword, newPassword }) =>
    http.put('/auth/change-password', {
      old_password: currentPassword,
      new_password: newPassword,
      confirm_password: newPassword,
    }),
};

export const userReal = {
  list: async (params = {}) => {
    const r = await http.get('/users', {
      params: { q: params.q || undefined, role: ROLE_OUT[params.role] || params.role || undefined, limit: 100 },
    });
    return r.data.map(toUser);
  },
  create: async (v) =>
    toUser(
      await http.post('/users', {
        username: v.username,
        password: v.password,
        full_name: v.fullName,
        phone: v.phone || undefined,
        email: v.email || undefined,
        role_code: v.role,
      }),
    ),
  update: async (id, v) =>
    toUser(await http.put(`/users/${id}`, { full_name: v.fullName, phone: v.phone || undefined, email: v.email || null, role_code: v.role })),
  setActive: async (id, active) => toUser(await http.patch(`/users/${id}/lock`, { is_locked: !active })),
  resetPassword: async (id) => {
    const password = randomPassword();
    await http.post(`/users/${id}/reset-password`, { new_password: password });
    return { temporaryPassword: password };
  },
  remove: (id) => http.delete(`/users/${id}`),
};

const real = (cfg) => ({ ...cfg, _real: true });
const get = (url, cfg) => http.get(url, real(cfg));
const post = (url, data, cfg) => http.post(url, data, real(cfg));
const put = (url, data, cfg) => http.put(url, data, real(cfg));
const del = (url, cfg) => http.delete(url, real(cfg));

const FIELD_IN = { category_id: 'categoryId', image: 'imageUrl', tag_ids: 'tags' };
const guard = async (promise, fields = FIELD_IN) => {
  try {
    return await promise;
  } catch (e) {
    if (e instanceof ApiError) e.details = e.details.map((d) => ({ ...d, field: fields[d.field] || d.field }));
    throw e;
  }
};

const fetchAll = async (url, params = {}) => {
  const rows = [];
  for (let page = 1; ; page += 1) {
    const r = await get(url, { params: { ...params, page, limit: 100 } });
    rows.push(...r.data);
    if (!r.data.length || page >= r.meta.totalPages) return rows;
  }
};

const toCategory = (c, i = 0) => ({
  id: c.id,
  name: c.name,
  description: c.description || '',
  sortOrder: c.sort_order ?? i + 1,
  active: c.is_active !== false,
  itemCount: c.dish_count,
});

const CATEGORY_FIELDS = { sort_order: 'sortOrder', is_active: 'active' };
const categoryBody = (v) => ({
  name: v.name,
  description: v.description || null,
  ...(v.sortOrder !== undefined && v.sortOrder !== '' && !Number.isNaN(Number(v.sortOrder)) ? { sort_order: Number(v.sortOrder) } : {}),
  ...(v.active !== undefined ? { is_active: !!v.active } : {}),
});

export const categoryReal = {
  list: async () => (await fetchAll('/categories')).map(toCategory),
  create: async (v) => toCategory(await guard(post('/categories', categoryBody(v)), CATEGORY_FIELDS)),
  update: async (id, v) => toCategory(await guard(put(`/categories/${id}`, categoryBody(v)), CATEGORY_FIELDS)),
  remove: (id) => guard(del(`/categories/${id}`)),
};

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
const imageOrigin = () => new URL(config.apiBaseUrl, window.location.href).origin;
const pendingImages = new Map();

const toDish = (d) => ({
  id: d.id,
  name: d.name,
  categoryId: d.category.id,
  price: d.price,
  description: d.description || '',
  imageUrl: d.image_url
    ? /^https?:/.test(d.image_url)
      ? d.image_url
      : `${imageOrigin()}${d.image_url}`
    : dishImage(d.name, d.id),
  tags: [
    ...(d.is_signature ? ['signature'] : []),
    ...(d.tags.some((t) => t.code === 'SPICY') ? ['spicy'] : []),
    ...(d.tags.some((t) => t.code === 'VEGETARIAN') ? ['healthy'] : []),
  ],
  ingredients: d.ingredients || [],
  prepMinutes: d.prep_minutes || 10,
  available: d.is_available,
  soldLast30Days: 0,
});

// nhãn trên giao diện -> mã nhãn trong CSDL ('signature' lưu ở cột is_signature của món)
const TAG_CODE = { spicy: 'SPICY', healthy: 'VEGETARIAN' };
let tagIdByCode = null;
const getTagIds = async () => {
  if (!tagIdByCode) tagIdByCode = Object.fromEntries((await get('/tags')).map((t) => [t.code, t.id]));
  return tagIdByCode;
};

const dishRequest = async (v) => {
  const ids = await getTagIds();
  const tagIds = (v.tags || []).map((t) => ids[TAG_CODE[t]]).filter(Boolean);
  const fields = {
    name: v.name,
    price: v.price,
    category_id: v.categoryId,
    description: v.description || '',
    is_available: v.available ?? true,
    is_signature: (v.tags || []).includes('signature'),
    prep_minutes: Number(v.prepMinutes) || 10,
  };
  const ingredients = (v.ingredients || []).join(',');
  const file = pendingImages.get(v.imageUrl);
  if (!file) return { data: { ...fields, ingredients: v.ingredients || [], tag_ids: tagIds } };
  const form = new FormData();
  Object.entries({ ...fields, ingredients, tag_ids: JSON.stringify(tagIds) }).forEach(([k, val]) => form.append(k, String(val)));
  form.append('image', file);
  return { data: form, cfg: { headers: { 'Content-Type': 'multipart/form-data' } } };
};

const releaseImage = (url) => {
  if (!pendingImages.delete(url)) return;
  URL.revokeObjectURL(url);
};

export const menuReal = {
  list: async (params = {}) =>
    (await fetchAll('/dishes', { q: params.q || undefined, category_id: params.categoryId || undefined })).map(toDish),
  get: async (id) => toDish(await get(`/dishes/${id}`)),
  create: async (v) => {
    const { data, cfg } = await dishRequest(v);
    const dish = toDish(await guard(post('/dishes', data, cfg)));
    releaseImage(v.imageUrl);
    return dish;
  },
  update: async (id, v) => {
    const { data, cfg } = await dishRequest(v);
    const dish = toDish(await guard(put(`/dishes/${id}`, data, cfg)));
    releaseImage(v.imageUrl);
    return dish;
  },
  remove: (id) => guard(del(`/dishes/${id}`)),
  setAvailability: async (id, available) => {
    const d = await get(`/dishes/${id}`);
    return toDish(
      await put(`/dishes/${id}`, { name: d.name, price: d.price, category_id: d.category.id, is_available: available }),
    );
  },
  uploadImage: async (file) => {
    const fail = (message) => new ApiError({ status: 400, code: 'VALIDATION_ERROR', message });
    if (!IMAGE_TYPES.includes(file.type)) throw fail('Ảnh phải là JPG, PNG hoặc WEBP');
    if (file.size > MAX_IMAGE_SIZE) throw fail('Ảnh tối đa 2MB');
    const url = URL.createObjectURL(file);
    pendingImages.set(url, file);
    return { url };
  },
};

const TABLE_FIELDS = { table_number: 'name' };
const tableBody = (v) => ({ table_number: v.name, area: v.area || undefined, seats: v.seats ? Number(v.seats) : undefined });
const TABLE_STATUS_IN = { EMPTY: 'AVAILABLE', WAITING_PAYMENT: 'PAYMENT_REQUESTED' };

const toTable = (t) => ({
  id: t.id,
  name: t.table_number,
  area: t.area || 'Tầng 1',
  seats: t.seats || 4,
  status: TABLE_STATUS_IN[t.status] || t.status,
  qrToken: t.qr_token,
  qrUrl: t.qr_url,
});

export const tableReal = {
  list: async () => (await fetchAll('/tables')).map(toTable),
  create: async (v) => toTable(await guard(post('/tables', tableBody(v)), TABLE_FIELDS)),
  update: async (id, v) => toTable(await guard(put(`/tables/${id}`, tableBody(v)), TABLE_FIELDS)),
  remove: (id) => guard(del(`/tables/${id}`), TABLE_FIELDS),
  regenerateQr: async (id) => toTable(await guard(post(`/tables/${id}/regenerate-qr`), TABLE_FIELDS)),
};

const PROMO_FIELDS = {
  description: 'name',
  discount_type: 'type',
  discount_value: 'value',
  max_discount: 'maxDiscount',
  min_order_amount: 'minOrder',
  start_at: 'startAt',
  end_at: 'endAt',
  is_active: 'active',
  usage_limit: 'usageLimit',
};
const PROMO_TYPE_IN = { AMOUNT: 'FIXED' };
const PROMO_TYPE_OUT = { FIXED: 'AMOUNT' };
const withOffset = (s) => (/(Z|[+-]\d\d:\d\d)$/.test(s) ? s : `${s}+07:00`);

const toPromo = (p) => ({
  id: p.id,
  code: p.code,
  name: p.description || '',
  type: PROMO_TYPE_IN[p.discount_type] || p.discount_type,
  value: p.discount_value,
  maxDiscount: p.max_discount,
  minOrder: p.min_order_amount,
  startAt: p.start_at,
  endAt: p.end_at,
  active: p.is_active,
  usedCount: p.used_count,
  usageLimit: p.usage_limit ?? null,
});

const promoBody = (v) => ({
  code: v.code,
  description: v.name || null,
  discount_type: PROMO_TYPE_OUT[v.type] || v.type,
  discount_value: Number(v.value),
  max_discount: v.type === 'PERCENT' && v.maxDiscount !== '' && v.maxDiscount != null ? Number(v.maxDiscount) : null,
  min_order_amount: Number(v.minOrder || 0),
  usage_limit: v.usageLimit === '' || v.usageLimit == null ? null : Number(v.usageLimit),
  start_at: withOffset(v.startAt),
  end_at: withOffset(v.endAt),
  is_active: v.active ?? true,
});

export const promoReal = {
  list: async () => (await fetchAll('/promotions')).map(toPromo),
  create: async (v) => toPromo(await guard(post('/promotions', promoBody(v)), PROMO_FIELDS)),
  update: async (id, v) => toPromo(await guard(put(`/promotions/${id}`, promoBody(v)), PROMO_FIELDS)),
  remove: (id) => guard(del(`/promotions/${id}`), PROMO_FIELDS),
};
