import { Vector3, type Vector4 } from 'three';
import { HORIZON_FOG_UNIFORMS } from './horizon-fog';
import { CROWD_BODIES, FIGURE_LIMBS } from './surface-shading';

/** World-space limbs of one figure: capsule ends with the radius in `w`, plus the wheels of a bike. */
export interface FigureLimbs {
  count: number;
  from: Vector4[];
  to: Vector4[];
  wheels: Vector4[];
  axle: Vector3;
}

export type Body = readonly [x: number, y: number, z: number, height: number];

/**
 * Soft shadows for people, computed from capsules in the shared surface shader. The sun's shadow map only refreshes
 * every few metres, so anything that walks would leave its shadow behind; this follows every step at no draw cost.
 */
export function updateFigureShadows(player: FigureLimbs | undefined, bodies: Iterable<Body>, focus: Vector3): void {
  const { uFigureA, uFigureB, uFigureBeam, uFigureWheels, uFigureAxle } = HORIZON_FOG_UNIFORMS;
  const beam = uFigureBeam.value;
  beam.w = 0;
  if (player && player.count) {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < player.count; i++) {
      const a = player.from[i]!, b = player.to[i]!;
      x += a.x + b.x; y += a.y + b.y; z += a.z + b.z;
    }
    const n = player.count * 2;
    beam.set(x / n, y / n, z / n, 0);
    const reach = (p: Vector4) => { beam.w = Math.max(beam.w, Math.hypot(p.x - beam.x, p.y - beam.y, p.z - beam.z) + p.w); };
    for (let i = 0; i < FIGURE_LIMBS; i++) {
      const a = uFigureA.value[i]!, b = uFigureB.value[i]!;
      if (i >= player.count) { a.w = 0; continue; }
      reach(a.copy(player.from[i]!));
      reach(b.copy(player.to[i]!));
    }
    uFigureWheels.value.forEach((wheel, i) => {
      const source = player.wheels[i];
      if (source) { wheel.copy(source); reach(wheel); } else wheel.w = 0;
    });
    uFigureAxle.value.copy(player.axle);
  }

  // The nearest few others get one capsule each, from the shins to the crown.
  const nearest: { body: Body; distance: number }[] = [];
  for (const body of bodies) {
    const distance = (body[0] - focus.x) ** 2 + (body[2] - focus.z) ** 2;
    if (distance < 45 * 45) nearest.push({ body, distance });
  }
  nearest.sort((a, b) => a.distance - b.distance);
  for (let i = 0; i < CROWD_BODIES; i++) {
    const entry = nearest[i], a = uFigureA.value[FIGURE_LIMBS + i]!;
    if (!entry) { a.w = 0; continue; }
    const [x, y, z, height] = entry.body;
    a.set(x, y + 0.12 * height, z, 0.13 * height);
    uFigureB.value[FIGURE_LIMBS + i]!.set(x, y + 0.88 * height, z, 0);
  }
}
