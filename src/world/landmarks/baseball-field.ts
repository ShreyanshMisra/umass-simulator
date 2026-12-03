import type { LandmarkBuilder, Paint } from './kit';

/**
 * Earl Lorden Baseball Field: home-plate curved backstop screen and padded wall,
 * angled aluminum grandstands with central maroon press box, first- and third-base
 * dugouts, outfield maroon fence with yellow foul poles, and left-center scoreboard.
 *
 * Local pitch frame: origin near south backstop corner, +X toward first base / right
 * field, -Z toward third base / left field, home plate around [5, y, -5].
 */

const silver: Paint = { surface: 'plain', color: '#c6cbce' };
const steel: Paint = { surface: 'plain', color: '#3b4046' };
const maroon: Paint = { surface: 'plain', color: '#861c20' };
const darkSlate: Paint = { surface: 'zincPanel', color: '#454a50' };
const gold: Paint = { surface: 'plain', color: '#efd22e' };
const tentWhite: Paint = { surface: 'plain', color: '#f3f1ea' };

const build: LandmarkBuilder = (kit, site) => {
  const ground = site.ground;

  function meshPanel(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number) {
    for (const s of [-1, 1]) {
      kit.decal('garberMesh', [x, y, z], [s * nx, 0, s * nz], w, h);
    }
  }

  // 1. Outfield & Foul-Line Perimeter Fence (`[19.5,0] -> [95.8,0] -> ... -> [1.4,-96.9] -> [0.5,-19.5]`)
  const fencePts: [number, number, number][] = [
    [19.5, 0, 1.4],
    [95.8, 0, 2.5],
    [95.2, -57.5, 2.6],
    [93.7, -66.6, 2.6],
    [89.1, -76.6, 2.6],
    [82.5, -84.2, 2.6],
    [75.7, -89.8, 2.6],
    [67.8, -93.1, 2.6],
    [60.8, -94.6, 2.6],
    [1.4, -96.9, 2.5],
    [0.5, -19.5, 1.4],
  ];
  for (let i = 0; i < fencePts.length - 1; i++) {
    const [ax, az, ha] = fencePts[i]!;
    const [bx, bz, hb] = fencePts[i + 1]!;
    const h = Math.max(ha, hb);
    const len = Math.hypot(bx - ax, bz - az);
    const bays = Math.max(1, Math.round(len / 8));
    const nx = (bz - az) / len, nz = (ax - bx) / len;
    for (let k = 0; k < bays; k++) {
      const t0 = k / bays, t1 = (k + 1) / bays;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0;
      const x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const y0 = ground(x0, z0), y1 = ground(x1, z1);
      kit.beam([x0, y0 - 0.35, z0], [x0, y0 + h, z0], 0.1, steel);
      if (h > 2) {
        // Outfield maroon wall with bright yellow top pad
        kit.wall(x0, z0, x1, z1, Math.min(y0, y1) - 0.3, Math.max(y0, y1) + h - 0.25, maroon);
        kit.wall(x1, z1, x0, z0, Math.max(y0, y1) - 0.3, Math.max(y0, y1) + h - 0.25, maroon);
        kit.beam([x0, y0 + h - 0.12, z0], [x1, y1 + h - 0.12, z1], 0.2, gold);
      } else {
        meshPanel((x0 + x1) * 0.5, (y0 + y1) * 0.5 + h * 0.5, (z0 + z1) * 0.5, nx, nz, len / bays, h);
      }
    }
  }

  // Tall yellow foul poles at Right Field [95.8, 0] and Left Field [1.4, -96.9] (photo 02)
  for (const [fx, fz] of [[95.8, -0.3], [1.4, -96.9]] as const) {
    const fy = ground(fx, fz);
    kit.beam([fx, fy - 0.5, fz], [fx, fy + 10.5, fz], 0.2, gold);
  }

  // 2. Curved Home-Plate Backstop Wall + High Net Screen (photo 01 & 04)
  const backPts: [number, number][] = [
    [-0.2, -16], [0.2, -6], [2.0, -1.8], [6.2, -0.2], [16, -0.2],
  ];
  for (let i = 0; i < backPts.length - 1; i++) {
    const [ax, az] = backPts[i]!, [bx, bz] = backPts[i + 1]!;
    const y0 = ground(ax, az), y1 = ground(bx, bz);
    const len = Math.hypot(bx - ax, bz - az);
    const nx = (bz - az) / len, nz = (ax - bx) / len;
    kit.beam([ax, y0 - 0.4, az], [ax, y0 + 5.6, az], 0.14, steel);
    kit.wall(ax, az, bx, bz, Math.min(y0, y1) - 0.3, Math.max(y0, y1) + 1.0, maroon);
    kit.wall(bx, bz, ax, az, Math.min(y0, y1) - 0.3, Math.max(y0, y1) + 1.0, maroon);
    meshPanel((ax + bx) * 0.5, (y0 + y1) * 0.5 + 3.2, (az + bz) * 0.5, nx, nz, len, 4.4);
  }

  // 3. Elevated Press Box & Angled Aluminum Grandstand behind home plate (photo 01 & 04)
  const hY = ground(2, 2);
  // Central Press Box behind backstop corner
  kit.box([-2.2, hY - 0.6, 1.4], [3.6, hY + 4.4, 5.8], maroon);
  kit.box([-2.4, hY + 4.4, 1.2], [3.8, hY + 6.9, 6.0], steel, { top: silver });
  kit.wall(-2.3, 1.15, 3.7, 1.15, hY + 4.6, hY + 6.5, { surface: 'curtain', fit: [3, 1] });
  // 1B & 3B Bleacher Wings (facing the infield)
  for (let r = 0; r < 7; r++) {
    const y = hY + 0.5 + r * 0.44;
    const off = 1.6 + r * 0.7;
    // 1B wing along +X
    kit.box([6.5, y - 0.4, off], [19.5, y, off + 0.68], silver);
    kit.box([6.5, y, off + 0.1], [19.5, y + 0.14, off + 0.52], maroon);
    // 3B wing along -Z
    kit.box([-off - 0.68, y - 0.4, -19.5], [-off, y, -6.5], silver);
    kit.box([-off - 0.52, y, -19.5], [-off - 0.1, y + 0.14, -6.5], maroon);
  }
  // White hospitality canopy beside the 1B grandstand (photo 01)
  const ty = ground(26, 6);
  kit.box([21, ty - 0.3, 3.5], [33, ty + 2.8, 9.0], tentWhite, { top: tentWhite });

  // 4. First-Base & Third-Base Maroon Dugouts (photo 01 & 04)
  const d1 = ground(28, 2);
  kit.box([20, d1 - 0.5, 0.8], [35, d1 + 2.4, 3.8], maroon, { top: darkSlate });
  kit.box([19.6, d1 + 2.4, 0.3], [35.4, d1 + 2.75, 4.1], darkSlate, { skip: [] });
  const d3 = ground(-2, -28);
  kit.box([-3.8, d3 - 0.5, -35], [-0.8, d3 + 2.4, -20], maroon, { top: darkSlate });
  kit.box([-4.1, d3 + 2.4, -35.4], [-0.3, d3 + 2.75, -19.6], darkSlate, { skip: [] });

  // 5. Left-Center Field Scoreboard (`UMASS` feel, photo 01 top left & 02 right)
  const sbY = ground(20, -96);
  for (const sx of [16.5, 23.5]) {
    kit.beam([sx, sbY - 0.6, -96.5], [sx, sbY + 6.5, -96.5], 0.25, steel);
  }
  kit.box([14.5, sbY + 2.8, -96.8], [25.5, sbY + 7.2, -96.1], maroon);
  kit.decal('garberScoreboard', [20, sbY + 5.0, -96.0], [0, 0, 1], 10.2, 3.8, { glow: 0.65 });
};

export default build;
