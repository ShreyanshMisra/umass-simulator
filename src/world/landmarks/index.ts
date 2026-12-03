import { Group, Mesh, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildingGeometry } from '../buildings';
import type { LandmarkAnchor, Point, Polygon, ZonesData } from '../geodata';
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
  'goodell-hall': () => import('./goodell-hall'),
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
  'mcmurphys': () => import('./mcmurphys'),
  'antonios': () => import('./antonios'),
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

export interface LandmarkSystem {
  group: Group;
  /** World-space gameplay points recorded by the builders, e.g. sidewalk beer spots outside each bar. */
  markers: { landmark: string; kind: LandmarkMarker['kind']; position: V3 }[];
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
]);

export function createLandmarks(zones: ZonesData, ground: Ground, standInMaterial: Material,
  onChange: () => void, anisotropy = 4): LandmarkSystem {
  const group = new Group();
  group.name = 'Hero landmarks';
  const materials = createLandmarkMaterials(anisotropy);
  let disposed = false;
  const markers: LandmarkSystem['markers'] = [];
  const built: { model: Group; x: number; z: number; tall: boolean }[] = [];

  const jobs = zones.landmarks.map(async anchor => {
    const geometry = standIn(zones, anchor, ground);
    let placeholder: Mesh | undefined;
    if (geometry) {
      placeholder = new Mesh(geometry, standInMaterial);
      placeholder.name = `${anchor.name} (stand-in)`;
      placeholder.castShadow = placeholder.receiveShadow = true;
      group.add(placeholder);
    }
    const load = LANDMARK_MODULES[anchor.id];
    if (!load) return;
    try {
      const module = await load();
      if (disposed) return;
      const kit = buildLandmark(module.default, createSite(zones, anchor, ground));
      const budget = anchor.id === 'mcguirk-stadium' ? 5500 : anchor.id === 'garber-field' ? 3500 : 4000;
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
      built.push({ model, x: anchor.x, z: anchor.z, tall: TALL_SKYLINE_ANCHORS.has(anchor.id) });
      model.updateMatrixWorld(true);
      for (const m of kit.markers) {
        const p = new Vector3(...m.position).applyMatrix4(model.matrixWorld);
        markers.push({ landmark: anchor.id, kind: m.kind, position: [p.x, p.y, p.z] });
      }
      if (placeholder) {
        group.remove(placeholder);
        placeholder.geometry.dispose();
      }
      onChange();
    } catch (error) {
      console.error(`Landmark ${anchor.id} failed to build; keeping its stand-in.`, error);
    }
  });
  onChange();

  const cullDistSq = 1600 * 1600;

  return {
    group,
    markers,
    update(cameraPos: Vector3) {
      const overview = cameraPos.y > 140;
      for (const entry of built) {
        if (overview || entry.tall) {
          entry.model.visible = true;
          continue;
        }
        const dx = entry.x - cameraPos.x;
        const dz = entry.z - cameraPos.z;
        entry.model.visible = dx * dx + dz * dz <= cullDistSq;
      }
    },
    ready: Promise.all(jobs).then(() => undefined),
    dispose() {
      disposed = true;
      group.traverse(object => { if (object instanceof Mesh) object.geometry.dispose(); });
      group.clear();
      materials.dispose();
    },
  };
}
