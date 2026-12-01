import { groundRange, samplePoints, type Decal, type LandmarkKit, type LandmarkSite, type Paint, type Ring, type Tint } from './kit';

/**
 * Shared storefront vocabulary for the North Pleasant Street bar strip. A
 * facade is drawn in its own frame: x runs along the frontage, +z points out
 * to the sidewalk and y = 0 is the shop floor.
 */

export interface Facade {
  /** Shop glass with a warm interior glow, drawn in front of any wall panel. */
  shopGlass(x0: number, x1: number, y0: number, y1: number, glow?: number): void;
  /** Painted or masonry wall panel slightly proud of the body. */
  panel(x0: number, x1: number, y0: number, y1: number, paint: Paint, out?: number): void;
  /** Sloped fabric awning with a valance and closed ends. */
  awning(x0: number, x1: number, top: number, depth: number, drop: number, color: Tint): void;
  /** Projecting band (cornice, sign board or fascia) with a lit or painted face. */
  band(x0: number, x1: number, y0: number, y1: number, out: number, paint: Paint): void;
  decal(name: Decal, x: number, y: number, w: number, h: number, glow?: number, out?: number): void;
  /** Vertical blade sign projecting from the wall. */
  blade(name: Decal, x: number, y: number, w: number, h: number): void;
  /** Sidewalk spot just outside a door, for the beer interaction. */
  beerSpot(x: number): void;
}

export function facade(kit: LandmarkKit, origin: [number, number], rotY: number, floor: number, draw: (f: Facade) => void) {
  kit.at(origin[0], floor, origin[1], rotY, () => draw({
    shopGlass(x0, x1, y0, y1, glow = 0.35) {
      kit.wall(x0, 0.12, x1, 0.12, y0, y1, { surface: 'storefront', fit: [Math.max(1, Math.round((x1 - x0) / 2.2)), 1], glow });
    },
    panel(x0, x1, y0, y1, paint, out = 0.04) {
      // Panels that start at the shop floor run down past the footing on sloping sidewalks.
      kit.wall(x0, out, x1, out, y0 <= 0 ? y0 - 3 : y0, y1, paint);
    },
    awning(x0, x1, top, depth, drop, color) {
      const fabric: Paint = { surface: 'plain', color };
      const low = top - drop;
      kit.poly([[x0, low, depth], [x1, low, depth], [x1, top, 0.05], [x0, top, 0.05]], fabric, [0, 1, 1]);
      kit.poly([[x0, low, 0.05], [x1, low, 0.05], [x1, low, depth], [x0, low, depth]], { surface: 'plain', color: 0x2a2622 }, [0, -1, 0]);
      kit.wall(x0, depth, x1, depth, low - 0.35, low, fabric);
      kit.poly([[x0, low - 0.35, 0.05], [x0, low - 0.35, depth], [x0, low, depth], [x0, top, 0.05]], fabric, [-1, 0, 0]);
      kit.poly([[x1, low - 0.35, depth], [x1, low - 0.35, 0.05], [x1, top, 0.05], [x1, low, depth]], fabric, [1, 0, 0]);
    },
    band(x0, x1, y0, y1, out, paint) {
      kit.box([x0, y0, 0], [x1, y1, out], paint, { skip: ['north'] });
    },
    decal(name, x, y, w, h, glow = 0, out = 0.06) {
      // Always in front of shop glass and wall panels.
      kit.decal(name, [x, y, Math.max(out, 0.15)], [0, 0, 1], w, h, { glow });
    },
    blade(name, x, y, w, h) {
      kit.box([x - 0.06, y - h / 2, 0.1], [x + 0.06, y + h / 2, w + 0.1], { surface: 'plain', color: 0x1d1d1f }, { skip: [] });
      kit.decal(name, [x + 0.06, y, w / 2 + 0.1], [1, 0, 0], w, h, { glow: 0.3 });
      kit.decal(name, [x - 0.06, y, w / 2 + 0.1], [-1, 0, 0], w, h, { glow: 0.3 });
      kit.box([x - 0.03, y + h / 2, 0], [x + 0.03, y + h / 2 + 0.06, w + 0.2], { surface: 'plain', color: 0x1d1d1f });
    },
    beerSpot(x) {
      kit.marker('beer', [x, 0, 2.2]);
    },
  }));
}

/** Extrude a downtown footprint from below the sidewalk to its parapet with a flat tar roof. */
export function body(kit: LandmarkKit, site: LandmarkSite, ring: Ring, height: number, paint: Paint, roof: Tint = 0x4a4744) {
  const range = groundRange(site.ground, samplePoints(ring, 2));
  const floor = range.max + 0.12, footing = range.min - 1;
  kit.prism([ring], footing, floor + height, paint, { top: { surface: 'plain', color: roof } });
  return { floor, footing };
}

/** Low parapet cap around the roof edge of an axis-aligned span. */
export function coping(kit: LandmarkKit, x0: number, x1: number, z0: number, z1: number, y: number, paint: Paint) {
  kit.box([x0 - 0.15, y, z0 - 0.15], [x1 + 0.15, y + 0.35, z1 + 0.15], paint, { skip: ['bottom'] });
}

