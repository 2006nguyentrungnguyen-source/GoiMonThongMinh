const http = require('http');
const app = require('./app');
const config = require('./config');
const db = require('./db/knex');
const realtime = require('./realtime/hub');

const server = http.createServer(app);
realtime.attach(server); // WebSocket thời gian thực: ws://host/ws

async function start() {
  try {
    await db.raw('SELECT 1');
    console.log(`MySQL connected: ${config.db.host}:${config.db.port}/${config.db.name}`);
  } catch (err) {
    console.error('Không kết nối được MySQL:', err.message);
    process.exit(1);
  }

  server.listen(config.port, () => {
    console.log(`Server running at http://localhost:${config.port}/api/v1`);
    console.log(`WebSocket at ws://localhost:${config.port}/ws`);
  });
}

function shutdown() {
  server.close(() => db.destroy().then(() => process.exit(0)));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start();
