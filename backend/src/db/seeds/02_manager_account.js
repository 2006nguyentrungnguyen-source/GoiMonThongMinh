const bcrypt = require('bcryptjs');
const config = require('../../config');

exports.seed = async function seed(knex) {
  const exists = await knex('users').where({ username: config.seed.managerUsername }).first();
  if (exists) return;

  const role = await knex('roles').where({ code: 'MANAGER' }).first();
  await knex('users').insert({
    role_id: role.id,
    username: config.seed.managerUsername,
    password_hash: await bcrypt.hash(config.seed.managerPassword, 10),
    full_name: 'Quản lý',
    is_fixed: true,
  });
};
