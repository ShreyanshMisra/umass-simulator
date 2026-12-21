import { BufferGeometry, Color, Float32BufferAttribute, Matrix3, Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three';
import type { Point } from '../geodata';

/**
 * Geometry kit shared by the hero landmark builders. Everything is authored in
 * a landmark's local frame: metres, +Y up, +X along the anchor's rotY, origin
 * on the terrain at the anchor. The kit never touches the DOM, so builders run
 * under node:test to verify triangle budgets.
 */

export type V3 = [number, number, number];
export type Ring = Point[];

/** Repeating atlas tiles (8 x 4 grid of 128 px cells). `size` is the world size of one repeat in metres. */
export const SURFACES = {
  brick: { tile: 0, size: [2, 2] },
  granite: { tile: 1, size: [2.2, 2.2] },
  concrete: { tile: 2, size: [4, 4] },
  slate: { tile: 3, size: [2.4, 2.4] },
  pavers: { tile: 4, size: [4, 4] },
  slit: { tile: 5, size: [1, 3.11] },
  oldBrick: { tile: 6, size: [2, 2] },
  clapboard: { tile: 7, size: [2.4, 2.4] },
  plain: { tile: 8, size: [4, 4] },
  metalRoof: { tile: 9, size: [3, 3] },
  storefront: { tile: 10, size: [2.4, 3.4] },
  panelGrid: { tile: 11, size: [1.6, 3.4] },
  brickWindow: { tile: 12, size: [2.8, 3.3] },
  curtain: { tile: 13, size: [1.6, 3.6] },
  ribs: { tile: 14, size: [1.5, 4] },
  foliage: { tile: 15, size: [3, 3] },
  // Wave 2 & Athletics expansion tiles (slots 16..27)
  swTowerBrick: { tile: 16, size: [2.4, 3.3] },
  lederleWaffle: { tile: 17, size: [2.4, 3.4] },
  copperFins: { tile: 18, size: [1.6, 3.4] },
  massTimber: { tile: 19, size: [2.4, 2.4] },
  zincPanel: { tile: 20, size: [2, 2] },
  georgianBrick: { tile: 21, size: [2.8, 3.6] },
  turfStripes: { tile: 22, size: [9.14, 9.14] },
  endzoneMaroon: { tile: 23, size: [4, 4] },
  terracottaBrick: { tile: 24, size: [2.2, 2.2] },
  buffLimestone: { tile: 25, size: [3, 3] },
  bleacher: { tile: 26, size: [2.4, 1.6] },
  warmGlass: { tile: 27, size: [2, 3.6] },
} as const satisfies Record<string, { tile: number; size: readonly [number, number] }>;
export type Surface = keyof typeof SURFACES;

const AO_SURFACES = new Set<Surface>([
  'brick', 'granite', 'concrete', 'slate', 'oldBrick', 'clapboard',
  'brickWindow', 'ribs', 'swTowerBrick', 'lederleWaffle', 'copperFins',
  'massTimber', 'zincPanel', 'georgianBrick', 'terracottaBrick', 'buffLimestone',
]);

/** Pixel rectangles in the 1024 x 1024 decal sheet (top-left 512 x 512 preserves Wave 1 + Phase 9 slots). */
export const DECALS = {
  duBoisSign: [0, 0, 256, 28],
  studentUnionSign: [0, 28, 256, 28],
  campusCenterSign: [0, 56, 256, 28],
  facSign: [0, 84, 256, 28],
  mullinsSign: [0, 112, 256, 40],
  recRoomSign: [320, 512, 192, 88],
  spokeSign: [0, 152, 256, 48],
  stackersSign: [0, 200, 256, 48],
  monkeySign: [0, 248, 256, 48],
  mcmurphysSign: [0, 296, 256, 48],
  antoniosSign: [0, 344, 256, 48],
  stadiumSign: [0, 394, 256, 30],
  scoreboard: [0, 426, 256, 72],
  clock: [256, 0, 64, 64],
  rose: [320, 0, 64, 64],
  arch: [384, 0, 32, 64],
  archPair: [416, 0, 64, 64],
  portal: [480, 0, 32, 64],
  dormer: [256, 64, 32, 32],
  door: [288, 64, 32, 64],
  doorRed: [320, 64, 32, 64],
  neonBeer: [352, 64, 64, 32],
  neonOpen: [352, 96, 64, 32],
  pizzaSlice: [416, 64, 64, 64],
  shopWindow: [480, 64, 32, 64],
  sashWindow: [256, 128, 32, 48],
  bayArch: [288, 128, 64, 64],
  // Wave 2 & Athletics decal slots (512..1024 quadrants)
  goodellSign: [512, 0, 256, 32],
  isenbergSign: [512, 32, 320, 32],
  isbSign: [512, 64, 320, 32],
  worcesterSign: [512, 96, 256, 32],
  recCenterSign: [512, 128, 256, 32],
  honorsSign: [512, 160, 320, 32],
  berkshireSign: [512, 192, 256, 40],
  hampshireSign: [512, 232, 256, 40],
  franklinSign: [512, 272, 256, 40],
  garberMesh: [256, 224, 128, 96],
  garberSign: [512, 312, 256, 36],
  garberScoreboard: [512, 352, 256, 72],
  umassEndzone: [512, 424, 256, 64],
  minutemenEndzone: [768, 424, 256, 64],
  midfieldEmblem: [832, 0, 128, 128],
  palladianWindow: [832, 128, 64, 128],
  cupolaWindow: [896, 128, 48, 96],
  haigisSign: [0, 512, 320, 36],
  cinemaSign: [0, 552, 256, 64],
  rotarySign: [0, 620, 192, 48],
  umassSkateSign: [0, 744, 256, 168],
  umassRailJamBanner: [256, 744, 512, 112],
  umsbcBanner: [256, 856, 512, 56],
  umsbcSideBanner: [768, 744, 96, 280],
  snowFence: [0, 912, 256, 64],
  skateScuffs: [256, 912, 256, 64],
  flagUmsbc: [864, 744, 64, 256],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type Decal = keyof typeof DECALS;
export const DECAL_SHEET = 1024;

export type Tint = number | string;
export interface Paint {
  surface: Surface;
  color?: Tint;
  /** Positive values emit continuously. Negative values scale emission with the sunset/night lighting uniform. */
  glow?: number;
  /** Map the face's quad corners to exactly nu x nv repeats instead of world-scale UVs. */
  fit?: [number, number];
  /** Shift world-scale UVs, in repeats, to align a pattern with an edge. */
  offset?: [number, number];
}

const UP = new Vector3(0, 1, 0);
const EPS = 0.002;
const tints = new Map<Tint, Color>();
function tint(value: Tint | undefined): Color {
  const key = value ?? 0xffffff;
  let color = tints.get(key);
  if (!color) tints.set(key, color = new Color(key));
  return color;
}

const brickTints = new Map<Tint, Color>();
/** Brick tiles are already red, so a red tint is mostly read as lightness. Otherwise the two multiply to crimson. */
function brickTint(value: Tint | undefined): Color {
  const key = value ?? 0xffffff;
  let color = brickTints.get(key);
  if (!color) {
    const base = tint(value), level = base.r * 0.45 + base.g * 0.4 + base.b * 0.15;
    brickTints.set(key, color = base.clone().lerp(new Color().setScalar(level), 0.7));
  }
  return color;
}

class Layer {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  surface: number[] = [];

  get triangles() { return this.positions.length / 9; }

  push(p: Vector3, n: Vector3, u: number, v: number, c: Color, tile: number, glow: number) {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.uvs.push(u, v);
    this.colors.push(c.r, c.g, c.b);
    this.surface.push(tile, glow);
  }

  geometry(): BufferGeometry | undefined {
    if (!this.positions.length) return undefined;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    g.setAttribute('surface', new Float32BufferAttribute(this.surface, 2));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function newell(points: Vector3[]): Vector3 {
  const n = new Vector3();
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  return n.normalize();
}

/** Signed shoelace area in the XZ plane. Positive rings run clockwise on a north-up map. */
export function ringArea(ring: Ring): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    area += ax * bz - bx * az;
  }
  return area / 2;
}

/** A named point for later gameplay systems, e.g. a sidewalk beer spot outside a bar. */
export interface LandmarkMarker { kind: 'beer'; position: V3 }

export type RailKind = 'rail' | 'hubba' | 'ledge' | 'coping' | 'wallride';
export interface RailSegment {
  a: V3;
  b: V3;
  kind: RailKind;
  label?: string;
}

export class LandmarkKit {
  readonly surfaces = new Layer();
  readonly decals = new Layer();
  readonly markers: LandmarkMarker[] = [];
  readonly rails: RailSegment[] = [];
  readonly solids: Ring[] = [];
  readonly seats: { x: number; y: number; z: number; yaw: number }[] = [];

  seat(x: number, y: number, z: number, yaw: number) {
    const p = new Vector3(x,y,z).applyMatrix4(this.matrix);
    const dir = new Vector3(Math.sin(yaw),0,Math.cos(yaw)).transformDirection(this.matrix);
    this.seats.push({ x:p.x, y:p.y, z:p.z, yaw:Math.atan2(dir.x,dir.z) });
  }
  private matrix = new Matrix4();
  private normalMatrix = new Matrix3();

  get triangles() { return this.surfaces.triangles + this.decals.triangles; }

  /** Run `draw` with an extra local transform (for repeated faces or rotated wings). */
  within(transform: Matrix4, draw: () => void): this {
    const previous = this.matrix.clone();
    this.matrix.multiply(transform);
    this.normalMatrix.getNormalMatrix(this.matrix);
    try { draw(); } finally {
      this.matrix.copy(previous);
      this.normalMatrix.getNormalMatrix(previous);
    }
    return this;
  }

  /** Translate then rotate about Y. */
  at(x: number, y: number, z: number, rotY: number, draw: () => void): this {
    return this.within(new Matrix4().makeRotationY(rotY).setPosition(x, y, z), draw);
  }

  /**
   * A planar convex polygon. Points run counterclockwise seen from the front;
   * `facing` flips the winding if it disagrees. Fit UVs need exactly 4 points
   * ordered bottom-left, bottom-right, top-right, top-left.
   */
  poly(points: V3[], paint: Paint, facing?: V3): this {
    const pts = points.map(p => new Vector3(...p).applyMatrix4(this.matrix));
    let normal = newell(pts);
    let fitOrder = [0, 1, 2, 3];
    if (facing) {
      const want = new Vector3(...facing).applyMatrix3(this.normalMatrix);
      if (normal.dot(want) < 0) {
        pts.reverse();
        normal = normal.negate();
        fitOrder = [3, 2, 1, 0];
      }
    }
    if (!Number.isFinite(normal.x) || normal.lengthSq() < 0.5) return this;
    const { tile, size } = SURFACES[paint.surface];
    const color = (/brick$/i.test(paint.surface ?? '') ? brickTint : tint)(paint.color), glow = paint.glow ?? 0;
    let minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const applySoffitAo = glow === 0 && AO_SURFACES.has(paint.surface) && normal.y < -0.65;
    const applyGroundAo = glow === 0 && AO_SURFACES.has(paint.surface) && Math.abs(normal.y) < 0.55
      && minY <= 0.65 && minY >= -2.5 && maxY - minY >= 1.2;
    let aoColors: Color[] | undefined;
    if (applySoffitAo || applyGroundAo) {
      aoColors = pts.map(p => {
        const ao = applySoffitAo
          ? 0.82
          : 0.87 + 0.13 * Math.min(1, Math.max(0, (p.y - minY) / 1.3));
        return color.clone().multiplyScalar(ao);
      });
    }
    let uv: [number, number][];
    if (paint.fit && pts.length === 4) {
      const [nu, nv] = paint.fit;
      const corners: [number, number][] = [[EPS, EPS], [nu - EPS, EPS], [nu - EPS, nv - EPS], [EPS, nv - EPS]];
      uv = fitOrder.map(i => corners[i]!);
    } else {
      const horizontal = Math.abs(normal.y) > 0.999;
      const t = horizontal ? new Vector3(1, 0, 0) : new Vector3().crossVectors(UP, normal).normalize();
      const b = horizontal ? new Vector3(0, 0, -Math.sign(normal.y)) : new Vector3().crossVectors(normal, t);
      const [ou, ov] = paint.offset ?? [0, 0];
      uv = pts.map(p => [p.dot(t) / size[0] + ou, p.dot(b) / size[1] + ov]);
    }
    for (let i = 1; i + 1 < pts.length; i++) {
      for (const k of [0, i, i + 1]) this.surfaces.push(pts[k]!, normal, uv[k]![0], uv[k]![1], aoColors ? aoColors[k]! : color, tile, glow);
    }
    return this;
  }

  /** Quad with corners counterclockwise from the front: bottom-left, bottom-right, top-right, top-left. */
  quad(a: V3, b: V3, c: V3, d: V3, paint: Paint): this {
    return this.poly([a, b, c, d], paint);
  }

  /** Vertical wall from (x0, z0) to (x1, z1). It faces right of the walking direction on a north-up map. */
  wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, paint: Paint): this {
    return this.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], paint);
  }

  /** Axis-aligned box. `skip` omits hidden faces, e.g. 'bottom'. */
  box(min: V3, max: V3, paint: Paint, options: { top?: Paint; skip?: BoxFace[] } = {}): this {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    const skip = new Set(options.skip ?? ['bottom']);
    if (!skip.has('north')) this.wall(x1, z0, x0, z0, y0, y1, paint); // faces -Z
    if (!skip.has('south')) this.wall(x0, z1, x1, z1, y0, y1, paint); // faces +Z
    if (!skip.has('west')) this.wall(x0, z0, x0, z1, y0, y1, paint); // faces -X
    if (!skip.has('east')) this.wall(x1, z1, x1, z0, y0, y1, paint); // faces +X
    if (!skip.has('top')) this.poly([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], options.top ?? paint, [0, 1, 0]);
    if (!skip.has('bottom')) this.poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], paint, [0, -1, 0]);
    return this;
  }

  /** Square-section post or rail joining two points in the current local frame. */
  beam(a: V3, b: V3, width: number, paint: Paint) {
    const start = new Vector3(...a), direction = new Vector3(...b).sub(start);
    const length = direction.length();
    const rotation = new Quaternion().setFromUnitVectors(new Vector3(0,1,0), direction.normalize());
    const matrix = new Matrix4().makeRotationFromQuaternion(rotation).setPosition(start);
    return this.within(matrix, () => this.box([-width/2,0,-width/2],[width/2,length,width/2],paint));
  }

  /** Extrude an outline with optional holes. Walls face out of solid material; caps are optional. */
  prism(rings: Ring[], y0: number, y1: number, walls: Paint | null,
    caps: { top?: Paint | null; bottom?: Paint | null } = {}): this {
    const [outer, ...holes] = rings;
    if (!outer || outer.length < 3) return this;
    if (walls) {
      rings.forEach((ring, index) => {
        // Exterior rings need visually counterclockwise order, holes clockwise.
        const ordered = (ringArea(ring) > 0) === (index === 0) ? ring.slice().reverse() : ring;
        for (let i = 0; i < ordered.length; i++) {
          const [ax, az] = ordered[i]!, [bx, bz] = ordered[(i + 1) % ordered.length]!;
          if (ax !== bx || az !== bz) this.wall(ax, az, bx, bz, y0, y1, walls);
        }
      });
    }
    if (caps.top || caps.bottom) {
      const contour = outer.map(([x, z]) => new Vector2(x, z));
      const holeVectors = holes.map(h => h.map(([x, z]) => new Vector2(x, z)));
      const all = [...contour, ...holeVectors.flat()];
      for (const tri of ShapeUtils.triangulateShape(contour, holeVectors)) {
        const [a, b, c] = tri.map(i => all[i]!) as [Vector2, Vector2, Vector2];
        if (caps.top) this.poly([[a.x, y1, a.y], [b.x, y1, b.y], [c.x, y1, c.y]], caps.top, [0, 1, 0]);
        if (caps.bottom) this.poly([[a.x, y0, a.y], [b.x, y0, b.y], [c.x, y0, c.y]], caps.bottom, [0, -1, 0]);
      }
    }
    return this;
  }

  /**
   * Pitched roof over a rectangle. `along` is the ridge axis. Each end is a
   * gable (with a wall triangle painted `gableWall`) or a hip. Pass `null` for
   * an end that dies into another roof.
   */
  roof(r: RoofSpec): this {
    const along = r.along ?? 'x';
    const [u0, u1, w0, w1] = along === 'x' ? [r.x0, r.x1, r.z0, r.z1] : [r.z0, r.z1, r.x0, r.x1];
    const map = (u: number, y: number, w: number): V3 => along === 'x' ? [u, y, w] : [w, y, u];
    const half = (w1 - w0) / 2, mid = (w0 + w1) / 2, rise = r.ridge - r.eave;
    const o = r.overhang ?? 0.45, drop = o * rise / half;
    const ends = r.ends ?? ['gable', 'gable'];
    const ra = ends[0] === 'hip' ? u0 + half : u0, rb = ends[1] === 'hip' ? u1 - half : u1;
    const ea = ends[0] === null ? u0 : u0 - o, eb = ends[1] === null ? u1 : u1 + o;
    const low = r.eave - drop;
    const roofPaint: Paint = { surface: r.surface ?? 'slate', ...(r.color !== undefined && { color: r.color }) };
    // Two long slopes.
    this.poly([map(ea, low, w0 - o), map(eb, low, w0 - o), map(rb, r.ridge, mid), map(ra, r.ridge, mid)], roofPaint, [0, 1, 0]);
    this.poly([map(ea, low, w1 + o), map(eb, low, w1 + o), map(rb, r.ridge, mid), map(ra, r.ridge, mid)], roofPaint, [0, 1, 0]);
    ends.forEach((end, i) => {
      const u = i ? u1 : u0, e = i ? eb : ea, ridgeEnd = i ? rb : ra;
      const out = (i ? 1 : -1);
      if (end === 'hip') {
        this.poly([map(e, low, w0 - o), map(e, low, w1 + o), map(ridgeEnd, r.ridge, mid)], roofPaint, [0, 1, 0]);
      } else if (end === 'gable' && r.gableWall) {
        const hint = map(out, 0, 0);
        this.poly([map(u, r.eave, w0), map(u, r.eave, w1), map(u, r.ridge, mid)], r.gableWall, hint);
      }
    });
    return this;
  }

  /** Four-sided pyramid (spire or hipped cap) on a rectangle. */
  pyramid(cx: number, cz: number, width: number, depth: number, y0: number, y1: number, paint: Paint,
    apex: V3 = [cx, y1, cz]): this {
    const x0 = cx - width / 2, x1 = cx + width / 2, z0 = cz - depth / 2, z1 = cz + depth / 2;
    const corners: V3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
    for (let i = 0; i < 4; i++) {
      const a = corners[i]!, b = corners[(i + 1) % 4]!;
      const out: V3 = [(a[0] + b[0]) / 2 - cx, 0.5, (a[2] + b[2]) / 2 - cz];
      this.poly([a, b, apex], paint, out);
    }
    return this;
  }

  /** Record a gameplay point in the landmark frame (honours the current transform). */
  marker(kind: LandmarkMarker['kind'], position: V3): this {
    const p = new Vector3(...position).applyMatrix4(this.matrix);
    this.markers.push({ kind, position: [p.x, p.y, p.z] });
    return this;
  }

  /** Record a grindable rail, ledge, hubba, coping, or wallride segment in the landmark frame. */
  rail(a: V3, b: V3, kind: RailKind, label?: string): this {
    const pa = new Vector3(...a).applyMatrix4(this.matrix);
    const pb = new Vector3(...b).applyMatrix4(this.matrix);
    this.rails.push({
      a: [pa.x, pa.y, pa.z],
      b: [pb.x, pb.y, pb.z],
      kind,
      ...(label ? { label } : {}),
    });
    return this;
  }

  /** Skin between two closed rings of equal length (a lower and an upper loop), facing away from `centre`. */
  loft(lower: V3[], upper: V3[], paint: Paint, centre: V3): this {
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length;
      const a = lower[i]!, b = lower[j]!, c = upper[j]!, d = upper[i]!;
      const out: V3 = [(a[0] + b[0]) / 2 - centre[0], 0, (a[2] + b[2]) / 2 - centre[2]];
      const rise = Math.max(0, (c[1] + d[1] - a[1] - b[1]) / 2);
      const run = Math.hypot((c[0] + d[0] - a[0] - b[0]) / 2, (c[2] + d[2] - a[2] - b[2]) / 2);
      const facing: V3 = run > 1e-6 && rise > 1e-6 ? [out[0], Math.hypot(out[0], out[2]) * run / rise, out[2]] : out;
      this.poly([a, b, c, d], paint, facing);
    }
    return this;
  }

  /** Decal quad from the shared sign/ornament sheet, centred at `center` facing `normal` (horizontal). */
  decal(name: Decal, center: V3, normal: V3, width: number, height: number, options: { glow?: number; color?: Tint } = {}): this {
    const n = new Vector3(...normal).normalize();
    const right = new Vector3().crossVectors(UP, n).normalize();
    const c = new Vector3(...center).addScaledVector(n, 0.04);
    const hw = width / 2, hh = height / 2;
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) =>
      c.clone().addScaledVector(right, x!).addScaledVector(UP, y!).applyMatrix4(this.matrix));
    const worldNormal = n.clone().applyMatrix3(this.normalMatrix).normalize();
    const [px, py, pw, ph] = DECALS[name];
    const u0 = px / DECAL_SHEET, u1 = (px + pw) / DECAL_SHEET;
    const v1 = 1 - py / DECAL_SHEET, v0 = 1 - (py + ph) / DECAL_SHEET;
    const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as const;
    const color = tint(options.color), glow = options.glow ?? 0;
    for (const k of [0, 1, 2, 0, 2, 3]) {
      this.decals.push(corners[k]!, worldNormal, uv[k]![0], uv[k]![1], color, 0, glow);
    }
    return this;
  }

  /** Record a closed 2D interior polygon (e.g. a pavilion or hall outside an open bridge footprint) as unstandable. */
  solidRing(ring: Ring): this {
    const p = new Vector3();
    this.solids.push(ring.map(([x, z]) => {
      p.set(x, 0, z).applyMatrix4(this.matrix);
      return [p.x, p.z];
    }));
    return this;
  }

  /** Convenience helper to record a closed axis-aligned rectangle as unstandable. */
  solidBox(x0: number, z0: number, x1: number, z1: number): this {
    return this.solidRing([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
  }

  geometries() {
    return { surfaces: this.surfaces.geometry(), decals: this.decals.geometry() };
  }
}

export type BoxFace = 'north' | 'south' | 'east' | 'west' | 'top' | 'bottom';

export interface RoofSpec {
  x0: number; x1: number; z0: number; z1: number;
  eave: number; ridge: number;
  along?: 'x' | 'z';
  ends?: [RoofEnd, RoofEnd];
  overhang?: number;
  surface?: Surface;
  color?: Tint;
  gableWall?: Paint;
}
export type RoofEnd = 'gable' | 'hip' | null;

/** Area-weighted centroid of a ring. */
export function ringCentre(ring: Ring): Point {
  let x = 0, z = 0, a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    const cross = ax * bz - bx * az;
    x += (ax + bx) * cross; z += (az + bz) * cross; a += cross;
  }
  return a ? [x / (3 * a), z / (3 * a)] : ring[0]!;
}

