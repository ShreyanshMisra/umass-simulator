import type { Scene } from 'three';
import type { PlayerState } from '../player';
import { createAvatars, type Pose } from './avatars';
import { APPEARANCE_ACK, BIKE_BIT, ICE_BIT, SEATED_BIT, SKIN_IDS, SWIM_BIT, skinIndex, MAX_VISIBLE, POSE_BYTES, RADIUS, RECORD_BYTES, TICK_MS } from './protocol.js';

const turn = 2 * Math.PI;
const angleByte = (radians: number) => Math.round(radians * 256 / turn) & 255;
const shortest = (delta: number) => Math.atan2(Math.sin(delta), Math.cos(delta));

interface Track { from: Pose; to: Pose; current: Pose; time: number }

function sample(track: Track, now: number) {
  const t = Math.min(1, Math.max(0, (now - track.time) / TICK_MS));
  const { from, to, current } = track;
  current.x = from.x + t * (to.x - from.x);
  current.y = from.y + t * (to.y - from.y);
  current.z = from.z + t * (to.z - from.z);
  current.heading = from.heading + t * shortest(to.heading - from.heading);
  current.phase = from.phase + t * shortest(to.phase - from.phase);
  current.bike = to.bike;
  current.character = to.character;
  current.seated = to.seated;
  current.swim = Boolean(to.swim);
  current.pondIce = Boolean(to.pondIce);
  return current;
}

export function connectPresence(url: string, scene: Scene, visitId?: string) {
  let socket: WebSocket;
  try {
    const target = new URL(url, location.href);
    target.searchParams.set('appearance', '1');
    if (visitId) target.searchParams.set('v', visitId);
    socket = new WebSocket(target.toString());
  } catch { return; }
  socket.binaryType = 'arraybuffer';
  const outbound = new DataView(new ArrayBuffer(POSE_BYTES));
  const tracks = new Map<number, Track>();
  let avatars: ReturnType<typeof createAvatars> | undefined;
  let lastSend = -Infinity;
  let closed = false;
  let appearanceConfirmed = false;
  function dispose() {
    if (closed) return;
    closed = true;
    socket.onmessage = socket.onclose = socket.onerror = null;
    socket.close();
    avatars?.dispose();
    tracks.clear();
    window.removeEventListener('pagehide', dispose);
  }
  socket.onerror = socket.onclose = dispose;
  window.addEventListener('pagehide', dispose);
  socket.onmessage = ({ data }) => {
    if (data === APPEARANCE_ACK) { appearanceConfirmed = true; return; }
    if (!(data instanceof ArrayBuffer) || data.byteLength % RECORD_BYTES || data.byteLength > MAX_VISIBLE * RECORD_BYTES) return;
    const view = new DataView(data);
    const now = performance.now();
    const seen = new Set<number>();
    for (let i = 0; i < view.byteLength; i += RECORD_BYTES) {
      const id = view.getUint8(i);
      seen.add(id);
      const flags = view.getUint8(i + 9);
      const to = {
        x: view.getInt16(i + 1, true) / 10, y: view.getInt16(i + 3, true) / 10,
        z: view.getInt16(i + 5, true) / 10, heading: view.getUint8(i + 7) * turn / 256,
        phase: view.getUint8(i + 8) * turn / 256, bike: Boolean(flags & BIKE_BIT),
        seated: Boolean(flags & SEATED_BIT), swim: Boolean(flags & SWIM_BIT),
        pondIce: Boolean(flags & ICE_BIT), character: SKIN_IDS[skinIndex(flags)] ?? 'sam',
      };
      const prev = tracks.get(id);
      // Snap on arrival or fast travel so nobody skates across campus.
      const from = prev && now - prev.time < 1000 && Math.hypot(to.x - prev.to.x, to.y - prev.to.y, to.z - prev.to.z) < 8
        ? { ...sample(prev, now) } : to;
      tracks.set(id, { from, to, current: { ...from }, time: now });
    }
    for (const id of tracks.keys()) if (!seen.has(id)) tracks.delete(id);
  };
  return {
    update(now: number, state: PlayerState, phase: number, detailed = true) {
      if (closed || socket.readyState !== WebSocket.OPEN) return;
      const { x, y, z } = state.position;
      if (now - lastSend >= TICK_MS && !socket.bufferedAmount) {
        outbound.setInt16(0, Math.round(x * 10), true);
        outbound.setInt16(2, Math.round(y * 10), true);
        outbound.setInt16(4, Math.round(z * 10), true);
        outbound.setUint8(6, angleByte(state.heading));
        outbound.setUint8(7, angleByte(phase));
        outbound.setUint8(8,
          Number(state.mode === 'bike') |
          (SKIN_IDS.indexOf(state.character) << 1) |
          (state.seated ? SEATED_BIT : 0) |
          (state.swimming ? SWIM_BIT : 0) |
          (state.onPondIce ? ICE_BIT : 0));
        if (!appearanceConfirmed) outbound.setUint8(8, outbound.getUint8(8) & BIKE_BIT);
        socket.send(outbound);
        lastSend = now;
      }
      avatars?.begin();
      for (const [id, track] of tracks) {
        if (now - track.time > 2000) { tracks.delete(id); continue; }
        const pose = sample(track, now);
        if ((pose.x - x) ** 2 + (pose.z - z) ** 2 > RADIUS ** 2) continue;
        avatars ??= createAvatars(scene);
        avatars.add(pose, id, detailed, Math.min(1, Math.hypot(track.to.x - track.from.x, track.to.z - track.from.z) / 0.22));
      }
      avatars?.end();
    },
    hitPlayer(x: number, y: number, z: number) {
      for (const { current } of tracks.values()) {
        if (y >= current.y && y <= current.y + 2.1 && (x - current.x) ** 2 + (z - current.z) ** 2 < 0.72 ** 2) {
          return true;
        }
      }
      return false;
    },
    dispose,
  };
}
