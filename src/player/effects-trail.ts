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
  floats?: boolean;
}

const POOL_SIZE = 128;
const ICE_COLORS = ['#e6f8ff', '#a8e6ff', '#cff1ff', '#7ed4fa'];
const POND_ICE_COLORS = ['#ddf4ff', '#b9eaff', '#eefaff', '#9edbf8'];
const WATER_FOAM_COLORS = ['#e8f8fc', '#c7ebf5', '#b0dfee'];
const BURST_COLORS = ['#881c1c', '#f4ebd9', '#ffde21', '#b42a2a'];
const HOCKEY_CELEBRATE_COLORS = ['#881c1c', '#ffffff', '#a8e6ff', '#ffde21'];
const GRIND_SPARK_COLORS = ['#ffdf78', '#ff9e36', '#fff3c4', '#ff6e24'];
const SNOW_SPRAY_COLORS = ['#ffffff', '#eaf4ff', '#dceafa', '#f4f9ff'];
const ARCH_CONFETTI_COLORS = ['#1a4a94', '#dde3eb', '#c82a2a', '#ffde21'];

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
  let grindSparkTimer = 0.032;
  let snowSprayTimer = 0.028;
  let pondWakeTimer = 0;
  let rippleTimer = 0;
  let smokeTimer = 0;
  const smokeColor = new Color('#bec4b5');
  let sideFlip = 1;
  const pose = new Object3D();

  function spawn(init: Omit<Particle, 'active' | 'age'>) {
    const p = pool[cursor]!;
    cursor = (cursor + 1) % POOL_SIZE;
    Object.assign(p, init, { active: true, age: 0, floats: init.floats ?? false });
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

  function emitPondIceWake(dt: number, x: number, y: number, z: number, heading: number, speed: number) {
    if (speed < 0.45) {
      pondWakeTimer = 0;
      return;
    }
    pondWakeTimer += dt * Math.min(2.2, speed / 3.2);
    if (pondWakeTimer < 0.09) return;
    pondWakeTimer = 0;
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const hex = POND_ICE_COLORS[cursor % POND_ICE_COLORS.length]!;
    const side = (cursor % 2 === 0 ? 1 : -1) * (0.22 + (cursor % 3) * 0.12);
    spawn({
      life: 1.25,
      x: x + rx * side - fx * 0.28,
      y: y + 0.014,
      z: z + rz * side - fz * 0.28,
      vx: rx * side * 0.18 - fx * 0.08,
      vy: 0,
      vz: rz * side * 0.18 - fz * 0.08,
      yaw: -heading + ((cursor % 5) - 2) * 0.42,
      sx: 0.14 + (cursor % 3) * 0.05,
      sy: 0.018,
      sz: 0.36 + (cursor % 2) * 0.14,
      color: new Color(hex),
    });
  }

  function emitWaterRipple(dt: number, x: number, y: number, z: number, heading: number, speed: number) {
    rippleTimer += dt * (0.7 + Math.min(2.6, speed / 1.8));
    if (rippleTimer < 0.14) return;
    rippleTimer = 0;
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const side = (cursor % 2 === 0 ? 1 : -1) * (0.28 + (cursor % 3) * 0.08);
    const hex = WATER_FOAM_COLORS[cursor % WATER_FOAM_COLORS.length]!;
    spawn({
      life: 0.65,
      x: x + rx * side - fx * 0.15,
      y: y + 0.02,
      z: z + rz * side - fz * 0.15,
      vx: rx * side * 0.75 - fx * 0.25,
      vy: 0,
      vz: rz * side * 0.75 - fz * 0.25,
      yaw: -heading,
      sx: 0.16,
      sy: 0.022,
      sz: 0.22,
      color: new Color(hex),
    });
    if (speed > 0.6) {
      spawn({
        life: 0.36,
        x: x + fx * 0.25,
        y: y + 0.06,
        z: z + fz * 0.25,
        vx: rx * side * 1.1,
        vy: 0.95,
        vz: rz * side * 1.1,
        yaw: heading,
        sx: 0.055,
        sy: 0.055,
        sz: 0.055,
        color: new Color('#ffffff'),
      });
    }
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

  function emitCelebrationBurst(x: number, y: number, z: number, kind: 'football' | 'hockey' | 'basketball') {
    const palette = kind === 'hockey' ? HOCKEY_CELEBRATE_COLORS : BURST_COLORS;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + (i % 3) * 0.18;
      const spd = 2.4 + (i % 5) * 0.95;
      spawn({
        life: 0.95 + (i % 4) * 0.14,
        x: x + Math.cos(a) * 0.25,
        y: y + 0.5 + (i % 3) * 0.25,
        z: z + Math.sin(a) * 0.25,
        vx: Math.cos(a) * spd,
        vy: 3.4 + (i % 4) * 1.15,
        vz: Math.sin(a) * spd,
        yaw: a,
        sx: 0.11,
        sy: 0.11,
        sz: 0.18,
        color: new Color(palette[i % palette.length]!),
      });
    }
  }

  function emitLobsterSplat(x: number, y: number, z: number) {
    const colors = ['#d9381e', '#ec5b38', '#f4ebd9'];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const spd = 1.4 + (i % 3) * 0.7;
      spawn({
        life: 0.45 + (i % 3) * 0.06,
        x,
        y: y + 0.08,
        z,
        vx: Math.cos(a) * spd,
        vy: 1.6 + (i % 3) * 0.65,
        vz: Math.sin(a) * spd,
        yaw: a,
        sx: 0.08,
        sy: 0.08,
        sz: 0.11,
        color: new Color(colors[i % colors.length]!),
      });
    }
  }

  function emitJointSmoke(dt: number, x: number, y: number, z: number) {
    smokeTimer += dt;
    if (smokeTimer < 0.13) return;
    smokeTimer = 0;
    spawn({
      life: 0.82, x, y, z, vx: Math.sin(cursor) * 0.048, vy: 0.31, vz: Math.cos(cursor) * 0.042,
      yaw: cursor * 0.7, sx: 0.028, sy: 0.042, sz: 0.024, color: smokeColor, floats: true,
    });
  }

  function emitGrindSparks(dt: number, x: number, y: number, z: number, heading: number, speed: number) {
    grindSparkTimer += dt * Math.min(2.4, Math.max(0.8, speed / 5.0));
    if (grindSparkTimer < 0.032) return;
    grindSparkTimer = 0;
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    for (let i = 0; i < 2; i++) {
      const side = ((cursor + i) % 2 === 0 ? 1 : -1) * (0.45 + ((cursor + i) % 3) * 0.28);
      const back = 1.6 + ((cursor + i) % 4) * 0.45;
      spawn({
        life: 0.24 + ((cursor + i) % 3) * 0.05,
        x: x + rx * side * 0.08 - fx * 0.18,
        y: y + 0.04,
        z: z + rz * side * 0.08 - fz * 0.18,
        vx: -fx * back + rx * side * 1.15,
        vy: 1.1 + ((cursor + i) % 3) * 0.55,
        vz: -fz * back + rz * side * 1.15,
        yaw: heading + side * 0.4,
        sx: 0.035,
        sy: 0.035,
        sz: 0.11,
        color: new Color(GRIND_SPARK_COLORS[(cursor + i) % GRIND_SPARK_COLORS.length]!),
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
      if (!p.floats && (p.vy > 0 || p.sy > 0.04)) p.vy -= 4.2 * dt;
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

  function emitSnowSpray(dt: number, x: number, y: number, z: number, heading: number, speed: number) {
    if (speed < 2.2) return;
    snowSprayTimer -= dt;
    if (snowSprayTimer > 0) return;
    snowSprayTimer = 0.028;
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);
    for (const side of [-1, 1]) {
      const hex = SNOW_SPRAY_COLORS[(cursor + (side > 0 ? 1 : 0)) % SNOW_SPRAY_COLORS.length]!;
      spawn({
        life: 0.34,
        x: x + rx * side * 0.16 - fx * 0.25,
        y: y + 0.08,
        z: z + rz * side * 0.16 - fz * 0.25,
        vx: rx * side * (1.2 + (cursor % 3) * 0.35) - fx * 1.1,
        vy: 1.05 + (cursor % 2) * 0.45,
        vz: rz * side * (1.2 + (cursor % 3) * 0.35) - fz * 1.1,
        yaw: heading,
        sx: 0.09,
        sy: 0.09,
        sz: 0.09,
        color: new Color(hex),
      });
    }
  }

  function emitArchConfetti(x: number, y: number, z: number) {
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2 + (i % 3) * 0.15;
      const spd = 2.6 + (i % 5) * 0.9;
      spawn({
        life: 1.15 + (i % 4) * 0.14,
        x: x + Math.cos(a) * 0.35,
        y: y + 0.7 + (i % 3) * 0.35,
        z: z + Math.sin(a) * 0.35,
        vx: Math.cos(a) * spd,
        vy: 3.6 + (i % 4) * 1.1,
        vz: Math.sin(a) * spd,
        yaw: a,
        sx: 0.11,
        sy: 0.11,
        sz: 0.16,
        color: new Color(ARCH_CONFETTI_COLORS[i % ARCH_CONFETTI_COLORS.length]!),
      });
    }
  }

  return {
    mesh,
    emitIceStep,
    emitPondIceWake,
    emitWaterRipple,
    emitSuitBurst,
    emitCelebrationBurst,
    emitLobsterSplat,
    emitJointSmoke,
    emitGrindSparks,
    emitSnowSpray,
    emitArchConfetti,
    update,
    dispose() {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
