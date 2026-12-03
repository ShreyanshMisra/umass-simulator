import type { LandmarkBuilder, Paint } from './kit';

/**
 * UMass Track & Field Complex: 10-row east aluminum grandstand, west straightaway
 * maroon windscreen fence, north D-zone steel hammer/discus cage, south high-jump
 * crimson landing pit, and white finish-straightaway timing tents.
 *
 * Local frame: track oval centered near [-861.4, 671], rotY = 0, running North-South
 * (`x: -50.4 .. +51.8`, `z: -89.0 .. +87.6`).
 */

const silver: Paint = { surface: 'plain', color: '#c4c9cd' };
const steel: Paint = { surface: 'plain', color: '#393e44' };
const maroon: Paint = { surface: 'plain', color: '#861c20' };
const matRed: Paint = { surface: 'plain', color: '#b52a2a' };
const concrete: Paint = { surface: 'concrete', color: '#d0cac0' };
const tentWhite: Paint = { surface: 'plain', color: '#f3f1ea' };

const build: LandmarkBuilder = (kit, site) => {
  const g = site.ground;

  function meshPanel(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number) {
    for (const s of [-1, 1]) {
      kit.decal('garberMesh', [x, y, z], [s * nx, 0, s * nz], w, h);
    }
  }

  // 1. East Straightaway 10-Row Aluminum Grandstand (photo 01 far right & photo 02)
  const gx0 = 53.5, gz0 = -24, gz1 = 24;
  const gDeck = Math.max(g(gx0, gz0), g(gx0, gz1));
  for (let r = 0; r < 10; r++) {
    const rx = gx0 + r * 0.72, ry = gDeck + 0.45 + r * 0.42;
    kit.box([rx, ry - 0.42, gz0], [rx + 0.72, ry, gz1], silver);
    kit.box([rx + 0.12, ry, gz0], [rx + 0.56, ry + 0.14, gz1], maroon);
  }
  kit.box([gx0 + 7.2, gDeck - 0.6, gz0], [gx0 + 7.45, gDeck + 5.2, gz1], maroon);
  for (const px of [gx0 + 1, gx0 + 7.3]) {
    for (let pz = gz0; pz <= gz1; pz += 8) {
      kit.beam([px, g(px, pz) - 0.5, pz], [px, gDeck + 4.4, pz], 0.14, steel);
    }
  }

  // 2. Perimeter Track Fence & West Maroon Windscreen Banner (photo 02 top left)
  const perim: [number, number, number, number, boolean][] = [
    [-51, -89, 51, -89, false],
    [-51, -89, -51, 88, true],
    [-51, 88, 51, 88, false],
  ];
  for (const [ax, az, bx, bz, banner] of perim) {
    const len = Math.hypot(bx - ax, bz - az);
    const bays = Math.ceil(len / 8);
    const nx = (bz - az) / len, nz = (ax - bx) / len;
    for (let i = 0; i <= bays; i++) {
      const px = ax + (bx - ax) * i / bays, pz = az + (bz - az) * i / bays;
      const y = g(px, pz);
      kit.beam([px, y - 0.3, pz], [px, y + 1.5, pz], 0.09, steel);
      if (i === bays) break;
      const qx = ax + (bx - ax) * (i + 1) / bays, qz = az + (bz - az) * (i + 1) / bays;
      const my = (y + g(qx, qz)) * 0.5;
      if (banner && Math.abs((pz + qz) * 0.5) < 42) {
        kit.wall(px, pz, qx, qz, my, my + 1.35, maroon);
        kit.wall(qx, qz, px, pz, my, my + 1.35, maroon);
      } else {
        meshPanel((px + qx) * 0.5, my + 0.72, (pz + qz) * 0.5, nx, nz, len / bays, 1.38);
      }
    }
  }

  // 3. North D-Zone Hammer / Discus Throw Cage + Concrete Throwing Sectors (photo 01 top & 02 right)
  const cy = g(0, -56);
  kit.box([-4.5, cy - 0.3, -64], [4.5, cy + 0.08, -55], concrete, { skip: ['bottom'] });
  const cagePts: [number, number][] = [
    [-4.2, -55], [-4.8, -60], [0, -63], [4.8, -60], [4.2, -55],
  ];
  for (let i = 0; i < cagePts.length; i++) {
    const [cx, cz] = cagePts[i]!;
    const py = g(cx, cz);
    kit.beam([cx, py - 0.4, cz], [cx, py + 7.2, cz], 0.16, steel);
    if (i < cagePts.length - 1) {
      const [dx, dz] = cagePts[i + 1]!;
      const nx = dz - cz, nz = cx - dx, l = Math.hypot(nx, nz);
      meshPanel((cx + dx) * 0.5, py + 3.6, (cz + dz) * 0.5, nx / l, nz / l, l, 6.8);
    }
  }

  // 4. South D-Zone High-Jump Crimson Landing Pit + Steeplechase Barrier (photo 01 bottom)
  const jy = g(-24, 46);
  kit.box([-27.2, jy - 0.2, 43.2], [-21.2, jy + 0.65, 48.8], matRed, { skip: ['bottom'] });
  kit.solidBox(-27.2, 43.2, -21.2, 48.8);
  const sy = g(0, 66);
  kit.box([-2.2, sy - 0.15, 65.8], [2.2, sy + 0.92, 66.2], silver);
  kit.box([-2.2, sy + 0.85, 65.7], [2.2, sy + 1.0, 66.3], steel);

  // 5. White Timing / Officials Tents on the infield apron inside finish straightaway (photo 01 & 02)
  for (const [tx, tz] of [[35.5, -14], [36.0, 12], [35.5, 34], [-24, 34]] as const) {
    const y = g(tx, tz);
    kit.box([tx - 1.7, y - 0.3, tz - 1.7], [tx + 1.7, y + 2.0, tz + 1.7], tentWhite, { skip: ['top', 'bottom'] });
    kit.solidBox(tx - 1.7, tz - 1.7, tx + 1.7, tz + 1.7);
    kit.pyramid(tx, tz, 3.7, 3.7, y + 2.0, y + 3.1, tentWhite);
  }
};

export default build;
