const bcrypt = require('bcryptjs');
const db = require('../db/knex');
const AppError = require('../utils/AppError');
const { findUser, toUser } = require('./auth.service');

async function list({ q, role, isLocked, page, limit }) {
  const query = db('users as u').join('roles as r', 'r.id', 'u.role_id');
  if (q) {
    query.where((w) =>
      w.where('u.full_name', 'like', `%${q}%`).orWhere('u.username', 'like', `%${q}%`),
    );
  }
  if (role) query.where('r.code', role);
  if (isLocked !== undefined) query.where('u.is_locked', isLocked);

  const [{ total }] = await query.clone().count({ total: '*' });
  const rows = await query
    .select('u.*', 'r.code as role_code', 'r.name as role_name')
    .orderBy('u.id')
    .limit(limit)
    .offset((page - 1) * limit);
  return { rows: rows.map(toUser), total: Number(total) };
}

async function getById(id) {
  const user = await findUser({ 'u.id': id });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản');
  return user;
}

async function getStaff(id, message) {
  const user = await getById(id);
  if (user.is_fixed) throw new AppError(403, 'FIXED_ACCOUNT', message);
  return user;
}

async function roleId(code) {
  const role = await db('roles').where({ code }).first();
  return role.id;
}

async function create({ username, password, full_name, phone, email, role_code }) {
  const exists = await db('users').where({ username }).first();
  if (exists) throw new AppError(409, 'USERNAME_EXISTS', 'Tên đăng nhập đã tồn tại');

  const [id] = await db('users').insert({
    role_id: await roleId(role_code),
    username,
    password_hash: await bcrypt.hash(password, 10),
    full_name,
    phone: phone || null,
    email: email || null,
  });
  return toUser(await getById(id));
}

async function update(id, { full_name, phone, email, role_code }) {
  await getStaff(id, 'Không sửa được tài khoản Quản lý');
  await db('users')
    .where({ id })
    .update({
      full_name,
      phone: phone || null,
      ...(email !== undefined ? { email: email || null } : {}),
      role_id: await roleId(role_code),
    });
  return toUser(await getById(id));
}

async function remove(id) {
  await getStaff(id, 'Không xóa được tài khoản Quản lý');
  await db('users').where({ id }).del();
}

async function setLocked(id, isLocked, actorId) {
  const user = await getStaff(id, 'Không khóa được tài khoản Quản lý');
  await db.transaction(async (trx) => {
    const data = { is_locked: isLocked };
    if (isLocked) data.token_version = trx.raw('token_version + 1');
    await trx('users').where({ id }).update(data);
    await trx('audit_logs').insert({
      user_id: actorId,
      action: isLocked ? 'LOCK_ACCOUNT' : 'UNLOCK_ACCOUNT',
      entity_type: 'user',
      entity_id: id,
      description: `${isLocked ? 'Khóa' : 'Mở khóa'} tài khoản ${user.username}`,
    });
  });
  return toUser(await getById(id));
}

async function resetPassword(id, newPassword) {
  await getStaff(id, 'Tài khoản Quản lý tự đổi mật khẩu ở chức năng Đổi mật khẩu');
  await db('users')
    .where({ id })
    .update({
      password_hash: await bcrypt.hash(newPassword, 10),
      token_version: db.raw('token_version + 1'),
    });
}

function listRoles() {
  return db('roles').select('id', 'code', 'name').orderBy('id');
}

module.exports = { list, getById, create, update, remove, setLocked, resetPassword, listRoles };
