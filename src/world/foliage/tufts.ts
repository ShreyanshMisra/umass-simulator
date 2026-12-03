import {
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  RepeatWrapping,
  TextureLoader,
  Vector3,
} from 'three';
import { patchHorizonFog } from '../../engine/horizon-fog';
import type { Point, Polygon } from '../geodata';
import type { TerrainData } from '../load-terrain';
import { terrainColor } from '../terrain-palette';
import { roadWidth } from '../terrain-roads';
import windUrl from './fluffy-wind.webp';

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
  const bladeT: number[] = [];
  const index: number[] = [];
  const blades = 21;
  for (let blade = 0; blade < blades; blade++) {
    const scatter = blade * 2.39996;
    const angle = scatter + hashCell(blade, 13) * 2.2;
    const reach = 0.30 * Math.sqrt((blade + 0.4) / blades);
    const ox = Math.cos(scatter) * reach;
    const oz = Math.sin(scatter) * reach;
    const width = 0.013 + hashCell(blade, 3) * 0.012;
    const height = 0.105 + hashCell(blade, 6) * 0.135;
    const lean = 0.036 + hashCell(blade, 9) * 0.105;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const first = positions.length / 3;
    const shadeVar = 0.90 + hashCell(blade, 17) * 0.22;
    for (const [level, taper] of [[0, 1.0], [0.54, 0.64]] as const) {
      const centerX = ox - sin * lean * level ** 2;
      const centerZ = oz + cos * lean * level ** 2;
      const nx = -sin * (0.28 + 0.40 * level);
      const ny = 0.92;
      const nz = cos * (0.28 + 0.40 * level);
      const inv = 1 / Math.hypot(nx, ny, nz);
      for (const side of [-1, 1]) {
        positions.push(centerX + cos * width * taper * side, height * level, centerZ + sin * width * taper * side);
        normals.push(nx * inv, ny * inv, nz * inv);
        colors.push(
          (0.56 + level * 0.52) * shadeVar,
          (0.56 + level * 0.52) * shadeVar,
          (0.52 + level * 0.46) * shadeVar,
        );
        bladeT.push(level);
      }
    }
    const nx = -sin * 0.65, ny = 0.76, nz = cos * 0.65;
    const inv = 1 / Math.hypot(nx, ny, nz);
    positions.push(ox - sin * lean, height, oz + cos * lean);
    normals.push(nx * inv, ny * inv, nz * inv);
    colors.push(1.08 * shadeVar, 1.06 * shadeVar, 0.94 * shadeVar);
    bladeT.push(1.0);
    index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2, first + 2, first + 3, first + 4);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('bladeT', new Float32BufferAttribute(bladeT, 1));
  geometry.setIndex(index);
  return geometry;
}

