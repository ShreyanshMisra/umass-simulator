import { RAIL_JAM_COURSE } from './rail-jam-course';

export type RailJamEquipment = 'ski' | 'snowboard';
export type RailJamPhase = 'idle' | 'drop-in' | 'in-run' | 'big-air' | 'landing' | 'grind' | 'run-out' | 'finished';
export type RailJamAirTrick = 'BACKFLIP!' | '360 MUTE GRAB!' | 'FRONTFLIP!' | 'INDY GRAB!';

const AIR_TRICKS: readonly RailJamAirTrick[] = ['BACKFLIP!', '360 MUTE GRAB!', 'FRONTFLIP!', 'INDY GRAB!'];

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

export function snowSurfaceY(localZ: number, floorY: number): number {
  const c = RAIL_JAM_COURSE;
  if (localZ <= c.dropInZ) return floorY + c.dropInY;
  if (localZ <= -25.2) return floorY + c.dropInY;
  if (localZ <= c.inRunEndZ) {
    const t = (localZ - -25.2) / (c.inRunEndZ - -25.2);
    return floorY + c.dropInY + t * (0.52 - c.dropInY);
  }
  if (localZ <= c.kickerLipZ) {
    const t = (localZ - c.inRunEndZ) / (c.kickerLipZ - c.inRunEndZ);
    return floorY + 0.52 + t * t * (c.kickerLipY - 0.52);
  }
  if (localZ < c.landingStartZ) return floorY + 0.08;
  if (localZ <= c.landingEndZ) {
    const t = (localZ - c.landingStartZ) / (c.landingEndZ - c.landingStartZ);
    return floorY + c.landingStartY + t * (0.16 - c.landingStartY);
  }
  return floorY + 0.16;
}

export function railSurfaceY(localZ: number, floorY: number): number {
  const c = RAIL_JAM_COURSE;
  if (localZ <= c.railBendZ) {
    const t = Math.max(0, Math.min(1, (localZ - c.railStartZ) / (c.railBendZ - c.railStartZ)));
    return floorY + c.railTopY + t * (c.railFlatY - c.railTopY);
  }
  return floorY + c.railFlatY;
}

/**
 * Compute Southwest Beach base floor elevation matching southwest-rail-jam.ts
 * (`terrain.max - 0.12` across the slope perimeter).
 */
export function railJamFloorY(ground: (x: number, z: number) => number): number {
  let maxG = -Infinity;
  for (const [lx, lz] of [
    [-7.5, -32.5], [7.5, -32.5], [7.5, 32.5], [-7.5, 32.5],
    [0, -16], [0, 0], [0, 16],
  ] as const) {
    maxG = Math.max(maxG, ground(RAIL_JAM_COURSE.anchorX + lx, RAIL_JAM_COURSE.anchorZ + lz));
  }
  return maxG - 0.12;
}

/**
 * Self-contained single-lane Southwest Beach Ski & Snowboard Rail Jam runner.
 * Keeps riders dialed cleanly down the drop-in, over the big-air gap, across
 * the 11m rail, and under the UMASS RAIL JAM finish arch.
 */
export class RailJamRun {
  private phase: RailJamPhase = 'idle';
  private equipment: RailJamEquipment = 'snowboard';
  private floorY = 0;
  private localX = 0;
  private localZ: number = RAIL_JAM_COURSE.dropInZ;
  private worldY = 0;
  private speed = 0;
  private vy = 0;
  private phaseTime = 0;
  private trickIndex = 0;
  private trickKind: RailJamAirTrick | undefined;
  private trickClock = 0;
  private trickSeq = 0;
  private lastCallout: string | undefined;
  private bestAirTrick: string | undefined;
  private railTrick: string | undefined;

  get active() {
    return this.phase !== 'idle' && this.phase !== 'finished';
  }

  get currentPhase() {
    return this.phase;
  }

  get currentEquipment() {
    return this.equipment;
  }

