import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AudioSystem } from '../audio';
import { patchHorizonFog } from '../engine/horizon-fog';
import { SpatialHash } from '../player/collision';
import type { Point } from './geodata';
import type { TerrainData } from './load-terrain';

/**
 * Territorial low-poly Canada geese along the Campus Pond banks (Phase 7).
 * Seven geese patrol the shoreline and honk/waddle-chase if the player gets too close.
 * Uses 2 InstancedMeshes (bodies + flapping wings) and distance-culls past 260 m.
 */

const GOOSE_SPOTS: Point[] = [
  [-8, -32],
  [24, -46],
  [35, -88],
  [28, -142],
  [-12, -182],
  [-24, -120],
  [6, -24],
];

type GooseState = 'patrol' | 'alert' | 'chase' | 'return';

interface Goose {
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  heading: number;
  targetX: number;
  targetZ: number;
  wait: number;
  waddle: number;
  flap: number;
  honkCooldown: number;
  state: GooseState;
}

function coloredBox(w: number, h: number, d: number, x: number, y: number, z: number, hex: string, rx = 0): BufferGeometry {
  const g = new BoxGeometry(w, h, d).toNonIndexed();
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  const { r, g: gr, b } = new Color(hex);
  const count = g.getAttribute('position').count;
  g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, gr, b]).flat(), 3));
  return g;
}

