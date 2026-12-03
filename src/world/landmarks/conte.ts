import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const silverCladding: Paint = { surface: 'concrete', color: 0xdce1e6 };
const creamPrecast: Paint = { surface: 'concrete', color: 0xe3ded1 };
const glass: Paint = { surface: 'curtain', color: 0x5c8094 };
const darkGlass: Paint = { surface: 'warmGlass', color: 0x436070 };
const pergolaWhite: Paint = { surface: 'plain', color: 0xeae8e0 };
const plazaBrick: Paint = { surface: 'pavers', color: 0xb56d5c };
const roofMat: Paint = { surface: 'metalRoof', color: 0xc2c7cc };
const louverMat: Paint = { surface: 'ribs', color: 0xc4c9ce };

const build: LandmarkBuilder = (kit, site) => {
  const outer = site.footprints['way/122196718']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  const passTop = floor + 5.2;
  const northTop = floor + 27.0;
  const rearTop = floor + 28.8;

  // 1. North Wing Ground Level (with open road underpass at x = -33.0..-18.8!).
  // West corner pier flanking the underpass.
  kit.box([-36.6, footing, -30.6], [-33.2, passTop, -14.9], silverCladding);
  kit.solidBox(-36.6, -30.6, -33.2, -14.9);
  // East ground base & entry wall under the curved north wing.
  const groundEast: Ring = [
    [-18.7, -30.5], [-11.7, -30.4], [-6.6, -29.8], [-1.7, -28.6],
    [3.1, -27.3], [7.6, -25.6], [3.7, -15.2], [-18.7, -15.0],
  ];
  kit.prism([groundEast], footing, passTop, silverCladding);
  kit.solidRing(groundEast);
  kit.wall(-17.8, -30.55, -13.0, -30.55, floor + 1.2, passTop - 1.2, { ...darkGlass, fit: [2, 1] });

  // 2. North Wing Upper 5 Stories (bridging cleanly over the road underpass!).
  const northUpper: Ring = [
    [-36.6, -30.6], [-11.7, -30.4], [-6.6, -29.8], [-1.7, -28.6],
    [3.1, -27.3], [7.6, -25.6], [3.7, -15.2], [-9.9, -14.9],
    [-18.7, -15.0], [-36.6, -15.0],
  ];
  kit.prism([northUpper], passTop, northTop, silverCladding, { top: roofMat, bottom: silverCladding });

  // Alternating horizontal ribbon-glass bands across the north & curved east facade.
  const northArc: [number, number][] = [
    [-36.5, -30.65], [-25.0, -30.55], [-11.7, -30.45], [-6.6, -29.85],
    [-1.7, -28.65], [3.1, -27.35], [7.6, -25.65],
  ];
  for (let row = 0; row < 5; row++) {
    const y0 = passTop + 1.1 + row * 4.25;
    const y1 = y0 + 2.55;
    for (let i = 0; i < northArc.length - 1; i++) {
      const [ax, az] = northArc[i]!;
      const [bx, bz] = northArc[i + 1]!;
      kit.wall(bx, bz, ax, az, y0, y1, { ...glass, fit: [4, 1] });
    }
    // Bridge skyway glazed ribbon above the road underpass (level 2).
    if (row === 0) {
      kit.wall(-18.8, -30.68, -33.2, -30.68, passTop + 0.4, passTop + 4.0, { ...glass, fit: [6, 1] });
    }
    // East curved end return windows (from [7.6,-25.6] to [3.7,-15.2]).
    kit.wall(3.75, -15.2, 7.65, -25.6, y0, y1, { ...glass, fit: [4, 1] });
    // West end wall windows (x = -36.65).
    kit.wall(-36.65, -30.4, -36.65, -15.2, y0, y1, { ...glass, fit: [5, 1] });
  }

  // Full-height vertical glazed stair/atrium slot splitting the north wing (around x = -11.5..-7.5).
  kit.wall(-7.6, -30.05, -11.5, -30.50, floor, northTop + 0.8, { ...darkGlass, fit: [2, 8] });
  kit.box([-11.7, northTop, -30.4], [-7.5, northTop + 1.4, -27.2], silverCladding, { top: roofMat });

  // 3. Curved Entry Plaza & White-Columned Pergola along the north-east front (photos 01 & 04).
  kit.box([-9.0, footing, -35.8], [13.5, floor + 0.15, -27.8], silverCladding, { top: plazaBrick });
  kit.box([-7.5, floor, -34.2], [7.5, floor + 3.4, -29.8], creamPrecast, { top: roofMat });
  kit.solidBox(-7.5, -34.2, 7.5, -29.8);
  kit.decal('door', [-8.4, floor + 1.5, -31.8], [-1, 0, 0], 2.2, 2.9);
  // Trellis roof frame & 6 columns (skip: [] keeps soffit solid from street level).
  kit.box([-9.2, floor + 3.9, -35.6], [13.2, floor + 4.35, -29.8], pergolaWhite, { skip: [] });
  for (let cx = -7.8; cx <= 12.2; cx += 4.0) {
    kit.box([cx - 0.28, floor, -35.3], [cx + 0.28, floor + 3.9, -34.74], creamPrecast);
  }

  // 4. Rear High-Bay Lab Block (x = -22.5..35.3, z = -15.0..22.2) + Barrel-Vault Penthouse (photo 02).
  kit.box([-18.7, footing, -15.0], [3.7, rearTop, -6.9], creamPrecast, { top: roofMat });
  kit.box([-22.5, footing, -6.9], [35.3, rearTop, 22.2], creamPrecast, { top: roofMat });
  kit.solidBox(-22.5, -15.0, 35.3, 27.6);
  // North, East, West & South rear wing gridded glass ribbons (matches aerial photo 01).
  for (let row = 0; row < 5; row++) {
    const y0 = floor + 5.6 + row * 4.3;
    const y1 = y0 + 2.6;
    kit.wall(34.5, -6.96, 4.5, -6.96, y0, y1, { ...glass, fit: [10, 1] });
    kit.wall(3.76, -14.4, 3.76, -7.2, y0, y1, { ...glass, fit: [3, 1] });
    kit.wall(35.36, -6.0, 35.36, 21.2, y0, y1, { ...glass, fit: [9, 1] });
    kit.wall(-22.56, 21.2, -22.56, -6.0, y0, y1, { ...glass, fit: [9, 1] });
    kit.wall(-21.5, 22.26, 34.0, 22.26, y0, y1, { ...glass, fit: [16, 1] });
  }
  // Projecting south elevator/mechanical shaft (x = 3.2..19.6, z = 22.2..27.6).
  kit.box([3.2, footing, 22.2], [19.6, rearTop + 2.4, 27.6], creamPrecast, { top: roofMat });

  // Distinctive curved barrel-vaulted mechanical penthouse atop the rear & north roofs (photo 02).
  const vaultZ0 = -6.0, vaultZ1 = 10.0;
  kit.box([-14.0, rearTop, vaultZ0], [26.0, rearTop + 2.8, vaultZ1], louverMat, { top: roofMat });
  kit.roof({
    x0: -14.0, x1: 26.0, z0: vaultZ0, z1: vaultZ1,
    along: 'x', ends: ['gable', 'gable'], eave: rearTop + 2.8, ridge: rearTop + 5.2,
    surface: 'metalRoof', gableWall: creamPrecast, overhang: 0.1,
  });
};

export default build;
