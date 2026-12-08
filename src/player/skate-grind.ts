import type { RailSegment } from '../world/landmarks/kit';

export const MIN_GRIND_SPEED = 4.5;
export const MAX_GRIND_SPEED = 18.5;
export const GRIND_HORIZ_TOL = 0.92;
export const GRIND_VERT_TOL = 0.65;
export const GRIND_RESNAP_COOLDOWN = 0.25;

export interface GrindState {
  rail: RailSegment;
  t: number;
  dir: 1 | -1;
  speed: number;
  trick: string;
  elapsed: number;
}

export interface GrindStepResult {
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  vz: number;
  finished: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function pickGrindTrick(rail: RailSegment, align: number, horizSpeed: number): string {
  if (rail.kind === 'wallride') return 'WALLRIDE!';
  if (align < 0.62) return 'BOARDSLIDE!';
  if (rail.kind === 'coping') return '50-50 COPING!';
  if (horizSpeed >= 9.5) return '5-0 GRIND!';
  return '50-50 GRIND!';
}

/**
 * Find the closest magnet-snap rail/ledge/hubba/coping/wallride segment when airborne.
 */
export function findGrindSnap(
  pos: { x: number; y: number; z: number },
  vel: { x: number; z: number },
  heading: number,
  rails: readonly RailSegment[],
  horizTol = GRIND_HORIZ_TOL,
  vertTol = GRIND_VERT_TOL,
): GrindState | undefined {
  let bestScore = Infinity;
  let best: GrindState | undefined;

  const horizSpeed = Math.hypot(vel.x, vel.z);
  const headX = Math.sin(heading);
  const headZ = -Math.cos(heading);

  for (const rail of rails) {
    const [ax, ay, az] = rail.a;
    const [bx, by, bz] = rail.b;
    const dx = bx - ax;
    const dz = bz - az;
    const lenXZSq = dx * dx + dz * dz;
    if (lenXZSq < 0.01) continue;
    const lenXZ = Math.sqrt(lenXZSq);

    const t = clamp(((pos.x - ax) * dx + (pos.z - az) * dz) / lenXZSq, 0, 1);
    const cx = ax + t * dx;
    const cy = ay + t * (by - ay);
    const cz = az + t * dz;

    const horizDist = Math.hypot(pos.x - cx, pos.z - cz);
    const vertDist = Math.abs(pos.y - cy);
    if (horizDist > horizTol || vertDist > vertTol) continue;

    const hx = dx / lenXZ;
    const hz = dz / lenXZ;
    const velDot = vel.x * hx + vel.z * hz;
    const headDot = headX * hx + headZ * hz;
    const dir: 1 | -1 = Math.abs(velDot) > 0.2 ? (velDot >= 0 ? 1 : -1) : (headDot >= 0 ? 1 : -1);

    // Avoid snapping at the very exit tip heading off the rail.
    if ((t > 0.96 && dir === 1) || (t < 0.04 && dir === -1)) continue;

    const score = horizDist + vertDist * 0.5;
    if (score >= bestScore) continue;
    bestScore = score;

    const align = horizSpeed > 0.15 ? Math.abs(velDot) / horizSpeed : Math.abs(headDot);
    const speed = clamp(horizSpeed, MIN_GRIND_SPEED, MAX_GRIND_SPEED);
    best = {
      rail,
      t,
      dir,
      speed,
      trick: pickGrindTrick(rail, align, horizSpeed),
      elapsed: 0,
    };
  }

  return best;
}

/**
 * Advance position & velocity locked along the active rail segment,
 * maintaining minimum speed and adding downhill boost.
 */
export function stepGrind(grind: GrindState, dt: number): GrindStepResult {
  const [ax, ay, az] = grind.rail.a;
  const [bx, by, bz] = grind.rail.b;
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len3 = Math.max(0.05, Math.hypot(dx, dy, dz));
  const ux = (dx / len3) * grind.dir;
  const uy = (dy / len3) * grind.dir;
  const uz = (dz / len3) * grind.dir;

  if (uy < -0.02) {
    grind.speed = Math.min(MAX_GRIND_SPEED, grind.speed + (-uy * 10.5) * dt);
  } else if (uy > 0.02) {
    grind.speed = Math.max(MIN_GRIND_SPEED, grind.speed - uy * 3.2 * dt);
  } else {
    grind.speed = Math.max(MIN_GRIND_SPEED, grind.speed - 0.35 * dt);
  }

  grind.elapsed += dt;
  grind.t += grind.dir * ((grind.speed * dt) / len3);
  const finished = grind.dir === 1 ? grind.t >= 1 : grind.t <= 0;
  const tc = clamp(grind.t, 0, 1);

  return {
    x: ax + dx * tc,
    y: ay + dy * tc,
    z: az + dz * tc,
    heading: Math.atan2(ux, -uz),
    vx: ux * grind.speed,
    vy: uy * grind.speed,
    vz: uz * grind.speed,
    finished,
  };
}

/**
 * Seamlessly chain onto an adjoining curved/segmented rail of the same kind (e.g. Sam Statue curved ledge).
 */
export function findChainedRail(grind: GrindState, rails: readonly RailSegment[]): GrindState | undefined {
  const [ax, ay, az] = grind.rail.a;
  const [bx, by, bz] = grind.rail.b;
  const ex = grind.dir === 1 ? bx : ax;
  const ey = grind.dir === 1 ? by : ay;
  const ez = grind.dir === 1 ? bz : az;

  const curDx = (bx - ax) * grind.dir;
  const curDz = (bz - az) * grind.dir;
  const curLen = Math.hypot(curDx, curDz);
  if (curLen < 0.05) return undefined;
  const cux = curDx / curLen;
  const cuz = curDz / curLen;

  for (const next of rails) {
    if (next === grind.rail || next.kind !== grind.rail.kind) continue;
    const [nx0, ny0, nz0] = next.a;
    const [nx1, ny1, nz1] = next.b;
    const ndx = nx1 - nx0;
    const ndz = nz1 - nz0;
    const nLen = Math.hypot(ndx, ndz);
    if (nLen < 0.05) continue;

    const dStart = Math.hypot(nx0 - ex, ny0 - ey, nz0 - ez);
    const dEnd = Math.hypot(nx1 - ex, ny1 - ey, nz1 - ez);
    if (dStart < 0.35 && ((ndx / nLen) * cux + (ndz / nLen) * cuz) > 0.5) {
      return { rail: next, t: 0.01, dir: 1, speed: grind.speed, trick: grind.trick, elapsed: grind.elapsed };
    }
    if (dEnd < 0.35 && ((-ndx / nLen) * cux + (-ndz / nLen) * cuz) > 0.5) {
      return { rail: next, t: 0.99, dir: -1, speed: grind.speed, trick: grind.trick, elapsed: grind.elapsed };
    }
  }
  return undefined;
}
