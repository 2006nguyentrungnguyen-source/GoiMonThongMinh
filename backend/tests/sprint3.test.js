require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const BASE = process.env.API_URL || 'http://localhost:3000/api/v1';
const ORIGIN = new URL(BASE).origin;
const MANAGER = {
  username: process.env.TEST_MANAGER_USERNAME || process.env.SEED_MANAGER_USERNAME || 'quanly',
  password: process.env.TEST_MANAGER_PASSWORD || process.env.SEED_MANAGER_PASSWORD || '123456',
};
const PASSWORD = 'Test@1234';
const SUFFIX = String(Date.now()).slice(-7);
const PREFIX = `K42${SUFFIX}`;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const DISH_DIR = path.join(__dirname, '../uploads/dishes');

async function parse(res) {
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, body: json, headers: res.headers };
}

async function call(method, urlPath, { token, body, headers, raw } = {}) {
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  return parse(res);
}

async function callForm(method, urlPath, { token, fields = {}, file } = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  if (file) form.append('image', new Blob([file.bytes], { type: file.type }), file.name);
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  return parse(res);
}

async function tokenOf(username, password) {
  const r = await call('POST', '/auth/login', { body: { username, password } });
  assert.equal(r.status, 200, `đăng nhập ${username} thất bại: ${JSON.stringify(r.body)}`);
  return r.body.data.access_token;
}

const code = (r) => r.body && r.body.error && r.body.error.code;
const fields = (r) => ((r.body && r.body.error && r.body.error.details) || []).map((d) => d.field);
const png = (name = 'a.png') => ({ bytes: PNG, type: 'image/png', name });

function uploadFiles() {
  try {
    return fs.readdirSync(DISH_DIR).length;
  } catch {
    return null;
  }
}

function assertEnvelopeError(r, status) {
  assert.equal(r.status, status);
  assert.equal(r.body.success, false);
  assert.equal(typeof r.body.error.code, 'string');
  assert.equal(typeof r.body.error.message, 'string');
  assert.ok(r.body.error.message.length > 0);
}

const made = { users: [], dishes: [], categories: [], tables: [], promotions: [] };
let manager;
const staff = {};
let tags;
let baseCategory;
let baseDish;

async function createStaff(role, tag) {
  const username = `t42_${tag}_${SUFFIX}`;
  const r = await call('POST', '/users', {
    token: manager,
    body: {
      username,
      password: PASSWORD,
      full_name: `Test ${tag}`,
      phone: '0900000000',
      role_code: role,
    },
  });
  assert.equal(r.status, 201, `tạo ${username} thất bại: ${JSON.stringify(r.body)}`);
  made.users.push(r.body.data.id);
  return tokenOf(username, PASSWORD);
}

