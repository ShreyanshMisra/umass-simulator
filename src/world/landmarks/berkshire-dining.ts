import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type V3 } from './kit';

const brick: Paint = { surface: 'terracottaBrick', color: 0xe6ccc2 };
const concrete: Paint = { surface: 'concrete', color: 0xcbc2b4 };
const yellowDrum: Paint = { surface: 'massTimber', color: 0xebc042 };
const darkTrim: Paint = { surface: 'plain', color: 0x454a50 };
const glass: Paint = { surface: 'warmGlass', color: 0x627c8c, glow: -0.25 };
const roofMat: Paint = { surface: 'metalRoof', color: 0xb9b4aa };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/184350201']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const mainTop = floor + 10.2;
  const wingTop = floor + 7.4;

  // 1. Main Dining Hall Core (x = -17.1..31.0, z = -24.6..19.1)
  kit.box([-17.1, footing, -24.6], [28.0, mainTop, 14.3], brick, { top: roofMat });
  kit.box([-31.7, footing, -17.0], [-17.1, wingTop, 19.1], brick, { top: roofMat });
  kit.box([-5.0, footing, 14.3], [16.7, wingTop, 25.0], brick, { top: roofMat });
  // North-east wing (x = 16.7..31.0, z = -13.0..9.4).
  kit.box([28.0, footing, -13.0], [31.0, mainTop, 9.4], brick, { top: roofMat });

  // Concrete structural perimeter fascia & vertical piers (photo 04).
  kit.box([-17.5, mainTop - 1.2, -25.0], [28.4, mainTop + 0.25, 14.7], concrete, { top: roofMat, skip: [] });
  for (let z = -24.0; z <= 14.0; z += 7.6) {
    kit.box([-17.5, footing, z - 0.35], [-16.9, mainTop, z + 0.35], concrete);
    kit.box([27.8, footing, z - 0.35], [28.4, mainTop, z + 0.35], concrete);
  }
  for (let x = -16.0; x <= 27.0; x += 7.2) {
    kit.box([x - 0.35, footing, -25.0], [x + 0.35, mainTop, -24.4], concrete);
  }
  // North-west upper dining hall window strip (photo 04).
  kit.wall(16.0, -24.66, -15.5, -24.66, floor + 4.8, mainTop - 1.4, { ...glass, fit: [9, 1] });
  kit.wall(28.06, -23.0, 28.06, -13.5, floor + 4.8, mainTop - 1.4, { ...glass, fit: [3, 1] });
  // South & west lower brick wing windows.
  kit.wall(-31.76, -12.0, -31.76, 16.0, floor + 2.4, floor + 5.6, { ...glass, fit: [8, 1] });

  // 2. Iconic East Plaza Entry Portico + Flared Yellow Wood Drum (photos 01, 02, 03)
  const portX0 = 4.6, portX1 = 16.7, portZ0 = 25.0, portZ1 = 38.9;
  const portRoof = floor + 7.8;
  // Open concrete canopy slab & supporting square concrete columns.
  kit.box([portX0, portRoof - 1.1, portZ0], [portX1, portRoof, portZ1], concrete, { top: roofMat, skip: [] });
  for (const cx of [portX0 + 0.45, portX1 - 0.45]) {
    kit.box([cx - 0.45, footing, portZ1 - 0.9], [cx + 0.45, portRoof - 1.1, portZ1], concrete);
    kit.box([cx - 0.45, footing, portZ0 + 6.5], [cx + 0.45, portRoof - 1.1, portZ0 + 7.4], concrete);
  }
  // Recessed dark lobby wall, transom & double entrance doors.
  kit.box([portX0 + 0.3, footing, portZ0 - 0.2], [portX1 - 0.3, portRoof - 1.1, portZ0 + 1.2], darkTrim);
  kit.wall(portX0 + 1.0, portZ0 + 1.26, portX1 - 1.0, portZ0 + 1.26, floor + 3.6, portRoof - 1.3, { ...glass, fit: [4, 1] });
  kit.decal('door', [13.5, floor + 1.5, portZ0 + 1.28], [0, 0, 1], 3.2, 2.9);

  // Flared golden-yellow wood-clad inverted-cone drum under the portico (photos 01 & 02).
  const drumCx = 8.4, drumCz = 29.2, segs = 14;
  const drumLo: V3[] = [];
  const drumHi: V3[] = [];
  const capLo: V3[] = [];
  const capHi: V3[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    drumLo.push([drumCx + 2.55 * ca, footing, drumCz + 2.55 * sa]);
    drumHi.push([drumCx + 3.55 * ca, floor + 5.1, drumCz + 3.55 * sa]);
    capLo.push([drumCx + 3.62 * ca, floor + 5.1, drumCz + 3.62 * sa]);
    capHi.push([drumCx + 3.72 * ca, floor + 5.75, drumCz + 3.72 * sa]);
  }
  kit.loft(drumLo, drumHi, yellowDrum, [drumCx, floor + 2.5, drumCz]);
  kit.loft(capLo, capHi, darkTrim, [drumCx, floor + 5.4, drumCz]);

  // Berkshire Dining Commons sign centered on the portico fascia.
  kit.decal('berkshireSign', [(portX0 + portX1) / 2, portRoof - 0.55, portZ1 + 0.05], [0, 0, 1], 6.4, 1.0);
};

export default build;
