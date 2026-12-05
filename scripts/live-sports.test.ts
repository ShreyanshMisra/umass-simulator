import assert from 'node:assert/strict';
import test from 'node:test';
import { ground, makeSetup } from './sports-fixture';
import { createRoomSports } from '../server/sports.js';
import { createLiveSports, type SportSnapshot } from '../src/presence/live-sports';
import {
  CLAIM_SPORT, FOOTBALL, ICE_BIT, SKIN_IDS, LAUNCH_SPORT, POSE_BYTES, PUCK, QB_PASS, RECORD_BYTES,
  SPORT_GOAL, SPORT_HELD, SPORT_HOME, SPORT_LOOSE, SPORT_MOVING, SPORT_QB_CATCH,
  decodeSportAction, decodeSportState, encodeSportAction, encodeSportState,
} from '../src/presence/protocol.js';

const SKATER = ICE_BIT | (SKIN_IDS.indexOf('makar') << 1);

function fixture() {
  let now = 100;
  const sports = createRoomSports();
  const frames: { peer: number; state: SportSnapshot }[] = [];
  const peers = new Map<number, ReturnType<typeof peer>>();
  function peer(id: number, x: number, z: number, flags = 0, sports = true) {
    return { id, x, y: 12, z, flags, sports, pose: new Uint8Array(POSE_BYTES), last: now, heading: 0, sportSeen: [] };
  }
  function add(...args: Parameters<typeof peer>) {
    const player = peer(...args);
    peers.set(player.id, player);
    return player;
  }
  function step(times = 1) {
    for (let i = 0; i < times; i++) {
      now += 50;
      for (const player of peers.values()) player.last = now;
      sports.tick(peers, now, 0.05, (player: ReturnType<typeof peer>, packet: ArrayBuffer) => {
        const state = decodeSportState(new DataView(packet))!;
        frames.push({ peer: player.id, state });
        return true;
      });
    }
  }
  function send(player: ReturnType<typeof peer>, kind: number, action: number, seq = 0, yaw = 0, charge = 0) {
    return sports.action(player, decodeSportAction(new DataView(encodeSportAction(kind, action, seq, yaw, charge)))!, now);
  }
  return { frames, add, step, send, peers };
}

test('sports frames coexist with legacy poses and idle rooms emit zero sports frames', () => {
  const action = encodeSportAction(PUCK, LAUNCH_SPORT, 23, Math.PI / 2, 1);
  assert.notEqual(action.byteLength, POSE_BYTES);
  assert.deepEqual(decodeSportAction(new DataView(action)), { kind: PUCK, action: LAUNCH_SPORT, charge: 1, yaw: Math.PI / 2, seq: 23 });
  const state = encodeSportState(FOOTBALL, { phase: SPORT_HELD, owner: 2, seq: 1, event: 0, x: -765.5, y: 12, z: 1256.1, vx: 0, vy: 0, vz: 0 });
  assert.notEqual(state.byteLength % RECORD_BYTES, 0);
  assert.equal(decodeSportState(new DataView(state))?.x, -765.5);
  const { add, step, frames } = fixture();
  add(1, -765, 1256);
  add(2, 13, -115, SKATER);
  step(10);
  assert.equal(frames.length, 0);
});

test('football claims are exclusive, release on disconnect, and do not leak to remote or legacy peers', () => {
  const { add, step, send, frames, peers } = fixture();
  const first = add(1, -742.1, 1254.3);
  const second = add(2, -742.1, 1254.3);
  add(3, -765, 1450);
  add(4, -742.1, 1254.3, 0, false);
  assert.ok(send(first, FOOTBALL, CLAIM_SPORT));
  assert.equal(send(second, FOOTBALL, CLAIM_SPORT), false);
  step(5);
  const last = frames.at(-1)!.state;
  assert.equal(last.owner, first.id);
  assert.equal(frames.length, 2, 'stationary possession only needs one frame per subscriber');
  assert.deepEqual(new Set(frames.map(frame => frame.peer)), new Set([1, 2]));
  assert.equal(send(second, FOOTBALL, LAUNCH_SPORT, last.seq), false);
  first.x += 0.5;
  step();
  assert.equal(frames.length, 4);
  peers.delete(1);
  step();
  const dropped = frames.at(-1)!.state;
  assert.ok(send(second, FOOTBALL, CLAIM_SPORT, dropped.seq));
  step();
  assert.ok(send(second, FOOTBALL, LAUNCH_SPORT, frames.at(-1)!.state.seq, -Math.PI / 2, 0.4));
  step();
  assert.equal(frames.at(-1)!.state.phase, SPORT_MOVING);
});

