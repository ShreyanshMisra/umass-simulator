import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const whitePanel: Paint = { surface: 'plain', color: 0xf2efe8 };
const paleStone: Paint = { surface: 'buffLimestone', color: 0xe6dfd2 };
const copperFrame: Paint = { surface: 'metalRoof', color: 0xa65e36 };
const warmGlass: Paint = { surface: 'warmGlass', color: 0x8ea6b3, glow: -0.42 };
const darkWood: Paint = { surface: 'massTimber', color: 0x7d4728 };
const roofMat: Paint = { surface: 'concrete', color: 0xe8e5de };
const darkSlot: Paint = { surface: 'plain', color: 0x2a2724 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/1290335069']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const hallTop = floor + 8.8;
  const chapelLow = floor + 9.0;
  const chapelPeak = floor + 11.8;

  // 1. North-West Fellowship Hall Wing (x = -5.2..14.1, z = -24.8..-5.4)
  kit.box([-5.2, footing, -24.8], [14.1, hallTop, -5.4], whitePanel, { top: roofMat });
  // Iconic 2-story copper-framed glass curtain wall facing North Pleasant St (-Z = -24.8, photos 02 & 03).
  kit.box([-5.3, footing, -25.1], [14.2, floor + 0.7, -24.6], paleStone);
  kit.box([-5.3, floor + 0.7, -25.0], [-4.1, hallTop + 0.2, -24.6], copperFrame);
  kit.box([13.0, floor + 0.7, -25.0], [14.2, hallTop + 0.2, -24.6], copperFrame);
  kit.box([-5.3, hallTop - 0.6, -25.0], [14.2, hallTop + 0.2, -24.6], copperFrame);
  kit.wall(12.9, -24.86, -4.1, -24.86, floor + 0.8, hallTop - 0.6, { ...warmGlass, fit: [8, 2] });

  // South courtyard wall (-X = -5.2) with 5 rhythmic vertical windows & upper copper/wood entry recess.
  for (let i = 0; i < 5; i++) {
    const z = -22.5 + i * 3.1;
    kit.wall(-5.25, z, -5.25, z + 1.35, floor + 4.8, floor + 7.6, { ...warmGlass, fit: [1, 1] });
    kit.wall(-5.25, z, -5.25, z + 1.35, floor + 1.1, floor + 3.8, { ...warmGlass, fit: [1, 1] });
  }
  // Courtyard copper/wood recessed connector lobby (x = -5.2..1.0, z = -5.4..0.6).
  kit.box([-5.2, footing, -5.4], [4.4, hallTop, 0.6], darkWood, { top: roofMat });
  kit.decal('door', [-5.25, floor + 1.5, -2.4], [-1, 0, 0], 2.4, 2.9);

  // Rooftop HVAC screen on the fellowship wing.
  kit.box([1.0, hallTop, -17.5], [10.0, hallTop + 1.5, -13.5], roofMat);

  // 2. South-East Sloped-Peak Pale Stone Chapel Wing (x = -25.2..17.5, z = 0.6..17.7)
  const chapelRing: Ring = [
    [-25.2, 4.4], [-24.0, 4.4], [-24.2, 0.6], [4.4, 0.6],
    [4.4, -5.4], [17.4, -5.4], [17.5, 15.5], [4.4, 15.4],
    [4.4, 17.7], [-22.4, 17.7], [-22.4, 14.0], [-25.2, 13.9],
  ];
  kit.prism([chapelRing], footing, chapelLow, paleStone, { top: roofMat });
  // Rising diagonal gable peak toward the south-west sanctuary corner (photos 01, 02, 03).
  kit.poly([
    [-25.2, chapelLow, 0.6], [-5.0, chapelLow, 0.6],
    [-25.2, chapelPeak, 0.6],
  ], paleStone, [0, 0, -1]);
  kit.poly([
    [-25.2, chapelLow, 17.7], [-5.0, chapelLow, 17.7],
    [-25.2, chapelPeak, 17.7],
  ], paleStone, [0, 0, 1]);
  kit.poly([
    [-25.2, chapelLow, 0.6], [-25.2, chapelLow, 17.7],
    [-25.2, chapelPeak, 17.7], [-25.2, chapelPeak, 0.6],
  ], paleStone, [-1, 0, 0]);
  kit.poly([
    [-5.0, chapelLow, 0.6], [-5.0, chapelLow, 17.7],
    [-25.2, chapelPeak, 17.7], [-25.2, chapelPeak, 0.6],
  ], roofMat, [0, 1, 0]);

  // 3 tall narrow stained-glass vertical slit windows facing the courtyard (-Z = 0.6, photo 01).
  for (let i = 0; i < 3; i++) {
    const x = -18.5 + i * 4.5;
    kit.wall(x + 1.3, 0.54, x, 0.54, floor + 2.2, floor + 8.0, { ...warmGlass, fit: [1, 2] });
  }
  // Vertical dark slot & sanctuary slit on the south-west corner (-X = -25.25).
  kit.wall(-25.26, 4.8, -25.26, 13.5, floor + 1.8, chapelLow - 0.5, darkSlot);
};

export default build;
