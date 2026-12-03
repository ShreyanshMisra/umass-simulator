import { groundRange, insideRing, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Murray D. Lincoln Campus Center (Marcel Breuer, 1970). A board-formed
 * concrete slab of hotel and office floors lifted on pilotis over a roof
 * plaza, with a grid of deep sculpted window frames, blank stair-shaft ends
 * whose base kicks out at an angle, and a two-storey lattice-screened crown.
 * The low podium below (the Blue Wall concourse) carries the plaza and its
 * concrete skylight pyramids.
 *
 * Local frame: +X points north, +Z east along the slab.
 */

const CONCRETE: Paint = { surface: 'concrete', color: 0xdedcd6 };
const GRID: Paint = { surface: 'panelGrid', color: 0xe8e6e0 };
const SCREEN: Paint = { surface: 'ribs', color: 0xe4e2dc };
const DARK: Paint = { surface: 'storefront', glow: 0.18 };

const SLAB = { x0: -10.8, x1: 9.0, z0: -30.8, z1: 34.2 };

const build: LandmarkBuilder = (kit, site) => {
  const podium: Ring = site.footprints['way/30698361']?.polygon[0] ?? [[-58, -42], [52, -38], [51, 40], [-46, 40]];
  const range = groundRange(site.ground, samplePoints(podium, 5));
  const deck = Math.max(0.2, groundRange(site.ground, samplePoints([[-30, -30], [40, -30], [40, 30], [-30, 30]], 6)).max + 0.15);
  const footing = range.min - 1;
  const height = site.footprints['way/30698361']?.height ?? 35;

  // Podium: concrete edge with glazed concourse frontage where the ground falls away.
  kit.prism([podium], footing, deck, CONCRETE, { top: { surface: 'pavers', color: 0xd6d2cc } });
  kit.wall(-55, -42.3, -46.5, -21.6, footing, deck - 0.8, DARK);
  kit.wall(51.9, -36, 51.9, 36, footing + 0.5, deck - 0.8, { surface: 'storefront', fit: [24, 1], glow: 0.18 });
  // Skylight pyramids and planter blocks on the plaza.
  for (const [x, z] of [[24, -18], [24, -8], [30, -13], [-24, 12], [-24, 22], [-30, 17], [32, 18], [-30, -22]] as const) {
    if (!insideRing(x, z, podium)) continue;
    kit.box([x - 1.6, deck, z - 1.6], [x + 1.6, deck + 0.5, z + 1.6], CONCRETE);
    kit.pyramid(x, z, 3.2, 3.2, deck + 0.5, deck + 2.0, { surface: 'concrete', color: 0xcfc9bc });
  }
  // Long sweep of steps outside the west podium wall reaching cleanly down to sloping terrain.
  kit.box([-50.7, footing, -18], [-46.0, deck, 34], CONCRETE, { top: { surface: 'pavers', color: 0xd6d2cc }, skip: ['bottom'] });
  for (let i = 0; i < 11; i++) {
    kit.box([-51.5 - i * 0.9, footing, -18 + Math.min(2.4, i * 0.3)], [-50.6 - i * 0.9, deck - (i + 1) * 0.48, 34], CONCRETE, { skip: ['bottom', 'east'] });
  }
  // East access steps along the Commonwealth Ave plaza frontage (where drop ~0.8..1.0 m).
  for (let i = 0; i < 3; i++) {
    kit.box([51.3 + i * 0.85, footing, -12], [52.2 + i * 0.85, deck - (i + 1) * 0.38, 12], CONCRETE, { skip: ['bottom', 'west'] });
  }

  // The slab.
  const { x0, x1, z0, z1 } = SLAB;
  const lift = deck + 5.2, crownBase = deck + height - 7, roof = deck + height;
  const floors = Math.round((crownBase - lift) / 3.2);
  // Pilotis and the recessed glazed lobby.
  for (let z = z0 + 3; z <= z1 - 3; z += 8.1) for (const x of [x0 + 1.2, x1 - 1.2]) {
    kit.box([x - 0.7, deck, z - 0.7], [x + 0.7, lift, z + 0.7], CONCRETE);
  }
  kit.box([x0 + 4, deck, z0 + 6], [x1 - 4, lift, z1 - 8], DARK, { skip: ['bottom', 'top'] });
  // Low entrance pavilion on the plaza, north of the slab.
  kit.box([x1 + 0.5, deck, z1 - 24], [x1 + 8, deck + 3.6, z1 - 14], CONCRETE, { top: { surface: 'concrete', color: 0xb8b2a6 } });
  kit.solidBox(x1 + 0.5, z1 - 24, x1 + 8, z1 - 14);
  // Window grid on the long faces, blank shafts at the ends.
  kit.box([x0, lift, z0 + 2], [x1, crownBase, z1 - 2], CONCRETE, { skip: ['top'] });
  kit.wall(x1 + 0.05, z1 - 2, x1 + 0.05, z0 + 2, lift, crownBase, { ...GRID, fit: [36, floors] });
  kit.wall(x0 - 0.05, z0 + 2, x0 - 0.05, z1 - 2, lift, crownBase, { ...GRID, fit: [36, floors] });
  // Projecting paired-window hoods cast the horizontal shadows on the hotel slab.
  for (const side of [-1, 1]) {
    const face = side < 0 ? x0 : x1;
    const outer = face + side * 0.50;
    for (let row = 1; row < floors; row++) {
      const y = lift + row * (crownBase - lift) / floors;
      for (let bay = 0; bay < 9; bay++) {
        const z = z0 + 2 + bay * (z1 - z0 - 4) / 9;
        const end = z + (z1 - z0 - 4) / 9 - 0.22;
        kit.poly([[face,y+0.5,z],[face,y+0.5,end],[outer,y,end],[outer,y,z]], CONCRETE, [side,1,0]);
      }
    }
  }
  for (const [za, zb, dir] of [[z0 - 1.2, z0 + 2, -1], [z1 - 2, z1 + 1.2, 1]] as const) {
    const xa = x0 + 2.5, xb = x1 - 2.5;
    kit.box([xa, deck, za], [xb, roof + 1.2, zb], CONCRETE, { top: { surface: 'concrete', color: 0xb8b2a6 } });
    // The splayed foot of each stair shaft.
    const zo = dir < 0 ? za - 3.5 : zb + 3.5, zi = dir < 0 ? za : zb;
    kit.poly([[xa, deck, zo], [xb, deck, zo], [xb, deck + 7, zi], [xa, deck + 7, zi]], CONCRETE, [0, 0.5, dir]);
    kit.poly([[xa, deck, zo], [xa, deck + 7, zi], [xa, deck, zi]], CONCRETE, [-1, 0, 0]);
    kit.poly([[xb, deck, zo], [xb, deck, zi], [xb, deck + 7, zi]], CONCRETE, [1, 0, 0]);
  }
  // Crown: two storeys stepped out behind a concrete lattice, set on a deep sill.
  kit.box([x0 - 1.2, crownBase - 0.6, z0 + 2], [x1 + 1.2, crownBase + 0.4, z1 - 2], CONCRETE, { skip: ['top'] });
  kit.box([x0 - 1.0, crownBase + 0.4, z0 + 2], [x1 + 1.0, roof - 0.6, z1 - 2], { surface: 'curtain', color: 0x8d9aa2 }, { skip: ['top', 'bottom'] });
  kit.wall(x1 + 1.25, z1 - 2, x1 + 1.25, z0 + 2, crownBase + 0.4, roof - 0.6, { ...SCREEN, fit: [40, 2] });
  kit.wall(x0 - 1.25, z0 + 2, x0 - 1.25, z1 - 2, crownBase + 0.4, roof - 0.6, { ...SCREEN, fit: [40, 2] });
  kit.box([x0 - 1.3, roof - 0.6, z0 + 2], [x1 + 1.3, roof, z1 - 2], CONCRETE, { top: { surface: 'concrete', color: 0xa9a399 } });
  kit.box([x0 + 4, roof, z0 + 14], [x1 - 4, roof + 3, z0 + 26], CONCRETE);
  kit.decal('campusCenterSign', [x1 + 8, deck + 2.7, z1 - 19], [1, 0, 0], 8.5, 0.9);
};

export default build;