async function newCategory(name) {
  const r = await call('POST', '/categories', { token: manager, body: { name } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  made.categories.push(r.body.data.id);
  return r.body.data;
}

async function newDish(extra = {}) {
  const r = await call('POST', '/dishes', {
    token: manager,
    body: { name: `${PREFIX} món`, price: 50000, category_id: baseCategory.id, ...extra },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  made.dishes.push(r.body.data.id);
  return r.body.data;
}

async function newTable(number) {
  const r = await call('POST', '/tables', { token: manager, body: { table_number: number } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  made.tables.push(r.body.data.id);
  return r.body.data;
}

function promoBody(extra = {}) {
  const day = 24 * 3600 * 1000;
  return {
    code: `${PREFIX}P${Math.floor(Math.random() * 1e6)}`,
    description: 'Khuyến mãi thử',
    discount_type: 'PERCENT',
    discount_value: 10,
    max_discount: 30000,
    min_order_amount: 100000,
    start_at: new Date(Date.now() - day).toISOString(),
    end_at: new Date(Date.now() + 30 * day).toISOString(),
    ...extra,
  };
}

async function newPromo(extra = {}) {
  const r = await call('POST', '/promotions', { token: manager, body: promoBody(extra) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  made.promotions.push(r.body.data.id);
  return r.body.data;
}

before(async () => {
  manager = await tokenOf(MANAGER.username, MANAGER.password);
  staff.WAITER = await createStaff('WAITER', 'waiter');
  staff.KITCHEN = await createStaff('KITCHEN', 'kitchen');
  staff.CASHIER = await createStaff('CASHIER', 'cashier');
  tags = (await call('GET', '/tags', { token: manager })).body.data;
  baseCategory = await newCategory(`${PREFIX} gốc`);
  baseDish = await newDish({ name: `${PREFIX} món gốc` });
});

after(async () => {
  for (const id of made.dishes) await call('DELETE', `/dishes/${id}`, { token: manager });
  for (const id of made.categories) await call('DELETE', `/categories/${id}`, { token: manager });
  for (const id of made.tables) await call('DELETE', `/tables/${id}`, { token: manager });
  for (const id of made.promotions) await call('DELETE', `/promotions/${id}`, { token: manager });
  for (const id of made.users) await call('DELETE', `/users/${id}`, { token: manager });
});

describe('1. Phân quyền', () => {
  const managerOnly = [
    ['GET', '/categories'],
    ['POST', '/categories'],
    ['GET', '/categories/1'],
    ['PUT', '/categories/1'],
    ['DELETE', '/categories/1'],
    ['POST', '/dishes'],
    ['PUT', '/dishes/1'],
    ['DELETE', '/dishes/1'],
    ['GET', '/tables'],
    ['POST', '/tables'],
    ['GET', '/tables/1'],
    ['PUT', '/tables/1'],
    ['DELETE', '/tables/1'],
    ['GET', '/tables/1/qr'],
    ['POST', '/tables/1/regenerate-qr'],
    ['GET', '/promotions'],
    ['POST', '/promotions'],
    ['GET', '/promotions/1'],
    ['PUT', '/promotions/1'],
    ['DELETE', '/promotions/1'],
  ];
  const staffReadable = [
    ['GET', '/dishes'],
    ['GET', '/dishes/1'],
    ['GET', '/tags'],
  ];

  it('chưa đăng nhập: mọi API đều 401', async () => {
    for (const [method, url] of [...managerOnly, ...staffReadable]) {
      const r = await call(
        method,
        url,
        method === 'GET' || method === 'DELETE' ? {} : { body: {} },
      );
      assert.equal(r.status, 401, `${method} ${url} → ${r.status}`);
      assert.equal(r.body.success, false);
    }
  });

  it('token sai định dạng: 401', async () => {
    const r = await call('GET', '/categories', {
      headers: { Authorization: 'Bearer abc.def.ghi' },
    });
    assertEnvelopeError(r, 401);
  });

  it('Phục vụ / Bếp / Thu ngân: API chỉ dành cho quản lý trả 403', async () => {
    for (const role of ['WAITER', 'KITCHEN', 'CASHIER']) {
      for (const [method, url] of managerOnly) {
        const r = await call(method, url, {
          token: staff[role],
          ...(method === 'GET' || method === 'DELETE' ? {} : { body: {} }),
        });
        assert.equal(r.status, 403, `${role} ${method} ${url} → ${r.status}`);
        assert.equal(code(r), 'FORBIDDEN');
      }
    }
  });

  it('Phục vụ / Bếp / Thu ngân: xem được món ăn và nhãn', async () => {
    for (const role of ['WAITER', 'KITCHEN', 'CASHIER']) {
      assert.equal((await call('GET', '/dishes', { token: staff[role] })).status, 200);
      assert.equal(
        (await call('GET', `/dishes/${baseDish.id}`, { token: staff[role] })).status,
        200,
      );
      assert.equal((await call('GET', '/tags', { token: staff[role] })).status, 200);
    }
  });
});

describe('2. Danh mục', () => {
  let cat;

  it('thêm danh mục: trả đủ trường, tự cắt khoảng trắng đầu/cuối', async () => {
    const r = await call('POST', '/categories', {
      token: manager,
      body: { name: `  ${PREFIX} A  ` },
    });
    assert.equal(r.status, 201);
    cat = r.body.data;
    made.categories.push(cat.id);
    assert.equal(cat.name, `${PREFIX} A`);
    assert.equal(cat.dish_count, 0);
    assert.equal(typeof cat.id, 'number');
    assert.ok(cat.created_at && cat.updated_at);
  });

  it('thêm danh mục sai dữ liệu: 400 và chỉ ra ô name', async () => {
    const bad = [
      {},
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(101) },
      { name: 123 },
      { name: null },
    ];
    for (const body of bad) {
      const r = await call('POST', '/categories', { token: manager, body });
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(code(r), 'VALIDATION_ERROR');
      assert.deepEqual(fields(r), ['name']);
    }
  });

  it('tên đủ 100 ký tự được chấp nhận', async () => {
    const name = `${PREFIX}`.padEnd(100, 'a');
    const r = await call('POST', '/categories', { token: manager, body: { name } });
    assert.equal(r.status, 201);
    made.categories.push(r.body.data.id);
  });

  it('trùng tên: 409 CATEGORY_NAME_EXISTS', async () => {
    const r = await call('POST', '/categories', { token: manager, body: { name: `${PREFIX} A` } });
    assert.equal(r.status, 409);
    assert.equal(code(r), 'CATEGORY_NAME_EXISTS');
    assert.deepEqual(fields(r), ['name']);
  });

  it('danh sách: phân trang, tìm theo tên', async () => {
    const r = await call('GET', `/categories?q=${PREFIX}&limit=2&page=1`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.body.success, true);
    assert.equal(r.body.data.length, 2);
    assert.deepEqual(Object.keys(r.body.meta).sort(), ['limit', 'page', 'total', 'totalPages']);
    assert.ok(r.body.meta.total >= 3);
    assert.equal(r.body.meta.limit, 2);
    const p2 = await call('GET', `/categories?q=${PREFIX}&limit=2&page=2`, { token: manager });
    assert.notEqual(p2.body.data[0].id, r.body.data[0].id);
    const none = await call('GET', '/categories?q=khong-ton-tai-xyz', { token: manager });
    assert.equal(none.body.data.length, 0);
    assert.equal(none.body.meta.total, 0);
  });

  it('danh sách: page/limit sai được đưa về giá trị hợp lệ', async () => {
    const big = await call('GET', '/categories?limit=1000', { token: manager });
    assert.equal(big.body.meta.limit, 100);
    const bad = await call('GET', '/categories?page=0&limit=abc', { token: manager });
    assert.equal(bad.status, 200);
    assert.equal(bad.body.meta.page, 1);
    assert.equal(bad.body.meta.limit, 10);
  });

  it('xem chi tiết; id không tồn tại hoặc sai định dạng: 404', async () => {
    const ok = await call('GET', `/categories/${cat.id}`, { token: manager });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.name, `${PREFIX} A`);
    for (const id of ['99999999', 'abc', '0', '-1', '1.5']) {
      const r = await call('GET', `/categories/${id}`, { token: manager });
      assert.equal(r.status, 404, `id=${id}`);
      assert.equal(code(r), 'NOT_FOUND');
    }
  });

  it('sửa tên; giữ nguyên tên của chính nó được; trùng tên khác: 409; không tồn tại: 404', async () => {
    const r = await call('PUT', `/categories/${cat.id}`, {
      token: manager,
      body: { name: `${PREFIX} B` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.name, `${PREFIX} B`);
    const same = await call('PUT', `/categories/${cat.id}`, {
      token: manager,
      body: { name: `${PREFIX} B` },
    });
    assert.equal(same.status, 200);
    const dup = await call('PUT', `/categories/${cat.id}`, {
      token: manager,
      body: { name: baseCategory.name },
    });
    assert.equal(dup.status, 409);
    assert.equal(code(dup), 'CATEGORY_NAME_EXISTS');
    const bad = await call('PUT', `/categories/${cat.id}`, { token: manager, body: { name: '' } });
    assert.equal(bad.status, 400);
    const missing = await call('PUT', '/categories/99999999', {
      token: manager,
      body: { name: 'x' },
    });
    assert.equal(missing.status, 404);
  });

  it('dish_count đúng; xóa danh mục còn món: 409 CATEGORY_HAS_DISHES', async () => {
    const dish = await newDish({ category_id: cat.id });
    const detail = await call('GET', `/categories/${cat.id}`, { token: manager });
    assert.equal(detail.body.data.dish_count, 1);
    const r = await call('DELETE', `/categories/${cat.id}`, { token: manager });
    assert.equal(r.status, 409);
    assert.equal(code(r), 'CATEGORY_HAS_DISHES');
    await call('DELETE', `/dishes/${dish.id}`, { token: manager });
  });

  it('xóa danh mục trống: 200, sau đó 404', async () => {
    const r = await call('DELETE', `/categories/${cat.id}`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.body.success, true);
    assert.equal((await call('GET', `/categories/${cat.id}`, { token: manager })).status, 404);
    assert.equal((await call('DELETE', `/categories/${cat.id}`, { token: manager })).status, 404);
  });
});

describe('3. Món ăn', () => {
  const spicy = () => tags.find((t) => t.code === 'SPICY');
  const veg = () => tags.find((t) => t.code === 'VEGETARIAN');

  it('danh sách nhãn: chay và cay', async () => {
    assert.deepEqual(tags.map((t) => t.code).sort(), ['SPICY', 'VEGETARIAN']);
  });

  it('thêm món (JSON): trả đủ trường, mặc định còn món, chưa có ảnh', async () => {
    const d = await newDish({ name: `  ${PREFIX} phở  `, price: 65000, description: '  ngon  ' });
    assert.equal(d.name, `${PREFIX} phở`);
    assert.equal(d.price, 65000);
    assert.equal(d.description, 'ngon');
    assert.equal(d.image_url, null);
    assert.equal(d.is_available, true);
    assert.deepEqual(d.category, { id: baseCategory.id, name: baseCategory.name });
    assert.deepEqual(d.tags, []);
    assert.ok(d.created_at && d.updated_at);
  });

  it('thêm món kèm ảnh (multipart): lưu ảnh, truy cập được qua /uploads', async () => {
    const r = await callForm('POST', '/dishes', {
      token: manager,
      fields: {
        name: `${PREFIX} có ảnh`,
        price: '45000',
        category_id: baseCategory.id,
        is_available: 'false',
        tag_ids: JSON.stringify([spicy().id]),
      },
      file: png(),
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    made.dishes.push(r.body.data.id);
    const d = r.body.data;
    assert.match(d.image_url, /^\/uploads\/dishes\/[\w.-]+\.png$/);
    assert.equal(d.price, 45000);
    assert.equal(d.is_available, false);
    assert.deepEqual(
      d.tags.map((t) => t.code),
      ['SPICY'],
    );
    const img = await fetch(`${ORIGIN}${d.image_url}`);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
  });

  it('thêm món sai dữ liệu: 400, trả đủ các ô lỗi cùng lúc', async () => {
    const r = await call('POST', '/dishes', { token: manager, body: { name: '', price: -5 } });
    assert.equal(r.status, 400);
    assert.equal(code(r), 'VALIDATION_ERROR');
    assert.deepEqual(fields(r).sort(), ['category_id', 'name', 'price']);
  });

  it('kiểm tra từng ô: tên, giá, danh mục, nhãn, mô tả, is_available', async () => {
    const ok = { name: `${PREFIX} x`, price: 1000, category_id: baseCategory.id };
    const cases = [
      [{ ...ok, name: 'x'.repeat(151) }, 'name'],
      [{ ...ok, name: 5 }, 'name'],
      [{ ...ok, price: -1 }, 'price'],
      [{ ...ok, price: 1.5 }, 'price'],
      [{ ...ok, price: 'abc' }, 'price'],
      [{ ...ok, price: undefined }, 'price'],
      [{ ...ok, category_id: 0 }, 'category_id'],
      [{ ...ok, category_id: 99999999 }, 'category_id'],
      [{ ...ok, category_id: undefined }, 'category_id'],
      [{ ...ok, tag_ids: [99999] }, 'tag_ids'],
      [{ ...ok, tag_ids: 'abc' }, 'tag_ids'],
      [{ ...ok, description: 'x'.repeat(1001) }, 'description'],
      [{ ...ok, is_available: 'maybe' }, 'is_available'],
    ];
    for (const [body, field] of cases) {
      const r = await call('POST', '/dishes', { token: manager, body });
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.ok(
        fields(r).includes(field),
        `${JSON.stringify(body)} → ${JSON.stringify(fields(r))}`,
      );
    }
    const zero = await call('POST', '/dishes', { token: manager, body: { ...ok, price: 0 } });
    assert.equal(zero.status, 201);
    made.dishes.push(zero.body.data.id);
  });

  it('ảnh sai loại hoặc quá 2MB: 400, không tạo món và không để lại tệp', async () => {
    const before = uploadFiles();
    const gif = await callForm('POST', '/dishes', {
      token: manager,
      fields: { name: `${PREFIX} gif`, price: 1000, category_id: baseCategory.id },
      file: { bytes: PNG, type: 'image/gif', name: 'a.gif' },
    });
    assert.equal(gif.status, 400);
    assert.deepEqual(fields(gif), ['image']);
    const big = await callForm('POST', '/dishes', {
      token: manager,
      fields: { name: `${PREFIX} big`, price: 1000, category_id: baseCategory.id },
      file: { bytes: Buffer.alloc(2 * 1024 * 1024 + 1), type: 'image/png', name: 'big.png' },
    });
    assert.equal(big.status, 400);
    assert.deepEqual(fields(big), ['image']);
    const invalid = await callForm('POST', '/dishes', {
      token: manager,
      fields: { name: `${PREFIX} lỗi`, price: -1, category_id: baseCategory.id },
      file: png(),
    });
    assert.equal(invalid.status, 400);
    const found = await call('GET', `/dishes?q=${encodeURIComponent(`${PREFIX} gif`)}`, {
      token: manager,
    });
    assert.equal(found.body.data.length, 0);
    const after = uploadFiles();
    if (before !== null) assert.equal(after, before, 'tệp ảnh bị bỏ lại trên đĩa');
  });

  it('danh sách: lọc theo tên, danh mục, nhãn, còn/hết món; phân trang', async () => {
    const byName = await call('GET', `/dishes?q=${encodeURIComponent(`${PREFIX} có ảnh`)}`, {
      token: manager,
    });
    assert.equal(byName.body.data.length, 1);
    const byCat = await call('GET', `/dishes?category_id=${baseCategory.id}&limit=100`, {
      token: manager,
    });
    assert.ok(byCat.body.data.length >= 3);
    assert.ok(byCat.body.data.every((d) => d.category.id === baseCategory.id));
    const bySpicy = await call('GET', `/dishes?tag=SPICY&category_id=${baseCategory.id}`, {
      token: manager,
    });
    assert.deepEqual(
      bySpicy.body.data.map((d) => d.name),
      [`${PREFIX} có ảnh`],
    );
    const soldOut = await call('GET', `/dishes?is_available=false&category_id=${baseCategory.id}`, {
      token: manager,
    });
    assert.deepEqual(
      soldOut.body.data.map((d) => d.name),
      [`${PREFIX} có ảnh`],
    );
    const avail = await call(
      'GET',
      `/dishes?is_available=true&category_id=${baseCategory.id}&limit=100`,
      { token: manager },
    );
    assert.ok(avail.body.data.every((d) => d.is_available));
    const p = await call('GET', `/dishes?category_id=${baseCategory.id}&limit=1&page=2`, {
      token: manager,
    });
    assert.equal(p.body.data.length, 1);
    assert.equal(p.body.meta.page, 2);
    assert.equal(p.body.meta.limit, 1);
    assert.ok(p.body.meta.totalPages >= 3);
  });

  it('danh sách: bộ lọc sai giá trị trả 400', async () => {
    for (const query of ['category_id=abc', 'tag=FOO', 'is_available=maybe']) {
      const r = await call('GET', `/dishes?${query}`, { token: manager });
      assert.equal(r.status, 400, query);
      assert.equal(code(r), 'VALIDATION_ERROR');
    }
  });

  it('xem chi tiết; id không tồn tại hoặc sai định dạng: 404', async () => {
    const r = await call('GET', `/dishes/${baseDish.id}`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.id, baseDish.id);
    for (const id of ['99999999', 'abc', '0']) {
      const x = await call('GET', `/dishes/${id}`, { token: manager });
      assert.equal(x.status, 404, `id=${id}`);
      assert.equal(code(x), 'NOT_FOUND');
    }
  });

  it('sửa món: bắt buộc tên, giá, danh mục; không gửi nhãn/mô tả/ảnh thì giữ nguyên', async () => {
    const created = await callForm('POST', '/dishes', {
      token: manager,
      fields: {
        name: `${PREFIX} sửa`,
        price: 30000,
        category_id: baseCategory.id,
        description: 'mô tả cũ',
        tag_ids: JSON.stringify([veg().id, spicy().id]),
      },
      file: png('x.png'),
    });
    assert.equal(created.status, 201);
    const d = created.body.data;
    made.dishes.push(d.id);

    const miss = await call('PUT', `/dishes/${d.id}`, { token: manager, body: { name: 'x' } });
    assert.equal(miss.status, 400);
    assert.deepEqual(fields(miss).sort(), ['category_id', 'price']);

    const r = await call('PUT', `/dishes/${d.id}`, {
      token: manager,
      body: { name: `${PREFIX} sửa 2`, price: 35000, category_id: baseCategory.id },
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.name, `${PREFIX} sửa 2`);
    assert.equal(r.body.data.price, 35000);
    assert.equal(r.body.data.description, 'mô tả cũ');
    assert.equal(r.body.data.image_url, d.image_url);
    assert.equal(r.body.data.tags.length, 2);

    const cleared = await call('PUT', `/dishes/${d.id}`, {
      token: manager,
      body: {
        name: `${PREFIX} sửa 2`,
        price: 35000,
        category_id: baseCategory.id,
        tag_ids: [],
        description: '',
      },
    });
    assert.equal(cleared.body.data.tags.length, 0);
    assert.equal(cleared.body.data.description, null);

    const off = await call('PUT', `/dishes/${d.id}`, {
      token: manager,
      body: {
        name: `${PREFIX} sửa 2`,
        price: 35000,
        category_id: baseCategory.id,
        is_available: false,
      },
    });
    assert.equal(off.body.data.is_available, false);

    const missing = await call('PUT', '/dishes/99999999', {
      token: manager,
      body: { name: 'x', price: 1, category_id: baseCategory.id },
    });
    assert.equal(missing.status, 404);
    globalThis.k42Dish = off.body.data;
  });

  it('thay ảnh: ảnh mới truy cập được, ảnh cũ bị xóa', async () => {
    const d = globalThis.k42Dish;
    const r = await callForm('PUT', `/dishes/${d.id}`, {
      token: manager,
      fields: { name: d.name, price: d.price, category_id: baseCategory.id },
      file: png('y.png'),
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.notEqual(r.body.data.image_url, d.image_url);
    assert.equal((await fetch(`${ORIGIN}${r.body.data.image_url}`)).status, 200);
    assert.equal((await fetch(`${ORIGIN}${d.image_url}`)).status, 404);
    globalThis.k42Dish = r.body.data;
  });

  it('sửa món lỗi ảnh: giữ nguyên món và ảnh cũ', async () => {
    const d = globalThis.k42Dish;
    const r = await callForm('PUT', `/dishes/${d.id}`, {
      token: manager,
      fields: { name: 'đổi tên', price: d.price, category_id: baseCategory.id },
      file: { bytes: PNG, type: 'application/pdf', name: 'a.pdf' },
    });
    assert.equal(r.status, 400);
    const now = await call('GET', `/dishes/${d.id}`, { token: manager });
    assert.equal(now.body.data.name, d.name);
    assert.equal((await fetch(`${ORIGIN}${d.image_url}`)).status, 200);
  });

  it('xóa món: xóa luôn ảnh; xóa lại hoặc xem lại: 404', async () => {
    const d = globalThis.k42Dish;
    const r = await call('DELETE', `/dishes/${d.id}`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal((await fetch(`${ORIGIN}${d.image_url}`)).status, 404);
    assert.equal((await call('GET', `/dishes/${d.id}`, { token: manager })).status, 404);
    assert.equal((await call('DELETE', `/dishes/${d.id}`, { token: manager })).status, 404);
  });
});

describe('4. Bàn và mã QR', () => {
  let table;

  it('thêm bàn: tự sinh mã QR 32 ký tự và đường dẫn quét', async () => {
    table = await newTable(`${PREFIX}A`);
    assert.equal(table.table_number, `${PREFIX}A`);
    assert.match(table.qr_token, /^[0-9a-f]{32}$/);
    assert.ok(table.qr_url.endsWith(`/t/${table.qr_token}`));
    assert.equal(table.status, 'EMPTY');
    assert.ok(table.created_at && table.updated_at);
  });

  it('mỗi bàn một mã QR khác nhau', async () => {
    const other = await newTable(`${PREFIX}B`);
    assert.notEqual(other.qr_token, table.qr_token);
  });

  it('thêm bàn sai dữ liệu: 400 chỉ ra ô table_number', async () => {
    const bad = [
      {},
      { table_number: '' },
      { table_number: '  ' },
      { table_number: 'x'.repeat(21) },
      { table_number: 12 },
    ];
    for (const body of bad) {
      const r = await call('POST', '/tables', { token: manager, body });
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.deepEqual(fields(r), ['table_number']);
    }
    const max = await newTable(PREFIX.padEnd(20, 'z'));
    assert.equal(max.table_number.length, 20);
  });

  it('trùng số bàn: 409 TABLE_NUMBER_EXISTS', async () => {
    const r = await call('POST', '/tables', {
      token: manager,
      body: { table_number: `${PREFIX}A` },
    });
    assert.equal(r.status, 409);
    assert.equal(code(r), 'TABLE_NUMBER_EXISTS');
    assert.deepEqual(fields(r), ['table_number']);
  });

  it('danh sách: tìm theo số bàn, lọc trạng thái, phân trang', async () => {
    const r = await call('GET', `/tables?q=${PREFIX}&limit=2`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.length, 2);
    assert.ok(r.body.meta.total >= 3);
    const empty = await call('GET', `/tables?q=${PREFIX}&status=EMPTY&limit=100`, {
      token: manager,
    });
    assert.ok(empty.body.data.every((t) => t.status === 'EMPTY'));
    const occupied = await call('GET', `/tables?q=${PREFIX}&status=OCCUPIED`, { token: manager });
    assert.equal(occupied.body.data.length, 0);
    const bad = await call('GET', '/tables?status=ABC', { token: manager });
    assert.equal(bad.status, 400);
    assert.equal(code(bad), 'VALIDATION_ERROR');
  });

  it('xem chi tiết; id không tồn tại: 404', async () => {
    const r = await call('GET', `/tables/${table.id}`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.qr_token, table.qr_token);
    for (const id of ['99999999', 'abc']) {
      assert.equal((await call('GET', `/tables/${id}`, { token: manager })).status, 404);
    }
  });

  it('đổi số bàn: mã QR giữ nguyên; trùng số bàn khác: 409', async () => {
    const r = await call('PUT', `/tables/${table.id}`, {
      token: manager,
      body: { table_number: `${PREFIX}C` },
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.table_number, `${PREFIX}C`);
    assert.equal(r.body.data.qr_token, table.qr_token);
    const same = await call('PUT', `/tables/${table.id}`, {
      token: manager,
      body: { table_number: `${PREFIX}C` },
    });
    assert.equal(same.status, 200);
    const dup = await call('PUT', `/tables/${table.id}`, {
      token: manager,
      body: { table_number: `${PREFIX}B` },
    });
    assert.equal(dup.status, 409);
    const bad = await call('PUT', `/tables/${table.id}`, { token: manager, body: {} });
    assert.equal(bad.status, 400);
    assert.equal(
      (await call('PUT', '/tables/99999999', { token: manager, body: { table_number: 'x' } }))
        .status,
      404,
    );
  });

  it('ảnh QR để in: có đường dẫn và ảnh PNG dạng base64', async () => {
    const r = await call('GET', `/tables/${table.id}/qr`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.table_number, `${PREFIX}C`);
    assert.equal(r.body.data.qr_url, table.qr_url);
    assert.match(r.body.data.qr_image, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
    assert.equal((await call('GET', '/tables/99999999/qr', { token: manager })).status, 404);
  });

  it('tạo lại mã QR: mã mới khác mã cũ, mã cũ hết dùng, mã mới quét được, số bàn giữ nguyên', async () => {
    const old = table;
    const r = await call('POST', `/tables/${old.id}/regenerate-qr`, { token: manager });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.id, old.id);
    assert.equal(r.body.data.table_number, `${PREFIX}C`);
    assert.match(r.body.data.qr_token, /^[0-9a-f]{32}$/);
    assert.notEqual(r.body.data.qr_token, old.qr_token);
    assert.ok(r.body.data.qr_url.endsWith(`/t/${r.body.data.qr_token}`));
    assert.equal((await call('GET', `/guest/tables/${old.qr_token}`)).status, 404);
    assert.equal((await call('GET', `/guest/tables/${r.body.data.qr_token}`)).status, 200);
    const detail = await call('GET', `/tables/${old.id}`, { token: manager });
    assert.equal(detail.body.data.qr_token, r.body.data.qr_token);
    const qr = await call('GET', `/tables/${old.id}/qr`, { token: manager });
    assert.equal(qr.body.data.qr_url, r.body.data.qr_url);
    for (const id of ['99999999', 'abc']) {
      const missing = await call('POST', `/tables/${id}/regenerate-qr`, { token: manager });
      assert.equal(missing.status, 404, id);
    }
    table = r.body.data;
  });

  it('khách quét mã QR (không cần đăng nhập) thấy đúng bàn; mã lạ: 404', async () => {
    const r = await call('GET', `/guest/tables/${table.qr_token}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.data.table_number, `${PREFIX}C`);
    for (const token of ['0'.repeat(32), 'abc', `${table.qr_token}zz`]) {
      assert.equal((await call('GET', `/guest/tables/${token}`)).status, 404, token);
    }
  });

  it('xóa bàn trống: 200; mã QR cũ không còn dùng được', async () => {
    const r = await call('DELETE', `/tables/${table.id}`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal((await call('GET', `/tables/${table.id}`, { token: manager })).status, 404);
    assert.equal((await call('GET', `/guest/tables/${table.qr_token}`)).status, 404);
    assert.equal((await call('DELETE', `/tables/${table.id}`, { token: manager })).status, 404);
  });
});

describe('5. Khuyến mãi', () => {
  let promo;

  it('thêm khuyến mãi theo %: trả đủ trường, mặc định đang bật', async () => {
    promo = await newPromo();
    assert.equal(promo.discount_type, 'PERCENT');
    assert.equal(promo.discount_value, 10);
    assert.equal(promo.max_discount, 30000);
    assert.equal(promo.min_order_amount, 100000);
    assert.equal(promo.is_active, true);
    assert.equal(promo.used_count, 0);
    assert.ok(promo.start_at && promo.end_at && promo.created_at);
  });

  it('khuyến mãi theo số tiền: bỏ qua giảm tối đa; không gửi thì mặc định', async () => {
    const p = await newPromo({
      discount_type: 'AMOUNT',
      discount_value: 20000,
      max_discount: 5000,
    });
    assert.equal(p.max_discount, null);
    const r = await call('POST', '/promotions', {
      token: manager,
      body: {
        code: `${PREFIX}Q`,
        discount_type: 'AMOUNT',
        discount_value: 1000,
        start_at: new Date(Date.now() - 1000).toISOString(),
        end_at: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    assert.equal(r.status, 201);
    made.promotions.push(r.body.data.id);
    assert.equal(r.body.data.description, null);
    assert.equal(r.body.data.min_order_amount, 0);
    assert.equal(r.body.data.is_active, true);
  });

  it('kiểm tra từng ô: mã, loại, mức giảm, thời gian, bật/tắt, mô tả', async () => {
    const cases = [
      [{ code: 'ab' }, 'code'],
      [{ code: 'có dấu' }, 'code'],
      [{ code: 'A'.repeat(31) }, 'code'],
      [{ code: undefined }, 'code'],
      [{ discount_type: 'FIXED' }, 'discount_type'],
      [{ discount_value: 0 }, 'discount_value'],
      [{ discount_value: 101 }, 'discount_value'],
      [{ discount_value: 1.5 }, 'discount_value'],
      [{ discount_type: 'AMOUNT', discount_value: -1000 }, 'discount_value'],
      [{ max_discount: 0 }, 'max_discount'],
      [{ min_order_amount: -1 }, 'min_order_amount'],
      [{ start_at: undefined }, 'start_at'],
      [{ start_at: 'abc' }, 'start_at'],
      [{ end_at: 'abc' }, 'end_at'],
      [{ end_at: new Date(Date.now() - 2 * 86400000).toISOString() }, 'end_at'],
      [{ is_active: 'yes' }, 'is_active'],
      [{ description: 'x'.repeat(256) }, 'description'],
    ];
    for (const [extra, field] of cases) {
      const body = promoBody({ code: `${PREFIX}V`, ...extra });
      const r = await call('POST', '/promotions', { token: manager, body });
      assert.equal(r.status, 400, JSON.stringify(extra));
      assert.equal(code(r), 'VALIDATION_ERROR');
      assert.ok(
        fields(r).includes(field),
        `${JSON.stringify(extra)} → ${JSON.stringify(fields(r))}`,
      );
    }
  });

  it('trùng mã (kể cả khác hoa/thường): 409 PROMOTION_CODE_EXISTS', async () => {
    for (const c of [promo.code, promo.code.toLowerCase()]) {
      const r = await call('POST', '/promotions', { token: manager, body: promoBody({ code: c }) });
      assert.equal(r.status, 409, c);
      assert.equal(code(r), 'PROMOTION_CODE_EXISTS');
      assert.deepEqual(fields(r), ['code']);
    }
  });

  it('danh sách: tìm theo mã, lọc đang chạy / sắp diễn ra / hết hạn, phân trang', async () => {
    const day = 86400000;
    const upcoming = await newPromo({
      code: `${PREFIX}UP`,
      start_at: new Date(Date.now() + 5 * day).toISOString(),
      end_at: new Date(Date.now() + 10 * day).toISOString(),
    });
    const expired = await newPromo({
      code: `${PREFIX}EX`,
      start_at: new Date(Date.now() - 10 * day).toISOString(),
      end_at: new Date(Date.now() - 5 * day).toISOString(),
    });
    const off = await newPromo({ code: `${PREFIX}OFF`, is_active: false });

    const ids = async (state) => {
      const r = await call('GET', `/promotions?q=${PREFIX}&state=${state}&limit=100`, {
        token: manager,
      });
      assert.equal(r.status, 200);
      return r.body.data.map((p) => p.id);
    };
    const active = await ids('ACTIVE');
    assert.ok(active.includes(promo.id));
    assert.ok(!active.includes(upcoming.id));
    assert.ok(!active.includes(expired.id));
    assert.ok(!active.includes(off.id), 'mã đã tắt không được tính là đang chạy');
    const up = await ids('UPCOMING');
    assert.ok(up.includes(upcoming.id) && !up.includes(promo.id));
    const ex = await ids('EXPIRED');
    assert.ok(ex.includes(expired.id) && !ex.includes(promo.id));

    const all = await call('GET', `/promotions?q=${PREFIX}&limit=2&page=2`, { token: manager });
    assert.equal(all.body.data.length, 2);
    assert.equal(all.body.meta.page, 2);
    const bad = await call('GET', '/promotions?state=ABC', { token: manager });
    assert.equal(bad.status, 400);
    assert.equal(code(bad), 'VALIDATION_ERROR');
  });

  it('xem chi tiết; id không tồn tại: 404', async () => {
    const r = await call('GET', `/promotions/${promo.id}`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.code, promo.code);
    for (const id of ['99999999', 'abc']) {
      assert.equal((await call('GET', `/promotions/${id}`, { token: manager })).status, 404);
    }
  });

  it('sửa khuyến mãi: không gửi is_active thì giữ nguyên; đổi sang số tiền thì bỏ giảm tối đa', async () => {
    const off = await call('PUT', `/promotions/${promo.id}`, {
      token: manager,
      body: promoBody({ code: promo.code, is_active: false }),
    });
    assert.equal(off.status, 200);
    assert.equal(off.body.data.is_active, false);
    const keep = await call('PUT', `/promotions/${promo.id}`, {
      token: manager,
      body: promoBody({ code: promo.code, discount_value: 15 }),
    });
    assert.equal(keep.body.data.is_active, false, 'không gửi is_active mà bị đổi trạng thái');
    assert.equal(keep.body.data.discount_value, 15);
    const amount = await call('PUT', `/promotions/${promo.id}`, {
      token: manager,
      body: promoBody({
        code: promo.code,
        discount_type: 'AMOUNT',
        discount_value: 20000,
        is_active: true,
      }),
    });
    assert.equal(amount.body.data.discount_type, 'AMOUNT');
    assert.equal(amount.body.data.max_discount, null);
    assert.equal(amount.body.data.is_active, true);
    const dup = await call('PUT', `/promotions/${promo.id}`, {
      token: manager,
      body: promoBody({ code: `${PREFIX}UP` }),
    });
    assert.equal(dup.status, 409);
    const bad = await call('PUT', `/promotions/${promo.id}`, { token: manager, body: {} });
    assert.equal(bad.status, 400);
    const missing = await call('PUT', '/promotions/99999999', {
      token: manager,
      body: promoBody(),
    });
    assert.equal(missing.status, 404);
  });

  it('xóa khuyến mãi: 200, sau đó 404', async () => {
    const r = await call('DELETE', `/promotions/${promo.id}`, { token: manager });
    assert.equal(r.status, 200);
    assert.equal((await call('GET', `/promotions/${promo.id}`, { token: manager })).status, 404);
    assert.equal((await call('DELETE', `/promotions/${promo.id}`, { token: manager })).status, 404);
  });
});

describe('6. Định dạng lỗi chung', () => {
  it('JSON sai cú pháp: 400, thông báo tiếng Việt, đúng khuôn lỗi', async () => {
    for (const [method, url] of [
      ['POST', '/categories'],
      ['POST', '/dishes'],
      ['POST', '/tables'],
      ['PUT', '/promotions/1'],
    ]) {
      const r = await call(method, url, {
        token: manager,
        raw: '{"name": ',
        headers: { 'Content-Type': 'application/json' },
      });
      assertEnvelopeError(r, 400);
      assert.equal(r.body.error.code, 'BAD_REQUEST');
      assert.ok(!/Unexpected|position|token/i.test(r.body.error.message), r.body.error.message);
    }
  });

  it('dữ liệu gửi lên quá lớn: 413 đúng khuôn lỗi', async () => {
    const r = await call('POST', '/categories', {
      token: manager,
      body: { name: 'x'.repeat(1024 * 1024 + 100) },
    });
    assertEnvelopeError(r, 413);
    assert.equal(r.body.error.code, 'PAYLOAD_TOO_LARGE');
  });

  it('đường dẫn không có: 404 đúng khuôn lỗi', async () => {
    const r = await call('GET', '/khong-co-api-nay', { token: manager });
    assertEnvelopeError(r, 404);
    assert.equal(r.body.error.code, 'NOT_FOUND');
  });

  it('lỗi hợp lệ luôn có details dạng [{field, message}]', async () => {
    const r = await call('POST', '/dishes', { token: manager, body: {} });
    assert.equal(r.status, 400);
    for (const d of r.body.error.details) {
      assert.equal(typeof d.field, 'string');
      assert.equal(typeof d.message, 'string');
    }
  });
});
