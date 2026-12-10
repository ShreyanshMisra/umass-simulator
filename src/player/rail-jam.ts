import {
  RAIL_JAM_COURSE,
  RAIL_JAM_FLOOR_SAMPLES,
  RAIL_JAM_HEADING,
  RAIL_JAM_RAIL_LENGTH,
  RAIL_JAM_TROUGH_START_Z,
  railJamProfileY,
  railJamRailY,
  railJamToWorld,
} from './rail-jam-course';

export type RailJamEquipment = 'ski' | 'snowboard';
export type RailJamPhase = 'idle' | 'drop-in' | 'in-run' | 'big-air' | 'landing' | 'grind' | 'run-out' | 'finished';
export type RailJamAirTrick = 'BACKFLIP!' | '360 MUTE GRAB!' | 'FRONTFLIP!' | 'INDY GRAB!' | 'RODEO 540!';

export const RAIL_JAM_AIR_TRICKS: readonly RailJamAirTrick[] = ['BACKFLIP!', '360 MUTE GRAB!', 'FRONTFLIP!', 'INDY GRAB!', 'RODEO 540!'];
/** Seconds one aerial rotation/grab takes to complete. */
export const RAIL_JAM_TRICK_DURATION = 0.95;
const TRICK_POINTS: Record<RailJamAirTrick, number> = {
  'BACKFLIP!': 400, '360 MUTE GRAB!': 450, 'FRONTFLIP!': 400, 'INDY GRAB!': 250, 'RODEO 540!': 600,
};

export interface RailJamStepResult {
  active: boolean;
  phase: RailJamPhase;
  equipment: RailJamEquipment;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  vy: number;
  airHeight: number;
  airPitch: number;
  trickText?: string | undefined;
  trickSpin: number;
  trickKind?: RailJamAirTrick | undefined;
  grinding: boolean;
  carvingSnow: boolean;
  finishedJustNow: boolean;
  summaryToast?: string | undefined;
}

/** Snow surface world Y at course-local Z. */
export function snowSurfaceY(localZ: number, floorY: number): number {
  return floorY + railJamProfileY(localZ);
}

/** Rail top world Y at course-local Z (clamped to the rail ends). */
export function railSurfaceY(localZ: number, floorY: number): number {
  const c = RAIL_JAM_COURSE;
  return floorY + (railJamRailY(Math.max(c.railStartZ, Math.min(c.railEndZ, localZ))) ?? c.railFlatY);
}

/**
 * Levelled snow-floor world elevation shared with `southwest-rail-jam.ts`:
 * the highest terrain along the run's centre strip plus a thin packed base.
 */
export function railJamFloorY(ground: (x: number, z: number) => number): number {
  let maxG = -Infinity;
  for (const [lx, lz] of RAIL_JAM_FLOOR_SAMPLES) maxG = Math.max(maxG, ground(...railJamToWorld(lx, lz)));
  return maxG + 0.12;
}

/** Slope angle of the snow profile (radians, positive = climbing) at local Z. */
function profileSlope(z: number) {
  return Math.atan2(railJamProfileY(z + 0.15) - railJamProfileY(z - 0.15), 0.3);
}

/**
 * Self-contained Southwest Beach Ski & Snowboard Rail Jam runner: 9 m scaffold
 * drop-in, steep in-run, ~2.3 s big air over the 12 m gap, pop onto the 13 m
 * down-flat rail, and out under the UMASS RAIL JAM arch.
 */
export class RailJamRun {
  private phase: RailJamPhase = 'idle';
  private equipment: RailJamEquipment = 'snowboard';
  private floorY = 0;
  private localZ: number = RAIL_JAM_COURSE.dropInZ;
  private worldY = 0;
  private speed = 0;
  private vz = 0;
  private vy = 0;
  private phaseTime = 0;
  private popping = false;
  private trickIndex = 0;
  private trickKind: RailJamAirTrick | undefined;
  private trickClock = 0;
  private pendingCallout: string | undefined;
  private airTricks: string[] = [];
  private airScore = 0;
  private hangTime = 0;
  private railTrick: string | undefined;
  private grindStartZ = 0;
  private grindDistance = 0;

