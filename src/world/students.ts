import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Object3D, type Vector3 } from 'three';
import { patchHorizonFog, type TimeOfDay } from '../engine/horizon-fog';
import type { Point, RoadsPathsData } from './geodata';
import { crowdGeometry } from './people';

const MAX_STUDENTS = 28;
const NEAR = 34, FAR = 105;
const SHIRTS = ['#881c1c', '#881c1c', '#6e2a2a', '#3d5a78', '#59633f', '#c4b590', '#4a4a52', '#8a6a3a', '#ddd5c4', '#75485e'];
const PANTS = ['#2c3d55', '#39404a', '#5b5346', '#26282e', '#465570'];
const SKINS = ['#f1c9ab', '#e3b08c', '#c68e66', '#a06a45', '#7a4c31', '#5a3826'];
const HAIRS = ['#1c1715', '#2f221b', '#5a3a24', '#8a5e35', '#c79a5b', '#7a3420'];

interface Node { at: Point; next: number[] }

/** The walkable paths on campus and downtown, as a graph of shared path corners. */
export function walkGraph(roads: RoadsPathsData['roads'], bounds = { x0: -700, x1: 800, z0: -1100, z1: 1560 }): Node[] {
  const nodes: Node[] = [], byKey = new Map<string, number>();
  function node([x, z]: Point) {
    const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
    let id = byKey.get(key);
    if (id === undefined) {
      byKey.set(key, id = nodes.length);
      nodes.push({ at: [x, z], next: [] });
    }
    return id;
  }
  for (const { kind, points } of roads) {
    if (kind !== 'footway' && kind !== 'pedestrian' && kind !== 'path') continue;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      if ([a, b].some(([x, z]) => x < bounds.x0 || x > bounds.x1 || z < bounds.z0 || z > bounds.z1)) continue;
      const from = node(a), to = node(b);
      if (from === to) continue;
      if (!nodes[from]!.next.includes(to)) nodes[from]!.next.push(to);
      if (!nodes[to]!.next.includes(from)) nodes[to]!.next.push(from);
    }
  }
  return nodes;
}

/**
 * Students walking the paths around you, alone or in twos and threes. They exist only near the player, wander from
 * corner to corner, step aside for you, and thin out at night. Everyone is one instanced draw call.
 */
