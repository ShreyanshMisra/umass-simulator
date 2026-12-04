import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

/**
 * Campus Pond Shoreline Steps, Observation Deck & Fountain Aerators:
 * terraced cast-concrete seating walls with warm timber plank bench tops along
 * the east bank (facing Old Chapel & Du Bois), a cantilevered steel-and-wood
 * shoreline overlook deck, and two active white aerator fountain plumes on the pond.
 *
 * Local frame: centered along the east pond bank at [37.5, -62.0], rotY = 0.
 */

const CONCRETE: Paint = { surface: 'concrete', color: 0xcfc9bd };
const TIMBER: Paint = { surface: 'massTimber', color: 0x9c7b5a };
const STEEL: Paint = { surface: 'plain', color: 0x868e96 };
const SPRAY: Paint = { surface: 'plain', color: 0xeaf2f7, glow: -0.4 };

const build: LandmarkBuilder = (kit, site) => {
  const bankSamples = samplePoints([[0.5, -14], [5.5, -14], [5.5, 14], [0.5, 14]], 3);
  const bank = groundRange(site.ground, bankSamples);
  const floor = bank.max;
  const footing = bank.min - 1.0;

  // 1. Two Terraced Concrete Shoreline Seating Steps with Warm Timber Bench Caps (south of deck walkway)
  for (const [x0, x1, h] of [[1.0, 2.2, 0.28], [2.6, 3.8, 0.56]] as const) {
    const z0 = -6.8, z1 = 12;
    const topY = floor + h;
    kit.box([x0, footing, z0], [x1, topY, z1], CONCRETE, { skip: ['bottom'] });
    for (let z = z0 + 0.6; z < z1 - 1.5; z += 4.6) {
      kit.seat(x0 + 0.34,topY + 0.1,z+1.6,-Math.PI/2);
      kit.box([x0 + 0.08, topY, z], [x1 - 0.08, topY + 0.1, z + 3.2], TIMBER, { skip: ['bottom'] });
    }
  }

  // Brushed stainless steel shoreline handrail along the upper step edge (south of overlook deck entrance)
  for (let z = -6; z <= 6; z += 4) {
    const y = site.ground(2.3, z);
    kit.beam([2.3, y - 0.2, z], [2.3, floor + 1.65, z], 0.06, STEEL);
  }
  kit.beam([2.3, floor + 1.62, -6], [2.3, floor + 1.62, 6], 0.055, STEEL);

  // 2. Cantilevered Steel-Railed Observation Deck on North End of East Steps + Walkable Entry Steps (photo 01 middle-right)
  const dy = floor + 0.65;
  kit.box([-1.8, dy - 0.2, -12.5], [1.6, dy, -7.0], TIMBER, { skip: [] });
  kit.box([1.6, footing, -12.5], [2.8, floor + 0.35, -7.0], CONCRETE, { skip: ['bottom'] });
  for (const dx of [-1.7, 1.5]) {
    kit.beam([dx, footing, -12.4], [dx, dy + 0.95, -12.4], 0.08, STEEL);
    kit.beam([dx, footing, -7.1], [dx, dy + 0.95, -7.1], 0.08, STEEL);
  }
  for (const ry of [dy + 0.48, dy + 0.92]) {
    kit.beam([-1.7, ry, -12.4], [-1.7, ry, -7.1], 0.06, STEEL);
    kit.beam([-1.7, ry, -12.4], [1.5, ry, -12.4], 0.06, STEEL);
    kit.beam([-1.7, ry, -7.1], [1.5, ry, -7.1], 0.06, STEEL);
  }

  // 3. Two Active Pond Aerator Fountain Plumes (photo 01 center)
  // Sample the water datum from nearby low shore edge.
  const waterY = Math.min(site.ground(-0.5, -4), site.ground(-0.5, 4)) - 0.1;
  for (const [fx, fz, h, r] of [[-26, 18.5, 4.2, 1.3], [-19, 48.5, 2.8, 0.95]] as const) {
    const bed = site.ground(fx, fz) - 0.3;
    kit.box([fx - r, Math.min(bed, waterY - 0.2), fz - r], [fx + r, waterY + 0.14, fz + r], SPRAY, { skip: ['bottom'] });
    kit.pyramid(fx, fz, r * 1.1, r * 1.1, waterY + 0.1, waterY + h, SPRAY);
  }
};

export default build;
