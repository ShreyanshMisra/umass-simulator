import { readFileSync } from 'node:fs';
import {
  CLAIM_SPORT, FOOTBALL, LAUNCH_SPORT, NO_SPORT_OWNER, POND_GOALS, PUCK, QB_PASS,
  SPORT_GOAL, SPORT_HELD, SPORT_HOME, SPORT_LOOSE, SPORT_MOVING, SPORT_QB_CATCH, SPORT_TOUCHDOWN,
  ICE_BIT, SEATED_BIT, SWIM_BIT, BIKE_BIT, SKIN_IDS, skinIndex, inSportZone, encodeSportState,
} from '../src/presence/protocol.js';

const readWorld = file => readFileSync(new URL(`../public/world/${file}`, import.meta.url));
const zones = JSON.parse(readWorld('zones.json'));
const { pond } = JSON.parse(readWorld('roads-paths.json'));
const heightmap = readWorld('heightmap.bin');
const { xMin, zMin, width, height, stepX, stepZ } = JSON.parse(readWorld('heightmap.json'));
const field = zones.athleticFields.mcguirk[0];
const stadium = zones.landmarks.find(anchor => anchor.id === 'mcguirk-stadium');
const cos = Math.cos(stadium.rotY), sin = Math.sin(stadium.rotY);
const stadiumPoint = (x, z) => ({ x: stadium.x + x * cos + z * sin, z: stadium.z - x * sin + z * cos });
const carts = [stadiumPoint(23.2, -3.5), stadiumPoint(-23.2, 3.5)];
const qb = stadiumPoint(-19, -37);
const reach = (a, b, radius) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= radius ** 2;
function inside(x, z, ring) {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) result = !result;
  }
  return result;
}
const lerp = (a, b, t) => a + (b - a) * t;
function floor(x, z) {
  const gx = Math.max(0, Math.min(width - 1.001, (x - xMin) / stepX));
  const gz = Math.max(0, Math.min(height - 1.001, (z - zMin) / stepZ));
  const col = Math.floor(gx), row = Math.floor(gz);
  const offset = (row * width + col) * 4;
  const a = lerp(heightmap.readFloatLE(offset), heightmap.readFloatLE(offset + 4), gx - col);
  const b = lerp(heightmap.readFloatLE(offset + 4 * width), heightmap.readFloatLE(offset + 4 * width + 4), gx - col);
  return lerp(a, b, gz - row);
}

const pools = pond.map(([outer, ...holes]) => {
  const heights = outer.map(([x, z]) => floor(x, z)).sort((a, b) => a - b);
  return { outer, holes, y: heights[Math.floor(heights.length * 0.08)] };
});
function water(x, z) {
  return pools.find(({ outer, holes }) => inside(x, z, outer) && !holes.some(hole => inside(x, z, hole)))?.y;
}

function eligible(peer, kind, now) {
  return peer?.sports && peer.pose && now - peer.last < 1500 && inSportZone(peer, kind) &&
    !(peer.flags & (BIKE_BIT | SEATED_BIT | SWIM_BIT)) &&
    (kind === FOOTBALL ? inside(peer.x, peer.z, field) :
      Boolean(peer.flags & ICE_BIT) && SKIN_IDS[skinIndex(peer.flags)] === 'makar' && water(peer.x, peer.z) !== undefined);
}

const initial = () => ({
  phase: SPORT_HOME, owner: NO_SPORT_OWNER, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
  revision: 0, seq: 0, event: 0, changed: 0, age: 0, bounces: 0, target: undefined, qbPass: false,
});
function change(state, phase, now, owner = NO_SPORT_OWNER, event = 0) {
  state.revision++;
  state.seq = (state.seq + 1) & 65535;
  Object.assign(state, { phase, owner, event, changed: now, age: 0, bounces: 0, target: undefined, qbPass: false });
}