  start(equipment: RailJamEquipment, ground: (x: number, z: number) => number) {
    this.equipment = equipment;
    this.floorY = railJamFloorY(ground);
    this.phase = 'drop-in';
    this.localX = 0;
    this.localZ = RAIL_JAM_COURSE.dropInZ;
    this.worldY = this.floorY + RAIL_JAM_COURSE.dropInY;
    this.speed = 3.2;
    this.vy = 0;
    this.phaseTime = 0;
    this.trickKind = undefined;
    this.trickClock = 0;
    this.lastCallout = 'DROP IN!';
    this.bestAirTrick = undefined;
    this.railTrick = undefined;
    this.trickSeq++;
  }

  cancel() {
    this.phase = 'idle';
    this.speed = 0;
    this.vy = 0;
    this.trickKind = undefined;
    this.trickClock = 0;
  }

  /** Trigger mid-air flip/grab or pop early off the rail. */
  triggerJump(): string | undefined {
    if (this.phase === 'big-air') {
      const next = AIR_TRICKS[this.trickIndex % AIR_TRICKS.length]!;
      this.trickIndex++;
      this.trickKind = next;
      this.trickClock = 0.001;
      this.lastCallout = next;
      this.bestAirTrick = next.replace(/!$/, '');
      this.trickSeq++;
      return next;
    }
    if (this.phase === 'grind') {
      this.phase = 'run-out';
      this.phaseTime = 0;
      this.vy = 4.2;
      const pop = this.equipment === 'snowboard' ? 'BOARDSLIDE POP!' : '50-50 POP!';
      this.lastCallout = pop;
      this.trickSeq++;
      return pop;
    }
    return undefined;
  }

  /** Exit world coordinates in the finish corral beside the arch. */
  finishStandSpot(ground: (x: number, z: number) => number): { x: number; y: number; z: number; yaw: number } {
    const x = RAIL_JAM_COURSE.anchorX + 1.8;
    const z = RAIL_JAM_COURSE.anchorZ + RAIL_JAM_COURSE.finishZ + 1.2;
    return { x, y: Math.max(ground(x, z), railJamFloorY(ground) + 0.16), z, yaw: 0 };
  }

