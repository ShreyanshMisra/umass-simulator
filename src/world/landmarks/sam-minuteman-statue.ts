import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring, type V3 } from './kit';

/**
 * Sam the Minuteman Statue & Circular Bluestone Overlook Plaza ("Isle of View"):
 * circular terraced bluestone terrace east of Old Chapel, four concentric east-facing
 * stone stair risers with black iron handrails, low curved fieldstone retaining wall,
 * grey granite inscription plinth, and bronze Revolutionary Minuteman statue with
 * musket and tricorne hat facing east toward Campus Pond.
 */

const BLUESTONE: Paint = { surface: 'slate', color: 0x767f88 };
const GRANITE: Paint = { surface: 'granite', color: 0xc2beb6 };
const FIELDSTONE: Paint = { surface: 'granite', color: 0x7d776d };
const BRONZE: Paint = { surface: 'plain', color: 0x3b352c };
const IRON: Paint = { surface: 'plain', color: 0x26292d };

function circleRing(radius: number, n = 14): Ring {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  });
}

const build: LandmarkBuilder = (kit, site) => {
  const terrain = groundRange(site.ground, samplePoints([[-7.5, -7.5], [7.5, -7.5], [7.5, 7.5], [-7.5, 7.5]], 3));
  const plazaY = terrain.max + 0.55;
  const footing = terrain.min - 1.2;

  // 1. Concentric circular bluestone plaza & five descending eastern stair tiers (photo 03)
  kit.prism([circleRing(5.4, 16)], footing, plazaY, FIELDSTONE, { top: BLUESTONE });
  for (let s = 1; s <= 5; s++) {
    const r = 5.4 + s * 0.52;
    const stepY = plazaY - s * 0.2;
    const arc: Ring = [];
    for (let k = -5; k <= 5; k++) {
      const a = (k / 5) * 0.92;
      arc.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    for (let k = 5; k >= -5; k--) {
      const a = (k / 5) * 0.92;
      arc.push([Math.cos(a) * (r - 0.58), Math.sin(a) * (r - 0.58)]);
    }
    kit.prism([arc], footing, stepY, FIELDSTONE, { top: BLUESTONE });
  }

  // Twin black tubular stair handrails along the east step approaches (photo 03)
  for (const sz of [-1.45, 1.45]) {
    kit.beam([4.8, plazaY, sz], [4.8, plazaY + 0.9, sz], 0.06, IRON);
    kit.beam([7.9, plazaY - 0.95, sz], [7.9, plazaY - 0.05, sz], 0.06, IRON);
    kit.beam([4.8, plazaY + 0.88, sz], [7.9, plazaY - 0.07, sz], 0.055, IRON);
    kit.rail([4.8, plazaY + 0.91, sz], [7.9, plazaY - 0.04, sz], 'rail', 'Sam Statue Rail');
  }

  // Low curved fieldstone garden border wall on the west half of the plaza (photos 03 & 06)
  for (let k = 0; k < 8; k++) {
    const a0 = Math.PI * (0.45 + (k / 8) * 1.1);
    const a1 = Math.PI * (0.45 + ((k + 1) / 8) * 1.1);
    const r = 5.25;
    kit.beam(
      [Math.cos(a0) * r, plazaY + 0.38, Math.sin(a0) * r],
      [Math.cos(a1) * r, plazaY + 0.38, Math.sin(a1) * r],
      0.72,
      FIELDSTONE,
    );
    kit.rail(
      [Math.cos(a0) * r, plazaY + 0.74, Math.sin(a0) * r],
      [Math.cos(a1) * r, plazaY + 0.74, Math.sin(a1) * r],
      'ledge',
      'Sam Statue Ledge',
    );
  }

  // 2. Central Tapered Grey Granite Pedestal (`MINUTEMAN GIFT - CLASS OF 1950`, photo 01)
  const pTop = plazaY + 1.55;
  kit.box([-0.72, plazaY - 0.1, -0.72], [0.72, pTop, 0.72], GRANITE, { skip: ['bottom'] });
  kit.box([-0.68, pTop, -0.68], [0.68, pTop + 0.16, 0.68], BRONZE, { skip: ['bottom'] });

  // 3. Sculpted Bronze Minuteman Statue facing East (+X toward Campus Pond, photo 01)
  const f = pTop + 0.16;
  // Legs & boots
  kit.beam([0.08, f, -0.16], [0.04, f + 0.88, -0.12], 0.17, BRONZE);
  kit.beam([-0.06, f, 0.16], [0.02, f + 0.88, 0.12], 0.17, BRONZE);
  // Tailored Revolutionary coat & chest
  kit.box([-0.18, f + 0.82, -0.26], [0.22, f + 1.62, 0.26], BRONZE);
  kit.box([-0.22, f + 0.56, -0.22], [-0.04, f + 0.9, 0.22], BRONZE);
  // Arms & upright long flintlock musket barrel at right hand (+Z)
  kit.beam([0.06, f + 1.48, 0.24], [0.24, f + 1.12, 0.26], 0.12, BRONZE);
  kit.beam([0.04, f + 1.48, -0.24], [0.18, f + 1.22, -0.1], 0.12, BRONZE);
  kit.beam([0.24, f + 0.12, 0.26], [0.24, f + 1.98, 0.24], 0.055, BRONZE);
  // Head & Iconic Tricorne Hat
  kit.box([-0.1, f + 1.64, -0.12], [0.15, f + 1.92, 0.12], BRONZE);
  const brim: V3[] = [[-0.24, f + 1.9, -0.24], [0.28, f + 1.9, 0.0], [-0.24, f + 1.9, 0.24]];
  kit.poly(brim, BRONZE, [0, 1, 0]);
  kit.pyramid(0.02, 0, 0.34, 0.34, f + 1.9, f + 2.1, BRONZE);
};

export default build;