function heldPosition(state, peer, kind) {
  const heading = peer.heading;
  const forward = kind === FOOTBALL ? 0.45 : 0.78;
  state.x = peer.x + Math.sin(heading) * forward + Math.cos(heading) * 0.28;
  state.z = peer.z - Math.cos(heading) * forward + Math.sin(heading) * 0.28;
  state.y = kind === FOOTBALL ? peer.y + 1.25 : (water(peer.x, peer.z) ?? peer.y) + 0.025;
  state.vx = state.vy = state.vz = 0;
}
function drop(state, kind, now) {
  change(state, SPORT_LOOSE, now);
  state.vx = state.vy = state.vz = 0;
  state.y = (kind === FOOTBALL ? floor(state.x, state.z) + 0.11 : water(state.x, state.z) ?? state.y);
}

export function createRoomSports() {
  const states = [initial(), initial()];
  function action(peer, message, now) {
    const { kind, action, seq, charge, yaw } = message;
    if (!eligible(peer, kind, now)) return false;
    const state = states[kind];
    // HOME requests also work for newly arrived peers that received no idle packet.
    if (state.phase !== SPORT_HOME && seq !== state.seq) return false;
    if (action === CLAIM_SPORT) {
      const home = state.phase === SPORT_HOME && (kind === PUCK || carts.some(cart => reach(cart, peer, 4)));
      const loose = state.phase === SPORT_LOOSE && !state.event && reach(state, peer, kind === FOOTBALL ? 3.8 : 2.8);
      const intercept = state.phase === SPORT_MOVING && !state.event && state.age >= 0.18 &&
        reach(state, peer, kind === FOOTBALL ? 4.4 : 2.8) &&
        (kind === PUCK || (state.vy < 4 && Math.abs(state.y - (peer.y + 1.2)) < 3.5));
      if (!home && !loose && !intercept) return false;
      if (intercept && state.qbPass) {
        change(state, SPORT_LOOSE, now, peer.id, SPORT_QB_CATCH);
        heldPosition(state, peer, FOOTBALL);
        return true;
      }
      const endZone = Math.abs((peer.x - stadium.x) * sin + (peer.z - stadium.z) * cos) >= 45.72;
      change(state, SPORT_HELD, now, peer.id, kind === FOOTBALL && intercept && endZone ? SPORT_TOUCHDOWN : 0);
      heldPosition(state, peer, kind);
      return true;
    }
    if (action === QB_PASS) {
      if (state.phase !== SPORT_HOME) return false;
      change(state, SPORT_MOVING, now);
      state.qbPass = true;
      state.x = qb.x; state.y = floor(qb.x, qb.z) + 1.65; state.z = qb.z;
      const duration = Math.max(0.85, Math.min(3.4, Math.hypot(peer.x - qb.x, peer.z - qb.z) / 26));
      const vx = peer.vx ?? 0, vz = peer.vz ?? 0;
      const lead = Math.min(0.25, 2.4 / Math.max(1, Math.hypot(vx, vz)));
      state.target = { id: peer.id, duration, x: state.x, y: state.y, z: state.z,
        to: { x: peer.x + vx * lead, y: peer.y, z: peer.z + vz * lead } };
      state.vx = state.vz = 0;
      state.vy = 6.5 * duration;
      return true;
    }
    if (action !== LAUNCH_SPORT || state.phase !== SPORT_HELD || state.owner !== peer.id) return false;
    change(state, SPORT_MOVING, now);
    const fx = Math.sin(yaw), fz = -Math.cos(yaw);
    const speed = kind === FOOTBALL ? 12 + 21 * charge : 16.5 + 26.5 * charge;
    state.x = peer.x + fx * 0.65;
    state.z = peer.z + fz * 0.65;
    state.y = kind === FOOTBALL ? peer.y + 1.58 : water(peer.x, peer.z) + 0.025;
    state.vx = fx * speed;
    state.vz = fz * speed;
    state.vy = kind === FOOTBALL ? 8 + 8 * charge : 0;
    return true;
  }

  function moveFootball(state, dt, peers, now) {
    if (state.target) {
      const pass = state.target;
      const peer = peers.get(pass.id);
      if (eligible(peer, FOOTBALL, now) && state.age <= pass.duration + 0.68) {
        const t = Math.min(1, state.age / pass.duration);
        const a = Math.max(0, (t - 0.35) / 0.65), blend = a * a * (3 - 2 * a);
        const x = lerp(pass.x, pass.to.x, t) + (peer.x - pass.to.x) * blend;
        const z = lerp(pass.z, pass.to.z, t) + (peer.z - pass.to.z) * blend;
        const y = lerp(pass.y, pass.to.y + 1.38, t) + 6.5 * pass.duration ** 2 * t * (1 - t) +
          (peer.y - pass.to.y) * blend - 1.2 * Math.max(0, state.age - pass.duration);
        Object.assign(state, { vx: (x - state.x) / dt, vy: (y - state.y) / dt, vz: (z - state.z) / dt, x, y, z });
        return;
      }
      state.target = undefined;
      state.vy = Math.min(-1, state.vy);
    }
    state.x += state.vx * dt;
    state.z += state.vz * dt;
    state.y += state.vy * dt - 6.5 * dt * dt;
    state.vy -= 13 * dt;
    const surface = floor(state.x, state.z) + 0.11;
    if (state.y > surface) return;
    state.y = surface;
    if (state.bounces < 2 && state.vy < -3) {
      state.bounces++;
      state.vy *= -0.42;
      state.vx *= 0.62;
      state.vz *= 0.62;
    } else drop(state, FOOTBALL, now);
  }

  function movePuck(state, dt, now) {
    const x = state.x + state.vx * dt, z = state.z + state.vz * dt;
    for (const [gx, gz, direction] of POND_GOALS) {
      if ((state.x - gx) * direction >= 0 && (x - gx) * direction < 0) {
        const across = lerp(state.z, z, (gx - state.x) / (x - state.x));
        if (Math.abs(across - gz) <= 1.27) {
          change(state, SPORT_LOOSE, now, NO_SPORT_OWNER, SPORT_GOAL);
          Object.assign(state, { x: gx, z: across, vx: 0, vz: 0 });
          return;
        }
      }
    }
    if (water(x, z) === undefined) {
      state.vx *= -0.45;
      state.vz *= -0.45;
    } else {
      state.x = x;
      state.z = z;
    }
    const speed = Math.hypot(state.vx, state.vz);
    if (speed <= 0.35) drop(state, PUCK, now);
    else {
      const drag = Math.max(0, 1 - 4.2 * dt / speed);
      state.vx *= drag;
      state.vz *= drag;
    }
  }

  function tick(peers, now, dt, send) {
    for (const kind of [FOOTBALL, PUCK]) {
      const state = states[kind];
      if (state.phase === SPORT_HOME && state.changed === 0) continue;
      if (state.phase === SPORT_HELD) {
        const owner = peers.get(state.owner);
        if (eligible(owner, kind, now)) {
          const { x, y, z } = state;
          heldPosition(state, owner, kind);
          if (x !== state.x || y !== state.y || z !== state.z) state.revision++;
        }
        else if (kind === PUCK && water(state.x, state.z) === undefined ||
                 kind === FOOTBALL && !inside(state.x, state.z, field)) change(state, SPORT_HOME, now);
        else drop(state, kind, now);
      } else if (state.phase === SPORT_MOVING) {
        state.age += dt;
        if (!inSportZone(state, kind) || state.age > 10) change(state, SPORT_HOME, now);
        else if (kind === FOOTBALL) moveFootball(state, dt, peers, now);
        else movePuck(state, dt, now);
      } else if (state.phase === SPORT_LOOSE && now - state.changed > (state.event === SPORT_QB_CATCH ? 420 : state.event === SPORT_GOAL ? 2100 : 14000)) {
        change(state, SPORT_HOME, now);
      }
      if (state.event === SPORT_TOUCHDOWN && now - state.changed > 350) state.event = 0;

      let resetPending = false;
      let packet;
      for (const peer of peers.values()) {
        if (!peer.sports || !peer.pose) continue;
        if (!inSportZone(peer, kind)) {
          peer.sportSeen[kind] = undefined;
          continue;
        }
        if (state.phase !== SPORT_HOME && now - peer.last >= 1500) continue;
        const seen = peer.sportSeen[kind];
        if (state.phase !== SPORT_MOVING && (seen === state.revision || (seen === undefined && state.phase === SPORT_HOME))) continue;
        packet ??= encodeSportState(kind, state);
        if (send(peer, packet)) peer.sportSeen[kind] = state.revision;
        else resetPending = true;
      }
      if (state.phase === SPORT_HOME && !resetPending) state.changed = 0;
    }
  }

  return { action, tick };
}
