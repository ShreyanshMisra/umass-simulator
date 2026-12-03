import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

const historicBrick: Paint = { surface: 'oldBrick', color: 0xbd6552 };
const modernBrick: Paint = { surface: 'terracottaBrick', color: 0xc25f49 };
const granite: Paint = { surface: 'granite' };
const zinc: Paint = { surface: 'zincPanel', color: 0xaab2bd };
const slate: Paint = { surface: 'slate', color: 0x5c5863 };
const glass: Paint = { surface: 'curtain', color: 0x7691a1 };
const darkGlass: Paint = { surface: 'warmGlass', color: 0x4e6472 };
const roofMembrane: Paint = { surface: 'concrete', color: 0xc9c6be };
const trim: Paint = { surface: 'buffLimestone', color: 0xd6ccb8 };

const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/495323096']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(ring, 2));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  // 1. Historic 1885 Romanesque Red-Brick Wing (east half: x = 2.3..43.6)
  const histEave = floor + 9.4;
  const histRidge = floor + 14.4;
  // Granite foundation plinth.
  kit.box([2.3, footing, -15.4], [43.6, floor + 1.1, 13.5], granite);
  // Main historic brick body.
  kit.box([2.3, floor + 1.1, -14.8], [43.2, histEave, 12.8], historicBrick);
  // East end cross-wing projecting slightly east (x = 32..45.7) with large gable end.
  kit.box([32.2, footing, -15.4], [45.6, histEave, 12.8], historicBrick);
  kit.roof({
    x0: 2.3, x1: 35.0, z0: -14.8, z1: 12.8,
    along: 'x', ends: ['gable', null], eave: histEave, ridge: histRidge,
    surface: 'slate', gableWall: historicBrick,
  });
  kit.roof({
    x0: 32.2, x1: 45.6, z0: -15.4, z1: 12.8,
    along: 'z', ends: ['gable', 'gable'], eave: histEave, ridge: histRidge + 0.4,
    surface: 'slate', gableWall: historicBrick,
  });

  // Historic south facade (z = +12.8): 3 prominent brick cross-gables & dark paired windows.
  for (const gx of [10.0, 20.5, 30.2]) {
    const w = gx > 28 ? 5.2 : 4.2;
    const gTop = gx > 28 ? histEave + 4.4 : histEave + 3.4;
    kit.box([gx - w, floor + 1.1, 12.82], [gx + w, histEave, 13.7], historicBrick);
    kit.roof({
      x0: gx - w, x1: gx + w, z0: 6.0, z1: 13.7,
      along: 'z', ends: [null, 'gable'], eave: histEave, ridge: gTop,
      surface: 'slate', gableWall: historicBrick,
    });
    kit.decal('sashWindow', [gx, histEave - 0.1, 13.74], [0, 0, 1], gx > 28 ? 2.6 : 1.9, 2.3, { color: 0x383c40 });
    kit.decal('sashWindow', [gx, floor + 3.4, 13.74], [0, 0, 1], 2.2, 2.1, { color: 0x383c40 });
  }
  // North facade (z = -14.8): 5 wall-dormer gables & paired windows facing Thompson/Du Bois walk.
  for (let i = 0; i < 5; i++) {
    const gx = 6.5 + i * 6.8;
    kit.box([gx - 1.9, histEave - 0.4, -15.2], [gx + 1.9, histEave + 0.6, -14.2], historicBrick);
    kit.roof({
      x0: gx - 1.9, x1: gx + 1.9, z0: -15.2, z1: -10.5,
      along: 'z', ends: ['gable', null], eave: histEave + 0.6, ridge: histEave + 2.9,
      surface: 'slate', gableWall: historicBrick,
    });
    kit.decal('sashWindow', [gx, histEave + 0.4, -15.24], [0, 0, -1], 1.6, 1.8, { color: 0x383c40 });
    kit.decal('sashWindow', [gx, floor + 6.4, -14.84], [0, 0, -1], 1.6, 2.0, { color: 0x383c40 });
    kit.decal('sashWindow', [gx, floor + 3.0, -14.84], [0, 0, -1], 1.6, 2.0, { color: 0x383c40 });
  }
  // East gable end windows (x = 45.6).
  kit.decal('bayArch', [45.64, floor + 9.2, -1.5], [1, 0, 0], 4.2, 3.0, { color: 0x383c40 });
  kit.decal('sashWindow', [45.64, floor + 4.4, -6.5], [1, 0, 0], 2.2, 2.4, { color: 0x383c40 });
  kit.decal('sashWindow', [45.64, floor + 4.4, 3.5], [1, 0, 0], 2.2, 2.4, { color: 0x383c40 });

  // Tall Romanesque south-east bell tower (x = 34.2..43.6, z = 8.5..18.3).
  const twrEave = floor + 17.8;
  kit.box([34.2, footing, 8.5], [43.6, floor + 1.2, 18.3], granite);
  kit.box([34.2, floor + 1.2, 8.5], [43.6, twrEave, 18.3], historicBrick);
  // Corner brick chimney/turret buttress on SE corner.
  kit.box([42.0, floor + 1.2, 16.7], [43.8, twrEave + 3.2, 18.4], historicBrick);
  // Steep pyramidal slate roof + intersecting dormered gables on the tower.
  kit.pyramid(38.9, 13.4, 9.8, 10.2, twrEave, twrEave + 6.8, slate);
  kit.roof({
    x0: 35.0, x1: 42.8, z0: 9.0, z1: 18.3,
    along: 'z', ends: ['gable', 'gable'], eave: twrEave - 0.5, ridge: twrEave + 4.2,
    surface: 'slate', gableWall: historicBrick,
  });
  kit.decal('sashWindow', [38.9, floor + 14.5, 18.34], [0, 0, 1], 1.8, 2.2, { color: 0x383c40 });
  kit.decal('sashWindow', [38.9, floor + 10.2, 18.34], [0, 0, 1], 1.8, 2.2, { color: 0x383c40 });
  kit.decal('portal', [35.6, floor + 2.6, 18.34], [0, 0, 1], 2.4, 3.2);

  // 2. Zinc-Shingle Middle Atrium Wing (x = -24.5 .. +2.3)
  const midRoof = floor + 12.8;
  // Recessed continuous glass ground floor base.
  kit.box([-24.5, footing, -14.8], [2.3, floor + 3.0, 10.8], darkGlass);
  // Upper 2 stories in textured charcoal zinc shingles overhanging the glazed base.
  kit.box([-24.2, floor + 3.0, -16.0], [1.2, midRoof, 11.6], zinc, { top: roofMembrane });
  // Vertical glass connector slots between zinc wing and adjacent brick wings.
  kit.box([1.2, footing, -15.6], [2.4, midRoof, 11.5], glass, { top: roofMembrane });
  kit.box([-25.2, footing, -15.6], [-24.0, midRoof, 11.5], glass, { top: roofMembrane });
  // 4 wide studio window bays per level on north and south zinc facades.
  for (const zSide of [-16.05, 11.65]) {
    const dir = Math.sign(zSide);
    for (let i = 0; i < 4; i++) {
      const wx = -21.8 + i * 6.0;
      for (const wy of [floor + 4.3, floor + 8.6]) {
        kit.wall(
          dir > 0 ? wx : wx + 4.0, zSide,
          dir > 0 ? wx + 4.0 : wx, zSide,
          wy, wy + 3.1, { ...glass, fit: [2, 1] },
        );
      }
    }
  }
  // Angled north-lit skylight ridge across the zinc wing roof (visible in aerial photo 07).
  kit.roof({
    x0: -23.0, x1: 1.0, z0: -4.0, z1: 3.0,
    along: 'x', ends: ['gable', 'gable'], eave: midRoof, ridge: midRoof + 2.2,
    surface: 'curtain', gableWall: trim,
  });

  // 3. Modern Red-Brick West Wing (2017 addition: x = -46.1 .. -24.5)
  const westRoof = floor + 14.4;
  // Ground floor dark zinc base + main 3-story red brick box.
  kit.box([-46.1, footing, -15.8], [-24.5, floor + 3.6, 12.6], zinc);
  kit.box([-46.1, floor + 3.6, -16.3], [-24.5, westRoof, 13.5], modernBrick, { top: roofMembrane });
  // Cantilevered upper glazed bay on the north-west corner (photo 08 left).
  kit.box([-46.2, floor + 6.6, -16.4], [-34.2, westRoof - 0.6, -5.0], glass, { top: modernBrick });
  for (let x = -45.6; x <= -34.6; x += 2.2) {
    kit.box([x - 0.08, floor + 6.6, -16.5], [x + 0.08, westRoof - 0.6, -16.3], zinc);
  }
  // Double-height recessed glass corner entrance on the south-west corner (photo 04 / 08 right).
  kit.box([-46.15, footing, 4.2], [-37.8, floor + 9.2, 13.55], darkGlass);
  kit.decal('door', [-42.2, floor + 1.5, 13.58], [0, 0, 1], 2.6, 2.9);
  // Crisp vertical punched window bays along the west, south, and north modern brick walls.
  for (let i = 0; i < 4; i++) {
    const z = -2.5 + i * 2.2;
    kit.wall(-46.16, z + 1.1, -46.16, z, floor + 4.6, floor + 8.2, { ...darkGlass, fit: [1, 1] });
    kit.wall(-46.16, z + 1.1, -46.16, z, floor + 9.6, floor + 13.2, { ...darkGlass, fit: [1, 1] });
  }
  for (let i = 0; i < 4; i++) {
    const x = -35.8 + i * 2.7;
    kit.wall(x, 13.55, x + 1.3, 13.55, floor + 4.6, floor + 8.2, { ...darkGlass, fit: [1, 1] });
    kit.wall(x, 13.55, x + 1.3, 13.55, floor + 9.6, floor + 13.2, { ...darkGlass, fit: [1, 1] });
  }
  // Rooftop mechanical screen penthouse.
  kit.box([-33.5, westRoof, -7.5], [-19.5, westRoof + 3.2, 6.5], { surface: 'ribs', color: 0xbec2c4 }, { top: roofMembrane });
};

export default build;
