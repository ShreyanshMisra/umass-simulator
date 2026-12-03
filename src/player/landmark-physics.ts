import { Matrix3, Matrix4, Vector3, type BufferGeometry } from 'three';
import { SpatialHash } from './collision';
import type { LandmarkAnchor, Point, Polygon, ZonesData } from '../world/geodata';
import { DECAL_SHEET, DECALS, SURFACES } from '../world/landmarks/kit';

export const LANDMARK_STEP_UP = 0.62;
export const PLAYER_HEAD_HEIGHT = 1.75;

const CELL_SIZE = 12;
const SKIN = 0.002;
const FOLIAGE_TILE = SURFACES.foliage.tile;

// Garber/athletic chain-link mesh decal rectangle in normalized UV space.
const [GMX, GMY, GMW, GMH] = DECALS.garberMesh;
const GM_U0 = (GMX - 1) / DECAL_SHEET;
const GM_U1 = (GMX + GMW + 1) / DECAL_SHEET;
const GM_V0 = 1 - (GMY + GMH + 1) / DECAL_SHEET;
const GM_V1 = 1 - (GMY - 1) / DECAL_SHEET;

interface FloorTri {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  minX: number; maxX: number; minZ: number; maxZ: number;
  maxY: number;
}

interface WallSeg {
  ax: number; az: number;
  bx: number; bz: number;
  minY: number; maxY: number;
}

/** Footprints whose outer rings represent walkable plazas, raised decks, or road underpasses once their hero loads. */
const WALKABLE_RELEASE_IDS = new Set([
  'du-bois',
  'campus-center',
  'fine-arts-center',
  'conte',
  'campus-pond',
]);

/** Which footprints of a walkable-release landmark remain solid 2D interior blockers for clearSpot/canStand. */
const SOLID_SUBSET_BY_LANDMARK: Partial<Record<string, ReadonlySet<string>>> = {
  'du-bois': new Set(['way/40694454']), // Tower stays solid; relation/4054634 outer is walkable plaza (hole added separately).
  'campus-center': new Set(['relation/20697676', 'relation/20697676#1', 'relation/20697676#2']), // Lobby & stair shafts; podium & lifted slab open.
  'fine-arts-center': new Set(), // Handled by solidPolys (north concert hall clip + lobbies) so under-bridge breezeway opens.
  'conte': new Set(), // Handled by solidPolys (west pier + ground east + rear high-bay) so road underpass opens.
  'campus-pond': new Set(['pond-aerator-n', 'pond-aerator-s']), // Steps & wood deck walkable.
};

function pointInTriXZ(
  px: number, pz: number,
  ax: number, az: number,
  bx: number, bz: number,
  cx: number, cz: number,
): { inside: boolean; yFactor?: never } | null {
  const v0x = cx - ax, v0z = cz - az;
  const v1x = bx - ax, v1z = bz - az;
  const v2x = px - ax, v2z = pz - az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-8) return null;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  // Small barycentric slack avoids flickering on seam edges between touching steps/slabs.
  if (u >= -0.015 && v >= -0.015 && u + v <= 1.015) return { inside: true };
  return null;
}

function evalTriY(
  px: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): number | undefined {
  const v0x = cx - ax, v0z = cz - az;
  const v1x = bx - ax, v1z = bz - az;
  const v2x = px - ax, v2z = pz - az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-8) return undefined;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  if (u < -0.015 || v < -0.015 || u + v > 1.015) return undefined;
  const uc = Math.max(0, Math.min(1, u));
  const vc = Math.max(0, Math.min(1, v));
  const wc = Math.max(0, 1 - uc - vc);
  const sum = uc + vc + wc || 1;
  return (wc * ay + vc * by + uc * cy) / sum;
}

/**
 * Runtime 2.5D collision and walkable-surface system extracted directly from built
 * hero landmark geometry, keeping walkable plazas/steps/bridges accessible while
 * preventing phasing through solid walls, fences, columns, and facades.
 */
export class LandmarkPhysics {
  private floorCells = new Map<string, FloorTri[]>();
  private wallCells = new Map<string, WallSeg[]>();
  private pendingFallbacks = new Map<string, SpatialHash>();
  private extraSolid: SpatialHash;
  private builtLandmarks = new Set<string>();

