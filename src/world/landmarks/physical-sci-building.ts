import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const sandBrick: Paint = { surface: 'buffLimestone', color: 0xc9b9a6 };
const brickDetail: Paint = { surface: 'buffLimestone', color: 0xd4c5b2 };
const glass: Paint = { surface: 'curtain', color: 0x628294 };
const warmGlass: Paint = { surface: 'warmGlass', color: 0x6c8896, glow: -0.25 };
const darkMetal: Paint = { surface: 'plain', color: 0x2f353b };
const roofMat: Paint = { surface: 'metalRoof', color: 0xbac0c5 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/678935094']!.polygon[0]!;
  const skyRing = site.footprints['way/719082383']?.polygon[0];
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const eastPeak = floor + 16.6;
  const westEave = floor + 12.2;

  // 1. Main East/North Brick Block (x = -32.5..31.5, z = -13.7..11.2)
  // Core massing with stepped heights toward the west.
  kit.box([6.0, footing, -13.7], [31.5, eastPeak, 14.8], brickDetail, { top: roofMat });
  kit.box([-29.5, footing, -13.7], [6.0, floor + 14.0, 11.2], brickDetail, { top: roofMat });
  kit.box([-32.6, footing, -13.7], [-29.5, westEave, 11.2], sandBrick, { top: roofMat });

  // North Pleasant St (+X = 31.5) & South-East (+Z = 14.8) facades: 5 tall narrow vertical window bays.
  for (let i = 0; i < 5; i++) {
    const z = -10.4 + i * 5.2;
    kit.wall(31.56, z + 2.2, 31.56, z, floor + 0.4, floor + 12.2, { ...warmGlass, fit: [1, 3] });
    const x = 17.2 + i * 2.85;
    kit.wall(x, 14.86, x + 1.15, 14.86, floor + 0.4, floor + 12.2, { ...warmGlass, fit: [1, 3] });
  }
  kit.box([31.2, footing, 13.4], [31.65, eastPeak, 13.85], darkMetal);

  // North (-Z = -13.7) & West (-X) lab windows.
  for (let i = 0; i < 7; i++) {
    const x = -22.0 + i * 7.6;
    kit.wall(x + 2.6, -13.76, x, -13.76, floor + 4.8, floor + 10.6, { ...glass, fit: [2, 2] });
  }

  // 2. Cantilevered 2-Story Glass Corner Box over South-East Main Entry (x = 5.5..15.2, z = 11.2..16.2)
  kit.box([5.5, footing, 11.2], [15.2, floor + 4.3, 14.8], warmGlass);
  kit.decal('door', [10.2, floor + 1.5, 14.85], [0, 0, 1], 2.6, 2.9);
  kit.box([5.5, floor + 4.3, 11.2], [15.2, floor + 13.4, 16.2], glass, { top: roofMat, skip: [] });
  kit.box([5.4, floor + 4.2, 11.2], [15.3, floor + 4.6, 16.3], darkMetal, { skip: [] });
  for (let x = 5.6; x <= 15.1; x += 1.58) {
    kit.box([x - 0.06, floor + 4.3, 16.12], [x + 0.06, floor + 13.4, 16.36], darkMetal);
  }
  for (let z = 11.6; z <= 16.0; z += 1.5) {
    kit.box([15.12, floor + 4.3, z - 0.06], [15.36, floor + 13.4, z + 0.06], darkMetal);
    kit.box([5.36, floor + 4.3, z - 0.06], [5.58, floor + 13.4, z + 0.06], darkMetal);
  }

  // 3. Stepped & Finned South-West Wing (x = -32.6..5.5, z = 10.9..16.0, photos 01 & 02)
  const stepA: Ring = [[-8.4, 10.9], [5.5, 10.9], [5.5, 14.8], [-8.4, 11.6]];
  const stepB: Ring = [[-29.5, 11.2], [-8.4, 10.9], [-8.4, 11.6], [-29.5, 15.8]];
  kit.prism([stepA], footing, floor + 14.2, warmGlass, { top: roofMat });
  kit.prism([stepB], footing, floor + 9.2, warmGlass, { top: roofMat });
  // Deep rhythmic vertical brick/metal sun-fins along the stepped south-west wing.
  for (let i = 0; i <= 11; i++) {
    const t = i / 11;
    const x = -28.5 + t * 32.5;
    const zBase = 15.6 - t * 3.8;
    const finTop = floor + (x < -8.4 ? 9.6 : 14.5);
    kit.box([x - 0.18, footing, zBase - 0.6], [x + 0.18, finTop, zBase + 0.85], sandBrick);
  }
  // Low brick plaza seat-wall in front of the stepped wing (photo 01).
  kit.box([-20.5, footing, 18.2], [-4.5, floor + 1.1, 19.0], brickDetail);

  // 4. PSB-Goessmann Skyway (way/719082383) & Rooftop Exhaust Stacks
  if (skyRing) {
    kit.prism([skyRing], floor + 4.8, floor + 8.6, glass, { top: roofMat, bottom: darkMetal });
  }
  for (const [sx, sz] of [[10, -4], [14, -4], [18, -4]] as const) {
    kit.box([sx - 0.6, eastPeak, sz - 0.6], [sx + 0.6, eastPeak + 2.2, sz + 0.6], roofMat);
  }
};

export default build;
