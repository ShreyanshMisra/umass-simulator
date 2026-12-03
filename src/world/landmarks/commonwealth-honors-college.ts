import {
  groundRange, ringArea, ringCentre, samplePoints, scaleRing, type LandmarkBuilder, type Paint, type Ring, type V3,
} from './kit';

/**
 * Commonwealth Honors College Residential Community: six courtyard halls
 * (Elm, Sycamore, Oak, Maple, Birch, Linden) mixing warm terracotta brick and
 * cream limestone facades, continuous third-floor and ground-level glass ribbons,
 * dark zinc/slate barrel-arched roofs, the Commons/Roots rooftop drum pavilion,
 * and the CHC courtyard monument sign.
 */

const BRICK: Paint = { surface: 'terracottaBrick', color: 0xe6c8bd };
const STONE: Paint = { surface: 'buffLimestone', color: 0xf4ebd9 };
const PLINTH: Paint = { surface: 'concrete', color: 0xded8cc };
const GLASS: Paint = { surface: 'curtain', color: 0x627a88 };
const STORE: Paint = { surface: 'storefront', color: 0x728894 };
const ZINC: Paint = { surface: 'zincPanel', color: 0x4f565e };
const METAL_ROOF: Paint = { surface: 'metalRoof', color: 0xc2c8ce };
const DARK_ROOF: Paint = { surface: 'concrete', color: 0x464c52 };
const PAVERS: Paint = { surface: 'pavers', color: 0xd6cfc2 };

function wrapRibbons(
  kit: Parameters<LandmarkBuilder>[0],
  ring: Ring,
  bands: [number, number, Paint, number][],
) {
  const ccw = ringArea(ring) < 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!;
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 3.5) continue;
    const dx = bx - ax, dz = bz - az;
    const nx = (-dz / len) * (ccw ? 1 : -1) * 0.08;
    const nz = (dx / len) * (ccw ? 1 : -1) * 0.08;
    for (const [y0, y1, paint, bay] of bands) {
      const p: Paint = { ...paint, fit: [Math.max(2, Math.round(len / bay)), 1] };
      if (ccw) kit.wall(ax + nx, az + nz, bx + nx, bz + nz, y0, y1, p);
      else kit.wall(bx + nx, bz + nz, ax + nx, az + nz, y0, y1, p);
    }
  }
}

function addVaultCrown(kit: Parameters<LandmarkBuilder>[0], ring: Ring, topY: number, rise: number, roof: Paint) {
  const c = ringCentre(ring);
  const c3: V3 = [c[0], 0, c[1]];
  const lift = (s: number, y: number): V3[] => scaleRing(ring, s, c).map(([x, z]) => [x, y, z]);
  const eave = lift(1.015, topY);
  const mid = lift(0.68, topY + rise * 0.72);
  const ridge = lift(0.28, topY + rise);
  kit.loft(eave, mid, roof, c3);
  kit.loft(mid, ridge, roof, c3);
  kit.prism([scaleRing(ring, 0.28, c)], topY + rise - 0.05, topY + rise, null, { top: roof });
}

