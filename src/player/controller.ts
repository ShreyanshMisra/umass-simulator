import { COURT_ID, COURT_HALF_WIDTH, COURT_HALF_LENGTH } from '../world/landmarks/basketball-layout';
import { toLocal } from '../world/landmarks';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { AudioSystem } from '../audio';
import type { Point, Polygon } from '../world/geodata';
import type { TerrainData } from '../world/load-terrain';
import { createPondWaterSampler } from '../world/terrain-sampler';
import { createAvatar } from './avatar';
import { SpatialHash } from './collision';
import { LANDMARK_STEP_UP, type LandmarkPhysics } from './landmark-physics';
import { drunkEffects } from './drunk';
import { createPlayerTrail } from './effects-trail';
import { createTouchControls } from './touch-controls';
import { bikeAcceleration } from './bike-physics';
import { saveRidePreference, type RideType } from './ride-preference';
import { RailJamRun, type RailJamEquipment } from './rail-jam';
import {
  ParachuteGlide,
  PARACHUTE_CRUISE_SPEED,
  PARACHUTE_DIVE_SPEED,
  PARACHUTE_FLARE_SPEED,
} from './parachute';
import { TrickComboTracker } from './trick-combo';
import {
  SKATE_FLIP_DURATION,
  SKATE_GRAVITY,
  SKATE_MAX_SPEED,
  SKATE_OLLIE_VEL,
  SKATE_REVERSE_MAX,
  pickSkateFlipTrick,
  skateAcceleration,
  skateOlliePitch,
  skateRampLaunchVy,
  type SkateTrick,
} from './skate-physics';
import {
  GRIND_RESNAP_COOLDOWN,
  findChainedRail,
  findGrindSnap,
  stepGrind,
  type GrindState,
} from './skate-grind';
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