  step(dt: number): RailJamStepResult {
    const c = RAIL_JAM_COURSE;
    if (this.phase === 'idle' || this.phase === 'finished') {
      return {
        active: false,
        phase: this.phase,
        equipment: this.equipment,
        x: c.anchorX + this.localX,
        y: this.worldY,
        z: c.anchorZ + this.localZ,
        heading: Math.PI,
        speed: 0,
        vy: 0,
        airHeight: 0,
        airPitch: 0,
        trickSpin: 0,
        grinding: false,
        carvingSnow: false,
        finishedJustNow: false,
      };
    }

    this.phaseTime += dt;
    let finishedJustNow = false;
    let summaryToast: string | undefined;
    let frameCallout: string | undefined;

    if (this.phase === 'drop-in') {
      this.speed = Math.min(6.4, this.speed + 8.5 * dt);
      this.localZ += this.speed * dt;
      this.worldY = snowSurfaceY(this.localZ, this.floorY);
      if (this.phaseTime >= 0.42 || this.localZ >= -25.2) {
        this.phase = 'in-run';
        this.phaseTime = 0;
      }
    } else if (this.phase === 'in-run') {
      this.speed = Math.min(15.2, this.speed + 10.8 * dt);
      this.localZ += this.speed * dt;
      this.worldY = snowSurfaceY(this.localZ, this.floorY);
      if (this.localZ >= c.kickerLipZ) {
        this.localZ = c.kickerLipZ;
        this.worldY = this.floorY + c.kickerLipY;
        this.phase = 'big-air';
        this.phaseTime = 0;
        this.speed = 11.9;
        this.vy = 7.45;
      }
    } else if (this.phase === 'big-air') {
      this.localZ += this.speed * dt;
      this.vy -= 9.15 * dt;
      this.worldY += this.vy * dt;
      if (this.trickKind && this.trickClock > 0) {
        this.trickClock = Math.min(0.68, this.trickClock + dt);
      }
      const deckY = snowSurfaceY(this.localZ, this.floorY);
      if (this.localZ >= c.landingStartZ && this.worldY <= deckY && this.vy <= 0) {
        this.worldY = deckY;
        this.vy = 0;
        this.phase = 'landing';
        this.phaseTime = 0;
        this.trickKind = undefined;
        this.trickClock = 0;
      }
    } else if (this.phase === 'landing') {
      this.speed = Math.max(9.8, Math.min(12.2, this.speed + 2.5 * dt));
      this.localZ += this.speed * dt;
      this.worldY = snowSurfaceY(this.localZ, this.floorY);
      if (this.localZ >= c.railStartZ) {
        this.phase = 'grind';
        this.phaseTime = 0;
        this.worldY = railSurfaceY(this.localZ, this.floorY);
        const railCall = this.equipment === 'snowboard'
          ? (this.bestAirTrick ? 'LIPSLIDE!' : 'BOARDSLIDE!')
          : '50-50 RAIL JAM!';
        this.railTrick = railCall.replace(/!$/, '');
        frameCallout = railCall;
        this.lastCallout = railCall;
        this.trickSeq++;
      }
    } else if (this.phase === 'grind') {
      this.speed = 10.6;
      this.localZ += this.speed * dt;
      this.worldY = railSurfaceY(this.localZ, this.floorY);
      if (this.localZ >= c.railEndZ) {
        this.phase = 'run-out';
        this.phaseTime = 0;
        this.vy = -0.8;
      }
    } else if (this.phase === 'run-out') {
      this.speed = Math.max(7.2, this.speed - 2.6 * dt);
      this.localZ += this.speed * dt;
      const surf = snowSurfaceY(this.localZ, this.floorY);
      if (this.worldY > surf || this.vy > 0) {
        this.vy -= 14 * dt;
        this.worldY = Math.max(surf, this.worldY + this.vy * dt);
        if (this.worldY <= surf) this.vy = 0;
      } else {
        this.worldY = surf;
      }
      if (this.localZ >= c.finishZ) {
        this.phase = 'finished';
        finishedJustNow = true;
        const railName = this.railTrick ?? 'Rail Slide';
        summaryToast = this.bestAirTrick
          ? `STOMPED IT! ${this.bestAirTrick} -> ${railName}`
          : `STOMPED IT! Big Air -> ${railName}`;
      }
    }

    const surfNow = snowSurfaceY(this.localZ, this.floorY);
    const airHeight = Math.max(0, this.worldY - surfNow);
    const airPitch = this.phase === 'big-air'
      ? Math.max(-0.24, Math.min(0.32, this.vy * 0.04))
      : this.phase === 'in-run'
        ? (this.localZ < c.inRunEndZ ? -0.34 : 0.36)
        : 0;

    return {
      active: this.active,
      phase: this.phase,
      equipment: this.equipment,
      x: c.anchorX + this.localX,
      y: this.worldY,
      z: c.anchorZ + this.localZ,
      heading: Math.PI,
      speed: this.speed,
      vy: this.vy,
      airHeight,
      airPitch,
      ...(frameCallout ?? (this.phase === 'drop-in' ? this.lastCallout : undefined)
        ? { trickText: frameCallout ?? this.lastCallout }
        : {}),
      trickSpin: this.trickKind && this.trickClock > 0 ? Math.min(1, this.trickClock / 0.68) : 0,
      ...(this.trickKind ? { trickKind: this.trickKind } : {}),
      grinding: this.phase === 'grind',
      carvingSnow: this.phase === 'in-run' || this.phase === 'landing' || (this.phase === 'run-out' && airHeight <= 0.05),
      finishedJustNow,
      ...(summaryToast ? { summaryToast } : {}),
    };
  }
}