  constructor(zones: ZonesData) {
    const fpById = new Map(zones.landmarkFootprints.map(f => [f.id, f]));
    const extraPolys: Polygon[] = [];

    // While lazy landmark builders load, preserve raw reserved footprints as fallbacks.
    // Once each walkable-release landmark builds, its fallback is dropped in favor of
    // its true 2.5D floor triangles + wall segments + solid interior cores.
    for (const anchor of zones.landmarks) {
      if (!WALKABLE_RELEASE_IDS.has(anchor.id)) continue;
      const polys: Polygon[] = [];
      for (const fid of anchor.footprintIds) {
        const fp = fpById.get(fid);
        if (fp) polys.push(fp.polygon);
      }
      if (polys.length) this.pendingFallbacks.set(anchor.id, new SpatialHash(polys));
    }

    // Du Bois sunken courtyard hole must remain unstandable so clearSpot stays on the deck.
    const duboisPodium = fpById.get('relation/4054634');
    if (duboisPodium && duboisPodium.polygon.length > 1) {
      for (const hole of duboisPodium.polygon.slice(1)) extraPolys.push([hole]);
    }
    this.extraSolid = new SpatialHash(extraPolys);
  }

  /** Build base 2D SpatialHash polygons for static buildings + non-walkable landmark solids. */
  static solidBasePolygons(zones: ZonesData): Polygon[] {
    const out: Polygon[] = [];
    const fpById = new Map(zones.landmarkFootprints.map(f => [f.id, f]));
    const handled = new Set<string>();

    for (const anchor of zones.landmarks) {
      if (!WALKABLE_RELEASE_IDS.has(anchor.id)) continue;
      const keep = SOLID_SUBSET_BY_LANDMARK[anchor.id]!;
      for (const fid of anchor.footprintIds) {
        handled.add(fid);
        if (!keep.has(fid)) continue;
        const fp = fpById.get(fid);
        if (fp) out.push(fp.polygon);
      }
    }
    for (const fp of zones.landmarkFootprints) {
      if (!handled.has(fp.id)) out.push(fp.polygon);
    }
    return out;
  }

