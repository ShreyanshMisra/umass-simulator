import { body, facade } from './downtown-kit';
import type { LandmarkBuilder, Paint } from './kit';

const brick: Paint = { surface: 'brick', color: 0xd39c8b };
const trim: Paint = { surface: 'plain', color: 0xfff8ea };
const steel: Paint = { surface: 'plain', color: 0x282930 };
const concrete: Paint = { surface: 'concrete' };

// Local +Z faces Pray Street. The east end of the long storefront is on the left.
const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/217242563']!.polygon[0]!;
  const { floor } = body(kit, site, ring, 3.55, brick);
  const x = 17.56, z = 8.28;
  kit.at(0, floor, 0, 0, () => {
    kit.roof({ x0: -x, x1: x, z0: -z, z1: z, eave: 3.55, ridge: 5.55,
      overhang: 0.38, gableWall: brick, color: 0xd7d3cd });
    for (const side of [-1, 1]) {
      kit.box([-x - 0.36, 3.13, side * z - 0.37], [x + 0.36, 3.47, side * z + 0.37], trim);
      for (const end of [-1, 1]) {
        kit.beam([end * (x + 0.36), 3.43, side * (z + 0.38)], [end * (x + 0.36), 5.52, 0], 0.14, trim);
      }
      kit.beam([side * 4.3, 3.53, 8.84], [0, 4.97, 8.84], 0.13, trim);
      kit.beam([side * 4.7, 0, 8.43], [side * 4.7, 3.32, 8.43], 0.075, trim);
    }
    kit.roof({ x0: -4.2, x1: 4.2, z0: 2.3, z1: 8.74, along: 'z', eave: 3.55,
      ridge: 5, overhang: 0.1, gableWall: { surface: 'clapboard' } });
    kit.box([-4.3, 3.45, 8.3], [4.3, 3.58, 8.82], trim);
    kit.decal('recRoomSign', [0, 4.08, 8.77], [0, 0, 1], 1.92, 0.88, { glow: 0.42 });
  });
  // Concrete walk and painted parking lines on the sloped Pray Street frontage.
  for (let i = -6; i < 6; i++) {
    const a = i * 2.92, b = a + 2.90;
    const point = (u: number, v: number): [number, number, number] => [u, site.ground(u, v) + 0.035, v];
    kit.poly([point(a, z), point(b, z), point(b, 11.6), point(a, 11.6)], concrete, [0, 1, 0]);
    if (Math.abs(i) >= 2) kit.poly([point(a, 11.7), point(a + 0.085, 11.7),
      point(a + 0.085, 15.7), point(a, 15.7)], trim, [0, 1, 0]);
  }
  facade(kit, [0, z], 0, floor, f => {
    for (const side of [-1, 1]) {
      for (const center of [3.1, 6.4, 9.5, 12.7, 15.8]) {
        const a = side * center - 1.18, b = a + 2.36;
        const door = center === 9.5;
        f.band(a - 0.07, b + 0.07, door ? -0.18 : 0.42, 2.81, 0.09, trim);
        f.shopGlass(a, b, door ? -0.15 : 0.51, 2.74, 0.16);
        f.band(a + 1.15, a + 1.21, door ? 0 : 0.51, 2.74, 0.15, steel);
        f.band(a, b, 2.37, 2.42, 0.15, steel);
        if (door) for (const dx of [1, 1.36]) f.band(a + dx, a + dx + 0.035, 0.9, 1.35, 0.2, trim);
      }
    }
  });
  facade(kit, [x, 0], Math.PI / 2, floor, f => {
    f.decal('recRoomSign', 0, 4.38, 1.6, 0.73, 0.4);
    f.band(-2.1, 2.1, 3.32, 3.47, 1.55, steel);
    for (const side of [-1, 1]) {
      f.shopGlass(side * 4.6 - 1.2, side * 4.6 + 1.2, 0.62, 2.7);
      kit.beam([side * 2, 0, 1.43], [side * 2, 3.34, 1.43], 0.08, steel);
    }
  });
  // Follow the side walk down to grade and leave a gap at the canopy.
  for (const sign of [-1, 1]) {
    const y = (d: number) => site.ground(x + 1, sign * d) + 0.04 + (8 - d) * 0.025;
    for (let i = 2; i < 8; i++) {
      const a = sign * i, b = sign * (i + 1);
      kit.poly([[x, y(i), a], [x + 1.6, y(i), a], [x + 1.6, y(i + 1), b], [x, y(i + 1), b]], concrete, [0, 1, 0]);
      kit.beam([x + 1.55, y(i), a], [x + 1.55, y(i) + 0.9, a], 0.045, steel);
      kit.beam([x + 1.55, y(i) + 0.9, a], [x + 1.55, y(i + 1) + 0.9, b], 0.05, steel);
    }
  }
};
export default build;
