import type { LandmarkBuilder, LandmarkKit, Paint, Ring, V3 } from './kit';
import { groundRange, scaleRing } from './kit';

/**
 * South College — restored 1885 Richardsonian Romanesque red-brick academic hall
 * with a warm dark-stone water table, continuous gabled wall dormers along
 * the slate pitched roof, arched/linteled multi-pane windows, central stair
 * porch at [35.6, 18.38], and the darker modern brick annex.
 */

const HISTORIC_BRICK: Paint = { surface: 'georgianBrick', color: 0xa24d3d };
const ANNEX_BRICK: Paint = { surface: 'brick', color: 0xa85241 };
const STONE_FOUNDATION: Paint = { surface: 'granite', color: 0x787066 };
const STONE_TRIM: Paint = { surface: 'concrete', color: 0xc2b9aa };
const SLATE: Paint = { surface: 'slate', color: 0x52565c };
const GLASS: Paint = { surface: 'curtain', color: 0x2a3946 };
const ROOF_DARK: Paint = { surface: 'metalRoof', color: 0x62666c };

/** Row of pitched brick wall dormers rising cleanly through the slate roof slope. */
function wallDormers(
  kit: LandmarkKit,
  xs: number[],
  zEave: number,
  dir: 1 | -1,
  eaveY: number,
) {
  const depth = 2.6;
  const zBack = zEave - dir * depth;
  const z0 = Math.min(zEave, zBack), z1 = Math.max(zEave, zBack);
  const faceN: V3 = [0, 0, dir];
  for (const x of xs) {
    const hw = 1.65;
    kit.box([x - hw, eaveY - 0.1, z0], [x + hw, eaveY + 1.85, z1], HISTORIC_BRICK);
    kit.roof({
      x0: x - hw - 0.1, x1: x + hw + 0.1, z0, z1,
      along: 'z', eave: eaveY + 1.85, ridge: eaveY + 3.15,
      ends: ['gable', 'gable'], surface: 'slate', color: 0x52565c, gableWall: HISTORIC_BRICK,
    });
    kit.decal('sashWindow', [x - 0.55, eaveY + 0.9, zEave + dir * 0.04], faceN, 0.85, 1.45);
    kit.decal('sashWindow', [x + 0.55, eaveY + 0.9, zEave + dir * 0.04], faceN, 0.85, 1.45);
  }
}

/** Framed sash windows with stone lintels & sills along a Z-facing wall. */
function zWindows(kit: LandmarkKit, xs: number[], zFace: number, dir: 1 | -1, ys: number[]) {
  const faceN: V3 = [0, 0, dir];
  const off = dir * 0.05;
  for (const y of ys) {
    for (const x of xs) {
      kit.box([x - 0.82, y + 0.96, zFace - 0.04], [x + 0.82, y + 1.18, zFace + 0.06], STONE_TRIM);
      kit.box([x - 0.78, y - 1.1, zFace - 0.04], [x + 0.78, y - 0.94, zFace + 0.05], STONE_TRIM);
      kit.decal('sashWindow', [x, y, zFace + off], faceN, 1.35, 1.9);
    }
  }
}

