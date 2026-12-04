import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  RingGeometry,
  SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AudioSystem } from '../audio';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { LandmarkAnchor } from '../world/geodata';
import { toWorld } from '../world/landmarks';
import type { createController } from './controller';

type Controller = ReturnType<typeof createController>;

export interface SportsPrompt {
  holdToCharge?: boolean;
  action: string;
  detail: string;
  availableWithBeer?: boolean;
  progress?: number;
  trigger: () => void;
}

interface CartSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface ThrownBall {
  active: boolean;
  resting: boolean;
  spiked: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  restAge: number;
  spin: number;
  bounces: number;
}

interface ShotPuck {
  active: boolean;
  scored: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
}

interface HockeyGoal {
  x: number;
  y: number;
  z: number;
  /** Direction vector pointing out from the goal mouth into the rink. */
  fx: number;
  fz: number;
  yaw: number;
  flash: number;
}

const MAX_BALLS = 4;
const MAX_LOBSTERS = 4;
const MAX_PUCKS = 4;
const BALL_GRAVITY = 13.0;
const CART_REACH = 3.2;
const CATCH_REACH = 3.8;
const CATCH_HEIGHT = 3.6;
const CHARGE_TIME_FOOTBALL = 0.85;
const CHARGE_TIME_LOBSTER = 0.85;
const CHARGE_TIME_HOCKEY = 0.80;
const GOAL_WIDTH = 2.7;
const GOAL_HALF_W = GOAL_WIDTH / 2;
const GOAL_HEIGHT = 1.55;
const GOAL_DEPTH = 1.05;

function paintGeometry(raw: BufferGeometry, hex: string, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0): BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (ry !== 0) g.rotateY(ry);
  if (x !== 0 || y !== 0 || z !== 0) g.translate(x, y, z);
  const { r, g: gr, b } = new Color(hex);
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = r;
    colors[i * 3 + 1] = gr;
    colors[i * 3 + 2] = b;
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  raw.dispose();
  return g;
}

function createCartGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    // Rolling steel base frame + 4 caster wheels
    paintGeometry(new BoxGeometry(1.12, 0.06, 0.72), '#3c4148', 0, 0.14, 0),
    paintGeometry(new BoxGeometry(0.06, 0.76, 0.06), '#4c525c', -0.52, 0.52, -0.32),
    paintGeometry(new BoxGeometry(0.06, 0.76, 0.06), '#4c525c', 0.52, 0.52, -0.32),
    paintGeometry(new BoxGeometry(0.06, 0.76, 0.06), '#4c525c', -0.52, 0.52, 0.32),
    paintGeometry(new BoxGeometry(0.06, 0.76, 0.06), '#4c525c', 0.52, 0.52, 0.32),
    // Maroon equipment hopper walls & base
    paintGeometry(new BoxGeometry(1.06, 0.05, 0.66), '#5d1414', 0, 0.34, 0),
    paintGeometry(new BoxGeometry(1.08, 0.44, 0.04), '#881c1c', 0, 0.58, -0.32),
    paintGeometry(new BoxGeometry(1.08, 0.44, 0.04), '#881c1c', 0, 0.58, 0.32),
    paintGeometry(new BoxGeometry(0.04, 0.44, 0.68), '#881c1c', -0.52, 0.58, 0),
    paintGeometry(new BoxGeometry(0.04, 0.44, 0.68), '#881c1c', 0.52, 0.58, 0),
    paintGeometry(new BoxGeometry(1.12, 0.05, 0.72), '#f4ebd9', 0, 0.81, 0), // cream top rim
  ];
  for (const [wx, wz] of [[-0.46, -0.27], [0.46, -0.27], [-0.46, 0.27], [0.46, 0.27]]) {
    parts.push(paintGeometry(new CylinderGeometry(0.065, 0.065, 0.04, 8), '#1c1d20', wx, 0.065, wz));
  }
  // Stacked brown leather footballs inside the cart
  for (const [bx, by, bz, ry] of [
    [-0.26, 0.84, -0.08, 0.35],
    [0.08, 0.86, 0.06, -0.45],
    [0.28, 0.84, -0.10, 0.85],
    [-0.08, 0.96, -0.02, 0.12],
    [0.18, 0.94, 0.12, 1.1],
  ] as const) {
    parts.push(paintGeometry(new SphereGeometry(1, 10, 8), '#7c3f1c', bx, by, bz, 0.11, 0.11, 0.19, ry));
    parts.push(paintGeometry(new BoxGeometry(0.025, 0.02, 0.11), '#f3eee4', bx, by + 0.095, bz, 1, 1, 1, ry));
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function createFootballGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    paintGeometry(new SphereGeometry(1, 12, 10), '#7c3f1c', 0, 0, 0, 0.105, 0.105, 0.18),
    paintGeometry(new BoxGeometry(0.022, 0.024, 0.105), '#f3eee4', 0, 0.088, 0),
    paintGeometry(new BoxGeometry(0.048, 0.016, 0.012), '#f3eee4', 0, 0.092, -0.032),
    paintGeometry(new BoxGeometry(0.048, 0.016, 0.012), '#f3eee4', 0, 0.092, 0),
    paintGeometry(new BoxGeometry(0.048, 0.016, 0.012), '#f3eee4', 0, 0.092, 0.032),
  ];
  const merged = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

