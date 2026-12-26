const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const CHAY = 'VEGETARIAN';
const CAY = 'SPICY';

const MENU = [
  {
    category: 'Món khai vị',
    dishes: [
      ['Gỏi cuốn tôm thịt', 40000],
      ['Chả giò chiên', 45000],
      ['Salad rau củ', 50000, [CHAY]],
      ['Súp cua', 45000],
      ['Khoai tây chiên', 40000, [CHAY]],
    ],
  },
  {
    category: 'Món chính',
    dishes: [
      ['Cơm chiên dương châu', 55000],
      ['Cơm sườn nướng', 55000],
      ['Mì xào hải sản', 70000],
      ['Phở bò', 60000],
      ['Bò lúc lắc khoai tây', 140000],
    ],
  },
  {
    category: 'Hải sản',
    dishes: [
      ['Tôm hấp bia', 180000],
      ['Mực nướng sa tế', 140000, [CAY]],
      ['Nghêu hấp sả', 90000],
      ['Hàu nướng mỡ hành', 110000],
      ['Cua rang me', 350000],
    ],
  },
  {
    category: 'Lẩu',
    dishes: [
      ['Lẩu thái hải sản', 350000, [CAY]],
      ['Lẩu bò', 350000],
      ['Lẩu gà lá é', 330000],
      ['Lẩu nấm', 280000, [CHAY]],
      ['Lẩu kim chi', 300000, [CAY]],
    ],
  },
  {
    category: 'Món nướng',
    dishes: [
      ['Ba chỉ heo nướng', 110000],
      ['Sườn heo nướng BBQ', 130000],
      ['Bò nướng lá lốt', 110000],
      ['Gà nướng muối ớt', 150000, [CAY]],
      ['Ếch nướng sả ớt', 130000, [CAY]],
    ],
  },
  {
    category: 'Rau – Món xào',
    dishes: [
      ['Rau muống xào tỏi', 45000, [CHAY]],
      ['Bông cải xanh xào tỏi', 55000, [CHAY]],
      ['Rau củ xào thập cẩm', 55000, [CHAY]],
      ['Đậu que xào thịt bò', 75000],
      ['Đậu hũ sốt cà chua', 55000, [CHAY]],
    ],
  },
  {
    category: 'Tráng miệng',
    dishes: [
      ['Trái cây thập cẩm', 60000, [CHAY]],
      ['Chè khúc bạch', 30000],
      ['Bánh flan', 25000],
      ['Kem vani', 25000],
      ['Bánh tiramisu', 45000],
    ],
  },
  {
    category: 'Đồ uống',
    dishes: [
      ['Coca-Cola', 15000],
      ['Trà đào cam sả', 35000],
      ['Cà phê sữa', 30000],
      ['Nước cam ép', 35000],
      ['Nước suối', 10000],
    ],
  },
  {
    category: 'Món ăn kèm',
    dishes: [
      ['Cơm trắng', 10000, [CHAY]],
      ['Bánh mì', 10000, [CHAY]],
      ['Trứng ốp la', 10000],
      ['Kim chi', 15000, [CAY]],
      ['Rau sống', 10000, [CHAY]],
    ],
  },
];

const CATEGORY_INFO = {
  'Món khai vị': 'Món nhẹ mở đầu bữa ăn',
  'Món chính': 'Cơm, mì, bún, phở và món mặn',
  'Hải sản': 'Tôm, mực, nghêu, sò, hàu, cá, cua',
  'Lẩu': 'Lẩu cho 2–4 người',
  'Món nướng': 'Nướng than hoa, BBQ',
  'Rau – Món xào': 'Rau xanh, món xào, đậu hũ',
  'Tráng miệng': 'Trái cây, chè, kem, bánh',
  'Đồ uống': 'Nước ngọt, trà, cà phê, nước ép, sinh tố',
  'Món ăn kèm': 'Cơm, bún, mì, trứng, rau, nước chấm gọi thêm',
};

const TABLE_NUMBERS = Array.from({ length: 10 }, (_, i) => `B${String(i + 1).padStart(2, '0')}`);
const TABLE_INFO = (i) => ({ area: i < 6 ? 'Tầng 1' : 'Tầng 2', seats: [2, 4, 4, 6, 4, 2, 4, 8, 4, 6][i] || 4 });

const ACCOUNTS = [];

const PROMOTIONS = [
  {
    code: 'GIAM10',
    description: 'Giảm 10% cho hóa đơn từ 200.000đ, tối đa 50.000đ',
    discount_type: 'PERCENT',
    discount_value: 10,
    max_discount: 50000,
    min_order_amount: 200000,
  },
  {
    code: 'GIAM20K',
    description: 'Giảm 20.000đ cho hóa đơn từ 100.000đ',
    discount_type: 'AMOUNT',
    discount_value: 20000,
    max_discount: null,
    min_order_amount: 100000,
  },
  {
    code: 'LAU50K',
    description: 'Giảm 50.000đ cho hóa đơn từ 500.000đ',
    discount_type: 'AMOUNT',
    discount_value: 50000,
    max_discount: null,
    min_order_amount: 500000,
  },
];

exports.seed = async function seed(knex) {
  const roles = Object.fromEntries((await knex('roles')).map((r) => [r.code, r.id]));
  const tags = Object.fromEntries((await knex('tags')).map((t) => [t.code, t.id]));

  for (const account of ACCOUNTS) {
    if (await knex('users').where({ username: account.username }).first()) continue;
    await knex('users').insert({
      role_id: roles[account.role],
      username: account.username,
      password_hash: await bcrypt.hash(account.password, 10),
      full_name: account.full_name,
    });
  }

  for (const [index, group] of MENU.entries()) {
    let category = await knex('categories').where({ name: group.category }).first();
    if (!category) {
      const [id] = await knex('categories').insert({
        name: group.category,
        description: CATEGORY_INFO[group.category] || null,
        sort_order: index + 1,
      });
      category = { id };
    }
    for (const [name, price, tagCodes = []] of group.dishes) {
      if (await knex('dishes').where({ category_id: category.id, name }).first()) continue;
      const [dishId] = await knex('dishes').insert({ category_id: category.id, name, price });
      if (tagCodes.length) {
        await knex('dish_tags').insert(
          tagCodes.map((code) => ({ dish_id: dishId, tag_id: tags[code] })),
        );
      }
    }
  }

  for (const [index, tableNumber] of TABLE_NUMBERS.entries()) {
    if (await knex('tables').where({ table_number: tableNumber }).first()) continue;
    await knex('tables').insert({
      table_number: tableNumber,
      ...TABLE_INFO(index),
      qr_token: crypto.randomBytes(16).toString('hex'),
    });
  }

  for (const promotion of PROMOTIONS) {
    if (await knex('promotions').where({ code: promotion.code }).first()) continue;
    await knex('promotions').insert({
      ...promotion,
      start_at: '2026-12-01 00:00:00',
      end_at: '2027-03-31 23:59:59',
      is_active: true,
    });
  }

  if (!(await knex('bank_settings').first())) {
    await knex('bank_settings').insert({
      bank_bin: '970436',
      bank_name: 'Vietcombank',
      account_number: '0123456789',
      account_name: 'NHA HANG SMARTMENU',
    });
  }
};
module.exports.MENU = MENU;
module.exports.CATEGORY_INFO = CATEGORY_INFO;
