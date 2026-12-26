-- KAN-14: CSDL MySQL - Hệ thống gọi món bằng QR (SmartMenu)
-- MySQL 8.0+, InnoDB, utf8mb4

DROP DATABASE IF EXISTS smartmenu;
CREATE DATABASE smartmenu CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE smartmenu;

-- ===================== TÀI KHOẢN =====================

CREATE TABLE roles (
  id          TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code        VARCHAR(20)  NOT NULL UNIQUE,          -- WAITER, KITCHEN, CASHIER, MANAGER
  name        VARCHAR(50)  NOT NULL
) ENGINE=InnoDB;

CREATE TABLE users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_id        TINYINT UNSIGNED NOT NULL,
  username       VARCHAR(50)  NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,
  full_name      VARCHAR(100) NOT NULL,
  phone          VARCHAR(15)  NULL,
  is_locked      BOOLEAN      NOT NULL DEFAULT FALSE,
  is_fixed       BOOLEAN      NOT NULL DEFAULT FALSE,  -- tài khoản Quản lý cố định: không xóa/khóa
  token_version  INT UNSIGNED NOT NULL DEFAULT 0,      -- tăng khi khóa / đặt lại mật khẩu => đăng xuất ngay
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB;

-- ===================== KHÁCH HÀNG =====================

