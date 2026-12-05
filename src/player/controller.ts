import { COURT_ID, COURT_HALF_WIDTH, COURT_HALF_LENGTH } from '../world/landmarks/basketball-layout';
import { toLocal } from '../world/landmarks';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { AudioSystem } from '../audio';
import type { Point, Polygon } from '../world/geodata';
import type { TerrainData } from '../world/load-terrain';
import { createPondWaterSampler } from '../world/terrain-sampler';
import { createAvatar } from './avatar';
import { SpatialHash } from './collision';
import type { LandmarkPhysics } from './landmark-physics';
import { drunkEffects } from './drunk';
import { createPlayerTrail } from './effects-trail';
import { createTouchControls } from './touch-controls';
import { bikeAcceleration } from './bike-physics';
import { createPlayerState, type CharacterId, type SelectableCharacterId } from './index';

function pointInRing(x: number, z: number, ring: readonly Point[] | undefined) {
  if (!ring?.length) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]!;
    const [bx, bz] = ring[j]!;
    if ((az > z) !== (bz > z) && x < ax + ((bx - ax) * (z - az)) / (bz - az)) inside = !inside;
  }
  return inside;
}

export const UPWARD_SPAWN_PITCH = -0.22;
export const DEFAULT_PITCH = 0.20;

export interface OverlookDeck {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  deckY: number;
}