export function createStudents(
  roads: RoadsPathsData['roads'],
  ground: (x: number, z: number) => number,
  clear: (x: number, z: number) => boolean,
  random: () => number = Math.random,
) {
  const nodes = walkGraph(roads);
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const geometry = crowdGeometry();
  const motion = new InstancedBufferAttribute(new Float32Array(MAX_STUDENTS * 2), 2).setUsage(DynamicDrawUsage);
  geometry.setAttribute('stride', motion);
  const outfits = (['shirtColor', 'pantsColor', 'skinColor', 'hairColor'] as const).map(name => {
    const attribute = new InstancedBufferAttribute(new Float32Array(MAX_STUDENTS * 3), 3);
    geometry.setAttribute(name, attribute);
    return attribute;
  });
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = `
      attribute vec2 limb, stride;
      attribute vec3 shirtColor, pantsColor, skinColor, hairColor;
      vec3 swing(vec3 p, vec3 pivot, float angle) {
        float c = cos(angle), s = sin(angle);
        vec3 q = p - pivot;
        return vec3(q.x, c * q.y - s * q.z, s * q.y + c * q.z) + pivot;
      }
      // x: hip or shoulder, y: knee or elbow, for this vertex's side and limb.
      vec2 gait() {
        float side = mod(limb.x, 2.0);
        float phase = stride.x + (side < 0.5 ? 0.0 : 3.14159265), wave = sin(phase), lift = max(0.0, -cos(phase));
        if (limb.x < 5.5) return vec2(0.54 * wave, -(0.08 + 0.48 * lift)) * stride.y;
        return vec2(-0.44 * wave * stride.y, 0.16 + 0.34 * stride.y);
      }
    ` + shader.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor *= limb.y < 0.5 ? vec3(1.0) : limb.y < 1.5 ? shirtColor : limb.y < 2.5 ? pantsColor : limb.y < 3.5 ? skinColor : hairColor;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (limb.x > 1.5) {
          vec2 turn = gait();
          bool lower = (limb.x > 3.5 && limb.x < 5.5) || limb.x > 7.5;
          objectNormal = swing(objectNormal, vec3(0.0), turn.x + (lower ? turn.y : 0.0));
        }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (limb.x > 1.5) {
          vec2 turn = gait();
          bool leg = limb.x < 5.5;
          if ((leg && limb.x > 3.5) || limb.x > 7.5) transformed = swing(transformed, vec3(0.0, leg ? 0.52 : 1.06, 0.0), turn.y);
          transformed = swing(transformed, vec3(0.0, leg ? 0.92 : 1.34, 0.0), turn.x);
        }
        transformed.y += abs(sin(stride.x)) * 0.022 * stride.y;`);
  };
  material.customProgramCacheKey = () => 'students';
  patchHorizonFog(material);
  const mesh = new InstancedMesh(geometry, material, MAX_STUDENTS);
  mesh.name = 'Students between classes';
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;

  interface Walker {
    from: number; to: number; along: number; pace: number; x: number; z: number; heading: number; height: number;
    /** Metres right of the path line. Friends share a route and walk side by side. */
    lane: number; dodge: number; phase: number; speed: number; leader?: Walker; active: boolean;
  }
  const walkers: Walker[] = Array.from({ length: MAX_STUDENTS }, () => ({
    from: 0, to: 0, along: 0, pace: 1.3, x: 0, z: 0, heading: 0, height: 1, lane: 0.6, dodge: 0, phase: random() * 6, speed: 0, active: false,
  }));

  // Path corners sit on real paths, but a few run through buildings or up steps. Check each stretch once, when needed.
  const stretches = new Map<string, boolean>();
  function open(a: number, b: number) {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    let ok = stretches.get(key);
    if (ok === undefined) {
      const [ax, az] = nodes[a]!.at, [bx, bz] = nodes[b]!.at;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2.5));
      ok = true;
      for (let i = 0; i <= steps && ok; i++) ok = clear(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps);
      stretches.set(key, ok);
    }
    return ok;
  }
  function onward(from: number, at: number) {
    const ways = nodes[at]!.next.filter(next => next !== from && open(at, next));
    if (!ways.length) return open(at, from) ? from : undefined;
    // Mostly keep going the way they were already heading.
    const [ax, az] = nodes[from]!.at, [bx, bz] = nodes[at]!.at, heading = Math.atan2(bx - ax, bz - az);
    return ways.map(next => {
      const [cx, cz] = nodes[next]!.at;
      return { next, score: Math.cos(Math.atan2(cx - bx, cz - bz) - heading) + random() * 1.4 };
    }).sort((a, b) => b.score - a.score)[0]!.next;
  }

  let nearby: number[] = [], nearbyAt: Point = [Infinity, Infinity];
  function place(walker: Walker, player: Vector3, camera: Vector3, first: boolean) {
    if (Math.hypot(player.x - nearbyAt[0], player.z - nearbyAt[1]) > 15) {
      nearbyAt = [player.x, player.z];
      nearby = [];
      nodes.forEach(({ at: [x, z] }, id) => {
        if (Math.hypot(x - player.x, z - player.z) < FAR - 10) nearby.push(id);
      });
    }
    if (nearby.length < 4) return false;
    for (let attempt = 0; attempt < 6; attempt++) {
      const from = pick(nearby), [x, z] = nodes[from]!.at;
      const distance = Math.hypot(x - player.x, z - player.z);
      // After the first frame, people arrive from behind you or from far enough away that nobody pops in.
      const behind = (x - player.x) * (player.x - camera.x) + (z - player.z) * (player.z - camera.z) < 0;
      if (distance < (first ? 9 : behind ? NEAR : FAR - 38)) continue;
      const ways = nodes[from]!.next.filter(next => open(from, next));
      if (!ways.length) continue;
      Object.assign(walker, { from, to: pick(ways), along: 0, x, z, dodge: 0, speed: 0, active: true });
      return true;
    }
    return false;
  }

  const paint = new Color(), pose = new Object3D(), hidden = new Matrix4().makeScale(0, 0, 0);
  function dress(index: number) {
    [SHIRTS, PANTS, SKINS, HAIRS].forEach((palette, i) => {
      paint.set(pick(palette)).toArray(outfits[i]!.array, index * 3);
      outfits[i]!.needsUpdate = true;
    });
    Object.assign(walkers[index]!, { height: 0.93 + random() * 0.13, pace: 1.15 + random() * 0.45 });
  }

  let time: TimeOfDay = 'golden', share = 1, target = MAX_STUDENTS, first = true;
  function retarget() { target = Math.round(MAX_STUDENTS * share * (time === 'night' ? 0.28 : time === 'sunset' ? 0.75 : 1)); }

  return {
    mesh,
    get count() { return walkers.filter(walker => walker.active).length; },
    walkers: walkers as readonly Readonly<Pick<Walker, 'x' | 'z' | 'active' | 'speed'>>[],
    setTimeOfDay(next: TimeOfDay) { time = next; retarget(); },
    /** Fewer people on slower devices. */
    setDetail(scale: number) { share = Math.max(0.4, Math.min(1, scale)); retarget(); },
    update(dt: number, player: Vector3, camera: Vector3) {
      for (let i = 0; i < MAX_STUDENTS; i++) {
        const walker = walkers[i]!;
        const distance = Math.hypot(walker.x - player.x, walker.z - player.z);
        if (walker.active && (distance > FAR || (i >= target && distance > NEAR))) {
          walker.active = false;
          delete walker.leader;
        }
        if (!walker.active && i < target) {
          const before = i % 5 === 1 || i % 5 === 3 || i % 10 === 4 ? walkers[i - 1]! : undefined;
          if (before?.active && !before.leader && before.along < 1.5 && before.speed === 0) {
            Object.assign(walker, before, { lane: before.lane - 0.95, phase: random() * 6, leader: before });
            dress(i);
            walker.pace = before.pace;
          } else if (place(walker, player, camera, first)) {
            walker.lane = 0.45 + random() * 0.5;
            dress(i);
          }
        }
        if (!walker.active) {
          mesh.setMatrixAt(i, hidden);
          continue;
        }
        const { leader } = walker;
        if (leader?.active) Object.assign(walker, { from: leader.from, to: leader.to, along: leader.along });
        let [ax, az] = nodes[walker.from]!.at, [bx, bz] = nodes[walker.to]!.at;
        let length = Math.hypot(bx - ax, bz - az);
        // Give way: drift sideways as you get close, and wait if you are right in front.
        const heading = Math.atan2(bx - ax, bz - az), sx = -Math.cos(heading), sz = Math.sin(heading);
        const px = player.x - walker.x, pz = player.z - walker.z;
        const ahead = px * Math.sin(heading) + pz * Math.cos(heading), beside = px * sx + pz * sz;
        const near = Math.abs(player.y - ground(walker.x, walker.z)) < 2.5;
        const meets = near && ahead > -0.5 && ahead < 3.2 && Math.abs(beside) < 1.1;
        walker.dodge += ((meets ? (beside > 0 ? -1 : 1) : 0) - walker.dodge) * (1 - Math.exp(-3.5 * dt));
        const wait = near && ahead > 0 && ahead < 0.8 && Math.abs(beside) < 0.55;
        walker.speed += ((wait ? 0 : walker.pace) - walker.speed) * (1 - Math.exp(-5 * dt));
        if (!leader?.active) {
          walker.along += walker.speed * dt;
          if (walker.along >= length) {
            const next = onward(walker.from, walker.to);
            if (next === undefined) { walker.active = false; mesh.setMatrixAt(i, hidden); continue; }
            Object.assign(walker, { from: walker.to, to: next, along: walker.along - length });
            [ax, az] = nodes[walker.from]!.at;
            [bx, bz] = nodes[walker.to]!.at;
            length = Math.hypot(bx - ax, bz - az);
          }
        }
        const t = Math.min(1, walker.along / (length || 1)), side = walker.lane + walker.dodge;
        const goalX = ax + (bx - ax) * t + sx * side, goalZ = az + (bz - az) * t + sz * side;
        // Ease onto the line so corners are rounded instead of turned on the spot.
        const follow = walker.speed === 0 || first ? 1 : 1 - Math.exp(-3 * dt);
        const oldX = walker.x, oldZ = walker.z;
        walker.x += (goalX - walker.x) * follow;
        walker.z += (goalZ - walker.z) * follow;
        const moved = Math.hypot(walker.x - oldX, walker.z - oldZ);
        const wanted = moved > 0.004 ? Math.atan2(walker.x - oldX, walker.z - oldZ) : heading;
        const turn = Math.atan2(Math.sin(wanted - walker.heading), Math.cos(wanted - walker.heading));
        walker.heading += turn * (first ? 1 : 1 - Math.exp(-6 * dt));
        walker.phase = (walker.phase + walker.speed * dt * 4.6 / walker.height) % (Math.PI * 2);
        pose.position.set(walker.x, ground(walker.x, walker.z), walker.z);
        pose.rotation.set(0, walker.heading + Math.PI, 0);
        pose.scale.setScalar(walker.height);
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
        motion.setXY(i, walker.phase, Math.min(1, walker.speed / 1.2));
      }
      first = false;
      mesh.count = MAX_STUDENTS;
      mesh.instanceMatrix.needsUpdate = motion.needsUpdate = true;
    },
    /** Fast travel: repopulate straight away, close by as well as far off. */
    reset() {
      first = true;
      for (const walker of walkers) { walker.active = false; delete walker.leader; }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