/** Points every ~`step` metres around a ring, keeping every original corner. */
export function resample(ring: Ring, step: number): Ring {
  const out: Ring = [];
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 0; j < n; j++) out.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]);
  }
  return out;
}

export function scaleRing(ring: Ring, k: number, [cx, cz]: Point = ringCentre(ring)): Ring {
  return ring.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k]);
}

/** Clip a ring to the half-plane a*x + b*z >= c (fine for outlines that cross the line twice). */
export function clipRing(ring: Ring, a: number, b: number, c: number): Ring {
  const out: Ring = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    const fp = a * p[0] + b * p[1] - c, fq = a * q[0] + b * q[1] - c;
    if (fp >= 0) out.push(p);
    if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Lowest and highest terrain under a set of local points. */
export function groundRange(ground: (x: number, z: number) => number, points: Point[]) {
  let min = Infinity, max = -Infinity;
  for (const [x, z] of points) {
    const h = ground(x, z);
    min = Math.min(min, h); max = Math.max(max, h);
  }
  return { min, max };
}

/** Sample a ring's perimeter every `step` metres plus a grid over its bounding box interior. */
export function samplePoints(ring: Ring, step = 4): Point[] {
  const out: Point[] = [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    x0 = Math.min(x0, ax); x1 = Math.max(x1, ax); z0 = Math.min(z0, az); z1 = Math.max(z1, az);
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 0; j < n; j++) out.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]);
  }
  for (let x = x0; x <= x1; x += step) for (let z = z0; z <= z1; z += step) {
    if (insideRing(x, z, ring)) out.push([x, z]);
  }
  return out;
}

export function insideRing(x: number, z: number, ring: Ring): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[j]!;
    if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit;
  }
  return hit;
}

/** Context handed to each builder. */
export interface LandmarkSite {
  id: string;
  /** Reserved outlines transformed into the landmark's local frame. */
  footprints: Record<string, { polygon: Ring[]; height: number }>;
  /** Terrain height relative to the anchor's ground, at a local position. */
  ground(x: number, z: number): number;
}

export type LandmarkBuilder = (kit: LandmarkKit, site: LandmarkSite) => void;
