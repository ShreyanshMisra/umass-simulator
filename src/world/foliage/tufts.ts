import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  Vector3,
} from 'three';
import { patchHorizonFog } from '../../engine/horizon-fog';
import type { Point, Polygon } from '../geodata';
import type { TerrainData } from '../load-terrain';
import { terrainColor } from '../terrain-palette';
import { roadWidth } from '../terrain-roads';

function inside(x: number, z: number, ring: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[j]!;
    if ((az > z) !== (bz > z) && x < ax + ((bx - ax) * (z - az)) / (bz - az)) hit = !hit;
  }
  return hit;
}

function hashCell(ix: number, iz: number, salt = 0): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function createTuftGeometry(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  // Neutral root (1,1,1) inherits the exact ground color from instanceColor so blades join seamlessly;
  // sunlit tips lift gently warmer and brighter.
  const root = new Color(1, 1, 1);
  const tip = new Color(1.16, 1.15, 1.04);

  const blades: [angle: number, ox: number, oz: number, w: number, h: number, lean: number][] = [
    [0.2, -0.05, 0.03, 0.052, 0.24, 0.08],
    [1.75, 0.04, 0.05, 0.046, 0.19, -0.06],
    [2.65, -0.03, -0.04, 0.048, 0.25, 0.07],
    [0.95, 0.05, -0.02, 0.044, 0.20, 0.05],
  ];
  for (const [angle, ox, oz, w, h, lean] of blades) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const nx = -s, nz = c;
    positions.push(
      ox - c * w, 0, oz - s * w,
      ox + c * w, 0, oz + s * w,
      ox + nx * lean, h, oz + nz * lean,
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    colors.push(root.r, root.g, root.b, root.r, root.g, root.b, tip.r, tip.g, tip.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

function buildLawnMask(data: TerrainData, clearings: readonly Point[]) {
  const { xMin, zMin, width, height, stepX, stepZ } = data.campus.metadata;
  const cell = 2;
  const cols = Math.ceil(((width - 1) * stepX) / cell) + 1;
  const rows = Math.ceil(((height - 1) * stepZ) / cell) + 1;
  const mask = new Uint8Array(cols * rows).fill(1);

  const blockBox = (left: number, top: number, right: number, bottom: number, fn: (col: number, row: number, x: number, z: number) => void) => {
    const c0 = Math.max(0, Math.floor((left - xMin) / cell));
    const c1 = Math.min(cols - 1, Math.ceil((right - xMin) / cell));
    const r0 = Math.max(0, Math.floor((top - zMin) / cell));
    const r1 = Math.min(rows - 1, Math.ceil((bottom - zMin) / cell));
    for (let row = r0; row <= r1; row++) {
      const z = zMin + row * cell;
      for (let col = c0; col <= c1; col++) fn(col, row, xMin + col * cell, z);
    }
  };

  const blockSegment = (a: Point, b: Point, radius: number) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], lenSq = dx * dx + dz * dz;
    const rSq = radius * radius;
    blockBox(Math.min(a[0], b[0]) - radius, Math.min(a[1], b[1]) - radius, Math.max(a[0], b[0]) + radius, Math.max(a[1], b[1]) + radius,
      (col, row, x, z) => {
        const t = lenSq ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lenSq)) : 0;
        if ((x - a[0] - t * dx) ** 2 + (z - a[1] - t * dz) ** 2 < rSq) mask[row * cols + col] = 0;
      });
  };

  const blockPolygon = (poly: Polygon, pad = 0) => {
    const [outer, ...holes] = poly;
    if (!outer?.length) return;
    const xs = outer.map(p => p[0]), zs = outer.map(p => p[1]);
    blockBox(Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad, (col, row, x, z) => {
      if (inside(x, z, outer) && !holes.some(h => inside(x, z, h))) mask[row * cols + col] = 0;
    });
    if (pad > 0) for (const ring of poly) ring.forEach((p, i) => blockSegment(p, ring[(i + 1) % ring.length]!, pad));
  };

  for (const b of [...data.buildings, ...data.zones.landmarkFootprints]) blockPolygon(b.polygon, 2.2);
  for (const c of data.zones.treeClearings ?? []) blockPolygon(c, 0);
  for (const p of data.roadsPaths.pond) blockPolygon(p, 1.8);
  const dt = data.zones.discoveryZones?.find(z => z.id === 'downtown-strip');
  if (dt) blockPolygon(dt.polygon, 8);
  for (const r of data.roadsPaths.roads) {
    const extra = r.kind === 'pedestrian' ? 6 : 1.2;
    const radius = roadWidth(r.kind) / 2 + extra;
    for (let i = 1; i < r.points.length; i++) blockSegment(r.points[i - 1]!, r.points[i]!, radius);
  }
  for (const [cx, cz] of clearings) blockSegment([cx, cz], [cx, cz], 3.4);

  return (x: number, z: number) => {
    const col = Math.round((x - xMin) / cell);
    const row = Math.round((z - zMin) / cell);
    if (col < 0 || col >= cols || row < 0 || row >= rows) return false;
    return mask[row * cols + col] === 1;
  };
}

