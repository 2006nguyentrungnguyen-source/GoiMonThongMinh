const mysql = require('mysql2/promise');
const config = require('../config');

async function main() {
  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
  });
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${config.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await conn.end();
  console.log(`Database "${config.db.name}" is ready`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
