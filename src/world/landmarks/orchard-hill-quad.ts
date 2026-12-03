import {
  groundRange, ringArea, ringCentre, samplePoints, scaleRing, type LandmarkBuilder, type Paint, type V3,
} from './kit';

/**
 * Orchard Hill Residential Area & Observatory/Water Tanks: the four hilltop
 * 5-storey brick residence halls (Grayson, Field, Noah Webster, Emily E. Dickinson)
 * raised over recessed pale-concrete colonnade bases with stacked projecting concrete
 * corner balcony/stair bays, plus the green circular bowl lawn ring curb and both
 * iconic white steel hilltop cylindrical water storage tanks.
 */

const BRICK: Paint = { surface: 'brickWindow', color: 0xe8c4b8 };
const CONCRETE: Paint = { surface: 'concrete', color: 0xdcd6ca };
const DARK_BASE: Paint = { surface: 'zincPanel', color: 0x4b5158 };
const GLASS: Paint = { surface: 'curtain', color: 0x627786 };
const ROOF_DARK: Paint = { surface: 'concrete', color: 0xbec0c2 };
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
      // Hilltop cylindrical white steel Water Tanks (photo 05) with slight domed cap & ladder rail.
      const c = ringCentre(ring);
      const c3: V3 = [c[0], 0, c[1]];
      kit.prism([ring], footing, top - 0.8, TANK_WHITE);
      const lower = ring.map(([x, z]): V3 => [x, top - 0.8, z]);
      const dome = scaleRing(ring, 0.25, c).map(([x, z]): V3 => [x, top + 0.8, z]);
      kit.loft(lower, dome, TANK_WHITE, c3);
      kit.prism([scaleRing(ring, 0.25, c)], top + 0.75, top + 0.85, null, { top: STEEL });
      // Roof edge safety rail & vertical service ladder on south-west face.
      const edgePt = ring[0]!;
      kit.beam([edgePt[0], footing, edgePt[1]], [edgePt[0], top + 0.6, edgePt[1]], 0.14, STEEL);
      continue;
    }

    dormCentres.push(ringCentre(ring));
    const ccw = ringArea(ring) < 0;
    const plinthTop = floor + 3.5;

    // 1. Recessed dark 1st-floor lobby inside concrete colonnade + main brick/window upper bays (photo 02)
    kit.prism([scaleRing(ring, 0.96, ringCentre(ring))], footing, plinthTop, DARK_BASE);
    kit.prism([ring], plinthTop - 0.3, plinthTop + 0.35, CONCRETE);
    kit.prism([ring], plinthTop + 0.35, top, BRICK, { top: ROOF_DARK });

    // Concrete colonnade columns & glazed vertical stairwell bays along dorm corners (photo 02).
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
          kit.box([px - 0.2, footing, pz - 0.2], [px + 0.2, plinthTop, pz + 0.2], CONCRETE);
        }
      } else if (len > 2.8 && len < 6) {
        // Glazed vertical stairwell slot & concrete balcony slabs at wing junctions
        if (ccw) kit.wall(ax + nx, az + nz, bx + nx, bz + nz, plinthTop + 0.5, top - 0.4, { ...GLASS, fit: [1, 5] });
        else kit.wall(bx + nx, bz + nz, ax + nx, az + nz, plinthTop + 0.5, top - 0.4, { ...GLASS, fit: [1, 5] });
      }
    }

    // 2. Rooftop mechanical/elevator stair penthouses (photo 03)
    const [dcx, dcz] = ringCentre(ring);
    kit.box([dcx - 2.6, top, dcz - 2.6], [dcx + 2.6, top + 2.2, dcz + 2.6], CONCRETE, { top: STEEL });
  }

  // 3. Circular Courtyard Bowl Concrete Ring Curb (photo 03 centered between the 4 dorms)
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