test('a shared McGuirk pass can be intercepted in the end zone', () => {
  const { add, step, send, frames } = fixture();
  const receiver = add(1, -769, 1305);
  const other = add(2, -769, 1305);
  assert.ok(send(receiver, FOOTBALL, QB_PASS));
  let caught = false;
  for (let i = 0; i < 80 && !caught; i++) {
    step();
    const state = frames.at(-1)?.state;
    if (state?.phase === SPORT_MOVING) caught = send(other, FOOTBALL, CLAIM_SPORT, state.seq);
  }
  assert.ok(caught);
  step();
  assert.equal(frames.at(-1)?.state.owner, other.id);
  assert.equal(frames.at(-1)?.state.event, SPORT_QB_CATCH);
  step(10);
  assert.equal(frames.at(-1)?.state.phase, SPORT_HOME);
});

test('puck goals publish once and stop sending after the idle reset', () => {
  const { add, step, send, frames } = fixture();
  const skater = add(1, 13, -115, SKATER);
  const casualSkater = add(4, 13, -115, ICE_BIT);
  assert.equal(send(casualSkater, PUCK, CLAIM_SPORT), false);
  add(2, 30, -110);
  add(3, 190, -115, SKATER);
  assert.ok(send(skater, PUCK, CLAIM_SPORT));
  step();
  assert.ok(send(skater, PUCK, LAUNCH_SPORT, frames.at(-1)!.state.seq, Math.PI / 2, 1));
  step(28);
  assert.deepEqual(frames.filter(frame => frame.state.event === SPORT_GOAL).map(frame => frame.peer), [1, 4, 2]);
  step(60);
  assert.equal(frames.at(-1)?.state.phase, SPORT_HOME);
  const count = frames.length;
  step(20);
  assert.equal(frames.length, count);
});

test('client interpolates motion, deduplicates effects, and clears on leaving the zone', () => {
  const live = createLiveSports(() => true);
  live.connect(2);
  const state = { kind: PUCK, phase: SPORT_MOVING, owner: 255, seq: 2, event: 0, x: 10, y: 3, z: -115, vx: 20, vy: 0, vz: 0 };
  live.receive(state, 0);
  live.receive({ ...state, x: 11 }, 50);
  assert.equal(live.sample(PUCK, 75)?.x, 10.5);
  live.receive({ ...state, seq: 3, event: SPORT_GOAL }, 100);
  live.receive({ ...state, seq: 3, event: SPORT_GOAL }, 150);
  assert.equal(live.events(150).length, 1);
  live.receive({ ...state, phase: SPORT_HELD, seq: 4 }, 155);
  assert.equal(live.sample(PUCK, 1200)?.phase, SPORT_HELD);
  live.update({ x: 200, y: 0, z: -115 });
  assert.equal(live.sample(PUCK, 160), undefined);
});

test('a skater can intercept a moving puck and take the next shot', () => {
  const { add, step, send, frames } = fixture();
  const passer = add(1, 13, -115, SKATER);
  const receiver = add(2, 22, -115, SKATER);
  assert.ok(send(passer, PUCK, CLAIM_SPORT));
  step();
  assert.ok(send(passer, PUCK, LAUNCH_SPORT, frames.at(-1)!.state.seq, Math.PI / 2, 0.5));
  let intercepted = false;
  for (let i = 0; i < 14 && !intercepted; i++) {
    step();
    intercepted = send(receiver, PUCK, CLAIM_SPORT, frames.at(-1)!.state.seq);
  }
  assert.ok(intercepted);
  step();
  assert.equal(frames.at(-1)?.state.owner, receiver.id);
  assert.ok(send(receiver, PUCK, LAUNCH_SPORT, frames.at(-1)!.state.seq, Math.PI / 2, 0.5));
  step(20);
  assert.ok(frames.some(frame => frame.state.kind === PUCK && frame.state.event === SPORT_GOAL));
});

