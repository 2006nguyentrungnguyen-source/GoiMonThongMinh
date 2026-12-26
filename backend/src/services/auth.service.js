const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db/knex');
const config = require('../config');
const AppError = require('../utils/AppError');

function findUser(where) {
  return db('users as u')
    .join('roles as r', 'r.id', 'u.role_id')
    .select('u.*', 'r.code as role_code', 'r.name as role_name')
    .where(where)
    .first();
}

function toUser(u) {
  return {
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    phone: u.phone,
    email: u.email || null,
    last_login_at: u.last_login_at || null,
    role: { id: u.role_id, code: u.role_code, name: u.role_name },
    is_locked: !!u.is_locked,
    is_fixed: !!u.is_fixed,
    created_at: u.created_at,
    updated_at: u.updated_at,
  };
}

async function login(username, password) {
  const user = await findUser({ 'u.username': username });
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Sai tên đăng nhập hoặc mật khẩu');
  }
  if (user.is_locked) throw new AppError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa');

  const token = jwt.sign(
    { sub: String(user.id), role: user.role_code, tv: user.token_version, typ: 'staff' },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn },
  );
  await db('users').where({ id: user.id }).update({ last_login_at: new Date() });
  const { iat, exp } = jwt.decode(token);
  return { access_token: token, expires_in: exp - iat, user: toUser(user) };
}

async function logout(userId) {
  await db('users').where({ id: userId }).increment('token_version', 1);
}

async function changePassword(user, oldPassword, newPassword) {
  if (!(await bcrypt.compare(oldPassword, user.password_hash))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Mật khẩu cũ không đúng');
  }
  await db('users')
    .where({ id: user.id })
    .update({ password_hash: await bcrypt.hash(newPassword, 10) });
}

async function updateProfile(userId, data) {
  await db('users').where({ id: userId }).update(data);
  return toUser(await findUser({ 'u.id': userId }));
}

module.exports = { findUser, toUser, login, logout, changePassword, updateProfile };
