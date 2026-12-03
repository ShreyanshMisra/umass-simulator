import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HORIZON_FOG_UNIFORMS, patchHorizonFog } from '../engine/horizon-fog';
import type { Point, Polygon } from './geodata';
import type { TerrainData } from './load-terrain';

function mergeColored(parts: [BufferGeometry, number, number, number, string, number?][]): BufferGeometry {
  const out = parts.map(([raw, x, y, z, hex, glow = 0]) => {
    const g = raw.toNonIndexed();
    raw.dispose();
    g.translate(x, y, z);
    const c = new Color(hex);
    const n = g.getAttribute('position').count;
    const cols = new Float32Array(n * 3);
    const glows = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
      glows[i] = glow;
    }
    g.setAttribute('color', new Float32BufferAttribute(cols, 3));
    g.setAttribute('propGlow', new Float32BufferAttribute(glows, 1));
    return g;
  });
  const merged = mergeGeometries(out) as BufferGeometry;
  out.forEach(g => g.dispose());
  return merged;
}

function pointInPoly(x: number, z: number, poly: Polygon): boolean {
  let hit = false;
  for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
      if ((zi > z) !== (zj > z) && x < xi + ((xj - xi) * (z - zi)) / (zj - zi)) hit = !hit;
    }
  }
  return hit;
}

function createLampGeometry(): BufferGeometry {
  return mergeColored([
    [new CylinderGeometry(0.14, 0.19, 0.45, 7), 0, 0.22, 0, '#22252a'],
    [new CylinderGeometry(0.06, 0.11, 3.6, 7), 0, 2.2, 0, '#292d33'],
    [new CylinderGeometry(0.18, 0.08, 0.14, 6), 0, 4.02, 0, '#22252a'],
    [new SphereGeometry(0.20, 8, 6), 0, 4.24, 0, '#fff2cf', 1],
    [new CylinderGeometry(0.05, 0.20, 0.14, 6), 0, 4.44, 0, '#22252a'],
    // Crossbar arms + opposing UMass maroon & white hanging street banners (around-campus/01)
    [new BoxGeometry(1.16, 0.035, 0.04), 0, 3.46, 0, '#22252a'],
    [new BoxGeometry(1.16, 0.035, 0.04), 0, 2.58, 0, '#22252a'],
    [new BoxGeometry(0.42, 0.86, 0.02), -0.34, 3.02, 0, '#f4f1ea'],
    [new BoxGeometry(0.42, 0.86, 0.02), 0.34, 3.02, 0, '#861c20'],
  ]);
}

function createBusGeometry(): BufferGeometry {
  return mergeColored([
    // PVTA 40ft standard transit coach: white body, UMass maroon skirt, navy stripe, tinted windows, front bike rack
    [new BoxGeometry(2.55, 1.35, 11.4), 0, 1.95, 0, '#f3f2ed'],
    [new BoxGeometry(2.57, 0.72, 11.42), 0, 0.92, 0, '#8a1c22'],
    [new BoxGeometry(2.58, 0.26, 11.44), 0, 1.36, 0, '#1f3c7c'],
    [new BoxGeometry(2.59, 0.95, 9.6), 0, 2.02, -0.35, '#202d38'],
    [new BoxGeometry(2.42, 1.05, 0.12), 0, 1.95, 5.72, '#1d2b36'],
    [new BoxGeometry(1.9, 0.26, 0.14), 0, 2.75, 5.72, '#ffae34', 0.85],
    [new BoxGeometry(1.8, 0.24, 3.4), 0, 2.74, -0.5, '#d6d4cc'],
    [new BoxGeometry(1.7, 0.35, 0.45), 0, 0.75, 5.95, '#9ea4ac'],
    [new CylinderGeometry(0.5, 0.5, 2.66, 10), 0, 0.5, 3.3, '#22252a'],
    [new CylinderGeometry(0.5, 0.5, 2.66, 10), 0, 0.5, -3.5, '#22252a'],
  ]);
}

function createBenchGeometry(): BufferGeometry {
  return mergeColored([
    [new BoxGeometry(1.65, 0.06, 0.44), 0, 0.44, 0, '#8a5938'],
    [new BoxGeometry(1.65, 0.36, 0.06), 0, 0.72, -0.20, '#8a5938'],
    [new BoxGeometry(0.07, 0.44, 0.42), -0.68, 0.22, 0, '#27292c'],
    [new BoxGeometry(0.07, 0.44, 0.42), 0.68, 0.22, 0, '#27292c'],
    [new BoxGeometry(0.07, 0.38, 0.07), -0.68, 0.65, -0.20, '#27292c'],
    [new BoxGeometry(0.07, 0.38, 0.07), 0.68, 0.65, -0.20, '#27292c'],
  ]);
}

function createBikeRackGeometry(): BufferGeometry {
  const parts: [BufferGeometry, number, number, number, string][] = [
    [new BoxGeometry(2.1, 0.04, 0.54), 0, 0.02, 0, '#3a3d42'],
  ];
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.45;
    parts.push(
      [new CylinderGeometry(0.025, 0.025, 0.74, 6), x, 0.39, -0.20, '#5c6168'],
      [new CylinderGeometry(0.025, 0.025, 0.74, 6), x, 0.39, 0.20, '#5c6168'],
      [new BoxGeometry(0.05, 0.05, 0.44), x, 0.76, 0, '#5c6168'],
    );
  }
  return mergeColored(parts);
}

