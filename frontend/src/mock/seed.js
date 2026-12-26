// Dữ liệu demo. Backend nên có script seed tương đương (xem docs/database/seed.sql).

import { dishImage } from '../utils/placeholder';

export { dishImage };

const rnd = (seed) => {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
};

const token = (r, len = 10) =>
  Array.from({ length: len }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(r() * 31)]).join('');

export const INGREDIENTS = {
  'Gỏi cuốn tôm thịt': ['Tôm sú', 'Thịt ba chỉ', 'Bánh tráng', 'Bún tươi', 'Rau sống', 'Tương đậu phộng'],
  'Chả giò hải sản': ['Tôm', 'Mực', 'Bánh tráng rế', 'Khoai môn', 'Nấm mèo', 'Nước mắm chua ngọt'],
  'Nộm ngó sen tôm': ['Ngó sen', 'Tôm', 'Thịt heo', 'Cà rốt', 'Rau thơm', 'Đậu phộng rang'],
  'Súp cua': ['Thịt cua', 'Trứng cút', 'Nấm tuyết', 'Bắp non', 'Trứng gà'],
  'Phở bò tái lăn': ['Bánh phở', 'Bò thăn', 'Nước dùng xương bò', 'Gừng', 'Tỏi', 'Hành lá', 'Quế, hồi'],
  'Bún chả Hà Nội': ['Bún tươi', 'Thịt ba chỉ nướng', 'Chả viên', 'Đu đủ xanh', 'Rau sống', 'Nước chấm chua ngọt'],
  'Cơm tấm sườn bì chả': ['Cơm tấm', 'Sườn heo', 'Bì heo', 'Chả trứng', 'Mỡ hành', 'Đồ chua'],
  'Bò lúc lắc': ['Bò Úc', 'Ớt chuông', 'Hành tây', 'Khoai tây chiên', 'Bơ', 'Tiêu đen'],
  'Cá kho tộ': ['Cá basa', 'Nước màu dừa', 'Tiêu xanh', 'Hành tím', 'Ớt'],
  'Gà nướng mật ong': ['Gà ta', 'Mật ong', 'Sả', 'Tỏi', 'Muối ớt xanh'],
  'Cơm chiên hải sản': ['Cơm', 'Tôm', 'Mực', 'Trứng gà', 'Đậu Hà Lan', 'Cà rốt'],
  'Lẩu Thái hải sản': ['Tôm', 'Mực', 'Nghêu', 'Cá', 'Nấm', 'Sả, lá chanh, riềng', 'Rau ăn kèm', 'Bún'],
  'Lẩu gà lá é': ['Gà ta', 'Lá é Đà Lạt', 'Măng chua', 'Nấm', 'Bún tươi'],
  'Lẩu bò nhúng giấm': ['Bò thăn', 'Nước giấm dừa', 'Bánh tráng', 'Rau rừng', 'Mắm nêm'],
  'Trà đá': ['Trà xanh', 'Đá'],
  'Trà tắc': ['Trà xanh', 'Tắc', 'Mật ong', 'Đá'],
  'Cà phê sữa đá': ['Cà phê Robusta', 'Sữa đặc', 'Đá'],
  'Nước ép cam': ['Cam sành', 'Đá'],
  'Bia Sài Gòn': ['Bia chai 330ml'],
  'Coca-Cola': ['Lon 330ml'],
  'Chè khúc bạch': ['Khúc bạch phô mai', 'Nhãn', 'Hạnh nhân lát', 'Nước đường phèn'],
  'Bánh flan caramel': ['Trứng gà', 'Sữa tươi', 'Caramel'],
  'Kem dừa': ['Kem dừa', 'Trái dừa', 'Đậu phộng rang', 'Thạch dừa'],
};

