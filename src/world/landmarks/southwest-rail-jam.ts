import {
  RAIL_JAM_COURSE as C,
  RAIL_JAM_GAP_Y,
  RAIL_JAM_RUNOUT_Y,
  railJamFloorLine,
  railJamProfileY,
  railJamRailY,
  railJamToLocal,
} from '../../player/rail-jam-course';
import type { LandmarkBuilder, Paint, V3 } from './kit';

/**
 * Southwest Beach "UMASS RAIL JAM" — a student-run UMass Ski & Board Club event
 * on the lawn running East -> West from the Southwest basketball courts toward
 * the west parking lot.
 *
 * Local frame = RAIL_JAM_COURSE (anchor & yaw = -pi/2 shared with the scripted runner):
 * +Z runs West (-X world) from the 9.2 m galvanized scaffold drop-in tower on the
 * east, down a ~30 degree in-run carried on scaffolding, over a 3.5 m sculpted
 * kicker and 12 m gap onto a 3.6 m landing, then down a single 13 m maroon
 * down-flat rail and out under the truss + banner finish arch on the west.
 * Trucked-in snow drifts gently 7-11 m into the grass on both sides.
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

const smooth01 = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Course top half-width at local z (smoothly flared into the finish corral). */
function halfWidth(z: number): number {
  if (z < -19) return C.inRunHalfWidth;
  if (z < C.troughEndZ) return C.inRunHalfWidth + smooth01((z + 19) / (C.troughEndZ + 19)) * 0.6;
  if (z <= C.kickerLipZ) return 3.4 - smooth01((z - C.troughEndZ) / (C.kickerLipZ - C.troughEndZ)) * (3.4 - C.kickerHalfWidth);
  if (z < C.landingStartZ) return C.kickerHalfWidth + smooth01((z - C.kickerLipZ) / (C.landingStartZ - C.kickerLipZ)) * (C.landingHalfWidth - C.kickerHalfWidth);
  if (z < 16) return C.landingHalfWidth;
  if (z < 21.5) return C.landingHalfWidth + smooth01((z - 16) / 5.5) * (7.5 - C.landingHalfWidth);
  return 7.5;
}

/** Smooth deterministic wobble for organic snow edges. */
function wobble(z: number, seed: number) {
  return Math.sin(z * 0.37 + seed) * 0.55 + Math.sin(z * 0.93 + seed * 2.1) * 0.3 + Math.sin(z * 2.3 + seed * 0.7) * 0.15;
}

/**
 * Smooth C1 snow shoulder height (above floor F(z)) right beside the run edge:
 * stays flush/gently rounded along the kicker, dips smoothly across the gap,
 * rises organically into the landing shoulder, and settles into the run-out.
 */
