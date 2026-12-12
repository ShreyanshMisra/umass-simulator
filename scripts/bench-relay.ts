import { broadcast } from '../server/broadcast.js';
import { MAX_VISIBLE, POSE_BYTES, RADIUS, RECORD_BYTES } from '../src/presence/protocol.js';
import { distribution } from '../src/engine/frame-metrics';

// Exercise the production room tick with synchronous drains, excluding socket IO.
for (const count of [8, 32, 64]) for (const crowded of [false, true]) {
  let bytes = 0;
  const peers = new Map();
  for (let id = 0; id < count; id++) {
    peers.set(id, {
      id, connected: 0, last: 0, x: id * (crowded ? 1 : RADIUS * 2), z: 0, appearance: true,
      pose: Buffer.alloc(POSE_BYTES), outbound: Buffer.alloc(MAX_VISIBLE * RECORD_BYTES),
      socket: {
        readyState: 1, bufferedAmount: 0,
        send(data: Buffer, done: () => void) { bytes += data.length; done(); },
      },
    });
  }
  for (let i = 0; i < 100; i++) broadcast(peers, 100);
  bytes = 0;
  const samples = Array.from({ length: 500 }, () => {
    const start = performance.now();
    broadcast(peers, 100);
    return performance.now() - start;
  });
  console.log({ count, crowded, tickMs: distribution(samples), bytesPerPeerPerTick: bytes / samples.length / count });
}
