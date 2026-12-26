const fs = require('fs');
const path = require('path');

const TABLES = [
  'audit_logs',
  'reviews',
  'service_requests',
  'bank_settings',
  'payments',
  'order_items',
  'invoices',
  'orders',
  'promotions',
  'table_sessions',
  'tables',
  'dish_tags',
  'tags',
  'dishes',
  'categories',
  'customers',
  'users',
  'roles',
];

exports.up = async function up(knex) {
  const sql = fs.readFileSync(path.join(__dirname, '../sql/001_init_schema.sql'), 'utf8');
  await knex.raw(sql);
};

exports.down = async function down(knex) {
  await knex.raw('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of TABLES) {
    await knex.schema.dropTableIfExists(table);
  }
  await knex.raw('SET FOREIGN_KEY_CHECKS = 1');
};
