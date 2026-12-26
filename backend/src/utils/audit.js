const db = require('../db/knex');

/**
 * Ghi nhật ký hoạt động. Không làm hỏng thao tác chính nếu ghi lỗi.
 * action: LOGIN, LOGOUT, CREATE, UPDATE, DELETE, PAYMENT, ...
 */
async function audit(conn, { userId = null, action, entity = null, entityId = null, detail = null, ip = null }) {
  try {
    await (conn || db)('audit_logs').insert({
      user_id: userId,
      action,
      entity_type: entity,
      entity_id: entityId,
      description: detail ? String(detail).slice(0, 500) : null,
      ip: ip ? String(ip).slice(0, 45) : null,
    });
  } catch (err) {
    console.error('[audit] không ghi được nhật ký:', err.message);
  }
}

/** Lấy IP người gọi từ request Express */
const ipOf = (req) => (req && (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()) || null;

/** Ghi nhật ký cho thao tác của nhân viên đang đăng nhập */
const auditReq = (req, action, entity, entityId, detail) =>
  audit(null, { userId: req.user?.id ?? null, action, entity, entityId, detail, ip: ipOf(req) });

module.exports = { audit, auditReq, ipOf };
