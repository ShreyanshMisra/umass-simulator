import {
  CylinderGeometry,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  Color,
} from 'three';

/** Rounded clothing, enamel frame tubes and wire spokes share three batches. */
export function createAvatar() {
  const root = new Group(),
    body = new Group(),
    bike = new Group(),
    bars = new Group();
  const wheels = [new Group(), new Group()],
    legs = [new Group(), new Group()];
  const shins = [new Group(), new Group()],
    arms = [new Group(), new Group()];
  root.add(body, bike);
  body.add(...legs);
  bike.add(bars, wheels[0]!);
  bars.add(wheels[1]!);
  bars.position.z = -0.56;
  wheels[0]!.position.set(0, 0.35, 0.56);
  wheels[1]!.position.y = 0.35;
  const material = new MeshLambertMaterial();
  const geometries = [
    new SphereGeometry(1, 10, 8),
    new CylinderGeometry(1, 1, 1, 8),
    new TorusGeometry(0.32, 0.033, 7, 32),
  ];
  const parts: { pose: Object3D; color: Color; bikePart: boolean }[][] = [[], [], []];
  function piece(
    parent: Group,
    kind: number,
    color: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
  ) {
    const pose = new Object3D();
    pose.position.set(x, y, z);
    pose.scale.set(sx, sy, sz);
    parent.add(pose);
    parts[kind]!.push({
      pose,
      color: new Color(color),
      bikePart:
        parent !== body && !legs.includes(parent) && !shins.includes(parent) && !arms.includes(parent),
    });
    return pose;
  }
  function rod(parent: Group, a: number[], b: number[], r: number, color: string) {
    const start = new Vector3(...a),
      end = new Vector3(...b),
      mid = start.clone().lerp(end, 0.5);
    const p = piece(parent, 1, color, mid.x, mid.y, mid.z, r, start.distanceTo(end), r);
    p.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.sub(start).normalize());
  }
  piece(body, 0, '#83263e', 0, 1.17, 0, 0.23, 0.35, 0.16);
  piece(body, 0, '#b8825b', 0, 1.65, -0.02, 0.14, 0.18, 0.14);
  piece(body, 0, '#39413a', 0, 1.77, -0.02, 0.15, 0.09, 0.15);
  for (const [i, leg] of legs.entries()) {
    const x = i === 0 ? -0.116 : 0.116;
    leg.position.set(x, 0.96, 0);
    const shin = shins[i]!,
      arm = arms[i]!;
    leg.add(shin);
    shin.position.y = -0.42;
    body.add(arm);
    arm.position.set(x * 1.8, 1.43, 0);
    rod(leg, [0, 0, 0], [0, -0.42, 0], 0.087, '#344359');
    rod(shin, [0, 0, 0], [0, -0.39, 0], 0.073, '#344359');
    piece(shin, 0, '#48372c', 0, -0.44, -0.045, 0.095, 0.09, 0.15);
    rod(arm, [0, 0, 0], [x * 0.2, -0.44, -0.14], 0.066, '#83263e');
  }
  const crank = new Group();
  crank.position.set(0, 0.32, 0);
  bike.add(crank);
  rod(crank, [-0.13, -0.14, 0], [-0.13, 0, 0], 0.019, '#99958c');
  rod(crank, [0.13, 0, 0], [0.13, 0.14, 0], 0.019, '#99958c');
  for (const side of [-1, 1])
    rod(crank, [0.13 * side, 0.14 * side, 0], [0.21 * side, 0.14 * side, 0], 0.033, '#403a33');
  const paint = '#37635a';
  for (const [a, b] of [
    [
      [0, 0.35, 0.56],
      [0, 0.32, 0],
    ],
    [
      [0, 0.35, 0.56],
      [0, 0.82, 0.18],
    ],
    [
      [0, 0.82, 0.18],
      [0, 0.32, 0],
    ],
    [
      [0, 0.32, 0],
      [0, 0.85, -0.44],
    ],
    [
      [0, 0.82, 0.18],
      [0, 0.85, -0.44],
    ],
  ])
    rod(bike, a!, b!, 0.027, paint);
  piece(bike, 0, '#663e2e', 0, 0.88, 0.17, 0.1, 0.055, 0.17);
  rod(bars, [0, 0.35, 0], [0, 0.98, 0.12], 0.028, paint);
  rod(bars, [-0.25, 0.98, 0.12], [0.25, 0.98, 0.12], 0.024, '#aaa99a');
  for (const wheel of wheels) {
    piece(wheel, 2, '#292a25', 0, 0, 0, 1, 1, 1).rotation.y = Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const y = 0.31 * Math.cos((i * Math.PI) / 6),
        z = 0.31 * Math.sin((i * Math.PI) / 6);
      rod(wheel, [0, -y, -z], [0, y, z], 0.006, '#bdb9a9');
    }
  }
  const meshes = parts.map((items, i) => {
    const mesh = new InstancedMesh(geometries[i]!, material, items.length);
    mesh.frustumCulled = false;
    return mesh;
  });
  const model = new Group();
  model.add(...meshes);
  let previousMode: boolean | undefined;
  function animate(riding: boolean, phase: number, steer: number, lean: number) {
    body.position.set(0, riding ? Math.sin(phase * 0.9) * 0.015 : 0, riding ? 0.32 : 0);
    body.rotation.x = riding ? -0.22 : 0;
    root.rotation.z = -lean;
    bars.rotation.y = -steer;
    wheels.forEach((w) => (w.rotation.x = -phase));
    crank.rotation.x = -phase * 0.45;
    legs.forEach((leg, i) => {
      const turn = phase * 0.45 + i * Math.PI;
      leg.rotation.x = riding ? 1.06 + 0.28 * Math.sin(turn) : 0.48 * Math.sin(phase + i * Math.PI);
      shins[i]!.rotation.x = riding ? -1.45 + 0.32 * Math.cos(turn) : 0;
      arms[i]!.rotation.x = riding ? 0.71 : -leg.rotation.x * 0.5;
    });
    root.updateMatrixWorld(true);
    parts.forEach((items, i) => {
      const mesh = meshes[i]!;
      let n = 0;
      for (const part of items)
        if (riding || !part.bikePart) {
          mesh.setMatrixAt(n, part.pose.matrixWorld);
          if (riding !== previousMode) mesh.setColorAt(n, part.color);
          n++;
        }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor && riding !== previousMode) mesh.instanceColor.needsUpdate = true;
    });
    previousMode = riding;
  }
  return {
    model,
    animate,
    dispose() {
      meshes.forEach((m) => m.dispose());
      geometries.forEach((g) => g.dispose());
      material.dispose();
    },
  };
}