export function createController(
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  data: TerrainData,
  ground: (x: number, z: number) => number,
  audio: AudioSystem,
  inputPaused = () => false,
  landmarkPhysics?: LandmarkPhysics,
  onHop?: () => void,
  extraObstacles: Polygon[] = [],
  onDoubleJump?: () => void,
) {
  const {
    buildings,
    zones,
    roadsPaths,
    campus: { metadata: m },
  } = data;
  const basketballCourt = zones.landmarks?.find(anchor => anchor.id === COURT_ID);
  const maxX = m.xMin + m.stepX * (m.width - 1),
    maxZ = m.zMin + m.stepZ * (m.height - 1);
  const bounds: Point[] = [
    [m.xMin, m.zMin],
    [maxX, m.zMin],
    [maxX, maxZ],
    [m.xMin, maxZ],
  ];
  const landmarkPolys = landmarkPhysics
    ? []
    : zones.landmarkFootprints.map((b) => b.polygon);
  const baseObstacles = new SpatialHash(
    [...buildings.map((b) => b.polygon), ...landmarkPolys, ...extraObstacles],
    bounds,
  );
  const pondObstacles = new SpatialHash(roadsPaths.pond);
  let winterSnow = false;
  const waterLevelAt = createPondWaterSampler(roadsPaths.pond, data.campus.samples, data.campus.metadata);
  const fallbackObstacles = landmarkPhysics
    ? undefined
    : new SpatialHash([...buildings, ...zones.landmarkFootprints].map((b) => b.polygon).concat(extraObstacles), bounds);
  const state = createPlayerState(),
    avatar = createAvatar(),
    trail = createPlayerTrail(),
    mcguirkRing = zones.athleticFields?.mcguirk?.[0],
    pos = new Vector3();
  // Spawn on clear ground south of the pond, facing Old Chapel.
  let placed = false;
  for (let z = -16; !placed && z <= 32; z += 2)
    for (let x = -25; x <= 25; x += 2) {
      if (baseObstacles.canStand(x, z, 0.55) && pondObstacles.canStand(x, z, 0.55)) {
        pos.set(x, ground(x, z), z);
        placed = true;
        break;
      }
    }
  if (!placed) throw new Error('No clear pond-side spawn.');
  let groundY = pos.y;
  let onElevatedDeck = false;
  function sampleWalkable(px: number, pz: number, refFootY = groundY, jumpY = 0) {
    const tg = ground(px, pz);
    return landmarkPhysics ? landmarkPhysics.sampleFloor(px, pz, refFootY, jumpY, tg) : { y: tg, elevated: false };
  }
  const keys = new Set<string>(),
    events = new AbortController(),
    options = { signal: events.signal };
  let yaw = -1.18,
    pitch = UPWARD_SPAWN_PITCH,
    first = false,
    portrait = false,
    speed = 0,
    phase = 0,
    strideAmp = 0,
    cadence = 0,
    steer = 0,
    lean = 0,
    clock = 0,
    hopY = 0,
    hopVy = 0,
    airJumps = 0,
    landDip = 0,
    airPitch = 0,
    transformClock = 0,
    pulsePhase = 0,
    tapSprint = false,
    lastForwardTap = -1,
    lastOrbitAt = -10,
    reverseHold = 0,
    slopForward = 0,
    slopSide = 0,
    frozen = false,
    stagger = 0,
    beerPose = { hasBeer: false, grabAnim: 0, drinkAnim: 0, drinkFinish: 0 },
    sportsPose = {
      hasFootball: false,
      hasBasketball: false,
      basketballCharge: 0,
      basketballRelease: 0,
      hasLobster: false,
      throwCharge: 0,
      throwRelease: 0,
      spikeAnim: 0,
      shotCharge: 0,
      shotRelease: 0,
      hasPuck: true,
    };
  const smokeOrigin = new Vector3();
  let puffAnim = 0;
  let overlookDeck: OverlookDeck | undefined;
  state.heading = yaw;
  const touch = createTouchControls(canvas, {
    inputPaused,
    onOrbit(dx, dy) {
      yaw += dx * 0.005;
      pitch = MathUtils.clamp(pitch + dy * 0.004, -0.28, 1);
      lastOrbitAt = clock;
    },
  });

  let seatApproach: Point | undefined;
  function stand() {
    if (!seatApproach) return;
    const [x, z] = seatApproach;
    teleport(x, z, state.heading);
  }
  function sit(x: number, z: number, yaw: number, seatY: number) {
    if (frozen || hopY > 0.05 || state.mode === 'bike') return;
    const approach: Point = [pos.x, pos.z];
    teleport(x, z, Math.PI - yaw);
    seatApproach = approach;
    state.seated = true;
    groundY = seatY - 0.44;
    state.position.y = pos.y = groundY;
    reset();
  }
  function hop() {
    if (state.seated) { stand(); return; }
    if (frozen || state.ridingBus) return;
    if (hopY <= 0.02 && hopVy <= 0) {
      hopVy = state.mode === 'bike' ? 4.1 : 4.6 * (state.onBasketballCourt ? Math.sqrt(1.5) : 1);
      airJumps = 1;
      onHop?.();
    } else if (state.mode === 'walk' && state.character === 'cady' && airJumps === 1) {
      // Cady Coleman EVA thruster double-jump while airborne.
      hopVy = 4.9;
      airJumps = 2;
      trail.emitSuitBurst(pos.x, pos.y - 0.55, pos.z);
      onDoubleJump?.();
      onHop?.();
    }
  }
  function triggerTransform(nextChar: CharacterId) {
    if (state.character === nextChar) return;
    state.character = nextChar;
    transformClock = 0.55;
    trail.emitSuitBurst(pos.x, pos.y, pos.z);
  }
  function setCharacter(id: SelectableCharacterId) {
    state.selectedCharacter = id;
    if (!state.onFootballField && !state.onBasketballCourt) triggerTransform(id);
  }
  let bikeRaceActive = false;
  function toggleBike() {
    if (state.ridingBus) return;
    if (state.seated) stand();
    if (state.mode === 'walk') {
      if (state.swimming || state.onPondIce || state.onBasketballCourt) return;
      state.mode = 'bike';
      state.hasFootball = state.hasBasketball = false;
      state.hasLobster = false;
      speed = Math.hypot(state.velocity.x, state.velocity.z);
    } else {
      state.mode = 'walk';
      const carry = MathUtils.clamp(speed, -1.6, 8.2);
      state.velocity.x = Math.sin(state.heading) * carry;
      state.velocity.z = -Math.cos(state.heading) * carry;
      speed = 0;
      reverseHold = 0;
    }
  }
  function toggleView() {
    first = !first;
    avatar.model.visible = !first && !state.ridingBus;
  }
  function reset() {
    keys.clear();
    tapSprint = false;
    touch.reset();
  }
  window.addEventListener('blur', reset, options);
  window.addEventListener(
    'keydown',
    (e) => {
      if (inputPaused() || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (
        ![
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'ShiftLeft',
          'ShiftRight',
          'Space',
          'KeyB',
          'KeyV',
        ].includes(e.code)
      )
        return;
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      keys.add(e.code);
      if (!e.repeat) {
        if (e.code === 'KeyB' && !bikeRaceActive) toggleBike();
        if (e.code === 'KeyV') toggleView();
        if (e.code === 'KeyW' || e.code === 'ArrowUp') {
          if (clock - lastForwardTap <= 0.34) tapSprint = true;
          lastForwardTap = clock;
        }
        if (e.code === 'Space') hop();
      }
    },
    options,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      keys.delete(e.code);
      if (!keys.has('KeyW') && !keys.has('ArrowUp')) tapSprint = false;
    },
    options,
  );
  const held = (...codes: string[]) => Number(codes.some((k) => keys.has(k)));
  const target = new Vector3(),
    look = new Vector3(),
    follow = new Vector3().copy(pos);
  let initialized = false;
  /** Nearest clear standing spot within `maxRadius` m, spiralling out from (x, z). */
  function clearSpot(x: number, z: number, maxRadius = 40): [number, number] | undefined {
    for (let r = 0; r <= maxRadius; r += 1.5)
      for (let i = 0, n = Math.max(1, Math.round((2 * Math.PI * r) / 1.5)); i < n; i++) {
        const px = x + r * Math.cos((i / n) * 2 * Math.PI),
          pz = z + r * Math.sin((i / n) * 2 * Math.PI);
        if (px <= m.xMin + 1 || px >= maxX - 1 || pz <= m.zMin + 1 || pz >= maxZ - 1) continue;
        if (landmarkPhysics) {
          const floor = sampleWalkable(px, pz, ground(px, pz), 0);
          const pondOk = floor.elevated || pondObstacles.canStand(px, pz, 0.6);
          if (baseObstacles.canStand(px, pz, 0.6) && pondOk && landmarkPhysics.canStand(px, pz, floor.y, 0.6)) {
            return [px, pz];
          }
        } else if (fallbackObstacles?.canStand(px, pz, 0.6)) {
          return [px, pz];
        }
      }
    return undefined;
  }
  /** Drop the player on foot at (x, z), facing `heading`, with the camera snapped behind. */
  function teleport(x: number, z: number, heading: number, initialPitch = DEFAULT_PITCH, overlook?: OverlookDeck) {
    seatApproach = undefined;
    if (state.ridingBus) {
      state.ridingBus = false;
      touch.setRidingBus(false);
      avatar.model.visible = !first;
    }
    state.seated = false;
    state.mode = 'walk';
    Object.assign(state.velocity, { x: 0, y: 0, z: 0 });
    speed = steer = lean = slopForward = slopSide = hopY = hopVy = airJumps = landDip = airPitch = reverseHold = 0;
    tapSprint = false;
    overlookDeck = overlook;
    beerPose = { hasBeer: false, grabAnim: 0, drinkAnim: 0, drinkFinish: 0 };
    state.heading = yaw = heading;
    pitch = MathUtils.clamp(initialPitch, -0.28, 1);
    updateSportsZone(x, z);
    const sampled = overlook
      ? { y: overlook.deckY, elevated: true }
      : sampleWalkable(x, z, ground(x, z), 0);
    const waterY = overlook || sampled.elevated ? undefined : waterLevelAt(x, z);
    const depth = waterY !== undefined ? waterY - sampled.y : 0;
    if (waterY !== undefined && (winterSnow || state.character === 'makar') && depth > 0.02) {
      state.onPondIce = true;
      state.swimming = false;
      groundY = Math.max(sampled.y, waterY);
    } else if (waterY !== undefined && depth > 0.65) {
      state.swimming = true;
      state.onPondIce = false;
      groundY = waterY - 0.90;
    } else {
      state.swimming = false;
      state.onPondIce = false;
      groundY = sampled.y;
    }
    onElevatedDeck = sampled.elevated;
    pos.set(x, groundY, z);
    Object.assign(state.position, { x, y: pos.y, z });
    initialized = false;
  }
  let previousBusHeading = 0;
  function followBus(position: Vector3, heading: number, dt: number) {
    const turn = heading - previousBusHeading;
    yaw += Math.atan2(Math.sin(turn), Math.cos(turn));
    previousBusHeading = heading;
    state.heading = heading;
    pos.copy(position);
    pos.y += 1.24;
    Object.assign(state.position, pos);
    const originY = position.y + (first ? 2.40 : 3.0);
    const fx = Math.sin(heading), fz = -Math.cos(heading);
    if (first) {
      camera.position.set(position.x + fx * 5.80, originY, position.z + fz * 5.80);
      camera.lookAt(look.set(Math.sin(yaw), -Math.tan(pitch - DEFAULT_PITCH), -Math.cos(yaw)).add(camera.position));
    } else {
      const boom = 10.8 * touch.boom;
      const dx = -Math.sin(yaw) * boom, dz = Math.cos(yaw) * boom;
      let hit = (fallbackObstacles ?? baseObstacles).hit(position.x, position.z, dx, dz, 0.24).t;
      if (landmarkPhysics) {
        hit = Math.min(hit, landmarkPhysics.hitWalls(position.x, position.z, originY - 0.3, originY + 0.4, dx, dz, 0.24).t);
      }
      const x = position.x + dx * hit, z = position.z + dz * hit;
      const y = Math.max(ground(x, z) + 1.2, originY + 2.4 + Math.sin(pitch) * 3);
      camera.position.set(x, y, z);
      camera.lookAt(look.set(position.x + fx * 1.5, originY - 1.2, position.z + fz * 1.5));
    }
    camera.fov = MathUtils.damp(camera.fov, portrait || camera.aspect < 0.85 ? 74 : 58, 5, dt);
    camera.updateProjectionMatrix();
    trail.update(dt);
  }

  function boardBus(position: Vector3, heading: number) {
    teleport(position.x, position.z, heading);
    reset();
    state.ridingBus = state.seated = true;
    touch.setRidingBus(true);
    state.hasFootball = state.hasBasketball = state.hasLobster = false;
    avatar.model.visible = false;
    previousBusHeading = heading;
    followBus(position, heading, 0);
  }

  function updateSportsZone(x: number, z: number) {
    const football = !overlookDeck && pointInRing(x, z, mcguirkRing);
    let basketball = false;
    if (!overlookDeck && basketballCourt && Math.abs(x - basketballCourt.x) < 32 && Math.abs(z - basketballCourt.z) < 32) {
      const [localX, localZ] = toLocal(basketballCourt, [x, z]);
      basketball = Math.abs(localX) <= COURT_HALF_WIDTH && Math.abs(localZ) <= COURT_HALF_LENGTH;
    }
    if (football === state.onFootballField && basketball === state.onBasketballCourt) return;
    state.onFootballField = football;
    state.onBasketballCourt = basketball;
    if ((football || basketball) && state.mode === 'bike') toggleBike();
    if (!football) state.hasFootball = false;
    if (!basketball) state.hasBasketball = false;
    triggerTransform(football ? 'football' : basketball ? 'basketball' : state.selectedCharacter);
  }

  function update(dt: number) {
    const bikeRaceMultiplier = bikeRaceActive ? 1.5 : 1;
    clock += dt;
    if (state.speedBoostTimer > 0) {
      state.speedBoostTimer = Math.max(0, state.speedBoostTimer - dt);
      if (state.speedBoostTimer === 0) state.speedBoostKind = '';
    }
    if (transformClock > 0) transformClock = Math.max(0, transformClock - dt);
    const transformNorm = transformClock / 0.55;
    const transformSpin = transformClock > 0 ? (1 - transformNorm) * Math.PI * 2 : 0;
    const transformPop = transformClock > 0 ? Math.sin(Math.PI * transformNorm) : 0;
    const fx = drunkEffects(state.drunkLevel);
    const [touchX, touchY] = touch.axes;
    const rawForward = frozen ? 0 : MathUtils.clamp(held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + touchY, -1, 1);
    const rawSide = frozen ? 0 : MathUtils.clamp(held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + touchX, -1, 1);
    if (state.seated && (rawForward || rawSide)) stand();
    const touchSprint = touch.sprint;
    const sprinting = !frozen && (held('ShiftLeft', 'ShiftRight') > 0 || (tapSprint && rawForward > 0.1) || touchSprint);
    // Drunk input slop: controls answer late.
    const respond = fx.lag > 0 ? 1 - Math.exp(-dt / fx.lag) : 1;
    slopForward += (rawForward - slopForward) * respond;
    slopSide += (rawSide - slopSide) * respond;
    const forward = slopForward,
      side = slopSide;
    // Two incommensurate waves read as aimless wandering rather than a regular weave.
    const wander = Math.sin(clock * 0.53) * 0.7 + Math.sin(clock * 1.37 + 1) * 0.3;
    const bike = state.mode === 'bike',
      v = state.velocity;
    let grade = 0;
    if (bike) {
      steer = MathUtils.damp(steer, side * 0.5 + fx.drift * wander, 9, dt);
      // Do not spin in place at zero rolling speed; reverse steering pivots cleanly when backing out.
      const absSpeed = Math.abs(speed);
      const turnDir = speed < -0.05 ? -1 : 1;
      const turnRate = Math.min(1, absSpeed / 0.9) * MathUtils.clamp(absSpeed, 0.9, 3.8);
      const deltaHeading = steer * turnRate * turnDir * dt;
      state.heading += deltaHeading;
      yaw += deltaHeading;
      const sx = Math.sin(state.heading),
        sz = -Math.cos(state.heading);
      grade = (sampleWalkable(pos.x + sx, pos.z + sz, groundY, 0).y - sampleWalkable(pos.x - sx, pos.z - sz, groundY, 0).y) / 2;
      const reversingInput = !frozen && forward < -0.1;
      if (speed > 0.05) {
        reverseHold = 0;
        const brake = frozen || reversingInput ? 1 : 0;
        const drive = forward > 0 ? forward * (sprinting ? 1.48 : 0.68) : 0;
        const acceleration = bikeAcceleration(speed / bikeRaceMultiplier, grade, drive, brake) * bikeRaceMultiplier;
        speed = MathUtils.clamp(speed + acceleration * dt, 0, 22 * bikeRaceMultiplier);
      } else if (reversingInput) {
        // Pause briefly at zero after braking so stopping never snaps straight into reverse.
        reverseHold += dt;
        if (reverseHold >= 0.22) {
          speed = MathUtils.clamp(speed + forward * 3.2 * dt, -1.6, 0);
        } else {
          speed = 0;
        }
      } else {
        reverseHold = 0;
        if (speed < 0) {
          speed = Math.min(0, speed + 5.5 * dt);
        } else {
          const drive = !frozen && forward > 0 ? forward * (sprinting ? 1.48 : 0.68) : 0;
          const acceleration = bikeAcceleration(speed / bikeRaceMultiplier, grade, drive, frozen ? 1 : 0) * bikeRaceMultiplier;
          speed = MathUtils.clamp(speed + acceleration * dt, 0, 22 * bikeRaceMultiplier);
        }
      }
      v.x = sx * speed;
      v.z = sz * speed;
    } else {
      const moveX = Math.sin(yaw) * forward + Math.cos(yaw) * side;
      const moveZ = -Math.cos(yaw) * forward + Math.sin(yaw) * side;
      const moveLen = Math.hypot(moveX, moveZ);
      if (moveLen > 0.05) {
        const ux = moveX / moveLen, uz = moveZ / moveLen;
        grade = (sampleWalkable(pos.x + ux, pos.z + uz, groundY, 0).y - sampleWalkable(pos.x - ux, pos.z - uz, groundY, 0).y) / 2;
      }
      const slopeDrag = state.swimming || state.onPondIce ? 1 : MathUtils.clamp(1 - Math.max(0, grade) * 0.65, 0.78, 1);
      const boosted = state.onFootballField || state.onBasketballCourt ||
        (state.onPondIce && state.character === 'makar') || state.speedBoostTimer > 0;
      const fieldBoost = boosted ? 1.5 : 1;
      const pace = state.swimming
        ? sprinting ? 4.3 : 2.7
        : (sprinting ? 8.2 : 3.8) * slopeDrag * fieldBoost;
      const scale = pace / Math.max(1, Math.hypot(forward, side));
      // Drunk stride: a sideways lurch each step plus a slow drift, only while moving.
      const moving = Math.min(1, Math.hypot(forward, side));
      const lurch = fx.wobble * moving * (Math.sin(phase * 0.5) * 0.6 + wander * 0.4);
      const rx = Math.cos(state.heading),
        rz = Math.sin(state.heading);
      const ordinaryIce = state.onPondIce && state.character !== 'makar';
      const dampRate = ordinaryIce ? (moving > 0.05 ? 4.3 : 1.85) : state.onPondIce ? 9 : state.swimming ? 6.5 : 10;
      v.x = MathUtils.damp(v.x, scale * moveX + rx * lurch, dampRate, dt);
      v.z = MathUtils.damp(v.z, scale * moveZ + rz * lurch, dampRate, dt);
      const aiming = sportsPose.throwCharge > 0 || sportsPose.shotCharge > 0 || sportsPose.basketballCharge > 0;
      if (aiming) {
        const aimAngle = Math.atan2(Math.sin(yaw - state.heading), Math.cos(yaw - state.heading));
        state.heading += aimAngle * (1 - Math.exp(-16 * dt));
      } else if (Math.hypot(v.x, v.z) > 0.1) {
        const angle = Math.atan2(v.x, -v.z) - state.heading;
        state.heading += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-12 * dt));
      }
    }
    const radius = 0.45;
    let x: number, z: number;
    if (overlookDeck) {
      const nx = pos.x + v.x * dt;
      const nz = pos.z + v.z * dt;
      const odx = nx - overlookDeck.x;
      const odz = nz - overlookDeck.z;
      const d = Math.hypot(odx, odz);
      if (d > overlookDeck.radius) {
        const s = overlookDeck.radius / d;
        x = overlookDeck.x + odx * s;
        z = overlookDeck.z + odz * s;
      } else {
        x = nx;
        z = nz;
      }
    } else {
      const dx = MathUtils.clamp(pos.x + v.x * dt, m.xMin + radius, maxX - radius) - pos.x;
      const dz = MathUtils.clamp(pos.z + v.z * dt, m.zMin + radius, maxZ - radius) - pos.z;
      if (landmarkPhysics) {
        [x, z] = landmarkPhysics.move(pos.x, pos.z, groundY + hopY, dx, dz, radius, baseObstacles, undefined, onElevatedDeck, hopY > 0);
      } else {
        [x, z] = fallbackObstacles!.move(pos.x, pos.z, dx, dz, radius);
      }
    }
    const distance = Math.hypot(x - pos.x, z - pos.z);
    if (dt > 0 && bike && distance < Math.abs(speed) * dt * 0.98) speed = Math.sign(speed) * (distance / dt);

    const hopping = hopY > 0 || hopVy > 0;
    if (hopping) {
      hopVy -= 16 * dt;
      hopY += hopVy * dt;
      if (bike) airPitch = MathUtils.clamp(hopVy * 0.055, -0.14, 0.24);
    } else {
      landDip = MathUtils.damp(landDip, 0, 14, dt);
      airPitch = MathUtils.damp(airPitch, 0, 12, dt);
    }

    const sampled = state.seated ? { y: groundY, elevated: onElevatedDeck } : overlookDeck
      ? { y: overlookDeck.deckY, elevated: true }
      : sampleWalkable(x, z, groundY, Math.max(0, hopY));
    onElevatedDeck = sampled.elevated;
    const waterY = overlookDeck || sampled.elevated || state.seated ? undefined : waterLevelAt(x, z);
    const waterDepth = waterY !== undefined ? waterY - sampled.y : 0;
    const nearSurface = !hopping || groundY + hopY <= (waterY ?? 0) + 0.18;
    let nextPondIce = false;
    let nextSwimming = false;
    if (waterY !== undefined) {
      if (winterSnow || state.character === 'makar') {
        nextPondIce = state.onPondIce ? waterDepth > -0.04 : (nearSurface && waterDepth > 0.02);
      } else {
        nextSwimming = state.swimming ? waterDepth > 0.55 : (nearSurface && waterDepth > 0.65);
      }
    }
    if (state.mode === 'bike' && (nextSwimming || nextPondIce || waterDepth > 0.35)) {
      toggleBike();
    }
    state.swimming = nextSwimming;
    state.onPondIce = nextPondIce;
    const nextGroundY = state.onPondIce && waterY !== undefined
      ? Math.max(sampled.y, waterY)
      : state.swimming && waterY !== undefined
        ? waterY - 0.90
        : sampled.y;

    if (hopping) {
      // Preserve airborne world Y across step-height changes so landing on a platform never pops upward.
      const worldYBefore = groundY + hopY;
      hopY = Math.max(0, worldYBefore - nextGroundY);
      if (hopY <= 0) {
        hopY = 0;
        hopVy = 0;
        airJumps = 0;
        landDip = bike ? 0.14 : 0.18;
        if (state.swimming) audio.playWaterSplash();
        else audio.playFootstep();
      }
    } else if (groundY - nextGroundY > 0.25) {
      // Dropping off an elevated deck > 0.25 m smoothly engages gravity.
      hopY = groundY - nextGroundY;
      hopVy = 0;
    }
    groundY = nextGroundY;
    const y = groundY + hopY;
    if (dt > 0) v.y = (y - pos.y) / dt;
    pos.set(x, y, z);
    updateSportsZone(x, z);
    Object.assign(state.position, { x, y, z });
    const horizSpeed = dt > 0 ? distance / dt : Math.hypot(v.x, v.z);
    const wading = !state.swimming && !state.onPondIce && waterY !== undefined && waterDepth > 0.05 && hopY <= 0.02;
    strideAmp = MathUtils.damp(
      strideAmp,
      state.swimming ? Math.min(1, horizSpeed / 2.6) : bike ? 1 : Math.min(1.15, horizSpeed / 3.4),
      state.swimming ? 8 : 10,
      dt,
    );
    if (state.swimming) {
      phase += dt * (1.8 + horizSpeed * 1.15);
      cadence += dt * (0.45 + horizSpeed * 0.45);
      if (hopY <= 0.02 && cadence > 1.05) {
        audio.playWaterSplash();
        cadence = 0;
      }
    } else {
      phase += distance * (bike ? Math.sign(speed || 1) / 0.35 : 2.35);
      cadence += distance;
      if (hopY <= 0.02 && cadence > (bike ? 2.5 : 1.15)) {
        if (wading) audio.playWaterSplash();
        else if (!bike) audio.playFootstep();
        else if (forward <= 0) audio.playFreewheel();
        cadence = 0;
      }
    }
    lean = MathUtils.damp(lean, bike ? steer * Math.min(Math.abs(speed) / 10, 1) * 0.55 * (speed < 0 ? -1 : 1) : 0, 7, dt);
    if (state.character === 'makar' && !bike && hopY < 0.18) {
      trail.emitIceStep(dt, pos.x, groundY, pos.z, state.heading, horizSpeed);
      if (state.onPondIce && waterY !== undefined) {
        trail.emitPondIceWake(dt, pos.x, waterY, pos.z, state.heading, horizSpeed);
      }
    } else if ((state.swimming || wading) && waterY !== undefined) {
      trail.emitWaterRipple(dt, pos.x, waterY, pos.z, state.heading, horizSpeed);
    }

    if (state.onFootballField || state.onBasketballCourt || state.onPondIce || state.speedBoostTimer > 0) {
      const ratio = Math.min(1, horizSpeed / 12.3);
      pulsePhase += dt * (4 + 8 * ratio);
      const targetPulse = Math.min(100, 34 + 52 * ratio + 14 * (0.5 + 0.5 * Math.sin(pulsePhase)));
      state.stadiumPulse = MathUtils.damp(state.stadiumPulse, targetPulse, 8, dt);
    } else {
      state.stadiumPulse = MathUtils.damp(state.stadiumPulse, 0, 10, dt);
    }
    avatar.model.position.copy(pos);
    const sway = (Math.sin(clock * 0.8) + 0.4 * Math.sin(clock * 1.9 + 0.7)) / 1.4;
    avatar.model.rotation.set(
      state.swimming || state.onPondIce ? 0 : Math.atan(grade) + stagger * 0.25,
      -state.heading,
      fx.roll * 2.5 * sway + stagger * 0.35,
      'YXZ',
    );
    avatar.animate({
      character: state.character,
      riding: bike,
      seated: state.seated,
      swimming: state.swimming,
      onPondIce: state.onPondIce,
      phase,
      steer,
      lean,
      strideAmp,
      sprinting,
      airHeight: hopY,
      airPitch,
      landDip,
      transformSpin,
      transformPop,
      ...beerPose,
      ...sportsPose,
      hasJoint: state.puffsRemaining > 0,
      puffAnim,
    });
    if (state.puffsRemaining > 0 && avatar.sampleJointTip(smokeOrigin)) {
      trail.emitJointSmoke(dt, smokeOrigin.x, smokeOrigin.y, smokeOrigin.z);
    }
    trail.update(dt);

    // Gentle camera auto-follow behind moving player when not actively orbiting.
    if (!touch.orbiting && clock - lastOrbitAt > 1.4 && (bike ? speed > 1.5 : forward > 0.3 && Math.abs(side) < 0.25)) {
      const yawDiff = Math.atan2(Math.sin(state.heading - yaw), Math.cos(state.heading - yaw));
      yaw += yawDiff * (1 - Math.exp(-(bike ? 2.3 : 1.1) * dt));
    }

    follow.x = MathUtils.damp(follow.x, pos.x, 14, dt);
    follow.z = MathUtils.damp(follow.z, pos.z, 14, dt);
    follow.y = MathUtils.damp(follow.y, groundY + hopY * 0.45, 14, dt);
    if (!initialized) follow.set(pos.x, groundY + hopY * 0.45, pos.z);

    const wide = portrait || camera.aspect < 0.85;
    const speedFov = state.onFootballField || state.onBasketballCourt || state.onPondIce || state.speedBoostTimer > 0
      ? Math.min(9, horizSpeed * 0.72)
      : sprinting ? 4 : 0;
    const fov = (wide ? 74 : 58) + (bike ? Math.max(0, speed) * 0.65 : speedFov);
    camera.fov = MathUtils.damp(camera.fov, fov, 5, dt);
    camera.updateProjectionMatrix();
    if (first) {
      camera.position.copy(pos);
      camera.position.y += state.seated ? 1.08 : bike ? 1.68 : state.onBasketballCourt ? 1.90 : 1.52;
      look.set(Math.sin(yaw), -Math.tan(pitch - 0.20), -Math.cos(yaw)).add(camera.position);
    } else {
      look.copy(follow);
      // Slightly higher look-at target frames the smaller student gently closer to the bottom edge.
      look.y += state.seated ? 1.04 : state.onBasketballCourt ? 1.68 : 1.44;
      const boom = (bike ? 5.2 : 4.2) * touch.boom;
      const bx = -Math.sin(yaw) * boom * Math.cos(pitch),
        bz = Math.cos(yaw) * boom * Math.cos(pitch);
      let hit = overlookDeck ? { t: 1 } : (fallbackObstacles ?? baseObstacles).hit(pos.x, pos.z, bx, bz, 0.18);
      if (!overlookDeck && landmarkPhysics) {
        const wh = landmarkPhysics.hitWalls(pos.x, pos.z, look.y - 0.3, look.y + 0.4, bx, bz, 0.18);
        if (wh.t < hit.t) hit = wh;
      }
      target.set(pos.x + bx * hit.t, look.y + (0.42 + boom * Math.sin(pitch)) * hit.t, pos.z + bz * hit.t);
      const camWaterY = overlookDeck ? undefined : waterLevelAt(target.x, target.z);
      const rawCamFloor = overlookDeck ? overlookDeck.deckY : sampleWalkable(target.x, target.z, groundY, 0).y;
      const camFloor = camWaterY !== undefined ? Math.max(rawCamFloor, camWaterY) : rawCamFloor;
      target.y = Math.max(target.y, camFloor + 0.35);
      camera.position.copy(target);
    }
    look.y -= stagger * 1.2;
    camera.lookAt(look);
    // Cheerful roll sway that grows with the drunk level, plus a lurch during a blackout stagger.
    camera.rotateZ(fx.roll * sway + stagger * 0.22);
    initialized = true;
  }
  return {
    state,
    pos,
    get animationPhase() { return phase; },
    get cameraYaw() { return yaw; },
    get cameraPitch() { return pitch; },
    waterLevelAt,
    celebrate(x: number, y: number, z: number, kind: 'football' | 'hockey' | 'basketball') {
      trail.emitCelebrationBurst(x, y, z, kind);
    },
    splatLobster(x: number, y: number, z: number) {
      trail.emitLobsterSplat(x, y, z);
    },
    grantSpeedBoost(kind: 'lobster' | 'pizza', duration = 10) {
      state.speedBoostKind = kind;
      state.speedBoostTimer = duration;
    },
    isSpaceClear(x: number, z: number, y: number) {
      if (!baseObstacles.canStand(x, z, 0.22)) return false;
      if (landmarkPhysics && !landmarkPhysics.canStand(x, z, y, 0.22)) return false;
      return true;
    },
    emitPuckIce(dt: number, x: number, y: number, z: number, heading: number, speed: number) {
      trail.emitIceStep(dt, x, y, z, heading, speed);
    },
    setSportsPose(pose: {
      hasFootball: boolean;
      hasBasketball: boolean;
      basketballCharge: number;
      basketballRelease: number;
      hasLobster: boolean;
      throwCharge: number;
      throwRelease: number;
      spikeAnim: number;
      shotCharge: number;
      shotRelease: number;
      hasPuck: boolean;
    }) {
      sportsPose = pose;
    },
    triggerSpikeHop() {
      if (hopY <= 0.05) {
        hopVy = 2.9;
        airJumps = 1;
      }
    },
    model: avatar.model,
    trailMesh: trail.mesh,
    update,
    clearSpot,
    boardBus,
    followBus,
    sit,
    stand,
    resetInput: reset,
    teleport,
    get overlook() { return overlookDeck; },
    setCharacter,
    /** Ignore movement input (a bike brakes to a stop), e.g. during a blackout. */
    setFrozen(value: boolean) {
      frozen = value;
    },
    /** Blackout lurch, 0 to 1. */
    setStagger(value: number) {
      stagger = value;
    },
    /** Use wider vertical FOV for 9:16 portrait recording framing. */
    setWinterSnow(value: boolean) { winterSnow = value; },
    setPortrait(value: boolean) {
      portrait = value;
    },
    setBeerPose(pose: { hasBeer: boolean; grabAnim: number; drinkAnim: number; drinkFinish: number; puffAnim?: number }) {
      beerPose = pose;
      puffAnim = pose.puffAnim ?? 0;
    },
    randomizeBikeColor: avatar.randomizeBikeColor,
    toggleBike,
    setBikeRaceActive(active: boolean) { bikeRaceActive = active; },
    toggleView,
    hop,
    dispose() {
      events.abort();
      touch.dispose();
      avatar.dispose();
      trail.dispose();
    },
  };
}
