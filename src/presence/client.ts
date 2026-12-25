import { SPORTS_ACK, SPORT_STATE_BYTES, NO_SPORT_OWNER, decodeSportState } from './protocol.js';
import { createLiveSports } from './live-sports';
import type { Scene } from 'three';
import type { PlayerState } from '../player';
import { createAvatars, type Pose } from './avatars';
import { createReactionIcons, type ReactionId } from './reaction-icons';
import { REACTIONS, REACTIONS_ACK, REACTION_LO_BIT, REACTION_MS, encodeReaction, reactionCode } from './protocol.js';
import { APPEARANCE_ACK, BIKE_BIT, ICE_BIT, PARACHUTE_BITS, SEATED_BIT, SKATE_BITS, SKIN_IDS, SNOW_BITS, SNOW_BOARD_BITS, SWIM_BIT, skinIndex, MAX_VISIBLE, POSE_BYTES, RADIUS, RECORD_BYTES, TICK_MS } from './protocol.js';

const turn = 2 * Math.PI;
const angleByte = (radians: number) => Math.round(radians * 256 / turn) & 255;
const shortest = (delta: number) => Math.atan2(Math.sin(delta), Math.cos(delta));

interface Track { from: Pose; to: Pose; current: Pose; time: number; reaction: number; reactionAt: number }

function sample(track: Track, now: number) {
  const t = Math.min(1, Math.max(0, (now - track.time) / TICK_MS));
  const { from, to, current } = track;
  current.x = from.x + t * (to.x - from.x);
  current.y = from.y + t * (to.y - from.y);
  current.z = from.z + t * (to.z - from.z);
  current.heading = from.heading + t * shortest(to.heading - from.heading);
  current.phase = from.phase + t * shortest(to.phase - from.phase);
  current.bike = to.bike;
  current.skate = Boolean(to.skate);
  if (to.snowRig) current.snowRig = to.snowRig;
  else delete current.snowRig;
  if (to.parachuting) current.parachuting = true;
  else delete current.parachuting;
  current.character = to.character;
  current.seated = to.seated;
  current.swim = Boolean(to.swim);
  current.pondIce = Boolean(to.pondIce);
  return current;
}