/** How far a viewpoint deck's nominal height may be from the landmark roof it snaps to. */
const OVERLOOK_SNAP = 3;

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
  /** The floor a player placed at (x, z) from nowhere stands on: never inside a raised slab. */
  function spawnWalkable(px: number, pz: number) {
    const tg = ground(px, pz);
    return landmarkPhysics ? landmarkPhysics.spawnFloor(px, pz, tg) : { y: tg, elevated: false };
  }
  function sampleGrade(dx: number, dz: number, span: number, limit = 0.58) {
    const fy = sampleWalkable(pos.x + dx, pos.z + dz, groundY, 0).y;
    const by = sampleWalkable(pos.x - dx, pos.z - dz, groundY, 0).y;
    // Ignore sheer retaining-wall/courtyard drops so pitch and gravity stay stable near edges.
    const cf = Math.abs(fy - groundY) > 0.72 ? groundY : fy;
    const cb = Math.abs(by - groundY) > 0.72 ? groundY : by;
    return MathUtils.clamp((cf - cb) / span, -limit, limit);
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
    skatePushPhase = 0,
    skatePushAmount = 0,
    skateFlipClock = 0,
    skateDropClock = 0,
    skateDropPeakY = 0,
    prevSkateGrade = 0,
    skateAirTurnRemaining = 0,
    rampLaunchCooldown = 0,
    grindCooldown = 0,
    trickSeq = 0,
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
  let skateFlipTrick: SkateTrick | undefined;
  let skateAirSource: 'ground' | 'ollie' | 'flipped' | 'drop' = 'ground';
  let activeGrind: GrindState | undefined;
  const railJam = new RailJamRun();
  let railJamWasAir = false;
  let onRailJamFinishCb: ((summary: string) => void) | undefined;
  const parachute = new ParachuteGlide();
  let parachutePlayedOpen = false;
  let parachuteFlareQueued = false;
  let parachuteGlideInfo = { heightM: 0, distanceM: 0 };
  let onParachuteLandCb: ((distanceM: number) => void) | undefined;
  const trickCombo = new TrickComboTracker(undefined, (mult, _total, isNewBest) => {
    audio.playComboBank(mult, isNewBest);
  });
  let postSnowRig: RailJamEquipment | undefined;
  let postSnowTimer = 0;
  let postSnowSpeed = 0;
  let lastTrickCallout: { text: string; id: number } | undefined;
  const emitTrick = (text: string) => {
    lastTrickCallout = { text, id: ++trickSeq };
    trickCombo.recordTrick(text);
  };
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
    if (frozen || hopY > 0.05 || state.mode !== 'walk') return;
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
    if (parachute.active) {
      parachuteFlareQueued = true;
      onHop?.();
      return;
    }
    if (railJam.active) {
      const trick = railJam.triggerJump();
      if (trick) {
        emitTrick(trick);
        audio.playSkateFlip();
        onHop?.();
      }
      return;
    }
    if (state.mode === 'skate') {
      if (activeGrind) {
        const wasWallride = activeGrind.rail.kind === 'wallride';
        activeGrind = undefined;
        grindCooldown = GRIND_RESNAP_COOLDOWN;
        audio.setSkateGrind(undefined);
        audio.playSkateOllie();
        hopY = Math.max(0.08, hopY);
        hopVy = SKATE_OLLIE_VEL;
        skateAirSource = 'ollie';
        skateFlipTrick = undefined;
        skateFlipClock = 0;
        airJumps = 1;
        if (wasWallride) emitTrick('WALLIE!');
        else emitTrick('OLLIE!');
        onHop?.();
        return;
      }
      if (hopY <= 0.02 && hopVy <= 0 && speed > 0.4 && prevSkateGrade >= 0.62 && landmarkPhysics) {
        // Popping while climbing a steep transition just under the coping: LIP AIR 180 back in.
        const nearCoping = landmarkPhysics.nearbyRails(pos.x, pos.z, 1.6).some(r => {
          if (r.kind !== 'coping') return false;
          const rx = r.b[0] - r.a[0], rz = r.b[2] - r.a[2], len2 = rx * rx + rz * rz || 1;
          const t = MathUtils.clamp(((pos.x - r.a[0]) * rx + (pos.z - r.a[2]) * rz) / len2, 0, 1);
          const cy = r.a[1] + (r.b[1] - r.a[1]) * t;
          return Math.hypot(pos.x - r.a[0] - rx * t, pos.z - r.a[2] - rz * t) < 1.6 && cy - pos.y > -0.1 && cy - pos.y < 1.2;
        });
        if (nearCoping) {
          hopY = 0.08;
          hopVy = Math.max(4.6, Math.min(6.2, Math.abs(speed) * 0.7 + 4.2));
          speed = Math.min(Math.abs(speed), 1.4);
          skateAirTurnRemaining = Math.PI;
          skateAirSource = 'ollie';
          skateFlipTrick = undefined;
          skateFlipClock = 0;
          airJumps = 1;
          rampLaunchCooldown = 0.42;
          audio.setSkateRoll(undefined);
          audio.playSkateOllie();
          emitTrick('LIP AIR!');
          onHop?.();
          return;
        }
      }
      if ((hopY <= 0.02 && hopVy <= 0) || (skateAirSource === 'drop' && skateDropClock < 0.18 && hopY < 0.45)) {
        hopVy = SKATE_OLLIE_VEL;
        hopY = Math.max(hopY, 0.01);
        skateAirSource = 'ollie';
        skateFlipTrick = undefined;
        skateFlipClock = 0;
        airJumps = 1;
        audio.setSkateRoll(undefined);
        audio.playSkateOllie();
        emitTrick('OLLIE!');
        onHop?.();
      } else if (skateAirSource === 'ollie' && hopY > 0.04) {
        skateAirSource = 'flipped';
        skateFlipTrick = pickSkateFlipTrick(steer, Math.abs(speed));
        skateFlipClock = 0.0001;
        if (hopVy < 2.2) hopVy = Math.min(2.6, Math.max(hopVy + 1.35, 2.15));
        airJumps = 2;
        audio.playSkateFlip();
        onHop?.();
      }
      return;
    }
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
  function clearPostSnow() {
    if (!postSnowRig && postSnowTimer <= 0) return;
    postSnowRig = undefined;
    postSnowTimer = 0;
    postSnowSpeed = 0;
    audio.setSnowCarve(undefined);
    avatar.model.visible = !first && !state.ridingBus;
  }
  function clearSkateState() {
    activeGrind = undefined;
    skateFlipTrick = undefined;
    skateFlipClock = 0;
    skateAirSource = 'ground';
    skatePushAmount = 0;
    skateDropClock = 0;
    skateAirTurnRemaining = 0;
    prevSkateGrade = 0;
    grindCooldown = 0;
    audio.setSkateRoll(undefined);
    audio.setSkateGrind(undefined);
  }
  function canMountRide(ride: RideType) {
    return !frozen && !railJam.active && !parachute.active && !state.ridingBus && !state.swimming && !state.onPondIce &&
      !state.onBasketballCourt && !state.onFootballField &&
      !(bikeRaceActive && ride === 'skate');
  }
  function dismountToWalk() {
    clearSkateState();
    state.mode = 'walk';
    const carry = MathUtils.clamp(speed, -1.6, 8.2);
    state.velocity.x = Math.sin(state.heading) * carry;
    state.velocity.z = -Math.cos(state.heading) * carry;
    speed = 0;
    reverseHold = 0;
  }
  function toggleBike() {
    if (frozen || railJam.active || parachute.active || state.ridingBus) return;
    clearPostSnow();
    if (state.seated) stand();
    if (state.mode === 'walk') {
      const targetRide: RideType = bikeRaceActive ? 'bike' : state.ridePreference;
      if (!canMountRide(targetRide)) return;
      state.mode = targetRide;
      state.hasFootball = state.hasBasketball = false;
      state.hasLobster = false;
      clearSkateState();
      speed = Math.hypot(state.velocity.x, state.velocity.z);
    } else {
      dismountToWalk();
    }
  }
  function setRidePreference(next: RideType) {
    if (bikeRaceActive && next === 'skate') return;
    state.ridePreference = next;
    saveRidePreference(next);
    if ((state.mode === 'bike' && next === 'skate') || (state.mode === 'skate' && next === 'bike')) {
      if (canMountRide(next)) {
        clearSkateState();
        state.mode = next;
        speed = MathUtils.clamp(speed, next === 'skate' ? SKATE_REVERSE_MAX : -1.6, next === 'skate' ? SKATE_MAX_SPEED : 22);
      } else {
        dismountToWalk();
      }
    }
  }
  function swapRidePreference() {
    setRidePreference(state.ridePreference === 'bike' ? 'skate' : 'bike');
  }
  function toggleView() {
    first = !first;
    avatar.model.visible = (!first || railJam.active || parachute.active || Boolean(postSnowRig)) && !state.ridingBus;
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
          'KeyK',
          'KeyV',
        ].includes(e.code)
      )
        return;
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      keys.add(e.code);
      if (!e.repeat) {
        if (e.code === 'KeyB' && !bikeRaceActive && !frozen) toggleBike();
        if (e.code === 'KeyK' && !bikeRaceActive && !frozen) swapRidePreference();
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
          const floor = spawnWalkable(px, pz);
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
    railJam.cancel();
    clearPostSnow();
    parachute.cancel();
    state.parachuting = false;
    parachutePlayedOpen = false;
    parachuteFlareQueued = false;
    trickCombo.cancel();
    audio.setSnowCarve(undefined);
    audio.setParachuteWind(undefined);
    seatApproach = undefined;
    if (state.ridingBus) {
      state.ridingBus = false;
      touch.setRidingBus(false);
    }
    avatar.model.visible = !first && !state.ridingBus;
    state.seated = false;
    clearSkateState();
    state.mode = 'walk';
    Object.assign(state.velocity, { x: 0, y: 0, z: 0 });
    speed = steer = lean = slopForward = slopSide = hopY = hopVy = airJumps = landDip = airPitch = reverseHold = 0;
    tapSprint = false;
    if (overlook && landmarkPhysics) {
      // Stand on the roof the landmark actually built, not a hand-measured height above the terrain.
      // Sample inside the deck: arrivals can sit past its edge, over the parapet trim.
      const ox = x - overlook.x, oz = z - overlook.z, inset = Math.min(1, (overlook.radius * 0.8) / (Math.hypot(ox, oz) || 1));
      const roof = landmarkPhysics.floorNear(overlook.x + ox * inset, overlook.z + oz * inset, overlook.deckY, OVERLOOK_SNAP);
      if (roof !== undefined) overlook = { ...overlook, deckY: roof };
    }
    overlookDeck = overlook;
    beerPose = { hasBeer: false, grabAnim: 0, drinkAnim: 0, drinkFinish: 0 };
    state.heading = yaw = heading;
    pitch = MathUtils.clamp(initialPitch, -0.28, 1);
    updateSportsZone(x, z);
    const sampled = overlook
      ? { y: overlook.deckY, elevated: true }
      : spawnWalkable(x, z);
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
    if ((football || basketball) && state.mode !== 'walk') dismountToWalk();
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
    if (grindCooldown > 0) grindCooldown = Math.max(0, grindCooldown - dt);
    if (rampLaunchCooldown > 0) rampLaunchCooldown = Math.max(0, rampLaunchCooldown - dt);
    if (skateFlipTrick && skateFlipClock > 0) {
      skateFlipClock = Math.min(SKATE_FLIP_DURATION, skateFlipClock + dt);
    }
    if (railJam.active) {
      const step = railJam.step(dt);
      if (step.trickText) emitTrick(step.trickText);
      trickCombo.step(dt, { airborne: step.airHeight > 0.05 && !step.grinding, grinding: step.grinding });
      if (railJamWasAir && step.phase === 'landing') audio.playSkateLand();
      railJamWasAir = step.phase === 'big-air';
      pos.set(step.x, step.y, step.z);
      Object.assign(state.position, { x: step.x, y: step.y, z: step.z });
      state.heading = step.heading;
      speed = step.speed;
      groundY = step.y - step.airHeight;
      hopY = step.airHeight;
      airPitch = step.airPitch;
      Object.assign(state.velocity, {
        x: Math.sin(step.heading) * step.speed,
        y: step.vy,
        z: -Math.cos(step.heading) * step.speed,
      });
      if (step.grinding) {
        trail.emitGrindSparks(dt, step.x, step.y, step.z, step.heading, step.speed);
        audio.setSkateGrind(step.speed);
        audio.setSnowCarve(undefined);
      } else if (step.carvingSnow) {
        trail.emitSnowSpray(dt, step.x, step.y, step.z, step.heading, step.speed);
        audio.setSkateGrind(undefined);
        audio.setSnowCarve(step.speed);
      } else {
        audio.setSkateGrind(undefined);
        audio.setSnowCarve(undefined);
      }
      avatar.model.position.copy(pos);
      avatar.model.rotation.set(0, -step.heading, 0, 'YXZ');
      avatar.animate({
        character: state.character,
        riding: false,
        skating: false,
        snowRig: step.equipment,
        snowGrind: step.grinding,
        ...(step.trickKind ? { snowTrick: step.trickKind } : {}),
        snowTrickSpin: step.trickSpin,
        phase: (phase += dt * 4),
        steer: 0,
        lean: 0,
        strideAmp: 1,
        sprinting: true,
        airHeight: step.airHeight,
        airPitch: step.airPitch,
        landDip: 0,
      });
      trail.update(dt);
      const yawDiff = Math.atan2(Math.sin(step.heading - yaw), Math.cos(step.heading - yaw));
      yaw += yawDiff * (1 - Math.exp(-4.5 * dt));
      follow.x = MathUtils.damp(follow.x, step.x, 12, dt);
      follow.z = MathUtils.damp(follow.z, step.z, 12, dt);
      follow.y = MathUtils.damp(follow.y, groundY + hopY * 0.8, 10, dt);
      const wide = portrait || camera.aspect < 0.85;
      // Speed widens the lens on the in-run for a real sense of velocity.
      camera.fov = MathUtils.damp(camera.fov, (wide ? 78 : 64) + Math.min(13, step.speed * 0.68), 4, dt);
      camera.updateProjectionMatrix();
      look.copy(follow);
      look.y += 1.45;
      const boom = (5.4 + step.airHeight * 0.48) * touch.boom;
      const bx = -Math.sin(yaw) * boom * Math.cos(pitch);
      const bz = Math.cos(yaw) * boom * Math.cos(pitch);
      target.set(step.x + bx, look.y + 0.55 + boom * Math.sin(pitch), step.z + bz);
      camera.position.copy(target);
      camera.lookAt(look);
      if (step.finishedJustNow) {
        trickCombo.bank();
        trail.emitArchConfetti(step.x, step.y + 0.5, step.z);
        audio.setSkateGrind(undefined);
        audio.playRailJamFinish();
        postSnowRig = step.equipment;
        postSnowTimer = 5.0;
        postSnowSpeed = Math.min(4.6, Math.max(3.6, step.speed * 0.65));
        pos.set(step.x, step.y, step.z);
        follow.set(step.x, step.y, step.z);
        Object.assign(state.position, { x: step.x, y: step.y, z: step.z });
        groundY = step.y;
        hopY = hopVy = airPitch = 0;
        speed = postSnowSpeed;
        state.heading = yaw = step.heading;
        Object.assign(state.velocity, {
          x: Math.sin(step.heading) * postSnowSpeed,
          y: 0,
          z: -Math.cos(step.heading) * postSnowSpeed,
        });
        avatar.model.visible = (!first || Boolean(postSnowRig)) && !state.ridingBus;
        railJamWasAir = false;
        onRailJamFinishCb?.(step.summaryToast ?? 'STOMPED IT!');
      }
      return;
    }
    if (parachute.active) {
      const [touchX, touchY] = touch.axes;
      const rawForward = frozen ? 0 : MathUtils.clamp(held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + touchY, -1, 1);
      const rawSide = frozen ? 0 : MathUtils.clamp(held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + touchX, -1, 1);
      const flareRelease = parachuteFlareQueued;
      parachuteFlareQueued = false;
      const step = parachute.step(
        dt,
        {
          forward: rawForward,
          side: rawSide,
          flareRelease,
          brakeHeld: keys.has('Space'),
        },
        (px, py, pz) => {
          const tg = ground(px, pz);
          const floor = landmarkPhysics ? landmarkPhysics.sampleFloor(px, pz, Math.min(py, tg + 28), 0, tg) : { y: tg, elevated: false };
          const waterY = floor.elevated ? undefined : waterLevelAt(px, pz);
          if (waterY !== undefined && waterY - floor.y > 0.02) {
            return (winterSnow || state.character === 'makar') ? Math.max(floor.y, waterY) : waterY - 0.35;
          }
          return floor.y;
        },
        (px, py, pz, dx, dz) => {
          let nx = MathUtils.clamp(px + dx, m.xMin + 0.6, maxX - 0.6);
          let nz = MathUtils.clamp(pz + dz, m.zMin + 0.6, maxZ - 0.6);
          const rdx = nx - px;
          const rdz = nz - pz;
          if (landmarkPhysics) {
            const wallHit = landmarkPhysics.hitWalls(px, pz, py + 0.15, py + 1.75, rdx, rdz, 0.45);
            if (wallHit.t < 1) {
              nx = px + rdx * wallHit.t;
              nz = pz + rdz * wallHit.t;
            }
          }
          if (py < ground(nx, nz) + 6 && !baseObstacles.canStand(nx, nz, 0.45)) {
            [nx, nz] = baseObstacles.move(px, pz, nx - px, nz - pz, 0.45);
          }
          return [nx, nz];
        },
      );
      if (step.phase === 'gliding' && !parachutePlayedOpen) {
        parachutePlayedOpen = true;
        audio.playParachuteOpen();
      }
      parachuteGlideInfo = {
        heightM: Math.round(step.heightAboveGround),
        distanceM: Math.round(step.distanceM),
      };
      pos.set(step.x, step.y, step.z);
      Object.assign(state.position, { x: step.x, y: step.y, z: step.z });
      state.heading = step.heading;
      speed = step.speed;
      Object.assign(state.velocity, {
        x: Math.sin(step.heading) * step.speed,
        y: step.vy,
        z: -Math.cos(step.heading) * step.speed,
      });
      audio.setParachuteWind(step.active ? step.speed : undefined);
      const wide = portrait || camera.aspect < 0.85;
      const openScale = step.canopyOpen;
      const chutePitch = step.phase === 'freefall'
        ? -0.35
        : MathUtils.clamp((step.speed - PARACHUTE_CRUISE_SPEED) / (PARACHUTE_DIVE_SPEED - PARACHUTE_FLARE_SPEED) * 0.28, -0.18, 0.22);
      lean = MathUtils.damp(lean, step.bank, 8, dt);
      avatar.model.position.copy(pos);
      avatar.model.rotation.set(0, -step.heading, 0, 'YXZ');
      avatar.animate({
        character: state.character,
        riding: false,
        skating: false,
        parachuting: true,
        parachuteOpen: openScale,
        parachuteBank: step.bank,
        phase: (phase += dt * 3.5),
        steer: rawSide,
        lean,
        strideAmp: 0,
        sprinting: rawForward > 0.2,
        airHeight: step.heightAboveGround,
        airPitch: chutePitch,
        landDip: 0,
      });
      trail.update(dt);
      if (!touch.orbiting && clock - lastOrbitAt > 1.2) {
        const yawDiff = Math.atan2(Math.sin(step.heading - yaw), Math.cos(step.heading - yaw));
        yaw += yawDiff * (1 - Math.exp(-3.4 * dt));
        pitch = MathUtils.damp(pitch, 0.28, 2.2, dt);
      }
      follow.x = MathUtils.damp(follow.x, step.x, 12, dt);
      follow.z = MathUtils.damp(follow.z, step.z, 12, dt);
      follow.y = MathUtils.damp(follow.y, step.y, 12, dt);
      camera.fov = MathUtils.damp(camera.fov, (wide ? 78 : 66) + Math.min(8, Math.max(0, step.speed - 7) * 0.65), 4, dt);
      camera.updateProjectionMatrix();
      look.copy(follow);
      look.y += step.phase === 'gliding' ? 2.1 : 1.35;
      const boom = 6.8 * touch.boom;
      const bx = -Math.sin(yaw) * boom * Math.cos(pitch);
      const bz = Math.cos(yaw) * boom * Math.cos(pitch);
      target.set(step.x + bx, look.y + 0.55 + boom * Math.sin(pitch), step.z + bz);
      const camGround = sampleWalkable(target.x, target.z, ground(target.x, target.z), 0).y;
      target.y = Math.max(target.y, camGround + 0.45);
      camera.position.copy(target);
      camera.lookAt(look);
      if (step.landedJustNow) {
        state.parachuting = false;
        audio.setParachuteWind(undefined);
        let lx = step.x;
        let lz = step.z;
        const sampled = sampleWalkable(lx, lz, ground(lx, lz), 0);
        const waterY = sampled.elevated ? undefined : waterLevelAt(lx, lz);
        const waterDepth = waterY !== undefined ? waterY - sampled.y : 0;
        const inDeepWater = waterY !== undefined && waterDepth > 0.65 && !(winterSnow || state.character === 'makar');
        const onIce = waterY !== undefined && (winterSnow || state.character === 'makar') && waterDepth > 0.02;
        if (!inDeepWater && !onIce && !baseObstacles.canStand(lx, lz, 0.45)) {
          const cleared = clearSpot(lx, lz, 24);
          if (cleared) [lx, lz] = cleared;
        }
        const finalFloor = sampleWalkable(lx, lz, ground(lx, lz), 0);
        const finalWater = finalFloor.elevated ? undefined : waterLevelAt(lx, lz);
        const finalDepth = finalWater !== undefined ? finalWater - finalFloor.y : 0;
        if (finalWater !== undefined && (winterSnow || state.character === 'makar') && finalDepth > 0.02) {
          state.onPondIce = true;
          state.swimming = false;
          groundY = Math.max(finalFloor.y, finalWater);
          audio.playParachuteLand();
        } else if (finalWater !== undefined && finalDepth > 0.65) {
          state.swimming = true;
          state.onPondIce = false;
          groundY = finalWater - 0.90;
          audio.playWaterSplash();
        } else {
          state.swimming = false;
          state.onPondIce = false;
          groundY = finalFloor.y;
          audio.playParachuteLand();
        }
        onElevatedDeck = finalFloor.elevated;
        hopY = Math.max(0, step.y - groundY);
        hopVy = hopY > 0.05 ? Math.max(-4.5, Math.min(0, step.vy)) : 0;
        airJumps = 0;
        landDip = hopY <= 0.05 ? 0.22 : 0;
        speed = 0;
        Object.assign(state.velocity, { x: 0, y: 0, z: 0 });
        pos.set(lx, groundY + hopY, lz);
        Object.assign(state.position, { x: lx, y: pos.y, z: lz });
        updateSportsZone(lx, lz);
        avatar.model.visible = !first && !state.ridingBus;
        avatar.animate({
          character: state.character,
          riding: false,
          skating: false,
          parachuting: false,
          seated: false,
          swimming: state.swimming,
          onPondIce: state.onPondIce,
          phase,
          steer: 0,
          lean: 0,
          strideAmp: 0,
          sprinting: false,
          airHeight: hopY,
          airPitch: 0,
          landDip,
        });
        onParachuteLandCb?.(Math.round(step.distanceM));
      }
      return;
    }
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
      skate = state.mode === 'skate',
      v = state.velocity;
    let grade = 0;
    let rampGrade = 0;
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
      grade = sampleGrade(sx, sz, 2);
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
    } else if (skate) {
      if (activeGrind) {
        steer = MathUtils.damp(steer, 0, 12, dt);
        skatePushAmount = MathUtils.damp(skatePushAmount, 0, 14, dt);
      } else {
        steer = MathUtils.damp(steer, side * 0.78 + fx.drift * wander, 11, dt);
        const absSpeed = Math.abs(speed);
        const turnDir = speed < -0.05 ? -1 : 1;
        const turnRate = absSpeed < 0.35 ? 0.95 : MathUtils.clamp(1.65 + absSpeed * 0.14, 1.65, 3.3);
        let deltaHeading = steer * turnRate * turnDir * dt;
        if (hopY > 0.02 && skateAirTurnRemaining > 0) {
          const step = Math.min(skateAirTurnRemaining, (Math.PI / 0.42) * dt);
          skateAirTurnRemaining -= step;
          deltaHeading += step;
        } else if (hopY <= 0.02) {
          skateAirTurnRemaining = 0;
        }
        state.heading += deltaHeading;
        yaw += deltaHeading;
        const sx = Math.sin(state.heading),
          sz = -Math.cos(state.heading);
        grade = sampleGrade(sx * 0.65, sz * 0.65, 1.3);
        // Unclamped (true) slope for transition/lip detection; gravity keeps the clamped grade.
        rampGrade = sampleGrade(sx * 0.65, sz * 0.65, 1.3, 1.6);
        const reversingInput = !frozen && forward < -0.1;
        const pushing = !frozen && forward > 0.05 && hopY <= 0.02;
        skatePushAmount = MathUtils.damp(skatePushAmount, pushing ? Math.min(1, forward) : 0, 10, dt);
        if (pushing) skatePushPhase += dt * (sprinting ? 4.85 : 4.2);
        const airHopping = hopY > 0.04;
        if (speed > 0.05) {
          reverseHold = 0;
          const brake = frozen || reversingInput ? 1 : 0;
          const push = !frozen && forward > 0 ? forward * (sprinting ? 0.84 : 0.68) : 0;
          // Pumping: holding forward while dropping down a transition carries extra speed,
          // so back-and-forth passes on a mini-ramp build height toward the coping.
          const pump = !airHopping && push > 0 && rampGrade < -0.15 ? 5.5 * push * Math.min(1, -rampGrade) : 0;
          const acceleration = airHopping
            ? -0.008 * speed * speed
            : skateAcceleration(speed, grade, push, brake, skatePushPhase) + pump;
          speed = MathUtils.clamp(speed + acceleration * dt, 0, SKATE_MAX_SPEED);
        } else if (reversingInput) {
          reverseHold += dt;
          if (reverseHold >= 0.22) {
            speed = MathUtils.clamp(speed + forward * 2.6 * dt, SKATE_REVERSE_MAX, 0);
          } else {
            speed = 0;
          }
        } else {
          reverseHold = 0;
          // On ramps/transitions gravity rolls a stalled rider back down fakie (so pumping a
          // mini-ramp works); on ordinary campus hills/flat ground a rider stays forward.
          const onSlope = !airHopping && Math.abs(rampGrade) > 0.25;
          const push = !frozen && forward > 0 ? forward * (sprinting ? 0.84 : 0.68) : 0;
          if (speed < 0) {
            speed = onSlope
              ? MathUtils.clamp(speed + (-11.0 * MathUtils.clamp(rampGrade, -1.0, 1.0) + 0.16 + 0.014 * speed * speed + push * 4.5) * dt, -SKATE_MAX_SPEED, SKATE_MAX_SPEED)
              // Fakie off a ramp keeps rolling across the flat bottom; a slow manual reverse stops quickly.
              : Math.min(0, speed + (speed < SKATE_REVERSE_MAX - 0.3 ? 0.45 + 0.014 * speed * speed : 5.5) * dt);
          } else {
            const acceleration = airHopping
              ? -0.008 * speed * speed
              : skateAcceleration(speed, grade, push, frozen ? 1 : 0, skatePushPhase);
            speed = MathUtils.clamp(speed + acceleration * dt, onSlope && !frozen ? -SKATE_MAX_SPEED : 0, SKATE_MAX_SPEED);
          }
        }
        v.x = sx * speed;
        v.z = sz * speed;
      }
    } else if (postSnowRig && !frozen && !state.seated) {
      postSnowTimer = Math.max(0, postSnowTimer - dt);
      if (postSnowTimer <= 0) {
        clearPostSnow();
      } else {
        steer = MathUtils.damp(steer, side * 0.72 + fx.drift * wander, 9, dt);
        const turnDir = postSnowSpeed < -0.05 ? -1 : 1;
        const deltaHeading = steer * 1.9 * turnDir * dt;
        state.heading += deltaHeading;
        yaw += deltaHeading;
        const sx = Math.sin(state.heading),
          sz = -Math.cos(state.heading);
        grade = sampleGrade(sx, sz, 2);
        const targetPostSpeed = forward > 0.05 ? 4.5 : forward < -0.1 ? 0.6 : 2.6;
        postSnowSpeed = MathUtils.damp(postSnowSpeed, targetPostSpeed, forward < -0.1 ? 4.5 : 0.95, dt);
        speed = postSnowSpeed;
        v.x = sx * postSnowSpeed;
        v.z = sz * postSnowSpeed;
      }
    }
    if (!bike && !skate && !postSnowRig) {
      const moveX = Math.sin(yaw) * forward + Math.cos(yaw) * side;
      const moveZ = -Math.cos(yaw) * forward + Math.sin(yaw) * side;
      const moveLen = Math.hypot(moveX, moveZ);
      if (moveLen > 0.05) {
        const ux = moveX / moveLen, uz = moveZ / moveLen;
        grade = sampleGrade(ux, uz, 2);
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
    let grindStepResult: ReturnType<typeof stepGrind> | undefined;
    if (skate && activeGrind) {
      grindStepResult = stepGrind(activeGrind, dt);
      x = grindStepResult.x;
      z = grindStepResult.z;
    } else if (overlookDeck) {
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
        const stepUp = hopY <= 0
          ? LANDMARK_STEP_UP
          : skate && hopVy > 0 && hopY < 0.52
            ? Math.max(0, 0.54 - hopY)
            : 0;
        [x, z] = landmarkPhysics.move(pos.x, pos.z, groundY + hopY, dx, dz, radius, baseObstacles, undefined, onElevatedDeck, stepUp);
      } else {
        [x, z] = fallbackObstacles!.move(pos.x, pos.z, dx, dz, radius);
      }
    }
    const distance = Math.hypot(x - pos.x, z - pos.z);
    if (dt > 0 && (bike || (skate && !activeGrind)) && distance < Math.abs(speed) * dt * 0.98) {
      speed = Math.sign(speed) * (distance / dt);
    }

    const hopping = !activeGrind && (hopY > 0 || hopVy > 0);
    if (hopping) {
      hopVy -= (skate ? SKATE_GRAVITY : 16) * dt;
      hopY += hopVy * dt;
      if (skateAirSource === 'drop') skateDropClock += dt;
      if (bike) airPitch = MathUtils.clamp(hopVy * 0.055, -0.14, 0.24);
      else if (skate) airPitch = skateFlipTrick ? 0 : skateOlliePitch(hopVy, hopY);
    } else {
      landDip = MathUtils.damp(landDip, 0, 14, dt);
      airPitch = MathUtils.damp(airPitch, 0, 12, dt);
    }

    if (skate && hopping && grindCooldown <= 0 && hopY > 0.04 && landmarkPhysics) {
      // Coping only locks in when travelling along it: dropping in off a deck or launching a
      // lip air straight over the coping must roll/fly through, not snap into a sideways grind.
      const horiz = Math.hypot(v.x, v.z);
      const candidates = landmarkPhysics.nearbyRails(x, z, 2.5).filter(r => {
        if (r.kind !== 'coping') return true;
        if (skateAirSource === 'drop' || skateAirTurnRemaining > 0) return false;
        const rx = r.b[0] - r.a[0], rz = r.b[2] - r.a[2], rl = Math.hypot(rx, rz) || 1;
        return horiz > 0.5 && Math.abs((v.x * rx + v.z * rz) / rl) / horiz >= 0.5;
      });
      const snap = findGrindSnap({ x, y: groundY + hopY, z }, { x: v.x, z: v.z }, state.heading, candidates);
      if (snap) {
        activeGrind = snap;
        grindStepResult = stepGrind(activeGrind, 0);
        x = grindStepResult.x;
        z = grindStepResult.z;
        hopY = 0;
        hopVy = 0;
        airJumps = 0;
        if (skateFlipTrick) emitTrick(`${skateFlipTrick}!`);
        skateFlipTrick = undefined;
        skateFlipClock = 0;
        skateAirSource = 'ground';
        emitTrick(activeGrind.trick);
        audio.setSkateRoll(undefined);
        audio.setSkateGrind(activeGrind.speed);
      }
    }

    let waterY: number | undefined;
    let waterDepth = 0;
    if (skate && activeGrind && grindStepResult) {
      state.heading = grindStepResult.heading;
      speed = activeGrind.speed;
      v.x = grindStepResult.vx;
      v.z = grindStepResult.vz;
      v.y = grindStepResult.vy;
      groundY = grindStepResult.y;
      hopY = 0;
      hopVy = 0;
      airPitch = 0;
      state.swimming = false;
      state.onPondIce = false;
      onElevatedDeck = true;
      trail.emitGrindSparks(dt, x, groundY, z, state.heading, speed);
      audio.setSkateRoll(undefined);
      audio.setSkateGrind(speed);
      if (grindStepResult.finished) {
        const chained = landmarkPhysics
          ? findChainedRail(activeGrind, landmarkPhysics.nearbyRails(x, z, 3))
          : undefined;
        if (chained) {
          activeGrind = chained;
        } else {
          activeGrind = undefined;
          grindCooldown = GRIND_RESNAP_COOLDOWN;
          audio.setSkateGrind(undefined);
          const below = sampleWalkable(x, z, groundY, 0.5);
          if (groundY > below.y + 0.05) {
            hopY = groundY - below.y;
            hopVy = Math.max(-1.5, grindStepResult.vy);
            groundY = below.y;
            skateAirSource = 'drop';
            skateDropClock = 0;
            skateDropPeakY = groundY + hopY;
          }
        }
      }
    } else {
      const sampled = state.seated ? { y: groundY, elevated: onElevatedDeck } : overlookDeck
        ? { y: overlookDeck.deckY, elevated: true }
        : sampleWalkable(x, z, groundY, Math.max(0, hopY));
      onElevatedDeck = sampled.elevated;
      waterY = overlookDeck || sampled.elevated || state.seated ? undefined : waterLevelAt(x, z);
      waterDepth = waterY !== undefined ? waterY - sampled.y : 0;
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
      if (state.mode !== 'walk' && (nextSwimming || nextPondIce || waterDepth > 0.35)) {
        if (nextSwimming) trickCombo.cancel();
        dismountToWalk();
      }
      if (postSnowRig && (nextSwimming || nextPondIce || waterDepth > 0.35)) {
        clearPostSnow();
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
          landDip = bike ? 0.14 : skate ? 0.16 : 0.18;
          if (skate) {
            if (skateAirSource === 'flipped' && skateFlipTrick) {
              emitTrick(`${skateFlipTrick}!`);
              audio.playSkateLand();
            } else if (skateAirSource === 'ollie') {
              audio.playSkateLand();
            } else if (skateAirSource === 'drop' && skateDropPeakY - nextGroundY > 0.35) {
              audio.playSkateLand();
              if (skateDropPeakY - nextGroundY > 0.95) emitTrick('BIG DROP!');
            }
            skateAirSource = 'ground';
            skateFlipTrick = undefined;
            skateFlipClock = 0;
            skateDropClock = 0;
          } else if (state.swimming) audio.playWaterSplash();
          else audio.playFootstep();
        }
      } else if (skate && rampLaunchCooldown <= 0 && skateRampLaunchVy(speed, prevSkateGrade, rampGrade) > 0) {
        const launchVy = skateRampLaunchVy(speed, prevSkateGrade, rampGrade);
        hopY = Math.max(0.08, groundY - nextGroundY);
        hopVy = launchVy;
        rampLaunchCooldown = 0.42;
        skateAirSource = 'ollie';
        skateFlipTrick = undefined;
        skateFlipClock = 0;
        airJumps = 1;
        audio.setSkateRoll(undefined);
        audio.playSkateOllie();
        if (prevSkateGrade >= 0.78 && Math.abs(side) < 0.45) {
          skateAirTurnRemaining = Math.PI;
          speed = Math.min(speed, 2.2);
          emitTrick('LIP AIR!');
        }
      } else if (skate ? (groundY - nextGroundY > Math.max(0.11, distance * 0.42) && (groundY - nextGroundY > 0.25 || speed > 2.2)) : (groundY - nextGroundY > 0.25)) {
        // Dropping off an elevated deck or rolling fast down stairs smoothly engages gravity.
        hopY = groundY - nextGroundY;
        hopVy = skate ? Math.max(-2.2, -speed * 0.14) : 0;
        if (skate) {
          skateAirSource = 'drop';
          skateDropClock = 0;
          skateDropPeakY = groundY;
        }
      }
      groundY = nextGroundY;
      if (skate && hopY <= 0.02 && !activeGrind) prevSkateGrade = rampGrade;
      else if (!skate) prevSkateGrade = 0;
    }
    const y = groundY + hopY;
    if (dt > 0 && !(skate && activeGrind)) v.y = (y - pos.y) / dt;
    pos.set(x, y, z);
    updateSportsZone(x, z);
    Object.assign(state.position, { x, y, z });
    const horizSpeed = dt > 0 ? distance / dt : Math.hypot(v.x, v.z);
    if (state.mode === 'skate') {
      if (!activeGrind) {
        audio.setSkateGrind(undefined);
        audio.setSkateRoll(hopY > 0.06 ? undefined : Math.abs(horizSpeed));
      }
      audio.setSnowCarve(undefined);
    } else if (postSnowRig) {
      audio.setSkateRoll(undefined);
      audio.setSkateGrind(undefined);
      audio.setSnowCarve(hopY <= 0.06 && horizSpeed > 0.8 ? horizSpeed : undefined);
    } else {
      audio.setSkateRoll(undefined);
      audio.setSkateGrind(undefined);
      audio.setSnowCarve(undefined);
    }
    const wading = !state.swimming && !state.onPondIce && waterY !== undefined && waterDepth > 0.05 && hopY <= 0.02 && !activeGrind;
    strideAmp = MathUtils.damp(
      strideAmp,
      state.swimming ? Math.min(1, horizSpeed / 2.6) : bike ? 1 : skate ? Math.min(1, horizSpeed / 8.5) : Math.min(1.15, horizSpeed / 3.4),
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
      phase += distance * (bike ? Math.sign(speed || 1) / 0.35 : skate ? 1.5 : 2.35);
      cadence += distance;
      if (hopY <= 0.02 && cadence > (bike ? 2.5 : 1.15)) {
        if (wading) audio.playWaterSplash();
        else if (!bike && !skate && !postSnowRig) audio.playFootstep();
        else if (bike && forward <= 0) audio.playFreewheel();
        cadence = 0;
      }
    }
    lean = MathUtils.damp(
      lean,
      bike
        ? steer * Math.min(Math.abs(speed) / 10, 1) * 0.55 * (speed < 0 ? -1 : 1)
        : skate && !activeGrind
          ? steer * Math.min(Math.max(Math.abs(speed), 1.8) / 9.5, 1) * 0.34 * (speed < 0 ? -1 : 1)
          : postSnowRig
            ? steer * 0.28
            : 0,
      skate ? 9 : 7,
      dt,
    );
    if (postSnowRig && hopY <= 0.06 && horizSpeed > 1.0) {
      trail.emitSnowSpray(dt, pos.x, pos.y, pos.z, state.heading, horizSpeed);
    }
    if (state.character === 'makar' && !bike && !skate && hopY < 0.18) {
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
      skating: skate,
      ...(postSnowRig ? { snowRig: postSnowRig } : {}),
      skatePushPhase,
      skatePushAmount,
      ...(skateFlipTrick ? { skateFlipTrick } : {}),
      skateFlipProgress: skateFlipTrick ? skateFlipClock / SKATE_FLIP_DURATION : 0,
      skateGrind: Boolean(activeGrind),
      ...(activeGrind ? { skateGrindTrick: activeGrind.trick } : {}),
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
    if (frozen) trickCombo.cancel();
    else trickCombo.step(dt, { airborne: skate && hopY > 0.04 && !activeGrind, grinding: skate && Boolean(activeGrind) });
    trail.update(dt);

    // Gentle camera auto-follow behind moving player when not actively orbiting.
    if (!touch.orbiting && clock - lastOrbitAt > 1.4 && (bike || skate || postSnowRig ? Math.abs(speed) > 1.0 : forward > 0.3 && Math.abs(side) < 0.25)) {
      const yawDiff = Math.atan2(Math.sin(state.heading - yaw), Math.cos(state.heading - yaw));
      yaw += yawDiff * (1 - Math.exp(-((bike || skate) ? 2.3 : 1.1) * dt));
    }

    follow.x = MathUtils.damp(follow.x, pos.x, 14, dt);
    follow.z = MathUtils.damp(follow.z, pos.z, 14, dt);
    follow.y = MathUtils.damp(follow.y, groundY + hopY * 0.45, 14, dt);
    if (!initialized) follow.set(pos.x, groundY + hopY * 0.45, pos.z);

    const wide = portrait || camera.aspect < 0.85;
    const speedFov = state.onFootballField || state.onBasketballCourt || state.onPondIce || state.speedBoostTimer > 0
      ? Math.min(9, horizSpeed * 0.72)
      : sprinting ? 4 : 0;
    const fov = (wide ? 74 : 58) + (bike ? Math.max(0, speed) * 0.65 : skate ? Math.max(0, speed) * 0.52 : speedFov);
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
      const boom = (bike ? 5.2 : skate ? 4.8 : 4.2) * touch.boom;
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
      if (value) {
        clearPostSnow();
        trickCombo.cancel();
        if (parachute.active) {
          parachute.cancel();
          state.parachuting = false;
          audio.setParachuteWind(undefined);
        }
      }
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
    mountSkateboard() {
      if (railJam.active || parachute.active || bikeRaceActive || state.ridingBus) return;
      clearPostSnow();
      if (state.seated) stand();
      setRidePreference('skate');
      if (state.mode === 'walk' && canMountRide('skate')) {
        state.mode = 'skate';
        state.hasFootball = state.hasBasketball = false;
        state.hasLobster = false;
        clearSkateState();
        speed = Math.hypot(state.velocity.x, state.velocity.z);
      }
    },
    setRidePreference,
    swapRidePreference,
    get lastTrickCallout() { return lastTrickCallout; },
    get trickCombo() { return trickCombo.snapshot; },
    get grinding() { return Boolean(activeGrind) || railJam.currentPhase === 'grind'; },
    get snowRig(): RailJamEquipment | undefined { return railJam.active ? railJam.currentEquipment : postSnowRig; },
    get railJamActive() { return railJam.active; },
    get parachuting() { return parachute.active; },
    get parachuteGlideInfo() { return parachuteGlideInfo; },
    startParachute(onLand?: (distanceM: number) => void) {
      if (frozen || bikeRaceActive || state.ridingBus || railJam.active || parachute.active) return false;
      clearPostSnow();
      if (state.seated) stand();
      clearSkateState();
      trickCombo.cancel();
      state.mode = 'walk';
      state.hasFootball = state.hasBasketball = state.hasLobster = false;
      const clearTower = overlookDeck ? { cx: overlookDeck.x, cz: overlookDeck.z, minRadius: overlookDeck.radius + 8.0 } : undefined;
      overlookDeck = undefined;
      onElevatedDeck = false;
      avatar.model.visible = true;
      parachutePlayedOpen = false;
      parachuteFlareQueued = false;
      onParachuteLandCb = onLand;
      const step = parachute.start(pos.x, pos.y, pos.z, state.heading, clearTower);
      state.parachuting = true;
      pos.set(step.x, step.y, step.z);
      Object.assign(state.position, { x: step.x, y: step.y, z: step.z });
      state.heading = yaw = step.heading;
      speed = step.speed;
      groundY = ground(step.x, step.z);
      hopY = Math.max(0, step.y - groundY);
      hopVy = 0;
      parachuteGlideInfo = { heightM: Math.round(hopY), distanceM: 0 };
      follow.set(step.x, step.y, step.z);
      audio.setParachuteWind(step.speed);
      return true;
    },
    cancelParachute() {
      if (!parachute.active) return;
      parachute.cancel();
      state.parachuting = false;
      parachutePlayedOpen = false;
      parachuteFlareQueued = false;
      audio.setParachuteWind(undefined);
      avatar.model.visible = !first && !state.ridingBus;
    },
    startRailJam(equipment: RailJamEquipment, onFinish?: (summary: string) => void) {
      if (frozen || bikeRaceActive || state.ridingBus || parachute.active) return;
      clearPostSnow();
      if (state.seated) stand();
      clearSkateState();
      state.mode = 'walk';
      state.hasFootball = state.hasBasketball = state.hasLobster = false;
      avatar.model.visible = true;
      onRailJamFinishCb = onFinish;
      railJamWasAir = false;
      railJam.start(equipment, ground);
      const s = railJam.step(0);
      pos.set(s.x, s.y, s.z);
      Object.assign(state.position, { x: s.x, y: s.y, z: s.z });
      state.heading = yaw = s.heading;
      groundY = s.y;
      hopY = hopVy = 0;
      follow.set(s.x, s.y, s.z);
      if (s.trickText) emitTrick(s.trickText);
    },
    cancelRailJam() {
      if (!railJam.active) return;
      railJam.cancel();
      audio.setSkateGrind(undefined);
      audio.setSnowCarve(undefined);
      const standSpot = railJam.finishStandSpot(ground);
      teleport(standSpot.x, standSpot.z, standSpot.yaw);
      avatar.model.visible = !first && !state.ridingBus;
    },
    setBikeRaceActive(active: boolean) {
      bikeRaceActive = active;
      if (active && state.mode === 'skate') dismountToWalk();
    },
    toggleView,
    hop,
    dispose() {
      audio.setSkateRoll(undefined);
      audio.setSkateGrind(undefined);
      audio.setSnowCarve(undefined);
      audio.setParachuteWind(undefined);
      events.abort();
      touch.dispose();
      avatar.dispose();
      trail.dispose();
    },
  };
}
