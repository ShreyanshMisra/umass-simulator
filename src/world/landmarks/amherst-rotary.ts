import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

/**
 * Amherst Rotary (Triangle St & East Pleasant St): terracotta-red brick paver
 * roundabout apron surrounding a granite-curbed planted center island with a
 * fieldstone border, carved "AMHERST" town welcome sign, and black-and-white
 * chevron directional signposts.
 *
 * Local frame: centered inside the Triangle St / E. Pleasant St roundabout
 * island at [607.5, 782.0], rotY = 0.
 */

const BRICK_APRON: Paint = { surface: 'pavers', color: 0xc27a6a };
const GRANITE: Paint = { surface: 'granite', color: 0xcdc7bc };
const FIELDSTONE: Paint = { surface: 'granite', color: 0x797268 };
const MULCH: Paint = { surface: 'plain', color: 0x455336 };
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

  // 1. Terracotta-Brick Paver Roundabout Ring Apron (r = 11.4m, photo 02)
  kit.prism([discRing(11.4, 20)], footing, roadY + 0.05, BRICK_APRON, { top: BRICK_APRON });

  // 2. Granite-Curbed Central Raised Island with Fieldstone Planter Bed (r = 6.2m)
  kit.prism([discRing(6.3, 18)], footing, roadY + 0.32, GRANITE, { top: GRANITE });
  kit.prism([discRing(5.8, 16)], roadY + 0.2, roadY + 0.52, FIELDSTONE, { top: MULCH });

  // 3. Carved "AMHERST" Town Welcome Sign on Timber Posts facing S-W Approach (photo 02)
  const sg = site.ground(-2.5, 3.2);
  for (const dx of [-3.4, -1.6]) {
    kit.beam([dx, sg - 0.2, 3.2], [dx, sg + 1.55, 3.2], 0.11, POST);
  }
  kit.box([-3.65, sg + 0.65, 3.12], [-1.35, sg + 1.48, 3.28], GRANITE, { skip: [] });
  kit.decal('rotarySign', [-2.5, sg + 1.06, 3.3], [0, 0, 1], 2.2, 0.72);
  kit.decal('rotarySign', [-2.5, sg + 1.06, 3.1], [0, 0, -1], 2.2, 0.72);

  // 4. Roundabout Chevron Arrow Signposts (photo 02 center)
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
