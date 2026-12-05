import { createRoomSports } from './sports.js';
import { SPORTS_ACK, SPORT_ACTION_BYTES, SPORTS_TICK_MS, decodeSportAction } from '../src/presence/protocol.js';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { APPEARANCE_ACK, REACTIONS_ACK, REACTION_HI_BIT, BIKE_BIT, validAppearance, MAX_VISIBLE, POSE_BYTES, RADIUS, RECORD_BYTES, TICK_MS } from '../src/presence/protocol.js';
import { createLectureLeaderboard } from './leaderboard.js';
import { createStatsStore } from './stats.js';
import { createOriginAllowlist } from './origins.js';
import { isValidPose } from './terrain.js';

const PORT = Number(process.env.PORT ?? 8787);
const MAX_BODY_BYTES = 16 * 1024;
const isAllowedOrigin = createOriginAllowlist(process.env.ALLOWED_ORIGINS);
let statsDb;
if (process.env.DATABASE_URL) {
  try {
    const { createStatsDb } = await import('./db.js');
    statsDb = await createStatsDb(process.env.DATABASE_URL);
  } catch (err) {
    console.error('[stats] Could not connect to the stats database, using the local file only:', err);
  }
}
const stats = createStatsStore({ db: statsDb });
await stats.init();
const lecture = await createLectureLeaderboard({ db: statsDb });

function extractCountry(headers) {
  return (
    headers['cf-ipcountry'] ||
    headers['x-vercel-ip-country'] ||
    headers['cloudfront-viewer-country'] ||
    headers['x-country-code'] ||
    ''
  );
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
  const { origin } = req.headers;
  const allowedOrigin = isAllowedOrigin(origin);
  res.setHeader('Vary', 'Origin');
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (origin !== undefined && !allowedOrigin &&
      (req.method === 'POST' || req.method === 'OPTIONS') &&
      (url.pathname === '/api/leaderboard/lecture' || url.pathname === '/api/stats')) {
    res.writeHead(403);
    res.end();
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (url.pathname === '/api/leaderboard/lecture') {
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'GET') return json(200, lecture.snapshot());
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST, OPTIONS');
      return json(405, { error: 'Method not allowed.' });
    }
    const proxyIp = process.env.RENDER && req.headers['x-forwarded-for']?.split(',').at(-1)?.trim();
    const ip = proxyIp || req.socket.remoteAddress || 'unknown';
    if (!lecture.allowSubmission(ip)) {
      res.setHeader('Retry-After', '60');
      return json(429, { error: 'Try again in a minute.' });
    }
    let data;
    try {
      data = JSON.parse(await readBody(req, 1024));
    } catch {
      if (!res.destroyed) json(400, { error: 'Invalid submission.' });
      return;
    }
    try {
      const { status, body } = await lecture.submit(data);
      return json(status, body);
    } catch (error) {
      console.error('[lecture] Could not save submission:', error);
      return json(503, { error: 'Leaderboard unavailable.' });
    }
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Online': String(totalPeers), 'Access-Control-Expose-Headers': 'X-Online' });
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
  verifyClient: ({ req }, done) => {
    const { origin } = req.headers;
    if (origin === undefined || isAllowedOrigin(origin)) done(true);
    else done(false, 403);
  },
});

const rooms = new Map();
const scratch = Buffer.allocUnsafe(MAX_VISIBLE * RECORD_BYTES);
let totalPeers = 0;

