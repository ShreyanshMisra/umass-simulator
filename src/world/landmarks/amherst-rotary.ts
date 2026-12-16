import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Amherst Rotary (Triangle St & East Pleasant St): terracotta-red brick paver
 * roundabout apron surrounding a granite-curbed planted center island with a
 * light stone curb ring, warm brown mulch bed, central low-poly tree, layered
 * shrubs/ornamental grasses, carved "AMHERST" welcome sign, and chevron posts.
 *
 * Local frame: centered inside the Triangle St / E. Pleasant St roundabout
 * island at [607.5, 782.0], rotY = 0.
 */

const BRICK_APRON: Paint = { surface: 'pavers', color: 0xc27a6a };
const GRANITE: Paint = { surface: 'granite', color: 0xd2ccc1 };
const FIELDSTONE: Paint = { surface: 'granite', color: 0x857d72 };
const MULCH: Paint = { surface: 'plain', color: 0x563f2d };
const TRUNK: Paint = { surface: 'massTimber', color: 0x6b4c35 };
const CANOPY_GREEN: Paint = { surface: 'foliage', color: 0x5b7a3d };
const CANOPY_AMBER: Paint = { surface: 'foliage', color: 0xb87634 };
const SHRUB_DARK: Paint = { surface: 'foliage', color: 0x486432 };
const GRASS_TAN: Paint = { surface: 'foliage', color: 0x9b8a4b };
const POST: Paint = { surface: 'massTimber', color: 0x9b7e5c };
const CHEVRON_BG: Paint = { surface: 'plain', color: 0xf4f2ea };
const CHEVRON_BLACK: Paint = { surface: 'plain', color: 0x24282c };

function discRing(r: number, n = 18): Ring {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}

const build: LandmarkBuilder = (kit, site) => {
  const terrain = groundRange(site.ground, samplePoints([[-11, -11], [11, -11], [11, 11], [-11, 11]], 4));
  const roadY = terrain.max;
  const footing = terrain.min - 1.0;

  // 1. Terracotta-Brick Paver Roundabout Ring Apron (r = 11.4m)
  kit.prism([discRing(11.4, 20)], footing, roadY + 0.05, BRICK_APRON, { top: BRICK_APRON });

  // 2. Light Granite Curb Ring + Warm Brown Mulch Planter Bed
  kit.prism([discRing(6.35, 18)], footing, roadY + 0.34, GRANITE, { top: GRANITE });
  kit.prism([discRing(5.85, 16)], roadY + 0.22, roadY + 0.48, FIELDSTONE, { top: MULCH });
  kit.prism([discRing(5.4, 16)], roadY + 0.35, roadY + 0.56, MULCH, { top: MULCH });

  // 3. Central Low-Poly Rounded Multi-Lobe Deciduous Tree
  const cy = site.ground(0, 0);
  kit.beam([0, cy + 0.4, 0], [0, cy + 2.6, 0], 0.24, TRUNK);
  kit.beam([0, cy + 2.0, 0], [0.7, cy + 3.2, 0.4], 0.12, TRUNK);
  kit.beam([0, cy + 2.1, 0], [-0.6, cy + 3.1, -0.5], 0.12, TRUNK);
  const roundedCrown = (cx: number, cz: number, yBase: number, r: number, h: number, paint: Paint) => {
    const r0 = discRing(r * 0.62, 7).map(([x, z]): [number, number, number] => [cx + x, yBase, cz + z]);
    const r1 = discRing(r, 7).map(([x, z]): [number, number, number] => [cx + x, yBase + h * 0.36, cz + z]);
    const r2 = discRing(r * 0.84, 7).map(([x, z]): [number, number, number] => [cx + x, yBase + h * 0.72, cz + z]);
    const r3 = discRing(r * 0.32, 7).map(([x, z]): [number, number, number] => [cx + x, yBase + h, cz + z]);
    kit.loft(r0, r1, paint, [cx, yBase, cz]);
    kit.loft(r1, r2, paint, [cx, yBase + h * 0.4, cz]);
    kit.loft(r2, r3, paint, [cx, yBase + h * 0.75, cz]);
    kit.poly(r3, paint, [0, 1, 0]);
  };
  roundedCrown(0, 0, cy + 2.2, 2.0, 2.8, CANOPY_GREEN);
  roundedCrown(0.55, 0.35, cy + 2.9, 1.45, 2.4, CANOPY_AMBER);
  roundedCrown(-0.6, -0.35, cy + 2.4, 1.35, 2.1, SHRUB_DARK);

  // 4. Layered Shrubs & Ornamental Grasses around the Mulch Bed (clear of AMHERST sign)
  const plantings: readonly [number, number, number, number, Paint][] = [
    [2.3, -1.6, 1.5, 1.3, SHRUB_DARK],
    [-2.4, -1.2, 1.6, 1.4, CANOPY_GREEN],
    [1.4, 1.8, 1.4, 1.1, GRASS_TAN],
    [-0.4, -2.8, 1.7, 1.3, SHRUB_DARK],
    [3.5, 0.9, 1.3, 1.0, GRASS_TAN],
    [-3.6, 0.6, 1.3, 1.0, GRASS_TAN],
    [0.5, 3.6, 1.1, 0.9, SHRUB_DARK],
    [-1.2, 1.5, 1.2, 0.9, GRASS_TAN],
  ];
  for (const [px, pz, w, h, paint] of plantings) {
    const py = site.ground(px, pz) + 0.48;
    kit.pyramid(px, pz, w, w, py, py + h, paint);
  }

  // 5. Carved "AMHERST" Town Welcome Sign on Timber Posts facing S-W Approach
  const sg = site.ground(-2.5, 3.2);
  for (const dx of [-3.4, -1.6]) {
    kit.beam([dx, sg - 0.2, 3.2], [dx, sg + 1.55, 3.2], 0.11, POST);
  }
  kit.box([-3.65, sg + 0.65, 3.12], [-1.35, sg + 1.48, 3.28], GRANITE, { skip: [] });
  kit.decal('rotarySign', [-2.5, sg + 1.06, 3.3], [0, 0, 1], 2.2, 0.72);
  kit.decal('rotarySign', [-2.5, sg + 1.06, 3.1], [0, 0, -1], 2.2, 0.72);

  // 6. Roundabout Chevron Arrow Signposts
  for (const [cx, cz, ry] of [[1.4, 3.8, 0.3], [-1.8, -3.8, Math.PI + 0.3]] as const) {
    const cg = site.ground(cx, cz);
    kit.at(cx, 0, cz, ry, () => {
      kit.beam([0, cg - 0.2, 0], [0, cg + 2.2, 0], 0.07, CHEVRON_BLACK);
      kit.box([-0.42, cg + 1.55, -0.04], [0.42, cg + 2.25, 0.04], CHEVRON_BG, { skip: [] });
      kit.box([-0.14, cg + 1.7, -0.05], [0.22, cg + 2.1, 0.05], CHEVRON_BLACK, { skip: [] });
    });
  }
};

export default build;
