export type SkateTrick = 'KICKFLIP' | 'HEELFLIP' | 'POP SHUVIT' | '360 FLIP';

export const SKATE_MAX_SPEED = 18.2;
export const SKATE_REVERSE_MAX = -1.3;
export const SKATE_OLLIE_VEL = 5.05;
export const SKATE_FLIP_DURATION = 0.38;
export const SKATE_GRAVITY = 16;

function smoothstep01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * Two-phase push cycle shaped over [0, 2*pi):
 * - Phase A (0 <= u < 0.42): flat-top active push stroke (`stroke` holds 1.0 across ground
 *   plant & full backward kick, `sweep` drives hip angle from +0.42 rad forward to -1.12 rad
 *   backward, `kneeBend` opens toward -0.12 rad at peak push then tucks on recovery).
 * - Phase B (0.42 <= u < 1.0): sideways glide pause on the tail before next push.
 */
export function skatePushProfile(pushPhase: number): {
  stroke: number;
  sweep: number;
  kneeBend: number;
  pulse: number;
} {
  const tau = Math.PI * 2;
  const u = (((pushPhase % tau) + tau) % tau) / tau;
  const PUSH_DUTY = 0.42;
  if (u < PUSH_DUTY) {
    const s = u / PUSH_DUTY;
    const stroke = s < 0.18
      ? smoothstep01(s / 0.18)
      : s <= 0.78
        ? 1
        : smoothstep01((1 - s) / 0.22);

    let sweep: number;
    let kneeBend: number;
    if (s < 0.18) {
      // Swing back foot forward to plant cleanly beside the front bolts.
      const k = smoothstep01(s / 0.18);
      sweep = 0.18 + 0.24 * k;
      kneeBend = -0.32 - 0.12 * k;
    } else if (s <= 0.78) {
      // Plant and drive powerfully straight backward behind the skater, opening the knee.
      const k = smoothstep01((s - 0.18) / 0.60);
      sweep = 0.42 - 1.54 * k; // +0.42 rad -> -1.12 rad
      kneeBend = k < 0.35
        ? -0.44 + 0.18 * (k / 0.35)
        : -0.26 + 0.14 * smoothstep01((k - 0.35) / 0.65); // opens to -0.12 rad at peak extension
    } else {
      // Recover off the asphalt with a bent knee to step back onto the tail.
      const k = smoothstep01((s - 0.78) / 0.22);
      sweep = -1.12 + 0.96 * k;
      kneeBend = -0.12 - 0.52 * Math.sin(Math.PI * Math.min(1, k * 1.1));
    }

    return {
      stroke,
      sweep,
      kneeBend,
      pulse: 0.55 + 1.24 * stroke,
    };
  }
  return { stroke: 0, sweep: 0, kneeBend: -0.32, pulse: 0.55 };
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
 * Compute vertical lip-air launch speed (m/s) when rolling fast off a steep dedicated
 * curved ramp/transition crest or kicker lip onto flat ground/coping. Returns 0 on stairs/hills.
 */
export function skateRampLaunchVy(speed: number, prevGrade: number, curGrade: number): number {
  if (speed < 4.2 || prevGrade < 0.62 || curGrade > 0.14 || prevGrade - curGrade < 0.25) return 0;
  const sinSlope = Math.min(0.85, prevGrade / Math.hypot(1, prevGrade));
  return Math.max(3.8, Math.min(7.2, speed * sinSlope * 1.15 + 1.35));
}