server.on('connection', (socket, req) => {
  const params = new URL(req.url || '/', 'http://localhost').searchParams;
  let name = params.get('room');
  if (!name) {
    let shard = 1;
    while (rooms.get(`campus-${shard}`)?.peers.size === 64) shard++;
    name = `campus-${shard}`;
  }
  let room = rooms.get(name);
  if (!room) {
    room = { peers: new Map(), nextId: 0, sports: undefined };
    rooms.set(name, room);
  }
  const { peers } = room;
  if (peers.size === 64) return socket.close(1013);
  while (peers.has(room.nextId)) room.nextId = (room.nextId + 1) % 255;
  const id = room.nextId;
  room.nextId = (id + 1) % 255;
  const peer = { id, socket, pose: null, x: 0, z: 0, last: -Infinity, connected: performance.now(),
    outbound: Buffer.allocUnsafe(scratch.length), sending: false, hadPeers: false, appearance: ['1', '2'].includes(params.get('appearance') ?? ''), reactions: params.get('appearance') === '2' };
  peer.sports = params.get('sports') === '1';
  peer.sportSeen = [undefined, undefined];
  peer.lastSport = -Infinity;
  if (peer.sports) room.sports ??= createRoomSports();
  peers.set(id, peer);
  totalPeers++;
  if (peer.appearance) socket.send(peer.reactions ? REACTIONS_ACK : APPEARANCE_ACK);
  if (peer.sports) socket.send(`${SPORTS_ACK}${id}`);
  stats.wsConnect(socket, params.get('v'));

  socket.on('error', () => socket.terminate());
  socket.on('close', () => {
    peers.delete(id);
    stats.wsDisconnect(socket);
    totalPeers--;
    if (!peers.size) rooms.delete(name);
  });
  socket.on('message', (data, binary) => {
    const now = performance.now();
    if (binary && data.length === SPORT_ACTION_BYTES && peer.sports) {
      if (now - peer.lastSport < 70) return;
      const message = decodeSportAction(new DataView(data.buffer, data.byteOffset, data.byteLength));
      if (!message) return socket.close(1003);
      peer.lastSport = now;
      room.sports.action(peer, message, now);
      return;
    }
    if (!binary || data.length !== POSE_BYTES || (peer.appearance ? !validAppearance(data[8]) || (!peer.reactions && data[8] & REACTION_HI_BIT) : data[8] > BIKE_BIT)) return socket.close(1003);
    if (now - peer.last < TICK_MS / 2) return;
    const x = data.readInt16LE(0) / 10, z = data.readInt16LE(4) / 10;
    const y = data.readInt16LE(2) / 10;
    if (!isValidPose(x, y, z)) return;
    const dt = (now - peer.last) / 1000;
    const speed = Math.hypot(x - peer.x, z - peer.z) / dt;
    peer.vx = peer.pose && speed <= 16 ? (x - peer.x) / dt : 0;
    peer.vz = peer.pose && speed <= 16 ? (z - peer.z) / dt : 0;
    peer.last = now;
    peer.pose = data;
    peer.x = x;
    peer.z = z;
    peer.y = y;
    peer.heading = data[6] * Math.PI * 2 / 256;
    peer.flags = data[8];
  });
});

function broadcast(peers, now) {
  const grid = new Map();
  for (const peer of peers.values()) {
    if (!peer.pose || now - peer.last > 2000) continue;
    const key = Math.floor(peer.x / RADIUS) * 256 + Math.floor(peer.z / RADIUS);
    let cell = grid.get(key);
    if (!cell) grid.set(key, cell = []);
    cell.push(peer);
  }
  for (const self of peers.values()) {
    if (now - Math.max(self.connected, self.last) > 60000) {
      self.socket.terminate();
      continue;
    }
    if (!self.pose || self.socket.readyState !== WebSocket.OPEN || self.sending || self.socket.bufferedAmount) continue;
    const nearby = [];
    const cx = Math.floor(self.x / RADIUS), cz = Math.floor(self.z / RADIUS);
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let z = cz - 1; z <= cz + 1; z++) {
        const cell = grid.get(x * 256 + z);
        if (!cell) continue;
        for (const other of cell) {
          if (self === other) continue;
          const distance = (self.x - other.x) ** 2 + (self.z - other.z) ** 2;
          if (distance <= RADIUS ** 2) nearby.push({ id: other.id, distance, pose: other.pose });
        }
      }
    }
    nearby.sort((a, b) => a.distance - b.distance || a.id - b.id);
    const count = Math.min(MAX_VISIBLE, nearby.length);
    if (!count && !self.hadPeers) continue;
    for (let i = 0; i < count; i++) {
      const offset = i * RECORD_BYTES;
      scratch[offset] = nearby[i].id;
      nearby[i].pose.copy(scratch, offset + 1);
      if (!self.appearance) scratch[offset + POSE_BYTES] &= BIKE_BIT;
    }
    // ws may retain the payload until the socket drains.
    const bytes = count * RECORD_BYTES;
    scratch.copy(self.outbound, 0, 0, bytes);
    self.sending = true;
    self.socket.send(self.outbound.subarray(0, bytes), () => { self.sending = false; });
    self.hadPeers = count > 0;
  }
}

setInterval(() => {
  const now = performance.now();
  for (const { peers } of rooms.values()) broadcast(peers, now);
}, TICK_MS).unref();

let lastSportTick = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastSportTick) / 1000);
  lastSportTick = now;
  for (const { peers, sports } of rooms.values()) sports?.tick(peers, now, dt, sendSports);
}, SPORTS_TICK_MS).unref();

function sendSports(peer, frame) {
  if (peer.socket.readyState !== WebSocket.OPEN || peer.socket.bufferedAmount) return false;
  peer.socket.send(frame);
  return true;
}

setInterval(() => {
  stats.updatePeaks();
  void stats.flush();
}, 15_000).unref();

async function shutdown() {
  await Promise.all([stats.flush(true), lecture.flush()]);
  stats.flushSync();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

httpServer.listen(PORT, () => {
  console.log(`Presence & stats listening on port ${PORT}`);
});
