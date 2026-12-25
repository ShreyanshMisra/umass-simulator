import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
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

function carGeometry(style: number, distant = false) {
  const length = [4.35, 4.55, 3.85][style]!;
  const roof = [0.68, 0.88, 0.76][style]!;
  const cabin = new BoxGeometry(1.76, roof, length * (style === 1 ? 0.74 : 0.58));
  const vertices = cabin.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) if (vertices.getY(i) > 0) {
    vertices.setX(i, vertices.getX(i) * 0.88);
    vertices.setZ(i, vertices.getZ(i) * (style === 1 ? 0.86 : 0.72));
  }
  cabin.computeVertexNormals();
  const parts: Parameters<typeof mergeColored>[0] = [
    [new BoxGeometry(1.87, 0.68, length), 0, 0.60, 0, '#ffffff'],
    [cabin, 0, 0.93 + roof / 2, 0.10, '#50616b'],
  ];
  if (distant) {
    // The distant fleet includes the solar lots. Tint the existing cabin top
    // instead of instancing a third box for a seven-centimetre roof cap.
    const car = mergeColored(parts);
    const p = car.getAttribute('position'), color = car.getAttribute('color');
    for (let i=0; i<p.count; i+=3) {
      if (Math.min(p.getY(i),p.getY(i+1),p.getY(i+2)) > 1.5)
        for (let k=i;k<i+3;k++) color.setXYZ(k,0.91,0.91,0.91);
    }
    return car;
  }
  parts.push([new BoxGeometry(1.54, 0.07, length * (style === 1 ? 0.64 : 0.42)), 0, 0.94 + roof, 0.10, '#f5f5f5']);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) parts.push([
      new CylinderGeometry(0.34, 0.34, 0.20, 8).rotateZ(Math.PI / 2),
      side * 0.87, 0.34, end * length * 0.30, '#202024',
    ]);
    parts.push([new BoxGeometry(0.42, 0.18, 0.04), side * 0.66, 0.73, -length / 2, '#ffffdc'],
      [new BoxGeometry(0.38, 0.16, 0.04), side * 0.68, 0.74, length / 2, '#df302d']);
  }
  return mergeColored(parts);
}