  get active() {
    return this.phase !== 'idle' && this.phase !== 'finished';
  }

  get currentPhase() {
    return this.phase;
  }

  get currentEquipment() {
    return this.equipment;
  }

  get localPosition() {
    return { z: this.localZ, y: this.worldY - this.floorY };
  }

  start(equipment: RailJamEquipment, ground: (x: number, z: number) => number) {
    this.equipment = equipment;
    this.floorY = railJamFloorY(ground);
    this.phase = 'drop-in';
    this.localZ = RAIL_JAM_COURSE.dropInZ;
    this.worldY = this.floorY + RAIL_JAM_COURSE.dropInY;
    this.speed = 0;
    this.vz = 0;
    this.vy = 0;
    this.phaseTime = 0;
    this.popping = false;
    this.trickKind = undefined;
    this.trickClock = 0;
    this.pendingCallout = 'DROP IN!';
    this.airTricks = [];
    this.airScore = 0;
    this.hangTime = 0;
    this.railTrick = undefined;
    this.grindDistance = 0;
  }

  cancel() {
    this.phase = 'idle';
    this.speed = this.vz = this.vy = 0;
    this.popping = false;
    this.trickKind = undefined;
    this.trickClock = 0;
  }

  /** Space/Hop: throw an aerial trick in big air, or pop off the rail early. */
  triggerJump(): string | undefined {
    if (this.phase === 'big-air') {
      if (this.trickKind && this.trickClock < RAIL_JAM_TRICK_DURATION) return undefined;
      const next = RAIL_JAM_AIR_TRICKS[this.trickIndex % RAIL_JAM_AIR_TRICKS.length]!;
      this.trickIndex++;
      this.trickKind = next;
      this.trickClock = 0.001;
      this.airTricks.push(next.replace(/!$/, ''));
      this.airScore += TRICK_POINTS[next];
      return next;
    }
    if (this.phase === 'grind') {
      this.phase = 'run-out';
      this.phaseTime = 0;
      this.vy = 3.6;
      const pop = this.equipment === 'snowboard' ? 'BOARDSLIDE POP-OUT!' : '50-50 POP-OUT!';
      return pop;
    }
    return undefined;
  }

  /** Exit spot in the finish corral just past the arch, turned round to look back up at the jump. */
  finishStandSpot(ground: (x: number, z: number) => number): { x: number; y: number; z: number; yaw: number } {
    const [x, z] = railJamToWorld(2.2, RAIL_JAM_COURSE.finishZ);
    return { x, y: Math.max(ground(x, z), railJamFloorY(ground) + railJamProfileY(RAIL_JAM_COURSE.finishZ)), z, yaw: RAIL_JAM_HEADING + Math.PI };
  }

  private result(extra: Partial<RailJamStepResult> = {}): RailJamStepResult {
    const [x, z] = railJamToWorld(0, this.localZ);
    const surf = snowSurfaceY(this.localZ, this.floorY);
    const airHeight = this.phase === 'grind' ? 0 : Math.max(0, this.worldY - surf);
    return {
      active: this.active,
      phase: this.phase,
      equipment: this.equipment,
      x, y: this.worldY, z,
      heading: RAIL_JAM_HEADING,
      speed: this.speed,
      vy: this.vy,
      airHeight,
      airPitch: 0,
      trickSpin: 0,
      grinding: false,
      carvingSnow: false,
      finishedJustNow: false,
      ...extra,
    };
  }