CREATE TABLE customers (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name   VARCHAR(100) NOT NULL,
  phone       VARCHAR(15)  NOT NULL UNIQUE,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ===================== THỰC ĐƠN =====================

CREATE TABLE categories (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE dishes (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id   INT UNSIGNED  NOT NULL,
  name          VARCHAR(150)  NOT NULL,
  description   TEXT          NULL,
  price         DECIMAL(12,0) NOT NULL,
  image_url     VARCHAR(255)  NULL,
  is_available  BOOLEAN       NOT NULL DEFAULT TRUE,   -- Bếp báo hết / còn món
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_dishes_category FOREIGN KEY (category_id) REFERENCES categories(id),
  CONSTRAINT chk_dishes_price CHECK (price >= 0),
  INDEX idx_dishes_name (name)
) ENGINE=InnoDB;

CREATE TABLE tags (
  id    TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code  VARCHAR(20) NOT NULL UNIQUE,                  -- VEGETARIAN, SPICY
  name  VARCHAR(50) NOT NULL                          -- Chay, Cay
) ENGINE=InnoDB;

CREATE TABLE dish_tags (                              -- bảng nối món ăn - nhãn (n-n)
  dish_id  INT UNSIGNED     NOT NULL,
  tag_id   TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (dish_id, tag_id),
  CONSTRAINT fk_dish_tags_dish FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE,
  CONSTRAINT fk_dish_tags_tag  FOREIGN KEY (tag_id)  REFERENCES tags(id)   ON DELETE CASCADE
) ENGINE=InnoDB;

-- ===================== BÀN & PHIÊN BÀN =====================

CREATE TABLE `tables` (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  table_number VARCHAR(20)  NOT NULL UNIQUE,
  qr_token    CHAR(32)     NOT NULL UNIQUE,           -- mã riêng in trong QR
  status      ENUM('EMPTY','OCCUPIED','WAITING_PAYMENT') NOT NULL DEFAULT 'EMPTY',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE table_sessions (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  table_id     INT UNSIGNED NOT NULL,
  customer_id  INT UNSIGNED NULL,                      -- khách nhập thông tin đầu tiên
  status       ENUM('OPEN','CLOSED') NOT NULL DEFAULT 'OPEN',
  started_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at     DATETIME     NULL,
  CONSTRAINT fk_sessions_table    FOREIGN KEY (table_id)    REFERENCES `tables`(id),
  CONSTRAINT fk_sessions_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  INDEX idx_sessions_table_status (table_id, status),
  INDEX idx_sessions_started (started_at)
) ENGINE=InnoDB;

-- ===================== KHUYẾN MÃI =====================

CREATE TABLE promotions (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code              VARCHAR(30)   NOT NULL UNIQUE,
  description       VARCHAR(255)  NULL,
  discount_type     ENUM('PERCENT','AMOUNT') NOT NULL,
  discount_value    DECIMAL(12,0) NOT NULL,
  max_discount      DECIMAL(12,0) NULL,               -- trần giảm cho loại PERCENT
  min_order_amount  DECIMAL(12,0) NOT NULL DEFAULT 0, -- điều kiện áp dụng
  start_at          DATETIME      NOT NULL,
  end_at            DATETIME      NOT NULL,
  is_active         BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_promo_value  CHECK (discount_value > 0),
  CONSTRAINT chk_promo_pct    CHECK (discount_type <> 'PERCENT' OR discount_value <= 100),
  CONSTRAINT chk_promo_period CHECK (end_at > start_at)
) ENGINE=InnoDB;

-- ===================== ĐƠN HÀNG =====================

CREATE TABLE orders (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_type        ENUM('DINE_IN','TAKEAWAY') NOT NULL DEFAULT 'DINE_IN',
  table_session_id  INT UNSIGNED NULL,                 -- NULL với đơn mang về
  customer_id       INT UNSIGNED NULL,
  created_by        INT UNSIGNED NULL,                 -- NULL: khách tự gọi; có giá trị: nhân viên gọi hộ / tạo đơn mang về
  status            ENUM('PENDING','CONFIRMED','REJECTED','COMPLETED') NOT NULL DEFAULT 'PENDING',
  reject_reason     VARCHAR(255) NULL,
  handled_by        INT UNSIGNED NULL,                 -- nhân viên xác nhận / từ chối
  handled_at        DATETIME     NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_session    FOREIGN KEY (table_session_id) REFERENCES table_sessions(id),
  CONSTRAINT fk_orders_customer   FOREIGN KEY (customer_id)      REFERENCES customers(id) ON DELETE SET NULL,
  CONSTRAINT fk_orders_created_by FOREIGN KEY (created_by)       REFERENCES users(id)     ON DELETE SET NULL,
  CONSTRAINT fk_orders_handled_by FOREIGN KEY (handled_by)       REFERENCES users(id)     ON DELETE SET NULL,
  CONSTRAINT chk_orders_type CHECK (
    (order_type = 'DINE_IN'  AND table_session_id IS NOT NULL) OR
    (order_type = 'TAKEAWAY' AND table_session_id IS NULL)
  ),
  INDEX idx_orders_status (status),
  INDEX idx_orders_created (created_at)
) ENGINE=InnoDB;

-- ===================== HÓA ĐƠN & THANH TOÁN =====================

CREATE TABLE invoices (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code              VARCHAR(20)   NOT NULL UNIQUE,     -- mã hóa đơn (dùng cho nội dung VietQR)
  order_type        ENUM('DINE_IN','TAKEAWAY') NOT NULL,
  table_session_id  INT UNSIGNED  NULL,                -- NULL với đơn mang về
  promotion_id      INT UNSIGNED  NULL,
  subtotal          DECIMAL(12,0) NOT NULL DEFAULT 0,
  discount_amount   DECIMAL(12,0) NOT NULL DEFAULT 0,
  total             DECIMAL(12,0) NOT NULL DEFAULT 0,
  status            ENUM('UNPAID','PAID','CANCELLED') NOT NULL DEFAULT 'UNPAID',
  cashier_id        INT UNSIGNED  NULL,
  paid_at           DATETIME      NULL,
  cancel_reason     VARCHAR(255)  NULL,
  cancelled_by      INT UNSIGNED  NULL,
  cancelled_at      DATETIME      NULL,
  created_at        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_invoices_session   FOREIGN KEY (table_session_id) REFERENCES table_sessions(id),
  CONSTRAINT fk_invoices_promotion FOREIGN KEY (promotion_id)     REFERENCES promotions(id) ON DELETE SET NULL,
  CONSTRAINT fk_invoices_cashier   FOREIGN KEY (cashier_id)       REFERENCES users(id)      ON DELETE SET NULL,
  CONSTRAINT fk_invoices_cancelled FOREIGN KEY (cancelled_by)     REFERENCES users(id)      ON DELETE SET NULL,
  CONSTRAINT chk_invoices_amount CHECK (subtotal >= 0 AND discount_amount >= 0 AND total >= 0),
  INDEX idx_invoices_status_paid (status, paid_at),
  INDEX idx_invoices_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE order_items (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id       INT UNSIGNED  NOT NULL,              -- đổi khi gộp / chuyển / tách bàn
  dish_id        INT UNSIGNED  NULL,                  -- NULL nếu món đã bị xóa khỏi thực đơn
  dish_name      VARCHAR(150)  NOT NULL,              -- lưu lại tên, giá lúc gọi
  unit_price     DECIMAL(12,0) NOT NULL,
  quantity       SMALLINT UNSIGNED NOT NULL,
  note           VARCHAR(255)  NULL,
  status         ENUM('PENDING','CONFIRMED','COOKING','DONE','SERVED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  -- PENDING: chờ xác nhận | CONFIRMED: chờ làm | COOKING: đang nấu
  -- DONE: chờ mang ra / chờ lấy | SERVED: đã mang ra / đã giao | CANCELLED: đã hủy / bị từ chối
  cancel_reason  VARCHAR(255)  NULL,
  cancelled_by   INT UNSIGNED  NULL,                  -- NULL + CANCELLED: khách tự hủy
  invoice_id     INT UNSIGNED  NULL,                  -- hóa đơn chứa món (hỗ trợ tách hóa đơn)
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_items_order     FOREIGN KEY (order_id)     REFERENCES orders(id)   ON DELETE CASCADE,
  CONSTRAINT fk_items_dish      FOREIGN KEY (dish_id)      REFERENCES dishes(id)   ON DELETE SET NULL,
  CONSTRAINT fk_items_cancelled FOREIGN KEY (cancelled_by) REFERENCES users(id)    ON DELETE SET NULL,
  CONSTRAINT fk_items_invoice   FOREIGN KEY (invoice_id)   REFERENCES invoices(id) ON DELETE SET NULL,
  CONSTRAINT chk_items_qty   CHECK (quantity > 0),
  CONSTRAINT chk_items_price CHECK (unit_price >= 0),
  INDEX idx_items_status_created (status, created_at),
  INDEX idx_items_dish (dish_id)
) ENGINE=InnoDB;

CREATE TABLE payments (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id     INT UNSIGNED  NOT NULL,
  method         ENUM('CASH','VIETQR') NOT NULL,
  amount         DECIMAL(12,0) NOT NULL,
  cash_received  DECIMAL(12,0) NULL,                  -- tiền khách đưa (tiền mặt)
  change_amount  DECIMAL(12,0) NULL,                  -- tiền thối
  status         ENUM('PENDING','SUCCESS','FAILED','REFUNDED') NOT NULL DEFAULT 'PENDING',
  confirmed_by   INT UNSIGNED  NULL,                  -- thu ngân xác nhận đã thu
  confirmed_at   DATETIME      NULL,
  refunded_at    DATETIME      NULL,
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_invoice   FOREIGN KEY (invoice_id)   REFERENCES invoices(id),
  CONSTRAINT fk_payments_confirmed FOREIGN KEY (confirmed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_payments_amount CHECK (amount >= 0),
  INDEX idx_payments_invoice (invoice_id)
) ENGINE=InnoDB;

CREATE TABLE bank_settings (
  id              TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  bank_bin        VARCHAR(10)  NOT NULL,              -- mã BIN ngân hàng theo chuẩn VietQR
  bank_name       VARCHAR(100) NOT NULL,
  account_number  VARCHAR(30)  NOT NULL,
  account_name    VARCHAR(100) NOT NULL,
  updated_by      INT UNSIGNED NULL,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_bank_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ===================== TƯƠNG TÁC TẠI BÀN =====================

CREATE TABLE service_requests (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  table_session_id  INT UNSIGNED NOT NULL,
  type              ENUM('CALL_STAFF','REQUEST_PAYMENT') NOT NULL,
  status            ENUM('PENDING','DONE') NOT NULL DEFAULT 'PENDING',
  handled_by        INT UNSIGNED NULL,
  handled_at        DATETIME     NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_requests_session FOREIGN KEY (table_session_id) REFERENCES table_sessions(id),
  CONSTRAINT fk_requests_handler FOREIGN KEY (handled_by)       REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_requests_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE reviews (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  table_session_id  INT UNSIGNED NOT NULL,
  customer_id       INT UNSIGNED NULL,
  rating            TINYINT UNSIGNED NOT NULL,
  comment           TEXT         NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reviews_session  FOREIGN KEY (table_session_id) REFERENCES table_sessions(id),
  CONSTRAINT fk_reviews_customer FOREIGN KEY (customer_id)      REFERENCES customers(id) ON DELETE SET NULL,
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  INDEX idx_reviews_created (created_at)
) ENGINE=InnoDB;

-- ===================== NHẬT KÝ =====================

CREATE TABLE audit_logs (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      INT UNSIGNED NULL,
  action       VARCHAR(50)  NOT NULL,                 -- CANCEL_ITEM, CONFIRM_PAYMENT, CHANGE_PRICE, LOCK_ACCOUNT, CANCEL_INVOICE...
  entity_type  VARCHAR(50)  NULL,                     -- order_item, invoice, dish, user...
  entity_id    INT UNSIGNED NULL,
  description  VARCHAR(500) NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_logs_created (created_at),
  INDEX idx_logs_user_action (user_id, action)
) ENGINE=InnoDB;

-- ===================== DỮ LIỆU DANH MỤC CỐ ĐỊNH =====================

INSERT INTO roles (code, name) VALUES
  ('WAITER',  'Nhân viên phục vụ'),
  ('KITCHEN', 'Bếp'),
  ('CASHIER', 'Thu ngân'),
  ('MANAGER', 'Quản lý');

INSERT INTO tags (code, name) VALUES
  ('VEGETARIAN', 'Chay'),
  ('SPICY',      'Cay');
