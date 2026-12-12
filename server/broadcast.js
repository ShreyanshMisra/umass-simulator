import { WebSocket } from 'ws';
import { BIKE_BIT, MAX_VISIBLE, POSE_BYTES, RADIUS, RECORD_BYTES } from '../src/presence/protocol.js';

const scratch = Buffer.allocUnsafe(MAX_VISIBLE * RECORD_BYTES);

export function broadcast(peers, now) {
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