  step(dt: number): RailJamStepResult {
    const c = RAIL_JAM_COURSE;
    if (!this.active) return this.result({ speed: 0, vy: 0 });

    this.phaseTime += dt;
    let finishedJustNow = false;
    let summaryToast: string | undefined;
    let frameCallout: string | undefined;
    if (this.trickKind && this.trickClock > 0) this.trickClock = Math.min(RAIL_JAM_TRICK_DURATION, this.trickClock + dt);

    const followSurface = (accel: number, maxSpeed: number) => {
      this.speed = Math.max(0, Math.min(maxSpeed, this.speed + accel * dt));
      this.vz = this.speed * Math.cos(profileSlope(this.localZ));
      this.localZ += this.vz * dt;
      const y = snowSurfaceY(this.localZ, this.floorY);
      this.vy = dt > 0 ? (y - this.worldY) / dt : 0;
      this.worldY = y;
    };

    if (this.phase === 'drop-in') {
      // Edge over the start gate & roll down the deck rollover.
      followSurface(this.phaseTime < 0.25 ? 5 : 12, 8.5);
      if (this.localZ >= c.deckFrontZ + c.rolloverLen) { this.phase = 'in-run'; this.phaseTime = 0; }
    } else if (this.phase === 'in-run') {
      const climbing = this.localZ > c.troughEndZ;
      const steep = this.localZ < RAIL_JAM_TROUGH_START_Z;
      followSurface(steep ? 10.5 : climbing ? -11.5 : 0, 19.5);
      if (this.localZ >= c.kickerLipZ) {
        // Launch: solve for the planned hang time & touchdown on the landing slope.
        this.localZ = c.kickerLipZ;
        this.worldY = this.floorY + c.kickerLipY;
        const touchZ = c.kickerLipZ + c.airDistance;
        const dy = railJamProfileY(touchZ) - c.kickerLipY;
        this.vz = c.airDistance / c.airTime;
        this.vy = (dy + 0.5 * c.airGravity * c.airTime * c.airTime) / c.airTime;
        this.speed = Math.hypot(this.vz, this.vy);
        this.phase = 'big-air';
        this.phaseTime = 0;
        this.hangTime = 0;
        frameCallout = 'SEND IT!';
      }
    } else if (this.phase === 'big-air') {
      this.hangTime += dt;
      this.localZ += this.vz * dt;
      this.vy -= c.airGravity * dt;
      this.worldY += this.vy * dt;
      const deckY = snowSurfaceY(this.localZ, this.floorY);
      if (this.localZ >= c.landingStartZ && this.worldY <= deckY && this.vy <= 0) {
        this.worldY = deckY;
        this.speed = Math.max(11, Math.hypot(this.vz, this.vy) * 0.82);
        this.vy = 0;
        this.phase = 'landing';
        this.phaseTime = 0;
        const clean = !this.trickKind || this.trickClock >= RAIL_JAM_TRICK_DURATION * 0.8;
        frameCallout = clean ? 'STOMPED!' : 'SKETCHY LANDING!';
        this.trickKind = undefined;
        this.trickClock = 0;
      }
    } else if (this.phase === 'landing') {
      const popZ = c.railStartZ - 1.7;
      if (!this.popping) {
        followSurface(2.2, 13);
        if (this.localZ >= popZ) {
          // Ollie onto the rail start: ballistic hop reaching rail height at railStartZ.
          const g = 16;
          const t = (c.railStartZ - this.localZ) / Math.max(1, this.vz);
          const target = railSurfaceY(c.railStartZ, this.floorY) + 0.02;
          this.vy = (target - this.worldY + 0.5 * g * t * t) / t;
          this.popping = true;
        }
      } else {
        this.localZ += this.vz * dt;
        this.vy -= 16 * dt;
        this.worldY += this.vy * dt;
        if (this.localZ >= c.railStartZ) {
          this.popping = false;
          this.phase = 'grind';
          this.phaseTime = 0;
          this.grindStartZ = this.localZ;
          this.worldY = railSurfaceY(this.localZ, this.floorY);
          const railCall = this.equipment === 'snowboard'
            ? (this.airTricks.length ? 'FRONTSIDE BOARDSLIDE!' : 'BOARDSLIDE!')
            : (this.airTricks.length ? 'SWITCH 50-50!' : '50-50 RAIL JAM!');
          this.railTrick = railCall.replace(/!$/, '');
          frameCallout = railCall;
        }
      }
    } else if (this.phase === 'grind') {
      this.speed = Math.max(8.5, this.speed - 0.6 * dt);
      this.vz = this.speed;
      this.localZ += this.vz * dt;
      const y = railSurfaceY(this.localZ, this.floorY);
      this.vy = dt > 0 ? (y - this.worldY) / dt : 0;
      this.worldY = y;
      this.grindDistance = Math.min(RAIL_JAM_RAIL_LENGTH, this.localZ - this.grindStartZ);
      if (this.localZ >= c.railEndZ) {
        this.phase = 'run-out';
        this.phaseTime = 0;
        this.vy = 1.2;
        this.grindDistance = RAIL_JAM_RAIL_LENGTH;
      }
    } else if (this.phase === 'run-out') {
      this.speed = Math.max(6.5, this.speed - 2.4 * dt);
      this.vz = this.speed;
      this.localZ += this.vz * dt;
      const surf = snowSurfaceY(this.localZ, this.floorY);
      if (this.worldY > surf + 0.001 || this.vy > 0) {
        this.vy -= 15 * dt;
        this.worldY = Math.max(surf, this.worldY + this.vy * dt);
        if (this.worldY <= surf) this.vy = 0;
      } else {
        this.worldY = surf;
      }
      if (this.localZ >= c.finishZ) {
        this.phase = 'finished';
        finishedJustNow = true;
        const railMetres = Math.max(0, Math.min(RAIL_JAM_RAIL_LENGTH, this.grindDistance));
        const score = Math.round(this.airScore + this.hangTime * 200 + railMetres * 45 + (this.airTricks.length ? 150 : 0));
        const air = this.airTricks.length ? this.airTricks.join(' + ') : 'Big Air';
        const rail = `${this.railTrick ?? 'Rail Slide'} ${railMetres.toFixed(0)}m`;
        summaryToast = `STOMPED IT! ${air} -> ${rail} · ${this.hangTime.toFixed(1)}s air · ${score.toLocaleString('en-US')} pts`;
      }
    }

    const surfNow = snowSurfaceY(this.localZ, this.floorY);
    const airHeight = this.phase === 'grind' ? 0 : Math.max(0, this.worldY - surfNow);
    let airPitch = 0;
    if (this.phase === 'big-air') airPitch = Math.max(-0.42, Math.min(0.38, this.vy * 0.045));
    else if (this.phase === 'drop-in' || this.phase === 'in-run' || this.phase === 'landing') airPitch = profileSlope(this.localZ) * 0.85;
    else if (this.phase === 'grind') airPitch = Math.atan2(railSurfaceY(this.localZ + 0.2, 0) - railSurfaceY(this.localZ - 0.2, 0), 0.4) * 0.85;
    const callout = frameCallout ?? this.pendingCallout;
    this.pendingCallout = undefined;
    const trickSpin = this.trickKind && this.trickClock > 0 ? Math.min(1, this.trickClock / RAIL_JAM_TRICK_DURATION) : 0;
    return this.result({
      speed: this.speed,
      vy: this.vy,
      airHeight,
      airPitch,
      ...(callout ? { trickText: callout } : {}),
      trickSpin,
      ...(this.trickKind ? { trickKind: this.trickKind } : {}),
      grinding: this.phase === 'grind',
      carvingSnow: (this.phase === 'in-run' || (this.phase === 'landing' && !this.popping) || this.phase === 'drop-in' ||
        (this.phase === 'run-out' && airHeight <= 0.05)),
      finishedJustNow,
      ...(summaryToast ? { summaryToast } : {}),
    });
  }
}