const STEP = 1.5;
const MAX_RADIUS_CELLS = 28; // ~42 m radius around player
const MAX_TUFTS = 2600;

/**
 * Clumped autumn grass tufts in a 22-42 m radius around the player (1 draw call).
 * Roots inherit terrainColor(x, z) so tufts melt seamlessly into ground slopes.
 */
export function createGrassTufts(
  data: TerrainData,
  ground: (x: number, z: number) => number,
  clearings: readonly Point[] = [],
  timeUniform: { value: number },
) {
  const isLawn = buildLawnMask(data, clearings);
  const focus = { value: new Vector3() };
  const fadeRange = { value: new Vector3(32, 42, 0) };
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTuftTime = timeUniform;
    shader.uniforms.uTuftFocus = focus;
    shader.uniforms.uTuftFade = fadeRange;
    shader.vertexShader =
      'uniform float uTuftTime; uniform vec3 uTuftFocus, uTuftFade;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec2 tuftSite = instanceMatrix[3].xz;
        float tuftDist = length(tuftSite - uTuftFocus.xz);
        float tuftFade = 1.0 - smoothstep(uTuftFade.x, uTuftFade.y, tuftDist);
        transformed *= tuftFade;
        float gust = sin(uTuftTime * 1.15 + dot(tuftSite, vec2(0.07, 0.05))) * 0.65
                   + sin(uTuftTime * 2.7 + dot(tuftSite, vec2(0.51, 0.37))) * 0.35;
        transformed.x += position.y * 0.14 * gust;
        transformed.z += position.y * 0.08 * cos(uTuftTime * 1.3 + tuftSite.x * 0.19);
      `,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `vec3 normal = normalize(vNormal);
       vec3 nonPerturbedNormal = normal;`,
    );
  };
  material.customProgramCacheKey = () => 'grass-tufts';
  patchHorizonFog(material);

  const geometry = createTuftGeometry();
  const mesh = new InstancedMesh(geometry, material, MAX_TUFTS);
  mesh.name = 'Autumn grass tufts';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.count = 0;

  const pose = new Object3D();
  const color = new Color();
  const accent = new Color('#bfb67a');
  let lastCx = NaN, lastCz = NaN, radiusCells = MAX_RADIUS_CELLS, densityMul = 1;

  function populate(cx: number, cz: number) {
    let count = 0;
    const cap = Math.floor(MAX_TUFTS * densityMul);
    for (let dz = -radiusCells; dz <= radiusCells && count < cap; dz++) {
      for (let dx = -radiusCells; dx <= radiusCells && count < cap; dx++) {
        if (dx * dx + dz * dz > radiusCells * radiusCells) continue;
        const gx = cx + dx, gz = cz + dz;
        const clump = Math.sin(gx * 0.34 + gz * 0.19) + Math.cos(gx * 0.21 - gz * 0.31);
        if (hashCell(gx, gz, 1) > (0.56 + clump * 0.18) * densityMul) continue;
        const x = (gx + (hashCell(gx, gz, 2) - 0.5) * 0.78) * STEP;
        const z = (gz + (hashCell(gx, gz, 3) - 0.5) * 0.78) * STEP;
        if (!isLawn(x, z)) continue;
        const gy = ground(x, z);
        const nx = (ground(x + 1, z) - ground(x - 1, z)) * 0.5;
        const nz = (ground(x, z + 1) - ground(x, z - 1)) * 0.5;
        pose.position.set(x, gy - 0.03, z);
        pose.rotation.set(0, hashCell(gx, gz, 4) * Math.PI * 2, 0);
        const s = 0.74 + hashCell(gx, gz, 5) * 0.66;
        pose.scale.set(s * 1.05, s, s * 1.05);
        pose.updateMatrix();
        mesh.setMatrixAt(count, pose.matrix);
        terrainColor(color, x, z, nx, nz, 0);
        color.lerp(accent, hashCell(gx, gz, 6) * 0.14);
        mesh.setColorAt(count, color);
        count++;
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  return {
    mesh,
    setDetail(scale: number) {
      const clamped = Math.max(0.4, Math.min(1, scale));
      const nextRadius = Math.max(15, Math.round(MAX_RADIUS_CELLS * (0.55 + 0.45 * clamped)));
      densityMul = 0.45 + 0.55 * clamped;
      fadeRange.value.set(nextRadius * STEP * 0.75, nextRadius * STEP, 0);
      if (nextRadius !== radiusCells) {
        radiusCells = nextRadius;
        lastCx = NaN;
      }
    },
    update(target: Vector3, cameraPosition?: Vector3) {
      focus.value.copy(target);
      if (cameraPosition && cameraPosition.y > 90) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const cx = Math.round(target.x / STEP);
      const cz = Math.round(target.z / STEP);
      if (cx !== lastCx || cz !== lastCz) {
        lastCx = cx;
        lastCz = cz;
        populate(cx, cz);
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