function createGooseBodyGeometry(): BufferGeometry {
  // Local frame: +Y up, -Z forward (matches avatar/player convention).
  const parts: BufferGeometry[] = [
    // Plump brownish-grey body + pale buff breast
    coloredBox(0.30, 0.24, 0.48, 0, 0.30, 0.02, '#6d5c4c'),
    coloredBox(0.27, 0.16, 0.18, 0, 0.28, -0.17, '#d4cab6'),
    // Tail & white undertail rump
    coloredBox(0.18, 0.10, 0.18, 0, 0.33, 0.29, '#222225', 0.25),
    coloredBox(0.17, 0.08, 0.10, 0, 0.24, 0.26, '#f4f0e6'),
    // Long black neck + head + white cheek chinstrap + black bill
    coloredBox(0.095, 0.34, 0.095, 0, 0.52, -0.21, '#1a1b1e', 0.18),
    coloredBox(0.125, 0.12, 0.16, 0, 0.70, -0.25, '#1a1b1e'),
    coloredBox(0.132, 0.055, 0.06, 0, 0.675, -0.24, '#f4f0e6'),
    coloredBox(0.065, 0.045, 0.11, 0, 0.68, -0.36, '#232325'),
    // Orange legs & webbed feet
    coloredBox(0.035, 0.18, 0.035, -0.075, 0.11, 0.02, '#d87a2c'),
    coloredBox(0.035, 0.18, 0.035, 0.075, 0.11, 0.02, '#d87a2c'),
    coloredBox(0.09, 0.02, 0.12, -0.075, 0.01, -0.01, '#d87a2c'),
    coloredBox(0.09, 0.02, 0.12, 0.075, 0.01, -0.01, '#d87a2c'),
  ];
  const merged = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function createWingGeometry(): BufferGeometry {
  // Pivot at shoulder (0, 0, 0), extending along +X (scaled -1 in X for left wing).
  const wing = coloredBox(0.32, 0.045, 0.30, 0.16, 0, 0.05, '#594b3d');
  const tip = coloredBox(0.14, 0.035, 0.22, 0.36, 0, 0.09, '#232325');
  const merged = mergeGeometries([wing, tip])!;
  wing.dispose();
  tip.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function clearBankSpot(obstacles: SpatialHash, x: number, z: number): Point | undefined {
  for (let r = 0; r <= 24; r += 1.5) {
    const n = Math.max(1, Math.round((2 * Math.PI * r) / 1.5));
    for (let i = 0; i < n; i++) {
      const px = x + r * Math.cos((i / n) * Math.PI * 2);
      const pz = z + r * Math.sin((i / n) * Math.PI * 2);
      if (obstacles.canStand(px, pz, 0.6)) return [px, pz];
    }
  }
  return undefined;
}

export function createPondGeese(
  data: TerrainData,
  ground: (x: number, z: number) => number,
  audio: AudioSystem,
) {
  const obstacles = new SpatialHash(
    [...data.buildings, ...data.zones.landmarkFootprints]
      .map(b => b.polygon)
      .concat(data.roadsPaths.pond),
  );
  const geese: Goose[] = [];
  for (const [i, [gx, gz]] of GOOSE_SPOTS.entries()) {
    const spot = clearBankSpot(obstacles, gx, gz);
    if (!spot) continue;
    const [x, z] = spot;
    geese.push({
      homeX: x,
      homeZ: z,
      x,
      z,
      heading: i * 1.1,
      targetX: x,
      targetZ: z,
      wait: 0.4 + i * 0.35,
      waddle: i * 0.9,
      flap: 0,
      honkCooldown: 0,
      state: 'patrol',
    });
  }

  const material = patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }), { rough: 0.9 });
  const bodyGeo = createGooseBodyGeometry();
  const wingGeo = createWingGeometry();
  const bodies = new InstancedMesh(bodyGeo, material, Math.max(1, geese.length));
  const wings = new InstancedMesh(wingGeo, material, Math.max(1, geese.length * 2));
  bodies.name = 'Campus Pond geese';
  wings.name = 'Campus Pond goose wings';
  bodies.castShadow = bodies.receiveShadow = true;
  wings.castShadow = wings.receiveShadow = true;
  bodies.frustumCulled = wings.frustumCulled = false;
  bodies.count = geese.length;
  wings.count = geese.length * 2;

  const group = new Group();
  group.name = 'Campus Pond geese flock';
  group.add(bodies, wings);

  const bodyPose = new Object3D();
  const wingPose = new Object3D();
  let seed = 42;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);

  function syncMeshes(seconds: number) {
    geese.forEach((g, i) => {
      const y = ground(g.x, g.z);
      const chasing = g.state === 'chase';
      const roll = Math.sin(g.waddle) * (chasing ? 0.22 : 0.10);
      const pitch = chasing ? -0.18 + Math.sin(g.waddle * 2) * 0.06 : Math.sin(seconds * 1.6 + i) * 0.03;
      bodyPose.position.set(g.x, y, g.z);
      bodyPose.rotation.set(pitch, -g.heading, roll, 'YXZ');
      bodyPose.scale.setScalar(1);
      bodyPose.updateMatrix();
      bodies.setMatrixAt(i, bodyPose.matrix);

      // Left & right wings attached to body shoulders.
      const flapAngle = chasing ? 0.45 + Math.sin(g.flap) * 0.55 : -1.25;
      for (const side of [-1, 1] as const) {
        wingPose.position.set(side * 0.13, 0.36, -0.02);
        wingPose.rotation.set(0.15, 0, side * flapAngle);
        wingPose.scale.set(side, 1, 1);
        wingPose.updateMatrix();
        wingPose.matrix.premultiply(bodyPose.matrix);
        wings.setMatrixAt(i * 2 + (side < 0 ? 0 : 1), wingPose.matrix);
      }
    });
    bodies.instanceMatrix.needsUpdate = true;
    wings.instanceMatrix.needsUpdate = true;
  }
  syncMeshes(0);

  function cull(cameraPos: Vector3) {
    const camDx = cameraPos.x - 5, camDz = cameraPos.z + 90;
    const visible = camDx * camDx + camDz * camDz <= 260 * 260;
    bodies.visible = wings.visible = visible;
    return visible;
  }

  function update(dt: number, seconds: number, playerPos: Vector3, cameraPos: Vector3, playerActive: boolean) {
    // Distance cull the entire flock when far from Campus Pond.
    const visible = cull(cameraPos);
    if (!visible || !geese.length) return;

    for (const g of geese) {
      g.honkCooldown = Math.max(0, g.honkCooldown - dt);
      const dxP = playerPos.x - g.x, dzP = playerPos.z - g.z;
      const distPlayer = Math.hypot(dxP, dzP);
      const distHome = Math.hypot(g.x - g.homeX, g.z - g.homeZ);

      if (!playerActive) {
        if (g.state === 'chase' || g.state === 'alert') g.state = 'return';
      } else if (g.state === 'chase') {
        if (distHome > 22 || distPlayer > 15) {
          g.state = 'return';
          if (g.honkCooldown === 0) {
            audio.playGooseHonk(distPlayer);
            g.honkCooldown = 1.6;
          }
        }
      } else if (distPlayer < 7.0 && distHome < 18) {
        g.state = 'chase';
        if (g.honkCooldown === 0) {
          audio.playGooseHonk(distPlayer);
          g.honkCooldown = 1.15 + rand() * 0.5;
        }
      } else if (distPlayer < 10.5 && g.state === 'patrol') {
        g.state = 'alert';
      } else if (g.state === 'alert' && distPlayer > 12) {
        g.state = 'patrol';
      }

      let moveSpeed = 0;
      let goalX = g.x, goalZ = g.z;

      if (g.state === 'chase') {
        if (g.honkCooldown === 0) {
          audio.playGooseHonk(distPlayer);
          g.honkCooldown = 1.15 + rand() * 0.6;
        }
        // Circle at ~1.35 m around the player's heels instead of clipping through them.
        if (distPlayer > 1.35) {
          goalX = playerPos.x;
          goalZ = playerPos.z;
          moveSpeed = 3.7;
        } else {
          goalX = playerPos.x;
          goalZ = playerPos.z;
          moveSpeed = 1.1;
        }
        g.flap += dt * 18;
      } else if (g.state === 'alert') {
        goalX = playerPos.x;
        goalZ = playerPos.z;
      } else if (g.state === 'return') {
        goalX = g.homeX;
        goalZ = g.homeZ;
        moveSpeed = 1.65;
        if (distHome < 1.2) g.state = 'patrol';
      } else {
        g.wait -= dt;
        const toTarget = Math.hypot(g.targetX - g.x, g.targetZ - g.z);
        if (g.wait <= 0 && toTarget < 0.6) {
          const angle = rand() * Math.PI * 2;
          const rad = 2 + rand() * 4.5;
          const cx = g.homeX + Math.cos(angle) * rad;
          const cz = g.homeZ + Math.sin(angle) * rad;
          if (obstacles.canStand(cx, cz, 0.55)) {
            g.targetX = cx;
            g.targetZ = cz;
          }
          g.wait = 1.2 + rand() * 2.5;
        } else if (toTarget >= 0.6) {
          goalX = g.targetX;
          goalZ = g.targetZ;
          moveSpeed = 0.95;
        }
      }

      const gx = goalX - g.x, gz = goalZ - g.z;
      const gDist = Math.hypot(gx, gz);
      if (gDist > 0.05) {
        const wantHeading = Math.atan2(gx, -gz);
        const diff = Math.atan2(Math.sin(wantHeading - g.heading), Math.cos(wantHeading - g.heading));
        g.heading += diff * (1 - Math.exp(-(g.state === 'chase' ? 11 : 6) * dt));
      }

      if (moveSpeed > 0 && gDist > 0.05) {
        const step = Math.min(moveSpeed * dt, gDist);
        const nx = g.x + (gx / gDist) * step;
        const nz = g.z + (gz / gDist) * step;
        const [mx, mz] = obstacles.move(g.x, g.z, nx - g.x, nz - g.z, 0.42);
        const moved = Math.hypot(mx - g.x, mz - g.z);
        g.x = mx;
        g.z = mz;
        g.waddle += moved * (g.state === 'chase' ? 7.5 : 5.5);
      }
    }
    syncMeshes(seconds);
  }

  return {
    group,
    count: geese.length,
    cull,
    update,
    dispose() {
      bodyGeo.dispose();
      wingGeo.dispose();
      material.dispose();
      bodies.dispose();
      wings.dispose();
      group.clear();
    },
  };
}