interface ThrownLobster {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  spin: number;
}

function createLobsterGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    paintGeometry(new SphereGeometry(1, 10, 8), '#d9381e', 0, 0, 0, 0.068, 0.052, 0.16),
    paintGeometry(new BoxGeometry(0.115, 0.024, 0.07), '#c42c16', 0, -0.005, 0.15),
    paintGeometry(new SphereGeometry(1, 8, 6), '#ec4b2a', -0.07, 0.01, -0.14, 0.038, 0.028, 0.08, 0.25),
    paintGeometry(new SphereGeometry(1, 8, 6), '#ec4b2a', 0.07, 0.01, -0.14, 0.038, 0.028, 0.08, -0.25),
    paintGeometry(new SphereGeometry(1, 6, 6), '#18181a', -0.026, 0.038, -0.12, 0.012, 0.012, 0.012),
    paintGeometry(new SphereGeometry(1, 6, 6), '#18181a', 0.026, 0.038, -0.12, 0.012, 0.012, 0.012),
  ];
  const merged = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function createGoalGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const RED = '#c82020';
  const NET = '#e9f0f7';
  const ICE = '#cdeeff';
  // Thin frosted ice apron directly beneath the goal frame
  parts.push(paintGeometry(new BoxGeometry(GOAL_WIDTH + 0.55, 0.02, GOAL_DEPTH + 0.45), ICE, 0, 0.012, -GOAL_DEPTH * 0.45));
  // Front goal posts + top crossbar
  parts.push(paintGeometry(new CylinderGeometry(0.045, 0.045, GOAL_HEIGHT, 8), RED, -GOAL_HALF_W, GOAL_HEIGHT / 2, 0));
  parts.push(paintGeometry(new CylinderGeometry(0.045, 0.045, GOAL_HEIGHT, 8), RED, GOAL_HALF_W, GOAL_HEIGHT / 2, 0));
  parts.push(paintGeometry(new BoxGeometry(GOAL_WIDTH + 0.09, 0.085, 0.085), RED, 0, GOAL_HEIGHT, 0));
  // Rear base frame & top skirt
  parts.push(paintGeometry(new BoxGeometry(GOAL_WIDTH, 0.06, 0.06), RED, 0, 0.04, -GOAL_DEPTH));
  parts.push(paintGeometry(new BoxGeometry(0.06, 0.06, GOAL_DEPTH), RED, -GOAL_HALF_W, 0.04, -GOAL_DEPTH / 2));
  parts.push(paintGeometry(new BoxGeometry(0.06, 0.06, GOAL_DEPTH), RED, GOAL_HALF_W, 0.04, -GOAL_DEPTH / 2));
  parts.push(paintGeometry(new BoxGeometry(GOAL_WIDTH * 0.88, 0.055, 0.055), RED, 0, GOAL_HEIGHT - 0.16, -GOAL_DEPTH * 0.72));
  parts.push(paintGeometry(new BoxGeometry(0.055, 0.055, GOAL_DEPTH * 0.72), RED, -GOAL_HALF_W, GOAL_HEIGHT - 0.08, -GOAL_DEPTH * 0.36));
  parts.push(paintGeometry(new BoxGeometry(0.055, 0.055, GOAL_DEPTH * 0.72), RED, GOAL_HALF_W, GOAL_HEIGHT - 0.08, -GOAL_DEPTH * 0.36));
  // Netting grid strands (back + sides + top)
  for (let x = -GOAL_HALF_W + 0.25; x <= GOAL_HALF_W - 0.2; x += 0.32) {
    parts.push(paintGeometry(new BoxGeometry(0.016, GOAL_HEIGHT - 0.18, 0.016), NET, x, (GOAL_HEIGHT - 0.16) / 2, -GOAL_DEPTH * 0.86));
  }
  for (let y = 0.25; y <= GOAL_HEIGHT - 0.25; y += 0.28) {
    parts.push(paintGeometry(new BoxGeometry(GOAL_WIDTH - 0.08, 0.016, 0.016), NET, 0, y, -GOAL_DEPTH * 0.86));
    parts.push(paintGeometry(new BoxGeometry(0.016, 0.016, GOAL_DEPTH * 0.85), NET, -GOAL_HALF_W, y, -GOAL_DEPTH * 0.45));
    parts.push(paintGeometry(new BoxGeometry(0.016, 0.016, GOAL_DEPTH * 0.85), NET, GOAL_HALF_W, y, -GOAL_DEPTH * 0.45));
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Interactive McGuirk Football (ball carts, charged spiral throws, mid-air catches,
 * ground spikes, celebrations) and Campus Pond Hockey (2 pond goals, charged slapshots,
 * sliding puck physics, goal detection & celebrations).
 */
export function createSportsInteractions(
  player: Controller,
  canvas: HTMLCanvasElement,
  ground: (x: number, z: number) => number,
  audio: AudioSystem,
  inputPaused: () => boolean,
  mcguirkAnchor?: LandmarkAnchor,
  extraImpactCheck?: (x: number, y: number, z: number) => boolean,
) {
  const group = new Group();
  group.name = 'Campus Sports';

  // 1. McGuirk sideline football carts
  const carts: CartSpot[] = [];
  const cartGeo = createCartGeometry();
  const cartMat = patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }));
  const cartMesh = new InstancedMesh(cartGeo, cartMat, 2);
  cartMesh.castShadow = false;
  cartMesh.receiveShadow = false;
  cartMesh.frustumCulled = false;
  if (mcguirkAnchor) {
    const pose = new Object3D();
    for (const [lx, lz, localYaw] of [[23.2, -3.5, Math.PI / 2], [-23.2, 3.5, -Math.PI / 2]] as const) {
      const [wx, wz] = toWorld(mcguirkAnchor, [lx, lz]);
      const wy = ground(wx, wz);
      const yaw = mcguirkAnchor.rotY + localYaw;
      carts.push({ x: wx, y: wy, z: wz, yaw });
      pose.position.set(wx, wy, wz);
      pose.rotation.set(0, yaw, 0);
      pose.updateMatrix();
      cartMesh.setMatrixAt(carts.length - 1, pose.matrix);
    }
    cartMesh.count = carts.length;
    cartMesh.instanceMatrix.needsUpdate = true;
    group.add(cartMesh);
  } else {
    cartMesh.count = 0;
  }

  // 2. Thrown football pool + ground shadow ring pool
  const ballGeo = createFootballGeometry();
  const ballMat = patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }));
  const ballMesh = new InstancedMesh(ballGeo, ballMat, MAX_BALLS);
  ballMesh.castShadow = false;
  ballMesh.receiveShadow = false;
  ballMesh.frustumCulled = false;
  ballMesh.count = 0;
  ballMesh.visible = false;

  const ringGeo = new RingGeometry(0.28, 0.44, 16);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new MeshBasicMaterial({ color: '#ffde21', transparent: true, opacity: 0.7, depthWrite: false });
  const ringMesh = new InstancedMesh(ringGeo, ringMat, MAX_BALLS);
  ringMesh.castShadow = false;
  ringMesh.receiveShadow = false;
  ringMesh.frustumCulled = false;
  ringMesh.count = 0;
  ringMesh.visible = false;
  group.add(ballMesh, ringMesh);

  const balls: ThrownBall[] = Array.from({ length: MAX_BALLS }, () => ({
    active: false, resting: false, spiked: false,
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    age: 0, restAge: 0, spin: 0, bounces: 0,
  }));
  let ballCursor = 0;

  // 2b. Thrown lobster pool (no catching; disappears immediately on any impact)
  const lobsterGeo = createLobsterGeometry();
  const lobsterMat = patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }));
  const lobsterMesh = new InstancedMesh(lobsterGeo, lobsterMat, MAX_LOBSTERS);
  lobsterMesh.castShadow = false;
  lobsterMesh.receiveShadow = false;
  lobsterMesh.frustumCulled = false;
  lobsterMesh.count = 0;
  lobsterMesh.visible = false;
  group.add(lobsterMesh);

  const lobsters: ThrownLobster[] = Array.from({ length: MAX_LOBSTERS }, () => ({
    active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, spin: 0,
  }));
  let lobsterCursor = 0;

  // 3. Campus Pond hockey goals (placed on west & east sides of central pond)
  const pondGoals: HockeyGoal[] = [];
  const goalGeo = createGoalGeometry();
  const goalMat = patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }));
  const goalMesh = new InstancedMesh(goalGeo, goalMat, 2);
  goalMesh.castShadow = false;
  goalMesh.receiveShadow = false;
  goalMesh.frustumCulled = false;
  goalMesh.visible = false;

  const lampGeo = new SphereGeometry(0.11, 10, 8);
  const lampMat = new MeshBasicMaterial({ color: '#ff2b2b' });
  const lampMesh = new InstancedMesh(lampGeo, lampMat, 2);
  lampMesh.frustumCulled = false;
  lampMesh.visible = false;

  const goalSpecs: [number, number, number, number, number][] = [
    [-10, -115, 1, 0, Math.PI / 2],
    [36, -115, -1, 0, -Math.PI / 2],
  ];
  for (const [gx, gz, fx, fz, yaw] of goalSpecs) {
    const wy = player.waterLevelAt(gx, gz);
    if (wy !== undefined) pondGoals.push({ x: gx, y: wy, z: gz, fx, fz, yaw, flash: 0 });
  }
  goalMesh.count = pondGoals.length;
  group.add(goalMesh, lampMesh);

  // 4. Sliding hockey puck pool
  const puckGeo = new CylinderGeometry(0.085, 0.085, 0.036, 12);
  const puckMat = patchHorizonFog(new MeshLambertMaterial({ color: '#15171a' }));
  const puckMesh = new InstancedMesh(puckGeo, puckMat, MAX_PUCKS);
  puckMesh.castShadow = false;
  puckMesh.receiveShadow = false;
  puckMesh.frustumCulled = false;
  puckMesh.count = 0;
  puckMesh.visible = false;
  group.add(puckMesh);

  const pucks: ShotPuck[] = Array.from({ length: MAX_PUCKS }, () => ({
    active: false, scored: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, age: 0,
  }));
  let puckCursor = 0;

  // Interaction & charge state
  let charging: 'football' | 'lobster' | 'hockey' | undefined;
  let chargeAmount = 0;
  let throwRelease = -1;
  let shotRelease = -1;
  let spikeClock = -1;
  let spikeSlammed = false;
  let puckReload = 0;
  let goalPop = 0;
  let celebrateBanner: { text: string; detail: string; ttl: number } | undefined;

  const poseObj = new Object3D();
  const ringObj = new Object3D();

  function grabFootball() {
    if (player.state.mode === 'bike' || player.state.swimming) return;
    player.state.hasLobster = false;
    player.state.hasFootball = true;
    audio.playGrabBeer();
  }

  function throwLobster(charge: number) {
    if (!player.state.hasLobster) return;
    player.state.hasLobster = false;
    throwRelease = 0;
    const aim = player.cameraYaw;
    const fx = Math.sin(aim);
    const fz = -Math.cos(aim);
    const rx = Math.cos(aim);
    const rz = Math.sin(aim);
    const speed = 12.5 + 16.5 * charge;
    const vy = 4.2 + 5.5 * charge - player.cameraPitch * 6.5;
    const l = lobsters[lobsterCursor]!;
    lobsterCursor = (lobsterCursor + 1) % MAX_LOBSTERS;
    Object.assign(l, {
      active: true,
      x: player.pos.x + fx * 0.45 + rx * 0.22,
      y: player.pos.y + 1.55,
      z: player.pos.z + fz * 0.45 + rz * 0.22,
      vx: fx * speed + player.state.velocity.x * 0.35,
      vy,
      vz: fz * speed + player.state.velocity.z * 0.35,
      age: 0,
      spin: 0,
    });
    audio.playThrowWhoosh();
  }

  function eatHeldLobster() {
    if (!player.state.hasLobster) return;
    player.state.hasLobster = false;
    cancelCharge();
    player.grantSpeedBoost('lobster', 10);
    audio.playGulp();
    player.celebrate(player.pos.x, player.pos.y, player.pos.z, 'football');
  }

  function spawnBall(init: Omit<ThrownBall, 'active' | 'resting' | 'age' | 'restAge' | 'spin' | 'bounces'>) {
    const b = balls[ballCursor]!;
    ballCursor = (ballCursor + 1) % MAX_BALLS;
    Object.assign(b, init, { active: true, resting: false, age: 0, restAge: 0, spin: 0, bounces: 0 });
  }

  function throwFootball(charge: number) {
    if (!player.state.hasFootball) return;
    player.state.hasFootball = false;
    throwRelease = 0;
    const aim = player.cameraYaw;
    const fx = Math.sin(aim);
    const fz = -Math.cos(aim);
    const rx = Math.cos(aim);
    const rz = Math.sin(aim);
    const speed = 9.5 + 17.5 * charge;
    const vy = 10.5 + 8.5 * charge + Math.max(0, -player.cameraPitch) * 4.5;
    spawnBall({
      spiked: false,
      x: player.pos.x + fx * 0.45 + rx * 0.22,
      y: player.pos.y + 1.55,
      z: player.pos.z + fz * 0.45 + rz * 0.22,
      vx: fx * speed + player.state.velocity.x * 0.35,
      vy,
      vz: fz * speed + player.state.velocity.z * 0.35,
    });
    audio.playThrowWhoosh();
  }

  function shootPuck(charge: number) {
    if (!player.state.onPondIce || puckReload > 0) return;
    const waterY = player.waterLevelAt(player.pos.x, player.pos.z);
    if (waterY === undefined) return;
    shotRelease = 0;
    puckReload = 0.65;
    const aim = player.cameraYaw;
    const fx = Math.sin(aim);
    const fz = -Math.cos(aim);
    const speed = 16.5 + 26.5 * charge;
    const p = pucks[puckCursor]!;
    puckCursor = (puckCursor + 1) % MAX_PUCKS;
    Object.assign(p, {
      active: true,
      scored: false,
      x: player.pos.x + fx * 0.8,
      y: waterY + 0.022,
      z: player.pos.z + fz * 0.8,
      vx: fx * speed,
      vz: fz * speed,
      age: 0,
    });
    audio.playSlapshot();
  }

  function catchBall(ball: ThrownBall) {
    ball.active = false;
    player.state.hasFootball = false;
    spikeClock = 0;
    spikeSlammed = false;
    player.triggerSpikeHop();
  }

  function nearestCart(): CartSpot | undefined {
    const { x, z } = player.pos;
    let best = CART_REACH * CART_REACH;
    let found: CartSpot | undefined;
    for (const c of carts) {
      const d = (c.x - x) ** 2 + (c.z - z) ** 2;
      if (d < best) {
        best = d;
        found = c;
      }
    }
    return found;
  }

  function nearestCatchableBall(): ThrownBall | undefined {
    const { x, y, z } = player.pos;
    let best = CATCH_REACH * CATCH_REACH;
    let found: ThrownBall | undefined;
    for (const b of balls) {
      if (!b.active || b.resting || b.spiked) continue;
      if (b.age < 0.22 || b.vy > 3.5) continue;
      if (Math.abs(b.y - (y + 1.1)) > CATCH_HEIGHT) continue;
      const d = (b.x - x) ** 2 + (b.z - z) ** 2;
      if (d < best) {
        best = d;
        found = b;
      }
    }
    return found;
  }

  function nearestRestingBall(): ThrownBall | undefined {
    const { x, z } = player.pos;
    let best = CART_REACH * CART_REACH;
    let found: ThrownBall | undefined;
    for (const b of balls) {
      if (!b.active || !b.resting) continue;
      const d = (b.x - x) ** 2 + (b.z - z) ** 2;
      if (d < best) {
        best = d;
        found = b;
      }
    }
    return found;
  }

  function startCharge() {
    if (inputPaused() || player.state.mode === 'bike' || player.state.seated) return;
    if (player.state.hasFootball && spikeClock < 0) {
      charging = 'football';
      chargeAmount = 0;
    } else if (player.state.hasLobster) {
      charging = 'lobster';
      chargeAmount = 0;
    } else if (player.state.onPondIce && puckReload <= 0) {
      charging = 'hockey';
      chargeAmount = 0;
    }
  }

  function releaseCharge() {
    if (!charging) return;
    const mode = charging;
    const amt = chargeAmount;
    charging = undefined;
    chargeAmount = 0;
    if (mode === 'football') throwFootball(amt);
    else if (mode === 'lobster') throwLobster(amt);
    else if (mode === 'hockey') shootPuck(amt);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (inputPaused() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'KeyF') {
      e.preventDefault();
      startCharge();
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.code === 'KeyF') releaseCharge();
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 2 || inputPaused()) return;
    if (player.state.hasFootball || player.state.hasLobster || player.state.onPondIce) {
      e.preventDefault();
      startCharge();
    }
  }

  function onPointerUp(e: PointerEvent) {
    if (e.button === 2) releaseCharge();
  }

  function onContextMenu(e: Event) {
    if (player.state.hasFootball || player.state.hasLobster || player.state.onPondIce) e.preventDefault();
  }

  function cancelCharge() {
    charging = undefined;
    chargeAmount = 0;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', cancelCharge);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  function update(dt: number) {
    if (inputPaused()) cancelCharge();

    if (puckReload > 0) puckReload = Math.max(0, puckReload - dt);
    if (celebrateBanner) {
      celebrateBanner.ttl -= dt;
      if (celebrateBanner.ttl <= 0) celebrateBanner = undefined;
    }

    if (charging === 'football') {
      if (!player.state.hasFootball || player.state.mode === 'bike') cancelCharge();
      else chargeAmount = Math.min(1, chargeAmount + dt / CHARGE_TIME_FOOTBALL);
    } else if (charging === 'lobster') {
      if (!player.state.hasLobster || player.state.mode === 'bike') cancelCharge();
      else chargeAmount = Math.min(1, chargeAmount + dt / CHARGE_TIME_LOBSTER);
    } else if (charging === 'hockey') {
      if (!player.state.onPondIce || player.state.mode === 'bike') cancelCharge();
      else chargeAmount = Math.min(1, chargeAmount + dt / CHARGE_TIME_HOCKEY);
    }

    if (throwRelease >= 0) {
      throwRelease += dt / 0.24;
      if (throwRelease >= 1) throwRelease = -1;
    }
    if (shotRelease >= 0) {
      shotRelease += dt / 0.22;
      if (shotRelease >= 1) shotRelease = -1;
    }

    if (spikeClock >= 0) {
      spikeClock += dt / 0.42;
      if (!spikeSlammed && spikeClock >= 0.48) {
        spikeSlammed = true;
        const fx = Math.sin(player.state.heading);
        const fz = -Math.cos(player.state.heading);
        spawnBall({
          spiked: true,
          x: player.pos.x + fx * 0.45,
          y: player.pos.y + 0.85,
          z: player.pos.z + fz * 0.45,
          vx: fx * 1.4,
          vy: -16.5,
          vz: fz * 1.4,
        });
      }
      if (spikeClock >= 1) spikeClock = -1;
    }

    player.setSportsPose({
      hasFootball: player.state.hasFootball,
      hasLobster: player.state.hasLobster,
      throwCharge: charging === 'football' || charging === 'lobster' ? chargeAmount : 0,
      throwRelease: throwRelease >= 0 ? throwRelease : 0,
      spikeAnim: spikeClock >= 0 ? Math.min(1, spikeClock) : 0,
      shotCharge: charging === 'hockey' ? chargeAmount : 0,
      shotRelease: shotRelease >= 0 ? shotRelease : 0,
      hasPuck: puckReload <= 0,
    });

    // Update active thrown / spiked footballs
    let ballCount = 0;
    let ringCount = 0;
    for (const b of balls) {
      if (!b.active) continue;
      b.age += dt;
      if (!b.resting) {
        b.vy -= BALL_GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.spin += dt * (b.spiked ? 26 : 18);
        const floorY = ground(b.x, b.z) + 0.11;
        if (b.y <= floorY) {
          b.y = floorY;
          if (b.spiked && b.bounces === 0) {
            b.bounces++;
            b.vy = 9.2;
            b.vx *= 0.8;
            b.vz *= 0.8;
            audio.playBallSpike();
            audio.playCelebration('football');
            player.celebrate(b.x, floorY, b.z, 'football');
            celebrateBanner = { text: 'TOUCHDOWN SPIKE!', detail: 'McGuirk Alumni Stadium', ttl: 2.3 };
          } else if (Math.abs(b.vy) > 2.2 && b.bounces < 3) {
            b.bounces++;
            b.vy = -b.vy * 0.52;
            b.vx *= 0.65;
            b.vz *= 0.65;
          } else {
            b.vy = 0;
            b.vx = b.vz = 0;
            b.resting = true;
            b.restAge = 0;
          }
        }
      } else {
        b.restAge += dt;
        if (b.restAge > 14) {
          b.active = false;
          continue;
        }
      }

      poseObj.position.set(b.x, b.y, b.z);
      if (b.resting) {
        poseObj.rotation.set(0, b.spin, 0);
      } else {
        const horiz = Math.hypot(b.vx, b.vz);
        const yaw = Math.atan2(b.vx, b.vz);
        const pitch = Math.atan2(b.vy, Math.max(0.1, horiz));
        poseObj.rotation.set(-pitch, yaw, b.spin, 'YXZ');
      }
      poseObj.scale.setScalar(1);
      poseObj.updateMatrix();
      ballMesh.setMatrixAt(ballCount++, poseObj.matrix);

      if (!b.resting) {
        const gy = ground(b.x, b.z) + 0.04;
        const hScale = Math.max(0.65, 1.35 - (b.y - gy) * 0.04);
        ringObj.position.set(b.x, gy, b.z);
        ringObj.rotation.set(0, 0, 0);
        ringObj.scale.setScalar(hScale);
        ringObj.updateMatrix();
        ringMesh.setMatrixAt(ringCount++, ringObj.matrix);
      }
    }
    ballMesh.count = ballCount;
    ballMesh.visible = ballCount > 0;
    if (ballMesh.visible) ballMesh.instanceMatrix.needsUpdate = true;
    ringMesh.count = ringCount;
    ringMesh.visible = ringCount > 0;
    if (ringMesh.visible) ringMesh.instanceMatrix.needsUpdate = true;

    // Update thrown lobsters (disappear immediately on ground, wall, NPC, or player impact; no catching)
    let lobsterCount = 0;
    for (const l of lobsters) {
      if (!l.active) continue;
      l.age += dt;
      l.vy -= BALL_GRAVITY * dt;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.z += l.vz * dt;
      l.spin += dt * 16;
      const waterY = player.waterLevelAt(l.x, l.z);
      const surfaceY = Math.max(ground(l.x, l.z), waterY ?? -Infinity) + 0.12;
      const hitSolid = !player.isSpaceClear(l.x, l.z, l.y);
      const hitActor = l.age > 0.08 && Boolean(extraImpactCheck?.(l.x, l.y, l.z));
      if (l.y <= surfaceY || hitSolid || hitActor || l.age > 6) {
        l.active = false;
        player.splatLobster(l.x, Math.max(l.y, surfaceY), l.z);
        audio.playFootstep();
        continue;
      }
      const horiz = Math.hypot(l.vx, l.vz);
      const yaw = Math.atan2(l.vx, l.vz);
      const pitch = Math.atan2(l.vy, Math.max(0.1, horiz));
      poseObj.position.set(l.x, l.y, l.z);
      poseObj.rotation.set(-pitch, yaw, l.spin, 'YXZ');
      poseObj.scale.setScalar(1);
      poseObj.updateMatrix();
      lobsterMesh.setMatrixAt(lobsterCount++, poseObj.matrix);
    }
    lobsterMesh.count = lobsterCount;
    lobsterMesh.visible = lobsterCount > 0;
    if (lobsterMesh.visible) lobsterMesh.instanceMatrix.needsUpdate = true;

    // Update Campus Pond hockey goals
    const showGoals = pondGoals.length > 0 && player.state.onPondIce;
    goalPop = showGoals ? Math.min(1, goalPop + dt * 5.5) : Math.max(0, goalPop - dt * 6.5);
    goalMesh.visible = goalPop > 0.01;
    let litLamps = 0;
    if (goalMesh.visible) {
      const sy = 0.25 + 0.75 * goalPop;
      for (let i = 0; i < pondGoals.length; i++) {
        const g = pondGoals[i]!;
        if (g.flash > 0) g.flash = Math.max(0, g.flash - dt);
        poseObj.position.set(g.x, g.y, g.z);
        poseObj.rotation.set(0, g.yaw, 0);
        poseObj.scale.set(1, sy, 1);
        poseObj.updateMatrix();
        goalMesh.setMatrixAt(i, poseObj.matrix);
        if (g.flash > 0 && Math.floor(g.flash * 10) % 2 === 0) {
          poseObj.position.set(g.x - g.fx * 0.25, g.y + GOAL_HEIGHT + 0.14, g.z - g.fz * 0.25);
          poseObj.rotation.set(0, 0, 0);
          poseObj.scale.setScalar(1.25);
          poseObj.updateMatrix();
          lampMesh.setMatrixAt(litLamps++, poseObj.matrix);
        }
      }
      goalMesh.instanceMatrix.needsUpdate = true;
    }
    lampMesh.count = litLamps;
    lampMesh.visible = litLamps > 0;
    if (lampMesh.visible) lampMesh.instanceMatrix.needsUpdate = true;

    // Update sliding hockey pucks & goal scoring
    let puckCount = 0;
    for (const p of pucks) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age > 8.5) {
        p.active = false;
        continue;
      }
      const prevX = p.x;
      const prevZ = p.z;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      const spd = Math.hypot(p.vx, p.vz);
      if (spd > 0.05) {
        const decel = Math.max(0, spd - (p.scored ? 14 : 4.2) * dt);
        const k = decel / spd;
        p.vx *= k;
        p.vz *= k;
        if (spd > 3.5 && !p.scored) {
          player.emitPuckIce(dt, p.x, p.y, p.z, Math.atan2(p.vx, -p.vz), spd);
        }
      }

      if (player.waterLevelAt(p.x, p.z) === undefined) {
        p.x = prevX;
        p.z = prevZ;
        p.vx *= -0.45;
        p.vz *= -0.45;
      }

      // Check collision / scoring against both hockey goals
      if (!p.scored && pondGoals.length) {
        for (const g of pondGoals) {
          // Goal local axes: localZ along (fx, fz), localX along (-fz, fx)
          const rx = -g.fz;
          const rz = g.fx;
          const prevLZ = (prevX - g.x) * g.fx + (prevZ - g.z) * g.fz;
          const currLX = (p.x - g.x) * rx + (p.z - g.z) * rz;
          const currLZ = (p.x - g.x) * g.fx + (p.z - g.z) * g.fz;

          if (prevLZ >= -0.05 && currLZ < 0 && Math.abs(currLX) <= GOAL_HALF_W - 0.08) {
            // Entered goal mouth from front!
            p.scored = true;
            p.vx *= 0.22;
            p.vz *= 0.22;
            g.flash = 2.4;
            audio.playCelebration('hockey');
            player.celebrate(g.x, g.y + 0.9, g.z, 'hockey');
            player.celebrate(player.pos.x, player.pos.y, player.pos.z, 'hockey');
            celebrateBanner = { text: 'GOAL! CALE MAKAR #16', detail: 'Campus Pond Hockey', ttl: 2.5 };
            break;
          }
          // Goal post clang
          for (const postSign of [-1, 1]) {
            const px = postSign * GOAL_HALF_W;
            if (Math.hypot(currLX - px, currLZ) < 0.16) {
              p.x = prevX;
              p.z = prevZ;
              p.vx *= -0.65;
              p.vz *= -0.65;
              audio.playGoalPostClang();
              break;
            }
          }
          // Back / sides of net
          if (Math.abs(currLX) <= GOAL_HALF_W + 0.14 && currLZ <= 0.04 && currLZ >= -GOAL_DEPTH - 0.14) {
            p.x = prevX;
            p.z = prevZ;
            p.vx *= -0.45;
            p.vz *= -0.45;
          }
        }
      }

      poseObj.position.set(p.x, p.y, p.z);
      poseObj.rotation.set(0, 0, 0);
      poseObj.scale.setScalar(1);
      poseObj.updateMatrix();
      puckMesh.setMatrixAt(puckCount++, poseObj.matrix);
    }
    puckMesh.count = puckCount;
    puckMesh.visible = puckCount > 0;
    if (puckMesh.visible) puckMesh.instanceMatrix.needsUpdate = true;
  }

  function getPrompt(touch: boolean): SportsPrompt | undefined {
    if (celebrateBanner) {
      return {
        action: celebrateBanner.text,
        detail: celebrateBanner.detail,
        availableWithBeer: true,
        progress: 0,
        trigger: () => {},
      };
    }
    if (charging === 'football') {
      return {
        action: touch ? 'Charging Throw' : 'Release [F] Throw Football',
        detail: `${Math.round(chargeAmount * 100)}% Power`,
        availableWithBeer: true,
        progress: chargeAmount,
        trigger: releaseCharge,
      };
    }
    if (charging === 'lobster') {
      return {
        action: touch ? 'Charging Throw' : 'Release [F] Throw Lobster',
        detail: `${Math.round(chargeAmount * 100)}% Power`,
        availableWithBeer: true,
        progress: chargeAmount,
        trigger: releaseCharge,
      };
    }
    if (charging === 'hockey') {
      return {
        action: touch ? 'Charging Slapshot' : 'Release [F] Shoot Puck',
        detail: `${Math.round(chargeAmount * 100)}% Power`,
        availableWithBeer: true,
        progress: chargeAmount,
        trigger: releaseCharge,
      };
    }
    const catchable = nearestCatchableBall();
    if (catchable) {
      return {
        action: touch ? 'Catch Football' : '[E] Catch Football',
        detail: 'Spike on Catch!',
        availableWithBeer: true,
        trigger: () => catchBall(catchable),
      };
    }
    if (!player.state.hasFootball && player.state.mode === 'walk' && !player.state.swimming) {
      const cart = nearestCart();
      if (cart) {
        return {
          action: touch ? 'Grab Football' : '[E] Grab Football',
          detail: 'McGuirk Ball Cart',
          availableWithBeer: true,
          trigger: grabFootball,
        };
      }
      const resting = nearestRestingBall();
      if (resting) {
        return {
          action: touch ? 'Pick Up Football' : '[E] Pick Up Football',
          detail: 'McGuirk Field',
          availableWithBeer: true,
          trigger: () => {
            resting.active = false;
            grabFootball();
          },
        };
      }
    }
    if (player.state.hasLobster) {
      return {
        holdToCharge: true,
        action: touch ? 'Tap to eat · Hold to throw' : '[E] Eat Lobster · Hold [F] Throw',
        detail: '1.5× Speed for 10s (or throw it!)',
        availableWithBeer: true,
        trigger: eatHeldLobster,
      };
    }
    if (player.state.hasFootball) {
      return {
        holdToCharge: true,
        action: touch ? 'Hold to Throw Football' : 'Hold [F] / RMB Throw',
        detail: 'Aim with camera, release to throw',
        availableWithBeer: false,
        trigger: () => {},
      };
    }
    if (player.state.onPondIce && puckReload <= 0) {
      return {
        holdToCharge: true,
        action: touch ? 'Hold to Shoot Puck' : 'Hold [F] / RMB Shoot',
        detail: 'Aim across pond at hockey goals',
        availableWithBeer: false,
        trigger: () => {},
      };
    }
    return undefined;
  }

  return {
    group,
    carts: () => carts.map(({ x, y, z }) => ({ x, y, z })),
    goals: () => pondGoals.map(({ x, y, z, fx, fz }) => ({ x, y, z, fx, fz })),
    activeBalls: () => balls.filter(b => b.active).map(({ x, y, z, vy, resting, spiked }) => ({ x, y, z, vy, resting, spiked })),
    activeLobsters: () => lobsters.filter(l => l.active).map(({ x, y, z, vy }) => ({ x, y, z, vy })),
    activePucks: () => pucks.filter(p => p.active).map(({ x, y, z, scored }) => ({ x, y, z, scored })),
    get charging() { return charging; },
    get chargeAmount() { return chargeAmount; },
    get celebration() { return celebrateBanner?.text; },
    startCharge,
    releaseCharge,
    cancelCharge,
    grabFootball,
    catchNearby: () => {
      const b = nearestCatchableBall();
      if (!b) return false;
      catchBall(b);
      return true;
    },
    update,
    getPrompt,
    dispose() {
      cancelCharge();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', cancelCharge);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      for (const m of [cartMesh, ballMesh, ringMesh, lobsterMesh, goalMesh, lampMesh, puckMesh]) {
        m.dispose();
        m.geometry.dispose();
        (m.material as { dispose: () => void }).dispose();
      }
      group.clear();
    },
  };
}
