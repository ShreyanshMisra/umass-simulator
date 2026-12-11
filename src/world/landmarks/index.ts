import { landmarkRegions } from './regions';
import { Group, Mesh, Vector3, type BufferGeometry, type Material, type Matrix4, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildingGeometry } from '../buildings';
import { LandmarkPhysics } from '../../player/landmark-physics';
import type { LandmarkAnchor, Point, Polygon, ZonesData } from '../geodata';
import { ENTRANCES, openEntrances } from './entrances';
import { createLandmarkMaterials } from './atlas';
import { LandmarkKit, type LandmarkBuilder, type LandmarkMarker, type LandmarkSite, type Ring, type V3 } from './kit';

type Ground = (x: number, z: number) => number;

/**
 * Hero landmark registry. Each builder is its own code-split module, so a
 * missing or slow hero never blocks the world: its reserved OSM footprints
 * render as a plain stand-in until the model is ready. All heroes stay
 * resident once built.
 */
export const LANDMARK_MODULES: Record<string, () => Promise<{ default: LandmarkBuilder }>> = {
  'amherst-rotary': () => import('./amherst-rotary'),
  'amherst-cinema': () => import('./amherst-cinema'),
  'amherst-town-common': () => import('./amherst-town-common'),
  'downtown-corridor': () => import('./downtown-corridor'),
  'sam-minuteman-statue': () => import('./sam-minuteman-statue'),
  'haigis-mall': () => import('./haigis-mall'),
  'campus-pond': () => import('./campus-pond'),
  'southwest-basketball-court': () => import('./southwest-basketball-court'),
  'southwest-rail-jam': () => import('./southwest-rail-jam'),
  'orchard-hill-quad': () => import('./orchard-hill-quad'),
  'commonwealth-honors-college': () => import('./commonwealth-honors-college'),
  'baseball-field': () => import('./baseball-field'),
  'track-complex': () => import('./track-complex'),
  'cics': () => import('./cics'),
  'curry-hicks-cage': () => import('./curry-hicks-cage'),
  'newman-center': () => import('./newman-center'),
  'pub-health': () => import('./pub-health'),
  'berkshire-dining': () => import('./berkshire-dining'),
  'hampshire-dining': () => import('./hampshire-dining'),
  'franklin-dining': () => import('./franklin-dining'),
  'life-science-laboratories': () => import('./life-science-laboratories'),
  'physical-sci-building': () => import('./physical-sci-building'),
  'boyden-gym': () => import('./boyden-gym'),
  'lederle': () => import('./lederle'),
  'conte': () => import('./conte'),
  'rec-center': () => import('./rec-center'),
  'ilc': () => import('./ilc'),
  'isb': () => import('./isb'),
  'worcester-dining': () => import('./worcester-commons'),
  'isenberg': () => import('./isenberg'),
  'south-college': () => import('./south-college'),
  'whitmore': () => import('./whitmore'),
  'goodell-hall': () => import('./goodell-hall'),
  'durfee-conservatory': () => import('./durfee-conservatory'),
  'thompson-hall': () => import('./thompson-hall'),
  'herter-hall': () => import('./herter-hall'),
  'design-building': () => import('./design-building'),
  'garber-field': () => import('./garber-field'),
  'mcguirk-stadium': () => import('./mcguirk-stadium'),
  'du-bois': () => import('./du-bois'),
  'old-chapel': () => import('./old-chapel'),
  'fine-arts-center': () => import('./fine-arts-center'),
  'mullins-center': () => import('./mullins-center'),
  'campus-center': () => import('./campus-center'),
  'student-union': () => import('./student-union'),
  'the-spoke': () => import('./the-spoke'),
  'stackers': () => import('./stackers'),
  'monkey-bar': () => import('./monkey-bar'),
  'umass-skate-park': () => import('./umass-skate-park'),
  'mcmurphys': () => import('./mcmurphys'),
  'antonios': () => import('./antonios'),
};

/** Per-landmark triangle budgets (default 4000). The Rail Jam is a whole event venue. */
export const LANDMARK_TRIANGLE_BUDGETS: Record<string, number> = {
  'mcguirk-stadium': 5500,
  'garber-field': 3500,
  'southwest-rail-jam': 7000,
};

