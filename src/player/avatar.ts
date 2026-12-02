import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { patchHorizonFog } from '../engine/horizon-fog';

/** Curated New England fall enamel finishes for the campus bicycle. */
export const FALL_BIKE_COLORS = [
  '#9e2422', // Autumn crimson
  '#c95424', // Burnt copper
  '#2d5842', // New England pine
  '#c48a25', // Harvest mustard
  '#334f68', // Slate indigo
  '#613143', // Mulberry plum
] as const;

export interface AvatarPoseInput {
  riding: boolean;
  phase: number;
  steer: number;
  lean: number;
  strideAmp: number;
  sprinting: boolean;
  airHeight: number;
  airPitch: number;
  landDip: number;
  hasBeer?: boolean;
  grabAnim?: number;
  drinkAnim?: number;
  drinkFinish?: number;
}

/**
 * UMass Amherst student + detailed commuter bike in 4 InstancedMesh batches
 * (spheres, cylinders, tires, boxes) so shadow & scene draw calls stay tiny.
 */
export function createAvatar() {
  const root = new Group();
  root.scale.setScalar(0.91);

  const body = new Group();
  const torso = new Group();
  const headGroup = new Group();
  const bike = new Group();
  const bars = new Group();
  const wheels = [new Group(), new Group()];
  const legs = [new Group(), new Group()];
  const shins = [new Group(), new Group()];
  const arms = [new Group(), new Group()];
  const forearms = [new Group(), new Group()];
  const beerPivot = new Group();

  root.add(body, bike);
  body.add(torso, ...legs);
  torso.add(headGroup, ...arms);
  arms.forEach((a, i) => a.add(forearms[i]!));
  forearms[1]!.add(beerPivot);
  legs.forEach((l, i) => l.add(shins[i]!));

  bike.add(bars, wheels[0]!);
  bars.add(wheels[1]!);
  bars.position.z = -0.56;
  wheels[0]!.position.set(0, 0.35, 0.56);
  wheels[1]!.position.y = 0.35;

  const material = patchHorizonFog(new MeshLambertMaterial());
  const geometries = [
    new SphereGeometry(1, 12, 10),
    new CylinderGeometry(1, 1, 1, 8),
    new TorusGeometry(0.32, 0.032, 8, 28),
    new BoxGeometry(1, 1, 1),
  ];

  interface Part {
    pose: Object3D;
    color: Color;
    bikePart: boolean;
    beerPart: boolean;
    paintable: boolean;
  }
  const parts: Part[][] = [[], [], [], []];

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
    paintable = false,
  ) {
    const pose = new Object3D();
    pose.position.set(x, y, z);
    pose.scale.set(sx, sy, sz);
    parent.add(pose);
    let cur: Object3D | null = parent;
    let bikePart = false;
    let beerPart = false;
    while (cur) {
      if (cur === bike) { bikePart = true; break; }
      if (cur === beerPivot) { beerPart = true; break; }
      cur = cur.parent;
    }
    parts[kind]!.push({ pose, color: new Color(color), bikePart, beerPart, paintable });
    return pose;
  }

  function rod(parent: Group, a: number[], b: number[], r: number, color: string, paintable = false) {
    const start = new Vector3(...a),
      end = new Vector3(...b),
      mid = start.clone().lerp(end, 0.5);
    const p = piece(parent, 1, color, mid.x, mid.y, mid.z, r, start.distanceTo(end), r, paintable);
    p.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.sub(start).normalize());
  }

  // --- Student torso, UMass maroon hoodie, backpack & face ---
  const MAROON = '#881c1c';
  const CREAM = '#f4ebd9';
  const SKIN = '#c88e66';
  const JEANS = '#2c3d55';
  const HAIR = '#2f241d';

  torso.position.set(0, 0.96, 0);
  // Hoodie chest, belly & waist band
  piece(torso, 0, MAROON, 0, 0.25, 0, 0.21, 0.29, 0.145);
  piece(torso, 3, MAROON, 0, 0.04, 0, 0.34, 0.08, 0.22);
  // Hoodie front pocket & cream drawstrings + collar
  piece(torso, 3, '#6e1414', 0, 0.14, -0.132, 0.20, 0.12, 0.03);
  piece(torso, 0, '#721616', 0, 0.45, 0.06, 0.15, 0.08, 0.13);
  piece(torso, 1, CREAM, -0.045, 0.36, -0.135, 0.009, 0.14, 0.009);
  piece(torso, 1, CREAM, 0.045, 0.36, -0.135, 0.009, 0.14, 0.009);
  // Subtle cream collegiate stripe across chest
  piece(torso, 3, CREAM, 0, 0.30, -0.141, 0.21, 0.04, 0.015);

  // Student backpack + straps
  piece(torso, 3, '#3c4839', 0, 0.24, 0.17, 0.28, 0.34, 0.13);
  piece(torso, 3, '#52604c', 0, 0.17, 0.24, 0.22, 0.16, 0.04);
  piece(torso, 3, '#c89e64', 0, 0.34, 0.23, 0.10, 0.03, 0.03); // leather patch
  for (const s of [-1, 1]) {
    piece(torso, 3, '#2d342b', s * 0.12, 0.26, -0.01, 0.045, 0.34, 0.25);
  }

  // Head, face (eyes, nose, smile, ears), hair & UMass baseball cap
  headGroup.position.set(0, 0.56, -0.01);
  piece(headGroup, 1, SKIN, 0, -0.05, 0, 0.062, 0.11, 0.062); // neck
  piece(headGroup, 0, SKIN, 0, 0.10, 0, 0.135, 0.155, 0.14); // cranium
  piece(headGroup, 0, SKIN, -0.132, 0.09, 0.01, 0.025, 0.038, 0.028); // left ear
  piece(headGroup, 0, SKIN, 0.132, 0.09, 0.01, 0.025, 0.038, 0.028); // right ear
  piece(headGroup, 0, HAIR, 0, 0.13, 0.04, 0.138, 0.115, 0.118); // hair back/sides
  // Eyes, brows, nose & mouth
  for (const s of [-1, 1]) {
    piece(headGroup, 0, '#1e1b18', s * 0.046, 0.11, -0.132, 0.016, 0.019, 0.012);
    piece(headGroup, 3, HAIR, s * 0.046, 0.138, -0.131, 0.036, 0.010, 0.012);
  }
  piece(headGroup, 0, '#b57852', 0, 0.085, -0.145, 0.018, 0.022, 0.020);
  piece(headGroup, 3, '#8b4d3e', 0, 0.038, -0.132, 0.048, 0.012, 0.012);
  // UMass maroon baseball cap + cream brim accent
  piece(headGroup, 0, MAROON, 0, 0.18, 0.005, 0.142, 0.088, 0.145);
  piece(headGroup, 0, CREAM, 0, 0.258, 0.005, 0.018, 0.012, 0.018); // top button
  piece(headGroup, 3, MAROON, 0, 0.158, -0.145, 0.18, 0.018, 0.14).rotation.x = 0.12;
  piece(headGroup, 3, CREAM, 0, 0.185, -0.132, 0.055, 0.035, 0.012); // cap emblem

  // --- Articulated legs (thigh, knee, shin, sneakers) & arms (upper, forearm, hands) ---
  const thighLen = 0.40;
  const shinLen = 0.38;
  const upperArmLen = 0.28;
  const forearmLen = 0.26;

  for (const [i, leg] of legs.entries()) {
    const side = i === 0 ? -1 : 1;
    const x = side * 0.105;
    leg.position.set(x, 0.92, 0);
    const shin = shins[i]!;
    shin.position.y = -thighLen;

    rod(leg, [0, 0, 0], [0, -thighLen, 0], 0.078, JEANS);
    piece(leg, 0, JEANS, 0, -thighLen, 0, 0.072, 0.072, 0.072); // knee joint
    rod(shin, [0, 0, 0], [0, -shinLen, 0], 0.064, JEANS);
    // Sneakers: maroon canvas upper + cream rubber sole + toe cap
    piece(shin, 3, MAROON, 0, -shinLen - 0.04, -0.04, 0.11, 0.075, 0.22);
    piece(shin, 3, CREAM, 0, -shinLen - 0.085, -0.04, 0.116, 0.025, 0.23);
    piece(shin, 3, CREAM, 0, -shinLen - 0.05, -0.145, 0.106, 0.045, 0.045);

    const arm = arms[i]!;
    const forearm = forearms[i]!;
    arm.position.set(side * 0.235, 0.38, 0);
    forearm.position.y = -upperArmLen;
    piece(arm, 0, MAROON, 0, 0, 0, 0.07, 0.07, 0.07); // shoulder
    rod(arm, [0, 0, 0], [0, -upperArmLen, 0], 0.058, MAROON);
    piece(arm, 0, MAROON, 0, -upperArmLen, 0, 0.054, 0.054, 0.054); // elbow
    rod(forearm, [0, 0, 0], [0, -forearmLen, 0], 0.048, MAROON);
    piece(forearm, 3, CREAM, 0, -forearmLen + 0.015, 0, 0.088, 0.026, 0.088); // cuff
    piece(forearm, 0, SKIN, 0, -forearmLen - 0.04, -0.01, 0.045, 0.058, 0.038); // hand
  }

  // Cold longneck beer bottle cradled in right hand (rendered only when carrying/drinking).
  beerPivot.position.set(0, -forearmLen - 0.045, -0.025);
  piece(beerPivot, 1, '#8c4814', 0, 0.010, 0, 0.032, 0.105, 0.032); // amber bottle body
  piece(beerPivot, 1, CREAM, 0, 0.012, 0, 0.0335, 0.046, 0.0335); // cream label
  piece(beerPivot, 1, MAROON, 0, 0.012, 0, 0.0342, 0.016, 0.0342); // maroon band
  piece(beerPivot, 0, '#8c4814', 0, 0.062, 0, 0.032, 0.038, 0.032); // shoulder taper
  piece(beerPivot, 1, '#9e541a', 0, 0.102, 0, 0.013, 0.072, 0.013); // bottleneck
  piece(beerPivot, 1, '#d4a240', 0, 0.141, 0, 0.0155, 0.012, 0.0155); // foil lip

  // --- Detailed Campus Bicycle + Front Basket ---
  const crank = new Group();
  crank.position.set(0, 0.32, 0);
  bike.add(crank);
  // Chainring + crank arms + pedals
  piece(crank, 1, '#b8b4aa', 0.045, 0, 0, 0.095, 0.016, 0.095).rotation.z = Math.PI / 2;
  rod(crank, [-0.14, -0.14, 0], [-0.14, 0, 0], 0.018, '#a4a098');
  rod(crank, [0.14, 0, 0], [0.14, 0.14, 0], 0.018, '#a4a098');
  piece(crank, 3, '#33302b', -0.19, -0.14, 0, 0.095, 0.026, 0.07);
  piece(crank, 3, '#33302b', 0.19, 0.14, 0, 0.095, 0.026, 0.07);

  let bikeHex: string = FALL_BIKE_COLORS[Math.floor(Math.random() * FALL_BIKE_COLORS.length)]!;
  // Diamond frame tubes + chainstays/seatstays + seatpost + fenders
  const frameTubes: [number[], number[], number][] = [
    [[0, 0.35, 0.56], [0, 0.32, 0], 0.022], // chainstay
    [[0, 0.35, 0.56], [0, 0.78, 0.17], 0.020], // seatstay
    [[0, 0.78, 0.17], [0, 0.32, 0], 0.027], // seat tube
    [[0, 0.32, 0], [0, 0.76, -0.46], 0.029], // down tube
    [[0, 0.78, 0.17], [0, 0.83, -0.45], 0.026], // top tube
    [[0, 0.85, -0.45], [0, 0.72, -0.47], 0.031], // head tube
  ];
  for (const [a, b, r] of frameTubes) rod(bike, a, b, r, bikeHex, true);
  // Chrome seatpost + brown leather commuter saddle + saddle rails
  rod(bike, [0, 0.78, 0.17], [0, 0.88, 0.19], 0.017, '#c2beb2');
  piece(bike, 0, '#6a402c', 0, 0.90, 0.18, 0.105, 0.048, 0.165);
  // Rear luggage rack + mudguard fender
  piece(bike, 3, '#2d2d2b', 0, 0.74, 0.56, 0.14, 0.022, 0.36);
  rod(bike, [0.06, 0.36, 0.56], [0.06, 0.74, 0.66], 0.009, '#44423f');
  rod(bike, [-0.06, 0.36, 0.56], [-0.06, 0.74, 0.66], 0.009, '#44423f');
  piece(bike, 3, bikeHex, 0, 0.69, 0.45, 0.075, 0.022, 0.28, true).rotation.x = -0.35;

  // Steering assembly: front fork blades, stem, swept handlebars, grips, bell, headlight & woven basket
  rod(bars, [0, 0.35, 0], [0, 0.72, 0.09], 0.024, bikeHex, true);
  rod(bars, [-0.04, 0.35, 0], [-0.015, 0.71, 0.09], 0.017, bikeHex, true);
  rod(bars, [0.04, 0.35, 0], [0.015, 0.71, 0.09], 0.017, bikeHex, true);
  piece(bars, 3, bikeHex, 0, 0.70, 0.05, 0.075, 0.022, 0.24, true).rotation.x = 0.32; // front fender
  rod(bars, [0, 0.72, 0.09], [0, 0.98, 0.12], 0.019, '#c6c2b6'); // stem
  rod(bars, [-0.26, 0.97, 0.13], [0.26, 0.97, 0.13], 0.021, '#c6c2b6'); // bar
  // Brown leather handlebar grips + chrome bell + warm headlight
  rod(bars, [-0.28, 0.97, 0.15], [-0.18, 0.97, 0.13], 0.027, '#5c3826');
  rod(bars, [0.28, 0.97, 0.15], [0.18, 0.97, 0.13], 0.027, '#5c3826');
  piece(bars, 0, '#d8d4c6', -0.14, 1.00, 0.12, 0.024, 0.022, 0.024); // bell
  piece(bars, 1, '#26282b', 0, 0.79, -0.05, 0.028, 0.06, 0.028).rotation.x = Math.PI / 2;
  piece(bars, 0, '#ffe8aa', 0, 0.79, -0.08, 0.026, 0.026, 0.015); // headlamp lens

  // Small front wicker basket + straps + notebook & autumn apple inside
  const basket = new Group();
  basket.position.set(0, 0.85, -0.10);
  bars.add(basket);
  piece(basket, 3, '#a47949', 0, -0.09, 0, 0.27, 0.024, 0.20); // basket floor
  piece(basket, 3, '#b58752', 0, 0, -0.095, 0.28, 0.17, 0.022); // front wall
  piece(basket, 3, '#b58752', 0, 0, 0.095, 0.28, 0.17, 0.022); // back wall
  piece(basket, 3, '#9a6e41', -0.135, 0, 0, 0.022, 0.17, 0.20); // left wall
  piece(basket, 3, '#9a6e41', 0.135, 0, 0, 0.022, 0.17, 0.20); // right wall
  piece(basket, 3, '#7b5530', 0, 0.09, 0, 0.30, 0.022, 0.22); // rim lip (open middle via inset props)
  // Basket contents: maroon UMass notebook & autumn apple
  piece(basket, 3, MAROON, -0.04, 0.04, 0.01, 0.14, 0.13, 0.04).rotation.z = 0.18;
  piece(basket, 0, '#c83424', 0.07, 0.09, -0.02, 0.042, 0.042, 0.042);

  // Wheels: dark rubber tire, metallic rim, hub & 8 spokes each
  for (const wheel of wheels) {
    piece(wheel, 2, '#242522', 0, 0, 0, 1, 1, 1).rotation.y = Math.PI / 2;
    piece(wheel, 2, '#b9b6ac', 0, 0, 0, 0.87, 0.87, 0.55).rotation.y = Math.PI / 2;
    piece(wheel, 1, '#9e9b91', 0, 0, 0, 0.032, 0.09, 0.032).rotation.z = Math.PI / 2;
    for (let i = 0; i < 8; i++) {
      const y = 0.28 * Math.cos((i * Math.PI) / 8),
        z = 0.28 * Math.sin((i * Math.PI) / 8);
      rod(wheel, [0, -y, -z], [0, y, z], 0.0055, '#c6c3b6');
    }
  }

  const meshes = parts.map((items, i) => {
    const mesh = new InstancedMesh(geometries[i]!, material, items.length);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  });
  const model = new Group();
  model.add(...meshes);

  let previousMode: boolean | undefined;
  let previousBeer: boolean | undefined;
  let colorDirty = true;

  function randomizeBikeColor() {
    const pool = FALL_BIKE_COLORS.filter(hex => hex !== bikeHex);
    bikeHex = pool[Math.floor(Math.random() * pool.length)]!;
    const next = new Color(bikeHex);
    for (const groupParts of parts) {
      for (const p of groupParts) {
        if (p.paintable) p.color.copy(next);
      }
    }
    colorDirty = true;
  }

  // Reusable math vectors for 2-bone leg IK and handlebar arm aim on the bike.
  const hipWorld = new Vector3();
  const gripTarget = new Vector3();
  const shoulderWorld = new Vector3();
  const armDelta = new Vector3();
  const downAxis = new Vector3(0, -1, 0);

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const smoothstep = (t: number) => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  };

  function animate(input: AvatarPoseInput) {
    const { riding, phase, steer, lean, strideAmp, sprinting, airHeight, airPitch, landDip } = input;
    const hasBeer = Boolean(input.hasBeer);
    const grab = Math.max(0, Math.min(1, input.grabAnim ?? 0));
    const drink = Math.max(0, Math.min(1, input.drinkAnim ?? 0));
    const finish = Math.max(0, Math.min(1, input.drinkFinish ?? 0));
    const showBeer = hasBeer || (grab > 0.22 && grab < 1) || drink > 0;
    const airborne = airHeight > 0.02;

    const grabBell = grab > 0 ? Math.sin(Math.PI * smoothstep(grab)) : 0;
    const drinkBlend = drink > 0 ? smoothstep(drink / 0.34) : finish > 0 ? 1 - smoothstep(finish) : 0;
    const pourBlend = drink > 0 ? smoothstep((drink - 0.24) / 0.32) : finish > 0 ? Math.max(0, 1 - finish * 2.2) : 0;
    const gulpBob = drink > 0.32 ? Math.sin((drink - 0.32) * 32) * 0.035 * pourBlend : 0;

    if (riding) {
      const crouch = sprinting ? -0.34 : -0.18;
      const standBoost = (sprinting ? 0.045 : 0) + (airborne ? 0.06 : 0) - landDip * 0.45;
      body.position.set(0, standBoost + Math.sin(phase * 0.9) * (sprinting ? 0.022 : 0.010), 0.19);
      body.rotation.set(0, 0, 0);
      torso.rotation.set(crouch + airPitch * 0.3 + 0.08 * pourBlend - 0.12 * grabBell, 0.14 * grabBell, 0);
      headGroup.rotation.set(-crouch * 0.65 + 0.40 * pourBlend - 0.12 * grabBell + gulpBob, -0.08 * grabBell, 0);

      root.rotation.set(airPitch, 0, -lean);
      bike.position.set(0, -landDip * 0.25, 0);
      bars.rotation.y = -steer;
      wheels.forEach(w => (w.rotation.x = -phase));
      const crankAngle = -phase * 0.45;
      crank.rotation.x = crankAngle;

      // 2-bone leg IK onto the actual spinning pedals.
      root.updateMatrixWorld(true);
      for (const [i, leg] of legs.entries()) {
        const side = i === 0 ? -1 : 1;
        const pedalY = 0.32 + side * 0.14 * Math.cos(crankAngle);
        const pedalZ = side * 0.14 * Math.sin(crankAngle);
        hipWorld.set(side * 0.105, 0.92 + body.position.y, body.position.z);
        const dy = pedalY - hipWorld.y;
        const dz = pedalZ - hipWorld.z;
        const dist = Math.max(0.14, Math.min(thighLen + shinLen - 0.015, Math.hypot(dy, dz)));
        const cosKnee = (thighLen * thighLen + shinLen * shinLen - dist * dist) / (2 * thighLen * shinLen);
        const kneeInterior = Math.acos(Math.max(-1, Math.min(1, cosKnee)));
        const cosHipOffset = (thighLen * thighLen + dist * dist - shinLen * shinLen) / (2 * thighLen * dist);
        const hipOffset = Math.acos(Math.max(-1, Math.min(1, cosHipOffset)));
        // Target angle measured forward (-Z) from straight down (-Y).
        const toPedal = Math.atan2(-dz, -dy);
        leg.rotation.set(toPedal + hipOffset, 0, 0);
        shins[i]!.rotation.set(-(Math.PI - kneeInterior), 0, 0);
      }

      // Aim arms onto the turning handlebar grips (left hand stays on bars during one-handed drink/carry).
      torso.updateMatrixWorld(true);
      bars.updateMatrixWorld(true);
      for (const [i, arm] of arms.entries()) {
        const side = i === 0 ? -1 : 1;
        gripTarget.set(side * 0.23, 0.97, 0.13).applyMatrix4(bars.matrix);
        // Convert grip target into torso space to find pitch/yaw from shoulder.
        shoulderWorld.copy(arm.position).applyMatrix4(torso.matrix).add(body.position);
        armDelta.subVectors(gripTarget, shoulderWorld);
        const reach = armDelta.length();
        const bend = Math.max(0.22, 0.72 - (reach - 0.36) * 0.9);
        const pitchForward = Math.atan2(-armDelta.z, -armDelta.y) - torso.rotation.x;
        const yawOut = Math.atan2(armDelta.x, Math.hypot(armDelta.y, armDelta.z));
        arm.rotation.set(pitchForward - bend * 0.48, 0, yawOut);
        forearms[i]!.rotation.set(bend, 0, 0);
        void downAxis;
      }
    } else {
      const bob = airborne ? 0 : Math.abs(Math.sin(phase)) * (sprinting ? 0.042 : 0.022) * strideAmp;
      const forwardLean = airborne ? -0.14 : -(sprinting ? 0.22 : 0.07) * strideAmp;
      body.position.set(0, bob - landDip * 0.55, 0);
      body.rotation.set(0, 0, 0);
      torso.rotation.set(
        forwardLean + 0.10 * pourBlend - 0.14 * grabBell,
        Math.sin(phase) * (sprinting ? 0.14 : 0.07) * strideAmp + 0.16 * grabBell,
        0,
      );
      headGroup.rotation.set(-forwardLean * 0.7 + 0.42 * pourBlend - 0.14 * grabBell + gulpBob, -torso.rotation.y * 0.5, 0);
      root.rotation.set(0, 0, 0);

      for (const [i, leg] of legs.entries()) {
        const opp = i === 0 ? 0 : Math.PI;
        const side = i === 0 ? -1 : 1;
        if (airborne) {
          leg.rotation.set(0.55, 0, 0);
          shins[i]!.rotation.set(-0.92, 0, 0);
          arms[i]!.rotation.set(0.42, 0, side * 0.28);
          forearms[i]!.rotation.set(0.45, 0, 0);
        } else {
          const swing = Math.sin(phase + opp);
          const lift = Math.max(0, -Math.cos(phase + opp));
          const maxHip = sprinting ? 0.82 : 0.54;
          leg.rotation.set(strideAmp * maxHip * swing + landDip * 0.45, 0, 0);
          shins[i]!.rotation.set(-(strideAmp * (0.08 + (sprinting ? 0.78 : 0.48) * lift) + landDip * 0.9), 0, 0);
          arms[i]!.rotation.set(-strideAmp * (sprinting ? 0.72 : 0.44) * swing, 0, side * 0.06);
          forearms[i]!.rotation.set(0.16 + strideAmp * (sprinting ? 0.75 : 0.34), 0, 0);
        }
      }
    }

    // Override right arm when grabbing, carrying, or chugging a beer (blends smoothly from idle/bike IK).
    if (showBeer || drinkBlend > 0 || grabBell > 0) {
      const baseRx = arms[1]!.rotation.x;
      const baseRy = arms[1]!.rotation.y;
      const baseRz = arms[1]!.rotation.z;
      const baseForeRx = forearms[1]!.rotation.x;

      let restRx = baseRx,
        restRy = baseRy,
        restRz = baseRz,
        restForeRx = baseForeRx;
      if (hasBeer) {
        if (riding) {
          restRx = 0.46 - torso.rotation.x * 0.45 + Math.sin(phase * 0.5) * 0.03;
          restRy = 0.08;
          restRz = 0.10 + steer * 0.15;
          restForeRx = 1.06;
        } else if (sprinting) {
          restRx = 0.38 - torso.rotation.x * 0.5 + Math.sin(phase + Math.PI) * 0.14;
          restRy = 0.12;
          restRz = 0.09;
          restForeRx = 1.24 + Math.cos(phase) * 0.06;
        } else {
          restRx = 0.25 - torso.rotation.x * 0.4 - strideAmp * 0.10 * Math.sin(phase + Math.PI);
          restRy = 0.08;
          restRz = 0.08;
          restForeRx = 1.04 + strideAmp * 0.08;
        }
      }

      const drinkRx = 1.46 - torso.rotation.x;
      const drinkRy = 0.84;
      const drinkRz = -0.08;
      const drinkForeRx = 1.78 + 0.05 * pourBlend + gulpBob;

      let armRx = lerp(restRx, drinkRx, drinkBlend);
      let armRy = lerp(restRy, drinkRy, drinkBlend);
      let armRz = lerp(restRz, drinkRz, drinkBlend);
      let foreRx = lerp(restForeRx, drinkForeRx, drinkBlend);

      if (grabBell > 0) {
        const grabRx = 0.96 - torso.rotation.x * 0.4;
        armRx = lerp(armRx, grabRx, grabBell);
        armRy = lerp(armRy, -0.06, grabBell);
        armRz = lerp(armRz, 0.06, grabBell);
        foreRx = lerp(foreRx, 0.24, grabBell);
      }

      arms[1]!.rotation.set(armRx, armRy, armRz);
      forearms[1]!.rotation.set(foreRx, 0, 0);

      // Keep the bottle upright during carry/run/bike, then tip smoothly to lips while chugging.
      const totalPitch = torso.rotation.x + armRx + foreRx;
      beerPivot.rotation.set(-totalPitch - 0.10 + 1.25 * pourBlend + gulpBob * 2.2, 0, 0);
    }

    root.updateMatrixWorld(true);
    const updateColors = colorDirty || riding !== previousMode || showBeer !== previousBeer;
    parts.forEach((items, i) => {
      const mesh = meshes[i]!;
      let n = 0;
      for (const part of items) {
        if ((riding || !part.bikePart) && (showBeer || !part.beerPart)) {
          mesh.setMatrixAt(n, part.pose.matrixWorld);
          if (updateColors) mesh.setColorAt(n, part.color);
          n++;
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor && updateColors) mesh.instanceColor.needsUpdate = true;
    });
    colorDirty = false;
    previousMode = riding;
    previousBeer = showBeer;
  }

  return {
    model,
    randomizeBikeColor,
    animate,
    dispose() {
      meshes.forEach(m => m.dispose());
      geometries.forEach(g => g.dispose());
      material.dispose();
    },
  };
}
