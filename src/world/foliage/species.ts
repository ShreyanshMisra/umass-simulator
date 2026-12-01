import { BufferGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, Vector3 } from 'three';
import { BARK_HEX, type Species } from './palette';

/**
 * Four stylised low-poly New England tree silhouettes, each one merged,
 * non-indexed geometry so a species can later draw as a single InstancedMesh.
 * Units are metres; the trunk base sits at the origin and +Y is up.
 *
 * Attributes:
 * - `color`: bark colour on trunk vertices; on canopy vertices a grey light
 *   value (self-shadowed underside and interior darker, crown top brighter)
 *   meant to be multiplied by a per-tree foliage colour from the palette.
 * - `canopy`: 1 for leaves, 0 for wood, so later shading can tint leaves only.
 * - Canopy normals bend toward the crown ellipsoid's normal, which softens
 *   the facets into a rounded, painterly crown under the low sun.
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

  /** Light value for a canopy point: dim inside and underneath, bright on the sunlit top and rim. */
  private leafLight(p: Vector3) {
    const { center: [cx, cy, cz], radii: [rx, ry, rz] } = this.crown;
    const dy = (p.y - cy) / ry;
    const radial = Math.min(1, Math.hypot((p.x - cx) / rx, (p.z - cz) / rz));
    const t = Math.min(1, Math.max(0, 0.5 + 0.5 * dy));
    return 0.6 + 0.3 * t + 0.1 * radial;
  }

  private crownNormal(p: Vector3) {
    const { center: [cx, cy, cz], radii: [rx, ry, rz] } = this.crown;
    return new Vector3((p.x - cx) / (rx * rx), (p.y - cy) / (ry * ry), (p.z - cz) / (rz * rz)).normalize();
  }

  private triangle(a: Vector3, b: Vector3, c: Vector3, leaf: boolean, bark?: [Color, Color, Color], blend = 0.6) {
    const face = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
    for (const [i, p] of [a, b, c].entries()) {
      const n = leaf ? face.clone().lerp(this.crownNormal(p), blend).normalize() : face;
      // Inner faces of side masses would flip; keep every shading normal on its face's side.
      while (n.dot(face) < 0.15) n.add(face).normalize();
      const color = leaf ? new Color().setScalar(this.leafLight(p)) : bark![i]!;
      this.push(p, n, color, leaf ? 1 : 0);
    }
  }

  /** A jittered icosahedron leaf mass (20 triangles). Shared corners move together, so it stays closed. */
  blob(center: V, radii: V, jitter = 0.14) {
    const ico = new IcosahedronGeometry(1, 0);
    const pos = ico.getAttribute('position');
    const pts: Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
      const u = new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      const k = 1 + (this.hash(u.x, u.y, u.z) - 0.5) * 2 * jitter;
      pts.push(new Vector3(center[0] + u.x * radii[0] * k, center[1] + u.y * radii[1] * k, center[2] + u.z * radii[2] * k));
    }
    ico.dispose();
    for (let i = 0; i < pts.length; i += 3) this.triangle(pts[i]!, pts[i + 1]!, pts[i + 2]!, true);
  }

  /** A closed cone tier for the pine (sides plus a shaded underside). */
  cone(baseY: number, radius: number, height: number, sides: number, yaw: number, tilt: V = [0, 0, 0]) {
    const apex = new Vector3(tilt[0], baseY + height, tilt[2]);
    const ring = Array.from({ length: sides }, (_, i) => {
      const a = yaw + (i / sides) * Math.PI * 2, k = 1 + (this.hash(i, baseY, radius) - 0.5) * 0.22;
      return new Vector3(Math.cos(a) * radius * k, baseY + (this.hash(baseY, i, 7) - 0.5) * 0.35, Math.sin(a) * radius * k);
    });
    const hub = new Vector3(0, baseY + height * 0.12, 0);
    for (let i = 0; i < sides; i++) {
      const a = ring[i]!, b = ring[(i + 1) % sides]!;
      this.triangle(a, apex, b, true, undefined, 0.45);
      this.triangle(b, hub, a, true, undefined, 0.2);
    }
  }

  /** Tapered wooden limb from `from` to `to` (open-ended; both ends hide in crown or ground). */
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

