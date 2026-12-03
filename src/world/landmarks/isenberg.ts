import { Matrix4, Vector3 } from 'three';
import { groundRange, ringCentre, samplePoints, type LandmarkBuilder, type Paint, type Ring, type V3 } from './kit';

const copper: Paint = { surface: 'metalRoof', color: 0xc27748 };
const copperDark: Paint = { surface: 'metalRoof', color: 0x9e5c34 };
const glass: Paint = { surface: 'curtain', color: 0x7a96a6 };
const darkGlass: Paint = { surface: 'warmGlass', color: 0x627c8c };
const brick: Paint = { surface: 'terracottaBrick' };
const precast: Paint = { surface: 'concrete', color: 0xd9d4c7 };
const limestone: Paint = { surface: 'buffLimestone', color: 0xd9d0be };
const roofMetal: Paint = { surface: 'metalRoof', color: 0xc2c4c0 };
const darkMetal: Paint = { surface: 'plain', color: 0x3b4046 };

function tiltedFin(
  kit: Parameters<LandmarkBuilder>[0],
  a: V3,
  b: V3,
  width: number,
  depth: number,
  paint: Paint,
  sidePaint: Paint,
) {
  const start = new Vector3(...a);
  const end = new Vector3(...b);
  const axis = end.clone().sub(start);
  const len = axis.length();
  if (len < 0.2) return;
  const dir = axis.clone().normalize();
  const upHint = Math.abs(dir.y) > 0.95 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const side = new Vector3().crossVectors(upHint, dir).normalize();
  const normal = new Vector3().crossVectors(dir, side).normalize();
  const m = new Matrix4().makeBasis(side, dir, normal).setPosition(start);
  kit.within(m, () => {
    kit.box([-width / 2, 0, -depth / 2], [width / 2, len, depth / 2], sidePaint, {
      top: paint,
      skip: [],
    });
  });
}

