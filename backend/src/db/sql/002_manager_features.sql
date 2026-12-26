-- Bổ sung cho đủ chức năng quản lý và nghiệp vụ nhân viên. Migration 002 chạy file này.

-- ===================== TÀI KHOẢN =====================
ALTER TABLE users
  ADD COLUMN email          VARCHAR(100) NULL AFTER phone,
  ADD COLUMN last_login_at  DATETIME     NULL AFTER token_version;

-- ===================== THỰC ĐƠN =====================
ALTER TABLE categories
  ADD COLUMN description  VARCHAR(255) NULL AFTER name,
  ADD COLUMN sort_order   INT          NOT NULL DEFAULT 0 AFTER description,
  ADD COLUMN is_active    BOOLEAN      NOT NULL DEFAULT TRUE AFTER sort_order;
UPDATE categories SET sort_order = id;

ALTER TABLE dishes
  ADD COLUMN ingredients   VARCHAR(1200) NULL AFTER description,          -- thành phần chính, cách nhau bằng dấu phẩy
  ADD COLUMN prep_minutes  SMALLINT UNSIGNED NOT NULL DEFAULT 10 AFTER image_url,
  ADD COLUMN is_signature  BOOLEAN NOT NULL DEFAULT FALSE AFTER prep_minutes;  -- nhãn "Đặc biệt"

-- ===================== BÀN & KHU VỰC =====================
ALTER TABLE `tables`
  ADD COLUMN area   VARCHAR(50)      NOT NULL DEFAULT 'Tầng 1' AFTER table_number,
  ADD COLUMN seats  TINYINT UNSIGNED NOT NULL DEFAULT 4 AFTER area;