function lawnChairGeometry() {
  const parts: Parameters<typeof mergeColored>[0] = [];
  for (let i = -2; i <= 2; i++) {
    parts.push([new BoxGeometry(0.12, 0.065, 0.59), i * 0.13, 0.43, 0.01, '#b52b36'],
      [new BoxGeometry(0.12, 0.68 - Math.abs(i)*0.045, 0.065).rotateX(-0.21),
        i * 0.13, 0.74, -0.34, '#c63240']);
  }
  for (const side of [-1, 1]) {
    parts.push([new BoxGeometry(0.13, 0.065, 0.67), side * 0.38, 0.63, -0.01, '#d23c48']);
    for (const end of [-1, 1]) parts.push([new BoxGeometry(0.075, 0.62, 0.075), side*0.35, 0.31, end*0.21, '#8d2530']);
  }
  return mergeColored(parts);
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

function createSkateRackGeometry(): BufferGeometry {
  const parts: [BufferGeometry, number, number, number, string][] = [
    [new BoxGeometry(1.45, 0.05, 0.46), 0, 0.025, 0, '#5d4329'],
    [new BoxGeometry(1.42, 0.06, 0.08), 0, 0.62, -0.14, '#881c1c'],
  ];
  for (const side of [-1, 1]) {
    parts.push(
      [new BoxGeometry(0.06, 0.66, 0.06).rotateX(0.18), side * 0.66, 0.33, -0.06, '#755636'],
      [new BoxGeometry(0.06, 0.44, 0.06).rotateX(-0.22), side * 0.66, 0.22, 0.14, '#755636'],
    );
  }
  // Three maple + UMass-maroon cruiser skateboards resting in the wooden slots.
  for (const [i, color] of [[-0.42, '#881c1c'], [0, '#c8a36f'], [0.42, '#2d5178']] as const) {
    parts.push(
      [new BoxGeometry(0.20, 0.74, 0.025).rotateX(-0.28), i, 0.42, 0.02, color],
      [new BoxGeometry(0.16, 0.04, 0.05).rotateX(-0.28), i, 0.26, 0.08, '#26292e'],
      [new BoxGeometry(0.16, 0.04, 0.05).rotateX(-0.28), i, 0.56, -0.02, '#26292e'],
    );
  }
  return mergeColored(parts);
}

/**
 * 4 cheap InstancedMesh street props across Campus Pond, Downtown Amherst & major plazas:
 * heritage lampposts (glow at sunset/night), benches, bike racks, and skateboard racks.
 */
export function createStreetProps(data: TerrainData, ground: (x: number, z: number) => number) {
  const group = new Group();
  group.name = 'Street props';

  const obstacles = [...data.buildings, ...data.zones.landmarkFootprints].map(b => b.polygon).concat(data.roadsPaths.pond);
  const bounds = obstacles.map(poly => {
    const xs = poly[0]!.map(p => p[0]), zs = poly[0]!.map(p => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const;
  });
  const isClear = (x: number, z: number) => !obstacles.some((poly, i) => {
    const [x0, x1, z0, z1] = bounds[i]!;
    return x >= x0 && x <= x1 && z >= z0 && z <= z1 && pointInPoly(x, z, poly);
  });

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
  patchHorizonFog(material, { rough: 0.56, grain: 0.35 });

  const lampPos: [number, number, number][] = [];
  const used: Point[] = [];
  const freeSlot = (x: number, z: number, minDist = 18) =>
    used.every(([ux, uz]) => (ux - x) ** 2 + (uz - z) ** 2 > minDist * minDist) && isClear(x, z);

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

  const skateRackDefs: { x: number; z: number; yaw: number; spot: string }[] = [
    { x: -70, z: -133, yaw: 1.6, spot: 'Du Bois Plaza' },
    { x: -37.5, z: -58.9, yaw: -0.78, spot: 'Sam Minuteman Plaza' },
    { x: 39, z: 98, yaw: 0.3, spot: 'Fine Arts Center' },
    { x: -222.13, z: 734.06, yaw: 1.63, spot: 'Southwest Concourse' },
    { x: -66.77, z: -594.62, yaw: 1.97, spot: 'Lederle Plaza' },
    { x: 130.5, z: -689.2, yaw: -Math.PI / 2, spot: 'UMass Skate Park' },
  ];
  const skateRackPos = skateRackDefs.map(r => [r.x, r.z, r.yaw] as [number, number, number]);

  const meshes = [
    buildBatch('Campus lampposts', createLampGeometry(), lampPos, 0, true),
    buildBatch('Campus benches', createBenchGeometry(), benchPos, 0, true),
    buildBatch('Bike racks', createBikeRackGeometry(), rackPos, 0, true),
    buildBatch('Skateboard racks', createSkateRackGeometry(), skateRackPos, 0, true),
  ];
  const skateRacks = skateRackDefs.map(r => ({ x: r.x, y: ground(r.x, r.z), z: r.z, spot: r.spot }));
  function nearbySkateRack(x: number, y: number, z: number) {
    return skateRacks.find(r => Math.hypot(r.x - x, r.z - z) < 2.4 && Math.abs(r.y - y) < 1.6);
  }

  // Conversational pairs on Haigis Mall and the open grass bowl at Orchard Hill.
  const chairs: [number, number, number][] = [
    [66, 259, 2.85], [67.65, 258.8, -2.87],
    // Pond banks, facing the water.
    [-70,-71,1.3], [-70,-69,1.7], [62,-68,-1.4], [62,-70,-1.8],
    [-32,2,2.6], [-30,2,2.95],
    // Southwest Beach, in the grass between the courts and the road.
    [-297,662,-1.6], [-297,664,-1.95], [-299,625,-1.05], [-298,627,-1.45],
    // Lawns beside Campus Center.
    [-98,-331,1.9], [-97,-329,2.25], [28,-318,-1.8], [28,-316.4,-2.15],
    [617, -364, -1.1], [616.8, -362.2, -1.85],
  ];
  meshes.push(buildBatch('Campus lawn chairs', lawnChairGeometry(), chairs));
  const seats = [...benchPos.map(([x,z,yaw]) => ({ x,z,yaw, y: ground(x,z)+0.47, name: 'Bench' })),
    ...chairs.map(([x,z,yaw]) => ({ x,z,yaw, y: ground(x,z)+0.46, name: 'Lawn chair' }))];

  const palette = ['#d8d7d0', '#828c93', '#64727c', '#425b72', '#a14c45', '#58675c', '#aca38e', '#464952'];
  const vehicles = (data.zones.parkedCars ?? []).map(([x,z,yaw], i) => {
    const hash = Math.imul(i + 1, 2654435761) >>> 0;
    pose.position.set(x, ground(x,z) + 0.08, z);
    pose.rotation.set(0,yaw,0);
    pose.updateMatrix();
    return { x,z, matrix: pose.matrix.clone(), color: new Color(palette[hash % palette.length]!),
      style: (hash >>> 8) % 3 };
  });
  function carBatch(geometry: BufferGeometry, count: number) {
    const mesh = new InstancedMesh(geometry, material, Math.max(1,count));
    mesh.name = 'Parked cars';
    mesh.count = 0;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }
  const carMeshes = [0,1,2].map(i => carBatch(carGeometry(i), vehicles.filter(v => v.style === i).length));
  const distant = carBatch(carGeometry(0, true), vehicles.length);
  const vehicleObstacles: Polygon[] = vehicles.map(v => {
    const point = new Vector3();
    const half = [4.35,4.55,3.85][v.style]! / 2;
    return [[[-0.94,-half], [0.94,-half], [0.94,half], [-0.94,half]].map(([x,z]): Point => {
      point.set(x!,0,z!).applyMatrix4(v.matrix);
      return [point.x,point.z];
    })];
  });
  function instance(mesh: InstancedMesh, matrix: Matrix4, color: Color) {
    mesh.setColorAt(mesh.count, color);
    mesh.setMatrixAt(mesh.count++, matrix);
  }
  let lastX = Infinity, lastZ = Infinity, lastRadius = -1;
  return {
    group, seats, skateRacks, nearbySkateRack, vehicleObstacles,
    update(cameraPosition: Vector3, detailScale = 1) {
      const overview = cameraPosition.y > 115;
      for (const mesh of meshes) mesh.visible = !overview;
      const radius = overview ? 0 : 145 * detailScale;
      if (radius === lastRadius && Math.hypot(cameraPosition.x-lastX,cameraPosition.z-lastZ) < 20) return;
      lastX = cameraPosition.x; lastZ = cameraPosition.z; lastRadius = radius;
      const batches = [...carMeshes, distant];
      batches.forEach(m => { m.count = 0; });
      for (const v of vehicles) {
        const d2 = (v.x-lastX)**2 + (v.z-lastZ)**2;
        if (!overview && d2 > 540**2) continue;
        instance(d2 < radius**2 ? carMeshes[v.style]! : distant, v.matrix, v.color);
      }
      for (const mesh of batches) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      [...meshes, ...carMeshes, distant].forEach(m => { m.geometry.dispose(); m.dispose(); });
      material.dispose();
      group.clear();
    },
  };
}