function buildLawnMask(data: TerrainData, clearings: readonly Point[], hardscape: readonly Polygon[]) {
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
  for (const shape of hardscape) blockPolygon(shape, 0.55);
  for (const p of data.roadsPaths.pond) blockPolygon(p, 1.8);
  for (const field of Object.values(data.zones.athleticFields ?? {})) blockPolygon(field, 1.1);
  const dt = data.zones.discoveryZones?.find(z => z.id === 'downtown-strip');
  if (dt) blockPolygon(dt.polygon, 8);
  for (const r of data.roadsPaths.roads) {
    const extra = r.kind === 'pedestrian' ? 4.2 : 1.0;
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

const STEP = 0.46;
const UPDATE_CELLS = 4;
const MAX_RADIUS = 45;
const MAX_TUFTS = 24_000;

function grassOffsets() {
  const max = Math.ceil(MAX_RADIUS / STEP);
  const offsets: { x: number; z: number; distanceSq: number }[] = [];
  for (let z = -max; z <= max; z++) for (let x = -max; x <= max; x++) {
    const distanceSq = (x * x + z * z) * STEP * STEP;
    if (distanceSq <= MAX_RADIUS ** 2) offsets.push({ x, z, distanceSq });
  }
  return offsets.sort((a, b) => a.distanceSq - b.distanceSq);
}

/** Instanced fine blades complement the continuous grass material near the player. */
export function createGrassTufts(
  data: TerrainData,
  ground: (x: number, z: number) => number,
  clearings: readonly Point[] = [],
  timeUniform: { value: number },
  hardscape: readonly Polygon[],
) {
  const isLawn = buildLawnMask(data, clearings, hardscape);
  const offsets = grassOffsets();
  const focus = { value: new Vector3() };
  const wind = new TextureLoader().load(windUrl);
  wind.wrapS = wind.wrapT = RepeatWrapping;
  const fadeRange = { value: new Vector3(26, 40, 0) };
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTuftTime = timeUniform;
    shader.uniforms.uTuftFocus = focus;
    shader.uniforms.uTuftWind = { value: wind };
    shader.uniforms.uTuftFade = fadeRange;
    shader.vertexShader =
      'attribute float bladeT; varying float vBladeT; uniform float uTuftTime; uniform vec3 uTuftFocus, uTuftFade; uniform sampler2D uTuftWind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBladeT = bladeT;
        vec2 tuftSite = instanceMatrix[3].xz;
        float tuftDist = length(tuftSite - uTuftFocus.xz);
        float tuftFade = 1.0 - smoothstep(uTuftFade.x, uTuftFade.y, tuftDist);
        float outerFill = 1.0 + 0.28 * smoothstep(10.0, 32.0, tuftDist);
        transformed.xz *= outerFill * tuftFade;
        transformed.y *= tuftFade;
        // FluffyGrass uses world-space noise to offset the phase of a travelling gust.
        vec2 windDirection = normalize(vec2(1.0, 0.65));
        vec2 windUV = (100.0 - tuftSite) / 100.0;
        vec4 noise = texture2D(uTuftWind, windUV + vec2(uTuftTime * .0016));
        float gust = sin(44.0 * dot(windDirection, windUV) + noise.g * 5.8 + uTuftTime * 1.45);
        float flutter = sin(uTuftTime * 3.1 + tuftSite.x * 1.3 + tuftSite.y * 0.9) * 0.25;
        vec2 localWind = vec2(dot(windDirection, normalize(instanceMatrix[0].xz)),
                              dot(windDirection, normalize(instanceMatrix[2].xz)));
        float bend = bladeT * bladeT;
        transformed.xz += localWind * (gust * .058 + .024 + flutter * .025) * bend * tuftFade;
        transformed.y *= mix(.72, 1.18, noise.r);
      `,
      );
    shader.fragmentShader =
      'varying float vBladeT;\n' +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_begin>',
          `vec3 normal = normalize(vNormal);
           vec3 nonPerturbedNormal = normal;`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            vec3 sun = normalize(mat3(viewMatrix) * uSunDir);
            vec3 eye = normalize(vViewPosition);
            float forward = pow(max(dot(eye, -sun), 0.0), 2.4);
            float graze = pow(1.0 - max(dot(normal, eye), 0.0), 2.0);
            float litMask = clamp(umassLuma(reflectedLight.directDiffuse) / max(0.02, umassLuma(diffuseColor.rgb)), 0.14, 1.0);
            vec3 sss = diffuseColor.rgb * vec3(1.24, 1.16, 0.74) * (0.28 * forward + 0.10 * graze) * vBladeT * litMask;
            vec3 spec = uSunTint * pow(max(dot(normal, normalize(sun + eye)), 0.0), 18.0) * 0.065 * vBladeT * litMask;
            reflectedLight.directDiffuse += (sss + spec) * (1.0 - 0.92 * uNight);
          }`,
        );
  };
  material.customProgramCacheKey = () => 'grass-tufts-v2';
  patchHorizonFog(material);

  const geometry = createTuftGeometry();
  const mesh = new InstancedMesh(geometry, material, MAX_TUFTS);
  mesh.name = 'FluffyGrass autumn blades';
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.count = 0;

  const pose = new Object3D();
  const color = new Color();
  const accent = new Color('#bfb67a');
  let lastCx = NaN, lastCz = NaN, radius = 40, density = 0.86;

  function populate(cx: number, cz: number) {
    let count = 0;
    const radiusSq = radius * radius;
    for (const offset of offsets) {
      if (offset.distanceSq > radiusSq || count >= MAX_TUFTS) break;
      const gx = cx + offset.x, gz = cz + offset.z;
      const patch = Math.sin(gx * 0.113 + gz * 0.081) * Math.cos(gx * 0.149 - gz * 0.097);
      const near = Math.max(0, 1 - offset.distanceSq / radiusSq);
      if (hashCell(gx, gz, 1) > density * (0.64 + 0.50 * near + patch * 0.18)) continue;
      const x = (gx + (hashCell(gx, gz, 2) - 0.5) * 0.96) * STEP;
      const z = (gz + (hashCell(gx, gz, 3) - 0.5) * 0.96) * STEP;
      if (!isLawn(x, z)) continue;
      const gy = ground(x, z);
      const nx = (ground(x + 1, z) - ground(x - 1, z)) * 0.5;
      const nz = (ground(x, z + 1) - ground(x, z - 1)) * 0.5;
      const yaw = hashCell(gx, gz, 4) * Math.PI * 2;
      const size = 0.94 + hashCell(gx, gz, 5) * 0.36;
      const height = (0.72 + hashCell(gx, gz, 7) ** 2 * 0.72) * (0.94 + patch * 0.16);
      pose.position.set(x, gy - 0.025, z);
      pose.rotation.set(0, yaw, 0);
      pose.scale.set(size, height, size);
      pose.updateMatrix();
      mesh.setMatrixAt(count, pose.matrix);
      terrainColor(color, x, z, nx, nz, 0);
      color.lerp(accent, hashCell(gx, gz, 6) ** 2 * (0.20 + Math.max(0, patch) * 0.14));
      mesh.setColorAt(count, color);
      count++;
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  return {
    mesh,
    setDetail(scale: number) {
      const nextRadius = scale <= .45 ? 0 : Math.min(MAX_RADIUS, Math.round(16 + 24 * scale));
      if (nextRadius === radius) return;
      radius = nextRadius;
      density = Math.min(1, 0.45 + scale * 0.48);
      fadeRange.value.set(radius * 0.66, radius - 0.85, 0);
      lastCx = NaN;
    },
    update(target: Vector3, cameraPosition?: Vector3) {
      focus.value.copy(target);
      mesh.visible = radius > 0 && (!cameraPosition || cameraPosition.y - target.y <= 45);
      if (!mesh.visible) return;
      const cx = Math.round(target.x / (STEP * UPDATE_CELLS)) * UPDATE_CELLS;
      const cz = Math.round(target.z / (STEP * UPDATE_CELLS)) * UPDATE_CELLS;
      if (cx !== lastCx || cz !== lastCz) {
        lastCx = cx;
        lastCz = cz;
        populate(cx, cz);
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      wind.dispose();
      mesh.dispose();
    },
  };
}
