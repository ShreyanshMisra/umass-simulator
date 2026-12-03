import { WebSocket, WebSocketServer } from 'ws';
import { MAX_VISIBLE, POSE_BYTES, RADIUS, RECORD_BYTES, TICK_MS } from '../src/presence/protocol.js';

const server = new WebSocketServer({
  port: Number(process.env.PORT || 8787), maxPayload: POSE_BYTES, perMessageDeflate: false,
});
const peers = new Map();
let nextId = 0;
server.on('connection', socket => {
  if (peers.size >= 64) return socket.close(1013);
  while (peers.has(nextId)) nextId = (nextId + 1) % 256;
  const id = nextId;
  nextId = (id + 1) % 256;
  const peer = { socket, pose: null, x: 0, z: 0, last: -Infinity, connected: performance.now(), hadPeers: false };
  peers.set(id, peer);
  socket.on('error', () => socket.terminate());
  socket.on('close', () => peers.delete(id));
  socket.on('message', (data, binary) => {
    if (!binary || data.length !== POSE_BYTES || data[8] > 1) return socket.close(1003);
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
    }
    self.socket.send(snapshot);
    self.hadPeers = count > 0;
  }
}, TICK_MS).unref();
server.on('listening', () => console.log('Presence listening on port', server.address().port));
