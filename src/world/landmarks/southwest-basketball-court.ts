import type { LandmarkBuilder, Paint } from './kit';

/**
 * Southwest Basketball Courts (two full-court asphalt outdoor courts beside
 * University Drive and Coolidge/Hampden): black chain-link perimeter fencing,
 * four gooseneck glass/white basketball backboards, white court line markings
 * with maroon center-court circles, six tall court floodlight poles, and
 * south entrance picnic tables.
 *
 * Local frame: centered between the two inline courts at [-314.1, 647.8],
 * +X east toward Hampden, +Z south toward University Drive.
 */

const ASPHALT: Paint = { surface: 'concrete', color: '#4c5056' };
const WHITE: Paint = { surface: 'plain', color: '#f3f2ec' };
const MAROON: Paint = { surface: 'plain', color: '#861c20' };
const IRON: Paint = { surface: 'plain', color: '#26292d' };
const STEEL: Paint = { surface: 'plain', color: '#8c949c' };
const ORANGE: Paint = { surface: 'plain', color: '#e65b25' };
const CONCRETE: Paint = { surface: 'concrete', color: '#d0cac0' };

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;

  function meshPanel(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number) {
    for (const s of [-1, 1]) kit.decal('garberMesh', [x, y, z], [s * nx, 0, s * nz], w, h);
  }

  // 1. Continuous Charcoal Asphalt Playing Apron (`x: -8.8..+8.8, z: -29.5..+29.5`)
  const groundMin = Math.min(g(-8, -28), g(8, 28), g(-8, 28), g(8, -28)) - 0.5;
  const deck = Math.max(g(-8, -28), g(8, 28), g(0, 0)) + 0.08;
  kit.box([-8.8, groundMin, -29.5], [8.8, deck, 29.5], ASPHALT, { skip: ['bottom'] });

  // 2. White Court Sidelines, Keys & Maroon Center Jump Circles (2 inline N-S courts: z=-27..-1 & z=+1..+27)
  for (const cz of [-14.2, 14.2]) {
    kit.box([-7.3, deck, cz - 12.6], [7.3, deck + 0.02, cz - 12.45], WHITE);
    kit.box([-7.3, deck, cz + 12.45], [7.3, deck + 0.02, cz + 12.6], WHITE);
    kit.box([-7.3, deck, cz - 12.5], [-7.15, deck + 0.02, cz + 12.5], WHITE);
    kit.box([7.15, deck, cz - 12.5], [7.3, deck + 0.02, cz + 12.5], WHITE);
    kit.box([-7.2, deck, cz - 0.08], [7.2, deck + 0.02, cz + 0.08], WHITE);
    kit.box([-1.8, deck, cz - 1.8], [1.8, deck + 0.025, cz + 1.8], MAROON);

    // Gooseneck basketball stanchions at both baselines of each court.
    for (const dir of [-1, 1]) {
      const bz = cz + dir * 12.5;
      const postZ = bz + dir * 0.85;
      kit.beam([0, deck - 0.2, postZ], [0, deck + 3.4, postZ], 0.14, STEEL);
      kit.beam([0, deck + 3.3, postZ], [0, deck + 3.3, bz], 0.12, STEEL);
      kit.box([-0.9, deck + 2.9, bz - 0.06], [0.9, deck + 3.95, bz + 0.06], WHITE, { skip: [] });
      kit.box([-0.24, deck + 3.08, bz - dir * 0.08], [0.24, deck + 3.45, bz + dir * 0.08], MAROON, { skip: [] });
      kit.box([-0.23, deck + 3.03, bz - dir * 0.45], [0.23, deck + 3.08, bz - dir * 0.05], ORANGE, { skip: [] });
    }
  }

  // 3. 3.2m Black Chain-Link Perimeter Fence with Open South Entrance Gate (photos 02-06)
  const fenceRuns: [number, number, number, number][] = [
    [-9.0, -29.8, 9.0, -29.8],
    [9.0, -29.8, 9.0, 29.8],
    [9.0, 29.8, 2.6, 29.8],
    [-2.6, 29.8, -9.0, 29.8],
    [-9.0, 29.8, -9.0, -29.8],
  ];
  for (const [ax, az, bx, bz] of fenceRuns) {
    const len = Math.hypot(bx - ax, bz - az);
    const bays = Math.max(1, Math.round(len / 6));
    const nx = (bz - az) / len, nz = (ax - bx) / len;
    for (let i = 0; i <= bays; i++) {
      const px = ax + (bx - ax) * i / bays, pz = az + (bz - az) * i / bays;
      const py = g(px, pz);
      kit.beam([px, py - 0.3, pz], [px, py + 3.3, pz], 0.09, IRON);
      if (i === bays) break;
      const qx = ax + (bx - ax) * (i + 1) / bays, qz = az + (bz - az) * (i + 1) / bays;
      const my = (py + g(qx, qz)) * 0.5;
      kit.beam([px, py + 3.25, pz], [qx, g(qx, qz) + 3.25, qz], 0.07, IRON);
      meshPanel((px + qx) * 0.5, my + 1.65, (pz + qz) * 0.5, nx, nz, len / bays, 3.2);
    }
  }

  // 4. Six Tall Court Floodlight Poles (3 East, 3 West — photos 04 & 05)
  for (const px of [-9.4, 9.4]) {
    for (const pz of [-22, 0, 22]) {
      const py = g(px, pz);
      kit.beam([px, py - 0.4, pz], [px, py + 8.8, pz], 0.16, STEEL);
      kit.box([px - 0.35, py + 8.6, pz - 0.7], [px + 0.35, py + 9.2, pz + 0.7], { surface: 'plain', color: '#fff5d9', glow: -2 });
    }
  }

  // 5. South Entrance Concrete Pad, Access Gate Ramp & Picnic Tables (photo 06)
  const sy = g(-4, 32);
  kit.box([-7.5, sy - 0.2, 30.2], [7.5, sy + 0.08, 34.5], CONCRETE, { skip: ['bottom'] });
  // Smooth concrete/asphalt apron bridging the south pad up into the 5.2 m open gate to court deck height.
  kit.poly([[-2.6, sy + 0.08, 33.8], [2.6, sy + 0.08, 33.8], [2.6, deck, 29.4], [-2.6, deck, 29.4]], CONCRETE, [0, 1, 0]);
  kit.wall(2.6, 33.8, 2.6, 29.4, sy - 0.2, deck, CONCRETE);
  kit.wall(-2.6, 29.4, -2.6, 33.8, sy - 0.2, deck, CONCRETE);
  for (const tx of [-5.2, 4.8]) {
    const ty = g(tx, 32.5);
    kit.box([tx - 0.9, ty + 0.65, 31.8], [tx + 0.9, ty + 0.75, 33.2], CONCRETE);
    kit.box([tx - 0.7, ty - 0.1, 32.0], [tx + 0.7, ty + 0.65, 33.0], IRON);
    kit.solidBox(tx - 0.9, 31.8, tx + 0.9, 33.2);
  }
};

export default build;
