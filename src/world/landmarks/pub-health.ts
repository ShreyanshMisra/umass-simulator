import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const paleBrick: Paint = { surface: 'buffLimestone', color: 0xe6e2d8 };
const copperBase: Paint = { surface: 'massTimber', color: 0x9c603e };
const warmGlass: Paint = { surface: 'warmGlass', color: 0x8ea4b0, glow: -0.35 };
const darkFrame: Paint = { surface: 'plain', color: 0x2c3035 };
const roofMat: Paint = { surface: 'concrete', color: 0xd0cec8 };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/1482052846']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const lobbyTop = floor + 4.2;
  const glassTop = floor + 11.8;
  const wingTop = floor + 14.5;

  // 1. Ground-Floor Recessed Glazed Lobby + Copper Entry Core
  const lobbyRing: Ring = [
    [17.6, -12.8], [-27.6, -12.8], [-27.6, -3.6], [4.2, 10.2], [4.2, 16.4], [17.6, 16.4],
  ];
  kit.prism([lobbyRing], footing, lobbyTop, warmGlass, { top: roofMat });
  // Copper-clad ground plinth under the north-east cantilever (photo 01 left).
  kit.box([6.2, footing, 14.0], [17.6, lobbyTop, 21.6], copperBase);
  kit.decal('door', [5.8, floor + 1.5, 13.8], [0.4, 0, 1], 2.4, 2.9);

  // 2. Cantilevered Pale Grey-Buff Brick North Wing (x = 5.6..17.9, z = -13.1..21.8)
  kit.box([5.6, lobbyTop, -13.1], [17.9, wingTop, 21.8], paleBrick, { top: roofMat, skip: [] });
  kit.box([10.0, lobbyTop, 21.8], [17.8, wingTop, 25.4], paleBrick, { top: roofMat, skip: [] });
  // Tall narrow window slot at the north-east glazed transition (photo 01).
  kit.wall(5.54, 18.0, 5.54, 20.6, lobbyTop + 0.6, wingTop - 0.8, { ...warmGlass, fit: [1, 2] });

  // 3. Cantilevered Pale Brick South Wing (x = -27.8..-14.5, z = -13.1..-2.8)
  kit.box([-27.8, lobbyTop, -13.1], [-14.5, wingTop - 0.4, -2.8], paleBrick, { top: roofMat, skip: [] });
  // Signature square picture window on the south-east pavilion overhang (photo 03).
  kit.wall(-22.5, -2.74, -17.5, -2.74, floor + 6.4, floor + 10.4, { ...warmGlass, fit: [1, 1] });
  kit.decal('door', [-20.0, floor + 1.5, -3.55], [0.35, 0, 1], 2.6, 2.9);

  // 4. Diagonal Connecting Spine + Projecting 2-Story Finned Glass Atrium (photos 01 & 02)
  const diagCore: Ring = [
    [-15.0, -13.1], [6.0, -13.1], [6.0, 11.6], [-15.0, 2.5],
  ];
  kit.prism([diagCore], lobbyTop, wingTop - 0.6, paleBrick, { top: roofMat, bottom: roofMat });

  // Projecting diagonal glazed gallery box running from (-25.5, -2.0) to (5.6, 11.5).
  const gx0 = -24.5, gz0 = -1.5, gx1 = 5.6, gz1 = 11.6;
  const dx = gx1 - gx0, dz = gz1 - gz0, len = Math.hypot(dx, dz);
  const nx = -dz / len, nz = dx / len; // outward normal toward +Z / -X courtyard
  const proj = 1.65;
  const glassBox: Ring = [
    [gx0, gz0], [gx1, gz1],
    [gx1 + nx * proj, gz1 + nz * proj], [gx0 + nx * proj, gz0 + nz * proj],
  ];
  kit.prism([glassBox], lobbyTop + 0.1, glassTop, warmGlass, { top: roofMat, bottom: darkFrame });
  // Vertical dark-bronze sunshade fins every ~2.1 m proud of the diagonal courtyard glass.
  const finCount = 15;
  for (let i = 0; i <= finCount; i++) {
    const t = i / finCount;
    const px = gx0 + dx * t + nx * (proj + 0.14);
    const pz = gz0 + dz * t + nz * (proj + 0.14);
    kit.box([px - 0.1, lobbyTop + 0.1, pz - 0.1], [px + 0.1, glassTop, pz + 0.1], darkFrame);
  }
  // Low concrete courtyard bench walls in front of the terrace (photo 01 & 03).
  for (const x of [-12,-9]) kit.seat(x,floor+0.65,10.35,0);
  kit.seat(-19,floor+0.65,5.65,0);
  kit.box([-14.0, footing, 9.2], [-6.5, floor + 0.65, 10.6], roofMat);
  kit.box([-22.0, footing, 4.5], [-16.0, floor + 0.65, 5.9], roofMat);
};

export default build;