  private visitBounds(minX: number, minZ: number, maxX: number, maxZ: number, fn: (key: string) => void) {
    const ix0 = Math.floor(minX / CELL_SIZE), ix1 = Math.floor(maxX / CELL_SIZE);
    const iz0 = Math.floor(minZ / CELL_SIZE), iz1 = Math.floor(maxZ / CELL_SIZE);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        fn(`${ix},${iz}`);
      }
    }
  }

  private insertFloor(tri: FloorTri) {
    this.visitBounds(tri.minX, tri.minZ, tri.maxX, tri.maxZ, (key) => {
      let arr = this.floorCells.get(key);
      if (!arr) this.floorCells.set(key, arr = []);
      arr.push(tri);
    });
  }

  private insertWall(seg: WallSeg) {
    const minX = Math.min(seg.ax, seg.bx), maxX = Math.max(seg.ax, seg.bx);
    const minZ = Math.min(seg.az, seg.bz), maxZ = Math.max(seg.az, seg.bz);
    this.visitBounds(minX, minZ, maxX, maxZ, (key) => {
      let arr = this.wallCells.get(key);
      if (!arr) this.wallCells.set(key, arr = []);
      arr.push(seg);
    });
  }

  /** Register extra closed world-space interior polygons so clearSpot cannot spawn inside added wings/buildings. */
  addSolidPolygons(anchor: LandmarkAnchor, localPolys: Point[][]) {
    if (!localPolys.length) return;
    const c = Math.cos(anchor.rotY), s = Math.sin(anchor.rotY);
    const worldPolys: Polygon[] = localPolys.map(ring =>
      [ring.map(([x, z]): Point => [anchor.x + x * c + z * s, anchor.z - x * s + z * c])],
    );
    // Merge into extraSolid cleanly by copying its existing polygons alongside new ones.
    this.extraSolidPolys.push(...worldPolys);
    this.extraSolid = new SpatialHash(this.extraSolidPolys);
  }
  private extraSolidPolys: Polygon[] = [];

  /** Populate walkable floors & vertical wall segments from a freshly built landmark geometry. */
  addLandmark(
    id: string,
    matrix: Matrix4,
    surfaces?: BufferGeometry,
    decals?: BufferGeometry,
  ) {
    if (this.builtLandmarks.has(id)) return;
    this.builtLandmarks.add(id);
    this.pendingFallbacks.delete(id);

    const normMat = new Matrix3().getNormalMatrix(matrix);
    const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3();
    const n0 = new Vector3(), n1 = new Vector3(), n2 = new Vector3();
    const segMap = new Map<string, WallSeg>();

    const recordWall = (p: Vector3, q: Vector3, minY: number, maxY: number) => {
      if (maxY - minY < 0.08) return;
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      if (len < 0.08) return;
      const qx0 = Math.round(p.x * 20), qz0 = Math.round(p.z * 20);
      const qx1 = Math.round(q.x * 20), qz1 = Math.round(q.z * 20);
      if (qx0 === qx1 && qz0 === qz1) return;
      const swap = qx0 > qx1 || (qx0 === qx1 && qz0 > qz1);
      const ax = swap ? q.x : p.x, az = swap ? q.z : p.z;
      const bx = swap ? p.x : q.x, bz = swap ? p.z : q.z;
      const key = swap ? `${qx1},${qz1}|${qx0},${qz0}` : `${qx0},${qz0}|${qx1},${qz1}`;
      const prev = segMap.get(key);
      if (prev) {
        if (minY < prev.minY) prev.minY = minY;
        if (maxY > prev.maxY) prev.maxY = maxY;
      } else {
        segMap.set(key, { ax, az, bx, bz, minY, maxY });
      }
    };

    const addWallTri = (a: Vector3, b: Vector3, c: Vector3) => {
      const minY = Math.min(a.y, b.y, c.y);
      const maxY = Math.max(a.y, b.y, c.y);
      const dab = Math.hypot(b.x - a.x, b.z - a.z);
      const dbc = Math.hypot(c.x - b.x, c.z - b.z);
      const dca = Math.hypot(a.x - c.x, a.z - c.z);
      if (dab >= dbc && dab >= dca) recordWall(a, b, minY, maxY);
      else if (dbc >= dca) recordWall(b, c, minY, maxY);
      else recordWall(c, a, minY, maxY);
    };

    if (surfaces) {
      const pos = surfaces.getAttribute('position').array;
      const norm = surfaces.getAttribute('normal').array;
      const surf = surfaces.getAttribute('surface')?.array;
      for (let i = 0; i < pos.length; i += 9) {
        v0.set(pos[i]!, pos[i + 1]!, pos[i + 2]!).applyMatrix4(matrix);
        v1.set(pos[i + 3]!, pos[i + 4]!, pos[i + 5]!).applyMatrix4(matrix);
        v2.set(pos[i + 6]!, pos[i + 7]!, pos[i + 8]!).applyMatrix4(matrix);

        n0.set(norm[i]!, norm[i + 1]!, norm[i + 2]!).applyMatrix3(normMat);
        n1.set(norm[i + 3]!, norm[i + 4]!, norm[i + 5]!).applyMatrix3(normMat);
        n2.set(norm[i + 6]!, norm[i + 7]!, norm[i + 8]!).applyMatrix3(normMat);
        const ny = (n0.y + n1.y + n2.y) / 3;

        const vi = (i / 9) * 6;
        const tile = surf ? Math.round(surf[vi]!) : -1;

        if (ny >= 0.65) {
          if (tile === FOLIAGE_TILE) continue;
          const e1x = v1.x - v0.x, e1z = v1.z - v0.z;
          const e2x = v2.x - v0.x, e2z = v2.z - v0.z;
          const area = 0.5 * Math.abs(e1x * e2z - e1z * e2x);
          if (area < 0.02) continue;
          const maxEdge = Math.max(
            Math.hypot(e1x, e1z),
            Math.hypot(e2x, e2z),
            Math.hypot(v2.x - v1.x, v2.z - v1.z),
          );
          // Exclude slender parapet caps / rail tops (<0.44m wide) so horizontal curbs don't capture jumps.
          if ((2 * area) / Math.max(1e-6, maxEdge) < 0.44) continue;
          this.insertFloor({
            ax: v0.x, ay: v0.y, az: v0.z,
            bx: v1.x, by: v1.y, bz: v1.z,
            cx: v2.x, cy: v2.y, cz: v2.z,
            minX: Math.min(v0.x, v1.x, v2.x), maxX: Math.max(v0.x, v1.x, v2.x),
            minZ: Math.min(v0.z, v1.z, v2.z), maxZ: Math.max(v0.z, v1.z, v2.z),
            maxY: Math.max(v0.y, v1.y, v2.y),
          });
        } else if (ny > -0.65) {
          addWallTri(v0, v1, v2);
        }
      }
    }

    if (decals) {
      const pos = decals.getAttribute('position').array;
      const uv = decals.getAttribute('uv').array;
      for (let i = 0; i < pos.length; i += 9) {
        const ui = (i / 9) * 6;
        const u = uv[ui]!, v = uv[ui + 1]!;
        if (u < GM_U0 || u > GM_U1 || v < GM_V0 || v > GM_V1) continue;
        v0.set(pos[i]!, pos[i + 1]!, pos[i + 2]!).applyMatrix4(matrix);
        v1.set(pos[i + 3]!, pos[i + 4]!, pos[i + 5]!).applyMatrix4(matrix);
        v2.set(pos[i + 6]!, pos[i + 7]!, pos[i + 8]!).applyMatrix4(matrix);
        addWallTri(v0, v1, v2);
      }
    }

    for (const seg of segMap.values()) this.insertWall(seg);
  }

  /** Sample effective ground elevation at `(x, z)` considering terrain and walkable landmark floors/steps. */
  sampleFloor(x: number, z: number, curFootY: number, hopY: number, terrainY: number): { y: number; elevated: boolean } {
    const key = `${Math.floor(x / CELL_SIZE)},${Math.floor(z / CELL_SIZE)}`;
    const tris = this.floorCells.get(key);
    if (!tris?.length) return { y: terrainY, elevated: false };

    const maxClimbY = hopY > 0.05
      ? Math.max(curFootY + hopY + 0.15, curFootY + LANDMARK_STEP_UP, terrainY + LANDMARK_STEP_UP)
      : Math.max(curFootY, terrainY) + LANDMARK_STEP_UP;

    let bestY = -Infinity;
    for (const tri of tris) {
      if (x < tri.minX - 0.05 || x > tri.maxX + 0.05 || z < tri.minZ - 0.05 || z > tri.maxZ + 0.05) continue;
      if (tri.maxY - LANDMARK_STEP_UP > maxClimbY) continue;
      const y = evalTriY(x, z, tri.ax, tri.ay, tri.az, tri.bx, tri.by, tri.bz, tri.cx, tri.cy, tri.cz);
      if (y === undefined || y > maxClimbY) continue;
      if (y > bestY) bestY = y;
    }
    if (bestY > terrainY - 0.12) {
      const y = Math.max(terrainY, bestY);
      return { y, elevated: bestY > terrainY + 0.12 };
    }
    return { y: terrainY, elevated: false };
  }

  /** Test swept 2D circle against height-banded landmark wall segments overlapping `[yLo, yHi]`. */
  hitWalls(x: number, z: number, yLo: number, yHi: number, dx: number, dz: number, radius: number) {
    let t = 1, nx = 0, nz = 0;
    const length2 = dx * dx + dz * dz;
    if (length2 <= 0) return { t, nx, nz };

    const seen = new Set<WallSeg>();
    const record = (time: number, normalX: number, normalZ: number) => {
      if (time >= -1e-8 && time < t && dx * normalX + dz * normalZ < -1e-9) {
        t = Math.max(0, time);
        nx = normalX;
        nz = normalZ;
      }
    };

    const minX = Math.min(x, x + dx) - radius;
    const maxX = Math.max(x, x + dx) + radius;
    const minZ = Math.min(z, z + dz) - radius;
    const maxZ = Math.max(z, z + dz) + radius;

    this.visitBounds(minX, minZ, maxX, maxZ, (key) => {
      const segs = this.wallCells.get(key);
      if (!segs) return;
      for (const seg of segs) {
        if (seen.has(seg)) continue;
        seen.add(seg);
        if (seg.maxY <= yLo || seg.minY >= yHi) continue;

        const ex = seg.bx - seg.ax, ez = seg.bz - seg.az;
        const length = Math.hypot(ex, ez);
        if (length < 1e-6) continue;
        const ux = -ez / length, uz = ex / length;
        const approach = dx * ux + dz * uz;
        const separation = (x - seg.ax) * ux + (z - seg.az) * uz;
        if (Math.abs(approach) > 1e-10) {
          const side = approach < 0 ? 1 : -1;
          const time = (side * radius - separation) / approach;
          const along = (x + dx * time - seg.ax) * ex + (z + dz * time - seg.az) * ez;
          if (along >= 0 && along <= length * length) record(time, side * ux, side * uz);
        }
        for (const [cx, cz] of [[seg.ax, seg.az], [seg.bx, seg.bz]] as const) {
          const ox = x - cx, oz = z - cz;
          const dot = ox * dx + oz * dz;
          const disc = dot * dot - length2 * (ox * ox + oz * oz - radius * radius);
          if (disc < 0) continue;
          const time = (-dot - Math.sqrt(disc)) / length2;
          record(time, (ox + dx * time) / radius, (oz + dz * time) / radius);
        }
      }
    });

    // Include any pending fallback polygon colliders for walkable-release landmarks still loading.
    for (const fb of this.pendingFallbacks.values()) {
      const hit = fb.hit(x, z, dx, dz, radius);
      record(hit.t, hit.nx, hit.nz);
    }
    const extra = this.extraSolid.hit(x, z, dx, dz, radius);
    record(extra.t, extra.nx, extra.nz);

    return { t, nx, nz };
  }

  /** Check whether `(x, z)` at elevation `footY` is outside extra solid interiors and clear of tall walls. */
  canStand(x: number, z: number, footY: number, radius: number): boolean {
    if (!this.extraSolid.canStand(x, z, radius)) return false;
    for (const fb of this.pendingFallbacks.values()) {
      if (!fb.canStand(x, z, radius)) return false;
    }
    const yLo = footY + LANDMARK_STEP_UP, yHi = footY + PLAYER_HEAD_HEIGHT;
    const key = `${Math.floor(x / CELL_SIZE)},${Math.floor(z / CELL_SIZE)}`;
    const segs = this.wallCells.get(key);
    if (segs) {
      const r2 = radius * radius;
      for (const seg of segs) {
        if (seg.maxY <= yLo || seg.minY >= yHi) continue;
        const ex = seg.bx - seg.ax, ez = seg.bz - seg.az;
        const len2 = ex * ex + ez * ez;
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - seg.ax) * ex + (z - seg.az) * ez) / len2)) : 0;
        const dx = x - seg.ax - t * ex, dz = z - seg.az - t * ez;
        if (dx * dx + dz * dz < r2) return false;
      }
    }
    return true;
  }

  /** Combined slide resolver against static base obstacles, pond (unless elevated over water), and landmark walls. */
  move(
    x: number,
    z: number,
    footY: number,
    dx: number,
    dz: number,
    radius: number,
    baseObstacles: SpatialHash,
    pondObstacles?: SpatialHash,
    onElevatedDeck = false,
  ): Point {
    const yLo = footY + LANDMARK_STEP_UP;
    const yHi = footY + PLAYER_HEAD_HEIGHT;

    for (let i = 0; i < 4 && Math.hypot(dx, dz) > 1e-7; i++) {
      let best = baseObstacles.hit(x, z, dx, dz, radius);
      if (pondObstacles && !onElevatedDeck) {
        const ph = pondObstacles.hit(x, z, dx, dz, radius);
        if (ph.t < best.t) best = ph;
      }
      const wh = this.hitWalls(x, z, yLo, yHi, dx, dz, radius);
      if (wh.t < best.t) best = wh;
      if (best.t === 1) return [x + dx, z + dz];
      const len = Math.hypot(dx, dz);
      const advance = Math.max(0, best.t - SKIN / len);
      x += dx * advance;
      z += dz * advance;
      const normal = dx * best.nx + dz * best.nz;
      dx = (dx - normal * best.nx) * (1 - best.t);
      dz = (dz - normal * best.nz) * (1 - best.t);
    }
    return [x, z];
  }
}

void pointInTriXZ;
