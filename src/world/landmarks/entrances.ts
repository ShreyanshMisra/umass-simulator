import { subtractConvex } from '../terrain';
import { groundRange, insideRing, samplePoints, type LandmarkKit, type LandmarkSite, type Ring, type V3 } from './kit';

// Local facade centre and outward yaw. Outdoor sites use their existing gates and paths.
export const ENTRANCES: Record<string, V3[]> = {
  'amherst-cinema': [[-6.523, -11.906, 1.53]],
  'amherst-town-common': [[-29.045, 10.033, -1.571], [-1.879, -179.475, 0.006], [-34.162, -42.532, -1.566]],
  'downtown-corridor': [[-81.906, -139.143, -2.714], [-241.277, -279.301, -0.77], [-208.818, -424.346, 2.41], [-253.907, -477.779, -0.764], [17.144, -7.42, 2.199], [-135.519, -213.357, -2.398]],
  'orchard-hill-quad': [[3.732, 6.354, 1.574], [-68.939, -85.195, -1.571], [0.109, -84.932, 1.566], [-90.075, -1.743, -0.005]],
  'commonwealth-honors-college': [[-67.193, 76.593, 1.097], [-116.947, 74.865, -0.297], [-115.434, -66.367, -1.626], [-85.588, 29.255, -0.295], [9.087, -13.472, -1.877], [-16.445, -32.56, 1.57]],
  'cics': [[-24.39, -1.8, -1.571], [25.866, -76.007, -2.102]],
  'curry-hicks-cage': [[38.6, 24.1, 1.571]],
  'newman-center': [[-9.9, 0.6, 3.142]],
  'pub-health': [[5.815, 13.837, 0.381]],
  'berkshire-dining': [[-31.7, 1.05, -1.571]],
  'hampshire-dining': [[0, 20.22, 0]],
  'franklin-dining': [[16.5, -22.92, 3.142]],
  'life-science-laboratories': [[27.417, 41.331, 1.787]],
  'physical-sci-building': [[10.2, 14.89, 0], [-32.6, -1.25, -1.571]],
  'boyden-gym': [[21.1, 43.4, 0]],
  'lederle': [[-17.358, 21.691, -0.004], [0.95, 94.7, 0], [-5.08, 18.105, 1.565]],
  'conte': [[-15.2, -30.45, 3.127]],
  'rec-center': [[42, 0.5, 1.571]],
  'ilc': [[-24.794, 38.84, 0.149]],
  'isb': [[7.2, -21.92, 3.142]],
  'worcester-dining': [[37.1, 2.25, 1.571]],
  'isenberg': [[45.8, -15.27, 3.142]],
  'south-college': [[35.6, 18.38, 0]],
  'whitmore': [[37.7, 0, 1.571]],
  'design-building': [[-24.532, -20.182, -1.85]],
  'herter-hall': [[-1, -11, 3.142]],
  'thompson-hall': [[-32, -11, -1.571]],
  'goodell-hall': [[27.05, 0, 1.571]],
  'du-bois': [[-17.07, 0, -1.571]],
  'fine-arts-center': [[55.623, -24.975, 1.58]],
  'old-chapel': [[-6.6, 11.44, 0]],
  'mullins-center': [[-46.919, -39.971, -1.557]],
  'campus-center': [[-23.95, 40.199, -0.001]],
  'student-union': [[22.544, 20.949, 1.564]],
  'rec-room': [[0, 8.28, 0], [17.56, 0, Math.PI / 2]],
  'the-spoke': [[-0.1, -7.79, 3.142]],
  'stackers': [[-4.79, 4.65, -1.571]],
  'monkey-bar': [[-5.89, -0.24, -1.571]],
  'mcmurphys': [[-12.3, 4.99, 0]],
  'antonios': [[-2.29, 1.37, -1.571]],
};

type Plane = (v: number[]) => number;

function split(polygon: number[][], plane: Plane) {
  const inside: number[][] = [], outside: number[][] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!;
    const da = plane(a), db = plane(b);
    if (da >= 0) inside.push(a);
    if (da <= 0) outside.push(a);
    if (da * db < 0) {
      const t = da / (da - db);
      const vertex = a.map((n, k) => n + t * (b[k]! - n));
      inside.push(vertex);
      outside.push(vertex);
    }
  }
  return { inside, outside };
}

/** Subtract a doorway volume from both paint layers, interpolating all atlas attributes. */
function cut(layer: LandmarkKit['surfaces'], planes: Plane[]) {
  const attributes = [layer.positions, layer.normals, layer.uvs, layer.colors, layer.surface];
  const sizes = [3, 3, 2, 3, 2];
  for (let i = layer.triangles - 1; i >= 0; i--) {
    const first = i * 3;
    const triangle = [0, 1, 2].map(k => layer.positions.slice((first + k) * 3, (first + k + 1) * 3));
    if (planes.some(plane => triangle.every(v => plane(v) <= 0))) continue;
    triangle.forEach((vertex, k) => {
      for (let a = 1; a < attributes.length; a++) {
        const size = sizes[a]!;
        vertex.push(...attributes[a]!.slice((first + k) * size, (first + k + 1) * size));
      }
    });
    const output: number[][] = [];
    let rest = triangle;
    for (const plane of planes) {
      const { inside, outside } = split(rest, plane);
      for (let k = 1; k + 1 < outside.length; k++) output.push(outside[0]!, outside[k]!, outside[k + 1]!);
      rest = inside;
      if (rest.length < 3) break;
    }
    if (rest.length < 3) continue;
    let offset = 0;
    attributes.forEach((attr, a) => {
      const size = sizes[a]!;
      attr.splice(first * size, 3 * size, ...output.flatMap(v => v.slice(offset, offset + size)));
      offset += size;
    });
  }
}

