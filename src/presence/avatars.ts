import { isMobileClient } from '../engine/quality';
import { BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, MeshLambertMaterial, Object3D, TorusGeometry, type Scene } from 'three';
import { patchHorizonFog } from '../engine/horizon-fog';
import { createAvatar } from '../player/avatar';
import { createPlayerTrail } from '../player/effects-trail';
import type { Body } from '../engine/figure-shadows';
import type { CharacterId } from '../player';
import { RAIL_JAM_COURSE, railJamToLocal } from '../player/rail-jam-course';
import { MAX_VISIBLE } from './protocol.js';

export interface Pose {
  x: number; y: number; z: number; heading: number; phase: number; bike: boolean; skate?: boolean; snowRig?: 'ski' | 'snowboard' | undefined; parachuting?: boolean; character: CharacterId; seated: boolean;
  swim?: boolean; pondIce?: boolean;
}

export function createAvatars(scene: Scene) {
  const material = patchHorizonFog(new MeshLambertMaterial(), { rough: 0.8 });
  const parts = new InstancedMesh(new BoxGeometry(), material, MAX_VISIBLE * 14);
  const wheels = new InstancedMesh(new TorusGeometry(0.33, 0.035, 4, 12), material, MAX_VISIBLE * 2);
  for (const mesh of [parts, wheels]) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    scene.add(mesh);
  }
  const root = new Object3D(), piece = new Object3D();
  const coats = { sam: new Color('#852d35'), minuteman: new Color('#344459'), makar: new Color('#971e35'),
    cady: new Color('#db763d'), football: new Color('#f0e7dc'), basketball: new Color('#881c1c') };
  const hats = { sam: new Color('#312e2c'), minuteman: new Color('#392d25'), makar: new Color('#faf4e7'),
    cady: new Color('#e5dbcd'), football: new Color('#881c1c'), basketball: new Color('#241b18') };
  const trousers = new Color('#39404a'), skin = new Color('#c29171');
  const basketballSkin = new Color('#77452e');
  const rubber = new Color('#312e2c'), frame = new Color('#798477'), maple = new Color('#c99c62');
  root.add(piece);

  const skins = new Map<number, ReturnType<typeof createAvatar>>();
  const mobile = isMobileClient();
  const pool: ReturnType<typeof createAvatar>[] = [];
  const active = new Set<number>();
  const bodies: Body[] = [];
  const archCooldown = new Map<number, number>();
  const remoteTrail = createPlayerTrail();
  remoteTrail.mesh.visible = false;
  scene.add(remoteTrail.mesh);
  let lastFrameMs = 0;
  let frameDt = 0;

  function part(x: number, y: number, z: number, w: number, h: number, d: number, tilt: number, color: Color) {
    piece.position.set(x, y, z);
    piece.rotation.set(tilt, 0, 0);
    piece.scale.set(w, h, d);
    piece.updateWorldMatrix(false, false);
    parts.setColorAt(parts.count, color);
    parts.setMatrixAt(parts.count++, piece.matrixWorld);
  }

  return {
    /** Everyone drawn this frame, for their shadows. */
    bodies: bodies as readonly Body[],
    begin() {
      const now = performance.now();
      frameDt = lastFrameMs ? Math.min(0.05, (now - lastFrameMs) / 1000) : 0;
      lastFrameMs = now;
      active.clear();
      bodies.length = 0;
      parts.count = wheels.count = 0;
    },
    add(p: Pose, id: number, detailed: boolean, strideAmp: number, distanceSq = 0) {
      const swim = Boolean(p.swim);
      if (!swim) bodies.push([p.x, p.y, p.z, p.seated ? 1.2 : 1.7]);
      const skate = Boolean(p.skate);
      const snowRig = p.snowRig;
      const parachuting = Boolean(p.parachuting);
      const pondIce = Boolean(p.pondIce);
      if (!mobile && ((parachuting && detailed && distanceSq <= 95 ** 2) || (distanceSq <= 30 ** 2 && (detailed || p.seated || swim || (snowRig && detailed) || (pondIce && p.character === 'makar'))))) {
        active.add(id);
        let skin = skins.get(id);
        if (!skin) {
          skin = pool.pop() ?? createAvatar();
          skin.model.name = `Remote player ${id}`;
          skins.set(id, skin);
          scene.add(skin.model);
        }
        skin.model.position.set(p.x, p.y, p.z);
        skin.model.rotation.y = -p.heading;
        // Rail Jam riders: infer the rail grind and a big-air trick from their spot on the course,
        // so bystanders see the same show the rider does (poses carry no trick bits).
        const [, courseZ] = snowRig ? railJamToLocal(p.x, p.z) : [0, 0];
        const snowGrind = Boolean(snowRig) && courseZ >= RAIL_JAM_COURSE.railStartZ && courseZ <= RAIL_JAM_COURSE.railEndZ;
        const airT = snowRig ? (courseZ - RAIL_JAM_COURSE.kickerLipZ) / RAIL_JAM_COURSE.airDistance : -1;
        const inAir = airT > 0.04 && airT < 0.96;
        skin.animate({ character: p.character, seated: p.seated, swimming: swim, onPondIce: pondIce, riding: p.bike, skating: skate, parachuting, ...(parachuting ? { parachuteOpen: 1, parachuteBank: 0 } : {}), ...(snowRig ? { snowRig } : {}), phase: p.phase,
          skatePushPhase: p.phase, skatePushAmount: strideAmp, strideAmp,
          ...(snowRig ? { snowGrind, ...(inAir ? { snowTrick: snowRig === 'ski' ? 'BACKFLIP!' : '360 MUTE GRAB!', snowTrickSpin: Math.min(1, (airT - 0.15) / 0.6) } : {}) } : {}),
          steer: 0, lean: 0, sprinting: Boolean(snowRig), airHeight: inAir ? 2 : 0, airPitch: 0, landDip: 0 });
        if (frameDt > 0 && detailed) {
          const remoteSpeed = strideAmp * 5.2;
          if (parachuting) {
        // Lightweight remote low-preset UMass maroon/cream parachute canopy overhead.
        part(0, 3.65, 0, 1.0, 0.12, 1.45, 0, coats.sam);
        part(-1.02, 3.60, 0, 0.96, 0.11, 1.45, 0, hats.makar);
        part(1.02, 3.60, 0, 0.96, 0.11, 1.45, 0, hats.makar);
        return;
      }
      if (snowRig) {
            const [archX, archZ] = railJamToLocal(p.x, p.z);
            const nearArch = Math.abs(archX) < 5 && Math.abs(archZ - RAIL_JAM_COURSE.archZ) < 1.6;
            if (nearArch && (lastFrameMs - (archCooldown.get(id) ?? -Infinity) > 4000)) {
              archCooldown.set(id, lastFrameMs);
              remoteTrail.emitArchConfetti(p.x, p.y + 0.4, p.z);
            } else if (snowGrind) {
              remoteTrail.emitGrindSparks(frameDt, p.x, p.y, p.z, p.heading, 9);
            } else if (!inAir) {
              remoteTrail.emitSnowSpray(frameDt, p.x, p.y, p.z, p.heading, Math.max(4, remoteSpeed * 2.2));
            }
          } else if (pondIce && p.character === 'makar' && !p.bike) {
            remoteTrail.emitIceStep(frameDt, p.x, p.y, p.z, p.heading, remoteSpeed);
            remoteTrail.emitPondIceWake(frameDt, p.x, p.y, p.z, p.heading, remoteSpeed);
          } else if (swim) {
            remoteTrail.emitWaterRipple(frameDt, p.x, p.y + 0.9, p.z, p.heading, remoteSpeed);
          }
        }
        return;
      }
      const coat = coats[p.character];
      const basketball = p.character === 'basketball';
      const skinColor = basketball ? basketballSkin : skin;
      root.scale.setScalar(basketball ? 1.16 : 1);
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = -p.heading;
      root.updateMatrixWorld();
      const lean = p.bike ? -0.32 : 0;
      const offset = p.bike ? -0.14 : 0;
      part(0, 1.14, offset, 0.46, 0.60, 0.30, lean, coat);
      part(0, 1.60, offset * 1.7, 0.29, 0.32, 0.28, 0, skinColor);
      part(0, basketball ? 1.78 : 1.75, offset * 1.7, 0.31, basketball ? 0.19 : 0.10, 0.30, 0, hats[p.character]);
      for (const side of [-1, 1]) {
        const swing = Math.sin(p.phase) * side;
        const leg = p.bike ? 0.36 + swing * 0.48 : swing * 0.48;
        if (basketball) {
          part(side * 0.12, 0.88 - 0.18 * Math.cos(leg), -0.18 * Math.sin(leg), 0.17, 0.36, 0.19, leg, coat);
          part(side * 0.12, 0.88 - 0.60 * Math.cos(leg), -0.60 * Math.sin(leg), 0.13, 0.48, 0.15, leg, skinColor);
        } else {
          part(side * 0.12, 0.88 - 0.42 * Math.cos(leg), -0.42 * Math.sin(leg), 0.16, 0.84, 0.18, leg, trousers);
        }
        const arm = p.bike ? 0.85 : -leg;
        part(side * 0.28, 1.36 - 0.26 * Math.cos(arm), offset - 0.26 * Math.sin(arm), 0.13, 0.52, 0.15, arm, basketball ? skinColor : coat);
      }
      if (skate) {
        part(0, 0.08, 0, 0.22, 0.04, 0.64, 0, maple);
        return;
      }
      if (parachuting) {
        // Lightweight remote low-preset UMass maroon/cream parachute canopy overhead.
        part(0, 3.65, 0, 1.0, 0.12, 1.45, 0, coats.sam);
        part(-1.02, 3.60, 0, 0.96, 0.11, 1.45, 0, hats.makar);
        part(1.02, 3.60, 0, 0.96, 0.11, 1.45, 0, hats.makar);
        return;
      }
      if (snowRig) {
        // Lightweight remote low-preset ski / snowboard bar (skips particle spray/confetti on low).
        if (snowRig === 'ski') {
          for (const sx of [-0.14, 0.14]) part(sx, 0.04, 0, 0.09, 0.025, 1.35, 0, coats.sam);
        } else {
          part(0, 0.05, 0, 0.26, 0.03, 1.18, 0, coats.sam);
        }
        return;
      }
      if (!p.bike) return;
      part(0, 0.53, 0, 0.08, 0.08, 1.15, 0.23, frame);
      part(0, 0.61, -0.49, 0.07, 0.69, 0.08, 0.20, frame);
      part(0, 0.96, -0.42, 0.55, 0.06, 0.06, 0, rubber);
      part(0, 0.76, 0.16, 0.08, 0.57, 0.08, 0.30, frame);
      for (const z of [-0.56, 0.56]) {
        piece.position.set(0, 0.35, z);
        piece.rotation.set(0, Math.PI / 2, 0);
        piece.scale.setScalar(1);
        piece.updateWorldMatrix(false, false);
        wheels.setColorAt(wheels.count, rubber);
        wheels.setMatrixAt(wheels.count++, piece.matrixWorld);
      }
    },
    end() {
      for (const [id, skin] of skins) if (!active.has(id)) {
        scene.remove(skin.model);
        if (pool.length < MAX_VISIBLE) pool.push(skin);
        else skin.dispose();
        skins.delete(id);
      }
      remoteTrail.update(frameDt);
      remoteTrail.mesh.visible = remoteTrail.mesh.count > 0;
      for (const mesh of [parts, wheels]) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      for (const skin of skins.values()) { scene.remove(skin.model); skin.dispose(); }
      skins.clear();
      for (const skin of pool) skin.dispose();
      pool.length = 0;
      scene.remove(remoteTrail.mesh);
      remoteTrail.dispose();
      for (const mesh of [parts, wheels]) {
        scene.remove(mesh);
        mesh.dispose();
        mesh.geometry.dispose();
      }
      material.dispose();
    },
  };
}
