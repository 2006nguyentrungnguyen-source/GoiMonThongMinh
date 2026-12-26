const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db/knex');

/**
 * WebSocket thời gian thực (xem frontend/docs/api/websocket.md).
 * Nhân viên: ws://host/ws?token=<JWT nhân viên>  -> phòng "staff"
 * Khách:     ws://host/ws?sessionToken=<JWT khách> -> phòng "session:<id>"
 */
const clients = new Set();

async function identify(url) {
  const token = url.searchParams.get('token');
  const sessionToken = url.searchParams.get('sessionToken');
  try {
    if (token) {
      const p = jwt.verify(token, config.jwt.secret);
      if (p.typ !== 'staff') return null;
      const user = await db('users').where({ id: Number(p.sub) }).first();
      if (!user || user.is_locked || user.token_version !== p.tv) return null;
      return { kind: 'staff', userId: user.id };
    }
    if (sessionToken) {
      const p = jwt.verify(sessionToken, config.jwt.secret);
      if (p.typ !== 'guest') return null;
      let session = await db('table_sessions').where({ id: Number(p.sub) }).first();
      if (!session || (p.st !== undefined && p.st !== new Date(session.started_at).getTime())) return null;
      while (session && session.status === 'CLOSED' && session.merged_into) {
        session = await db('table_sessions').where({ id: session.merged_into }).first();
      }
      return session ? { kind: 'guest', sessionId: session.id } : null;
    }
  } catch {
    return null;
  }
  return null;
}

function attach(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.replace(/\/+$/, '') !== '/ws') {
      socket.destroy();
      return;
    }
    const who = await identify(url);
    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!who) {
        ws.close(4401, 'UNAUTHORIZED');
        return;
      }
      ws.who = who;
      ws.alive = true;
      clients.add(ws);
      ws.on('message', (raw) => {
        ws.alive = true;
        try {
          if (JSON.parse(raw).event === 'ping') ws.send(JSON.stringify({ event: 'pong' }));
        } catch {
          /* bỏ qua message lỗi */
        }
      });
      ws.on('close', () => clients.delete(ws));
      ws.on('error', () => clients.delete(ws));
    });
  });

  // đóng kết nối không còn ping sau ~60 giây
  const timer = setInterval(() => {
    for (const ws of clients) {
      if (!ws.alive) {
        ws.terminate();
        clients.delete(ws);
      } else ws.alive = false;
    }
  }, 30000);
  timer.unref();
  return wss;
}

/** audience: { staff?: boolean, sessionIds?: number[], all?: boolean } */
function emit(event, data, audience = { staff: true }) {
  const msg = JSON.stringify({ event, data, ts: new Date().toISOString() });
  for (const ws of clients) {
    const w = ws.who;
    const hit =
      audience.all ||
      (w.kind === 'staff' && audience.staff) ||
      (w.kind === 'guest' && (audience.sessionIds || []).includes(w.sessionId));
    if (hit && ws.readyState === 1) ws.send(msg);
  }
}

/** Chuyển khách của phiên nguồn sang phòng phiên đích (khi gộp bàn) */
function moveGuests(fromSessionId, toSessionId) {
  for (const ws of clients) {
    if (ws.who.kind === 'guest' && ws.who.sessionId === fromSessionId) ws.who.sessionId = toSessionId;
  }
}

module.exports = { attach, emit, moveGuests };
