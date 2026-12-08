export type SkateTrick = 'KICKFLIP' | 'HEELFLIP' | 'POP SHUVIT' | '360 FLIP';

export const SKATE_MAX_SPEED = 18.2;
export const SKATE_REVERSE_MAX = -1.3;
export const SKATE_OLLIE_VEL = 5.05;
export const SKATE_FLIP_DURATION = 0.38;
export const SKATE_GRAVITY = 16;

/**
 * Two-phase push cycle shaped over [0, 2*pi):
 * - Phase A (0 <= u < 0.42): forward push stroke & straight-back kick.
 * - Phase B (0.42 <= u < 1.0): sideways glide pause on the tail before next push.
 */
export function skatePushProfile(pushPhase: number): {
  stroke: number;
  sweep: number;
  lift: number;
  pulse: number;
} {
  const tau = Math.PI * 2;
  const u = (((pushPhase % tau) + tau) % tau) / tau;
  const PUSH_DUTY = 0.42;
  if (u < PUSH_DUTY) {
    const s = u / PUSH_DUTY;
    const stroke = Math.sin(Math.PI * s);
    return {
      stroke,
      sweep: Math.cos(Math.PI * s),
      lift: Math.sin(Math.PI * s) * (s > 0.5 ? 1 : 0.35),
      pulse: 0.58 + 1.48 * stroke,
    };
  }
  return { stroke: 0, sweep: 0, lift: 0, pulse: 0.58 };
}

/**
 * Rhythmic push cadence multiplier (peaks during push kick, coasts softly during glide pause).
 */
export function skatePushPulse(pushPhase: number): number {
  return skatePushProfile(pushPhase).pulse;
}

/**
 * Skateboard acceleration in m/s².
 * Positive `grade` rises in the direction of travel (uphill).
 * Tuned for ~10–11.5 m/s flat cruise, low coast friction, and up to ~18 m/s bombing Orchard Hill.
 */
export function skateAcceleration(
  speed: number,
  grade: number,
  push: number,
  brake: number,
  pushPhase = Math.PI / 2,
): number {
  const pulse = push > 0 ? skatePushPulse(pushPhase) : 1;
  const startBoost = 1 + 0.55 * Math.exp(-Math.max(0, speed) * 0.25);
  const drive = Math.max(0, push) * 2.72 * pulse * startBoost;
  const rollingDrag = 0.16;
  const aeroDrag = 0.014 * speed * Math.abs(speed);
  const gravity = 11.0 * grade;
  const footBrake = Math.max(0, brake) * 7.2;
  return drive - gravity - rollingDrag - aeroDrag - footBrake;
}

/**
 * Automatically pick a signature flip trick on a 2nd Space/Jump tap while airborne,
 * based on carve steer direction and horizontal speed.
 */
export function pickSkateFlipTrick(steer: number, speed: number): SkateTrick {
  if (steer < -0.15) return speed >= 9.2 ? '360 FLIP' : 'KICKFLIP';
  if (steer > 0.15) return 'HEELFLIP';
  return speed >= 9.2 ? 'KICKFLIP' : 'POP SHUVIT';
}

/**
 * Compute board nose pitch (radians, positive = nose up) during an ollie.
 * Pops sharply upward off the tail, then levels out cleanly near the apex.
 */
export function skateOlliePitch(hopVy: number, airHeight: number): number {
  if (airHeight <= 0.02) return 0;
  if (hopVy > 0.4) return Math.min(0.61, hopVy * 0.125);
  return Math.max(-0.14, hopVy * 0.032);
}

/**
 * Compute vertical lip-air launch speed (m/s) when rolling fast off a curved
 * ramp/transition crest or kicker lip onto flat ground/coping. Returns 0 when no launch occurs.
 */
export function skateRampLaunchVy(speed: number, prevGrade: number, curGrade: number): number {
  if (speed < 4.2 || prevGrade < 0.22 || curGrade > 0.14 || prevGrade - curGrade < 0.14) return 0;
  const sinSlope = Math.min(0.85, prevGrade / Math.hypot(1, prevGrade));
  return Math.max(3.8, Math.min(7.2, speed * sinSlope * 1.15 + 1.35));
}