export function connectPresence(url: string, scene: Scene, visitId?: string) {
  let target: URL;
  try { target = new URL(url, location.href); } catch { return; }
  target.searchParams.set('appearance', '2');
  target.searchParams.set('sports', '1');
  if (visitId) target.searchParams.set('v', visitId);
  let socket: WebSocket | undefined;
  const sports = createLiveSports(frame => {
    if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 2048) return false;
    socket.send(frame);
    return true;
  });
  const delays = [2000, 5000, 15000];
  let attempt = 0;
  let timer: number | undefined;
  const outbound = new DataView(new ArrayBuffer(POSE_BYTES));
  const tracks = new Map<number, Track>();
  let avatars: ReturnType<typeof createAvatars> | undefined;
  let lastSend = -Infinity;
  let closed = false;
  let appearanceConfirmed = false;
  let reactionsConfirmed = false;
  let myReaction = 0, myReactionAt = -Infinity;
  const icons = createReactionIcons(scene, MAX_VISIBLE + 1);
  function dispose() {
    if (closed) return;
    closed = true;
    window.clearTimeout(timer);
    if (socket) {
      socket.onclose = socket.onmessage = null;
      socket.close();
    }
    avatars?.dispose();
    icons.dispose();
    tracks.clear();
    sports.reset();
    window.removeEventListener('pagehide', dispose);
  }
  function retry() {
    if (!closed && attempt < delays.length) timer = window.setTimeout(connect, delays[attempt++]);
  }
  function connect() {
    const room = new URLSearchParams(location.search).get('room');
    if (room) target.searchParams.set('room', room);
    else target.searchParams.delete('room');
    try { socket = new WebSocket(target.toString()); } catch { retry(); return; }
    socket.binaryType = 'arraybuffer';
    appearanceConfirmed = reactionsConfirmed = false;
    socket.onmessage = receive;
    socket.onclose = event => {
      socket = undefined;
      tracks.clear();
      sports.reset();
      avatars?.begin();
      avatars?.end();
      if (![1000, 1003, 1008].includes(event.code)) retry();
    };
  }
  window.addEventListener('pagehide', dispose);
  function receive({ data }: MessageEvent) {
    attempt = 0;
    if (data === APPEARANCE_ACK || data === REACTIONS_ACK) {
      appearanceConfirmed = true;
      reactionsConfirmed = data === REACTIONS_ACK;
      return;
    }
    if (typeof data === 'string' && data.startsWith(SPORTS_ACK)) {
      const id = Number(data.slice(SPORTS_ACK.length));
      if (Number.isInteger(id) && id >= 0 && id < NO_SPORT_OWNER) sports.connect(id);
      return;
    }
    if (data instanceof ArrayBuffer && data.byteLength === SPORT_STATE_BYTES) {
      const frame = decodeSportState(new DataView(data));
      if (frame) sports.receive(frame, performance.now());
      return;
    }
    if (!(data instanceof ArrayBuffer) || data.byteLength % RECORD_BYTES || data.byteLength > MAX_VISIBLE * RECORD_BYTES) return;
    const view = new DataView(data);
    const now = performance.now();
    const seen = new Set<number>();
    for (let i = 0; i < view.byteLength; i += RECORD_BYTES) {
      const id = view.getUint8(i);
      seen.add(id);
      const flags = view.getUint8(i + 9);
      const snow = (flags & SNOW_BITS) === SNOW_BITS;
      const skate = !snow && (flags & SKATE_BITS) === SKATE_BITS;
      const parachuting = !snow && !(flags & BIKE_BIT) && (flags & PARACHUTE_BITS) === PARACHUTE_BITS;
      const to = {
        x: view.getInt16(i + 1, true) / 10, y: view.getInt16(i + 3, true) / 10,
        z: view.getInt16(i + 5, true) / 10, heading: view.getUint8(i + 7) * turn / 256,
        phase: view.getUint8(i + 8) * turn / 256, bike: Boolean(flags & BIKE_BIT) && !skate && !snow,
        skate, ...(snow ? { snowRig: (flags & ICE_BIT ? 'snowboard' : 'ski') as 'ski' | 'snowboard' } : {}),
        ...(parachuting ? { parachuting: true } : {}),
        seated: Boolean(flags & SEATED_BIT), swim: !snow && !parachuting && Boolean(flags & SWIM_BIT),
        pondIce: !snow && !parachuting && Boolean(flags & ICE_BIT) && !skate, character: SKIN_IDS[skinIndex(flags)] ?? 'sam',
      };
      const prev = tracks.get(id);
      const reaction = reactionCode(flags, view.getUint8(i + 8));
      const reactionAt = reaction && prev?.reaction === reaction ? prev.reactionAt : now;
      // Snap on arrival or fast travel so nobody skates across campus.
      const from = prev && now - prev.time < 1000 && Math.hypot(to.x - prev.to.x, to.y - prev.to.y, to.z - prev.to.z) < 8
        ? { ...sample(prev, now) } : to;
      tracks.set(id, { from, to, current: { ...from }, time: now, reaction, reactionAt });
    }
    for (const id of tracks.keys()) if (!seen.has(id)) tracks.delete(id);
  }
  connect();
  return {
    sports,
    update(now: number, state: PlayerState, phase: number, detailed = true, snowRig?: 'ski' | 'snowboard') {
      if (closed || document.visibilityState === 'hidden' || socket?.readyState !== WebSocket.OPEN) return;
      const { x, y, z } = state.position;
      sports.update(state.position);
      if (now - lastSend >= TICK_MS && !socket.bufferedAmount) {
        outbound.setInt16(0, Math.round(x * 10), true);
        outbound.setInt16(2, Math.round(y * 10), true);
        outbound.setInt16(4, Math.round(z * 10), true);
        outbound.setUint8(6, angleByte(state.heading));
        const sendingReaction = reactionsConfirmed && now - myReactionAt < REACTION_MS ? myReaction : 0;
        const [reactionFlag, reactionPhase] = encodeReaction(sendingReaction);
        outbound.setUint8(7, (angleByte(phase) & ~REACTION_LO_BIT) | reactionPhase);
        const modeBits = snowRig === 'snowboard'
          ? SNOW_BOARD_BITS
          : snowRig === 'ski'
            ? SNOW_BITS
            : state.parachuting
              ? PARACHUTE_BITS
              : state.mode === 'bike'
                ? BIKE_BIT
                : state.mode === 'skate'
                  ? SKATE_BITS
                  : (state.onPondIce ? ICE_BIT : 0);
        outbound.setUint8(8,
          modeBits |
          (SKIN_IDS.indexOf(state.character) << 1) |
          (state.seated && !snowRig && !state.parachuting ? SEATED_BIT : 0) |
          (state.swimming && !snowRig && !state.parachuting ? SWIM_BIT : 0) |
          reactionFlag);
        if (!appearanceConfirmed) outbound.setUint8(8, outbound.getUint8(8) & BIKE_BIT);
        socket.send(outbound);
        lastSend = now;
      }
      avatars?.begin();
      icons.begin();
      if (now - myReactionAt < REACTION_MS) icons.add(REACTIONS[myReaction] as ReactionId, x, y, z, now - myReactionAt);
      for (const [id, track] of tracks) {
        if (now - track.time > 2000) { tracks.delete(id); continue; }
        const pose = sample(track, now);
        const horizontalSq = (pose.x - x) ** 2 + (pose.z - z) ** 2;
        if (horizontalSq > RADIUS ** 2) continue;
        avatars ??= createAvatars(scene);
        const stride = Math.min(1, Math.hypot(track.to.x - track.from.x, track.to.z - track.from.z) / 0.22);
        avatars.add(pose, id, detailed, stride, horizontalSq + (pose.y - y) ** 2);
        if (track.reaction && now - track.reactionAt < REACTION_MS)
          icons.add(REACTIONS[track.reaction] as ReactionId, pose.x, pose.y, pose.z, now - track.reactionAt);
      }
      avatars?.end();
      icons.end();
    },
    get bodies() { return avatars?.bodies ?? []; },
    /** Silent ambient reaction shown above your avatar for 1.5 s. Returns false if throttled. */
    react(id: ReactionId) {
      const now = performance.now();
      if (now - myReactionAt < REACTION_MS + 300) return false;
      myReaction = REACTIONS.indexOf(id);
      myReactionAt = now;
      return true;
    },
    hasNearbyPlayer(x: number, y: number, z: number) {
      if (socket?.readyState !== WebSocket.OPEN) return false;
      const now = performance.now();
      for (const track of tracks.values()) {
        if (now - track.time > 2000) continue;
        const pose = sample(track, now);
        if ((pose.x - x) ** 2 + (pose.y - y) ** 2 + (pose.z - z) ** 2 <= 15 ** 2) return true;
      }
      return false;
    },
    get connected() { return socket?.readyState === WebSocket.OPEN; },
    /** Reconnect so a changed ?room= in the URL takes effect. */
    rejoin() {
      if (closed) return;
      window.clearTimeout(timer);
      attempt = 0;
      if (socket) {
        socket.onclose = socket.onmessage = null;
        socket.close();
        socket = undefined;
      }
      tracks.clear();
      sports.reset();
      connect();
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
