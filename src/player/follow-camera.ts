import { MathUtils, type PerspectiveCamera, type Vector3 } from 'three';
import type { PlayerState } from './index';
import type { SpatialHash } from './collision';
import type { LandmarkPhysics } from './landmark-physics';

interface CameraFrame {
  state: Readonly<PlayerState>;
  camera: PerspectiveCamera;
  pos: Vector3;
  follow: Vector3;
  look: Vector3;
  target: Vector3;
  obstacles: SpatialHash;
  landmarkPhysics: LandmarkPhysics | undefined;
  waterLevelAt(x: number, z: number): number | undefined;
  floor(x: number, z: number): number;
  dt: number; yaw: number; pitch: number; zoom: number; groundY: number; hopY: number;
  speed: number; horizSpeed: number; forward: number; side: number; roll: number; stagger: number;
  first: boolean; portrait: boolean; initialized: boolean; autoFollow: boolean;
  gliding: boolean; sprinting: boolean; overlook: { deckY: number } | undefined;
}

export function updateFollowCamera({
  state, camera, pos, follow, look, target, obstacles, landmarkPhysics, waterLevelAt, floor,
  dt, yaw, pitch, zoom, groundY, hopY, speed, horizSpeed, forward, side, roll, stagger,
  first, portrait, initialized, autoFollow, gliding, sprinting, overlook,
}: CameraFrame) {
  const bike = state.mode === 'bike', skate = state.mode === 'skate';
  // Gentle camera auto-follow behind moving player when not actively orbiting.
  if (autoFollow && (bike || skate || gliding ? Math.abs(speed) > 1.0 : forward > 0.3 && Math.abs(side) < 0.25)) {
    const yawDiff = Math.atan2(Math.sin(state.heading - yaw), Math.cos(state.heading - yaw));
    yaw += yawDiff * (1 - Math.exp(-((bike || skate) ? 2.3 : 1.1) * dt));
  }

  follow.x = MathUtils.damp(follow.x, pos.x, 14, dt);
  follow.z = MathUtils.damp(follow.z, pos.z, 14, dt);
  follow.y = MathUtils.damp(follow.y, groundY + hopY * 0.45, 14, dt);
  if (!initialized) follow.set(pos.x, groundY + hopY * 0.45, pos.z);

  const wide = portrait || camera.aspect < 0.85;
  const speedFov = state.onFootballField || state.onBasketballCourt || state.onPondIce || state.speedBoostTimer > 0
    ? Math.min(9, horizSpeed * 0.72)
    : sprinting ? 4 : 0;
  const fov = (wide ? 74 : 58) + (bike ? Math.max(0, speed) * 0.65 : skate ? Math.max(0, speed) * 0.52 : speedFov);
  camera.fov = MathUtils.damp(camera.fov, fov, 5, dt);
  camera.updateProjectionMatrix();
  if (first) {
    camera.position.copy(pos);
    camera.position.y += state.seated ? 1.08 : bike ? 1.68 : state.onBasketballCourt ? 1.90 : 1.52;
    look.set(Math.sin(yaw), -Math.tan(pitch - 0.20), -Math.cos(yaw)).add(camera.position);
  } else {
    look.copy(follow);
    // Slightly higher look-at target frames the smaller student gently closer to the bottom edge.
    look.y += state.seated ? 1.04 : state.onBasketballCourt ? 1.68 : 1.44;
    const boom = (bike ? 5.2 : skate ? 4.8 : 4.2) * zoom;
    const bx = -Math.sin(yaw) * boom * Math.cos(pitch),
      bz = Math.cos(yaw) * boom * Math.cos(pitch);
    let hit = overlook ? { t: 1 } : obstacles.hit(pos.x, pos.z, bx, bz, 0.18);
    if (!overlook && landmarkPhysics) {
      const wh = landmarkPhysics.hitWalls(pos.x, pos.z, look.y - 0.3, look.y + 0.4, bx, bz, 0.18);
      if (wh.t < hit.t) hit = wh;
    }
    target.set(pos.x + bx * hit.t, look.y + (0.42 + boom * Math.sin(pitch)) * hit.t, pos.z + bz * hit.t);
    const camWaterY = overlook ? undefined : waterLevelAt(target.x, target.z);
    const rawCamFloor = overlook ? overlook.deckY : floor(target.x, target.z);
    const camFloor = camWaterY !== undefined ? Math.max(rawCamFloor, camWaterY) : rawCamFloor;
    target.y = Math.max(target.y, camFloor + 0.35);
    camera.position.copy(target);
  }
  look.y -= stagger * 1.2;
  camera.lookAt(look);
  // Cheerful roll sway that grows with the drunk level, plus a lurch during a blackout stagger.
  camera.rotateZ(roll + stagger * 0.22);
  return yaw;
}