const build: LandmarkBuilder = (kit, site) => {
  const { min } = groundRange(site.ground, [[-46, -16], [46, -16], [-46, 18], [46, 18]]);
  const floor = Math.min(0, site.ground(0, 0));
  const footing = min - 1.5;

  // 1. 1885 Historic Romanesque East Wing (x -3.2..43.5, z -13.1..17.5).
  const plinthTop = floor + 1.45;
  const eastEave = floor + 10.6;
  const eastPeak = floor + 15.6;

  // Dark warm ashlar stone foundation kept flush around the entrance x 34..37.2.
  kit.box([-3.2, footing, -13.1], [34.0, plinthTop, 17.5], STONE_FOUNDATION);
  kit.box([37.2, footing, -13.1], [43.5, plinthTop, 17.5], STONE_FOUNDATION);
  kit.box([33.8, footing, -13.1], [37.4, floor + 0.15, 17.5], STONE_FOUNDATION);
  kit.box([-3.2, plinthTop, -13.1], [43.5, eastEave, 17.5], HISTORIC_BRICK);
  kit.box([-3.4, eastEave - 0.3, -13.3], [43.7, eastEave + 0.15, 17.7], STONE_TRIM, { top: SLATE });
  kit.roof({
    x0: -3.2, x1: 43.5, z0: -13.1, z1: 17.5,
    along: 'x', eave: eastEave, ridge: eastPeak,
    ends: ['gable', 'gable'], surface: 'slate', color: 0x52565c, gableWall: HISTORIC_BRICK,
  });

  // Prominent East Tower at x 32.1..45.7, z -15.4..18.3 overlooking the oval walk.
  const towerEave = floor + 14.4;
  const towerPeak = floor + 18.8;
  kit.box([32.1, floor + 0.15, -15.4], [45.7, floor + 1.45, 17.2], STONE_FOUNDATION);
  kit.box([32.1, floor + 1.45, -15.4], [45.7, towerEave, 18.3], HISTORIC_BRICK);
  kit.box([31.9, towerEave - 0.35, -15.6], [45.9, towerEave + 0.15, 18.5], STONE_TRIM, { top: SLATE });
  kit.roof({
    x0: 32.1, x1: 45.7, z0: -15.4, z1: 18.3,
    along: 'z', eave: towerEave, ridge: towerPeak,
    ends: ['gable', 'gable'], surface: 'slate', color: 0x52565c, gableWall: HISTORIC_BRICK,
  });

  // Brick chimneys on the ridge.
  for (const cx of [14.0, 29.0]) {
    kit.box([cx - 0.9, eastPeak - 1.5, -1.2], [cx + 0.9, eastPeak + 2.4, 1.2], HISTORIC_BRICK, { top: STONE_TRIM });
  }

  // Row of classic brick wall-dormers along BOTH long north (+Z) and south (-Z) eaves.
  const dormerXs = [-0.5, 5.5, 11.5, 17.5, 23.5, 29.5];
  wallDormers(kit, dormerXs, 17.5, 1, eastEave);
  wallDormers(kit, dormerXs, -13.1, -1, eastEave);

  // Historic multi-pane sash windows with warm stone lintels & sills.
  zWindows(kit, dormerXs, 17.5, 1, [floor + 3.6, floor + 7.4]);
  zWindows(kit, dormerXs, -13.1, -1, [floor + 3.6, floor + 7.4]);
  for (const x of [39.0]) {
    zWindows(kit, [x - 2.4, x + 2.4], 18.3, 1, [floor + 7.4, floor + 11.4]);
  }
  for (const z of [-9.5, -2.5, 4.5, 11.5]) {
    kit.decal('sashWindow', [45.75, floor + 3.6, z], [1, 0, 0], 1.35, 1.9);
    kit.decal('sashWindow', [45.75, floor + 7.4, z], [1, 0, 0], 1.35, 1.9);
    kit.decal('sashWindow', [45.75, floor + 11.4, z], [1, 0, 0], 1.35, 1.9);
  }

  // Stone front entry surround at ENTRANCES [35.6, 18.38] keeping [34.0..37.2, 18.38..21.5] clear.
  kit.box([33.2, floor + 2.8, 17.9], [38.0, floor + 3.35, 19.3], STONE_TRIM);
  kit.box([33.0, floor, 18.1], [33.8, floor + 2.9, 19.1], STONE_FOUNDATION);
  kit.box([37.4, floor, 18.1], [38.2, floor + 2.9, 19.1], STONE_FOUNDATION);
  kit.decal('arch', [35.6, floor + 1.5, 18.36], [0, 0, 1], 2.5, 2.7);

  // 2. Modern brick + glazed West Wing annex (x -46.1..-3.2, z -16.3..13.5).
  const westWing: Ring = [[-46.1, -16.3], [-3.2, -16.3], [-3.2, 13.5], [-33.6, 13.5], [-33.6, 11.7], [-46.1, 11.7]];
  kit.prism([westWing], footing, floor + 0.9, STONE_FOUNDATION, { top: ROOF_DARK });
  kit.prism([westWing], floor + 0.9, floor + 14.2, ANNEX_BRICK, { top: ROOF_DARK });
  kit.prism([scaleRing(westWing, 0.96)], floor + 14.2, floor + 15.1, SLATE, { top: ROOF_DARK });

  for (const [y0, y1] of [[floor + 2.2, floor + 4.4], [floor + 6.0, floor + 8.2], [floor + 9.8, floor + 12.1]] as const) {
    kit.box([-44.5, y0, 13.38], [-5.2, y1, 13.62], GLASS);
    kit.box([-44.5, y0, -16.42], [-5.2, y1, -16.18], GLASS);
    kit.box([-46.22, y0, -14.2], [-45.98, y1, 11.0], GLASS);
  }
  for (let x = -40; x <= -10; x += 6) {
    kit.box([x - 0.5, footing, 13.2], [x + 0.5, floor + 14.2, 13.75], ANNEX_BRICK);
    kit.box([x - 0.5, footing, -16.55], [x + 0.5, floor + 14.2, -16.0], ANNEX_BRICK);
  }
};

export default build;
