import { Matrix3, Matrix4, Vector3, type BufferGeometry } from 'three';
import { SpatialHash } from './collision';
import type { LandmarkAnchor, Point, Polygon, ZonesData } from '../world/geodata';
import { DECAL_SHEET, DECALS, SURFACES, type RailSegment } from '../world/landmarks/kit';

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
  minY: number;
}

interface WallSeg {
  ax: number; az: number;
  bx: number; bz: number;
  minY: number; maxY: number;
  ay: number; by: number; cy: number; ct: number;
}

/** Horizontal interval actually occupied by this face at the player's height. */
function wallAtHeight(seg: WallSeg, lo: number, hi: number) {
  if (seg.maxY <= lo || seg.minY >= hi) return;
  if (seg.minY >= lo && seg.maxY <= hi) return seg;
  let left = Infinity, right = -Infinity;
  function edge(t0: number, y0: number, t1: number, y1: number) {
    if (y0 >= lo && y0 <= hi) { left = Math.min(left,t0); right = Math.max(right,t0); }
    for (const y of [lo, hi]) if ((y-y0)*(y-y1) < 0) {
      const t = t0 + (t1-t0)*(y-y0)/(y1-y0);
      left = Math.min(left,t); right = Math.max(right,t);
    }
  }
  edge(0,seg.ay,1,seg.by); edge(1,seg.by,seg.ct,seg.cy); edge(seg.ct,seg.cy,0,seg.ay);
  if (right <= left) return;
  const dx = seg.bx-seg.ax, dz = seg.bz-seg.az;
  return { ax: seg.ax+left*dx, az: seg.az+left*dz, bx: seg.ax+right*dx, bz: seg.az+right*dz };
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
  private ceilingCells = new Map<string, FloorTri[]>();
  private floorCells = new Map<string, FloorTri[]>();
  private wallCells = new Map<string, WallSeg[]>();
  private railCells = new Map<string, RailSegment[]>();
  readonly rails: RailSegment[] = [];
  private pendingFallbacks = new Map<string, SpatialHash>();
  private extraSolidPolys: Polygon[] = [];
  private extraSolid: SpatialHash;
  private builtLandmarks = new Set<string>();

  constructor(zones: ZonesData) {
    const fpById = new Map(zones.landmarkFootprints.map(f => [f.id, f]));

    // Stand-ins keep their footprint collision until the corresponding model loads.
    for (const anchor of zones.landmarks) {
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
      for (const hole of duboisPodium.polygon.slice(1)) this.extraSolidPolys.push([hole]);
    }
    this.extraSolid = new SpatialHash(this.extraSolidPolys);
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

  private insertFloor(tri: FloorTri, cells = this.floorCells) {
    this.visitBounds(tri.minX, tri.minZ, tri.maxX, tri.maxZ, (key) => {
      let arr = cells.get(key);
      if (!arr) cells.set(key, arr = []);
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

  /** Register a world-space grindable rail/ledge/hubba/coping/wallride segment. */
  addRail(seg: RailSegment) {
    this.rails.push(seg);
    const minX = Math.min(seg.a[0], seg.b[0]);
    const maxX = Math.max(seg.a[0], seg.b[0]);
    const minZ = Math.min(seg.a[2], seg.b[2]);
    const maxZ = Math.max(seg.a[2], seg.b[2]);
    this.visitBounds(minX, minZ, maxX, maxZ, (key) => {
      let arr = this.railCells.get(key);
      if (!arr) this.railCells.set(key, arr = []);
      arr.push(seg);
    });
  }

  /** Return nearby world-space rail segments within `radius` metres of `(x, z)`. */
  nearbyRails(x: number, z: number, radius = 3): RailSegment[] {
    if (!this.rails.length) return [];
    const seen = new Set<RailSegment>();
    const out: RailSegment[] = [];
    this.visitBounds(x - radius, z - radius, x + radius, z + radius, (key) => {
      const list = this.railCells.get(key);
      if (!list) return;
      for (const seg of list) {
        if (!seen.has(seg)) {
          seen.add(seg);
          out.push(seg);
        }
      }
    });
    return out;
  }

  /** Register extra closed world-space interior polygons so clearSpot cannot spawn inside added wings/buildings. */
  addSolidPolygons(anchor: LandmarkAnchor, localPolys: Point[][]) {
    if (!localPolys.length) return;
    const c = Math.cos(anchor.rotY), s = Math.sin(anchor.rotY);
    const worldPolys: Polygon[] = localPolys.map(ring =>
      [ring.map(([x, z]): Point => [anchor.x + x * c + z * s, anchor.z - x * s + z * c])],
    );
    // Merge into extraSolid cleanly alongside existing solid interiors.
    this.extraSolidPolys.push(...worldPolys);
    this.extraSolid = new SpatialHash(this.extraSolidPolys);
  }

  /** Populate walkable floors & vertical wall segments from a freshly built landmark geometry. */
  addLandmark(
    id: string,
    matrix: Matrix4,
    surfaces?: BufferGeometry,
    decals?: BufferGeometry,
    includeCeilings = false,
  ) {
    if (this.builtLandmarks.has(id)) return;
    this.builtLandmarks.add(id);
    this.pendingFallbacks.delete(id);

    const normMat = new Matrix3().getNormalMatrix(matrix);
    const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3();
    const n0 = new Vector3(), n1 = new Vector3(), n2 = new Vector3();
    const recordWall = (a: Vector3, b: Vector3, c: Vector3, minY: number, maxY: number) => {
      const dx = b.x-a.x, dz = b.z-a.z, length2 = dx*dx+dz*dz;
      if (length2 < 0.0004 || maxY-minY < 0.02) return;
      const ct = Math.max(0, Math.min(1, ((c.x-a.x)*dx+(c.z-a.z)*dz)/length2));
      this.insertWall({ ax: a.x, az: a.z, bx: b.x, bz: b.z, ay: a.y, by: b.y, cy: c.y, ct, minY, maxY });
    };

    const addWallTri = (a: Vector3, b: Vector3, c: Vector3) => {
      const minY = Math.min(a.y, b.y, c.y);
      const maxY = Math.max(a.y, b.y, c.y);
      const dab = Math.hypot(b.x - a.x, b.z - a.z);
      const dbc = Math.hypot(c.x - b.x, c.z - b.z);
      const dca = Math.hypot(a.x - c.x, a.z - c.z);
      if (dab >= dbc && dab >= dca) recordWall(a, b, c, minY, maxY);
      else if (dbc >= dca) recordWall(b, c, a, minY, maxY);
      else recordWall(c, a, b, minY, maxY);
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

        if (tile === FOLIAGE_TILE) continue;
        if (ny >= 0.65 || (includeCeilings && ny <= -0.65)) {
          const e1x = v1.x - v0.x, e1z = v1.z - v0.z;
          const e2x = v2.x - v0.x, e2z = v2.z - v0.z;
          const area = 0.5 * Math.abs(e1x * e2z - e1z * e2x);
          if (area < 0.015) continue;
          this.insertFloor({
            ax: v0.x, ay: v0.y, az: v0.z,
            bx: v1.x, by: v1.y, bz: v1.z,
            cx: v2.x, cy: v2.y, cz: v2.z,
            minX: Math.min(v0.x, v1.x, v2.x), maxX: Math.max(v0.x, v1.x, v2.x),
            minZ: Math.min(v0.z, v1.z, v2.z), maxZ: Math.max(v0.z, v1.z, v2.z),
            minY: Math.min(v0.y, v1.y, v2.y),
          }, ny < 0 ? this.ceilingCells : this.floorCells);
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


  }

  /** Sample effective ground elevation at `(x, z)` considering terrain and walkable landmark floors/steps. */
  /** Maximum foot height during ascent through a covered passage. */
  jumpLimit(x: number, z: number, feet: number) {
    let limit = Infinity;
    const tris = this.ceilingCells.get(Math.floor(x / CELL_SIZE) + ',' + Math.floor(z / CELL_SIZE));
    if (tris) for (const t of tris) {
      const y = evalTriY(x,z,t.ax,t.ay,t.az,t.bx,t.by,t.bz,t.cx,t.cy,t.cz);
      if (y !== undefined && feet < y) limit = Math.min(limit, y - PLAYER_HEAD_HEIGHT);
    }
    return limit;
  }

  /** Sample effective ground elevation at (x, z) considering terrain and walkable landmark floors/steps. */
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
      if (tri.minY > maxClimbY) continue;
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

  /** Heights of every walkable landmark floor directly above or below `(x, z)`, unsorted. */
  private floorsAt(x: number, z: number): number[] {
    const ys: number[] = [];
    for (const tri of this.floorCells.get(`${Math.floor(x / CELL_SIZE)},${Math.floor(z / CELL_SIZE)}`) ?? []) {
      if (x < tri.minX - 0.05 || x > tri.maxX + 0.05 || z < tri.minZ - 0.05 || z > tri.maxZ + 0.05) continue;
      const y = evalTriY(x, z, tri.ax, tri.ay, tri.az, tri.bx, tri.by, tri.bz, tri.cx, tri.cy, tri.cz);
      if (y !== undefined) ys.push(y);
    }
    return ys;
  }

  /**
   * Where a player dropped at `(x, z)` with no previous foot height stands: the lowest
   * surface with headroom. Walking keeps to floors within one step of the feet, so a
   * raised deck more than a step above the terrain (a glasshouse floor over a slope) would
   * otherwise leave a teleported player standing on the terrain inside the slab.
   */
  spawnFloor(x: number, z: number, terrainY: number): { y: number; elevated: boolean } {
    let floor = this.sampleFloor(x, z, terrainY, 0, terrainY);
    const ys = this.floorsAt(x, z);
    for (;;) {
      const buried = ys.filter(y => y > floor.y + LANDMARK_STEP_UP && y < floor.y + PLAYER_HEAD_HEIGHT);
      if (!buried.length) return floor;
      floor = this.sampleFloor(x, z, Math.min(...buried), 0, terrainY);
    }
  }

  /** The walkable landmark floor at `(x, z)` nearest to `y`, if one lies within `tolerance`. */
  floorNear(x: number, z: number, y: number, tolerance: number): number | undefined {
    let best: number | undefined;
    for (const fy of this.floorsAt(x, z)) {
      if (Math.abs(fy - y) <= tolerance && (best === undefined || Math.abs(fy - y) < Math.abs(best - y))) best = fy;
    }
    return best;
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
      for (const face of segs) {
        if (seen.has(face)) continue;
        seen.add(face);
        const seg = wallAtHeight(face,yLo,yHi);
        if (!seg) continue;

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

    // Include any pending fallback polygon colliders for landmarks still loading.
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
    const r2 = radius * radius;
    let clear = true;
    this.visitBounds(x - radius, z - radius, x + radius, z + radius, key => {
      if (!clear) return;
      for (const face of this.wallCells.get(key) ?? []) {
        const seg = wallAtHeight(face,yLo,yHi);
        if (!seg) continue;
        const ex = seg.bx - seg.ax, ez = seg.bz - seg.az;
        const len2 = ex * ex + ez * ez;
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - seg.ax) * ex + (z - seg.az) * ez) / len2)) : 0;
        const dx = x - seg.ax - t * ex, dz = z - seg.az - t * ez;
        if (dx * dx + dz * dz < r2) {
          clear = false;
          return;
        }
      }
    });
    return clear;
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
    airborne: boolean | number = false,
  ): Point {
    const stepUp = typeof airborne === 'number' ? airborne : airborne ? 0 : LANDMARK_STEP_UP;
    const yLo = footY + stepUp;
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