/** Footprints whose courtyard holes are sunk below the terrain. */
const SUNKEN_COURTYARDS: Record<string, string[]> = { 'du-bois': ['relation/4054634'] };

/** Convex world-space outlines the terrain mesh must leave open for sunken courtyards. */
export function terrainCutouts(zones: ZonesData): Point[][] {
  const out: Point[][] = [];
  for (const [landmark, ids] of Object.entries(SUNKEN_COURTYARDS)) {
    if (!zones.landmarks.some(a => a.id === landmark)) continue;
    for (const id of ids) out.push(...(zones.landmarkFootprints.find(f => f.id === id)?.polygon.slice(1) ?? []));
  }
  return out;
}

/** World XZ to the landmark frame, where +X follows anchor.rotY. */
export function toLocal(anchor: LandmarkAnchor, [x, z]: Point): Point {
  const c = Math.cos(anchor.rotY), s = Math.sin(anchor.rotY), dx = x - anchor.x, dz = z - anchor.z;
  return [dx * c - dz * s, dx * s + dz * c];
}

export function toWorld(anchor: LandmarkAnchor, [x, z]: Point): Point {
  const c = Math.cos(anchor.rotY), s = Math.sin(anchor.rotY);
  return [anchor.x + x * c + z * s, anchor.z - x * s + z * c];
}

export function createSite(zones: ZonesData, anchor: LandmarkAnchor, ground: Ground): LandmarkSite {
  const base = ground(anchor.x, anchor.z);
  const footprints: LandmarkSite['footprints'] = {};
  for (const id of anchor.footprintIds) {
    const f = zones.landmarkFootprints.find(p => p.id === id);
    if (f) footprints[id] = { height: f.height, polygon: f.polygon.map(ring => ring.map(p => toLocal(anchor, p)) as Ring) };
  }
  return {
    id: anchor.id,
    footprints,
    ground: (x, z) => ground(...toWorld(anchor, [x, z])) - base,
  };
}

/** Run a builder in isolation. Used at runtime and by the triangle-budget tests. */
export function buildLandmark(builder: LandmarkBuilder, site: LandmarkSite) {
  const kit = new LandmarkKit();
  builder(kit, site);
  openEntrances(kit, site);
  return kit;
}

function sameRing(a: Point[], b: Point[]) {
  return a.length === b.length && a.every((p, i) => p[0] === b[i]![0] && p[1] === b[i]![1]);
}

/** Plain extrusions of the reserved outlines, shown until the hero model replaces them. */
function standIn(zones: ZonesData, anchor: LandmarkAnchor, ground: Ground) {
  const seen: Polygon[] = [];
  const parts = [];
  for (const id of anchor.footprintIds) {
    const f = zones.landmarkFootprints.find(p => p.id === id);
    if (!f || seen.some(p => sameRing(p[0]!, f.polygon[0]!))) continue;
    seen.push(f.polygon);
    parts.push(buildingGeometry({ id, polygon: f.polygon, height: f.height, archetype: 'academic_brutalist', roof: 'flat' }, ground));
  }
  const geometry = parts.length ? mergeGeometries(parts) : undefined;
  parts.forEach(g => g.dispose());
  return geometry;
}

/** Fast-travel arrival for each enterable landmark: 2.8 m outside the entrance nearest its centre. */
export function entranceArrivals(zones: ZonesData) {
  const arrivals = new Map<string, Point>();
  for (const anchor of zones.landmarks) {
    const nearest = ENTRANCES[anchor.id]?.reduce((a,b) => Math.hypot(a[0],a[1]) < Math.hypot(b[0],b[1]) ? a : b);
    if (nearest) {
      const [x,z,yaw] = nearest;
      arrivals.set(anchor.id, toWorld(anchor,[x+2.8*Math.sin(yaw),z+2.8*Math.cos(yaw)]));
    }
  }
  return arrivals;
}

