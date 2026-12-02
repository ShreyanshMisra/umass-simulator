import { BoxGeometry, Color, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import { patchHorizonFog } from '../engine/horizon-fog';

interface Particle {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
  color: Color;
}

const POOL_SIZE = 64;
const ICE_COLORS = ['#e6f8ff', '#a8e6ff', '#cff1ff', '#7ed4fa'];
const BURST_COLORS = ['#881c1c', '#f4ebd9', '#ffde21', '#b42a2a'];

/**
 * Pooled world-space particle trail for Cale Makar's temporary skate ice marks
 * and the McGuirk Stadium gameday suit-up burst.
 */
export function createPlayerTrail() {
  const geometry = new BoxGeometry(1, 1, 1);
  const material = patchHorizonFog(new MeshLambertMaterial());
  const mesh = new InstancedMesh(geometry, material, POOL_SIZE);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.count = 0;

  const pool: Particle[] = Array.from({ length: POOL_SIZE }, () => ({
    active: false,
    age: 0,
    life: 0.7,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    sx: 0.1,
    sy: 0.03,
    sz: 0.4,
    color: new Color('#ffffff'),
  }));
  let cursor = 0;
  let iceTimer = 0;
  let sideFlip = 1;
  const pose = new Object3D();

  function spawn(init: Omit<Particle, 'active' | 'age'>) {
    const p = pool[cursor]!;
    cursor = (cursor + 1) % POOL_SIZE;
    Object.assign(p, init, { active: true, age: 0 });
  }

  function emitIceStep(dt: number, x: number, y: number, z: number, heading: number, speed: number) {
    if (speed < 0.75) {
      iceTimer = 0;
      return;
    }
    iceTimer += dt * Math.min(2.2, speed / 3.8);
    if (iceTimer < 0.055) return;
    iceTimer = 0;
    sideFlip = -sideFlip;
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const lat = sideFlip * 0.16;
    const hex = ICE_COLORS[(cursor + 1) % ICE_COLORS.length]!;
    spawn({
      life: 0.65,
      x: x + rx * lat - fx * 0.15,
      y: y + 0.028,
      z: z + rz * lat - fz * 0.15,
      vx: rx * sideFlip * 0.25 - fx * 0.25,
      vy: 0.05,
      vz: rz * sideFlip * 0.25 - fz * 0.25,
      yaw: -heading + sideFlip * 0.18,
      sx: 0.095,
      sy: 0.03,
      sz: 0.56,
      color: new Color(hex),
    });
    // Tiny frosty sparkle kicked slightly outward.
    spawn({
      life: 0.42,
      x: x + rx * lat,
      y: y + 0.08,
      z: z + rz * lat,
      vx: rx * sideFlip * 0.85,
      vy: 0.75,
      vz: rz * sideFlip * 0.85,
      yaw: heading,
      sx: 0.055,
      sy: 0.055,
      sz: 0.055,
      color: new Color('#ffffff'),
    });
  }

  function emitSuitBurst(x: number, y: number, z: number) {
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const spd = 2.1 + (i % 3) * 0.75;
      spawn({
        life: 0.55 + (i % 4) * 0.07,
        x: x + Math.cos(a) * 0.22,
        y: y + 0.75 + ((i % 3) - 1) * 0.25,
        z: z + Math.sin(a) * 0.22,
        vx: Math.cos(a) * spd,
        vy: 1.8 + (i % 3) * 0.65,
        vz: Math.sin(a) * spd,
        yaw: a,
        sx: 0.09,
        sy: 0.09,
        sz: 0.14,
        color: new Color(BURST_COLORS[i % BURST_COLORS.length]!),
      });
    }
  }

  function update(dt: number) {
    let n = 0;
    for (const p of pool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      const k = 1 - p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.vy > 0 || p.sy > 0.04) p.vy -= 4.2 * dt;
      pose.position.set(p.x, p.y, p.z);
      pose.rotation.set(0, p.yaw, 0);
      pose.scale.set(p.sx * k, p.sy * k, p.sz * (0.4 + 0.6 * k));
      pose.updateMatrix();
      mesh.setMatrixAt(n, pose.matrix);
      mesh.setColorAt(n, p.color);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor && n > 0) mesh.instanceColor.needsUpdate = true;
  }

  return {
    mesh,
    emitIceStep,
    emitSuitBurst,
    update,
    dispose() {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
