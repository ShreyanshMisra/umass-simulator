/**
 * Southwest Beach "UMass Rail Jam" course — the single source of truth shared by
 * the landmark builder (`southwest-rail-jam.ts`), the scripted runner
 * (`rail-jam.ts`), remote avatars, and the server pose allowance.
 *
 * Local frame: origin at the anchor, +Z runs down the course (drop-in tower ->
 * finish arch), +X is rider's left->right lateral offset rotated by `yaw` with
 * the same convention as landmark anchors (`toWorld` in landmarks/index.ts).
 * All heights are metres above the levelled snow floor (`railJamFloorY`).
 */
export const RAIL_JAM_COURSE = {
  anchorX: -357.0,
  anchorZ: 648.0,
  /** Landmark rotY (radians). -pi/2 runs straight world-west (-X) from the basketball courts. */
  yaw: -Math.PI / 2,

  // Scaffold drop-in tower (plywood deck + start gate).
  towerBackZ: -31.6,
  dropInZ: -30.2,
  deckFrontZ: -28.8,
  dropInY: 9.2,
  towerHalfWidth: 3.0,

  // In-run (~30 degrees): rollover -> straight -> bottom transition -> trough.
  rolloverLen: 1.2,
  inRunGrade: 0.577,
  inRunCurveStartY: 2.0,
  inRunCurveLen: 3.6,
  troughEndZ: -11.5,
  inRunHalfWidth: 2.8,

  // Big-air kicker.
  kickerLipZ: -5.5,
  kickerLipY: 3.5,
  kickerPow: 1.7,
  kickerHalfWidth: 3.2,

  // Landing table: vertical face at landingStartZ, flat crest, knuckle, ~29 deg slope, run-out.
  landingStartZ: 6.5,
  landingCrestY: 3.6,
  landingCrestLen: 1.2,
  knuckleLen: 1.2,
  landingGrade: 0.55,
  landingCurveStartY: 1.0,
  landingCurveLen: 2.6,
  landingHalfWidth: 4.6,

  // Big-air flight target (scripted hang time & touchdown distance).
  airTime: 2.3,
  airDistance: 16.0,
  airGravity: 8.3,

  // Single long down-flat rail (13.0 m total) through the arch.
  railStartZ: 14.1,
  railBendZ: 18.1,
  railEndZ: 27.1,
  railTopY: 1.25,
  railFlatY: 0.95,

  archZ: 28.2,
  finishZ: 29.6,
  corralEndZ: 30.6,

  // UMSBC organizer NPC (open snow beside/in front of the west finish arch, unobstructed).
  npcX: 3.4,
  npcZ: 29.6,
  npcYaw: 0.25,
} as const;

/** Total down-flat rail length (m). */
export const RAIL_JAM_RAIL_LENGTH =
  Math.hypot(RAIL_JAM_COURSE.railBendZ - RAIL_JAM_COURSE.railStartZ, RAIL_JAM_COURSE.railTopY - RAIL_JAM_COURSE.railFlatY) +
  (RAIL_JAM_COURSE.railEndZ - RAIL_JAM_COURSE.railBendZ);

const C = RAIL_JAM_COURSE;
const ROLL_END_Z = C.deckFrontZ + C.rolloverLen;
const ROLL_END_Y = C.dropInY - C.inRunGrade * C.rolloverLen / 2;
const STRAIGHT_END_Z = ROLL_END_Z + (ROLL_END_Y - C.inRunCurveStartY) / C.inRunGrade;
export const RAIL_JAM_TROUGH_START_Z = STRAIGHT_END_Z + C.inRunCurveLen;
export const RAIL_JAM_TROUGH_Y = C.inRunCurveStartY - C.inRunGrade * C.inRunCurveLen / 2;
const CREST_END_Z = C.landingStartZ + C.landingCrestLen;
const KNUCKLE_END_Z = CREST_END_Z + C.knuckleLen;
const KNUCKLE_END_Y = C.landingCrestY - C.landingGrade * C.knuckleLen / 2;
const LAND_STRAIGHT_END_Z = KNUCKLE_END_Z + (KNUCKLE_END_Y - C.landingCurveStartY) / C.landingGrade;
export const RAIL_JAM_RUNOUT_Z = LAND_STRAIGHT_END_Z + C.landingCurveLen;
export const RAIL_JAM_RUNOUT_Y = C.landingCurveStartY - C.landingGrade * C.landingCurveLen / 2;
export const RAIL_JAM_GAP_Y = 0.15;