export interface LandmarkSystem {
  group: Group;
  seats: { x: number; y: number; z: number; yaw: number; name: string }[];
  arrivals: Map<string, Point>;
  /** World-space gameplay points recorded by the builders, e.g. sidewalk beer spots outside each bar. */
  markers: { landmark: string; kind: LandmarkMarker['kind']; position: V3 }[];
  /** Runtime 2.5D walkable-floor and solid-wall physics derived from loaded landmarks. */
  physics: LandmarkPhysics;
  /** Distance-cull non-skyline landmarks beyond 1,600 m from the active camera. */
  update(cameraPos: Vector3): void;
  /** Resolves when every hero has been built or has failed and kept its stand-in. */
  ready: Promise<void>;
  dispose(): void;
}

const TALL_SKYLINE_ANCHORS = new Set([
  'du-bois',
  'old-chapel',
  'mcguirk-stadium',
  'campus-center',
  'fine-arts-center',
  'mullins-center',
  'lederle',
  'southwest',
  'orchard-hill-quad',
]);

export function createLandmarks(zones: ZonesData, ground: Ground, standInMaterial: Material,
  onChange: () => void, anisotropy = 4): LandmarkSystem {
  const group = new Group();
  group.name = 'Hero landmarks';
  const materials = createLandmarkMaterials(anisotropy);
  const physics = new LandmarkPhysics(zones);
  let disposed = false;
  const seats: LandmarkSystem['seats'] = [];
  const arrivals = entranceArrivals(zones);
  const markers: LandmarkSystem['markers'] = [];
  const built: { model: Object3D; x: number; z: number; maxDistSq: number; skylineCount: number }[] = [];
  const rawParts: {
    model: Group;
    surfaces: BufferGeometry | undefined;
    decals: BufferGeometry | undefined;
    matrix: Matrix4;
    x: number;
    z: number;
    tall: boolean;
  }[] = [];

  const placeholders = new Map<string, Mesh>();
  for (const anchor of zones.landmarks) {
    const geometry = standIn(zones, anchor, ground);
    let placeholder: Mesh | undefined;
    if (geometry) {
      placeholder = new Mesh(geometry, standInMaterial);
      placeholder.name = `${anchor.name} (stand-in)`;
      placeholder.castShadow = placeholder.receiveShadow = true;
      group.add(placeholder);
      placeholders.set(anchor.id, placeholder);
    }
  }

  async function build(anchor: LandmarkAnchor) {
    const placeholder = placeholders.get(anchor.id);
    const load = LANDMARK_MODULES[anchor.id];
    if (!load) return;
    try {
      const module = await load();
      if (disposed) return;
      const kit = buildLandmark(module.default, createSite(zones, anchor, ground));
      const budget = LANDMARK_TRIANGLE_BUDGETS[anchor.id] ?? 4000;
      if (import.meta.env.DEV && kit.triangles >= budget) console.warn(`${anchor.id}: ${kit.triangles} triangles exceeds the ${budget} budget.`);
      const { surfaces, decals } = kit.geometries();
      const model = new Group();
      model.name = anchor.name;
      model.position.set(anchor.x, ground(anchor.x, anchor.z), anchor.z);
      model.rotation.y = anchor.rotY;
      if (surfaces) {
        const mesh = new Mesh(surfaces, materials.surfaces);
        mesh.name = `${anchor.name} surfaces`;
        mesh.castShadow = mesh.receiveShadow = true;
        model.add(mesh);
      }
      if (decals) {
        const mesh = new Mesh(decals, materials.decals);
        mesh.name = `${anchor.name} details`;
        mesh.receiveShadow = true;
        model.add(mesh);
      }
      group.add(model);
      const tall = TALL_SKYLINE_ANCHORS.has(anchor.id);
      built.push({ model, x: anchor.x, z: anchor.z, maxDistSq: cullDistSq, skylineCount: tall ? Infinity : 0 });
      model.updateMatrixWorld(true);
      physics.addSolidPolygons(anchor, kit.solids);
      physics.addLandmark(anchor.id, model.matrix, surfaces, decals);
      rawParts.push({ model, surfaces, decals, matrix: model.matrix.clone(), x: anchor.x, z: anchor.z, tall });
      for (const seat of kit.seats) {
        const [x,z] = toWorld(anchor,[seat.x,seat.z]);
        seats.push({ x,z,y: model.position.y+seat.y, yaw: anchor.rotY+seat.yaw, name: anchor.name+' bench' });
      }
      for (const m of kit.markers) {
        const p = new Vector3(...m.position).applyMatrix4(model.matrixWorld);
        markers.push({ landmark: anchor.id, kind: m.kind, position: [p.x, p.y, p.z] });
      }
      for (const r of kit.rails) {
        const pa = new Vector3(...r.a).applyMatrix4(model.matrixWorld);
        const pb = new Vector3(...r.b).applyMatrix4(model.matrixWorld);
        physics.addRail({
          a: [pa.x, pa.y, pa.z],
          b: [pb.x, pb.y, pb.z],
          kind: r.kind,
          ...(r.label ? { label: r.label } : {}),
        });
      }
      if (placeholder) {
        group.remove(placeholder);
        placeholder.geometry.dispose();
      }
    } catch (error) {
      console.error(`Landmark ${anchor.id} failed to build; keeping its stand-in.`, error);
    }
  }

  async function buildRegion(ids: readonly string[]) {
    if (disposed) return;
    await Promise.all(zones.landmarks.filter(anchor => ids.includes(anchor.id)).map(build));
    if (!disposed) onChange();
  }

  const cullDistSq = 1600 * 1600;

  function batchChunks() {
    if (disposed || !rawParts.length) return;
    const chunkSize = 600;
    const chunks = new Map<string, typeof rawParts>();
    for (const part of rawParts) {
      const key = `${Math.floor(part.x / chunkSize)},${Math.floor(part.z / chunkSize)}`;
      let bucket = chunks.get(key);
      if (!bucket) chunks.set(key, bucket = []);
      bucket.push(part);
      group.remove(part.model);
    }
    rawParts.length = 0;
    built.length = 0;
    for (const [key, parts] of chunks) {
      // A skyline prefix lets far chunks draw only their towers without splitting
      // the full near/overview mesh into additional draw calls.
      parts.sort((a, b) => Number(b.tall) - Number(a.tall));
      for (const layer of ['surfaces', 'decals'] as const) {
        const geometries: BufferGeometry[] = [];
        let skylineCount = 0;
        for (const part of parts) {
          const geometry = part[layer];
          if (!geometry) continue;
          geometries.push(geometry.applyMatrix4(part.matrix));
          if (part.tall) skylineCount += geometry.index?.count ?? geometry.getAttribute('position').count;
        }
        if (!geometries.length) continue;
        const merged = mergeGeometries(geometries)!;
        geometries.forEach(g => g.dispose());
        merged.computeBoundingSphere();
        const bounds = merged.boundingSphere!;
        const mesh = new Mesh(merged, materials[layer]);
        mesh.name = `Landmarks ${layer} ${key}`;
        mesh.castShadow = layer === 'surfaces';
        mesh.receiveShadow = true;
        group.add(mesh);
        built.push({ model: mesh, x: bounds.center.x, z: bounds.center.z,
          maxDistSq: (1600 + bounds.radius) ** 2, skylineCount });
      }
    }
  }

  async function buildRegions() {
    await buildRegion(landmarkRegions.core!);
    await Promise.all(Object.entries(landmarkRegions).filter(([name]) => name !== 'core').map(([, ids]) => buildRegion(ids)));
    batchChunks();
    placeholders.clear();
  }

  return {
    group,
    markers, seats, arrivals,
    physics,
    update(cameraPos: Vector3) {
      const overview = cameraPos.y > 140;
      for (const entry of built) {
        const dx = entry.x - cameraPos.x;
        const dz = entry.z - cameraPos.z;
        const near = overview || dx * dx + dz * dz <= entry.maxDistSq;
        entry.model.visible = near || entry.skylineCount > 0;
        if (entry.model instanceof Mesh) entry.model.geometry.setDrawRange(0, near ? Infinity : entry.skylineCount);
      }
    },
    ready: buildRegions(),
    dispose() {
      disposed = true;
      group.traverse(object => { if (object instanceof Mesh) object.geometry.dispose(); });
      group.clear();
      materials.dispose();
    },
  };
}