/** Sugar maple: the classic dense, rounded oval crown on a clear trunk. About 15 m. */
function sugarMaple() {
  const t = new TreeBuilder({ center: [0, 9.8, 0], radii: [5.2, 5.4, 5.2] }, 11);
  const wood = bark(BARK_HEX.maple), dark = bark(BARK_HEX.maple, 0.7);
  t.limb([0, -0.4, 0], [0.1, 6.8, 0.05], 0.36, 0.2, 6, dark, wood);
  t.limb([0.05, 4.6, 0], [-1.9, 7.6, 0.9], 0.15, 0.07, 4, wood);
  t.limb([0.05, 5.0, 0], [1.8, 7.9, -0.8], 0.14, 0.07, 4, wood);
  t.blob([0, 9.6, 0], [4.5, 4.0, 4.5]);
  t.blob([0.5, 12.7, -0.3], [3.1, 2.5, 3.1]);
  t.blob([-2.7, 8.6, 1.3], [2.7, 2.5, 2.7]);
  t.blob([2.5, 8.3, -1.5], [2.6, 2.4, 2.6]);
  t.blob([0.4, 7.2, 2.6], [2.3, 1.9, 2.3]);
  return t.geometry();
}

/** Red oak: broader and lower, a lumpy spreading crown carried on a short trunk that forks into limbs. About 14 m. */
function redOak() {
  const t = new TreeBuilder({ center: [0, 9.2, 0], radii: [7.0, 4.6, 7.0] }, 23);
  const wood = bark(BARK_HEX.oak), dark = bark(BARK_HEX.oak, 0.7);
  t.limb([0, -0.4, 0], [0, 3.8, 0], 0.55, 0.42, 6, dark, wood);
  t.limb([0, 3.6, 0], [-3.4, 7.6, 0.8], 0.3, 0.14, 5, wood);
  t.limb([0, 3.6, 0], [3.5, 7.9, -0.6], 0.3, 0.14, 5, wood);
  t.limb([0, 3.6, 0], [0.4, 8.4, 3.2], 0.26, 0.12, 5, wood);
  t.blob([0, 10.0, 0], [4.6, 3.1, 4.6], 0.18);
  t.blob([-4.1, 8.4, 1.0], [3.2, 2.5, 3.0], 0.18);
  t.blob([4.3, 8.9, -0.8], [3.4, 2.6, 3.1], 0.18);
  t.blob([0.8, 8.1, 4.1], [3.0, 2.3, 2.9], 0.18);
  t.blob([-0.9, 8.5, -4.0], [3.1, 2.4, 3.0], 0.18);
  t.blob([1.5, 12.2, 1.0], [2.7, 1.9, 2.5], 0.18);
  return t.geometry();
}

/** Golden birch: two slender white stems leaning apart under small, airy, upright leaf clusters. About 11 m. */
function goldenBirch() {
  const t = new TreeBuilder({ center: [0.1, 8.8, 0.2], radii: [3.0, 3.6, 2.6] }, 37);
  const white = bark(BARK_HEX.birch), mark = bark(BARK_HEX.birchMark), base = bark(BARK_HEX.birch, 0.62);
  // Each stem in two segments; the dark ring at the joint reads as a lenticel band.
  t.limb([-0.15, -0.4, 0], [-0.6, 4.5, 0.15], 0.17, 0.13, 5, base, mark);
  t.limb([-0.6, 4.5, 0.15], [-1.1, 9.2, 0.35], 0.13, 0.07, 5, mark, white);
  t.limb([0.15, -0.4, 0.05], [0.7, 5.0, -0.15], 0.15, 0.12, 5, base, white);
  t.limb([0.7, 5.0, -0.15], [1.4, 9.8, -0.4], 0.12, 0.06, 5, white, mark);
  t.blob([-1.1, 8.4, 0.35], [1.9, 2.5, 1.8], 0.2);
  t.blob([1.35, 9.2, -0.4], [1.8, 2.3, 1.7], 0.2);
  t.blob([0.1, 10.6, 0.1], [1.5, 1.6, 1.5], 0.2);
  t.blob([0.3, 7.0, 0.9], [1.5, 1.6, 1.3], 0.2);
  return t.geometry();
}

/** Pine / spruce accent: a narrow stacked-tier cone with a bare foot of trunk. About 13 m. */
function pine() {
  const t = new TreeBuilder({ center: [0, 7.4, 0], radii: [3.4, 6.0, 3.4] }, 53);
  t.limb([0, -0.4, 0], [0, 4.0, 0], 0.26, 0.18, 5, bark(BARK_HEX.pine, 0.75), bark(BARK_HEX.pine));
  const tiers: [number, number, number][] = [[1.9, 3.4, 4.3], [4.3, 2.8, 3.9], [6.6, 2.1, 3.6], [8.8, 1.35, 4.2]];
  tiers.forEach(([y, r, h], i) => t.cone(y, r, h, 7, i * 0.7, [(i % 2 ? 0.08 : -0.06), 0, 0.05]));
  return t.geometry();
}

const BUILDERS: Record<Species, () => BufferGeometry> = { sugarMaple, redOak, goldenBirch, pine };

/** Build one species' merged silhouette. Callers own (and dispose) the geometry. */
export function createTreeGeometry(species: Species): BufferGeometry {
  return BUILDERS[species]();
}
