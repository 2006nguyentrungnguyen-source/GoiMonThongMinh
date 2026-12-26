const fs = require('fs');
const path = require('path');

/** Bổ sung cột/bảng cho chức năng quản lý: khu vực bàn, ca làm việc, phiếu chi, cài đặt, đánh giá chi tiết... */
exports.up = async function up(knex) {
  const sql = fs.readFileSync(path.join(__dirname, '../sql/002_manager_features.sql'), 'utf8');
  await knex.raw(sql);
};

exports.down = async function down(knex) {
  await knex.raw('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of ['cash_slips', 'restaurant_settings', 'session_merged_tables']) {
    await knex.schema.dropTableIfExists(table);
  }
  await knex.raw('ALTER TABLE payments DROP FOREIGN KEY fk_payments_refunded_by, DROP FOREIGN KEY fk_payments_shift');
  await knex.schema.dropTableIfExists('shifts');
  await knex.raw(`
    ALTER TABLE audit_logs DROP COLUMN ip;
    ALTER TABLE reviews DROP INDEX uq_reviews_session, DROP COLUMN food_rating, DROP COLUMN service_rating;
    ALTER TABLE service_requests DROP COLUMN note, DROP COLUMN payment_method;
    ALTER TABLE payments DROP COLUMN refund_reason, DROP COLUMN refund_method, DROP COLUMN refunded_by, DROP COLUMN shift_id;
    ALTER TABLE invoices DROP COLUMN promo_code, DROP COLUMN service_fee, DROP COLUMN vat_amount, DROP COLUMN split_label, DROP COLUMN items_json;
    ALTER TABLE promotions DROP COLUMN usage_limit;
    ALTER TABLE order_items DROP COLUMN started_at, DROP COLUMN ready_at, DROP COLUMN served_at;
    ALTER TABLE orders DROP CONSTRAINT chk_orders_type;
    DELETE FROM orders WHERE order_type = 'TAKEAWAY' AND table_session_id IS NOT NULL;
    UPDATE orders SET status = 'REJECTED' WHERE status IN ('CANCELLED', 'AWAITING_PAYMENT');
    ALTER TABLE orders DROP COLUMN note,
      MODIFY COLUMN status ENUM('PENDING','CONFIRMED','REJECTED','COMPLETED') NOT NULL DEFAULT 'PENDING',
      ADD CONSTRAINT chk_orders_type CHECK (
        (order_type = 'DINE_IN' AND table_session_id IS NOT NULL) OR
        (order_type = 'TAKEAWAY' AND table_session_id IS NULL));
    ALTER TABLE table_sessions DROP FOREIGN KEY fk_sessions_merged, DROP FOREIGN KEY fk_sessions_opened_by;
    DELETE FROM table_sessions WHERE table_id IS NULL;
    ALTER TABLE table_sessions DROP COLUMN session_type, DROP COLUMN pickup_code, DROP COLUMN customer_name,
      DROP COLUMN phone, DROP COLUMN guest_count, DROP COLUMN payment_requested, DROP COLUMN promo_code,
      DROP COLUMN merged_into, DROP COLUMN cancelled, DROP COLUMN cancel_reason, DROP COLUMN opened_by,
      MODIFY COLUMN table_id INT UNSIGNED NOT NULL;
    ALTER TABLE \`tables\` DROP COLUMN area, DROP COLUMN seats;
    ALTER TABLE dishes DROP COLUMN ingredients, DROP COLUMN prep_minutes, DROP COLUMN is_signature;
    ALTER TABLE categories DROP COLUMN description, DROP COLUMN sort_order, DROP COLUMN is_active;
    ALTER TABLE users DROP COLUMN email, DROP COLUMN last_login_at;
  `);
  await knex.raw('SET FOREIGN_KEY_CHECKS = 1');
};
