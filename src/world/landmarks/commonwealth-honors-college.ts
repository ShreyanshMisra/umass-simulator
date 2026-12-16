import type { LandmarkBuilder, LandmarkKit, Paint, Ring } from './kit';
import { groundRange, ringArea, ringCentre, samplePoints, scaleRing } from './kit';

/**
 * Commonwealth Honors College Residential Community (CHCRC) — six elongated
 * horizontal courtyard halls clad uniformly in pale cream limestone masonry
 * with crisp punched vertical window grids, subtle horizontal stringcourses,
 * flat parapet roofs with recessed mechanical penthouses, and Roots Commons pavilion.
 */

const LIMESTONE_GRID: Paint = { surface: 'panelGrid', color: 0xe0dbd0 };
const LIMESTONE_WALL: Paint = { surface: 'buffLimestone', color: 0xded9cc };
const PLINTH: Paint = { surface: 'granite', color: 0xbcb6aa };
const PARAPET: Paint = { surface: 'concrete', color: 0xc9c3b6 };
const PENTHOUSE: Paint = { surface: 'metalRoof', color: 0xb8bec4 };
const ROOF: Paint = { surface: 'metalRoof', color: 0xc2c6ca };
const LOBBY_GLASS: Paint = { surface: 'warmGlass', color: 0x354a58 };
const WHITE_MULLION: Paint = { surface: 'plain', color: 0xdad5c9 };
const DARK_BASE_BAND: Paint = { surface: 'metalRoof', color: 0x525860 };

/** Crisp ground-floor punched vertical windows so CHC stays well inside its triangle budget. */
function groundWindowsAlongRing(kit: LandmarkKit, ring: Ring, baseY: number) {
  const ccw = ringArea(ring) > 0 ? ring.slice().reverse() : ring;
  const off = 0.05;
  const gy0 = baseY + 0.9, gy1 = baseY + 3.05;
  for (let i = 0; i < ccw.length; i++) {
    const [ax, az] = ccw[i]!;
    const [bx, bz] = ccw[(i + 1) % ccw.length]!;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 10) continue;
    const tx = dx / len, tz = dz / len;
    const nx = -tz, nz = tx;
    const step = 4.6;
    const cols = Math.max(1, Math.floor((len - 2.4) / step));
    const gap = (len - 2.4) / cols;
    for (let c = 0; c < cols; c++) {
      const sc = 1.2 + (c + 0.5) * gap;
      const hw = 0.65;
      const x0 = ax + tx * (sc - hw) + nx * off, z0 = az + tz * (sc - hw) + nz * off;
      const x1 = ax + tx * (sc + hw) + nx * off, z1 = az + tz * (sc + hw) + nz * off;
      kit.wall(x0, z0, x1, z1, gy0, gy1, LOBBY_GLASS);
    }
  }
}

const build: LandmarkBuilder = (kit, site) => {
  const floor = Math.min(0, site.ground(-40, 20));
  const { min } = groundRange(site.ground, [[-120, -60], [-120, 80], [40, -60], [40, 80], [-40, 10]]);
  const footing = min - 1.5;

  const specs: { id: string; h: number }[] = [
    { id: 'way/304034779', h: 25.6 }, // Elm Hall
    { id: 'way/304034780', h: 20.0 }, // Sycamore Hall
    { id: 'way/220564406', h: 19.6 }, // Oak Hall
    { id: 'way/220564409', h: 16.0 }, // Maple Hall
    { id: 'way/220564408', h: 15.8 }, // Birch Hall
    { id: 'way/220564407', h: 15.8 }, // Linden Hall
  ];

  for (const spec of specs) {
    const fp = site.footprints[spec.id];
    if (!fp) continue;
    const ring = fp.polygon[0]!;
    const hallFloor = Math.min(floor, groundRange(site.ground, samplePoints(ring, 6)).min);
    const eave = hallFloor + spec.h;
    const inset = scaleRing(ring, 0.96);

    kit.prism([ring], footing, hallFloor + 0.55, PLINTH);
    kit.prism([ring], hallFloor + 0.55, hallFloor + 3.65, LIMESTONE_WALL);
    kit.prism([scaleRing(ring, 1.01)], hallFloor + 3.65, hallFloor + 3.9, PARAPET, { top: PARAPET });
    kit.prism([ring], hallFloor + 3.9, eave - 0.55, LIMESTONE_GRID, { top: ROOF });
    kit.prism([scaleRing(ring, 1.01)], eave - 0.55, eave, PARAPET, { top: ROOF });
    kit.prism([inset], eave - 0.1, eave + 0.15, DARK_BASE_BAND, { top: ROOF });
    kit.solidRing(ring);

    const c = ringCentre(ring);
    kit.prism([scaleRing(ring, 0.42, c)], eave, eave + 1.5, PENTHOUSE, { top: ROOF });
    groundWindowsAlongRing(kit, ring, hallFloor);
  }

  // Roots / Commons 2-storey glazed courtyard pavilion nestled at the central hinge.
  const sycRing = site.footprints['way/304034780']?.polygon[0];
  const elmRing = site.footprints['way/304034779']?.polygon[0];
  if (sycRing && elmRing) {
    const cx = -36, cz = -2;
    const pav: Ring = [[cx - 10, cz - 14], [cx + 8, cz - 14], [cx + 8, cz + 14], [cx - 10, cz + 14]];
    kit.prism([pav], footing, floor + 4.0, LOBBY_GLASS, { top: PARAPET });
    kit.prism([scaleRing(pav, 1.03)], floor + 4.0, floor + 4.5, WHITE_MULLION, { top: ROOF });
    kit.prism([scaleRing(pav, 0.94)], floor + 4.5, floor + 8.6, LIMESTONE_WALL, { top: ROOF });
    kit.prism([scaleRing(pav, 0.98)], floor + 8.6, floor + 9.0, PARAPET, { top: ROOF });
    kit.solidRing(pav);
    for (const z of [cz - 9, cz - 3, cz + 3, cz + 9]) {
      kit.box([cx - 10.2, floor, z - 0.18], [cx - 9.8, floor + 4.0, z + 0.18], WHITE_MULLION);
      kit.box([cx + 7.8, floor, z - 0.18], [cx + 8.2, floor + 4.0, z + 0.18], WHITE_MULLION);
    }
    kit.decal('honorsSign', [cx - 10.1, floor + 4.25, cz], [-1, 0, 0], 7.0, 0.7);
  }
};

export default build;