const build: LandmarkBuilder = (kit, site) => {
  const footprint = site.footprints['relation/17798539']!;
  const outer = footprint.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(outer, 3));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  // 1. Innovation Hub (north circular addition + sunken/open central courtyard)
  const hubCx = 36.6;
  const hubCz = 16.9;
  const innerR = 13.2;
  const outerR = 30.8;
  const hubRoof = floor + 14.2;

  // Inner courtyard curved glass wall (3 levels) & curved roof ring around the courtyard.
  const arcSteps = 22;
  const innerRing: Ring = [];
  const deckOuter: Ring = [];
  for (let i = 0; i <= arcSteps; i++) {
    const a = -0.35 + (i / arcSteps) * (Math.PI * 1.32);
    const ca = Math.cos(a), sa = Math.sin(a);
    innerRing.push([hubCx + innerR * ca, hubCz + innerR * sa]);
    deckOuter.push([hubCx + outerR * ca, hubCz + outerR * sa]);
  }
  // Close the courtyard inner glass cylinder from footing to roof.
  const fullCourt: Ring = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return [hubCx + innerR * Math.cos(a), hubCz + innerR * Math.sin(a)];
  });
  kit.prism([fullCourt], footing, hubRoof, glass, { top: null });

  // Outer drum shell along the east/south/back curve (from a=-0.55 around +Z to a=3.05).
  for (let i = 0; i < arcSteps; i++) {
    const [ax, az] = deckOuter[i]!;
    const [bx, bz] = deckOuter[i + 1]!;
    // Taper down at the north-west end (near a=-0.35) where the copper fins sweep to the plaza.
    const t = i / arcSteps;
    const h = t < 0.25 ? floor + 4.5 + t * 38 : hubRoof;
    kit.wall(ax, az, bx, bz, footing, h, copperDark);
    const [ix0, iz0] = innerRing[i]!;
    const [ix1, iz1] = innerRing[i + 1]!;
    kit.poly([[ix0, hubRoof, iz0], [ix1, hubRoof, iz1], [bx, hubRoof, bz], [ax, hubRoof, az]], roofMetal, [0, 1, 0]);
  }
  // Connect the south-west quadrant of the hub roof back to the main building.
  kit.prism([
    [[8.5, 4.9], [23.4, 4.9], [23.4, 17.5], [14.0, 29.0], [5.3, 20.8], [4.9, 12.4]],
  ], footing, hubRoof, copper, { top: roofMetal });
  // Two white mechanical penthouses on the circular hub roof.
  kit.box([28, hubRoof, 33], [39, hubRoof + 2.5, 41], precast, { top: roofMetal });
  kit.box([51, hubRoof, 12], [60, hubRoof + 2.5, 22], precast, { top: roofMetal });

  // Iconic glazed triangular entrance facade facing Haigis Mall (-Z) from x=40.1 to x=69.2.
  const ex0 = 40.1, ex1 = 68.8, ez = -15.15;
  const eTop = floor + 15.6, eLow = floor + 1.4;
  kit.poly([[ex0, floor, ez], [ex1, floor, ez], [ex1, eLow, ez], [ex0, eTop, ez]], darkGlass, [0, 0, -1]);
  kit.poly([[ex0, footing, ez], [ex1, footing, ez], [ex1, floor, ez], [ex0, floor, ez]], precast, [0, 0, -1]);
  // Vertical curtain-wall mullions across the triangular glass wall.
  for (let m = 0; m <= 9; m++) {
    const t = m / 9;
    const x = ex0 + t * (ex1 - ex0);
    const topY = eTop + t * (eLow - eTop);
    kit.box([x - 0.08, floor, ez - 0.14], [x + 0.08, topY, ez + 0.04], darkMetal);
  }
  // Horizontal floor spandrel bands visible behind the entrance glazing.
  for (const h of [4.4, 8.6, 12.2]) {
    const maxT = (eTop - (floor + h)) / (eTop - eLow);
    if (maxT > 0.05) {
      const endX = ex0 + Math.min(1, maxT) * (ex1 - ex0);
      kit.box([ex0, floor + h - 0.18, ez - 0.12], [endX, floor + h + 0.18, ez + 0.05], precast);
    }
  }
  // Main double doors + Isenberg signage on the glazed entrance.
  kit.decal('door', [43.0, floor + 1.5, ez - 0.08], [0, 0, -1], 2.4, 2.9);
  kit.decal('door', [45.8, floor + 1.5, ez - 0.08], [0, 0, -1], 2.4, 2.9);
  kit.decal('isenbergSign', [45.2, floor + 3.6, ez - 0.16], [0, 0, -1], 8.2, 0.85);

  // 16 fanned copper-clad ribs leaning from the plaza/north curve up to the roof rim.
  const finCount = 16;
  for (let i = 0; i < finCount; i++) {
    const t = i / (finCount - 1);
    const footAngle = -0.74 + t * 1.85;
    const roofAngle = -1.42 + t * 2.25;
    const fx = hubCx + (outerR + 0.8) * Math.cos(footAngle);
    const fz = hubCz + (outerR + 0.8) * Math.sin(footAngle);
    const fy = floor + (t < 0.18 ? 0.3 : 0.4 + (t - 0.18) * 1.4);
    const rx = i === 0 ? ex0 + 0.3 : hubCx + (outerR - 3.0) * Math.cos(roofAngle);
    const rz = i === 0 ? ez - 0.25 : hubCz + (outerR - 3.0) * Math.sin(roofAngle);
    const ry = i === 0 ? eTop + 1.4 : hubRoof + 1.5 - t * 0.8;
    tiltedFin(kit, [fx, fy, fz], [rx, ry, rz], 0.95, 1.85, copper, copperDark);
  }

  // Elevated copper east bridge connecting main wing to Innovation Hub (pedestrian pass-through below).
  kit.box([33.8, floor + 5.2, -15.2], [37.0, floor + 13.0, 0.4], copper, { top: roofMetal });
  kit.wall(36.75, -14.5, 36.75, -0.2, floor + 5.6, floor + 12.6, glass);

  // 2. Mid-Century Main Wing (1964 brick + precast concrete curtain wing)
  const mainEave = floor + 13.4;
  // Brick east bay (adjacent to bridge).
  kit.box([16.8, footing, -15.3], [34.0, mainEave, 4.9], brick, { top: roofMetal });
  // Narrow vertical slit windows on the brick bay's west (-Z) plaza facade.
  for (let i = 0; i < 6; i++) {
    const x = 18.6 + i * 2.6;
    kit.wall(x + 0.7, -15.35, x, -15.35, floor + 5.5, floor + 8.6, { ...darkGlass, fit: [1, 1] });
  }
  // West/center classroom block: recessed brick/glass ground floor + upper precast grid.
  kit.box([-50.6, footing, -14.4], [16.8, floor + 4.4, 4.9], { surface: 'storefront' });
  kit.box([-50.6, floor + 4.4, -15.3], [16.8, mainEave, 4.9], precast, { top: roofMetal });
  kit.wall(16.5, -15.35, -50.2, -15.35, floor + 5.0, mainEave - 0.7, { surface: 'panelGrid', fit: [24, 2] });
  kit.wall(-50.2, 4.95, 16.5, 4.95, floor + 5.0, mainEave - 0.7, { surface: 'panelGrid', fit: [24, 2] });
  // Vertical precast pilasters along the main wing facade.
  for (let x = -49; x <= 16; x += 3.8) {
    kit.box([x - 0.16, footing, -15.55], [x + 0.16, mainEave, -15.2], precast);
  }
  // Protruding pale precast entry bay & rooftop penthouse.
  kit.box([-33.6, footing, -17.6], [-27.0, mainEave + 0.5, -15.2], limestone, { top: roofMetal });
  kit.decal('door', [-30.3, floor + 1.6, -17.65], [0, 0, -1], 2.6, 3.0);
  kit.box([-14, mainEave, -10.5], [10, mainEave + 3.4, -1.5], precast, { top: roofMetal });

  // 3. Octagonal Brick Auditorium Pavilion + Brick Neck facing Haigis Mall
  const octRing: Ring = [
    [18.2, -44.0], [23.6, -35.4], [18.6, -26.7], [8.6, -26.8], [3.7, -35.5], [8.6, -44.0],
  ];
  const [octCx, octCz] = ringCentre(octRing);
  const octEave = floor + 7.4;
  kit.prism([octRing], footing, octEave, brick);
  for (const [vx, vz] of octRing) {
    kit.box([vx - 0.45, footing, vz - 0.45], [vx + 0.45, octEave + 0.25, vz + 0.45], precast);
  }
  // Faceted pyramidal roof over the pavilion.
  const octTop = floor + 10.6;
  for (let i = 0; i < octRing.length; i++) {
    const [ax, az] = octRing[i]!;
    const [bx, bz] = octRing[(i + 1) % octRing.length]!;
    kit.poly([[ax, octEave, az], [bx, octEave, bz], [octCx, octTop, octCz]], roofMetal, [0, 1, 0]);
  }
  kit.box([10.7, footing, -26.8], [16.8, floor + 5.2, -15.2], brick, { top: roofMetal });

  // 4. South/East 2002 Alfond Management Center Wing (curved glass + rotunda + limestone stair tower)
  const alfondH = floor + 12.4;
  kit.box([-85.6, footing, -40.2], [-61.0, alfondH, -22.2], darkGlass, { top: roofMetal });
  kit.box([-85.6, footing, -40.2], [-61.0, floor + 3.2, -22.2], brick);
  // Limestone vertical stair/elevator tower on the south-west corner.
  kit.box([-81.5, footing, -43.0], [-70.2, floor + 15.2, -33.0], limestone, { top: roofMetal });
  // East glazed bar connecting back toward the main wing.
  kit.box([-85.6, footing, -22.2], [-58.8, alfondH, 5.2], darkGlass, { top: roofMetal });
  kit.box([-85.6, footing, -22.2], [-58.8, floor + 3.2, 5.2], brick);
  // Precast cornice band around the Alfond wings.
  kit.box([-85.9, alfondH - 0.9, -40.5], [-58.6, alfondH + 0.3, 5.4], limestone, { top: roofMetal });
  // Cylindrical glass rotunda drum nestled in the courtyard corner.
  const drumRing: Ring = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    return [-63.2 + 5.8 * Math.cos(a), -16.8 + 5.8 * Math.sin(a)];
  });
  kit.prism([drumRing], footing, floor + 10.8, glass, { top: roofMetal });
};

export default build;
