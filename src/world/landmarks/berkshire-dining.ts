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

  // 3. Southwest 4-Stair Hubba Skate Plaza (x = -20.0..2.2, z = 19.5..48.0, south-west of Dining Hall).
  // Kept well clear of west entrance (-31.7, 1.05), east portico (x >= 4.6), and Southwest Beach snow slope.
  const asphalt: Paint = { surface: 'plain', color: 0x4b4f54 };
  const plazaTop: Paint = { surface: 'concrete', color: 0xded6c8 };
  const waxEdge: Paint = { surface: 'metalRoof', color: 0x2b3036 };
  const railSteel: Paint = { surface: 'metalRoof', color: 0x202429 };
  const UP: V3 = [0, 1, 0];

  const plazaLo = site.ground(-10, 38) + 0.04; // ~3.28m local height
  const upperY = plazaLo + 0.78; // ~0.78m 4-stair drop

  // Lower flat asphalt run-out apron (z = 30.6..47.5, ~17m flat run-out).
  kit.box([-19.5, footing, 30.6], [2.2, plazaLo, 47.5], concrete, { top: asphalt });
  // Smooth perimeter bevels on south/east/west edges so riders roll onto asphalt from campus paths.
  kit.poly([[-19.5, site.ground(-10, 49) - 0.04, 49.4], [2.2, site.ground(-10, 49) - 0.04, 49.4], [2.2, plazaLo, 47.5], [-19.5, plazaLo, 47.5]], asphalt, UP);
  kit.poly([[2.2, plazaLo, 30.6], [2.2, plazaLo, 47.5], [4.0, site.ground(4, 39) - 0.04, 47.5], [4.0, site.ground(4, 39) - 0.04, 30.6]], asphalt, UP);

  // Upper terrace concrete deck (z = 20.5..29.0) + smooth west approach ramp (x = -22.5..-19.5).
  kit.box([-19.5, footing, 20.5], [2.2, upperY, 29.0], concrete, { top: plazaTop });
  kit.poly([[-22.6, site.ground(-22, 25) - 0.04, 20.5], [-22.6, site.ground(-22, 25) - 0.04, 29.0], [-19.5, upperY, 29.0], [-19.5, upperY, 20.5]], plazaTop, UP);

  // Signature Southwest colonnade overhang & square white precast columns along the terrace top.
  const colY0 = upperY;
  const colY1 = upperY + 3.4;
  kit.box([-19.2, colY1, 24.4], [1.8, colY1 + 0.85, 26.8], concrete, { top: roofMat, skip: [] });
  for (const cx of [-18.2, -13.0, -7.8, -2.6, 1.0]) {
    kit.box([cx - 0.38, colY0, 24.8], [cx + 0.38, colY1, 25.56], concrete);
  }

  // Wide Concrete 4-Stair Set (x = -15.2..-3.2, z = 29.0..30.6, 4 steps x 0.40m run).
  // Clean step progression descending +Z from upperY (29.0) to plazaLo (30.6):
  for (let s = 0; s < 4; s++) {
    const sz0 = 29.0 + s * 0.4;
    const sz1 = 30.6;
    const topY = upperY - s * 0.195 - 0.195;
    if (s < 3) kit.box([-15.2, plazaLo - 0.2, sz0], [-3.2, topY, sz0 + 0.42], concrete, { top: plazaTop });
    else kit.box([-15.2, plazaLo - 0.2, sz0], [-3.2, plazaLo + 0.005, sz1], concrete, { top: asphalt });
  }

  // Two angled concrete Hubba Ledges flanking the 4-stair (flat upper entry + sloped down hubba cap).
  for (const [hx0, hx1] of [[-16.8, -15.2], [-3.2, -1.6]] as const) {
    const hCenter = (hx0 + hx1) * 0.5;
    const hiY = upperY + 0.42;
    const loY = plazaLo + 0.34;
    // Upper short flat run-on ledge cap + sloped angled concrete hubba body.
    kit.box([hx0, upperY - 0.05, 27.6], [hx1, hiY, 29.0], concrete, { top: plazaTop });
    kit.box([hx0, upperY - 0.05, 27.6], [hx1, hiY + 0.01, 29.0], waxEdge);
    kit.poly([[hx0, hiY, 29.0], [hx0, loY, 30.85], [hx1, loY, 30.85], [hx1, hiY, 29.0]], waxEdge, UP);
    kit.poly([[hx0, plazaLo, 29.0], [hx0, plazaLo, 30.85], [hx0, loY, 30.85], [hx0, hiY, 29.0]], concrete, [-1, 0, 0]);
    kit.poly([[hx1, plazaLo, 30.85], [hx1, plazaLo, 29.0], [hx1, hiY, 29.0], [hx1, loY, 30.85]], concrete, [1, 0, 0]);
    kit.wall(hx0, 30.85, hx1, 30.85, plazaLo, loY, concrete);
    kit.rail([hCenter, hiY + 0.01, 27.7], [hCenter, loY + 0.01, 30.8], 'hubba', 'Southwest Hubba');
  }

  // Sleek black tubular side handrail near the east side of the 4-stair.
  const hrX = -4.25;
  kit.beam([hrX, upperY + 0.68, 28.9], [hrX, plazaLo + 0.68, 30.8], 0.075, railSteel);
  kit.box([hrX - 0.04, upperY, 28.9], [hrX + 0.04, upperY + 0.68, 28.98], railSteel);
  kit.box([hrX - 0.04, plazaLo, 30.7], [hrX + 0.04, plazaLo + 0.68, 30.78], railSteel);
  kit.rail([hrX, upperY + 0.68, 28.9], [hrX, plazaLo + 0.68, 30.8], 'rail', 'Southwest Hubba Rail');

  // Low Concrete Manual Pad (x = -16.0..-9.8, z = 37.0..42.5, height 0.27m).
  const padY = plazaLo + 0.27;
  kit.box([-16.0, plazaLo - 0.05, 37.0], [-9.8, padY, 42.5], concrete, { top: plazaTop });
  kit.box([-16.0, padY - 0.03, 36.98], [-9.8, padY + 0.01, 37.12], waxEdge);
  kit.box([-16.0, padY - 0.03, 42.38], [-9.8, padY + 0.01, 42.52], waxEdge);
  kit.rail([-15.95, padY + 0.01, 37.05], [-9.85, padY + 0.01, 37.05], 'ledge', 'Southwest Manual Pad');
  kit.rail([-15.95, padY + 0.01, 42.45], [-9.85, padY + 0.01, 42.45], 'ledge', 'Southwest Manual Pad');

  // Welded Flatbar Rail on south asphalt apron (x = -5.2..0.8, z = 39.8, height 0.40m).
  const fbY = plazaLo + 0.40;
  kit.beam([-5.2, fbY, 39.8], [0.8, fbY, 39.8], 0.07, railSteel);
  kit.box([-4.95, plazaLo, 39.75], [-4.87, fbY, 39.85], railSteel);
  kit.box([0.47, plazaLo, 39.75], [0.55, fbY, 39.85], railSteel);
  kit.rail([-5.2, fbY, 39.8], [0.8, fbY, 39.8], 'rail', 'Southwest Flatbar');
};

export default build;
