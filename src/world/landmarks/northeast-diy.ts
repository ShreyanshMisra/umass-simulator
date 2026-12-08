import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type V3 } from './kit';

/**
 * Northeast DIY Skate Park — "UMass Skate Club" (built on the open Northeast residential lawn).
 *
 * Local frame around (148.5, -692.5), +X east, +Z south:
 * - West half: hand-built plywood & 2x4 Mini-Ramp Halfpipe (7.6m wide, 1.75m tall, 4.6m flat bottom)
 *   with 9-segment curved transitions, top decks, safety railings, galvanized coping, and UMass maroon banners.
 * - North-east corner: Quick-Crete quarter bank + coping pouring onto a Jersey barrier.
 * - East & South street zone: portable plywood funbox/A-frame with sloped rail, wood launch kicker,
 *   welded flatbar rail, low red-painted DIY slappy parking curb / manual pad, cones, crates, and sign.
 */

const CONCRETE_SLAB: Paint = { surface: 'concrete', color: 0xcfc9bc };
const PATCH_CRETE: Paint = { surface: 'concrete', color: 0xb5afa2 };
const PLYWOOD_DECK: Paint = { surface: 'massTimber', color: 0xc9a36f };
const MASONITE_RAMP: Paint = { surface: 'massTimber', color: 0x997952 };
const FRAME_WOOD: Paint = { surface: 'massTimber', color: 0x7a5b39 };
const MAROON_PAINT: Paint = { surface: 'endzoneMaroon', color: 0x881c1c };
const GALV_STEEL: Paint = { surface: 'metalRoof', color: 0xb6bec6 };
const DARK_STEEL: Paint = { surface: 'metalRoof', color: 0x24282e };
const ORANGE_CONE: Paint = { surface: 'terracottaBrick', color: 0xd95f18 };
const CRATE_BLUE: Paint = { surface: 'plain', color: 0x2e5c8a };
const UP: V3 = [0, 1, 0];

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['custom/northeast-diy']?.polygon[0] ?? [[-10.5, -11.5], [10.5, -11.5], [10.5, 11.5], [-10.5, 11.5]];
  const terrain = groundRange(site.ground, samplePoints(outer, 4));
  const footing = Math.min(-1.0, terrain.min - 1.2);
  // Anchor ground is ~30.5m; west halfpipe side sits around -0.25..-0.35 relative, east rim rises to +0.45.
  // Seating the slab at padY = -0.02 keeps center & west halfpipe flush within 0.30m of lawn while
  // framing the uphill east perimeter with a neat concrete retaining curb.
  const padY = -0.02;

  // 1. Weathered Poured Concrete DIY Slab (-10.2..10.2 x -11.2..11.2) + flush perimeter transitions to lawn.
  kit.box([-10.2, footing, -11.2], [10.2, padY, 11.2], PATCH_CRETE, { top: CONCRETE_SLAB });
  // East retaining edge curb where natural hillside rises slightly above slab.
  kit.box([9.85, padY, -11.2], [10.3, Math.max(padY + 0.36, terrain.max + 0.14), 11.2], PATCH_CRETE, { top: CONCRETE_SLAB });
  // West, South, and North bevel entry aprons meeting ground cleanly so skaters roll right in off paths.
  kit.poly([[-12.8, site.ground(-12.8, 0) - 0.04, -11.2], [-12.8, site.ground(-12.8, 0) - 0.04, 11.2], [-10.2, padY, 11.2], [-10.2, padY, -11.2]], PATCH_CRETE, UP);
  kit.poly([[-10.2, padY, 11.2], [-10.2, site.ground(0, 13.5) - 0.04, 13.5], [10.2, site.ground(0, 13.5) - 0.04, 13.5], [10.2, padY, 11.2]], PATCH_CRETE, UP);
  kit.poly([[-10.2, site.ground(0, -13.5) - 0.04, -13.5], [-10.2, padY, -11.2], [10.2, padY, -11.2], [10.2, site.ground(0, -13.5) - 0.04, -13.5]], PATCH_CRETE, UP);
  // Hand-painted UMass maroon DIY line across center aisle.
  kit.poly([[-1.1, padY + 0.01, -10.8], [-1.1, padY + 0.01, 10.8], [-0.85, padY + 0.01, 10.8], [-0.85, padY + 0.01, -10.8]], MAROON_PAINT, UP);

  // 2. Wooden Mini-Ramp Halfpipe ("UMass Skate Club" flagship feature, x = -9.6..-2.0, z = -10.6..4.6).
  const hpX0 = -9.6;
  const hpX1 = -2.0;
  const hpHeight = 1.72;
  const hpTopY = padY + hpHeight;
  const flatZ0 = -4.6;
  const flatZ1 = -0.2; // 4.4m flat bottom!
  const deckNZ = -10.6;
  const lipNZ = -8.6;   // 4.0m curved north transition!
  const lipSZ = 3.8;    // 4.0m curved south transition!
  const deckSZ = 5.6;
  const segs = 9;

  // Flat bottom plywood sheet.
  kit.poly([[hpX0, padY + 0.02, flatZ0], [hpX0, padY + 0.02, flatZ1], [hpX1, padY + 0.02, flatZ1], [hpX1, padY + 0.02, flatZ0]], MASONITE_RAMP, UP);
  // Slight entry rollover taper onto flat bottom from side concrete.
  kit.poly([[hpX1, padY + 0.02, flatZ0], [hpX1, padY + 0.02, flatZ1], [hpX1 + 0.35, padY, flatZ1], [hpX1 + 0.35, padY, flatZ0]], FRAME_WOOD, UP);

  // Curved transition builder helper (quarter-ellipse profile for buttery pump up to vertical lip).
  const buildTransitionZ = (zFlat: number, zLip: number, faceSign: 1 | -1) => {
    const span = Math.abs(zLip - zFlat);
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const a0 = t0 * (Math.PI * 0.5);
      const a1 = t1 * (Math.PI * 0.5);
      const z0 = zFlat + faceSign * Math.sin(a0) * span;
      const z1 = zFlat + faceSign * Math.sin(a1) * span;
      const y0 = padY + 0.02 + (1 - Math.cos(a0)) * (hpHeight - 0.02);
      const y1 = padY + 0.02 + (1 - Math.cos(a1)) * (hpHeight - 0.02);
      const za = Math.min(z0, z1), zb = Math.max(z0, z1);
      const ya = z0 < z1 ? y0 : y1, yb = z0 < z1 ? y1 : y0;
      kit.poly([[hpX0, ya, za], [hpX0, yb, zb], [hpX1, yb, zb], [hpX1, ya, za]], MASONITE_RAMP, UP);
    }
  };
  buildTransitionZ(flatZ0, lipNZ, -1); // North quarter transition
  buildTransitionZ(flatZ1, lipSZ, 1);  // South quarter transition

  // Solid wooden framing flanks + top decks + UMass Skate Club side decal banners.
  kit.box([hpX0, padY, deckNZ], [hpX1, hpTopY, lipNZ], FRAME_WOOD, { top: PLYWOOD_DECK });
  kit.box([hpX0, padY, lipSZ], [hpX1, hpTopY, deckSZ], FRAME_WOOD, { top: PLYWOOD_DECK });
  // East & west 2x4 framed side skirts + painted UMass maroon DIY stripe + Club sign!
  kit.box([hpX0 - 0.14, padY, lipNZ], [hpX0, hpTopY, lipSZ], FRAME_WOOD, { top: PLYWOOD_DECK });
  kit.box([hpX1, padY, lipNZ], [hpX1 + 0.14, hpTopY, lipSZ], FRAME_WOOD, { top: PLYWOOD_DECK });
  kit.wall(hpX1 + 0.15, flatZ1, hpX1 + 0.15, flatZ0, padY + 0.9, padY + 1.55, MAROON_PAINT);
  kit.decal('umassSkateClubSign', [hpX1 + 0.16, padY + 1.0, (flatZ0 + flatZ1) * 0.5], [1, 0, 0], 4.2, 0.95);
  kit.wall(hpX0 - 0.15, flatZ0, hpX0 - 0.15, flatZ1, padY + 0.9, padY + 1.55, MAROON_PAINT);
  kit.decal('umassSkateClubSign', [hpX0 - 0.16, padY + 1.0, (flatZ0 + flatZ1) * 0.5], [-1, 0, 0], 4.2, 0.95);

  // Exposed DIY wood under-deck rib studs along north/south decks + 2x4 safety railings on back edges.
  for (const [rz, postsZ] of [[deckNZ + 0.12, deckNZ + 0.12], [deckSZ - 0.12, deckSZ - 0.12]] as const) {
    kit.box([hpX0 + 0.1, hpTopY + 0.85, rz - 0.05], [hpX1 - 0.1, hpTopY + 0.93, rz + 0.05], FRAME_WOOD);
    for (let px = hpX0 + 0.25; px <= hpX1 - 0.2; px += 1.8) {
      kit.box([px - 0.05, hpTopY, postsZ - 0.05], [px + 0.05, hpTopY + 0.86, postsZ + 0.05], FRAME_WOOD);
    }
  }
  // Galvanized steel coping pipes along both North & South lips + grindable coping rails.
  kit.beam([hpX0 + 0.05, hpTopY + 0.02, lipNZ + 0.05], [hpX1 - 0.05, hpTopY + 0.02, lipNZ + 0.05], 0.09, GALV_STEEL);
  kit.beam([hpX0 + 0.05, hpTopY + 0.02, lipSZ - 0.05], [hpX1 - 0.05, hpTopY + 0.02, lipSZ - 0.05], 0.09, GALV_STEEL);
  kit.rail([hpX0 + 0.05, hpTopY + 0.03, lipNZ + 0.05], [hpX1 - 0.05, hpTopY + 0.03, lipNZ + 0.05], 'coping', 'DIY Mini-Ramp');
  kit.rail([hpX0 + 0.05, hpTopY + 0.03, lipSZ - 0.05], [hpX1 - 0.05, hpTopY + 0.03, lipSZ - 0.05], 'coping', 'DIY Mini-Ramp');

  // 3. Quick-Crete Quarter Bank + Jersey Barrier (NE quadrant x = 5.4..9.6, z = -10.4..-2.8, facing west).
  const qbH = 1.24;
  const qbTopY = padY + qbH;
  const qbZ0 = -10.4;
  const qbZ1 = -2.8;
  const qbSegs = 6;
  for (let i = 0; i < qbSegs; i++) {
    const t0 = i / qbSegs;
    const t1 = (i + 1) / qbSegs;
    const a0 = t0 * (Math.PI * 0.5);
    const a1 = t1 * (Math.PI * 0.5);
    const x0 = 5.4 + Math.sin(a0) * 3.1;
    const x1 = 5.4 + Math.sin(a1) * 3.1;
    const y0 = padY + 0.01 + (1 - Math.cos(a0)) * (qbH - 0.01);
    const y1 = padY + 0.01 + (1 - Math.cos(a1)) * (qbH - 0.01);
    kit.poly([[x0, y0, qbZ0], [x0, y0, qbZ1], [x1, y1, qbZ1], [x1, y1, qbZ0]], PATCH_CRETE, UP);
  }
  kit.box([8.5, padY, qbZ0], [9.8, qbTopY, qbZ1], CONCRETE_SLAB);
  // Painted Jersey coping curb backing + galvanized coping rail.
  kit.box([9.2, qbTopY, qbZ0], [9.8, qbTopY + 0.35, qbZ1], MAROON_PAINT);
  kit.beam([8.52, qbTopY + 0.02, qbZ0 + 0.1], [8.52, qbTopY + 0.02, qbZ1 - 0.1], 0.085, GALV_STEEL);
  kit.rail([8.52, qbTopY + 0.03, qbZ0 + 0.1], [8.52, qbTopY + 0.03, qbZ1 - 0.1], 'coping', 'DIY Quarter Bank');
  kit.wall(5.4, qbZ1, 8.5, qbZ1, padY, qbTopY, PATCH_CRETE); // south vertical wing
  kit.wall(8.5, qbZ0, 5.4, qbZ0, padY, qbTopY, PATCH_CRETE); // north vertical wing

  // 4. Portable Wood Funbox / A-Frame Ledge Box with Down Rail (x = 0.6..4.8, z = -0.5..6.8).
  const fbTopY = padY + 0.52;
  kit.box([0.6, padY, 1.4], [4.6, fbTopY, 4.9], FRAME_WOOD, { top: PLYWOOD_DECK });
  // North & south plywood kicker ramps onto funbox deck.
  kit.poly([[0.6, padY, -0.4], [0.6, fbTopY, 1.4], [4.6, fbTopY, 1.4], [4.6, padY, -0.4]], MASONITE_RAMP, UP);
  kit.poly([[0.6, fbTopY, 4.9], [0.6, padY, 6.7], [4.6, padY, 6.7], [4.6, fbTopY, 4.9]], MASONITE_RAMP, UP);
  // Angle-iron waxed ledge along the west edge of the funbox + overhead DIY A-frame rail on the east edge.
  kit.box([0.58, fbTopY - 0.04, 1.4], [0.72, fbTopY + 0.02, 4.9], DARK_STEEL);
  kit.rail([0.65, fbTopY + 0.02, 1.45], [0.65, fbTopY + 0.02, 4.85], 'ledge', 'DIY Funbox');
  // A-frame welded rail running up-across-down along x = 4.25.
  kit.beam([4.25, padY + 0.36, -0.2], [4.25, fbTopY + 0.36, 1.4], 0.07, DARK_STEEL);
  kit.beam([4.25, fbTopY + 0.36, 1.4], [4.25, fbTopY + 0.36, 4.9], 0.07, DARK_STEEL);
  kit.beam([4.25, fbTopY + 0.36, 4.9], [4.25, padY + 0.36, 6.5], 0.07, DARK_STEEL);
  kit.box([4.21, padY, -0.15], [4.29, padY + 0.36, -0.07], DARK_STEEL);
  kit.box([4.21, fbTopY, 1.42], [4.29, fbTopY + 0.36, 1.50], DARK_STEEL);
  kit.box([4.21, fbTopY, 4.80], [4.29, fbTopY + 0.36, 4.88], DARK_STEEL);
  kit.box([4.21, padY, 6.37], [4.29, padY + 0.36, 6.45], DARK_STEEL);
  kit.rail([4.25, padY + 0.36, -0.2], [4.25, fbTopY + 0.36, 1.4], 'rail', 'DIY A-Frame');
  kit.rail([4.25, fbTopY + 0.36, 1.4], [4.25, fbTopY + 0.36, 4.9], 'rail', 'DIY A-Frame');
  kit.rail([4.25, fbTopY + 0.36, 4.9], [4.25, padY + 0.36, 6.5], 'rail', 'DIY A-Frame');

  // 5. Portable Wooden Kicker Launch Ramp + Welded Steel Flatbar (South street runway, z = 7.4..10.2).
  // Kicker facing east (+X) at x = -8.2..-5.8 launching over/onto the flatbar line!
  const kickTop = padY + 0.58;
  kit.poly([[-8.2, padY, 7.6], [-8.2, padY, 9.8], [-5.8, kickTop, 9.8], [-5.8, kickTop, 7.6]], MASONITE_RAMP, UP);
  kit.box([-5.8, padY, 7.6], [-5.5, kickTop, 9.8], FRAME_WOOD);
  // Welded DIY flatbar rail along x = -3.6..2.4, z = 8.9.
  const fbH = padY + 0.40;
  kit.beam([-3.6, fbH, 8.9], [2.4, fbH, 8.9], 0.075, DARK_STEEL);
  kit.box([-3.55, padY, 8.75], [-3.40, padY + 0.03, 9.05], DARK_STEEL);
  kit.box([-3.50, padY, 8.86], [-3.44, fbH, 8.94], DARK_STEEL);
  kit.box([2.20, padY, 8.75], [2.35, padY + 0.03, 9.05], DARK_STEEL);
  kit.box([2.25, padY, 8.86], [2.31, fbH, 8.94], DARK_STEEL);
  kit.rail([-3.6, fbH, 8.9], [2.4, fbH, 8.9], 'rail', 'DIY Flatbar');

  // 6. Low Plywood Manual Pad & Slappy Red Parking Curb (East lane, x = 6.2..9.4, z = -0.6..6.8).
  const curbY = padY + 0.30;
  kit.box([6.4, padY, 0.0], [9.4, curbY, 6.2], FRAME_WOOD, { top: PLYWOOD_DECK });
  kit.box([6.35, padY, 0.0], [6.65, curbY + 0.04, 6.2], MAROON_PAINT);
  kit.rail([6.5, curbY + 0.04, 0.08], [6.5, curbY + 0.04, 6.12], 'ledge', 'DIY Slappy Curb');

  // 7. DIY Hand-Painted UMass Skate Club Signboard, Milk Crates, & Traffic Cones at SW entrance.
  kit.box([-9.2, padY, 10.6], [-6.6, padY + 1.35, 10.85], FRAME_WOOD);
  kit.decal('umassSkateClubSign', [-7.9, padY + 0.92, 10.88], [0, 0, 1], 2.4, 0.55);
  // Plastic milk crates & stacked orange traffic cones beside the entrance sign (low DIY detail).
  kit.box([-5.9, padY, 10.3], [-5.45, padY + 0.38, 10.75], CRATE_BLUE);
  kit.box([-5.35, padY, 10.4], [-4.95, padY + 0.38, 10.80], CRATE_BLUE);
  for (const [cx, cz] of [[4.2, 9.8], [9.3, 9.2], [-9.4, -10.8]] as const) {
    kit.box([cx - 0.22, padY, cz - 0.22], [cx + 0.22, padY + 0.05, cz + 0.22], ORANGE_CONE);
    kit.pyramid(cx, cz, 0.30, 0.30, padY + 0.05, padY + 0.65, ORANGE_CONE);
  }
};

export default build;
