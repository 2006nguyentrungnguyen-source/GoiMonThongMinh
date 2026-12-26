# SmartMenu Backend

Backend hệ thống gọi món bằng QR. Node.js + Express + MySQL (Knex cho migration/seed).

## Cài đặt

Yêu cầu: Node.js 18+, MySQL 8.

```bash
npm install
cp .env.example .env      # sửa DB_USER, DB_PASSWORD cho đúng máy
npm run db:create         # tạo database smartmenu (utf8mb4)
npm run migrate           # tạo 18 bảng theo docs/schema.sql
npm run seed              # vai trò, nhãn chay/cay, tài khoản Quản lý
npm run dev               # chạy server, tự khởi động lại khi sửa code
```

Kiểm tra: mở `http://localhost:3000/api/v1/health` → `{"success":true,"data":{"status":"ok","database":"connected",...}}`.

Tài khoản Quản lý mặc định: `quanly` / `123456` (đổi trong `.env`: `SEED_MANAGER_USERNAME`, `SEED_MANAGER_PASSWORD`).

## Xác thực (KAN-22)

- `POST /api/v1/auth/login` → `access_token` (JWT, hạn theo `JWT_EXPIRES_IN`). Gửi kèm header `Authorization: Bearer <token>`.
- `GET /api/v1/auth/me`, `POST /api/v1/auth/logout` (đăng xuất làm token cũ hết hiệu lực).
- Đặt `JWT_SECRET` trong `.env` là một chuỗi bí mật dài.
- Phân quyền route: `router.get('/users', authenticate, authorize('MANAGER'), ...)`. Quản lý luôn được qua.

## Lệnh

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Chạy server với nodemon |
| `npm start` | Chạy server |
| `npm run db:create` | Tạo database nếu chưa có |
| `npm run migrate` | Chạy migration mới |
| `npm run migrate:rollback` | Hủy toàn bộ migration (xóa các bảng) |
| `npm run seed` | Chạy seed (chạy lại nhiều lần không bị trùng) |
| `npm run db:reset` | Xóa bảng, tạo lại, seed lại |
| `npm test` | Chạy kiểm thử API (cần server đang chạy, xem mục Kiểm thử) |
| `npm run lint` | Kiểm tra code bằng ESLint |
| `npm run format` | Định dạng code bằng Prettier |

## Kiểm thử

Test gọi API thật nên cần MySQL đã migrate + seed và server đang chạy.

```bash
npm start                 # terminal 1 (không dùng npm run dev: nodemon khởi động lại làm test lỗi kết nối)
npm test                  # terminal 2: chạy lần lượt sprint2 rồi sprint3
```

Chạy riêng từng file: `node --test tests/sprint2.test.js`, `node --test tests/sprint3.test.js`.

- Kết quả đúng: sprint2 67 đạt, 1 bỏ qua; sprint3 50 đạt.
- Test chặn đăng nhập sai quá 10 lần chỉ chạy khi đặt `RATE_LIMIT_TEST=1`.
- Server ở địa chỉ khác: đặt `API_URL`, ví dụ `API_URL=http://localhost:3001/api/v1 npm test`.
- Test tạo dữ liệu có tiền tố `K42…` và tự dọn sau khi chạy.

## Tài liệu API

- `docs/openapi.yaml`: đặc tả đầy đủ (87 API, gồm cả phần chưa làm).
- `docs/swagger.html`: mở trực tiếp bằng trình duyệt để xem Swagger, không cần chạy server (cần Internet để tải giao diện Swagger UI). File chứa bản sao của `openapi.yaml`, sửa `openapi.yaml` xong phải cập nhật lại `swagger.html`.

## Cấu trúc thư mục

```
docs/                 schema.sql, ERD.png (KAN-14), openapi.yaml, swagger.html (KAN-15)
tests/                sprint2.test.js, sprint3.test.js (node:test, gọi API thật)
knexfile.js           cấu hình Knex
src/
  server.js           khởi động HTTP server, kiểm tra kết nối MySQL
  app.js              Express app: middleware, route /api/v1, xử lý lỗi
  config/             đọc biến môi trường
  db/
    knex.js           kết nối dùng chung
    sql/              file SQL lược đồ
    migrations/       migration (thêm file mới, không sửa file đã chạy)
    seeds/            dữ liệu mẫu
  routes/             khai báo route theo module
  controllers/        nhận request, gọi service, trả response
  services/           xử lý nghiệp vụ, truy vấn CSDL
  middlewares/        middleware dùng chung
  utils/              hàm tiện ích (response, AppError, asyncHandler)
```

## Quy ước code

**Đặt tên**
- File: `ten-module.loai.js`, ví dụ `category.routes.js`, `category.controller.js`, `category.service.js`.
- Biến, hàm: `camelCase`. Class: `PascalCase`. Hằng số: `UPPER_SNAKE_CASE`.
- Bảng, cột CSDL: `snake_case` số nhiều (`order_items`). JSON trả về giữ `snake_case` giống cột, đúng theo `docs/openapi.yaml`.
- URL: danh từ số nhiều, chữ thường, gạch ngang: `/api/v1/order-items/:id/cancel`.

**Phân lớp**
- `routes` → `controllers` → `services` → CSDL. Controller không viết SQL; service không đụng `req`, `res`.
- Mỗi module một bộ file route / controller / service, gắn vào `src/routes/index.js`.
- Handler async bọc bằng `asyncHandler` để lỗi tự chuyển tới middleware xử lý lỗi.

**Response** (khớp `docs/openapi.yaml`)
- Thành công: `ok(res, data)` → `{ "success": true, "data": ... }`; tạo mới dùng `ok(res, data, 201)`.
- Phân trang: `paged(res, rows, { page, limit, total })` → thêm `meta`.
- Lỗi: `throw new AppError(status, 'MA_LOI', 'Thông báo tiếng Việt')` → `{ "success": false, "error": { code, message } }`.

**CSDL**
- Truy vấn qua Knex (query builder) hoặc `knex.raw` có tham số `?`, không cộng chuỗi SQL.
- Thao tác ghi nhiều bảng (thanh toán, gộp/tách bàn…) chạy trong `db.transaction`.
- Đổi cấu trúc bảng: tạo migration mới (`npx knex migrate:make ten_thay_doi`), không sửa migration đã chạy.

**Git**
- Nhánh: `main` (chạy được), `feature/KAN-xx-mo-ta` cho từng task.
- Commit: `KAN-xx: mô tả ngắn`, ví dụ `KAN-29: CRUD danh mục`.
- Không commit `.env`, `node_modules/`, `uploads/`.
- Chạy `npm run lint` và `npm run format` trước khi commit.