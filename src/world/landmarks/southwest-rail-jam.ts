import {
  RAIL_JAM_COURSE as C,
  RAIL_JAM_FLOOR_SAMPLES,
  RAIL_JAM_GAP_Y,
  RAIL_JAM_RUNOUT_Y,
  railJamProfileY,
  railJamRailY,
} from '../../player/rail-jam-course';
import type { LandmarkBuilder, Paint, V3 } from './kit';

/**
 * Southwest Beach "UMASS RAIL JAM" — a student-run UMass Ski & Board Club event
 * on the lawn west of the Southwest basketball courts.
 *
 * Local frame = RAIL_JAM_COURSE (anchor & yaw shared with the scripted runner):
 * +Z runs from the 9.2 m galvanized scaffold drop-in tower, down a ~30 degree
 * in-run carried on scaffolding (the campus footpath passes underneath), over a
 * 3.5 m sculpted kicker and 12 m gap onto a 3.6 m landing, then down a single
 * 13 m maroon down-flat rail and out under the truss + banner finish arch.
 * Trucked-in snow is drifted 6-10 m into the grass on both sides.
 */

const SNOW: Paint = { surface: 'plain', color: 0xf3f6fa };
const SNOW_PACK: Paint = { surface: 'concrete', color: 0xe2e9f0 };
const SNOW_SHADE: Paint = { surface: 'plain', color: 0xd6e0ea };
const GALV: Paint = { surface: 'metalRoof', color: 0xaab2ba };
const ALU: Paint = { surface: 'metalRoof', color: 0xc4c9cf };
const PLYWOOD: Paint = { surface: 'massTimber', color: 0xc29a62 };
const TIMBER: Paint = { surface: 'massTimber', color: 0x7a5a38 };
const HAY: Paint = { surface: 'massTimber', color: 0xd8b25e };
const RAIL_MAROON: Paint = { surface: 'metalRoof', color: 0x9a2020 };
const DARK: Paint = { surface: 'plain', color: 0x24272c };
const NAVY: Paint = { surface: 'plain', color: 0x1d2a4a };
const MAROON: Paint = { surface: 'plain', color: 0x881c1c };
const TRAILER: Paint = { surface: 'metalRoof', color: 0xe0b52a };
const LAMP: Paint = { surface: 'plain', color: 0xfff2cf, glow: -0.9 };
const SCREEN: Paint = { surface: 'plain', color: 0x7fb6ff, glow: 0.35 };
const UP: V3 = [0, 1, 0];
/** Local x of the east snow limit (2 m inside the basketball-court west fence). */
const EAST_LIMIT = 11.4;

/** Course top half-width at local z. */
function halfWidth(z: number): number {
  if (z < -19) return C.inRunHalfWidth;
  if (z < C.troughEndZ) return C.inRunHalfWidth + (z + 19) / (C.troughEndZ + 19) * 0.6;
  if (z <= C.kickerLipZ) return 3.4 - (z - C.troughEndZ) / (C.kickerLipZ - C.troughEndZ) * (3.4 - C.kickerHalfWidth);
  if (z < C.landingStartZ) return 5.0;
  if (z < 16) return C.landingHalfWidth;
  if (z < 20.5) return C.landingHalfWidth - (z - 16) / 4.5 * 0.4;
  if (z < 23) return C.landingHalfWidth - 0.4 + (z - 20.5) / 2.5 * (7.5 - C.landingHalfWidth + 0.4);
  return 7.5;
}

/** Smooth deterministic wobble for organic snow edges. */
function wobble(z: number, seed: number) {
  return Math.sin(z * 0.37 + seed) * 0.55 + Math.sin(z * 0.93 + seed * 2.1) * 0.3 + Math.sin(z * 2.3 + seed * 0.7) * 0.15;
}

