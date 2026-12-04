import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { APPEARANCE_ACK, BIKE_BIT, validAppearance, MAX_VISIBLE, POSE_BYTES, RADIUS, RECORD_BYTES, TICK_MS } from '../src/presence/protocol.js';
import { createStatsStore } from './stats.js';

const PORT = Number(process.env.PORT ?? 8787);
const MAX_BODY_BYTES = 16 * 1024;
const stats = createStatsStore();

function extractCountry(headers) {
  return (
    headers['cf-ipcountry'] ||
    headers['x-vercel-ip-country'] ||
    headers['cloudfront-viewer-country'] ||
    headers['x-country-code'] ||
    ''
  );
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const httpServer = createServer(async (req, res) => {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('ok\n');
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/stats' || url.pathname === '/stats/')) {
    const snap = stats.getSnapshot();
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`${snap.text}\n`);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/stats.json') {
    const snap = stats.getSnapshot();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(snap));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/stats') {
    try {
      const raw = await readBody(req);
      const data = JSON.parse(raw);
      const ok = stats.recordPing(data, extractCountry(req.headers));
      res.writeHead(ok ? 204 : 400);
      res.end();
    } catch {
      res.writeHead(400);
      res.end();
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found\n');
});

const server = new WebSocketServer({
  server: httpServer,
  maxPayload: POSE_BYTES,
  perMessageDeflate: false,
});

const peers = new Map();
let nextId = 0;

server.on('connection', (socket, req) => {
  if (peers.size >= 64) return socket.close(1013);
  while (peers.has(nextId)) nextId = (nextId + 1) % 256;
  const id = nextId;
  nextId = (id + 1) % 256;
  const peer = { socket, pose: null, x: 0, z: 0, last: -Infinity, connected: performance.now(), hadPeers: false };
  peers.set(id, peer);

  let visitId = '';
  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    peer.appearance = reqUrl.searchParams.get('appearance') === '1';
    if (peer.appearance) socket.send(APPEARANCE_ACK);
    visitId = reqUrl.searchParams.get('v') || '';
  } catch {
    visitId = '';
  }
  stats.wsConnect(`ws:${id}`, visitId);

  socket.on('error', () => socket.terminate());
  socket.on('close', () => {
    peers.delete(id);
    stats.wsDisconnect(`ws:${id}`);
  });
  socket.on('message', (data, binary) => {
    if (!binary || data.length !== POSE_BYTES || (peer.appearance ? !validAppearance(data[8]) : data[8] > BIKE_BIT)) return socket.close(1003);
    const now = performance.now();
    if (now - peer.last < TICK_MS / 2) return;
    peer.last = now;
    peer.pose = data;
    peer.x = data.readInt16LE(0) / 10;
    peer.z = data.readInt16LE(4) / 10;
  });
});

setInterval(() => {
  const now = performance.now();
  for (const self of peers.values()) {
    if (now - Math.max(self.connected, self.last) > 60000) {
      self.socket.terminate();
      continue;
    }
    if (!self.pose || self.socket.readyState !== WebSocket.OPEN || self.socket.bufferedAmount) continue;
    const nearby = [];
    for (const [id, other] of peers) {
      if (self === other || !other.pose || now - other.last > 2000) continue;
      const distance = (self.x - other.x) ** 2 + (self.z - other.z) ** 2;
      if (distance <= RADIUS ** 2) nearby.push({ id, distance, pose: other.pose });
    }
    nearby.sort((a, b) => a.distance - b.distance || a.id - b.id);
    const count = Math.min(MAX_VISIBLE, nearby.length);
    if (!count && !self.hadPeers) continue;
    const snapshot = Buffer.allocUnsafe(count * RECORD_BYTES);
    for (let i = 0; i < count; i++) {
      const offset = i * RECORD_BYTES;
      snapshot[offset] = nearby[i].id;
      nearby[i].pose.copy(snapshot, offset + 1);
      if (!self.appearance) snapshot[offset + POSE_BYTES] &= BIKE_BIT;
    }
    self.socket.send(snapshot);
    self.hadPeers = count > 0;
  }
}, TICK_MS).unref();

setInterval(() => {
  stats.updatePeaks();
  stats.flushSync();
}, 15_000).unref();

function shutdown() {
  stats.flushSync();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

httpServer.listen(PORT, () => {
  console.log(`Presence & stats listening on port ${PORT}`);
});
