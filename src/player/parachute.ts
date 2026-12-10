export const PARACHUTE_FREEFALL_TIME = 0.45;
export const PARACHUTE_DEPLOY_TIME = 0.30;
export const PARACHUTE_LAUNCH_OUTWARD = 2.5;
export const PARACHUTE_LAUNCH_SPEED = 7.0;
export const PARACHUTE_CRUISE_SPEED = 12.0;
export const PARACHUTE_CRUISE_DESCENT = -2.8;
export const PARACHUTE_DIVE_SPEED = 15.5;
export const PARACHUTE_DIVE_DESCENT = -4.2;
export const PARACHUTE_FLARE_SPEED = 7.5;
export const PARACHUTE_FLARE_DESCENT = -1.9;
export const PARACHUTE_TURN_RATE = 1.25;
export const PARACHUTE_MAX_BANK = 0.35;
export const PARACHUTE_GRAVITY = 16.0;
export const PARACHUTE_RELEASE_ALT = 4.0;

export type ParachutePhase = 'idle' | 'freefall' | 'gliding';

export interface ParachuteInput {
  forward: number;
  side: number;
  flareRelease?: boolean;
  brakeHeld?: boolean;
}

export interface ParachuteStepResult {
  active: boolean;
  phase: ParachutePhase;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  vy: number;
  bank: number;
  canopyOpen: number;
  heightAboveGround: number;
  distanceM: number;
  landedJustNow: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function damp(a: number, b: number, lambda: number, dt: number): number {
  return a + (b - a) * (1 - Math.exp(-lambda * dt));
}

/**
 * Pure Du Bois 26F parachute jump & campus glide flight physics.
 */
export class ParachuteGlide {
  private phase: ParachutePhase = 'idle';
  private elapsed = 0;
  private x = 0;
  private y = 0;
  private z = 0;
  private startX = 0;
  private startZ = 0;
  private heading = 0;
  private speed = 0;
  private vy = 0;
  private bank = 0;
  private heightAboveGround = 0;

  get active(): boolean {
    return this.phase !== 'idle';
  }

  get currentPhase(): ParachutePhase {
    return this.phase;
  }

  start(
    originX: number,
    originY: number,
    originZ: number,
    heading: number,
    clearTower?: { cx: number; cz: number; minRadius: number },
  ): ParachuteStepResult {
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    let sx = originX + fx * PARACHUTE_LAUNCH_OUTWARD;
    let sz = originZ + fz * PARACHUTE_LAUNCH_OUTWARD;

    // If launching from the middle of the roof, step forward along the facing
    // direction until outside the tower wall radius so freefall never clips inside.
    if (clearTower) {
      let guard = 0;
      while (Math.hypot(sx - clearTower.cx, sz - clearTower.cz) < clearTower.minRadius && guard++ < 80) {
        sx += fx * 0.5;
        sz += fz * 0.5;
      }
    }

    this.phase = 'freefall';
    this.elapsed = 0;
    this.x = this.startX = sx;
    this.y = originY;
    this.z = this.startZ = sz;
    this.heading = heading;
    this.speed = PARACHUTE_LAUNCH_SPEED;
    this.vy = 0;
    this.bank = 0;
    this.heightAboveGround = Math.max(0, originY);

    return this.snapshot(false);
  }

  cancel(): void {
    this.phase = 'idle';
    this.elapsed = 0;
    this.speed = 0;
    this.vy = 0;
    this.bank = 0;
    this.heightAboveGround = 0;
  }