const build: LandmarkBuilder = (kit, site) => {
  const specs: { id: string; h: number; wall: Paint; roof: 'vault' | 'crown' | 'gable'; ribbons: number[] }[] = [
    { id: 'way/304034779', h: 30.5, wall: STONE, roof: 'crown', ribbons: [0.4, 3.6, 16.5] },      // Elm Hall (tall tower + dark crown)
    { id: 'way/304034780', h: 22.8, wall: BRICK, roof: 'vault', ribbons: [0.4, 3.8, 11.4] },      // Sycamore Hall (curved brick + dark vault)
    { id: 'way/220564406', h: 21.8, wall: STONE, roof: 'crown', ribbons: [0.4, 3.6, 10.8] },      // Oak Hall (blonde limestone bar)
    { id: 'way/220564409', h: 19.6, wall: BRICK, roof: 'vault', ribbons: [0.4, 3.8, 10.2] },      // Maple Hall (brick courtyard + curved vault)
    { id: 'way/220564408', h: 16.4, wall: STONE, roof: 'gable', ribbons: [0.4, 3.4, 7.6] },       // Birch Hall (pale stone + metal roof)
    { id: 'way/220564407', h: 16.6, wall: STONE, roof: 'gable', ribbons: [0.4, 3.4, 7.8] },       // Linden (pale stone + metal roof)
  ];

  const centres: [number, number][] = [];
  for (const spec of specs) {
    const ring = site.footprints[spec.id]?.polygon[0];
    if (!ring) continue;
    centres.push(ringCentre(ring));
    const terrain = groundRange(site.ground, samplePoints(ring, 5));
    const floor = terrain.max;
    const footing = terrain.min - 1.2;
    const baseTop = floor + 4.1;
    const wallTop = floor + spec.h;

    // 1-storey cream limestone/concrete podium + main brick/stone upper shaft.
    kit.prism([ring], footing, baseTop, PLINTH);
    kit.prism([ring], baseTop, wallTop, spec.wall, { top: DARK_ROOF });

    // Ground storefront loggia + continuous 3rd-floor ribbon windows + upper floor bands.
    const bands: [number, number, Paint, number][] = [
      [floor + spec.ribbons[0]!, floor + spec.ribbons[1]!, STORE, 3.2],
      [floor + spec.ribbons[2]!, floor + spec.ribbons[2]! + 2.5, GLASS, 2.8],
    ];
    if (spec.h > 20) bands.push([floor + 14.4, floor + 16.8, GLASS, 3.0]);
    if (spec.h > 26) bands.push([floor + 20.0, floor + 22.4, GLASS, 3.0]);
    wrapRibbons(kit, ring, bands);

    // Roof silhouette: dark zinc/slate barrel vault, pale metal gable, or dark tower penthouse crown.
    if (spec.roof === 'vault') {
      addVaultCrown(kit, ring, wallTop, 3.6, ZINC);
    } else if (spec.roof === 'gable') {
      addVaultCrown(kit, ring, wallTop, 2.8, METAL_ROOF);
    } else {
      kit.prism([ring], wallTop, wallTop + 3.2, ZINC, { top: DARK_ROOF });
    }

    // Thin white canopy overhang above the courtyard ground storefront.
    const canopy = scaleRing(ring, 1.03, ringCentre(ring));
    kit.prism([canopy], floor + 3.75, floor + 4.05, PLINTH, { top: PLINTH });
  }

  // Roots / Commons 2-storey white glazed pavilion + two iconic rooftop cylindrical drums (photos 03 & 04)
  const sycRing = site.footprints['way/304034780']?.polygon[0];
  const elmRing = site.footprints['way/304034779']?.polygon[0];
  if (sycRing && elmRing) {
    const [sx, sz] = ringCentre(sycRing);
    const [ex, ez] = ringCentre(elmRing);
    const px = sx * 0.45 + ex * 0.55 - 8;
    const pz = sz * 0.45 + ez * 0.55 + 6;
    const pg = site.ground(px, pz);
    // Low glazed conservatory wing + twin cylindrical rooftop drums
    const pav: Ring = [
      [px - 10, pz - 6], [px + 10, pz - 6], [px + 12, pz + 7], [px - 8, pz + 7],
    ];
    kit.prism([pav], pg - 1.0, pg + 7.2, PLINTH, { top: METAL_ROOF });
    kit.solidRing(pav);
    wrapRibbons(kit, pav, [[pg + 0.3, pg + 3.4, STORE, 2.6], [pg + 3.9, pg + 6.6, GLASS, 2.6]]);
    for (const [ox, oz, r, h] of [[-4.2, -0.8, 3.8, 2.6], [4.5, 1.2, 2.6, 2.2]] as const) {
      const drum: Ring = Array.from({ length: 10 }, (_, k) => {
        const a = (k / 10) * Math.PI * 2;
        return [px + ox + Math.cos(a) * r, pz + oz + Math.sin(a) * r];
      });
      kit.prism([drum], pg + 7.1, pg + 7.2 + h, PLINTH, { top: METAL_ROOF });
    }
  }

  // Central courtyard paved plaza & CHC monument sign (photo 01)
  if (centres.length >= 4) {
    const mx = centres.reduce((s, p) => s + p[0], 0) / centres.length;
    const mz = centres.reduce((s, p) => s + p[1], 0) / centres.length;
    const mg = site.ground(mx, mz);
    kit.box([mx - 3.6, mg - 0.5, mz - 2.4], [mx + 3.6, mg + 0.08, mz + 2.4], PAVERS, { skip: ['bottom'] });
    kit.box([mx - 2.2, mg, mz - 0.16], [mx + 2.2, mg + 2.2, mz + 0.16], { surface: 'plain', color: 0x861b22 }, { skip: ['bottom'] });
    kit.decal('honorsSign', [mx, mg + 1.4, mz + 0.17], [0, 0, 1], 4.0, 1.15);
    kit.decal('honorsSign', [mx, mg + 1.4, mz - 0.17], [0, 0, -1], 4.0, 1.15);
    kit.box([mx - 2.25, mg + 2.15, mz - 0.2], [mx + 2.25, mg + 2.55, mz + 0.2], { surface: 'plain', color: 0x353b42 }, { skip: [] });
  }
};

export default build;
