const db = require('../db/knex');
const AppError = require('../utils/AppError');

function toOrderItem(i) {
  return {
    id: i.id,
    dish_id: i.dish_id,
    dish_name: i.dish_name,
    unit_price: Number(i.unit_price),
    quantity: i.quantity,
    note: i.note,
    status: i.status,
    cancel_reason: i.cancel_reason,
    invoice_id: i.invoice_id,
    created_at: i.created_at,
    updated_at: i.updated_at,
  };
}

function toOrder(o, items, { tableNumber, customer, createdBy }) {
  return {
    id: o.id,
    order_type: o.order_type,
    status: o.status,
    table_number: tableNumber || null,
    session_id: o.table_session_id,
    customer: customer
      ? { id: customer.id, full_name: customer.full_name, phone: customer.phone }
      : null,
    created_by: createdBy ? { id: createdBy.id, full_name: createdBy.full_name } : null,
    reject_reason: o.reject_reason,
    items: items.map(toOrderItem),
    total: items
      .filter((i) => i.status !== 'CANCELLED')
      .reduce((sum, i) => sum + Number(i.unit_price) * i.quantity, 0),
    created_at: o.created_at,
    handled_at: o.handled_at,
  };
}

async function createGuestOrder(guest, lines) {
  return db.transaction(async (trx) => {
    const session = await trx('table_sessions').where({ id: guest.session.id }).forUpdate().first();
    if (!session || session.status !== 'OPEN') {
      throw new AppError(401, 'SESSION_CLOSED', 'Phiên bàn đã kết thúc, vui lòng quét lại mã QR');
    }
    const customer = await trx('customers').where({ id: guest.customerId }).first();
    if (!customer) throw new AppError(401, 'UNAUTHORIZED', 'Phiên bàn không hợp lệ');
    const table = await trx('tables').where({ id: session.table_id }).first();

    const dishes = await trx('dishes').whereIn('id', [...new Set(lines.map((l) => l.dish_id))]);
    const byId = new Map(dishes.map((d) => [d.id, d]));

    const missing = [];
    const soldOut = [];
    lines.forEach((l, i) => {
      const dish = byId.get(l.dish_id);
      if (!dish) missing.push({ field: `items[${i}].dish_id`, message: 'Món không tồn tại' });
      else if (!dish.is_available) {
        soldOut.push({ field: `items[${i}].dish_id`, message: `${dish.name} đã hết` });
      }
    });
    if (missing.length) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', missing);
    }
    if (soldOut.length) {
      const names = [
        ...new Set(lines.map((l) => byId.get(l.dish_id)).filter((d) => !d.is_available)),
      ]
        .map((d) => d.name)
        .join(', ');
      throw new AppError(409, 'DISH_UNAVAILABLE', `Món đã hết: ${names}`, soldOut);
    }

    const [orderId] = await trx('orders').insert({
      order_type: 'DINE_IN',
      table_session_id: session.id,
      customer_id: customer.id,
      status: 'PENDING',
    });
    await trx('order_items').insert(
      lines.map((l) => {
        const dish = byId.get(l.dish_id);
        return {
          order_id: orderId,
          dish_id: dish.id,
          dish_name: dish.name,
          unit_price: dish.price,
          quantity: l.quantity,
          note: l.note,
          status: 'PENDING',
        };
      }),
    );

    const order = await trx('orders').where({ id: orderId }).first();
    const items = await trx('order_items').where({ order_id: orderId }).orderBy('id');
    return toOrder(order, items, { tableNumber: table.table_number, customer });
  });
}

module.exports = { toOrder, toOrderItem, createGuestOrder };