/**
 * 3 cheap InstancedMesh street props across Campus Pond, Downtown Amherst & major plazas:
 * heritage lampposts (glow at sunset/night), benches, and bike racks.
 */
export function createStreetProps(data: TerrainData, ground: (x: number, z: number) => number) {
  const group = new Group();
  group.name = 'Street props';

  const obstacles = [...data.buildings, ...data.zones.landmarkFootprints].map(b => b.polygon).concat(data.roadsPaths.pond);
  const isClear = (x: number, z: number) => !obstacles.some(poly => pointInPoly(x, z, poly));

  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.uNightGlow = HORIZON_FOG_UNIFORMS.uNight;
    shader.vertexShader = 'attribute float propGlow; varying float vPropGlow;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vPropGlow = propGlow;');
    shader.fragmentShader = 'varying float vPropGlow; uniform float uNightGlow;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.78, 0.42) * vPropGlow * (0.12 + uNightGlow * 2.2);');
  };
  material.customProgramCacheKey = () => 'street-props';
  patchHorizonFog(material);

  const lampPos: [number, number, number][] = [];
  const used: Point[] = [];
  const freeSlot = (x: number, z: number, minDist = 18) =>
    isClear(x, z) && used.every(([ux, uz]) => (ux - x) ** 2 + (uz - z) ** 2 > minDist * minDist);

  // Lampposts along Downtown N. Pleasant St & Pond/core walks.
  for (const road of data.roadsPaths.roads) {
    const isDowntown = road.points.some(([x, z]) => x > 495 && x < 645 && z > 895 && z < 1445);
    const isMainWalk = (road.kind === 'footway' || road.kind === 'pedestrian') &&
      road.points.some(([x, z]) => x > -150 && x < 120 && z > -360 && z < 260);
    if (isDowntown && /^(primary|secondary|tertiary)/.test(road.kind)) {
      for (let i = 1; i < road.points.length; i += 4) {
        const [ax, az] = road.points[i - 1]!, [bx, bz] = road.points[i]!;
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const nx = -(bz - az), nz = bx - ax;
        const len = Math.hypot(nx, nz) || 1;
        for (const side of [-1, 1]) {
          const lx = mx + (nx / len) * 6.2 * side, lz = mz + (nz / len) * 6.2 * side;
          if (freeSlot(lx, lz, 26)) {
            used.push([lx, lz]);
            lampPos.push([lx, lz, 0]);
          }
        }
      }
    } else if (isMainWalk && road.points.length >= 2) {
      const [ax, az] = road.points[0]!, [bx, bz] = road.points[road.points.length - 1]!;
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const lx = ax - ((bz - az) / len) * 2.1, lz = az + ((bx - ax) / len) * 2.1;
      if (freeSlot(lx, lz, 28) && lampPos.length < 96) {
        used.push([lx, lz]);
        lampPos.push([lx, lz, Math.atan2(bx - ax, bz - az)]);
      }
    }
  }

  const benchPos: [number, number, number][] = [
    [-8, -18, 0.9], [-20, -68, 1.3], [36, -54, -1.8], [26, -155, -2.1],
    [-84, -45, 1.5], [-68, -125, 1.4], [-38, -245, 0.3], [58, 195, -1.3],
    [76, 265, -1.3], [-218, 545, 0.5], [-298, 95, 0.7], [552, 958, 0.0],
    [568, 1295, 1.57], [568, 1345, 1.57],
  ].filter(([x, z]) => isClear(x!, z!)) as [number, number, number][];

  const rackPos: [number, number, number][] = [
    [-70, -142, 1.6], [-42, -230, 0.3], [-10, -292, 1.85], [30, 102, 0.3],
    [-89, -28, 1.8], [-231, 517, 0.4], [-482, -82, 1.5], [-302, 82, 0.5],
    [120, -684, 2.0], [472, -55, -1.1], [612, -360, -0.6],
  ].filter(([x, z]) => isClear(x!, z!)) as [number, number, number][];

  const pose = new Object3D();
  function buildBatch(name: string, geometry: BufferGeometry, items: [number, number, number][], lift = 0, castShadow = true) {
    const mesh = new InstancedMesh(geometry, material, Math.max(1, items.length));
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    items.forEach(([x, z, yaw], i) => {
      pose.position.set(x, ground(x, z) + lift, z);
      pose.rotation.set(0, yaw, 0);
      pose.scale.setScalar(1);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    });
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    return mesh;
  }

  const busPos: [number, number, number][] = [
    [118, 334, -1.87], [608, 822, -0.05], [557, 1198, 0.02], [-470, -74, -2.84], [-110, 405, 1.52],
  ].filter(([x, z]) => isClear(x!, z!)) as [number, number, number][];

  const meshes = [
    buildBatch('Campus lampposts', createLampGeometry(), lampPos, 0, true),
    buildBatch('Campus benches', createBenchGeometry(), benchPos, 0, true),
    buildBatch('Bike racks', createBikeRackGeometry(), rackPos, 0, true),
    buildBatch('PVTA transit buses', createBusGeometry(), busPos, 0, true),
  ];

  return {
    group,
    update(cameraPosition: Vector3, detailScale = 1) {
      const show = cameraPosition.y <= 115 && detailScale >= 0.45;
      group.visible = show;
    },
    dispose() {
      meshes.forEach(m => { m.geometry.dispose(); m.dispose(); });
      material.dispose();
      group.clear();
    },
  };
}