export function openEntrances(kit: LandmarkKit, site: LandmarkSite) {
  const entries = ENTRANCES[site.id];
  if (!entries) return;
  // Keep the actual library tower solid beyond its lobby. The podium is walkable.
  if (site.id === 'du-bois') {
    const tower = site.footprints['way/40694454']?.polygon[0];
    if (tower) kit.solidRing(tower);
  }
  for (const [x, z, yaw] of entries) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const world = (u: number, v: number): [number, number] => [x + c * u + s * v, z - s * u + c * v];
    const width = 1.55, depth = 4.6, approach = 3.2;
    const corners = (half: number, back: number, front: number): Ring =>
      [world(-half, back), world(half, back), world(half, front), world(-half, front)];
    const ring = corners(width, -depth, approach);
    // Expand into a public room only where its full width fits the mapped building.
    const room = [{ half: 4.4, back: -11 }, { half: 2.8, back: -8 }].find(({ half, back }) => {
      const samples = samplePoints(corners(half, back, -depth), 1.8);
      return Object.values(site.footprints).some(({ polygon }) => samples.every(([px, pz]) =>
        insideRing(px, pz, polygon[0]!) && !polygon.slice(1).some(h => insideRing(px, pz, h))));
    });
    const podium = site.footprints['relation/4054634']?.polygon;
    let deck = -Infinity;
    if (podium) {
      const samples = samplePoints(podium[0]!, 3).filter(([x, z]) => !podium[1] || !insideRing(x, z, podium[1]));
      deck = Math.max(0.3, groundRange(site.ground, samples).max + 0.15);
    }
    const floor = (u: number, v: number) => Math.max(deck, site.ground(...world(u, v)));
    const bounds = room ? ring.concat(corners(room.half, room.back, -depth)) : ring;
    const heights = bounds.map(p => Math.max(deck, site.ground(...p)));
    const bottom = Math.min(...heights) - 0.24, top = Math.max(...heights) + 3.25;
    const u = (p: number[]) => (p[0]! - x) * c - (p[2]! - z) * s;
    const v = (p: number[]) => (p[0]! - x) * s + (p[2]! - z) * c;
    function excavate(half: number, back: number, front: number) {
      const planes: Plane[] = [p => half + u(p), p => half - u(p), p => v(p) - back,
      p => front - v(p), p => p[1]! - bottom, p => top - p[1]!];
      cut(kit.surfaces, planes);
      cut(kit.decals, planes);
      const outline = corners(half, back, front);
      const solids = kit.solids.flatMap(solid => subtractConvex(solid, outline));
      kit.solids.splice(0, kit.solids.length, ...solids);
    }
    excavate(width, -depth, approach);
    if (room) excavate(room.half, room.back, -depth + 0.01);
    // The threshold follows the terrain right out to the approach. Interior-facing
    // walls and a lit soffit keep the lobby readable from either camera mode.
    kit.at(x, 0, z, yaw, () => {
      const wall = { surface: 'plain', color: 0xddcdb3 } as const;
      if (!room) kit.wall(-width, -depth, width, -depth, bottom, top, wall);
      kit.wall(-width, 0, -width, -depth, bottom, top, wall);
      kit.wall(width, -depth, width, 0, bottom, top, wall);
      kit.quad([-width, top, 0], [-width, top, -depth], [width, top, -depth], [width, top, 0], wall);
      // A little proud of the ground, and more so where it is uneven, because the terrain mesh is coarser than its samples.
      const tile = (u: number, v: number): V3 => {
        const y = floor(u, v), rough = Math.max(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => Math.abs(floor(u + a!, v + b!) - y)));
        return [u, y + 0.08 + 0.3 * rough, v];
      };
      // Laid in short courses so the paving follows the ground instead of cutting through it.
      const courses = 6, run = (depth + approach) / courses;
      for (let i = 0; i < courses; i++) for (const side of [-width, 0]) {
        const near = -depth + i * run;
        kit.poly([tile(side, near), tile(side, near + run), tile(side + width, near + run), tile(side + width, near)],
          { surface: 'pavers', color: 0xb5ac9d }, [0, 1, 0]);
      }
      if (room) {
        const { half, back } = room;
        const panel = { surface: 'massTimber', color: 0xc7a889 } as const;
        kit.wall(-half, back, half, back, bottom, top, panel);
        kit.wall(-half, -depth, -half, back, bottom, top, wall);
        kit.wall(half, back, half, -depth, bottom, top, wall);
        kit.wall(-width, -depth, -half, -depth, bottom, top, wall);
        kit.wall(half, -depth, width, -depth, bottom, top, wall);
        kit.quad([-half, top, -depth], [-half, top, back], [half, top, back], [half, top, -depth], wall);
        kit.poly([tile(-half, back), tile(-half, -depth), tile(half, -depth), tile(half, back)],
          { surface: 'concrete', color: 0xc1b6a5 }, [0, 1, 0]);
        // Timber bench against the rear wall leaves a clear turning circle.
        const bz = back + 0.55, by = floor(0, bz) + 0.48;
        kit.box([-1.05, by - 0.12, bz - 0.24], [1.05, by, bz + 0.24], panel);
        for (const leg of [-0.85, 0.85]) kit.box([leg - 0.06, bottom, bz - 0.18], [leg + 0.06, by - 0.12, bz + 0.18], wall);
        kit.seat(0, by, bz, 0);
      }
      kit.box([-0.58, top - 0.08, -2.7], [0.58, top, -2.4], { surface: 'plain', color: 0xffedbd, glow: 0.7 }, { skip: [] });
    });
  }
}
