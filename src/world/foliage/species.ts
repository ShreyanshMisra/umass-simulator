import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  IcosahedronGeometry,
  OctahedronGeometry,
  Vector3,
} from 'three';
import { BARK_HEX, CHERRY_BARK_HEX, type Species } from './palette';

/**
 * Four stylised low-poly New England tree silhouettes, each one merged,
 * non-indexed geometry so a species draws via InstancedMesh.
 * Units are metres; the trunk base sits at the origin and +Y is up.
 *
 * Attributes:
 * - `color`: bark colour on trunk/branch vertices; on canopy vertices a grey light
 *   value (self-shadowed underside and interior darker, sunlit crown lobes brighter)
 *   multiplied by per-tree foliage colour from the palette.
 * - `canopy`: 1 for leaves, 0 for wood, so shading tints leaves only.
 * - Canopy normals blend toward the crown ellipsoid's normal for soft, painterly lighting.
 */

type V = [number, number, number];

interface Crown { center: V; radii: V }

class TreeBuilder {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  canopy: number[] = [];

  constructor(private crown: Crown, private seed: number) {}

  private hash(x: number, y: number, z: number) {
    let h = Math.imul(Math.round(x * 1000), 374761393) ^ Math.imul(Math.round(y * 1000), 668265263) ^
      Math.imul(Math.round(z * 1000), 2147483647) ^ Math.imul(this.seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  private push(p: Vector3, n: Vector3, c: Color, leaf: number) {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.colors.push(c.r, c.g, c.b);
    this.canopy.push(leaf);
  }

  /** Light value for a canopy point: deep interior/underside contrast and sunlit outer lobes. */
  private leafLight(p: Vector3, shadeBias = 1) {
    const { center: [cx, cy, cz], radii: [rx, ry, rz] } = this.crown;
    const dy = (p.y - cy) / ry;
    const radial = Math.min(1, Math.hypot((p.x - cx) / rx, (p.z - cz) / rz));
    const t = Math.min(1, Math.max(0, 0.5 + 0.5 * dy));
    return Math.min(1.08, (0.50 + 0.36 * t + 0.14 * radial) * shadeBias);
  }

  private crownNormal(p: Vector3) {
    const { center: [cx, cy, cz], radii: [rx, ry, rz] } = this.crown;
    return new Vector3((p.x - cx) / (rx * rx), (p.y - cy) / (ry * ry), (p.z - cz) / (rz * rz)).normalize();
  }

  private triangle(a: Vector3, b: Vector3, c: Vector3, leaf: boolean, bark?: [Color, Color, Color], blend = 0.55, shade = 1) {
    const face = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
    for (const [i, p] of [a, b, c].entries()) {
      const n = leaf ? face.clone().lerp(this.crownNormal(p), blend).normalize() : face;
      // Keep every shading normal on its face's side.
      while (n.dot(face) < 0.15) n.add(face).normalize();
      const color = leaf ? new Color().setScalar(this.leafLight(p, shade)) : bark![i]!;
      this.push(p, n, color, leaf ? 1 : 0);
    }
  }

  /** A jittered icosahedron leaf mass (20 triangles) for main interior volume. */
  blob(center: V, radii: V, jitter = 0.16, shade = 1) {
    const ico = new IcosahedronGeometry(1, 0);
    const pos = ico.getAttribute('position');
    const pts: Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
      const u = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      const k = 1 + (this.hash(u.x + center[0], u.y + center[1], u.z + center[2]) - 0.5) * 2 * jitter;
      pts.push(new Vector3(center[0] + u.x * radii[0] * k, center[1] + u.y * radii[1] * k, center[2] + u.z * radii[2] * k));
    }
    ico.dispose();
    for (let i = 0; i < pts.length; i += 3) this.triangle(pts[i]!, pts[i + 1]!, pts[i + 2]!, true, undefined, 0.52, shade);
  }

  /** Smaller 8-triangle outer foliage tuft for multi-lobed branch crowns. */
  tuft(center: V, radii: V, jitter = 0.22, shade = 1) {
    const oct = new OctahedronGeometry(1, 0);
    const pos = oct.getAttribute('position');
    const pts: Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
      const u = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      const k = 1 + (this.hash(u.x + center[0], u.y + center[1], u.z + center[2]) - 0.5) * 2 * jitter;
      pts.push(new Vector3(center[0] + u.x * radii[0] * k, center[1] + u.y * radii[1] * k, center[2] + u.z * radii[2] * k));
    }
    oct.dispose();
    for (let i = 0; i < pts.length; i += 3) this.triangle(pts[i]!, pts[i + 1]!, pts[i + 2]!, true, undefined, 0.45, shade);
  }

