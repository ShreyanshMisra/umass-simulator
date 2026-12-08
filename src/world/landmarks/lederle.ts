import { groundRange, samplePoints, type LandmarkBuilder, type Paint, type Ring } from './kit';

const creamPrecast: Paint = { surface: 'concrete', color: 0xe6e0d2 };
const warmPrecast: Paint = { surface: 'concrete', color: 0xd4cdbe };
const waffle: Paint = { surface: 'lederleWaffle', color: 0xf4f0e6 };
const panel: Paint = { surface: 'panelGrid', color: 0xebe6d8 };
const darkSlit: Paint = { surface: 'slit', color: 0xdcd6c8 };
const roofMat: Paint = { surface: 'concrete', color: 0xc8c3b8 };
const metalStack: Paint = { surface: 'metalRoof', color: 0xbcc1c7 };

const build: LandmarkBuilder = (kit, site) => {
  const towerRing = site.footprints['way/122196717']!.polygon[0]!;
  const lowRing = site.footprints['way/122196721']!.polygon[0]!;
  const skyRing = site.footprints['way/719082384']?.polygon[0];
  const terrain = groundRange(site.ground, [...samplePoints(towerRing, 4), ...samplePoints(lowRing, 5)]);
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  // 1. Tower Podium Base (y = footing .. floor + 13.0) using exact mapped podium outline.
  kit.prism([towerRing], footing, floor + 12.8, creamPrecast, { top: roofMat });
  // Podium window band around the lower base.
  kit.box([-21.6, floor + 7.2, -23.6], [40.8, floor + 11.2, 14.6], panel);

  // 2. Main Lederle Tower Core (East/South 81.2 m tall narrow-slit shaft + West/North 73.5 m ribbon wing).
  const eastTop = floor + 79.5;
  const westTop = floor + 73.5;

  // East/South tall tower core (x = -29.6..11.0, z = -4.5..21.6).
  kit.box([-29.6, floor + 12.8, -4.5], [-5.0, eastTop, 21.6], creamPrecast, { top: roofMat });
  kit.box([-5.0, floor + 12.8, -4.5], [11.0, eastTop, 14.4], creamPrecast, { top: roofMat });
  // Signature narrow vertical waffle-grid slit windows on East (+Z) & South (-X) tower faces.
  kit.wall(-26.5, 21.66, -8.2, 21.66, floor + 15.0, eastTop - 4.0, { ...waffle, fit: [6, 15] });
  kit.wall(8.8, 14.46, -4.5, 14.46, floor + 15.0, eastTop - 4.0, { ...waffle, fit: [5, 15] });
  kit.wall(-29.66, 2.5, -29.66, 19.0, floor + 15.0, eastTop - 4.0, { ...waffle, fit: [5, 15] });

  // West/North stepped-back tower wing (x = -21.5..11.0, z = -23.4..-4.5, height 73.5 m).
  kit.box([-21.5, floor + 12.8, -23.4], [11.0, westTop, -4.5], creamPrecast, { top: roofMat });
  // Horizontal waffle window bands on West (-Z) and South (-X) faces of the west wing.
  kit.wall(8.2, -23.46, -18.5, -23.46, floor + 15.0, westTop - 3.0, { ...panel, fit: [10, 14] });
  kit.wall(-21.56, -21.5, -21.56, -6.5, floor + 15.0, westTop - 3.0, { ...panel, fit: [6, 14] });

  // Monumental brutalist vertical stair & elevator shear shafts with dark shadow seams (photo 02).
  kit.box([-2.4, footing, -30.5], [7.8, westTop + 3.2, -23.3], creamPrecast, { top: roofMat });
  kit.wall(1.8, -30.56, 0.8, -30.56, floor + 14.0, westTop + 1.5, darkSlit);
  kit.box([-36.5, footing, 5.4], [-29.5, eastTop - 2.0, 14.8], creamPrecast, { top: roofMat });
  kit.box([10.5, floor + 12.8, -5.0], [14.2, eastTop + 1.8, 4.2], warmPrecast, { top: roofMat });

  // Rooftop laboratory exhaust fume stacks & penthouse machinery (photos 02 & 03).
  kit.box([-23.0, eastTop, 1.0], [-9.0, eastTop + 3.4, 15.5], warmPrecast, { top: roofMat });
  for (const [sx, sz] of [[-21, 5], [-17, 5], [-13, 5], [-21, 11], [-17, 11], [-13, 11]] as const) {
    kit.box([sx - 0.65, eastTop + 3.4, sz - 0.65], [sx + 0.65, eastTop + 6.4, sz + 0.65], metalStack);
  }
  kit.box([-15.0, westTop, -18.0], [2.0, westTop + 3.0, -9.0], warmPrecast, { top: roofMat });

  // 3. Lederle Lowrise (way/122196721) — 3-story L-shaped brutalist lab complex along Governors Dr.
  const lowBaseTop = floor + 4.8;
  const lowRoof = floor + 12.4;
  // Recessed ground floor colonnade & solid upper cantilevered precast block.
  const insetLow: Ring = lowRing.map(([x, z]) => [
    x + (x > 25 ? -1.1 : 1.1),
    z + (z > 62 ? -1.1 : 1.1),
  ]);
  kit.prism([insetLow], footing, lowBaseTop, panel);
  kit.prism([lowRing], lowBaseTop, lowRoof, creamPrecast, { top: roofMat, bottom: warmPrecast });
  // Ribbon window strips on the long east (+Z = 93.4 / 55.3) & south (-X = -21.5) lowrise elevations.
  kit.wall(-20.0, 93.46, -2.5, 93.46, lowBaseTop + 1.2, lowRoof - 1.4, { ...panel, fit: [8, 2] });
  kit.wall(5.5, 55.56, 54.0, 55.56, lowBaseTop + 1.2, lowRoof - 1.4, { ...panel, fit: [18, 2] });
  kit.wall(64.0, 55.36, 91.5, 55.36, lowBaseTop + 1.2, lowRoof - 1.4, { ...panel, fit: [10, 2] });
  kit.wall(-21.56, 36.0, -21.56, 91.5, lowBaseTop + 1.2, lowRoof - 1.4, { ...panel, fit: [20, 2] });
  // Projecting vertical precast stair towers along the lowrise road frontage (photo 01).
  kit.box([-2.7, footing, 85.0], [4.6, lowRoof + 2.6, 94.7], creamPrecast, { top: roofMat });
  kit.box([55.0, footing, 53.0], [63.2, lowRoof + 2.4, 56.2], creamPrecast, { top: roofMat });
  kit.box([16.0, lowRoof, 64.0], [42.0, lowRoof + 2.6, 82.0], warmPrecast, { top: roofMat });

  // 4. Elevated Concrete Skybridge (way/719082384) spanning the service drive between Tower & Lowrise.
  if (skyRing) {
    kit.prism([skyRing], floor + 5.0, floor + 9.2, creamPrecast, { top: roofMat, bottom: warmPrecast });
  } else {
    kit.box([-3.9, floor + 5.0, 14.4], [-0.6, floor + 9.2, 33.6], creamPrecast, { top: roofMat });
  }

  // 5. Lederle Science Courtyard Skate Plaza (x = 5.5..51.0, z = 16.5..51.5, open plaza between Tower & Lowrise).
  // Kept strictly inside the open court clear of the skybridge (x <= -0.6), entrances, and lowrise overhang (z >= 55.1).
  const waxCap: Paint = { surface: 'metalRoof', color: 0x2b3036 };
  const railSteel: Paint = { surface: 'metalRoof', color: 0x22262b };
  const quickCrete: Paint = { surface: 'concrete', color: 0xc2b9a9 };
  const UP: [number, number, number] = [0, 1, 0];

  const loCourtY = 0.52;
  const hiCourtY = 1.42;

  // Lower North Courtyard Precast Deck (z = 17.0..34.5).
  kit.box([6.0, footing, 17.0], [50.0, loCourtY, 34.5], creamPrecast, { top: roofMat });
  kit.poly([[3.2, site.ground(3, 26) - 0.04, 17.0], [3.2, site.ground(3, 26) - 0.04, 34.5], [6.0, loCourtY, 34.5], [6.0, loCourtY, 17.0]], roofMat, UP);
  kit.poly([[50.0, loCourtY, 17.0], [50.0, loCourtY, 34.5], [52.6, site.ground(53, 26) - 0.04, 34.5], [52.6, site.ground(53, 26) - 0.04, 17.0]], roofMat, UP);
  kit.poly([[6.0, site.ground(28, 15) - 0.04, 14.8], [6.0, loCourtY, 17.0], [50.0, loCourtY, 17.0], [50.0, site.ground(28, 15) - 0.04, 14.8]], roofMat, UP);

  // Upper South Courtyard Precast Terrace (z = 36.3..51.5) with 5-stair connection (z = 34.5..36.3).
  kit.box([6.0, footing, 36.3], [50.0, hiCourtY, 51.5], creamPrecast, { top: roofMat });
  kit.poly([[6.0, hiCourtY, 51.5], [6.0, site.ground(28, 53) - 0.04, 53.5], [50.0, site.ground(28, 53) - 0.04, 53.5], [50.0, hiCourtY, 51.5]], roofMat, UP);
  kit.poly([[3.0, site.ground(3, 44) - 0.04, 36.3], [3.0, site.ground(3, 44) - 0.04, 51.5], [6.0, hiCourtY, 51.5], [6.0, hiCourtY, 36.3]], roofMat, UP);

  // Stepped Courtyard Connector: 5 concrete stairs across the central bay (x = 22.0..34.0) + precast retaining wing walls.
  kit.box([6.0, loCourtY, 34.5], [22.0, hiCourtY, 36.3], warmPrecast, { top: roofMat });
  kit.box([34.0, loCourtY, 34.5], [50.0, hiCourtY, 36.3], warmPrecast, { top: roofMat });
  for (let s = 0; s < 5; s++) {
    const sz0 = 34.5 + s * 0.36;
    const stepTop = loCourtY + (s + 1) * 0.18;
    kit.box([22.0, loCourtY - 0.1, sz0], [34.0, stepTop, 36.3], creamPrecast, { top: roofMat });
  }
  // 5-Stair Handrails (center & west side).
  for (const rx of [22.8, 28.0]) {
    kit.beam([rx, loCourtY + 0.68, 34.4], [rx, hiCourtY + 0.68, 36.4], 0.075, railSteel);
    kit.box([rx - 0.04, loCourtY, 34.42], [rx + 0.04, loCourtY + 0.68, 34.50], railSteel);
    kit.box([rx - 0.04, hiCourtY, 36.32], [rx + 0.04, hiCourtY + 0.68, 36.40], railSteel);
    kit.rail([rx, hiCourtY + 0.68, 36.4], [rx, loCourtY + 0.68, 34.4], 'rail', 'Lederle Rail');
  }

  // Long Low Technical Precast Ledges (~0.40m and ~0.56m tall, lower + upper plaza).
  for (const [lx0, lx1, lz0, lz1, h, yBase] of [
    [8.0, 20.5, 22.0, 23.3, 0.40, loCourtY],
    [34.5, 44.5, 22.0, 23.3, 0.56, loCourtY],
    [9.0, 21.0, 42.2, 43.4, 0.40, hiCourtY],
    [35.0, 47.5, 42.2, 43.4, 0.56, hiCourtY],
  ] as const) {
    kit.box([lx0, yBase - 0.02, lz0], [lx1, yBase + h, lz1], creamPrecast, { top: warmPrecast });
    kit.box([lx0, yBase + h - 0.04, lz0 - 0.01], [lx1, yBase + h + 0.01, lz1 + 0.01], waxCap);
    kit.rail([lx0 + 0.05, yBase + h + 0.01, (lz0 + lz1) * 0.5], [lx1 - 0.05, yBase + h + 0.01, (lz0 + lz1) * 0.5], 'ledge', 'Lederle Ledge');
  }

  // Quick-Creted Mellow Concrete Bank (~1.08m tall) along the east side of the lower court, facing west toward the ledges!
  const bkY = loCourtY + 1.08;
  kit.box([48.6, loCourtY - 0.02, 23.5], [50.0, bkY, 33.5], quickCrete, { top: roofMat });
  kit.poly([[45.0, loCourtY, 23.5], [45.0, loCourtY, 33.5], [48.6, bkY, 33.5], [48.6, bkY, 23.5]], quickCrete, UP);
  kit.poly([[45.0, loCourtY, 33.5], [48.6, loCourtY, 33.5], [48.6, bkY, 33.5]], warmPrecast, [0, 0, 1]);
  kit.poly([[45.0, loCourtY, 23.5], [48.6, bkY, 23.5], [48.6, loCourtY, 23.5]], warmPrecast, [0, 0, -1]);
  // Bank coping lip along the quick-crete crest so skaters can stall or grind the bank top!
  kit.beam([48.6, bkY + 0.02, 23.6], [48.6, bkY + 0.02, 33.4], 0.08, railSteel);
  kit.rail([48.6, bkY + 0.03, 23.6], [48.6, bkY + 0.03, 33.4], 'coping', 'Lederle Bank');
};

export default build;