export function buildSeed() {
  const r = rnd(20261124);
  const now = new Date();

  const users = [
    { id: 1, username: 'admin', password: 'Admin@123', fullName: 'Nguyễn Minh Quân', phone: '0901000001', email: 'admin@smartmenu.vn', role: 'ADMIN', active: true },
  ].map((u) => ({ ...u, createdAt: new Date(now.getTime() - 90 * 864e5).toISOString(), lastLoginAt: null }));

  const categories = [
    { id: 1, name: 'Món khai vị', description: 'Món nhẹ mở đầu bữa ăn', sortOrder: 1, active: true },
    { id: 2, name: 'Món chính', description: 'Cơm, mì, bún, phở và món mặn', sortOrder: 2, active: true },
    { id: 3, name: 'Hải sản', description: 'Tôm, mực, nghêu, sò, hàu, cá, cua', sortOrder: 3, active: true },
    { id: 4, name: 'Lẩu', description: 'Lẩu cho 2–4 người', sortOrder: 4, active: true },
    { id: 5, name: 'Món nướng', description: 'Nướng than hoa, BBQ', sortOrder: 5, active: true },
    { id: 6, name: 'Rau – Món xào', description: 'Rau xanh, món xào, đậu hũ', sortOrder: 6, active: true },
    { id: 7, name: 'Tráng miệng', description: 'Trái cây, chè, kem, bánh', sortOrder: 7, active: true },
    { id: 8, name: 'Đồ uống', description: 'Nước ngọt, trà, cà phê, nước ép, sinh tố', sortOrder: 8, active: true },
    { id: 9, name: 'Món ăn kèm', description: 'Cơm, bún, mì, trứng, rau, nước chấm gọi thêm', sortOrder: 9, active: true },
  ];

  // [mã danh mục, tên món, giá (đ), mô tả, nhãn]
  const raw = [
    [1, 'Gỏi cuốn tôm thịt', 40000, '', []],
    [1, 'Chả giò chiên', 45000, '', []],
    [1, 'Gỏi ngó sen tôm thịt', 85000, '', []],
    [1, 'Salad rau củ', 50000, '', ['healthy']],
    [1, 'Salad bò', 75000, '', []],
    [1, 'Súp cua', 45000, '', []],
    [1, 'Súp hải sản', 55000, '', []],
    [1, 'Khoai tây chiên', 40000, '', ['healthy']],
    [1, 'Đậu hũ chiên giòn', 40000, '', ['healthy']],
    [1, 'Bắp xào bơ', 35000, '', ['healthy']],
    [1, 'Cánh gà chiên nước mắm', 80000, '', []],
    [1, 'Mực chiên giòn', 90000, '', []],
    [2, 'Cơm chiên dương châu', 55000, '', []],
    [2, 'Cơm chiên hải sản', 65000, '', []],
    [2, 'Cơm chiên trứng', 45000, '', []],
    [2, 'Cơm sườn nướng', 55000, '', []],
    [2, 'Cơm gà chiên nước mắm', 60000, '', []],
    [2, 'Cơm bò lúc lắc', 75000, '', []],
    [2, 'Mì xào hải sản', 70000, '', []],
    [2, 'Mì xào bò', 65000, '', []],
    [2, 'Bún thịt nướng', 55000, '', []],
    [2, 'Phở bò', 60000, '', []],
    [2, 'Phở gà', 55000, '', []],
    [2, 'Bò lúc lắc khoai tây', 140000, '', []],
    [2, 'Sườn non rim mặn ngọt', 105000, '', []],
    [2, 'Gà hấp lá chanh', 180000, '', []],
    [2, 'Cá kho tộ', 140000, '', []],
    [3, 'Tôm hấp bia', 180000, '', []],
    [3, 'Tôm rang muối', 170000, '', []],
    [3, 'Tôm sú nướng muối ớt', 190000, '', ['spicy']],
    [3, 'Tôm chiên bơ tỏi', 180000, '', []],
    [3, 'Mực hấp gừng', 130000, '', []],
    [3, 'Mực chiên nước mắm', 130000, '', []],
    [3, 'Mực nướng sa tế', 140000, '', ['spicy']],
    [3, 'Bạch tuộc nướng', 150000, '', []],
    [3, 'Nghêu hấp sả', 90000, '', []],
    [3, 'Sò điệp nướng mỡ hành', 120000, '', []],
    [3, 'Hàu nướng phô mai', 120000, '', []],
    [3, 'Hàu nướng mỡ hành', 110000, '', []],
    [3, 'Cá diêu hồng hấp xì dầu', 220000, '', []],
    [3, 'Cá nướng muối ớt', 200000, '', ['spicy']],
    [3, 'Cua rang me', 350000, '', []],
    [4, 'Lẩu thái hải sản', 350000, '', ['spicy']],
    [4, 'Lẩu thái chua cay', 320000, '', ['spicy']],
    [4, 'Lẩu bò', 350000, '', []],
    [4, 'Lẩu gà lá é', 330000, '', []],
    [4, 'Lẩu gà tiềm ớt hiểm', 340000, '', ['spicy']],
    [4, 'Lẩu cá kèo', 330000, '', []],
    [4, 'Lẩu cá thác lác', 320000, '', []],
    [4, 'Lẩu riêu cua', 320000, '', []],
    [4, 'Lẩu nấm', 280000, '', ['healthy']],
    [4, 'Lẩu kim chi', 300000, '', ['spicy']],
    [4, 'Lẩu hải sản chua cay', 360000, '', ['spicy']],
    [4, 'Lẩu dê', 380000, '', []],
    [5, 'Ba chỉ heo nướng', 110000, '', []],
    [5, 'Sườn heo nướng BBQ', 130000, '', []],
    [5, 'Sườn nướng mật ong', 125000, '', []],
    [5, 'Bò nướng lá lốt', 110000, '', []],
    [5, 'Bò cuộn nấm kim châm', 110000, '', []],
    [5, 'Bò nướng sa tế', 130000, '', ['spicy']],
    [5, 'Gà nướng muối ớt', 150000, '', ['spicy']],
    [5, 'Cánh gà nướng mật ong', 90000, '', []],
    [5, 'Đùi gà nướng BBQ', 85000, '', []],
    [5, 'Tôm nướng muối ớt', 170000, '', ['spicy']],
    [5, 'Ếch nướng sả ớt', 130000, '', ['spicy']],
    [5, 'Nầm bò nướng', 120000, '', []],
    [5, 'Lạp xưởng nướng đá', 90000, '', []],
    [5, 'Cá nướng giấy bạc', 180000, '', []],
    [5, 'Ba chỉ cuộn nấm', 110000, '', []],
    [6, 'Rau muống xào tỏi', 45000, '', ['healthy']],
    [6, 'Cải thìa xào dầu hào', 50000, '', []],
    [6, 'Bông cải xanh xào tỏi', 55000, '', ['healthy']],
    [6, 'Cải ngọt xào nấm', 50000, '', ['healthy']],
    [6, 'Rau củ luộc', 45000, '', ['healthy']],
    [6, 'Rau củ xào thập cẩm', 55000, '', ['healthy']],
    [6, 'Đậu que xào thịt bò', 75000, '', []],
    [6, 'Mướp xào lòng gà', 65000, '', []],
    [6, 'Nấm đùi gà xào bơ', 65000, '', ['healthy']],
    [6, 'Cải bó xôi xào tỏi', 55000, '', ['healthy']],
    [6, 'Đậu hũ sốt cà chua', 55000, '', ['healthy']],
    [6, 'Đậu hũ non sốt nấm', 60000, '', ['healthy']],
    [7, 'Trái cây thập cẩm', 60000, '', ['healthy']],
    [7, 'Dưa hấu', 30000, '', ['healthy']],
    [7, 'Xoài chín', 40000, '', ['healthy']],
    [7, 'Chè khúc bạch', 30000, '', []],
    [7, 'Chè đậu xanh', 25000, '', ['healthy']],
    [7, 'Chè thái', 30000, '', []],
    [7, 'Bánh flan', 25000, '', []],
    [7, 'Rau câu dừa', 25000, '', []],
    [7, 'Sữa chua', 20000, '', []],
    [7, 'Kem vani', 25000, '', []],
    [7, 'Kem socola', 25000, '', []],
    [7, 'Bánh tiramisu', 45000, '', []],
    [8, 'Coca-Cola', 15000, '', []],
    [8, 'Pepsi', 15000, '', []],
    [8, '7Up', 15000, '', []],
    [8, 'Sprite', 15000, '', []],
    [8, 'Trà đá', 5000, '', []],
    [8, 'Trà chanh', 20000, '', []],
    [8, 'Trà đào cam sả', 35000, '', []],
    [8, 'Trà tắc', 20000, '', []],
    [8, 'Cà phê đen', 25000, '', []],
    [8, 'Cà phê sữa', 30000, '', []],
    [8, 'Bạc xỉu', 30000, '', []],
    [8, 'Nước cam ép', 35000, '', []],
    [8, 'Nước ép dưa hấu', 35000, '', []],
    [8, 'Nước ép cà rốt', 35000, '', []],
    [8, 'Sinh tố bơ', 45000, '', []],
    [8, 'Sinh tố xoài', 45000, '', []],
    [8, 'Nước suối', 10000, '', []],
    [8, 'Nước khoáng có gas', 15000, '', []],
    [9, 'Cơm trắng', 10000, '', ['healthy']],
    [9, 'Cơm thêm', 10000, '', ['healthy']],
    [9, 'Mì gói', 10000, '', []],
    [9, 'Bún thêm', 10000, '', ['healthy']],
    [9, 'Bánh mì', 10000, '', ['healthy']],
    [9, 'Trứng ốp la', 10000, '', []],
    [9, 'Trứng luộc', 8000, '', []],
    [9, 'Kim chi', 15000, '', ['spicy']],
    [9, 'Dưa chua', 10000, '', ['healthy']],
    [9, 'Rau sống', 10000, '', ['healthy']],
    [9, 'Bánh tráng', 10000, '', ['healthy']],
    [9, 'Nước chấm hải sản', 10000, '', ['spicy']],
    [9, 'Nước mắm chua ngọt', 5000, '', []],
    [9, 'Phô mai thêm', 15000, '', []],
    [9, 'Nấm kim châm thêm', 20000, '', ['healthy']],
  ];
  // mỗi danh mục 5 món (giống backend: npm run db:menu-5)
  const KEEP = new Set(["Gỏi cuốn tôm thịt", "Chả giò chiên", "Salad rau củ", "Súp cua", "Khoai tây chiên", "Cơm chiên dương châu", "Cơm sườn nướng", "Mì xào hải sản", "Phở bò", "Bò lúc lắc khoai tây", "Tôm hấp bia", "Mực nướng sa tế", "Nghêu hấp sả", "Hàu nướng mỡ hành", "Cua rang me", "Lẩu thái hải sản", "Lẩu bò", "Lẩu gà lá é", "Lẩu nấm", "Lẩu kim chi", "Ba chỉ heo nướng", "Sườn heo nướng BBQ", "Bò nướng lá lốt", "Gà nướng muối ớt", "Ếch nướng sả ớt", "Rau muống xào tỏi", "Bông cải xanh xào tỏi", "Rau củ xào thập cẩm", "Đậu que xào thịt bò", "Đậu hũ sốt cà chua", "Trái cây thập cẩm", "Chè khúc bạch", "Bánh flan", "Kem vani", "Bánh tiramisu", "Coca-Cola", "Trà đào cam sả", "Cà phê sữa", "Nước cam ép", "Nước suối", "Cơm trắng", "Bánh mì", "Trứng ốp la", "Kim chi", "Rau sống"]);
  const menuItems = raw.filter(([, name]) => KEEP.has(name)).map(([categoryId, name, price, description, tags], i) => ({
    id: i + 1,
    categoryId,
    name,
    price,
    description,
    tags,
    ingredients: INGREDIENTS[name] || [],
    imageUrl: dishImage(name, i),
    available: true,
    active: true,
    prepMinutes: categoryId === 8 ? 3 : categoryId === 4 ? 15 : 10 + (i % 3) * 3,
    createdAt: new Date(now.getTime() - 80 * 864e5).toISOString(),
  }));

  const areas = ['Tầng 1', 'Tầng 1', 'Tầng 1', 'Tầng 1', 'Tầng 1', 'Tầng 1', 'Tầng 2', 'Tầng 2', 'Tầng 2', 'Tầng 2', 'Sân vườn', 'Sân vườn'];
  const tables = areas.map((area, i) => ({
    id: i + 1,
    name: `B${String(i + 1).padStart(2, '0')}`,
    area,
    seats: [2, 4, 4, 6, 4, 2, 4, 8, 4, 6, 4, 4][i],
    qrToken: token(r),
    status: 'AVAILABLE',
    active: true,
  }));

  const promotions = [
    { id: 1, code: 'CHAOMUNG10', name: 'Chào mừng khách mới', type: 'PERCENT', value: 10, maxDiscount: 50000, minOrder: 200000, startAt: new Date(now.getTime() - 30 * 864e5).toISOString(), endAt: new Date(now.getTime() + 60 * 864e5).toISOString(), usageLimit: 500, usedCount: 87, active: true },
    { id: 2, code: 'GIAM50K', name: 'Giảm 50.000đ cho hóa đơn từ 500.000đ', type: 'FIXED', value: 50000, maxDiscount: null, minOrder: 500000, startAt: new Date(now.getTime() - 10 * 864e5).toISOString(), endAt: new Date(now.getTime() + 20 * 864e5).toISOString(), usageLimit: 200, usedCount: 34, active: true },
    { id: 3, code: 'TET2026', name: 'Khuyến mãi Tết', type: 'PERCENT', value: 15, maxDiscount: 100000, minOrder: 300000, startAt: '2026-01-20T00:00:00.000Z', endAt: '2026-02-15T23:59:59.000Z', usageLimit: 1000, usedCount: 612, active: false },
  ];

  /* ---- Lịch sử 45 ngày để báo cáo, gợi ý, dự báo có dữ liệu ---- */
  const firstNames = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hải', 'Hương', 'Khoa', 'Linh', 'Mai', 'Nam', 'Ngọc', 'Phong', 'Quỳnh', 'Sơn', 'Tâm', 'Thảo', 'Trang', 'Tuấn', 'Vy'];
  const lastNames = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Võ', 'Đặng', 'Bùi', 'Đỗ'];
  const customers = Array.from({ length: 80 }, (_, i) => ({
    id: i + 1,
    fullName: `${lastNames[Math.floor(r() * 10)]} ${['Văn', 'Thị', 'Minh', 'Ngọc', 'Hoàng'][Math.floor(r() * 5)]} ${firstNames[Math.floor(r() * 20)]}`,
    phone: `09${String(10000000 + Math.floor(r() * 89999999))}`,
    createdAt: null,
    visitCount: 0,
    totalSpent: 0,
    lastVisitAt: null,
  }));

  // cặp món hay gọi cùng nhau => dữ liệu cho gợi ý
  const combos = [
    [12, 19, 19, 1],
    [5, 15, 4],
    [6, 2, 15],
    [7, 16],
    [13, 19, 3],
    [8, 11, 18],
    [10, 19, 22],
    [9, 7, 15],
  ];

  const sessions = [];
  const orders = [];
  const payments = [];
  const reviews = [];
  let sid = 1;
  let oid = 1;
  let iid = 1;
  let pid = 1;
  let rid = 1;
  const hourWeights = [11, 11, 12, 12, 12, 13, 13, 17, 18, 18, 19, 19, 19, 20, 20, 21];

  for (let d = 45; d >= 1; d--) {
    const day = new Date(now);
    day.setDate(day.getDate() - d);
    const dow = day.getDay();
    const base = 14 + Math.floor((45 - d) / 6);
    const count = Math.round(base * (dow === 0 || dow === 6 ? 1.45 : dow === 5 ? 1.2 : 1) * (0.85 + r() * 0.3));
    for (let k = 0; k < count; k++) {
      const hour = hourWeights[Math.floor(r() * hourWeights.length)];
      const opened = new Date(day);
      opened.setHours(hour, Math.floor(r() * 60), 0, 0);
      const closed = new Date(opened.getTime() + (45 + r() * 60) * 60000);
      const table = tables[Math.floor(r() * tables.length)];
      const cust = customers[Math.floor(r() * customers.length)];
      const guestCount = 1 + Math.floor(r() * Math.min(6, table.seats));
      const combo = combos[Math.floor(r() * combos.length)];
      const ids = [...combo];
      const extra = Math.floor(r() * 3);
      for (let e = 0; e < extra; e++) ids.push(1 + Math.floor(r() * menuItems.length));
      const counts = {};
      ids.forEach((id) => (counts[id] = (counts[id] || 0) + 1));
      const items = Object.entries(counts).map(([id, qty]) => {
        const m = menuItems[Number(id) - 1];
        return { id: iid++, menuItemId: m.id, name: m.name, price: m.price, quantity: qty * (m.categoryId === 4 ? Math.max(1, Math.floor(guestCount / 2)) : 1), note: '', status: 'SERVED', updatedAt: closed.toISOString() };
      });
      const subtotal = items.reduce((s, it) => s + it.price * it.quantity, 0);
      const total = subtotal;
      const s = { id: sid, tableId: table.id, mergedTableIds: [], customerId: cust.id, customerName: cust.fullName, phone: cust.phone, guestCount, status: 'CLOSED', token: `hist${sid}`, openedAt: opened.toISOString(), closedAt: closed.toISOString(), openedBy: null };
      sessions.push(s);
      orders.push({ id: oid, code: `DH${String(oid).padStart(6, '0')}`, sessionId: sid, tableId: table.id, createdBy: null, status: 'COMPLETED', note: '', createdAt: new Date(opened.getTime() + 5 * 60000).toISOString(), items });
      payments.push({ id: pid, code: `HD${String(pid).padStart(6, '0')}`, sessionId: sid, tableName: table.name, customerName: cust.fullName, items: items.map(({ name, price, quantity }) => ({ name, price, quantity })), subtotal, discount: 0, promoCode: null, total, amount: total, method: r() > 0.45 ? 'VIETQR' : 'CASH', status: 'PAID', splitLabel: null, cashierId: 5, createdAt: closed.toISOString(), paidAt: closed.toISOString() });
      cust.visitCount += 1;
      cust.totalSpent += total;
      cust.createdAt = cust.createdAt || opened.toISOString();
      cust.lastVisitAt = closed.toISOString();
      if (r() < 0.28) {
        const rating = r() < 0.7 ? 5 : r() < 0.6 ? 4 : r() < 0.6 ? 3 : 2;
        const comments = {
          5: ['Món ngon, phục vụ nhanh!', 'Lẩu Thái tuyệt vời, sẽ quay lại.', 'Không gian đẹp, nhân viên thân thiện.', 'Gọi món bằng QR tiện thật.'],
          4: ['Đồ ăn ngon, hơi đông vào giờ trưa.', 'Ổn, giá hợp lý.', 'Phở ngon, nước dùng đậm.'],
          3: ['Món ra hơi chậm.', 'Bình thường, cần cải thiện tốc độ.'],
          2: ['Chờ món lâu quá, gần 30 phút.', 'Món hơi mặn.'],
        }[rating];
        reviews.push({ id: rid++, sessionId: sid, customerName: cust.fullName, tableName: table.name, rating, foodRating: Math.min(5, rating + (r() > 0.6 ? 0 : 0)), serviceRating: Math.max(1, rating - (r() > 0.7 ? 1 : 0)), comment: comments[Math.floor(r() * comments.length)], createdAt: closed.toISOString() });
      }
      sid++;
      oid++;
      pid++;
    }
  }

  const logs = [
    { id: 1, userId: 1, username: 'admin', action: 'LOGIN', entity: 'auth', entityId: null, detail: 'Đăng nhập hệ thống', ip: '192.168.1.10', createdAt: new Date(now.getTime() - 3 * 3600e3).toISOString() },
    { id: 2, userId: 1, username: 'admin', action: 'UPDATE', entity: 'menu_item', entityId: 14, detail: 'Đánh dấu hết món: Lẩu bò nhúng giấm', ip: '192.168.1.10', createdAt: new Date(now.getTime() - 2.5 * 3600e3).toISOString() },
    { id: 3, userId: 1, username: 'admin', action: 'CREATE', entity: 'promotion', entityId: 2, detail: 'Tạo mã GIAM50K', ip: '192.168.1.10', createdAt: new Date(now.getTime() - 2 * 3600e3).toISOString() },
  ];

  return {
    version: 4,
    settings: { bankId: '970436', bankName: 'Vietcombank', accountNo: '0123456789', accountName: 'NHA HANG SMARTMENU', restaurantName: 'Bến Quê Restaurant', address: '123 Lê Lợi, Quận 1, TP.HCM', phone: '028 3822 0000', updatedAt: null, updatedBy: null },
    users,
    categories,
    menuItems,
    tables,
    promotions,
    customers: [],
    sessions: [],
    orders: [],
    requests: [],
    reviews: [],
    payments: [],
    logs: [],
    refreshTokens: [],
    seq: { users: 7, categories: 6, menuItems: menuItems.length + 1, tables: 13, promotions: 4, customers: 81, sessions: sid, orders: oid, items: iid, requests: 1, reviews: rid, payments: pid, logs: 4 },
  };
}