  step(
    dt: number,
    input: ParachuteInput,
    sampleLandingY: (x: number, y: number, z: number) => number,
    constrainMove?: (x: number, y: number, z: number, dx: number, dz: number) => [number, number],
  ): ParachuteStepResult {
    if (this.phase === 'idle') {
      return this.snapshot(false);
    }

    const stepDt = Math.max(0, dt);
    this.elapsed += stepDt;

    if (this.phase === 'freefall' && this.elapsed >= PARACHUTE_FREEFALL_TIME) {
      this.phase = 'gliding';
    }

    const forward = clamp(input.forward, -1, 1);
    const side = clamp(input.side, -1, 1);

    // Steering and realistic canopy bank roll.
    const turnScale = this.phase === 'freefall' ? 0.55 : 1.0;
    this.heading += side * PARACHUTE_TURN_RATE * turnScale * stepDt;
    const targetBank = this.phase === 'gliding' ? side * PARACHUTE_MAX_BANK : side * 0.14;
    this.bank = damp(this.bank, targetBank, 7.5, stepDt);

    if (this.phase === 'freefall') {
      this.speed = damp(this.speed, PARACHUTE_LAUNCH_SPEED + 1.0, 2.5, stepDt);
      this.vy -= PARACHUTE_GRAVITY * stepDt;
    } else {
      // Gliding: interpolate dive (W) <-> cruise <-> flare (S / brakeHeld).
      let targetSpeed = PARACHUTE_CRUISE_SPEED;
      let targetVy = PARACHUTE_CRUISE_DESCENT;

      const effectiveForward = input.brakeHeld && forward >= 0 ? -0.85 : forward;
      if (effectiveForward > 0) {
        const t = effectiveForward;
        targetSpeed = PARACHUTE_CRUISE_SPEED + (PARACHUTE_DIVE_SPEED - PARACHUTE_CRUISE_SPEED) * t;
        targetVy = PARACHUTE_CRUISE_DESCENT + (PARACHUTE_DIVE_DESCENT - PARACHUTE_CRUISE_DESCENT) * t;
      } else if (effectiveForward < 0) {
        const t = -effectiveForward;
        targetSpeed = PARACHUTE_CRUISE_SPEED + (PARACHUTE_FLARE_SPEED - PARACHUTE_CRUISE_SPEED) * t;
        targetVy = PARACHUTE_CRUISE_DESCENT + (PARACHUTE_FLARE_DESCENT - PARACHUTE_CRUISE_DESCENT) * t;
      }

      this.speed = damp(this.speed, targetSpeed, 3.6, stepDt);
      // Canopy deploy brakes downward momentum smoothly into glide sink rate.
      this.vy = damp(this.vy, targetVy, 5.2, stepDt);
    }

    const dx = Math.sin(this.heading) * this.speed * stepDt;
    const dz = -Math.cos(this.heading) * this.speed * stepDt;
    if (constrainMove) {
      const [nx, nz] = constrainMove(this.x, this.y, this.z, dx, dz);
      this.x = nx;
      this.z = nz;
    } else {
      this.x += dx;
      this.z += dz;
    }

    this.y += this.vy * stepDt;
    const landingY = sampleLandingY(this.x, this.y, this.z);
    this.heightAboveGround = Math.max(0, this.y - landingY);

    const earlyRelease = Boolean(input.flareRelease) && this.phase === 'gliding' && this.heightAboveGround <= PARACHUTE_RELEASE_ALT;
    if (this.y <= landingY || earlyRelease) {
      if (this.y <= landingY) {
        this.y = landingY;
        this.heightAboveGround = 0;
      }
      const res = this.snapshot(true);
      this.phase = 'idle';
      res.active = false;
      res.phase = 'idle';
      return res;
    }

    return this.snapshot(false);
  }

  private snapshot(landedJustNow: boolean): ParachuteStepResult {
    const canopyOpen = this.phase === 'gliding'
      ? Math.max(0, Math.min(1, (this.elapsed - PARACHUTE_FREEFALL_TIME) / PARACHUTE_DEPLOY_TIME))
      : 0;
    return {
      active: this.phase !== 'idle',
      phase: this.phase,
      x: this.x,
      y: this.y,
      z: this.z,
      heading: this.heading,
      speed: this.speed,
      vy: this.vy,
      bank: this.bank,
      canopyOpen,
      heightAboveGround: this.heightAboveGround,
      distanceM: Math.hypot(this.x - this.startX, this.z - this.startZ),
      landedJustNow,
    };
  }
}