test('live QB cancels a contested countdown and suppresses a failed throw', t => {
  let throws = 0;
  const live = createLiveSports(frame => {
    if (decodeSportAction(new DataView(frame))?.action === QB_PASS) throws++;
    return false;
  });
  live.connect(1);
  const { sports, player, cleanup } = makeSetup(t, ground, live);
  try {
    const qb = sports.group.getObjectByName('McGuirk Quarterback #5')!;
    player.teleport(qb.position.x + 1, qb.position.z, 0);
    sports.update(0);
    sports.getPrompt(false)!.trigger();
    assert.equal(sports.quarterbackCue, 5);
    const ball = { kind: FOOTBALL, phase: SPORT_HELD, owner: 2, seq: 1, event: 0,
      x: qb.position.x, y: qb.position.y, z: qb.position.z, vx: 0, vy: 0, vz: 0 };
    live.receive(ball, performance.now());
    sports.update(5);
    assert.equal(sports.quarterbackCue, undefined);
    assert.equal(throws, 0);
    live.receive({ ...ball, phase: SPORT_HOME, seq: 2 }, performance.now());
    sports.update(0);
    sports.getPrompt(false)!.trigger();
    sports.update(5);
    assert.equal(throws, 1);
    assert.equal(sports.quarterbackCue, undefined);
  } finally {
    cleanup();
  }
});

test('a live Makar skater automatically claims a home puck at most once per 600ms', t => {
  let now = 1000, claims = 0;
  t.mock.method(performance, 'now', () => now);
  const live = createLiveSports(frame => {
    const action = decodeSportAction(new DataView(frame));
    if (action?.kind === PUCK && action.action === CLAIM_SPORT) claims++;
    return true;
  });
  live.connect(1);
  const { sports, player, cleanup } = makeSetup(t, ground, live);
  try {
    player.setCharacter('makar');
    player.teleport(14, -115, 0);
    player.update(1 / 60);
    assert.ok(player.state.onPondIce);
    sports.update(0);
    assert.equal(claims, 1);
    now += 599;
    sports.update(0);
    assert.equal(claims, 1);
    now++;
    sports.update(0);
    assert.equal(claims, 2);
    live.receive({ kind: PUCK, phase: SPORT_HELD, owner: 1, seq: 1, event: 0,
      x: 13, y: 0, z: -115, vx: 0, vy: 0, vz: 0 }, now);
    now += 600;
    sports.update(0);
    assert.equal(claims, 2);
  } finally {
    cleanup();
  }
});

test('an acknowledged midfield QB catch plays the celebration and spikes once', t => {
  const live = createLiveSports(() => true);
  live.connect(1);
  const { sports, player, cleanup } = makeSetup(t, ground, live);
  try {
    const qb = sports.group.getObjectByName('McGuirk Quarterback #5')!;
    player.teleport(qb.position.x + 1, qb.position.z, 0);
    const catchFrame = { kind: FOOTBALL, phase: SPORT_LOOSE, owner: 1, seq: 2, event: SPORT_QB_CATCH,
      x: player.pos.x, y: player.pos.y, z: player.pos.z, vx: 0, vy: 0, vz: 0 };
    live.receive(catchFrame, performance.now());
    live.receive(catchFrame, performance.now());
    sports.update(1 / 60);
    assert.equal(sports.celebration, 'PASS CAUGHT!');
    player.update(1 / 60);
    assert.ok(player.trailMesh.count > 0);
    for (let i = 0; i < 30; i++) sports.update(1 / 60);
    assert.equal(sports.activeBalls().filter(ball => ball.spiked).length, 1);
    assert.equal(sports.celebration, 'TOUCHDOWN SPIKE!');
    assert.equal(player.state.hasFootball, false);
  } finally {
    cleanup();
  }
});
