import {
  groundRange, ringArea, ringCentre, samplePoints, scaleRing, type LandmarkBuilder, type Paint, type V3,
} from './kit';

/**
 * Orchard Hill Residential Area (Grayson, Field, Webster, Emily E. Dickinson)
 * and hilltop cylindrical water tanks: muted red-brown brick bays framed by
 * crisp off-white precast concrete horizontal spandrels & vertical piers over
 * recessed glazed ground lobbies, canopy hoods, and concrete bowl curb.
 */

const BRICK: Paint = { surface: 'brickWindow', color: 0xc99686 };
const CONCRETE: Paint = { surface: 'concrete', color: 0xe5e1d8 };
const DARK_BASE: Paint = { surface: 'warmGlass', color: 0x263542, glow: -0.2 };
const SLATE_PANEL: Paint = { surface: 'metalRoof', color: 0x3b4d5e };
const GLASS: Paint = { surface: 'curtain', color: 0x2f4352 };
const ROOF_DARK: Paint = { surface: 'concrete', color: 0xbcc0c4 };
const TANK_WHITE: Paint = { surface: 'concrete', color: 0xf1f3f5 };
const STEEL: Paint = { surface: 'plain', color: 0x767f88 };

const build: LandmarkBuilder = (kit, site) => {
  const tankIds = new Set(['way/636912245', 'way/636912246']);
  const dormCentres: [number, number][] = [];

  for (const [id, fp] of Object.entries(site.footprints)) {
    const ring = fp.polygon[0];
    if (!ring?.length) continue;
    const terrain = groundRange(site.ground, samplePoints(ring, 5));
    const floor = terrain.max;
    const footing = terrain.min - 1.4;
    const top = floor + fp.height;

    if (tankIds.has(id)) {
      const c = ringCentre(ring);
      const c3: V3 = [c[0], 0, c[1]];
      kit.prism([ring], footing, top - 0.8, TANK_WHITE);
      const lower = ring.map(([x, z]): V3 => [x, top - 0.8, z]);
      const dome = scaleRing(ring, 0.25, c).map(([x, z]): V3 => [x, top + 0.8, z]);
      kit.loft(lower, dome, TANK_WHITE, c3);
      kit.prism([scaleRing(ring, 0.25, c)], top + 0.75, top + 0.85, null, { top: STEEL });
      const edgePt = ring[0]!;
      kit.beam([edgePt[0], footing, edgePt[1]], [edgePt[0], top + 0.6, edgePt[1]], 0.14, STEEL);
      continue;
    }

    dormCentres.push(ringCentre(ring));
    const ccw = ringArea(ring) < 0;
    const plinthTop = floor + 3.6;

    // 1. Recessed Glazed 1st Floor + Concrete Colonnade + Horizontal Spandrels
    kit.prism([scaleRing(ring, 0.96, ringCentre(ring))], footing, plinthTop, DARK_BASE);
    kit.prism([ring], plinthTop - 0.3, plinthTop + 0.35, CONCRETE);
    kit.prism([ring], plinthTop + 0.35, top, BRICK, { top: ROOF_DARK });
    // Crisp concrete cornice parapet crown & mid-height precast slab belt around dorms.
    kit.prism([scaleRing(ring, 1.006, ringCentre(ring))], top - 0.45, top + 0.1, CONCRETE, { top: ROOF_DARK });
    if (top - plinthTop > 9.0) {
      kit.prism([scaleRing(ring, 1.004, ringCentre(ring))], floor + 9.2, floor + 9.65, CONCRETE);
    }

    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 3) continue;
      const dx = bx - ax, dz = bz - az;
      const nx = (-dz / len) * (ccw ? 1 : -1) * 0.08;
      const nz = (dx / len) * (ccw ? 1 : -1) * 0.08;
      if (len >= 6) {
        const posts = Math.max(2, Math.round(len / 5.5));
        for (let k = 0; k <= posts; k++) {
          const px = ax + dx * k / posts + nx * 1.4, pz = az + dz * k / posts + nz * 1.4;
          kit.box([px - 0.24, footing, pz - 0.24], [px + 0.24, plinthTop, pz + 0.24], CONCRETE);
        }
      } else if (len > 2.8 && len < 6) {
        if (ccw) kit.wall(ax + nx, az + nz, bx + nx, bz + nz, plinthTop + 0.5, top - 0.5, { ...GLASS, fit: [1, 5] });
        else kit.wall(bx + nx, bz + nz, ax + nx, az + nz, plinthTop + 0.5, top - 0.5, { ...GLASS, fit: [1, 5] });
      }
    }

    // 2. Rooftop Elevator / Stair Penthouse + Sunken Entry Accent Canopies
    const [dcx, dcz] = ringCentre(ring);
    kit.box([dcx - 2.6, top, dcz - 2.6], [dcx + 2.6, top + 2.2, dcz + 2.6], CONCRETE, { top: STEEL });
  }

  // Recessed entrance concrete canopy hoods + slate-blue entry accents on the 4 O-Hill entrances
  // (canopies sit high at +3.3m, leaving doorways at 3.732,6.354 / -68.939,-85.195 / 0.109,-84.932 / -90.075,-1.743 open).
  const hoods: [number, number, number, number][] = [
    [3.73, 6.35, 1, 0],
    [-68.94, -85.20, -1, 0],
    [0.11, -84.93, 1, 0],
    [-90.08, -1.74, 0, -1],
  ];
  for (const [hx, hz, nx, nz] of hoods) {
    const hg = site.ground(hx, hz);
    const x0 = Math.min(hx - Math.abs(nz) * 2.2, hx + nx * 1.6 - Math.abs(nz) * 2.2) - Math.abs(nx) * 0.4;
    const x1 = Math.max(hx + Math.abs(nz) * 2.2, hx + nx * 1.6 + Math.abs(nz) * 2.2) + Math.abs(nx) * 0.4;
    const z0 = Math.min(hz - Math.abs(nx) * 2.2, hz + nz * 1.6 - Math.abs(nx) * 2.2) - Math.abs(nz) * 0.4;
    const z1 = Math.max(hz + Math.abs(nx) * 2.2, hz + nz * 1.6 + Math.abs(nx) * 2.2) + Math.abs(nz) * 0.4;
    kit.box([x0, hg + 3.25, z0], [x1, hg + 3.65, z1], CONCRETE);
    kit.decal('door', [hx, hg + 1.4, hz], [nx, 0, nz], 2.4, 2.7);
    kit.box([hx - 0.5 * Math.abs(nz) - nx * 0.2, hg + 2.8, hz - 0.5 * Math.abs(nx) - nz * 0.2],
      [hx + 0.5 * Math.abs(nz) + nx * 0.1, hg + 3.25, hz + 0.5 * Math.abs(nx) + nz * 0.1], SLATE_PANEL);
  }

  // 3. Circular Courtyard Bowl Concrete Ring Curb
  if (dormCentres.length === 4) {
    const qx = dormCentres.reduce((s, p) => s + p[0], 0) / 4;
    const qz = dormCentres.reduce((s, p) => s + p[1], 0) / 4;
    const R = 21.5;
    for (let k = 0; k < 20; k++) {
      const a0 = (k / 20) * Math.PI * 2, a1 = ((k + 1) / 20) * Math.PI * 2;
      const x0 = qx + Math.cos(a0) * R, z0 = qz + Math.sin(a0) * R;
      const x1 = qx + Math.cos(a1) * R, z1 = qz + Math.sin(a1) * R;
      const y0 = site.ground(x0, z0), y1 = site.ground(x1, z1);
      kit.beam([x0, y0 - 0.1, z0], [x1, y1 - 0.1, z1], 0.9, CONCRETE);
    }
  }
};

export default build;