-- Phiên phục vụ: dùng chung cho tại bàn và mang về (mang về không có bàn)
ALTER TABLE table_sessions
  MODIFY COLUMN table_id INT UNSIGNED NULL,
  ADD COLUMN session_type       ENUM('DINE_IN','TAKEAWAY') NOT NULL DEFAULT 'DINE_IN' AFTER id,
  ADD COLUMN pickup_code        VARCHAR(10)   NULL AFTER table_id,        -- MV001... với đơn mang về
  ADD COLUMN customer_name      VARCHAR(100)  NULL AFTER customer_id,
  ADD COLUMN phone              VARCHAR(15)   NULL AFTER customer_name,
  ADD COLUMN guest_count        SMALLINT UNSIGNED NOT NULL DEFAULT 1 AFTER phone,
  ADD COLUMN payment_requested  BOOLEAN       NOT NULL DEFAULT FALSE AFTER status,
  ADD COLUMN promo_code         VARCHAR(30)   NULL AFTER payment_requested,
  ADD COLUMN merged_into        INT UNSIGNED  NULL AFTER promo_code,       -- phiên đích khi gộp bàn
  ADD COLUMN cancelled          BOOLEAN       NOT NULL DEFAULT FALSE AFTER merged_into,
  ADD COLUMN cancel_reason      VARCHAR(255)  NULL AFTER cancelled,
  ADD COLUMN opened_by          INT UNSIGNED  NULL AFTER cancel_reason,
  ADD CONSTRAINT fk_sessions_merged    FOREIGN KEY (merged_into) REFERENCES table_sessions(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_sessions_opened_by FOREIGN KEY (opened_by)   REFERENCES users(id)          ON DELETE SET NULL;

CREATE TABLE session_merged_tables (                  -- các bàn đã gộp vào một phiên
  session_id  INT UNSIGNED NOT NULL,
  table_id    INT UNSIGNED NOT NULL,
  PRIMARY KEY (session_id, table_id),
  CONSTRAINT fk_smt_session FOREIGN KEY (session_id) REFERENCES table_sessions(id) ON DELETE CASCADE,
  CONSTRAINT fk_smt_table   FOREIGN KEY (table_id)   REFERENCES `tables`(id)        ON DELETE CASCADE
) ENGINE=InnoDB;

-- ===================== ĐƠN HÀNG =====================
ALTER TABLE orders DROP CONSTRAINT chk_orders_type;
ALTER TABLE orders
  MODIFY COLUMN status ENUM('PENDING','AWAITING_PAYMENT','CONFIRMED','REJECTED','CANCELLED','COMPLETED') NOT NULL DEFAULT 'PENDING',
  ADD COLUMN note VARCHAR(300) NULL AFTER status,
  ADD CONSTRAINT chk_orders_type CHECK (order_type = 'TAKEAWAY' OR table_session_id IS NOT NULL);

ALTER TABLE order_items
  ADD COLUMN started_at  DATETIME NULL AFTER invoice_id,
  ADD COLUMN ready_at    DATETIME NULL AFTER started_at,
  ADD COLUMN served_at   DATETIME NULL AFTER ready_at;

-- ===================== KHUYẾN MÃI =====================
ALTER TABLE promotions
  ADD COLUMN usage_limit INT UNSIGNED NULL AFTER min_order_amount;     -- NULL: không giới hạn

-- ===================== HÓA ĐƠN & THANH TOÁN =====================
ALTER TABLE invoices
  ADD COLUMN promo_code   VARCHAR(30)   NULL AFTER promotion_id,
  ADD COLUMN service_fee  DECIMAL(12,0) NOT NULL DEFAULT 0 AFTER discount_amount,
  ADD COLUMN vat_amount   DECIMAL(12,0) NOT NULL DEFAULT 0 AFTER service_fee,
  ADD COLUMN split_label  VARCHAR(50)   NULL AFTER total,
  ADD COLUMN items_json   TEXT          NULL AFTER split_label;        -- danh sách món lúc lập hóa đơn

-- Ca làm việc của thu ngân
CREATE TABLE shifts (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cashier_id     INT UNSIGNED  NULL,
  cashier_name   VARCHAR(100)  NOT NULL,
  opened_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at      DATETIME      NULL,
  opening_cash   DECIMAL(12,0) NOT NULL DEFAULT 0,               -- tiền đầu ca trong két
  counted_cash   DECIMAL(12,0) NULL,                             -- tiền đếm được khi đóng ca
  leave_cash     DECIMAL(12,0) NULL,                             -- để lại két cho ca sau
  submit_cash    DECIMAL(12,0) NULL,                             -- nộp cho quản lý
  note           VARCHAR(500)  NULL,
  status         ENUM('OPEN','PENDING','RECEIVED') NOT NULL DEFAULT 'OPEN',
  received_by    INT UNSIGNED  NULL,
  received_at    DATETIME      NULL,
  CONSTRAINT fk_shifts_cashier  FOREIGN KEY (cashier_id)  REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_shifts_received FOREIGN KEY (received_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_shifts_opened (opened_at),
  INDEX idx_shifts_status (status)
) ENGINE=InnoDB;

ALTER TABLE payments
  ADD COLUMN refund_reason  VARCHAR(255) NULL AFTER refunded_at,
  ADD COLUMN refund_method  ENUM('CASH','VIETQR') NULL AFTER refund_reason,
  ADD COLUMN refunded_by    INT UNSIGNED NULL AFTER refund_method,
  ADD COLUMN shift_id       INT UNSIGNED NULL AFTER refunded_by,
  ADD CONSTRAINT fk_payments_refunded_by FOREIGN KEY (refunded_by) REFERENCES users(id)  ON DELETE SET NULL,
  ADD CONSTRAINT fk_payments_shift       FOREIGN KEY (shift_id)    REFERENCES shifts(id) ON DELETE SET NULL;

-- Phiếu thu / chi tiền mặt trong ca
CREATE TABLE cash_slips (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shift_id     INT UNSIGNED  NOT NULL,
  type         ENUM('IN','OUT') NOT NULL,
  amount       DECIMAL(12,0) NOT NULL,
  reason       VARCHAR(255)  NOT NULL,
  created_by   INT UNSIGNED  NULL,
  status       ENUM('RECORDED','PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'RECORDED',
  decided_by   INT UNSIGNED  NULL,
  decided_at   DATETIME      NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_slips_shift   FOREIGN KEY (shift_id)   REFERENCES shifts(id) ON DELETE CASCADE,
  CONSTRAINT fk_slips_creator FOREIGN KEY (created_by) REFERENCES users(id)  ON DELETE SET NULL,
  CONSTRAINT fk_slips_decider FOREIGN KEY (decided_by) REFERENCES users(id)  ON DELETE SET NULL,
  CONSTRAINT chk_slips_amount CHECK (amount > 0),
  INDEX idx_slips_status (status)
) ENGINE=InnoDB;

-- ===================== CÀI ĐẶT =====================
CREATE TABLE restaurant_settings (                    -- luôn chỉ có 1 dòng (id = 1)
  id                          TINYINT UNSIGNED PRIMARY KEY,
  restaurant_name             VARCHAR(150)  NOT NULL DEFAULT 'Bến Quê Restaurant',
  address                     VARCHAR(255)  NULL,
  phone                       VARCHAR(20)   NULL,
  qr_image                    MEDIUMTEXT    NULL,                 -- ảnh mã QR nhận tiền (data URL)
  service_fee_percent         DECIMAL(5,2)  NOT NULL DEFAULT 0,
  vat_percent                 DECIMAL(5,2)  NOT NULL DEFAULT 0,
  no_fee_takeaway             BOOLEAN       NOT NULL DEFAULT TRUE, -- không tính phí phục vụ đơn mang về
  expense_approval_threshold  DECIMAL(12,0) NOT NULL DEFAULT 200000, -- phiếu chi từ mức này cần quản lý duyệt
  updated_by                  INT UNSIGNED  NULL,
  updated_at                  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
INSERT INTO restaurant_settings (id) VALUES (1);

-- ===================== TƯƠNG TÁC TẠI BÀN =====================
ALTER TABLE service_requests
  ADD COLUMN note            VARCHAR(200) NULL AFTER type,
  ADD COLUMN payment_method  ENUM('CASH','VIETQR') NULL AFTER note;

ALTER TABLE reviews
  ADD COLUMN food_rating     TINYINT UNSIGNED NULL AFTER rating,
  ADD COLUMN service_rating  TINYINT UNSIGNED NULL AFTER food_rating,
  ADD CONSTRAINT uq_reviews_session UNIQUE (table_session_id);

-- ===================== NHẬT KÝ =====================
ALTER TABLE audit_logs
  ADD COLUMN ip VARCHAR(45) NULL AFTER description;