  /** A closed cone tier for the pine (sides plus a shaded underside). */
  cone(baseY: number, radius: number, height: number, sides: number, yaw: number, tilt: V = [0, 0, 0]) {
    const apex = new Vector3(tilt[0], baseY + height, tilt[2]);
    const ring = Array.from({ length: sides }, (_, i) => {
      const a = yaw + (i / sides) * Math.PI * 2, k = 1 + (this.hash(i, baseY, radius) - 0.5) * 0.26;
      return new Vector3(Math.cos(a) * radius * k, baseY + (this.hash(baseY, i, 7) - 0.5) * 0.42, Math.sin(a) * radius * k);
    });
    const hub = new Vector3(0, baseY + height * 0.14, 0);
    for (let i = 0; i < sides; i++) {
      const a = ring[i]!, b = ring[(i + 1) % sides]!;
      this.triangle(a, apex, b, true, undefined, 0.42);
      this.triangle(b, hub, a, true, undefined, 0.2, 0.86);
    }
  }

  /** Tapered wooden limb from `from` to `to`. */
  limb(from: V, to: V, r0: number, r1: number, sides: number, bark: Color, tip: Color = bark) {
    const a = new Vector3(...from), b = new Vector3(...to);
    const axis = new Vector3().subVectors(b, a).normalize();
    const side = Math.abs(axis.y) < 0.95 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    const u = new Vector3().crossVectors(axis, side).normalize(), v = new Vector3().crossVectors(axis, u);
    const ringAt = (c: Vector3, r: number) => Array.from({ length: sides }, (_, i) => {
      const t = (i / sides) * Math.PI * 2;
      return c.clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r);
    });
    const lo = ringAt(a, r0), hi = ringAt(b, r1);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.triangle(lo[i]!, lo[j]!, hi[i]!, false, [bark, bark, tip]);
      this.triangle(lo[j]!, hi[j]!, hi[i]!, false, [bark, tip, tip]);
    }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    g.setAttribute('canopy', new Float32BufferAttribute(this.canopy, 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const bark = (hex: string, k = 1) => new Color(hex).multiplyScalar(k);

/** Sugar maple: flared root trunk, branching boughs and multi-lobed autumn canopy (~186 tris). */
function sugarMaple() {
  const t = new TreeBuilder({ center: [0, 9.8, 0], radii: [5.2, 5.4, 5.2] }, 11);
  const wood = bark(BARK_HEX.maple), dark = bark(BARK_HEX.maple, 0.68);
  t.limb([0, -0.45, 0], [0.04, 1.3, 0.02], 0.50, 0.34, 5, dark, wood);
  t.limb([0.04, 1.3, 0.02], [0.1, 7.2, 0.05], 0.34, 0.19, 5, wood);
  t.limb([0.05, 4.4, 0], [-2.4, 7.8, 1.1], 0.16, 0.07, 4, wood);
  t.limb([0.05, 4.8, 0], [2.3, 8.1, -0.9], 0.15, 0.07, 4, wood);
  t.limb([0.08, 5.4, 0.02], [0.5, 8.6, 2.2], 0.13, 0.06, 4, wood);
  t.limb([0.08, 5.6, 0.02], [-0.9, 8.9, -2.1], 0.12, 0.06, 4, wood);
  t.blob([0, 9.9, 0], [3.6, 3.3, 3.6], 0.16, 0.94);
  t.blob([0.4, 12.8, -0.2], [2.8, 2.3, 2.8], 0.16, 1.05);
  t.tuft([-3.1, 8.6, 1.4], [2.3, 2.2, 2.3], 0.22, 1.0);
  t.tuft([2.9, 8.5, -1.3], [2.3, 2.1, 2.3], 0.22, 0.98);
  t.tuft([0.7, 7.8, 2.9], [2.2, 1.9, 2.1], 0.22, 0.96);
  t.tuft([-1.4, 8.9, -2.7], [2.2, 2.1, 2.2], 0.22, 0.97);
  t.tuft([-2.1, 11.4, -0.8], [2.1, 1.9, 2.0], 0.20, 1.04);
  t.tuft([2.2, 11.2, 1.2], [2.0, 1.9, 2.0], 0.20, 1.03);
  t.tuft([-0.6, 13.7, 0.9], [1.9, 1.5, 1.9], 0.20, 1.06);
  t.tuft([0.9, 13.3, -1.6], [1.8, 1.5, 1.8], 0.20, 1.05);
  t.tuft([2.8, 7.1, 1.6], [1.8, 1.5, 1.8], 0.22, 0.92);
  t.tuft([-2.3, 7.3, -1.6], [1.8, 1.5, 1.8], 0.22, 0.91);
  return t.geometry();
}

/** Red oak: wide gnarled limbs and clustered spreading crown (~192 tris). */
function redOak() {
  const t = new TreeBuilder({ center: [0, 9.2, 0], radii: [7.0, 4.6, 7.0] }, 23);
  const wood = bark(BARK_HEX.oak), dark = bark(BARK_HEX.oak, 0.65);
  t.limb([0, -0.45, 0], [0, 1.2, 0], 0.68, 0.50, 5, dark, wood);
  t.limb([0, 1.2, 0], [0, 4.0, 0], 0.50, 0.39, 5, wood);
  t.limb([0, 3.8, 0], [-3.8, 7.8, 0.9], 0.28, 0.13, 4, wood);
  t.limb([0, 3.8, 0], [3.9, 8.0, -0.7], 0.28, 0.13, 4, wood);
  t.limb([0, 3.9, 0], [0.5, 8.3, 3.6], 0.24, 0.11, 4, wood);
  t.limb([0, 4.0, 0], [-0.9, 8.2, -3.5], 0.24, 0.11, 4, wood);
  t.limb([0, 4.1, 0], [0.4, 9.5, 0.2], 0.22, 0.10, 4, wood);
  t.blob([0, 10.1, 0], [3.8, 2.7, 3.8], 0.18, 0.95);
  t.tuft([-4.5, 8.4, 1.1], [2.9, 2.3, 2.8], 0.24, 1.0);
  t.tuft([4.6, 8.8, -0.9], [3.0, 2.4, 2.9], 0.24, 0.98);
  t.tuft([0.9, 8.1, 4.3], [2.8, 2.2, 2.7], 0.24, 0.97);
  t.tuft([-1.1, 8.4, -4.2], [2.8, 2.2, 2.8], 0.24, 0.96);
  t.tuft([1.6, 12.2, 1.0], [2.6, 1.8, 2.5], 0.22, 1.05);
  t.tuft([-1.8, 11.7, -1.2], [2.5, 1.8, 2.4], 0.22, 1.04);
  t.tuft([-3.0, 10.3, -2.5], [2.3, 1.8, 2.3], 0.22, 1.01);
  t.tuft([3.0, 10.4, 2.5], [2.3, 1.8, 2.3], 0.22, 1.01);
  t.tuft([2.9, 7.4, -3.1], [2.2, 1.6, 2.1], 0.22, 0.92);
  t.tuft([-3.1, 7.4, 3.2], [2.1, 1.6, 2.1], 0.22, 0.92);
  t.tuft([0.1, 12.6, -1.5], [2.0, 1.4, 2.0], 0.22, 1.06);
  return t.geometry();
}

/** Golden birch: multi-stemmed white trunks with dark lenticels and airy leaf tufts (~162 tris). */
function goldenBirch() {
  const t = new TreeBuilder({ center: [0.1, 8.8, 0.2], radii: [3.0, 3.6, 2.6] }, 37);
  const white = bark(BARK_HEX.birch), mark = bark(BARK_HEX.birchMark), base = bark(BARK_HEX.birch, 0.62);
  t.limb([-0.15, -0.45, 0], [-0.55, 4.5, 0.15], 0.18, 0.13, 5, base, mark);
  t.limb([-0.55, 4.5, 0.15], [-1.1, 9.2, 0.35], 0.13, 0.06, 5, mark, white);
  t.limb([0.15, -0.45, 0.05], [0.7, 5.0, -0.15], 0.16, 0.12, 5, base, white);
  t.limb([0.7, 5.0, -0.15], [1.4, 9.8, -0.4], 0.12, 0.05, 5, white, mark);
  t.limb([0.0, -0.4, -0.1], [-0.2, 6.2, -0.7], 0.12, 0.06, 4, base, white);
  t.limb([-0.55, 5.8, 0.18], [-1.7, 7.6, 0.9], 0.07, 0.03, 4, mark, white);
  t.limb([0.75, 6.1, -0.18], [1.8, 8.1, 0.7], 0.07, 0.03, 4, white, mark);
  t.tuft([-1.15, 8.7, 0.35], [1.7, 2.2, 1.6], 0.24, 1.02);
  t.tuft([1.35, 9.4, -0.4], [1.6, 2.1, 1.5], 0.24, 1.04);
  t.tuft([0.1, 10.7, 0.1], [1.4, 1.5, 1.4], 0.24, 1.07);
  t.tuft([-1.6, 7.5, 0.95], [1.3, 1.5, 1.2], 0.24, 0.98);
  t.tuft([1.7, 8.0, 0.7], [1.3, 1.4, 1.2], 0.24, 0.98);
  t.tuft([-0.2, 6.6, -0.8], [1.4, 1.5, 1.3], 0.24, 0.95);
  t.tuft([0.4, 7.1, 1.0], [1.3, 1.4, 1.2], 0.24, 0.96);
  t.tuft([-0.9, 10.2, -0.5], [1.3, 1.4, 1.2], 0.24, 1.05);
  t.tuft([1.1, 10.8, 0.3], [1.2, 1.3, 1.2], 0.24, 1.06);
  t.tuft([0.1, 8.3, -0.9], [1.3, 1.5, 1.2], 0.24, 0.99);
  return t.geometry();
}

/** Pine / spruce accent: flared trunk with 6 stacked evergreen bough tiers (~156 tris). */
function pine() {
  const t = new TreeBuilder({ center: [0, 7.4, 0], radii: [3.4, 6.0, 3.4] }, 53);
  const dark = bark(BARK_HEX.pine, 0.72), mid = bark(BARK_HEX.pine);
  t.limb([0, -0.45, 0], [0, 1.4, 0], 0.36, 0.24, 5, dark, mid);
  t.limb([0, 1.4, 0], [0, 4.8, 0], 0.24, 0.16, 5, mid);
  const tiers: [number, number, number][] = [
    [1.8, 3.45, 3.2],
    [3.5, 3.0, 3.0],
    [5.2, 2.5, 2.8],
    [6.9, 2.0, 2.6],
    [8.5, 1.45, 2.5],
    [10.0, 0.95, 3.0],
  ];
  tiers.forEach(([y, r, h], i) => t.cone(y, r, h, 6, i * 0.55, [i % 2 ? 0.08 : -0.06, 0, 0.05]));
  return t.geometry();
}

const BUILDERS: Record<Species, () => BufferGeometry> = { sugarMaple, redOak, goldenBirch, pine };

/** Ornamental cherry blossom tree: forked mahogany trunk with wide pink blossom clouds. */
export function createCherryBlossomGeometry(): BufferGeometry {
  const t = new TreeBuilder({ center: [0, 5.4, 0], radii: [4.2, 2.7, 4.2] }, 79);
  const dark = bark(CHERRY_BARK_HEX, 0.72), wood = bark(CHERRY_BARK_HEX);
  t.limb([0, -0.45, 0], [0.05, 1.8, 0.02], 0.34, 0.24, 5, dark, wood);
  t.limb([0.05, 1.8, 0.02], [-1.7, 4.3, 0.8], 0.16, 0.08, 4, wood);
  t.limb([0.05, 1.9, 0.02], [1.8, 4.4, -0.7], 0.16, 0.08, 4, wood);
  t.limb([0.05, 2.1, 0.02], [0.2, 4.7, 1.7], 0.14, 0.07, 4, wood);
  t.limb([0.05, 2.1, 0.02], [-0.4, 4.6, -1.7], 0.14, 0.07, 4, wood);
  t.blob([0, 5.5, 0], [2.8, 1.7, 2.8], 0.18, 0.96);
  t.tuft([-2.4, 4.9, 1.1], [2.1, 1.45, 2.0], 0.22, 1.02);
  t.tuft([2.4, 5.0, -0.9], [2.1, 1.45, 2.0], 0.22, 1.01);
  t.tuft([0.4, 5.1, 2.3], [2.0, 1.35, 1.9], 0.22, 1.0);
  t.tuft([-0.6, 5.0, -2.3], [2.0, 1.35, 1.9], 0.22, 0.99);
  t.tuft([1.2, 6.4, 0.7], [1.7, 1.25, 1.7], 0.20, 1.06);
  t.tuft([-1.3, 6.3, -0.8], [1.7, 1.25, 1.7], 0.20, 1.05);
  return t.geometry();
}

/** Build one species' merged silhouette. Callers own (and dispose) the geometry. */
export function createTreeGeometry(species: Species): BufferGeometry {
  return BUILDERS[species]();
}
