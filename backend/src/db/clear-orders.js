/**
 * Xóa toàn bộ dữ liệu gọi món (đơn, hóa đơn, thanh toán, phiên bàn, yêu cầu, đánh giá, ca, phiếu chi, khách hàng).
 * GIỮ NGUYÊN: thực đơn, danh mục, bàn & mã QR, nhân viên, khuyến mãi, cài đặt, nhật ký.
 * Chạy: npm run db:clear-orders
 */
const db = require('./knex');

const TABLES = ['payments', 'order_items', 'orders', 'invoices', 'service_requests', 'reviews', 'session_merged_tables', 'cash_slips', 'shifts', 'table_sessions', 'customers'];

(async () => {
  try {
    await db.raw('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of TABLES) {
      const [{ n }] = await db(t).count({ n: '*' });
      await db.raw('TRUNCATE TABLE ??', [t]);
      console.log(`- ${t}: đã xóa ${n} dòng`);
    }
    await db.raw('SET FOREIGN_KEY_CHECKS = 1');
    await db('tables').update({ status: 'EMPTY' });
    console.log('Xong: mọi bàn về trạng thái trống, mã đơn bắt đầu lại từ DH000001.');
  } catch (e) {
    console.error('Lỗi:', e.message);
    process.exitCode = 1;
  } finally {
    await db.raw('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    await db.destroy();
  }
})();