/** Course centre-line snow height (above floor) at local Z. Shared by geometry and the runner. */
export function railJamProfileY(z: number): number {
  if (z <= C.deckFrontZ) return C.dropInY;
  if (z <= ROLL_END_Z) {
    const u = z - C.deckFrontZ;
    return C.dropInY - C.inRunGrade * u * u / (2 * C.rolloverLen);
  }
  if (z <= STRAIGHT_END_Z) return ROLL_END_Y - C.inRunGrade * (z - ROLL_END_Z);
  if (z <= RAIL_JAM_TROUGH_START_Z) {
    const u = z - STRAIGHT_END_Z;
    return C.inRunCurveStartY - C.inRunGrade * u + C.inRunGrade * u * u / (2 * C.inRunCurveLen);
  }
  if (z <= C.troughEndZ) return RAIL_JAM_TROUGH_Y;
  if (z <= C.kickerLipZ) {
    const t = (z - C.troughEndZ) / (C.kickerLipZ - C.troughEndZ);
    return RAIL_JAM_TROUGH_Y + (C.kickerLipY - RAIL_JAM_TROUGH_Y) * t ** C.kickerPow;
  }
  if (z < C.landingStartZ) return RAIL_JAM_GAP_Y;
  if (z <= CREST_END_Z) return C.landingCrestY;
  if (z <= KNUCKLE_END_Z) {
    const u = z - CREST_END_Z;
    return C.landingCrestY - C.landingGrade * u * u / (2 * C.knuckleLen);
  }
  if (z <= LAND_STRAIGHT_END_Z) return KNUCKLE_END_Y - C.landingGrade * (z - KNUCKLE_END_Z);
  if (z <= RAIL_JAM_RUNOUT_Z) {
    const u = z - LAND_STRAIGHT_END_Z;
    return C.landingCurveStartY - C.landingGrade * u + C.landingGrade * u * u / (2 * C.landingCurveLen);
  }
  return RAIL_JAM_RUNOUT_Y;
}

/** Rail top height (above floor) at local Z, or undefined off the rail. */
export function railJamRailY(z: number): number | undefined {
  if (z < C.railStartZ || z > C.railEndZ) return undefined;
  if (z <= C.railBendZ) {
    const t = (z - C.railStartZ) / (C.railBendZ - C.railStartZ);
    return C.railTopY + t * (C.railFlatY - C.railTopY);
  }
  return C.railFlatY;
}

/** Course-local (x, z) -> world (x, z). Matches `toWorld` for a landmark anchor with rotY = yaw. */
export function railJamToWorld(x: number, z: number): [number, number] {
  const c = Math.cos(C.yaw), s = Math.sin(C.yaw);
  return [C.anchorX + x * c + z * s, C.anchorZ - x * s + z * c];
}

/** World (x, z) -> course-local (x, z). Inverse of `railJamToWorld`. */
export function railJamToLocal(x: number, z: number): [number, number] {
  const c = Math.cos(C.yaw), s = Math.sin(C.yaw), dx = x - C.anchorX, dz = z - C.anchorZ;
  return [dx * c - dz * s, dx * s + dz * c];
}

/** Controller heading (sin h, -cos h convention) for travelling down the course (+local Z). */
export const RAIL_JAM_HEADING = Math.PI - C.yaw;

/** Local footprint samples used to level the snow floor (run centre-line strip). */
export const RAIL_JAM_FLOOR_SAMPLES: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [];
  for (let z = -19; z <= C.corralEndZ; z += 3) for (const x of [-3.5, 0, 3.5]) out.push([x, z]);
  return out;
})();

/**
 * Linear ground-following baseline for the East -> West hill so the snow floor stays
 * ~0.15-0.4 m above the natural lawn from the lower in-run (-19 m) to the west corral (+30.6 m).
 */
export function railJamFloorLine(sampleGround: (wx: number, wz: number) => number): { baseZ: number; floorA: number; slope: number } {
  const zA = -19;
  const zB = C.corralEndZ;
  const gA = Math.max(...[-3.5, 0, 3.5].map(x => sampleGround(...railJamToWorld(x, zA))));
  const gB = Math.max(...[-7.0, 0, 7.0].map(x => sampleGround(...railJamToWorld(x, zB))));
  const slope = (gB - gA) / (zB - zA);
  let lift = 0.14;
  for (const [lx, lz] of RAIL_JAM_FLOOR_SAMPLES) {
    const raw = gA + slope * (lz - zA);
    lift = Math.max(lift, sampleGround(...railJamToWorld(lx, lz)) + 0.14 - raw);
  }
  return { baseZ: zA, floorA: gA + lift, slope };
}

/** World-space bounding box of the course incl. tower and big-air apex corridor (server allowance). */
export const RAIL_JAM_BOUNDS = (() => {
  const pts = [[-14, C.towerBackZ - 3], [14, C.towerBackZ - 3], [14, C.corralEndZ + 3], [-14, C.corralEndZ + 3]]
    .map(([x, z]) => railJamToWorld(x!, z!));
  return {
    xMin: Math.min(...pts.map(p => p[0])), xMax: Math.max(...pts.map(p => p[0])),
    zMin: Math.min(...pts.map(p => p[1])), zMax: Math.max(...pts.map(p => p[1])),
  };
})();
