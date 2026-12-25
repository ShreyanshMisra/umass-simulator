import { Color, Float32BufferAttribute, InstancedMesh, MeshLambertMaterial, Object3D, SphereGeometry, TorusGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { LandmarkAnchor } from '../world/geodata';
import { toLocal, toWorld } from '../world/landmarks';
import {
  BASKETBALL_RACK, COURT_HALF_LENGTH, COURT_HALF_WIDTH, COURT_HOOPS, RIM_HEIGHT, RIM_RADIUS,
  THREE_POINT_DISTANCE, basketballDeck,
} from '../world/landmarks/basketball-layout';

const RADIUS = 0.12;
const GRAVITY = 9.81;
const POOL_SIZE = 6;
const RACK_BALLS = 4;
const BALL_LIFETIME = 9;

function createBallGeometry() {
  const sphere = new SphereGeometry(RADIUS, 16, 12);
  const parts = [sphere.toNonIndexed()];
  sphere.dispose();
  for (const axis of ['x', 'y', 'z']) {
    const seam = new TorusGeometry(RADIUS - 0.001, 0.0035, 3, 24);
    if (axis === 'x') seam.rotateX(Math.PI / 2);
    if (axis === 'y') seam.rotateY(Math.PI / 2);
    parts.push(seam.toNonIndexed());
    seam.dispose();
  }
  parts.forEach((part, i) => {
    const { r, g, b } = new Color(i === 0 ? '#d97232' : '#39231a');
    const colors = new Float32Array(part.attributes.position!.count * 3);
    for (let offset = 0; offset < colors.length; offset += 3) colors.set([r, g, b], offset);
    part.setAttribute('color', new Float32BufferAttribute(colors, 3));
  });
  const merged = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return merged;
}

export function createBasketball(
  anchor: LandmarkAnchor,
  ground: (x: number, z: number) => number,
  onBasket: (points: 2 | 3, x: number, y: number, z: number) => void,
) {
  const deck = basketballDeck((x, z) => ground(...toWorld(anchor, [x, z])));
  const rimY = deck + RIM_HEIGHT;
  const rack = toWorld(anchor, [...BASKETBALL_RACK]);
  const mesh = new InstancedMesh(createBallGeometry(), patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }), { rough: 0.72 }), POOL_SIZE + RACK_BALLS);
  mesh.name = 'Southwest basketballs';
  mesh.position.set(anchor.x, 0, anchor.z);
  mesh.rotation.y = anchor.rotY;
  mesh.frustumCulled = false;
  mesh.visible = false;
  const pose = new Object3D();
  const shots = Array.from({ length: POOL_SIZE }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: BALL_LIFETIME, spin: 0,
    resolved: true, launchX: 0, launchZ: 0,
  }));
  let cursor = 0;
  let rackDirty = false;
  let wasVisible = false;
  let lastHolding = false;

  function shoot(x: number, y: number, z: number, yaw: number, charge: number) {
    const [localX, localZ] = toLocal(anchor, [x, z]);
    const hoop = COURT_HOOPS.reduce((nearest, next) =>
      Math.abs(next.rimZ - localZ) < Math.abs(nearest.rimZ - localZ) ? next : nearest);
    const localYaw = yaw + anchor.rotY;
    const aim = Math.atan2(-localX, localZ - hoop.rimZ);
    const delta = Math.atan2(Math.sin(aim - localYaw), Math.cos(aim - localYaw));
    const cone = Math.abs(delta);
    const aid = Math.max(0, Math.min(1, (0.26 - cone) / 0.15));
    const heading = localYaw + delta * aid;
    const dx = Math.sin(heading), dz = -Math.cos(heading);
    const startX = localX + dx * 0.35, startZ = localZ + dz * 0.35;
    const startY = y + 1.95;
    const distance = Math.hypot(startX, startZ - hoop.rimZ);
    const rawRange = 2.8 + 18 * charge;
    // Settle close shots toward the rim. Large power or aim errors retain their trajectory.
    const rangeError = distance - rawRange;
    const rangeAid = Math.max(0, Math.min(1, (3.0 - Math.abs(rangeError)) / 2.1));
    const range = rawRange + rangeError * aid * rangeAid;
    const duration = 1.27 + 0.68 * charge;
    Object.assign(shots[cursor]!, {
      x: startX, y: startY, z: startZ, vx: dx * range / duration, vz: dz * range / duration,
      vy: (rimY - startY) / duration + GRAVITY * duration / 2,
      age: 0, spin: 0, resolved: false,
      launchX: localX, launchZ: localZ,
    });
    rackDirty = true;
    cursor = (cursor + 1) % shots.length;
  }

  function step(ball: (typeof shots)[number], dt: number) {
    const { x, y, z } = ball;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt - GRAVITY * dt * dt / 2;
    ball.z += ball.vz * dt;
    ball.vy -= GRAVITY * dt;
    ball.age += dt;
    ball.spin += dt * Math.hypot(ball.vx, ball.vz) / RADIUS;

    // Sweep through the front or back of the glass so a fast shot cannot tunnel through it.
    for (const { boardZ } of COURT_HOOPS) {
      const sign = Math.sign(ball.vz);
      const plane = boardZ - sign * (0.06 + RADIUS);
      if ((z - plane) * sign >= 0 || (ball.z - plane) * sign < 0 || sign === 0) continue;
      const t = (plane - z) / (ball.z - z);
      const hitX = x + (ball.x - x) * t, hitY = y + (ball.y - y) * t;
      if (Math.abs(hitX) > 0.9 + RADIUS || hitY < deck + 2.9 - RADIUS || hitY > deck + 3.95 + RADIUS) continue;
      ball.z = plane - sign * 0.002;
      ball.vz *= -0.68;
      ball.vx *= 0.85;
      break;
    }

    if (!ball.resolved && y > rimY && ball.y <= rimY) {
      const t = (y - rimY) / (y - ball.y);
      const rimX = x + (ball.x - x) * t, rimZ = z + (ball.z - z) * t;
      for (const hoop of COURT_HOOPS) {
        if (Math.hypot(rimX, rimZ - hoop.rimZ) > RIM_RADIUS - RADIUS + 0.025) continue;
        ball.resolved = true;
        const [worldX, worldZ] = toWorld(anchor, [0, hoop.rimZ]);
        const points = Math.hypot(ball.launchX, ball.launchZ - hoop.rimZ) >= THREE_POINT_DISTANCE ? 3 : 2;
        onBasket(points, worldX, rimY, worldZ);
        break;
      }
    }

    const onDeck = Math.abs(ball.x) <= COURT_HALF_WIDTH && Math.abs(ball.z) <= COURT_HALF_LENGTH;
    const floor = (onDeck ? deck : ground(...toWorld(anchor, [ball.x, ball.z]))) + RADIUS;
    if (ball.y <= floor && ball.vy < 0) {
      ball.resolved = true;
      ball.y = floor;
      ball.vy *= -0.64;
      ball.vx *= 0.77;
      ball.vz *= 0.77;
      if (ball.vy < 0.55) ball.age = BALL_LIFETIME;
    }
  }

  return {
    mesh,
    nearRack(x: number, y: number, z: number) {
      return Math.abs(y - deck) < 1.5 && Math.hypot(x - rack[0], z - rack[1]) < 2.6;
    },
    shoot,
    activeShots: () => shots.filter(shot => shot.age < BALL_LIFETIME),
    update(dt: number, x: number, z: number, holding: boolean) {
      mesh.visible = Math.hypot(x - anchor.x, z - anchor.z) < 125;
      if (mesh.visible !== wasVisible || holding !== lastHolding) rackDirty = true;
      wasVisible = mesh.visible;
      lastHolding = holding;
      if (!rackDirty) return;
      rackDirty = false;
      let count = 0;
      if (mesh.visible) {
        for (let i = 0; i < RACK_BALLS - Number(holding); i++) {
          pose.position.set(BASKETBALL_RACK[0], deck + 0.28 + RADIUS, BASKETBALL_RACK[1] - 0.42 + 0.28 * i);
          pose.rotation.set(0, i, Math.PI / 5);
          pose.updateMatrix();
          mesh.setMatrixAt(count++, pose.matrix);
        }
      }
      for (const ball of shots) {
        if (ball.age >= BALL_LIFETIME) continue;
        const steps = Math.ceil(dt * 120);
        for (let i = 0; i < steps && ball.age < BALL_LIFETIME; i++) step(ball, dt / steps);
        if (ball.age >= BALL_LIFETIME) continue;
        rackDirty = true;
        if (!mesh.visible) continue;
        pose.position.set(ball.x, ball.y, ball.z);
        pose.rotation.set(ball.spin, 0, 0.35);
        pose.updateMatrix();
        mesh.setMatrixAt(count++, pose.matrix);
      }
      mesh.count = count;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