/** Snow berm height (above floor) at the course edge — kept below the run so the packed walls read. */
function bermEdgeHeight(z: number): number {
  const p = railJamProfileY(z);
  if (z < C.kickerLipZ) return Math.max(0.35, p * 0.55);
  if (z < C.landingStartZ) return 0.85 + 0.25 * Math.sin((z - C.kickerLipZ) / (C.landingStartZ - C.kickerLipZ) * Math.PI);
  if (z < 22) return Math.max(0.45, p * 0.72);
  return RAIL_JAM_RUNOUT_Y + 0.05;
}

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;
  let floorTop = -Infinity;
  for (const [x, z] of RAIL_JAM_FLOOR_SAMPLES) floorTop = Math.max(floorTop, g(x, z));
  const F = floorTop + 0.12; // levelled snow floor (matches railJamFloorY)
  const Y = (z: number) => F + railJamProfileY(z);
  const footingAt = (x: number, z: number) => g(x, z) - 0.9;

  // Sample points along Z (dense through curves).
  const zs: number[] = [];
  for (let z = C.deckFrontZ; z < C.corralEndZ - 1e-6; z += 0.5) zs.push(+z.toFixed(3));
  for (const k of [C.troughEndZ, C.kickerLipZ, C.landingStartZ, C.landingStartZ + C.landingCrestLen, -19, 20.5, 23, C.corralEndZ]) zs.push(k);
  zs.sort((a, b) => a - b);
  const uniq = zs.filter((z, i) => i === 0 || z - zs[i - 1]! > 0.05);

  // ------------------------------------------------------------ 1. RUN SURFACE
  const scaffoldEnd = -19;
  for (let i = 0; i + 1 < uniq.length; i++) {
    const z0 = uniq[i]!, z1 = uniq[i + 1]!;
    if (z0 >= C.kickerLipZ && z1 <= C.landingStartZ) continue; // the gap is handled separately
    const zm = (z0 + z1) / 2;
    const y0 = Y(z0 + 1e-4), y1 = Y(z1 - 1e-4);
    const w0 = halfWidth(z0 + 1e-4), w1 = halfWidth(z1 - 1e-4);
    kit.poly([[-w0, y0, z0], [-w1, y1, z1], [w1, y1, z1], [w0, y0, z0]], SNOW, UP);
    if (zm < scaffoldEnd) {
      // In-run on scaffolding: plywood deck underside + maroon fascia boards with a snow lip.
      const t = 0.38;
      kit.poly([[-w0, y0 - t, z0], [w0, y0 - t, z0], [w1, y1 - t, z1], [-w1, y1 - t, z1]], PLYWOOD, [0, -1, 0]);
      for (const s of [-1, 1] as const) {
        kit.poly([[s * w0, y0 - t, z0], [s * w1, y1 - t, z1], [s * w1, y1 + 0.22, z1], [s * w0, y0 + 0.22, z0]], MAROON, [s, 0, 0]);
        kit.poly([[s * (w0 - 0.25), y0, z0], [s * (w1 - 0.25), y1, z1], [s * w1, y1 + 0.22, z1], [s * w0, y0 + 0.22, z0]], SNOW_PACK, UP);
      }
    } else {
      // Solid packed snow mass down to the ground.
      for (const s of [-1, 1] as const) {
        kit.poly([[s * w0, footingAt(s * w0, z0) + 0.4, z0], [s * w1, footingAt(s * w1, z1) + 0.4, z1], [s * w1, y1, z1], [s * w0, y0, z0]], SNOW_PACK, [s, 0, 0]);
      }
    }
  }
  // Snow mass face where the scaffolded in-run meets the solid lower in-run.
  {
    const w = halfWidth(scaffoldEnd + 1e-4), y = Y(scaffoldEnd);
    kit.poly([[-w, g(0, scaffoldEnd) - 0.3, scaffoldEnd], [w, g(0, scaffoldEnd) - 0.3, scaffoldEnd], [w, y - 0.38, scaffoldEnd], [-w, y - 0.38, scaffoldEnd]], SNOW_SHADE, [0, 0, -1]);
  }
  // Kicker lip face (packed, slightly raked) and landing take-off face, with hay-bale cores.
  {
    const w = C.kickerHalfWidth, ly = F + C.kickerLipY, gy = F + RAIL_JAM_GAP_Y;
    kit.poly([[-w, gy, C.kickerLipZ + 0.45], [w, gy, C.kickerLipZ + 0.45], [w, ly, C.kickerLipZ], [-w, ly, C.kickerLipZ]], SNOW_SHADE, [0, 0.15, 1]);
    const lw = C.landingHalfWidth, cy = F + C.landingCrestY;
    kit.poly([[lw, gy, C.landingStartZ - 0.35], [-lw, gy, C.landingStartZ - 0.35], [-lw, cy, C.landingStartZ], [lw, cy, C.landingStartZ]], SNOW_SHADE, [0, 0.1, -1]);
    for (const [bx, bz] of [[-2.4, C.landingStartZ - 0.95], [-0.8, C.landingStartZ - 0.95], [0.8, C.landingStartZ - 0.95], [2.4, C.landingStartZ - 0.95]] as const) {
      kit.box([bx - 0.72, gy - 0.05, bz - 0.45], [bx + 0.72, gy + 0.62, bz + 0.45], HAY, { top: SNOW });
    }
    // Groomed gap floor between the kicker and the landing.
    kit.poly([[-5.2, gy, C.kickerLipZ], [-5.2, gy, C.landingStartZ], [5.2, gy, C.landingStartZ], [5.2, gy, C.kickerLipZ]], SNOW, UP);
  }
  // Finish corral tongue: feathered snow edge back down into the lawn past the corral.
  {
    const ry = F + RAIL_JAM_RUNOUT_Y;
    const xs = [-7.5, -5, -2.5, 0, 2.5, 5, 7.5];
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i]!, b = xs[i + 1]!;
      const za = C.corralEndZ + 1.0 + wobble(a, 4.2) * 0.5, zb = C.corralEndZ + 1.0 + wobble(b, 4.2) * 0.5;
      kit.poly([[a, ry, C.corralEndZ], [a, g(a, za) - 0.05, za], [b, g(b, zb) - 0.05, zb], [b, ry, C.corralEndZ]], SNOW, UP);
    }
  }

  // ------------------------------------------------------------ 2. DRIFTED SNOW BERMS
  // Heightfield ribbons 6-10 m wide on both sides with irregular outer edges & mounds.
  const bermZ0 = scaffoldEnd + 0.5, bermZ1 = C.corralEndZ;
  // Rows every ~1.25 m plus both sides of each width step so the snow meets the run without lawn gaps.
  const bermRows: number[] = [];
  for (let z = bermZ0; z < bermZ1; z += 1.25) bermRows.push(z);
  for (const k of [C.troughEndZ, C.kickerLipZ - 0.02, C.kickerLipZ + 0.02, C.landingStartZ - 0.02, C.landingStartZ + 0.02, 16, 20.5, 23, bermZ1]) bermRows.push(k);
  bermRows.sort((a, b) => a - b);
  for (let i = bermRows.length - 1; i > 0; i--) if (bermRows[i]! - bermRows[i - 1]! < 0.01) bermRows.splice(i, 1);
  const cols = 7;
  /** East berms stop 2 m short of the basketball-court fence; the west side drifts out further. */
  const bermWidth = (s: number, z: number) => s > 0
    ? Math.min(EAST_LIMIT - halfWidth(z), 6.0 + 1.4 * wobble(z, 1.7))
    : Math.min(9.8, 7.6 + 1.8 * wobble(z, 5.3));
  const bermAt = (s: number, z: number, u: number) => {
    const x = s * (halfWidth(z) + u * bermWidth(s, z));
    const edge = F + bermEdgeHeight(z);
    const groundY = g(x, z) - 0.06;
    const k = u * u * (3 - 2 * u);
    const mound = Math.max(0, Math.sin(u * Math.PI) * (0.35 + 0.3 * wobble(z * 1.3, s * 3.1)));
    // Never thinner than a packed blanket over the lawn (fades out only at the feathered rim),
    // so rising ground like the court embankment stays buried under snow.
    const blanket = groundY + 0.3 * (1 - k);
    return Math.max(blanket, edge + (groundY - edge) * k + mound);
  };
  const bermY = (s: number, z: number, u: number) => ({ x: s * (halfWidth(z) + u * bermWidth(s, z)), y: bermAt(s, z, u) });
  /** Snow surface height beside the run at local (x, z) (berm or plain ground outside it). */
  const snowSideY = (x: number, z: number) => {
    const s = x < 0 ? -1 : 1;
    const u = (Math.abs(x) - halfWidth(z)) / bermWidth(s, z);
    if (z < bermZ0 || z > bermZ1 || u < 0 || u > 1) return g(x, z);
    return bermAt(s, z, u);
  };
  for (const s of [-1, 1] as const) {
    for (let r = 0; r + 1 < bermRows.length; r++) {
      const z0 = bermRows[r]!, z1 = bermRows[r + 1]!;
      for (let c = 0; c < cols; c++) {
        const u0 = c / cols, u1 = (c + 1) / cols;
        const a = bermY(s, z0, u0), b = bermY(s, z0, u1), cc = bermY(s, z1, u1), d = bermY(s, z1, u0);
        const pa: V3 = [a.x, a.y, z0], pb: V3 = [b.x, b.y, z0], pc: V3 = [cc.x, cc.y, z1], pd: V3 = [d.x, d.y, z1];
        kit.poly([pa, pb, pc], SNOW, UP);
        kit.poly([pa, pc, pd], SNOW, UP);
      }
      // Where the berm edge stands above the run beside it (gap floor, run-out), close the step
      // with an inward packed-snow face so the lawn never shows through.
      const runTop = (z: number) => (z > C.kickerLipZ && z < C.landingStartZ ? F + RAIL_JAM_GAP_Y : Y(z));
      const e0 = bermY(s, z0, 0), e1 = bermY(s, z1, 0);
      const r0 = runTop(z0 + (z0 === C.kickerLipZ + 0.02 ? 0 : 1e-3)), r1 = runTop(z1 - 1e-3);
      if (e0.y > r0 + 0.01 || e1.y > r1 + 0.01) {
        kit.poly([[e0.x, Math.min(r0, e0.y) - 0.05, z0], [e1.x, Math.min(r1, e1.y) - 0.05, z1], [e1.x, e1.y, z1], [e0.x, e0.y, z0]], SNOW_PACK, [-s, 0, 0]);
      }
    }
  }

  // ------------------------------------------------------------ 3. SCAFFOLD DROP-IN TOWER
  const deckY = F + C.dropInY;
  const tw = C.towerHalfWidth;
  const tz0 = C.towerBackZ, tz1 = C.deckFrontZ;
  kit.box([-tw, deckY - 0.28, tz0], [tw, deckY, tz1], PLYWOOD, { top: SNOW_PACK, skip: [] });
  kit.solidBox(-tw - 0.35, tz0 - 0.6, tw + 0.35, tz1 + 0.2);
  const legXs = [-tw + 0.1, tw - 0.1];
  const legZs = [tz0 + 0.15, (tz0 + tz1) / 2, tz1 - 0.15];
  for (const lx of legXs) for (const lz of legZs) {
    const foot = footingAt(lx, lz);
    kit.beam([lx, foot, lz], [lx, deckY - 0.28, lz], 0.09, GALV);
    kit.box([lx - 0.3, g(lx, lz) - 0.02, lz - 0.14], [lx + 0.3, g(lx, lz) + 0.06, lz + 0.14], TIMBER);
  }
  // Multi-tier ledgers + cross-bracing on all four faces.
  for (let y = F + 1.0; y < deckY - 0.6; y += 2.05) {
    for (const lx of legXs) kit.beam([lx, y, tz0 + 0.15], [lx, y, tz1 - 0.15], 0.06, GALV);
    for (const lz of [tz0 + 0.15, tz1 - 0.15]) kit.beam([legXs[0]!, y, lz], [legXs[1]!, y, lz], 0.06, GALV);
    const y1 = Math.min(deckY - 0.4, y + 2.05);
    for (const lx of legXs) kit.beam([lx, y, tz0 + 0.15], [lx, y1, tz1 - 0.15], 0.05, GALV);
    kit.beam([legXs[0]!, y, tz0 + 0.15], [legXs[1]!, y1, tz0 + 0.15], 0.05, GALV);
    kit.beam([legXs[1]!, y, tz0 + 0.15], [legXs[0]!, y1, tz0 + 0.15], 0.05, GALV);
  }
  // Deck guardrails (back + sides), toe boards, and a wooden start gate at the drop.
  for (const [a, b] of [[[-tw, tz0], [tw, tz0]], [[-tw, tz0], [-tw, tz1]], [[tw, tz0], [tw, tz1]]] as const) {
    for (const h of [0.55, 1.08]) kit.beam([a[0], deckY + h, a[1]], [b[0], deckY + h, b[1]], 0.05, GALV);
    kit.wall(a[0], a[1], b[0], b[1], deckY, deckY + 0.18, TIMBER);
    kit.wall(b[0], b[1], a[0], a[1], deckY, deckY + 0.18, TIMBER);
  }
  for (const [px, pz] of [[-tw, tz0], [tw, tz0], [-tw, tz1], [tw, tz1], [0, tz0]] as const) {
    kit.beam([px, deckY, pz], [px, deckY + 1.1, pz], 0.06, GALV);
  }
  for (const s of [-1, 1] as const) {
    kit.box([s * 1.45 - 0.08, deckY, tz1 - 0.1], [s * 1.45 + 0.08, deckY + 1.45, tz1 + 0.06], TIMBER);
  }
  kit.box([-1.53, deckY + 1.45, tz1 - 0.1], [1.53, deckY + 1.62, tz1 + 0.06], TIMBER);
  kit.decal('umsbcBanner', [0, deckY + 1.535, tz1 + 0.06], [0, 0, 1], 2.9, 0.32);
  kit.beam([1.4, deckY + 0.7, tz1 - 0.04], [1.4, deckY + 2.35, tz1 - 0.04], 0.07, MAROON); // raised gate arm
  // Tall UMSBC banners draped down both side faces of the tower scaffold.
  for (const s of [-1, 1] as const) {
    kit.box([s * (tw + 0.02) - 0.01, deckY - 5.6, tz0 + 0.5], [s * (tw + 0.02) + 0.01, deckY - 0.4, tz1 - 0.5], MAROON);
    kit.decal('umsbcSideBanner', [s * (tw + 0.04), deckY - 3.0, (tz0 + tz1) / 2], [s, 0, 0], 1.55, 4.6);
  }
  // Rear access ladder (rungs thin enough that they are never standable).
  for (const s of [-1, 1] as const) kit.beam([s * 0.28, g(s * 0.28, tz0 - 0.32) - 0.2, tz0 - 0.32], [s * 0.28, deckY + 1.1, tz0 - 0.32], 0.05, GALV);
  for (let y = g(0, tz0) + 0.3; y < deckY; y += 0.32) kit.beam([-0.28, y, tz0 - 0.32], [0.28, y, tz0 - 0.32], 0.03, GALV);
  // Snow-piled hay bales & pads round the tower base (kept off the campus footpath).
  for (const [bx, bz, rot] of [[-tw - 0.9, tz0 + 0.4, 0], [-tw - 0.9, tz0 + 1.9, 0], [tw + 0.9, tz0 + 0.4, 0], [tw + 0.9, tz0 + 1.9, 0], [-1.8, tz0 - 1.2, 1], [1.8, tz0 - 1.2, 1]] as const) {
    const gy = g(bx, bz);
    const [hx, hz] = rot ? [0.75, 0.45] : [0.45, 0.75];
    kit.box([bx - hx, gy - 0.3, bz - hz], [bx + hx, gy + 0.62, bz + hz], HAY, { top: SNOW });
    kit.pyramid(bx, bz, hx * 2.1, hz * 2.1, gy + 0.62, gy + 0.86, SNOW);
  }
  for (const [mx, mz, r] of [[-tw - 0.4, tz1 + 0.2, 1.3], [tw + 0.4, tz1 + 0.2, 1.3], [-tw - 1.4, tz0 - 0.4, 1.1]] as const) {
    const gy = g(mx, mz);
    kit.pyramid(mx, mz, r * 2, r * 2, gy - 0.2, gy + 0.7, SNOW_PACK, [mx + 0.2, gy + 0.7, mz - 0.1]);
  }

  // ------------------------------------------------------------ 4. IN-RUN SCAFFOLDING
  const inLegX = C.inRunHalfWidth - 0.25;
  const inLegZs = [-27.2, -24.8, -22.4, -20.0];
  for (const lz of inLegZs) {
    const top = Y(lz) - 0.38;
    for (const s of [-1, 1] as const) {
      const lx = s * inLegX;
      kit.beam([lx, footingAt(lx, lz), lz], [lx, top, lz], 0.09, GALV);
      kit.box([lx - 0.25, g(lx, lz) - 0.02, lz - 0.12], [lx + 0.25, g(lx, lz) + 0.05, lz + 0.12], TIMBER);
    }
    kit.beam([-inLegX, top - 0.08, lz], [inLegX, top - 0.08, lz], 0.07, GALV);
  }
  for (let i = 0; i + 1 < inLegZs.length; i++) {
    const za = inLegZs[i]!, zb = inLegZs[i + 1]!;
    for (const s of [-1, 1] as const) {
      const lx = s * inLegX;
      kit.beam([lx, Y(za) - 0.5, za], [lx, Y(zb) - 0.5, zb], 0.06, GALV);
      kit.beam([lx, g(lx, za) + 2.4, za], [lx, Y(zb) - 0.6, zb], 0.05, GALV);
    }
  }
  kit.beam([-inLegX, Y(tz1) - 0.5, tz1 - 0.15], [-inLegX, Y(inLegZs[0]!) - 0.5, inLegZs[0]!], 0.06, GALV);
  kit.beam([inLegX, Y(tz1) - 0.5, tz1 - 0.15], [inLegX, Y(inLegZs[0]!) - 0.5, inLegZs[0]!], 0.06, GALV);
  // UMSBC banner hung along the east in-run scaffold over the footpath crossing.
  kit.decal('umsbcBanner', [inLegX + 0.06, Y(-23.6) - 1.3, -23.6], [1, 0, 0], 4.6, 0.55);
  kit.decal('umsbcBanner', [-inLegX - 0.06, Y(-23.6) - 1.3, -23.6], [-1, 0, 0], 4.6, 0.55);
  // Riders only reach the run via the organizer: the lower in-run, trough and kicker are fenced off.
  kit.solidBox(-halfWidth(-12) - 0.35, scaffoldEnd, halfWidth(-12) + 0.35, C.kickerLipZ + 0.45);

  // ------------------------------------------------------------ 5. THE RAIL
  const railTop = (z: number) => F + (railJamRailY(z) ?? C.railFlatY);
  const ra: V3 = [0, railTop(C.railStartZ), C.railStartZ];
  const rb: V3 = [0, railTop(C.railBendZ), C.railBendZ];
  const rc: V3 = [0, railTop(C.railEndZ), C.railEndZ];
  const tube = 0.1;
  kit.beam([0, ra[1] - tube / 2, ra[2]], [0, rb[1] - tube / 2, rb[2]], tube, RAIL_MAROON);
  kit.beam([0, rb[1] - tube / 2, rb[2]], [0, rc[1] - tube / 2, rc[2]], tube, RAIL_MAROON);
  kit.box([-0.07, ra[1] - 0.12, ra[2] - 0.08], [0.07, ra[1] + 0.02, ra[2] + 0.04], NAVY);
  kit.box([-0.07, rc[1] - 0.12, rc[2] - 0.04], [0.07, rc[1] + 0.02, rc[2] + 0.08], NAVY);
  kit.rail(ra, rb, 'rail', 'UMass Rail Jam Rail');
  kit.rail(rb, rc, 'rail', 'UMass Rail Jam Rail');
  for (const sz of [C.railStartZ + 0.5, C.railBendZ, (C.railBendZ + C.railEndZ) / 2, C.railEndZ - 0.4]) {
    const top = railTop(sz) - tube;
    const base = Y(sz);
    kit.box([-0.08, base - 0.6, sz - 0.08], [0.08, top, sz + 0.08], DARK);
    kit.box([-0.45, base - 0.4, sz - 0.3], [0.45, base - 0.02, sz + 0.3], TIMBER);
    kit.pyramid(0, sz, 1.1, 0.8, base - 0.05, base + 0.22, SNOW_PACK); // snow heaped over the stanchion foot
  }

  // ------------------------------------------------------------ 6. TRUSS + BANNER FINISH ARCH
  const az = C.archZ, ay = F + RAIL_JAM_RUNOUT_Y;
  const truss = (a: V3, b: V3, size: number) => {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...d);
    const vertical = Math.abs(d[1]) / len > 0.7;
    const o1: V3 = vertical ? [size / 2, 0, 0] : [0, size / 2, 0];
    const o2: V3 = vertical ? [0, 0, size / 2] : [0, 0, size / 2];
    const corner = (p: V3, s1: number, s2: number): V3 => [p[0] + o1[0] * s1 + o2[0] * s2, p[1] + o1[1] * s1 + o2[1] * s2, p[2] + o1[2] * s1 + o2[2] * s2];
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    for (const [s1, s2] of cs) kit.beam(corner(a, s1, s2), corner(b, s1, s2), 0.05, ALU);
    const n = Math.max(2, Math.round(len / 0.55));
    const at = (t: number): V3 => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
    for (let i = 0; i < n; i++) {
      const p = at(i / n), q = at((i + 1) / n);
      for (const f of [0, 2]) {
        const [s1, s2] = cs[f]!, [t1, t2] = cs[(f + 1) % 4]!;
        kit.beam(i % 2 ? corner(p, s1, s2) : corner(p, t1, t2), i % 2 ? corner(q, t1, t2) : corner(q, s1, s2), 0.028, ALU);
      }
    }
  };
  const ux = 5.2, uh = 5.0;
  for (const s of [-1, 1] as const) {
    truss([s * ux, ay - 0.3, az], [s * ux, ay + uh, az], 0.4);
    kit.box([s * ux - 0.45, ay - 0.05, az - 0.45], [s * ux + 0.45, ay + 0.18, az + 0.45], DARK);
    kit.box([s * ux - 0.35, ay + 0.18, az - 0.35], [s * ux + 0.35, ay + 0.75, az + 0.35], SNOW_PACK); // sandbag ballast under snow
    for (const n of [1, -1] as const) kit.decal('umsbcSideBanner', [s * ux, ay + 2.6, az + n * 0.22], [0, 0, n], 0.62, 1.82);
  }
  // Angled "arched" banner frame: two raked truss rafters meeting a flat header.
  const hy = ay + uh;
  truss([-ux, hy, az], [-2.2, hy + 1.0, az], 0.36);
  truss([2.2, hy + 1.0, az], [ux, hy, az], 0.36);
  truss([-2.2, hy + 1.0, az], [2.2, hy + 1.0, az], 0.36);
  kit.box([-4.7, hy - 0.95, az - 0.03], [4.7, hy + 0.55, az + 0.03], MAROON);
  kit.poly([[-4.7, hy + 0.55, az + 0.035], [4.7, hy + 0.55, az + 0.035], [2.0, hy + 0.95, az + 0.035], [-2.0, hy + 0.95, az + 0.035]], NAVY, [0, 0, 1]);
  kit.poly([[4.7, hy + 0.55, az - 0.035], [-4.7, hy + 0.55, az - 0.035], [-2.0, hy + 0.95, az - 0.035], [2.0, hy + 0.95, az - 0.035]], NAVY, [0, 0, -1]);
  kit.decal('umassRailJamBanner', [0, hy - 0.2, az + 0.03], [0, 0, 1], 9.2, 1.5);
  kit.decal('umassRailJamBanner', [0, hy - 0.2, az - 0.03], [0, 0, -1], 9.2, 1.5);

  // ------------------------------------------------------------ 7. EVENT DRESSING
  // Orange mesh snow fencing on stakes, both sides of the hill (on the berms) and round the corral.
  const fenceLine = (pts: [number, number, number][]) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0, z0] = pts[i]!, [x1, y1, z1] = pts[i + 1]!;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, cy = Math.min(y0, y1);
      const len = Math.hypot(x1 - x0, z1 - z0);
      const nx = (z1 - z0) / len, nz = -(x1 - x0) / len;
      for (const n of [1, -1]) kit.decal('snowFence', [cx, cy + 0.58, cz], [n * nx, 0, n * nz], len, 1.0);
    }
    for (const [x, y, z] of pts) kit.beam([x, y - 0.35, z], [x, y + 1.2, z], 0.045, DARK);
  };
  for (const s of [-1, 1] as const) {
    const pts: [number, number, number][] = [];
    for (let z = -16.5; z <= 21.5; z += 2.5) {
      const x = s * (halfWidth(z) + 1.4);
      pts.push([x, snowSideY(x, z) - 0.04, z]);
    }
    fenceLine(pts);
    fenceLine([[s * 7.4, ay, 22.4], [s * 7.4, ay, 26.0], [s * 7.4, ay, 29.6], [s * 7.4, ay, C.corralEndZ - 0.3]]);
  }

  // Portable stadium work-light towers aimed at the kicker, landing and rail.
  const lightTower = (x: number, z: number, aim: number) => {
    const gy = snowSideY(x, z);
    kit.at(x, 0, z, aim, () => {
      kit.box([-0.95, gy + 0.25, -0.55], [0.95, gy + 0.95, 0.55], TRAILER, { top: TRAILER });
      kit.box([-0.75, gy - 0.3, -0.6], [-0.55, gy + 0.32, 0.6], DARK);
      kit.box([0.55, gy - 0.3, -0.6], [0.75, gy + 0.32, 0.6], DARK);
      for (const s of [-1, 1]) kit.beam([s * 0.9, gy + 0.4, 0], [s * 2.0, gy - 0.1, 0], 0.08, DARK);
      kit.beam([0, gy + 0.95, 0], [0, gy + 7.6, 0], 0.16, GALV);
      kit.box([-1.3, gy + 7.45, -0.08], [1.3, gy + 7.6, 0.08], GALV);
      for (const lx of [-1.0, -0.33, 0.33, 1.0]) for (const ly of [7.85, 7.2]) {
        kit.box([lx - 0.28, gy + ly - 0.22, -0.1], [lx + 0.28, gy + ly + 0.22, 0.12], DARK);
        kit.box([lx - 0.23, gy + ly - 0.18, 0.12], [lx + 0.23, gy + ly + 0.18, 0.14], LAMP);
      }
    });
  };
  lightTower(-14.6, -7.5, Math.PI / 2 + 0.35);
  lightTower(10.2, 1.0, -Math.PI / 2 - 0.15);
  lightTower(-14.8, 16.5, Math.PI / 2 - 0.25);
  lightTower(9.9, -14.5, -Math.PI / 2 + 0.45);

  // Student DJ booth: folding table, laptop + mixer, stacked PA speakers on tripods.
  {
    const dx = -6.2, dz = 24.6, ty = ay + 0.76;
    kit.box([dx - 0.4, ty - 0.04, dz - 0.95], [dx + 0.4, ty, dz + 0.95], { surface: 'plain', color: 0xe9e7e2 });
    for (const [lx, lz] of [[-0.35, -0.9], [0.35, -0.9], [-0.35, 0.9], [0.35, 0.9]] as const) kit.beam([dx + lx, ay, dz + lz], [dx + lx, ty - 0.04, dz + lz], 0.03, DARK);
    kit.box([dx - 0.22, ty, dz - 0.55], [dx + 0.18, ty + 0.06, dz - 0.05], DARK); // mixer
    kit.box([dx - 0.15, ty, dz + 0.1], [dx + 0.15, ty + 0.02, dz + 0.5], { surface: 'plain', color: 0xb8bcc2 });
    kit.poly([[dx - 0.15, ty + 0.02, dz + 0.1], [dx - 0.15, ty + 0.02, dz + 0.5], [dx - 0.3, ty + 0.27, dz + 0.5], [dx - 0.3, ty + 0.27, dz + 0.1]], SCREEN, [1, 0.5, 0]);
    for (const sz of [dz - 2.2, dz + 2.1]) {
      for (const [lx, lz] of [[0.45, 0], [-0.25, 0.4], [-0.25, -0.4]] as const) kit.beam([dx + lx, ay, sz + lz], [dx, ay + 1.1, sz], 0.035, DARK);
      kit.beam([dx, ay + 1.0, sz], [dx, ay + 1.75, sz], 0.045, DARK);
      kit.box([dx - 0.28, ay + 1.75, sz - 0.24], [dx + 0.28, ay + 2.55, sz + 0.24], DARK);
      kit.box([dx - 0.24, ay + 2.55, sz - 0.2], [dx + 0.24, ay + 3.05, sz + 0.2], DARK);
      kit.box([dx + 0.28, ay + 1.95, sz - 0.12], [dx + 0.29, ay + 2.2, sz + 0.12], { surface: 'plain', color: 0x4a4e55 });
    }
    kit.box([dx - 0.3, ay, dz + 1.05], [dx + 0.3, ay + 0.42, dz + 1.5], { surface: 'plain', color: 0x2c5a8a }); // gear crate
  }

  // UMSBC feather flags.
  const flag = (x: number, z: number, y: number, face: number) => {
    kit.beam([x, y - 0.4, z], [x, y + 3.4, z], 0.04, DARK);
    kit.at(x, 0, z, face, () => {
      kit.poly([[0.02, y + 0.6, 0], [0.62, y + 0.75, 0], [0.7, y + 2.9, 0], [0.02, y + 3.35, 0]], MAROON, [0, 0, 1]);
      kit.poly([[0.02, y + 0.6, 0], [0.02, y + 3.35, 0], [0.7, y + 2.9, 0], [0.62, y + 0.75, 0]], MAROON, [0, 0, -1]);
      for (const n of [1, -1]) kit.decal('flagUmsbc', [0.36, y + 1.95, 0], [0, 0, n], 0.62, 2.3);
    });
  };
  flag(-7.0, C.corralEndZ - 0.6, ay, 0.4);
  flag(7.0, C.corralEndZ - 0.6, ay, -0.4);
  flag(-tw - 2.2, tz1 + 1.6, g(-tw - 2.2, tz1 + 1.6), 0.9);
  flag(tw + 2.2, tz0 + 0.3, g(tw + 2.2, tz0 + 0.3), -0.9);
};

export default build;