function bermEdgeHeight(z: number): number {
  const p = railJamProfileY(z);
  if (z <= -19) return Math.max(0.15, railJamProfileY(-19) * 0.65 * smooth01((z + 21.5) / 2.5));
  if (z < C.kickerLipZ) {
    const t = smooth01((z + 19) / (C.kickerLipZ + 19));
    return Math.max(0.25, Math.min(2.05, p * 0.68) * (0.65 + 0.35 * t));
  }
  if (z < C.landingStartZ) {
    const t = (z - C.kickerLipZ) / (C.landingStartZ - C.kickerLipZ);
    const kickH = 1.95;
    const landH = 2.05;
    const dip = -0.85 * Math.sin(t * Math.PI);
    return kickH + (landH - kickH) * smooth01(t) + dip;
  }
  if (z < 20.5) {
    const t = smooth01((z - C.landingStartZ) / (20.5 - C.landingStartZ));
    const peak = 2.05;
    const end = RAIL_JAM_RUNOUT_Y + 0.04;
    return Math.max(end, peak + (end - peak) * t);
  }
  return RAIL_JAM_RUNOUT_Y + 0.04;
}

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;
  const line = railJamFloorLine((wx, wz) => g(...railJamToLocal(wx, wz)));
  const F = (z: number) => line.floorA + line.slope * (z - line.baseZ);
  const Y = (z: number) => F(z) + railJamProfileY(z);
  const footingAt = (x: number, z: number) => g(x, z) - 0.9;

  // Sample points along Z (dense through curves).
  const zs: number[] = [];
  for (let z = C.deckFrontZ; z < C.corralEndZ - 1e-6; z += 0.5) zs.push(+z.toFixed(3));
  for (const k of [C.troughEndZ, C.kickerLipZ, C.landingStartZ, C.landingStartZ + C.landingCrestLen, -19, 21.5, C.corralEndZ]) zs.push(k);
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
      // Gentle packed-snow shoulder sealing only the small groomed lip above the berm (no vertical bunker walls).
      const b0 = F(z0) + bermEdgeHeight(z0), b1 = F(z1) + bermEdgeHeight(z1);
      for (const s of [-1, 1] as const) {
        if (y0 > b0 - 0.05 || y1 > b1 - 0.05) {
          kit.poly([[s * w0, Math.min(b0, y0) - 0.12, z0], [s * w1, Math.min(b1, y1) - 0.12, z1], [s * w1, y1, z1], [s * w0, y0, z0]], SNOW_PACK, [s, 0.3, 0]);
        }
      }
    }
  }
  // Sloped snow transition where the scaffolded in-run meets the natural snow bank.
  {
    const w = halfWidth(scaffoldEnd + 1e-4), y = Y(scaffoldEnd);
    const zBack = scaffoldEnd - 2.4;
    kit.poly([[-w, g(-w, zBack) - 0.05, zBack], [w, g(w, zBack) - 0.05, zBack], [w, y - 0.38, scaffoldEnd], [-w, y - 0.38, scaffoldEnd]], SNOW_SHADE, [0, 0.4, -1]);
  }
  // Kicker lip face (packed, raked) and sculpted landing front slope, with hay-bale cores at the base.
  {
    const w = C.kickerHalfWidth, ly = F(C.kickerLipZ) + C.kickerLipY, gyKick = F(C.kickerLipZ) + RAIL_JAM_GAP_Y;
    kit.poly([[-w, gyKick, C.kickerLipZ + 0.75], [w, gyKick, C.kickerLipZ + 0.75], [w, ly, C.kickerLipZ], [-w, ly, C.kickerLipZ]], SNOW_SHADE, [0, 0.25, 1]);
    const lw = C.landingHalfWidth, cy = F(C.landingStartZ) + C.landingCrestY, gyLand = F(C.landingStartZ) + RAIL_JAM_GAP_Y;
    // Raked snow front slope (~1.4 m run) so the landing reads like sculpted snow rather than a boxy concrete step.
    kit.poly([[lw, gyLand, C.landingStartZ - 1.4], [-lw, gyLand, C.landingStartZ - 1.4], [-lw, cy, C.landingStartZ], [lw, cy, C.landingStartZ]], SNOW_SHADE, [0, 0.35, -1]);
    for (const [bx, bz] of [[-2.4, C.landingStartZ - 1.85], [-0.8, C.landingStartZ - 1.85], [0.8, C.landingStartZ - 1.85], [2.4, C.landingStartZ - 1.85]] as const) {
      kit.box([bx - 0.72, gyLand - 0.05, bz - 0.45], [bx + 0.72, gyLand + 0.62, bz + 0.45], HAY, { top: SNOW });
    }
    // Groomed gap floor sloping gently with the hill between the kicker and the landing.
    kit.poly([[-5.2, gyKick, C.kickerLipZ], [-5.2, gyLand, C.landingStartZ], [5.2, gyLand, C.landingStartZ], [5.2, gyKick, C.kickerLipZ]], SNOW, UP);
  }
  // Finish corral tongue: feathered snow edge back down into the lawn past the corral.
  {
    const ry = F(C.corralEndZ) + RAIL_JAM_RUNOUT_Y;
    const xs = [-7.5, -5, -2.5, 0, 2.5, 5, 7.5];
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i]!, b = xs[i + 1]!;
      const za = C.corralEndZ + 2.4 + wobble(a, 4.2) * 0.7, zb = C.corralEndZ + 2.4 + wobble(b, 4.2) * 0.7;
      kit.poly([[a, ry, C.corralEndZ], [a, g(a, za) - 0.05, za], [b, g(b, zb) - 0.05, zb], [b, ry, C.corralEndZ]], SNOW, UP);
    }
  }

  // ------------------------------------------------------------ 2. DRIFTED SNOW BERMS
  // Organic heightfield ribbons 7-11 m wide on both sides, feathering smoothly to g(x, z) - 0.05.
  const bermZ0 = -21.0, bermZ1 = C.corralEndZ;
  const bermRows: number[] = [];
  for (let z = bermZ0; z < bermZ1; z += 1.25) bermRows.push(z);
  for (const k of [-19, C.troughEndZ, C.kickerLipZ, C.landingStartZ, C.landingStartZ + C.landingCrestLen, 16, 21.5, bermZ1]) bermRows.push(k);
  bermRows.sort((a, b) => a - b);
  for (let i = bermRows.length - 1; i > 0; i--) if (bermRows[i]! - bermRows[i - 1]! < 0.05) bermRows.splice(i, 1);
  const cols = 8;
  const bermWidth = (s: number, z: number) => {
    const taper = smooth01((z - bermZ0) / 3.0);
    const base = 8.4 + 1.6 * wobble(z, s > 0 ? 1.7 : 5.3);
    return Math.max(6.8, Math.min(10.8, base)) * (0.45 + 0.55 * taper);
  };
  const bermAt = (s: number, z: number, u: number) => {
    const x = s * (halfWidth(z) + u * bermWidth(s, z));
    const edge = F(z) + bermEdgeHeight(z);
    const groundY = g(x, z) - 0.05;
    const k = u * u * (3 - 2 * u);
    const falloff = Math.pow(1 - k, 1.35);
    const mound = Math.sin(u * Math.PI) * (0.18 + 0.16 * wobble(z * 1.1, s * 3.1));
    const h = groundY + (edge - groundY) * falloff + mound * (1 - u);
    return Math.max(groundY + 0.06 * (1 - k), h);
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
      // Close the inward face along the gap floor / run-out only where the berm rises softly above the run.
      const runTop = (z: number) => (z > C.kickerLipZ && z < C.landingStartZ ? F(z) + RAIL_JAM_GAP_Y : Y(z));
      const e0 = bermY(s, z0, 0), e1 = bermY(s, z1, 0);
      const r0 = runTop(z0 + 1e-3), r1 = runTop(z1 - 1e-3);
      if (e0.y > r0 + 0.02 || e1.y > r1 + 0.02) {
        kit.poly([[e0.x, Math.min(r0, e0.y) - 0.05, z0], [e1.x, Math.min(r1, e1.y) - 0.05, z1], [e1.x, e1.y, z1], [e0.x, e0.y, z0]], SNOW_PACK, [-s, 0.3, 0]);
      }
    }
  }

  // ------------------------------------------------------------ 3. SCAFFOLD DROP-IN TOWER
  const deckY = F(C.dropInZ) + C.dropInY;
  const fTower = F(C.dropInZ);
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
  for (let y = fTower + 1.0; y < deckY - 0.6; y += 2.05) {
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
  // Snow-piled hay bales & pads round the tower base.
  for (const [bx, bz, rot] of [[-tw - 0.9, tz0 + 0.4, 0], [-tw - 0.9, tz0 + 1.9, 0], [tw + 0.9, tz0 + 0.4, 0], [tw + 0.9, tz0 + 1.9, 0], [-1.8, tz0 - 1.1, 1], [1.8, tz0 - 1.1, 1]] as const) {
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
  // UMSBC banners hung along both sides of the in-run scaffold.
  kit.decal('umsbcBanner', [inLegX + 0.06, Y(-23.6) - 1.3, -23.6], [1, 0, 0], 4.6, 0.55);
  kit.decal('umsbcBanner', [-inLegX - 0.06, Y(-23.6) - 1.3, -23.6], [-1, 0, 0], 4.6, 0.55);
  // Riders only reach the run via the organizer: the lower in-run, trough and kicker are closed off.
  kit.solidBox(-halfWidth(-12) - 0.35, scaffoldEnd, halfWidth(-12) + 0.35, C.kickerLipZ + 0.45);

  // ------------------------------------------------------------ 5. THE RAIL
  const railTop = (z: number) => F(z) + (railJamRailY(z) ?? C.railFlatY);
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
  const az = C.archZ, ay = F(az) + RAIL_JAM_RUNOUT_Y;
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

  // ------------------------------------------------------------ 7. EVENT DRESSING (open snow sides, zero orange fence)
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
  lightTower(14.2, 1.0, -Math.PI / 2 - 0.15);
  lightTower(-14.8, 16.5, Math.PI / 2 - 0.25);
  lightTower(13.8, -14.5, -Math.PI / 2 + 0.45);

  // Student DJ booth: folding table, laptop + mixer, stacked PA speakers on tripods.
  {
    const dx = -6.2, dz = 24.6, dy = F(dz) + RAIL_JAM_RUNOUT_Y, ty = dy + 0.76;
    kit.box([dx - 0.4, ty - 0.04, dz - 0.95], [dx + 0.4, ty, dz + 0.95], { surface: 'plain', color: 0xe9e7e2 });
    for (const [lx, lz] of [[-0.35, -0.9], [0.35, -0.9], [-0.35, 0.9], [0.35, 0.9]] as const) kit.beam([dx + lx, dy, dz + lz], [dx + lx, ty - 0.04, dz + lz], 0.03, DARK);
    kit.box([dx - 0.22, ty, dz - 0.55], [dx + 0.18, ty + 0.06, dz - 0.05], DARK); // mixer
    kit.box([dx - 0.15, ty, dz + 0.1], [dx + 0.15, ty + 0.02, dz + 0.5], { surface: 'plain', color: 0xb8bcc2 });
    kit.poly([[dx - 0.15, ty + 0.02, dz + 0.1], [dx - 0.15, ty + 0.02, dz + 0.5], [dx - 0.3, ty + 0.27, dz + 0.5], [dx - 0.3, ty + 0.27, dz + 0.1]], SCREEN, [1, 0.5, 0]);
    for (const sz of [dz - 2.2, dz + 2.1]) {
      const sy = F(sz) + RAIL_JAM_RUNOUT_Y;
      for (const [lx, lz] of [[0.45, 0], [-0.25, 0.4], [-0.25, -0.4]] as const) kit.beam([dx + lx, sy, sz + lz], [dx, sy + 1.1, sz], 0.035, DARK);
      kit.beam([dx, sy + 1.0, sz], [dx, sy + 1.75, sz], 0.045, DARK);
      kit.box([dx - 0.28, sy + 1.75, sz - 0.24], [dx + 0.28, sy + 2.55, sz + 0.24], DARK);
      kit.box([dx - 0.24, sy + 2.55, sz - 0.2], [dx + 0.24, sy + 3.05, sz + 0.2], DARK);
      kit.box([dx + 0.28, sy + 1.95, sz - 0.12], [dx + 0.29, sy + 2.2, sz + 0.12], { surface: 'plain', color: 0x4a4e55 });
    }
    kit.box([dx - 0.3, dy, dz + 1.05], [dx + 0.3, dy + 0.42, dz + 1.5], { surface: 'plain', color: 0x2c5a8a }); // gear crate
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
