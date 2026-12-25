import { poseSki, type SkiMotion } from './shot-ski';
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  Vector4,
} from 'three';
import type { FigureLimbs } from '../engine/figure-shadows';
import { FIGURE_LIMBS } from '../engine/surface-shading';
import { HORIZON_FOG_GLSL, HORIZON_FOG_UNIFORMS, patchHorizonFog } from '../engine/horizon-fog';
import { createCharacterBadges } from './character-badges';
import type { CharacterId } from './index';
import { skatePushProfile, type SkateTrick } from './skate-physics';

/** Curated New England fall enamel finishes for the campus bicycle. */
export const FALL_BIKE_COLORS = [
  '#9e2422', // Autumn crimson
  '#c95424', // Burnt copper
  '#2d5842', // New England pine
  '#c48a25', // Harvest mustard
  '#334f68', // Slate indigo
  '#613143', // Mulberry plum
] as const;

export type Friend = 'Shrey' | 'Ben' | 'Nate';
const friendScale = { Shrey: 1.75 / 1.78, Ben: 1.80 / 1.78, Nate: 1.98 / 1.755 };

export interface AvatarPoseInput {
  skiMotion?: SkiMotion;
  glance?: number;
  character: CharacterId;
  riding: boolean;
  skating?: boolean;
  skatePushPhase?: number;
  skatePushAmount?: number;
  skateFlipTrick?: SkateTrick;
  skateFlipProgress?: number;
  skateGrind?: boolean;
  skateGrindTrick?: string;
  snowRig?: 'ski' | 'snowboard' | undefined;
  snowGrind?: boolean;
  snowTrick?: string | undefined;
  snowTrickSpin?: number;
  seated?: boolean;
  swimming?: boolean;
  onPondIce?: boolean;
  phase: number;
  steer: number;
  lean: number;
  strideAmp: number;
  sprinting: boolean;
  airHeight: number;
  airPitch: number;
  landDip: number;
  transformSpin?: number;
  transformPop?: number;
  hasBeer?: boolean;
  hasJoint?: boolean;
  puffAnim?: number;
  grabAnim?: number;
  drinkAnim?: number;
  drinkFinish?: number;
  hasFootball?: boolean;
  wavePhase?: number;
  hasBasketball?: boolean;
  basketballCharge?: number;
  basketballRelease?: number;
  hasLobster?: boolean;
  throwCharge?: number;
  throwRelease?: number;
  spikeAnim?: number;
  shotCharge?: number;
  shotRelease?: number;
  hasPuck?: boolean;
  parachuting?: boolean;
  parachuteOpen?: number;
  parachuteBank?: number;
}

type PartBucket = CharacterId | 'bike' | 'skate' | 'skis' | 'skiPoles' | 'snowboard' | 'parachute' | 'beer' | 'joint' | 'stick' | 'puck' | 'footballBall' | 'basketballItem' | 'lobsterItem';

/**
 * Playable UMass characters (Sam the Minuteman, Cale Makar #16, Cady Coleman EMU,
 * and automatic McGuirk Stadium Football Player #13) + commuter bicycle rendered in
 * 4 batched InstancedMeshes (`children[0..3]`) plus shared crisp jersey/suit badges.
 */
export function createAvatar(footballUniform?: { number: number; skin: string }, friend?: Friend) {
  const root = new Group();
  root.scale.setScalar(0.91);

  const body = new Group();
  const torso = new Group();
  const headGroup = new Group();
  const bike = new Group();
  const skateboard = new Group();
  const boardSpinGroup = new Group();
  const skiGroup = new Group();
  const skiPolePivots = [new Group(), new Group()];
  const snowboardGroup = new Group();
  const parachuteGroup = new Group();
  const bars = new Group();
  const wheels = [new Group(), new Group()];
  const legs = [new Group(), new Group()];
  const shins = [new Group(), new Group()];
  const arms = [new Group(), new Group()];
  const forearms = [new Group(), new Group()];
  const beerPivot = new Group();
  const jointPivot = new Group();
  const jointTip = new Object3D();
  jointPivot.add(jointTip);
  const stickPivot = new Group();
  const ballPivot = new Group();
  const lobsterPivot = new Group();

  root.add(body, bike, skateboard, skiGroup, snowboardGroup, parachuteGroup);
  skateboard.add(boardSpinGroup);
  boardSpinGroup.position.set(0, 0.085, 0);
  parachuteGroup.position.set(0, 1.36, 0.05);
  body.add(torso, ...legs);
  torso.add(headGroup, ...arms);
  arms.forEach((a, i) => a.add(forearms[i]!));
  forearms[0]!.add(skiPolePivots[0]!);
  forearms[1]!.add(beerPivot, jointPivot, stickPivot, ballPivot, lobsterPivot, skiPolePivots[1]!);
  legs.forEach((l, i) => l.add(shins[i]!));

  bike.add(bars, wheels[0]!);
  bars.add(wheels[1]!);
  bars.position.z = -0.56;
  wheels[0]!.position.set(0, 0.35, 0.56);
  wheels[1]!.position.y = 0.35;

  /** 1 for the player: the camera follows them, so they hold still on screen while the world streams past. */
  const carried = { value: 0 };
  const material = patchHorizonFog(new MeshLambertMaterial(), { rough: 0.8, carried });
  const geometries = [
    new SphereGeometry(1, 12, 10),
    new CylinderGeometry(1, 1, 1, 8),
    new TorusGeometry(0.32, 0.032, 8, 28),
    new BoxGeometry(1, 1, 1),
  ];

  interface Part {
    pose: Object3D;
    color: Color;
    bucket: PartBucket;
    paintable: boolean;
  }
  const parts: Part[][] = [[], [], [], []];

  function addBuilder(bucket: PartBucket) {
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
      parts[kind]!.push({ pose, color: new Color(color), bucket, paintable });
      return pose;
    }

    function rod(parent: Group, a: number[], b: number[], r: number, color: string, paintable = false) {
      const start = new Vector3(...a),
        end = new Vector3(...b),
        mid = start.clone().lerp(end, 0.5);
      const p = piece(parent, 1, color, mid.x, mid.y, mid.z, r, start.distanceTo(end), r, paintable);
      p.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.sub(start).normalize());
      return p;
    }

    return { piece, rod };
  }

  const MAROON = '#7d161a';
  const DARK_MAROON = '#5a0f12';
  const CREAM = '#f4ebd9';
  const WHITE = '#f3f2ee';
  const SILVER_GREY = '#9a9ca2';
  const BLACK = '#1d1e20';

  const thighLen = 0.40;
  const shinLen = 0.38;
  const upperArmLen = 0.28;
  const forearmLen = 0.26;

  torso.position.set(0, 0.96, 0);
  headGroup.position.set(0, 0.56, -0.01);
  for (const [i, leg] of legs.entries()) {
    const side = i === 0 ? -1 : 1;
    leg.position.set(side * 0.105, 0.92, 0);
    shins[i]!.position.y = -thighLen;
    arms[i]!.position.set(side * 0.235, 0.38, 0);
    forearms[i]!.position.y = -upperArmLen;
  }

  // =========================================================================
  // 0) SAM (Default UMass Amherst student: maroon hoodie, backpack, jeans, cap)
  // =========================================================================
  if (friend) {
    const { piece, rod } = addBuilder('sam');
    const shrey = friend === 'Shrey', nate = friend === 'Nate';
    const skin = shrey ? '#bc805b' : nate ? '#f1bc9c' : '#e9ab82';
    const hair = shrey ? '#19171a' : '#4b3027';
    const shirt = shrey ? '#20294b' : nate ? '#547db1' : '#2b2b30';
    const pants = nate ? '#323b4d' : '#465570';
    piece(torso, 0, shirt, 0, 0.24, 0, nate ? 0.244 : 0.212, 0.29, 0.145);
    piece(torso, 3, pants, 0, -0.012, 0, 0.352, 0.10, 0.221);
    piece(torso, 1, shirt, 0, 0.12, 0, 0.173, 0.26, 0.14);
    piece(headGroup, 1, skin, 0, -0.05, 0, 0.065, 0.12, 0.065);
    piece(headGroup, 0, skin, 0, 0.10, 0, 0.135, 0.155, 0.14);
    if (!nate) {
      piece(headGroup, 0, hair, 0, 0.197, 0.014, 0.149, 0.085, 0.146);
      for (let k = -2; k <= 2; k++) {
        piece(headGroup, 0, hair, k * 0.047, 0.205 + 0.012 * Math.sin(k * 2), -0.092, 0.052, 0.052, 0.056);
      }
    }
    if (!shrey) {
      piece(headGroup, 0, hair, 0, nate ? 0.005 : 0.001, -0.041, 0.113, nate ? 0.083 : 0.055, 0.095);
      piece(headGroup, 0, hair, 0, 0.054, -0.131, 0.058, 0.012, 0.008);
    } else {
      piece(torso, 1, WHITE, 0, 0.47, 0, 0.122, 0.05, 0.114);
      piece(torso, 3, WHITE, -0.094, 0.32, -0.125, 0.056, 0.054, 0.012);
      piece(torso, 3, MAROON, -0.094, 0.32, -0.134, 0.042, 0.034, 0.01);
    }
    piece(headGroup, 0, skin, 0, 0.083, -0.136, 0.018, 0.021, 0.02);
    for (const [i, leg] of legs.entries()) {
      const side = i ? 1 : -1;
      piece(headGroup, 0, skin, side * 0.133, 0.086, 0, 0.023, 0.035, 0.02);
      piece(headGroup, 0, BLACK, side * 0.05, 0.107, -0.133, 0.012, 0.016, 0.009);
      piece(headGroup, 3, hair, side * 0.05, 0.145, -0.13, 0.049, 0.009, 0.01);
      piece(headGroup, 3, shrey ? '#883e37' : WHITE, side * 0.018, 0.035, -0.134, 0.038, 0.009, 0.008).rotation.z = side * 0.2;
      if (nate || shrey) {
        const frame = nate ? '#535664' : '#181827';
        piece(headGroup, 2, frame, side * 0.056, 0.11, -0.147, 0.149, 0.112, 0.13);
        piece(headGroup, 3, frame, side * 0.011, 0.117, -0.148, 0.024, 0.01, 0.009);
        piece(headGroup, 3, frame, side * 0.12, 0.12, -0.07, 0.009, 0.009, 0.16).rotation.y = side * 0.19;
      }
      if (!shrey) piece(headGroup, 0, hair, side * 0.099, 0.055, -0.047, 0.032, 0.083, 0.053);
      if (!shrey && !nate) piece(headGroup, 0, hair, side * 0.12, 0.137, 0.051, 0.04, 0.095, 0.087);
      if (shrey) piece(torso, 3, WHITE, side * 0.052, 0.44, -0.095, 0.078, 0.068, 0.027).rotation.z = side * 0.48;
      rod(leg, [0, 0, 0], [0, -thighLen, 0], 0.079, pants);
      piece(leg, 0, pants, 0, -thighLen, 0, 0.078, 0.078, 0.078);
      rod(shins[i]!, [0, 0, 0], [0, -shinLen, 0], 0.066, pants);
      piece(shins[i]!, 3, BLACK, 0, -0.43, -0.04, 0.123, 0.102, 0.22);
      piece(shins[i]!, 3, WHITE, 0, -0.49, -0.04, 0.127, 0.035, 0.23);
      piece(arms[i]!, 0, shirt, 0, 0, 0, 0.076, 0.076, 0.076);
      rod(arms[i]!, [0, 0, 0], [0, -upperArmLen, 0], 0.058, shrey ? shirt : skin);
      rod(arms[i]!, [0, 0, 0], [0, -0.16, 0], 0.074, shirt);
      piece(arms[i]!, 0, shrey ? shirt : skin, 0, -upperArmLen, 0, 0.054, 0.054, 0.054);
      rod(forearms[i]!, [0, 0, 0], [0, -forearmLen, 0], 0.05, shrey ? shirt : skin);
      piece(forearms[i]!, 0, skin, 0, -0.30, 0, 0.048, 0.064, 0.043);
    }
  } else {
    const { piece, rod } = addBuilder('sam');
    const S_MAROON = '#881c1c';
    const SKIN = '#c88e66';
    const JEANS = '#2c3d55';
    const HAIR = '#2f241d';

    piece(torso, 0, S_MAROON, 0, 0.25, 0, 0.21, 0.29, 0.145);
    piece(torso, 3, S_MAROON, 0, 0.04, 0, 0.34, 0.08, 0.22);
    piece(torso, 3, '#6e1414', 0, 0.14, -0.132, 0.20, 0.12, 0.03);
    piece(torso, 0, '#721616', 0, 0.45, 0.06, 0.15, 0.08, 0.13);
    piece(torso, 1, CREAM, -0.045, 0.36, -0.135, 0.009, 0.14, 0.009);
    piece(torso, 1, CREAM, 0.045, 0.36, -0.135, 0.009, 0.14, 0.009);
    piece(torso, 3, CREAM, 0, 0.30, -0.141, 0.21, 0.04, 0.015);
    piece(torso, 3, '#3c4839', 0, 0.24, 0.17, 0.28, 0.34, 0.13);
    piece(torso, 3, '#52604c', 0, 0.17, 0.24, 0.22, 0.16, 0.04);
    piece(torso, 3, '#c89e64', 0, 0.34, 0.23, 0.10, 0.03, 0.03);
    for (const s of [-1, 1]) {
      piece(torso, 3, '#2d342b', s * 0.12, 0.26, -0.01, 0.045, 0.34, 0.25);
    }

    piece(headGroup, 1, SKIN, 0, -0.05, 0, 0.062, 0.11, 0.062);
    piece(headGroup, 0, SKIN, 0, 0.10, 0, 0.135, 0.155, 0.14);
    piece(headGroup, 0, SKIN, -0.132, 0.09, 0.01, 0.025, 0.038, 0.028);
    piece(headGroup, 0, SKIN, 0.132, 0.09, 0.01, 0.025, 0.038, 0.028);
    piece(headGroup, 0, HAIR, 0, 0.13, 0.04, 0.138, 0.115, 0.118);
    for (const s of [-1, 1]) {
      piece(headGroup, 0, '#1e1b18', s * 0.046, 0.11, -0.132, 0.016, 0.019, 0.012);
      piece(headGroup, 3, HAIR, s * 0.046, 0.138, -0.131, 0.036, 0.010, 0.012);
    }
    piece(headGroup, 0, '#b57852', 0, 0.085, -0.145, 0.018, 0.022, 0.020);
    piece(headGroup, 3, '#8b4d3e', 0, 0.038, -0.132, 0.048, 0.012, 0.012);
    piece(headGroup, 0, S_MAROON, 0, 0.18, 0.005, 0.142, 0.088, 0.145);
    piece(headGroup, 0, CREAM, 0, 0.258, 0.005, 0.018, 0.012, 0.018);
    piece(headGroup, 3, S_MAROON, 0, 0.158, -0.145, 0.18, 0.018, 0.14).rotation.x = 0.12;
    piece(headGroup, 3, CREAM, 0, 0.185, -0.132, 0.055, 0.035, 0.012);

    for (const [i, leg] of legs.entries()) {
      const shin = shins[i]!;
      rod(leg, [0, 0, 0], [0, -thighLen, 0], 0.078, JEANS);
      piece(leg, 0, JEANS, 0, -thighLen, 0, 0.072, 0.072, 0.072);
      rod(shin, [0, 0, 0], [0, -shinLen, 0], 0.064, JEANS);
      piece(shin, 3, S_MAROON, 0, -shinLen - 0.04, -0.04, 0.11, 0.075, 0.22);
      piece(shin, 3, CREAM, 0, -shinLen - 0.085, -0.04, 0.116, 0.025, 0.23);
      piece(shin, 3, CREAM, 0, -shinLen - 0.05, -0.145, 0.106, 0.045, 0.045);

      const arm = arms[i]!;
      const forearm = forearms[i]!;
      piece(arm, 0, S_MAROON, 0, 0, 0, 0.07, 0.07, 0.07);
      rod(arm, [0, 0, 0], [0, -upperArmLen, 0], 0.058, S_MAROON);
      piece(arm, 0, S_MAROON, 0, -upperArmLen, 0, 0.054, 0.054, 0.054);
      rod(forearm, [0, 0, 0], [0, -forearmLen, 0], 0.048, S_MAROON);
      piece(forearm, 3, CREAM, 0, -forearmLen + 0.015, 0, 0.088, 0.026, 0.088);
      piece(forearm, 0, SKIN, 0, -forearmLen - 0.04, -0.01, 0.045, 0.058, 0.038);
    }
  }

  // =========================================================================
  // 1) SAM THE MINUTEMAN (Campus mascot — sculpted jaw, tricorn hat, colonial vest)
  // =========================================================================
  if (!friend) {
    const { piece, rod } = addBuilder('minuteman');
    const PALE_MASK = '#ebe6dc';
    const BREECHES = '#e5dcc5';
    const BRASS = '#d9ac46';

    // White colonial shirt core + maroon waistcoat + ruffled collar & cravat
    piece(torso, 0, WHITE, 0, 0.25, -0.015, 0.19, 0.285, 0.12);
    piece(torso, 3, MAROON, -0.095, 0.24, -0.01, 0.15, 0.36, 0.27); // left vest panel
    piece(torso, 3, MAROON, 0.095, 0.24, -0.01, 0.15, 0.36, 0.27); // right vest panel
    piece(torso, 3, MAROON, 0, 0.24, 0.08, 0.34, 0.38, 0.14); // vest back
    piece(torso, 3, MAROON, 0, 0.02, 0.04, 0.36, 0.12, 0.24); // waistcoat tails
    // Ruffled colonial jabot + maroon neck kerchief + brass buttons
    piece(torso, 3, WHITE, 0, 0.34, -0.145, 0.10, 0.16, 0.024);
    piece(torso, 0, MAROON, 0, 0.44, -0.11, 0.09, 0.05, 0.055);
    for (const y of [0.14, 0.22, 0.30]) piece(torso, 0, BRASS, -0.045, y, -0.146, 0.012, 0.012, 0.012);

    // Sculpted pale mascot head + strong square jaw & dimpled cleft chin
    piece(headGroup, 1, PALE_MASK, 0, -0.05, 0, 0.068, 0.11, 0.068);
    piece(headGroup, 0, PALE_MASK, 0, 0.125, 0, 0.155, 0.155, 0.145);
    piece(headGroup, 3, PALE_MASK, 0, 0.035, -0.028, 0.225, 0.145, 0.215); // heroic square jaw
    piece(headGroup, 0, PALE_MASK, -0.032, -0.02, -0.115, 0.052, 0.042, 0.048); // left chin lobe
    piece(headGroup, 0, PALE_MASK, 0.032, -0.02, -0.115, 0.052, 0.042, 0.048); // right chin lobe (cleft!)
    piece(headGroup, 0, '#1e1b18', 0, 0.13, 0.055, 0.156, 0.125, 0.122); // dark sideburns/back hair
    for (const s of [-1, 1]) {
      piece(headGroup, 3, '#1e1b18', s * 0.135, 0.09, 0.02, 0.035, 0.11, 0.09); // crisp sideburns
      piece(headGroup, 0, '#ffffff', s * 0.052, 0.125, -0.138, 0.028, 0.026, 0.015); // eye sclera
      piece(headGroup, 0, '#1d6fd6', s * 0.052, 0.125, -0.147, 0.018, 0.018, 0.012); // blue iris
      piece(headGroup, 0, BLACK, s * 0.052, 0.125, -0.153, 0.010, 0.011, 0.008); // pupil
      piece(headGroup, 3, BLACK, s * 0.052, 0.162, -0.141, 0.052, 0.016, 0.016).rotation.z = -s * 0.22; // stern brows
    }
    piece(headGroup, 0, PALE_MASK, 0, 0.095, -0.155, 0.025, 0.032, 0.034); // sculpted nose
    // Iconic big toothy mascot grin + tooth grid divider lines
    piece(headGroup, 3, '#2b1b18', 0, 0.032, -0.138, 0.128, 0.052, 0.014);
    piece(headGroup, 3, '#f7f7f2', 0, 0.032, -0.143, 0.114, 0.040, 0.012);
    for (const tx of [-0.036, -0.012, 0.012, 0.036]) {
      piece(headGroup, 3, '#55524d', tx, 0.032, -0.149, 0.004, 0.040, 0.006);
    }

    // Oversized Maroon & White Tricorn Hat (3 upturned brim wings + crisp white ribbon piping)
    piece(headGroup, 0, MAROON, 0, 0.215, 0.01, 0.175, 0.09, 0.175); // domed crown
    const hatAngles: [number, number, number, number, number][] = [
      // [x, z, rotY, rotX, width]
      [-0.125, -0.06, 0.92, -0.22, 0.34],
      [0.125, -0.06, -0.92, -0.22, 0.34],
      [0, 0.155, Math.PI, -0.26, 0.38],
    ];
    for (const [bx, bz, ry, rx, w] of hatAngles) {
      const brim = piece(headGroup, 3, MAROON, bx, 0.255, bz, w, 0.125, 0.028);
      brim.rotation.set(rx, ry, 0);
      const trim = piece(headGroup, 3, WHITE, bx, 0.312, bz, w * 1.01, 0.024, 0.034);
      trim.rotation.set(rx, ry, 0);
    }
    // Front tricorn point peak + white ribbon cockade accent
    piece(headGroup, 3, WHITE, 0, 0.235, -0.195, 0.055, 0.045, 0.035);

    // Legs (colonial cream breeches, white stockings, black buckle shoes) & white gloved hands
    for (const [i, leg] of legs.entries()) {
      const shin = shins[i]!;
      rod(leg, [0, 0, 0], [0, -thighLen, 0], 0.084, BREECHES);
      piece(leg, 0, BREECHES, 0, -thighLen, 0, 0.075, 0.075, 0.075);
      rod(shin, [0, 0, 0], [0, -shinLen, 0], 0.062, WHITE);
      piece(shin, 3, BLACK, 0, -shinLen - 0.045, -0.04, 0.115, 0.075, 0.23);
      piece(shin, 3, BRASS, 0, -shinLen - 0.025, -0.09, 0.055, 0.032, 0.015); // shoe buckle
      const arm = arms[i]!;
      const forearm = forearms[i]!;
      piece(arm, 0, WHITE, 0, 0, 0, 0.072, 0.072, 0.072);
      rod(arm, [0, 0, 0], [0, -upperArmLen, 0], 0.060, WHITE);
      piece(arm, 0, WHITE, 0, -upperArmLen, 0, 0.056, 0.056, 0.056);
      rod(forearm, [0, 0, 0], [0, -forearmLen, 0], 0.052, WHITE);
      piece(forearm, 3, WHITE, 0, -forearmLen + 0.018, 0, 0.095, 0.03, 0.095); // flared colonial cuff
      piece(forearm, 0, WHITE, 0, -forearmLen - 0.042, -0.01, 0.052, 0.064, 0.046); // mascot glove
    }
  }

  // =========================================================================
  // 2) CALE MAKAR #16 (UMass Hockey gear, maroon Bauer helmet, stick & ice skates)
  // =========================================================================
  if (!friend) {
    const { piece, rod } = addBuilder('makar');
    const SKIN = '#dca582';
    const HAIR = '#593e25';

    // White UMass Hockey Jersey with flat front/back chest panel (sits flush under MAKAR 16 badge)
    piece(torso, 3, WHITE, 0, 0.26, 0, 0.36, 0.38, 0.292);
    piece(torso, 3, MAROON, 0, 0.425, 0, 0.38, 0.09, 0.296); // maroon shoulder yoke
    piece(torso, 3, MAROON, 0, 0.46, -0.145, 0.14, 0.035, 0.02); // V-neck collar
    // Iconic horizontal maroon-grey-maroon hem bands around lower jersey
    piece(torso, 3, MAROON, 0, 0.115, 0, 0.368, 0.036, 0.298);
    piece(torso, 3, SILVER_GREY, 0, 0.078, 0, 0.368, 0.038, 0.298);
    piece(torso, 3, MAROON, 0, 0.041, 0, 0.368, 0.036, 0.298);

    // Head, sandy hair & Matte Maroon Bauer Hockey Helmet + clear visor + rear "16"
    piece(headGroup, 1, SKIN, 0, -0.05, 0, 0.064, 0.11, 0.064);
    piece(headGroup, 0, SKIN, 0, 0.098, 0, 0.132, 0.15, 0.136);
    piece(headGroup, 0, HAIR, 0, 0.13, 0.035, 0.135, 0.105, 0.115);
    for (const s of [-1, 1]) {
      piece(headGroup, 0, '#1e1b18', s * 0.044, 0.108, -0.129, 0.015, 0.017, 0.012);
      piece(headGroup, 3, HAIR, s * 0.044, 0.134, -0.128, 0.035, 0.009, 0.012);
      piece(headGroup, 3, MAROON, s * 0.125, 0.125, 0.015, 0.035, 0.11, 0.11); // helmet ear guards
    }
    piece(headGroup, 0, '#b57852', 0, 0.082, -0.141, 0.017, 0.021, 0.018);
    piece(headGroup, 3, '#9c6252', 0, 0.038, -0.128, 0.044, 0.011, 0.010);
    // Matte maroon hockey helmet dome + vent ridge + crisp clear visor bar + white back "16" stripes
    piece(headGroup, 0, MAROON, 0, 0.158, 0.008, 0.155, 0.118, 0.158);
    piece(headGroup, 3, DARK_MAROON, 0, 0.242, 0.01, 0.065, 0.035, 0.20);
    piece(headGroup, 3, '#cde8fa', 0, 0.124, -0.155, 0.195, 0.048, 0.025); // curved hockey visor
    piece(headGroup, 3, WHITE, 0, 0.088, 0.162, 0.055, 0.026, 0.012); // rear helmet #16 accent

    // Maroon hockey shorts, white hockey socks, hockey boots & steel ice skate blades + CCM gloves
    for (const [i, leg] of legs.entries()) {
      const shin = shins[i]!;
      rod(leg, [0, 0, 0], [0, -thighLen * 0.85, 0], 0.102, MAROON); // hockey pants
      piece(leg, 3, WHITE, (i === 0 ? -1 : 1) * 0.095, -0.18, -0.05, 0.022, 0.065, 0.065); // pants UMass stripe
      piece(leg, 0, WHITE, 0, -thighLen, 0, 0.072, 0.072, 0.072);
      rod(shin, [0, 0, 0], [0, -shinLen, 0], 0.066, WHITE); // white hockey socks
      piece(shin, 3, MAROON, 0, -0.14, 0, 0.142, 0.042, 0.142); // sock stripe
      // Hockey skate boot + white runner holder + gleaming steel blade
      piece(shin, 3, BLACK, 0, -shinLen - 0.032, -0.035, 0.108, 0.078, 0.22);
      piece(shin, 3, WHITE, 0, -shinLen - 0.082, -0.038, 0.055, 0.028, 0.22);
      piece(shin, 3, '#dce6ef', 0, -shinLen - 0.104, -0.042, 0.012, 0.022, 0.26); // steel ice blade!

      const arm = arms[i]!;
      const forearm = forearms[i]!;
      piece(arm, 0, MAROON, 0, 0, 0, 0.078, 0.078, 0.078); // shoulder pad cap
      rod(arm, [0, 0, 0], [0, -upperArmLen, 0], 0.064, WHITE);
      piece(arm, 0, WHITE, 0, -upperArmLen, 0, 0.060, 0.060, 0.060);
      rod(forearm, [0, 0, 0], [0, -forearmLen * 0.72, 0], 0.058, WHITE);
      // Forearm sleeve stripes + thick maroon/white CCM hockey glove
      piece(forearm, 3, MAROON, 0, -0.11, 0, 0.125, 0.028, 0.125);
      piece(forearm, 3, SILVER_GREY, 0, -0.14, 0, 0.125, 0.024, 0.125);
      piece(forearm, 3, WHITE, 0, -forearmLen + 0.04, 0, 0.112, 0.06, 0.112); // CCM cuff
      piece(forearm, 3, MAROON, 0, -forearmLen - 0.035, -0.015, 0.095, 0.105, 0.11); // padded hockey glove
    }

    // Composite Hockey Stick held in right hand (rendered only when Makar is skating/walking)
    const { piece: sPiece, rod: sRod } = addBuilder('stick');
    stickPivot.position.set(0, -forearmLen - 0.03, -0.02);
    // Angled cleanly down & across front-left ice
    sRod(stickPivot, [0.06, 0.42, -0.02], [-0.46, -0.92, -0.34], 0.015, '#23262c');
    sPiece(stickPivot, 3, WHITE, 0.04, 0.37, -0.02, 0.036, 0.11, 0.036); // white handle tape
    sPiece(stickPivot, 3, '#f2eee4', -0.58, -0.95, -0.36, 0.27, 0.065, 0.024).rotation.y = 0.22; // taped curved blade
  }
  const puckTarget = new Object3D();
  puckTarget.position.set(-0.63, -0.95, -0.44);
  stickPivot.add(puckTarget);
  const puckPose = new Object3D();
  puckPose.scale.set(0.068, 0.032, 0.068);
  parts[1]!.push({ pose: puckPose, color: new Color('#141619'), bucket: 'puck', paintable: false });

  // =========================================================================
  // 3) CADY COLEMAN (NASA White EMU Spacesuit, PLSS Backpack, Gold-trimmed EVA Helmet)
  // =========================================================================
  if (!friend) {
    const { piece, rod } = addBuilder('cady');
    const SUIT = '#f1f3f6';
    const SUIT_RING = '#c6cdd6';
    const GOLD_VISOR = '#d49a22';
    const SKIN = '#d8a280';
    const HAIR = '#4a3121';
    const NASA_RED = '#cc2a28';
    const NASA_BLUE = '#1d448f';

    // Puffy EMU torso + silver neck disconnect ring + chest Display & Control Module (DCM)
    piece(torso, 0, SUIT, 0, 0.25, 0, 0.225, 0.295, 0.165);
    piece(torso, 3, SUIT_RING, 0, 0.05, 0, 0.38, 0.075, 0.26); // waist bearing ring
    piece(torso, 1, '#a9b3be', 0, 0.47, -0.01, 0.135, 0.042, 0.135); // silver neck ring
    piece(torso, 3, '#e1e5eb', 0, 0.26, -0.155, 0.235, 0.165, 0.065); // DCM chest pack
    piece(torso, 3, NASA_RED, -0.07, 0.32, -0.188, 0.04, 0.022, 0.012);
    piece(torso, 3, NASA_BLUE, 0.06, 0.195, -0.188, 0.06, 0.022, 0.012);
    // Large chunky PLSS Life-Support Backpack + red stripe + top comms antenna
    piece(torso, 3, '#eceff3', 0, 0.29, 0.205, 0.34, 0.45, 0.175);
    piece(torso, 3, NASA_RED, -0.125, 0.47, 0.215, 0.07, 0.05, 0.18); // iconic red PLSS stripe (02-eva-spacesuit.jpg!)
    piece(torso, 1, '#9aa3ad', 0.13, 0.57, 0.23, 0.012, 0.16, 0.012); // comms antenna
    piece(torso, 3, '#c8cfd7', -0.08, 0.07, 0.24, 0.075, 0.06, 0.06); // left EVA thruster nozzle
    piece(torso, 3, '#c8cfd7', 0.08, 0.07, 0.24, 0.075, 0.06, 0.06); // right EVA thruster nozzle

    // Cady's face + short chestnut hair inside wide NASA white EVA helmet + metallic gold visor arc
    piece(headGroup, 1, SKIN, 0, -0.05, 0, 0.062, 0.10, 0.062);
    piece(headGroup, 0, SKIN, 0, 0.10, -0.01, 0.124, 0.14, 0.128);
    piece(headGroup, 0, HAIR, 0, 0.145, -0.005, 0.132, 0.095, 0.124); // short layered brown hair
    for (const s of [-1, 1]) {
      piece(headGroup, 0, '#2a221b', s * 0.042, 0.112, -0.122, 0.015, 0.017, 0.012);
      piece(headGroup, 3, HAIR, s * 0.042, 0.136, -0.121, 0.032, 0.008, 0.010);
    }
    piece(headGroup, 0, '#c08260', 0, 0.086, -0.133, 0.016, 0.018, 0.016);
    piece(headGroup, 3, '#a85950', 0, 0.042, -0.123, 0.042, 0.012, 0.010);
    // White outer EVA pressure helmet shell + gold sun-shield brow visor + dark side camera/lights
    piece(headGroup, 0, '#f4f5f8', 0, 0.135, 0.025, 0.195, 0.195, 0.185);
    piece(headGroup, 0, GOLD_VISOR, 0, 0.185, -0.045, 0.175, 0.105, 0.145); // lifted gold EVA sun visor
    for (const s of [-1, 1]) piece(headGroup, 3, '#7b828c', s * 0.195, 0.13, -0.02, 0.025, 0.06, 0.07);

    // Segmented pressurized arms/legs, US flag shoulder patch, EMU gloves & heavy lunar boots
    for (const [i, leg] of legs.entries()) {
      const side = i === 0 ? -1 : 1;
      const shin = shins[i]!;
      rod(leg, [0, 0, 0], [0, -thighLen, 0], 0.096, SUIT);
      piece(leg, 3, NASA_RED, side * 0.096, -0.18, 0, 0.025, 0.11, 0.06); // commander red stripe
      piece(leg, 0, SUIT_RING, 0, -thighLen, 0, 0.088, 0.075, 0.088); // knee bellow ring
      rod(shin, [0, 0, 0], [0, -shinLen, 0], 0.085, SUIT);
      piece(shin, 3, '#dce1e8', 0, -shinLen - 0.035, -0.04, 0.132, 0.085, 0.245); // EMU boot
      piece(shin, 3, '#848c96', 0, -shinLen - 0.086, -0.04, 0.136, 0.028, 0.252); // heavy tread sole

      const arm = arms[i]!;
      const forearm = forearms[i]!;
      piece(arm, 0, SUIT, 0, 0, 0, 0.088, 0.088, 0.088);
      if (side === -1) piece(arm, 3, NASA_BLUE, -0.086, -0.08, 0, 0.015, 0.055, 0.085); // US flag shoulder patch
      rod(arm, [0, 0, 0], [0, -upperArmLen, 0], 0.076, SUIT);
      piece(arm, 0, SUIT_RING, 0, -upperArmLen, 0, 0.072, 0.068, 0.072);
      rod(forearm, [0, 0, 0], [0, -forearmLen, 0], 0.068, SUIT);
      piece(forearm, 1, SUIT_RING, 0, -forearmLen + 0.015, 0, 0.066, 0.032, 0.066); // wrist disconnect ring
      piece(forearm, 0, '#e5e9ef', 0, -forearmLen - 0.042, -0.01, 0.056, 0.068, 0.048); // bulky EMU glove
    }
  }

  // =========================================================================
  // 4) UMASS FOOTBALL PLAYER #13 (Auto-equipped on McGuirk Field: helmet, pads, jersey)
  // =========================================================================
  if (!friend) {
    const { piece, rod } = addBuilder('football');
    const SKIN = footballUniform?.skin ?? '#c88c65';

    // Broad sculpted shoulder pads under maroon jersey + crisp white collar
    piece(torso, 3, MAROON, 0, 0.26, 0, 0.36, 0.38, 0.296); // jersey body (badges sit flush at +-0.156)
    piece(torso, 3, MAROON, 0, 0.42, 0, 0.56, 0.135, 0.315); // wide athletic shoulder pads!
    piece(torso, 3, WHITE, 0, 0.47, -0.145, 0.15, 0.038, 0.025); // crisp white collar

    // UMass Maroon Football Helmet with double white center stripes & maroon wire facemask
    piece(headGroup, 1, SKIN, 0, -0.05, 0, 0.068, 0.11, 0.068);
    piece(headGroup, 0, SKIN, 0, 0.095, 0, 0.135, 0.145, 0.135);
    piece(headGroup, 0, MAROON, 0, footballUniform ? 0.20 : 0.142, footballUniform ? 0.029 : 0.008, 0.172, footballUniform ? 0.136 : 0.168, 0.174);
    // Double white helmet racing stripes over crown -> back
    piece(headGroup, 3, WHITE, -0.024, footballUniform ? 0.230 : 0.165, 0.025, 0.020, footballUniform ? 0.21 : 0.30, 0.31);
    piece(headGroup, 3, WHITE, 0.024, footballUniform ? 0.230 : 0.165, 0.025, 0.020, footballUniform ? 0.21 : 0.30, 0.31);
    // White UMass side decal bars & maroon wire facemask cage + chinstrap
    for (const s of [-1, 1]) {
      piece(headGroup, 3, WHITE, s * 0.166, 0.15, 0.01, 0.016, 0.055, 0.11); // helmet UMass side script emblem
    }
    piece(headGroup, 3, DARK_MAROON, 0, 0.078, -0.172, 0.175, 0.016, 0.022); // top cage bar
    piece(headGroup, 3, DARK_MAROON, 0, 0.036, -0.174, 0.165, 0.016, 0.022); // bottom cage bar
    for (const x of [-0.078, -0.028, 0.028, 0.078]) {
      piece(headGroup, 3, DARK_MAROON, x, 0.056, -0.174, 0.014, 0.068, 0.016); // vertical cage bars
    }
    piece(headGroup, 3, WHITE, 0, 0.002, -0.145, 0.095, 0.035, 0.045); // chinstrap cup

    // White football pants w/ double maroon stripes, padded shoulders, white gloves & black cleats
    for (const [i, leg] of legs.entries()) {
      const side = i === 0 ? -1 : 1;
      const shin = shins[i]!;
      rod(leg, [0, 0, 0], [0, -thighLen, 0], 0.092, WHITE);
      piece(leg, 3, MAROON, side * 0.088, -0.19, 0, 0.018, 0.36, 0.036); // double pant stripes
      piece(leg, 0, WHITE, 0, -thighLen, 0, 0.082, 0.082, 0.082); // knee pad
      rod(shin, [0, 0, 0], [0, -shinLen, 0], 0.066, WHITE);
      piece(shin, 3, BLACK, 0, -shinLen - 0.04, -0.04, 0.115, 0.082, 0.235); // cleats
      piece(shin, 3, WHITE, side * 0.056, -shinLen - 0.04, -0.03, 0.012, 0.025, 0.10); // cleat stripe

      const arm = arms[i]!;
      const forearm = forearms[i]!;
      piece(arm, 0, MAROON, 0, 0, 0, 0.092, 0.086, 0.088); // broad shoulder sleeve
      piece(arm, 3, WHITE, 0, -0.08, 0, 0.145, 0.018, 0.145); // jersey double sleeve stripe 1
      piece(arm, 3, WHITE, 0, -0.115, 0, 0.145, 0.018, 0.145); // jersey double sleeve stripe 2
      rod(arm, [0, 0, 0], [0, -upperArmLen, 0], 0.062, SKIN);
      piece(arm, 0, SKIN, 0, -upperArmLen, 0, 0.054, 0.054, 0.054);
      rod(forearm, [0, 0, 0], [0, -forearmLen, 0], 0.050, SKIN);
      piece(forearm, 3, WHITE, 0, -forearmLen + 0.025, 0, 0.095, 0.035, 0.095); // wrist tape
      piece(forearm, 0, WHITE, 0, -forearmLen - 0.04, -0.01, 0.048, 0.060, 0.042); // receiver gloves
    }
  }

  // UMass #32. Sleeveless maroon uniform, high socks, and a rounded afro.
  if (!friend) {
    const { piece, rod } = addBuilder('basketball');
    const skin = '#77452e', hair = '#241b18';
    piece(torso, 3, MAROON, 0, 0.25, 0, 0.33, 0.45, 0.24);
    piece(torso, 3, WHITE, 0, 0.46, 0, 0.20, 0.023, 0.247);
    piece(headGroup, 0, skin, 0, 0.12, 0, 0.116, 0.147, 0.114);
    piece(headGroup, 0, hair, 0, 0.228, 0.018, 0.139, 0.106, 0.137);
    piece(headGroup, 0, skin, 0, 0.113, -0.106, 0.027, 0.028, 0.025);
    for (const [i, leg] of legs.entries()) {
      const side = i === 0 ? -1 : 1;
      piece(headGroup, 0, hair, side * 0.040, 0.155, -0.100, 0.016, 0.011, 0.010);
      piece(headGroup, 0, hair, side * 0.095, 0.212, 0.022, 0.054, 0.074, 0.107);
      piece(leg, 3, MAROON, 0, -0.115, 0, 0.18, 0.27, 0.225);
      piece(leg, 3, WHITE, side * 0.086, -0.115, 0, 0.020, 0.27, 0.222);
      rod(leg, [0, -0.20, 0], [0, -thighLen, 0], 0.060, skin);
      rod(shins[i]!, [0, 0, 0], [0, -shinLen, 0], 0.044, skin);
      rod(shins[i]!, [0, -0.22, 0], [0, -shinLen, 0], 0.048, WHITE);
      piece(shins[i]!, 3, WHITE, 0, -shinLen - 0.015, -0.038, 0.115, 0.080, 0.212);
      piece(shins[i]!, 3, MAROON, 0, -shinLen - 0.049, -0.038, 0.117, 0.020, 0.215);
      piece(arms[i]!, 0, skin, 0, 0, 0, 0.062, 0.065, 0.062);
      rod(arms[i]!, [0, 0, 0], [0, -upperArmLen, 0], 0.046, skin);
      rod(forearms[i]!, [0, 0, 0], [0, -forearmLen, 0], 0.039, skin);
      piece(forearms[i]!, 0, skin, 0, -forearmLen - 0.025, 0, 0.044, 0.057, 0.036);
    }
  }

  // =========================================================================
  // 5) SHARED BEER BOTTLE, HELD FOOTBALL & COMMUTER BICYCLE
  // =========================================================================
  if (!friend) {
    const { piece } = addBuilder('beer');
    beerPivot.position.set(0, -forearmLen - 0.045, -0.025);
    piece(beerPivot, 1, '#8c4814', 0, 0.010, 0, 0.032, 0.105, 0.032);
    piece(beerPivot, 1, CREAM, 0, 0.012, 0, 0.0335, 0.046, 0.0335);
    piece(beerPivot, 1, MAROON, 0, 0.012, 0, 0.0342, 0.016, 0.0342);
    piece(beerPivot, 0, '#8c4814', 0, 0.062, 0, 0.032, 0.038, 0.032);
    piece(beerPivot, 1, '#9e541a', 0, 0.102, 0, 0.013, 0.072, 0.013);
    piece(beerPivot, 1, '#d4a240', 0, 0.141, 0, 0.0155, 0.012, 0.0155);
  }
  if (!friend) {
    const { piece } = addBuilder('joint');
    jointPivot.position.set(0.028, -forearmLen - 0.015, -0.048);
    jointPivot.rotation.z = -0.38;
    piece(jointPivot, 1, '#eee4cc', 0, 0.036, 0, 0.0105, 0.094, 0.0105);
    piece(jointPivot, 1, '#99856e', 0, 0.077, 0, 0.011, 0.012, 0.011);
    piece(jointPivot, 0, '#ff712e', 0, 0.087, 0, 0.010, 0.006, 0.010);
    jointTip.position.y = 0.092;
  }
  if (!friend) {
    const { piece } = addBuilder('footballBall');
    ballPivot.position.set(0, -forearmLen - 0.04, -0.035);
    piece(ballPivot, 0, '#7c3f1c', 0, 0, -0.05, 0.095, 0.095, 0.165);
    piece(ballPivot, 3, '#f3eee4', 0, 0.078, -0.05, 0.018, 0.024, 0.095); // white laces spine
    for (const lz of [-0.08, -0.05, -0.02]) {
      piece(ballPivot, 3, '#f3eee4', 0, 0.082, lz, 0.044, 0.014, 0.010);
    }
  }
  if (!friend) {
    const { piece } = addBuilder('basketballItem');
    piece(ballPivot, 0, '#d97232', 0, 0, -0.08, 0.105, 0.105, 0.105);
    for (const rotation of [0, Math.PI / 2]) {
      piece(ballPivot, 2, '#39231a', 0, 0, -0.08, 0.326, 0.326, 0.060).rotation.y = rotation;
    }
  }
  if (!friend) {
    const { piece } = addBuilder('lobsterItem');
    lobsterPivot.position.set(0, -forearmLen - 0.04, -0.035);
    // Bright boiled New England lobster body, tail fan, two claws & eyes
    piece(lobsterPivot, 0, '#d9381e', 0, 0, -0.05, 0.065, 0.052, 0.145);
    piece(lobsterPivot, 3, '#c42c16', 0, -0.005, 0.095, 0.105, 0.024, 0.065); // tail fan
    piece(lobsterPivot, 0, '#eb4c2a', -0.068, 0.01, -0.17, 0.036, 0.028, 0.075).rotation.y = 0.25;
    piece(lobsterPivot, 0, '#eb4c2a', 0.068, 0.01, -0.17, 0.036, 0.028, 0.075).rotation.y = -0.25;
    piece(lobsterPivot, 0, '#18181a', -0.024, 0.035, -0.15, 0.012, 0.012, 0.012);
    piece(lobsterPivot, 0, '#18181a', 0.024, 0.035, -0.15, 0.012, 0.012, 0.012);
  }

  const crank = new Group();
  crank.position.set(0, 0.32, 0);
  bike.add(crank);
  let bikeHex: string = FALL_BIKE_COLORS[Math.floor(Math.random() * FALL_BIKE_COLORS.length)]!;
  if (!friend) {
    const { piece, rod } = addBuilder('bike');
    piece(crank, 1, '#b8b4aa', 0.045, 0, 0, 0.095, 0.016, 0.095).rotation.z = Math.PI / 2;
    rod(crank, [-0.14, -0.14, 0], [-0.14, 0, 0], 0.018, '#a4a098');
    rod(crank, [0.14, 0, 0], [0.14, 0.14, 0], 0.018, '#a4a098');
    piece(crank, 3, '#33302b', -0.19, -0.14, 0, 0.095, 0.026, 0.07);
    piece(crank, 3, '#33302b', 0.19, 0.14, 0, 0.095, 0.026, 0.07);

    const frameTubes: [number[], number[], number][] = [
      [[0, 0.35, 0.56], [0, 0.32, 0], 0.022],
      [[0, 0.35, 0.56], [0, 0.78, 0.17], 0.020],
      [[0, 0.78, 0.17], [0, 0.32, 0], 0.027],
      [[0, 0.32, 0], [0, 0.76, -0.46], 0.029],
      [[0, 0.78, 0.17], [0, 0.83, -0.45], 0.026],
      [[0, 0.85, -0.45], [0, 0.72, -0.47], 0.031],
    ];
    for (const [a, b, r] of frameTubes) rod(bike, a, b, r, bikeHex, true);
    rod(bike, [0, 0.78, 0.17], [0, 0.88, 0.19], 0.017, '#c2beb2');
    piece(bike, 0, '#6a402c', 0, 0.90, 0.18, 0.105, 0.048, 0.165);
    piece(bike, 3, '#2d2d2b', 0, 0.74, 0.56, 0.14, 0.022, 0.36);
    rod(bike, [0.06, 0.36, 0.56], [0.06, 0.74, 0.66], 0.009, '#44423f');
    rod(bike, [-0.06, 0.36, 0.56], [-0.06, 0.74, 0.66], 0.009, '#44423f');
    piece(bike, 3, bikeHex, 0, 0.69, 0.45, 0.075, 0.022, 0.28, true).rotation.x = -0.35;

    rod(bars, [0, 0.35, 0], [0, 0.72, 0.09], 0.024, bikeHex, true);
    rod(bars, [-0.04, 0.35, 0], [-0.015, 0.71, 0.09], 0.017, bikeHex, true);
    rod(bars, [0.04, 0.35, 0], [0.015, 0.71, 0.09], 0.017, bikeHex, true);
    piece(bars, 3, bikeHex, 0, 0.70, 0.05, 0.075, 0.022, 0.24, true).rotation.x = 0.32;
    rod(bars, [0, 0.72, 0.09], [0, 0.98, 0.12], 0.019, '#c6c2b6');
    rod(bars, [-0.26, 0.97, 0.13], [0.26, 0.97, 0.13], 0.021, '#c6c2b6');
    rod(bars, [-0.28, 0.97, 0.15], [-0.18, 0.97, 0.13], 0.027, '#5c3826');
    rod(bars, [0.28, 0.97, 0.15], [0.18, 0.97, 0.13], 0.027, '#5c3826');
    piece(bars, 0, '#d8d4c6', -0.14, 1.00, 0.12, 0.024, 0.022, 0.024);
    piece(bars, 1, '#26282b', 0, 0.79, -0.05, 0.028, 0.06, 0.028).rotation.x = Math.PI / 2;
    piece(bars, 0, '#ffe8aa', 0, 0.79, -0.08, 0.026, 0.026, 0.015);

    const basket = new Group();
    basket.position.set(0, 0.85, -0.10);
    bars.add(basket);
    piece(basket, 3, '#a47949', 0, -0.09, 0, 0.27, 0.024, 0.20);
    piece(basket, 3, '#b58752', 0, 0, -0.095, 0.28, 0.17, 0.022);
    piece(basket, 3, '#b58752', 0, 0, 0.095, 0.28, 0.17, 0.022);
    piece(basket, 3, '#9a6e41', -0.135, 0, 0, 0.022, 0.17, 0.20);
    piece(basket, 3, '#9a6e41', 0.135, 0, 0, 0.022, 0.17, 0.20);
    piece(basket, 3, '#7b5530', 0, 0.09, 0, 0.30, 0.022, 0.22);
    piece(basket, 3, MAROON, -0.04, 0.04, 0.01, 0.14, 0.13, 0.04).rotation.z = 0.18;
    piece(basket, 0, '#c83424', 0.07, 0.09, -0.02, 0.042, 0.042, 0.042);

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
  }

  // =========================================================================
  // 6) LOW-POLY SKATEBOARD (Maple deck, UMass maroon bottom stripe, trucks, 4 wheels)
  // =========================================================================
  if (!friend) {
    const { piece } = addBuilder('skate');
    const MAPLE = '#c99c62';
    const GRIP = '#1d1e20';
    const URETHANE = '#f0eadb';
    const ALLOY = '#b6b8be';

    // Flat middle deck, grip tape, UMass maroon center stripe & cream side pinstripes
    piece(boardSpinGroup, 3, MAPLE, 0, 0.002, 0, 0.21, 0.015, 0.52);
    piece(boardSpinGroup, 3, GRIP, 0, 0.010, 0, 0.204, 0.004, 0.51);
    piece(boardSpinGroup, 3, MAROON, 0, -0.006, 0, 0.084, 0.004, 0.48);
    for (const s of [-1, 1]) {
      piece(boardSpinGroup, 3, CREAM, s * 0.056, -0.006, 0, 0.018, 0.003, 0.44);
    }
    // Upturned nose (-Z) and tail (+Z) kicks
    for (const dir of [-1, 1]) {
      const z = dir * 0.325;
      const tilt = -dir * 0.28;
      piece(boardSpinGroup, 3, MAPLE, 0, 0.024, z, 0.195, 0.015, 0.16).rotation.x = tilt;
      piece(boardSpinGroup, 3, GRIP, 0, 0.032, z, 0.188, 0.004, 0.15).rotation.x = tilt;
      piece(boardSpinGroup, 3, MAROON, 0, 0.016, z, 0.078, 0.004, 0.12).rotation.x = tilt;
    }
    // Trucks (baseplates + axles) & 4 urethane wheels
    for (const tz of [-0.21, 0.21]) {
      piece(boardSpinGroup, 3, '#282a2e', 0, -0.025, tz, 0.068, 0.032, 0.068);
      piece(boardSpinGroup, 1, ALLOY, 0, -0.053, tz, 0.013, 0.19, 0.013).rotation.z = Math.PI / 2;
      for (const sx of [-1, 1]) {
        piece(boardSpinGroup, 1, URETHANE, sx * 0.088, -0.053, tz, 0.030, 0.026, 0.030).rotation.z = Math.PI / 2;
      }
    }
  }

  // =========================================================================
  // 7) SOUTHWEST RAIL JAM TWIN SKIS + POLES & FREESTYLE SNOWBOARD
  // =========================================================================
  if (!friend) {
    const { piece } = addBuilder('skis');
    for (const sx of [-0.145, 0.145]) {
      piece(skiGroup, 3, MAROON, sx, 0.015, 0, 0.092, 0.018, 1.38);
      piece(skiGroup, 3, CREAM, sx, 0.025, 0, 0.056, 0.006, 1.12);
      piece(skiGroup, 3, '#1f2328', sx, 0.042, 0, 0.088, 0.036, 0.24);
      piece(skiGroup, 3, MAROON, sx, 0.038, -0.76, 0.086, 0.016, 0.18).rotation.x = 0.34;
      piece(skiGroup, 3, MAROON, sx, 0.032, 0.75, 0.084, 0.016, 0.14).rotation.x = -0.26;
    }
  }
  if (!friend) {
    const { piece, rod } = addBuilder('skiPoles');
    for (const piv of skiPolePivots) {
      piv.position.set(0, -forearmLen - 0.02, -0.02);
      rod(piv, [0, 0.08, 0], [0, -0.82, 0.34], 0.010, '#c8cfd6');
      piece(piv, 3, '#1d1f22', 0, 0.06, 0, 0.028, 0.12, 0.028);
      piece(piv, 1, MAROON, 0, -0.75, 0.31, 0.075, 0.014, 0.075).rotation.x = 0.38;
    }
  }
  if (!friend) {
    const { piece } = addBuilder('snowboard');
    piece(snowboardGroup, 3, MAROON, 0, 0.018, 0, 0.27, 0.020, 1.18);
    piece(snowboardGroup, 3, CREAM, 0, 0.029, 0, 0.12, 0.005, 1.05);
    piece(snowboardGroup, 3, '#1a4a94', 0, -0.002, 0, 0.24, 0.004, 1.10);
    for (const tz of [-0.24, 0.24]) {
      piece(snowboardGroup, 3, '#1f2328', 0, 0.048, tz, 0.22, 0.042, 0.13);
    }
    for (const dir of [-1, 1]) {
      piece(snowboardGroup, 3, MAROON, 0, 0.046, dir * 0.67, 0.245, 0.020, 0.20).rotation.x = -dir * 0.32;
    }
  }
  // =========================================================================
  // 8) DU BOIS 26F RAM-AIR PARACHUTE CANOPY (UMASS MAROON & CREAM STRIPES)
  // =========================================================================
  if (!friend) {
    const { piece, rod } = addBuilder('parachute');
    const P_MAROON = '#881c1c';
    const P_CREAM = '#f4ebd9';
    const cells = 7;
    const cellW = 0.53;
    const chord = 1.62;
    for (let c = 0; c < cells; c++) {
      const idx = c - (cells - 1) / 2;
      const cx = idx * cellW * 0.96;
      const archY = 2.66 - 0.024 * idx * idx;
      const color = c % 2 === 0 ? P_MAROON : P_CREAM;
      const cell = piece(parachuteGroup, 3, color, cx, archY, 0, cellW * 0.94, 0.11, chord);
      cell.rotation.z = -idx * 0.055;
      // Dark leading/trailing trim and subtle rib line
      piece(parachuteGroup, 3, BLACK, cx, archY - 0.015, -chord * 0.49, cellW * 0.94, 0.06, 0.04).rotation.z = -idx * 0.055;
    }
    // 4 suspension risers from shoulder harness to canopy corners
    for (const sx of [-1, 1]) {
      const topArchY = 2.66 - 0.024 * 9 - 0.04;
      for (const sz of [-1, 1]) {
        rod(parachuteGroup, [sx * 0.21, 0.02, sz * 0.04], [sx * 1.54, topArchY, sz * 0.52], 0.013, BLACK);
      }
    }
  }

  // Body, equipment and bicycle all share these four shadow-free batches.
  const meshes = parts.map((items, i) => {
    const mesh = new InstancedMesh(geometries[i]!, material, items.length);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  });
  const badges = friend ? undefined : createCharacterBadges(footballUniform?.number, carried);
  const iceGeometry = new CircleGeometry(2.5, 32);
  iceGeometry.rotateX(-Math.PI / 2);
  const iceMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    uniforms: {
      ...HORIZON_FOG_UNIFORMS,
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      iceNight: HORIZON_FOG_UNIFORMS.uNight,
    },
    vertexShader: `
      varying vec2 vLocal;
      varying vec3 vFogWorldPos;
      void main() {
        vLocal = position.xz;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vFogWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }`,
    fragmentShader: `
      #include <common>
      ${HORIZON_FOG_GLSL}
      uniform float uTime;
      uniform float uOpacity;
      uniform float iceNight;
      varying vec2 vLocal;
      void main() {
        float r = length(vLocal) / 2.5;
        float angle = atan(vLocal.y, vLocal.x);
        float rimNoise = 0.08 * sin(angle * 7.0 + 0.6) + 0.05 * sin(angle * 13.0 - 1.3) + 0.03 * cos(angle * 19.0 + uTime * 0.6);
        float edge = 1.0 - smoothstep(0.58 + rimNoise, 0.96 + rimNoise, r);
        if (edge <= 0.005) discard;
        float crystal = 0.5 + 0.5 * sin(r * 18.0 - uTime * 1.4 + sin(angle * 5.0) * 2.0);
        float cracks = pow(abs(sin(angle * 6.0 + r * 4.2) * cos(angle * 4.0 - r * 3.1)), 2.5);
        vec3 baseIce = mix(vec3(0.62, 0.88, 0.99), vec3(0.92, 0.98, 1.0), (1.0 - r * 0.65) * 0.55 + crystal * 0.25 + cracks * 0.35);
        baseIce = mix(baseIce, baseIce * vec3(0.45, 0.62, 0.82), iceNight * 0.72);
        baseIce = applyHorizonFog(baseIce, vFogWorldPos);
        gl_FragColor = vec4(baseIce, edge * (0.58 + 0.24 * (1.0 - r)) * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const icePatch = new Mesh(iceGeometry, iceMaterial);
  icePatch.name = 'Makar pond ice effect';
  icePatch.renderOrder = -5;
  icePatch.castShadow = false;
  icePatch.receiveShadow = false;
  icePatch.visible = false;

  const model = new Group();
  model.name = 'Player avatar';
  model.add(...meshes);
  if (badges) model.add(...badges.meshes);
  model.add(icePatch);

  let previousMode: boolean | undefined;
  let previousSkate: boolean | undefined;
  let previousSnow: 'ski' | 'snowboard' | undefined;
  let previousParachute = false;
  let previousJoint = false;
  let previousBeer: boolean | undefined;
  let previousPuck: boolean | undefined;
  let previousBasketball: boolean | undefined;
  let previousBall: boolean | undefined;
  let previousLobster: boolean | undefined;
  let previousChar: CharacterId | undefined;
  let colorDirty = true;
  let iceBlend = 0;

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

  const hipWorld = new Vector3();
  const gripTarget = new Vector3();
  const shoulderWorld = new Vector3();
  const armDelta = new Vector3();
  const puckWorld = new Vector3();

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const smoothstep = (t: number) => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  };

  function animate(input: AvatarPoseInput) {
    const {
      character,
      riding,
      phase,
      steer,
      lean,
      strideAmp,
      sprinting,
      airHeight,
      airPitch,
      landDip,
      transformSpin = 0,
      transformPop = 0,
    } = input;
    const parachuting = Boolean(input.parachuting) && !riding && !input.seated;
    const parachuteOpen = Math.max(0, Math.min(1, input.parachuteOpen ?? (parachuting ? 1 : 0)));
    const showParachute = parachuting && parachuteOpen > 0.02;
    const swimming = Boolean(input.swimming) && !riding && !input.seated && !parachuting;
    const snowRig = !riding && !swimming && !input.seated && !parachuting ? input.snowRig : undefined;
    const skating = Boolean(input.skating) && !riding && !swimming && !input.seated && !snowRig && !parachuting;
    const onPondIce = Boolean(input.onPondIce) && character === 'makar' && !riding && !skating && !snowRig && !input.seated && !parachuting;
    const hasBeer = Boolean(input.hasBeer);
    const grab = Math.max(0, Math.min(1, input.grabAnim ?? 0));
    const drink = Math.max(0, Math.min(1, input.drinkAnim ?? 0));
    const finish = Math.max(0, Math.min(1, input.drinkFinish ?? 0));
    const throwCharge = Math.max(0, Math.min(1, input.throwCharge ?? 0));
    const throwRelease = Math.max(0, Math.min(1, input.throwRelease ?? 0));
    const spikeAnim = Math.max(0, Math.min(1, input.spikeAnim ?? 0));
    const shotCharge = Math.max(0, Math.min(1, input.shotCharge ?? 0));
    const shotRelease = Math.max(0, Math.min(1, input.shotRelease ?? 0));
    const hasFootball = Boolean(input.hasFootball);
    const hasLobster = Boolean(input.hasLobster);
    const showBall = !swimming && !riding && !skating && !input.seated && (hasFootball || (spikeAnim > 0 && spikeAnim < 0.72));
    const showLobster = !swimming && !riding && !skating && !input.seated && !showBall && hasLobster;
    const showBasketball = Boolean(input.hasBasketball) && !swimming && !riding && !skating && !input.seated;
    const showJoint = Boolean(input.hasJoint) && !swimming && !riding && !skating && !showBall && !showBasketball && !showLobster;
    const showBeer = !showJoint && !showBasketball && !swimming && !showBall && !showLobster && (hasBeer || (grab > 0.22 && grab < 1) || drink > 0);
    const showStick = !input.skiMotion && character === 'makar' && !riding && !skating && !snowRig && !parachuting && !showJoint && !showBeer && !showBall && !showLobster && !swimming;
    const showPuck = onPondIce && showStick && (input.hasPuck ?? true);
    const showSkis = snowRig === 'ski';
    const showSnowboard = snowRig === 'snowboard';
    const airborne = airHeight > 0.02;

    root.scale.setScalar(friend ? friendScale[friend] : (character === 'basketball' ? 1.13 : 0.91) * (1 + 0.16 * transformPop));
    const grabBell = grab > 0 ? Math.sin(Math.PI * smoothstep(grab)) : 0;
    const drinkBlend = drink > 0 ? smoothstep(drink / 0.34) : finish > 0 ? 1 - smoothstep(finish) : 0;
    const pourBlend = drink > 0 ? smoothstep((drink - 0.24) / 0.32) : finish > 0 ? Math.max(0, 1 - finish * 2.2) : 0;
    const gulpBob = drink > 0.32 ? Math.sin((drink - 0.32) * 32) * 0.035 * pourBlend : 0;
    stickPivot.rotation.set(0, 0, 0);
    skateboard.position.set(0, 0, 0);
    skateboard.rotation.set(0, 0, 0);
    boardSpinGroup.rotation.set(0, 0, 0);
    skiGroup.position.set(0, 0, 0);
    skiGroup.rotation.set(0, 0, 0);
    snowboardGroup.position.set(0, 0, 0);
    snowboardGroup.rotation.set(0, 0, 0);
    parachuteGroup.scale.setScalar(showParachute ? smoothstep(parachuteOpen) : 0.001);
    parachuteGroup.rotation.set(0, 0, -(input.parachuteBank ?? 0) * 0.85);

    if (parachuting) {
      const bank = input.parachuteBank ?? 0;
      root.rotation.set(showParachute ? airPitch * 0.45 : -0.45, 0, -bank * 0.75);
      body.position.set(0, 0.06, 0);
      body.rotation.set(0, 0, 0);
      torso.rotation.set(showParachute ? -0.08 : -0.25, 0, 0);
      headGroup.rotation.set(showParachute ? 0.12 : 0.38, 0, 0);
      for (const [i, leg] of legs.entries()) {
        const opp = i === 0 ? 0 : Math.PI;
        const side = i === 0 ? -1 : 1;
        if (showParachute) {
          leg.rotation.set(0.24 + Math.sin(phase * 0.35 + opp) * 0.05, 0, side * 0.07);
          shins[i]!.rotation.set(-0.46, 0, 0);
          arms[i]!.rotation.set(2.26 + bank * side * 0.25, 0, side * 0.34);
          forearms[i]!.rotation.set(0.42, 0, 0);
        } else {
          leg.rotation.set(-0.34, 0, side * 0.16);
          shins[i]!.rotation.set(-0.52, 0, 0);
          arms[i]!.rotation.set(1.1, 0, side * 1.15);
          forearms[i]!.rotation.set(0.55, 0, 0);
        }
      }
    } else if (snowRig) {
      const spinP = Math.max(0, Math.min(1, input.snowTrickSpin ?? 0));
      const trick = input.snowTrick ?? '';
      // Eased rotation so flips snap round mid-air and settle for the landing.
      const ease = spinP * spinP * (3 - 2 * spinP);
      const rodeo = trick === 'RODEO 540!';
      const flipRx = trick === 'BACKFLIP!' ? ease * Math.PI * 2 : trick === 'FRONTFLIP!' ? -ease * Math.PI * 2
        : rodeo ? Math.sin(ease * Math.PI) * Math.PI * 0.85 : 0;
      const spinRy = trick.includes('360') ? ease * Math.PI * 2 : rodeo ? ease * Math.PI * 3 : 0;
      const grabbing = trick.includes('INDY') || trick.includes('MUTE') || rodeo;
      const grabHold = grabbing ? Math.sin(spinP * Math.PI) : 0;
      const grabRoll = trick.includes('INDY') ? grabHold * 0.42 : trick.includes('MUTE') ? -grabHold * 0.3 : 0;
      const grindYaw = input.snowGrind && snowRig === 'snowboard' ? 1.18 : 0;
      root.rotation.set(airPitch + flipRx, spinRy, -lean + grabRoll);
      const tuck = (snowRig === 'ski' ? (airborne ? 0.42 : 0.32) : (airborne ? 0.36 : 0.24)) + grabHold * 0.35 + (flipRx !== 0 ? Math.sin(spinP * Math.PI) * 0.3 : 0);
      body.position.set(0, 0.04 - tuck * 0.20, 0);
      body.rotation.set(0, snowRig === 'snowboard' ? -1.32 + grindYaw * 0.35 : 0, 0);
      torso.rotation.set(-(0.24 + tuck * 0.65), snowRig === 'snowboard' ? 0.22 : 0, 0);
      headGroup.rotation.set(0.20 + tuck * 0.42, snowRig === 'snowboard' ? 1.08 : 0, 0);
      if (snowRig === 'snowboard') snowboardGroup.rotation.y = grindYaw;
      for (const [i, leg] of legs.entries()) {
        const side = i === 0 ? -1 : 1;
        leg.rotation.set(tuck * 0.95, 0, snowRig === 'snowboard' ? side * 0.24 : side * 0.05);
        shins[i]!.rotation.set(-tuck * 1.55, 0, snowRig === 'snowboard' ? -side * 0.20 : 0);
        // Grab arm reaches down to the board/ski tips; the other arm flares for style.
        const grabArm = grabHold > 0 && (trick.includes('MUTE') ? i === 0 : i === 1);
        arms[i]!.rotation.set(
          grabArm ? -0.15 + grabHold * 1.05 : snowRig === 'ski' ? -0.58 : -0.15,
          0,
          side * (grabArm ? 0.15 : (snowRig === 'ski' ? 0.38 : 0.72) + grabHold * 0.6));
        forearms[i]!.rotation.set(grabArm ? 0.25 : snowRig === 'ski' ? 1.18 : 0.45, 0, 0);
      }
    } else if (input.seated) {
      root.rotation.set(0, 0, 0);
      body.position.set(0, -0.43, 0);
      body.rotation.set(0, 0, 0);
      torso.rotation.set(-0.05, 0, 0);
      headGroup.rotation.set(0.03, 0, 0);
      for (const [i, leg] of legs.entries()) {
        leg.rotation.set(1.46, 0, 0);
        shins[i]!.rotation.set(-1.5, 0, 0);
        arms[i]!.rotation.set(0.25, 0, i === 0 ? -0.09 : 0.09);
        forearms[i]!.rotation.set(0.9, 0, 0);
      }
    } else if (swimming) {
      // Float upright/treading water when idle; level out into freestyle crawl when swimming forward.
      const swimMove = Math.min(1, strideAmp);
      const bodyPitch = lerp(-0.52, -1.26, swimMove);
      const bob = Math.sin(phase * 0.9) * (0.035 - 0.015 * swimMove);
      const roll = Math.sin(phase) * 0.24 * swimMove;
      const chestLocalY = 1.16;
      const rotY = chestLocalY * Math.cos(bodyPitch);
      const rotZ = chestLocalY * Math.sin(bodyPitch);
      root.rotation.set(0, 0, 0);
      body.position.set(0, 0.97 - rotY + bob + transformPop * 0.22, -rotZ * 0.55);
      body.rotation.set(bodyPitch, transformSpin, roll);
      torso.rotation.set(0.08 * swimMove, Math.sin(phase) * 0.16 * swimMove, 0);
      headGroup.rotation.set(-bodyPitch - 0.18 + Math.sin(phase * 0.5) * 0.05, -roll * 0.45, 0);

      for (const [i, leg] of legs.entries()) {
        const opp = i === 0 ? 0 : Math.PI;
        const side = i === 0 ? -1 : 1;
        const armPhase = phase + opp;
        const treadDirY = -0.72 + 0.22 * Math.sin(armPhase);
        const treadDirZ = -0.68 + 0.18 * Math.cos(armPhase);
        const crawlDirY = -Math.cos(armPhase);
        const crawlDirZ = Math.sin(armPhase);
        const dirY = lerp(treadDirY, crawlDirY, swimMove);
        const dirZ = lerp(treadDirZ, crawlDirZ, swimMove);
        arms[i]!.rotation.set(
          Math.atan2(-dirZ, -dirY),
          0,
          side * lerp(0.45 + 0.20 * Math.cos(armPhase), 0.28 + 0.14 * Math.sin(armPhase), swimMove),
        );
        forearms[i]!.rotation.set(lerp(0.75, 0.45 + 0.22 * Math.max(0, -crawlDirZ), swimMove), 0, 0);
        const kick = Math.sin(phase * 2.0 + opp);
        leg.rotation.set(0.22 * (1 - swimMove) + kick * (0.24 + 0.26 * swimMove), 0, side * 0.05);
        shins[i]!.rotation.set(-(0.32 - 0.14 * swimMove + Math.max(0, -kick) * 0.34), 0, 0);
      }
    } else if (riding) {
      const crouch = sprinting ? -0.34 : -0.18;
      const standBoost = (sprinting ? 0.045 : 0) + (airborne ? 0.06 : 0) - landDip * 0.45;
      body.position.set(0, standBoost + Math.sin(phase * 0.9) * (sprinting ? 0.022 : 0.010), 0.19);
      body.rotation.set(0, transformSpin, 0);
      torso.rotation.set(crouch + airPitch * 0.3 + 0.08 * pourBlend - 0.12 * grabBell, 0.14 * grabBell, 0);
      headGroup.rotation.set(-crouch * 0.65 + 0.40 * pourBlend - 0.12 * grabBell + gulpBob, -0.08 * grabBell, 0);

      root.rotation.set(airPitch, 0, -lean);
      bike.position.set(0, -landDip * 0.25, 0);
      bars.rotation.y = -steer;
      wheels.forEach(w => (w.rotation.x = -phase));
      const crankAngle = -phase * 0.45;
      crank.rotation.x = crankAngle;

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
        const toPedal = Math.atan2(-dz, -dy);
        leg.rotation.set(toPedal + hipOffset, 0, 0);
        shins[i]!.rotation.set(-(Math.PI - kneeInterior), 0, 0);
      }

      torso.updateMatrixWorld(true);
      bars.updateMatrixWorld(true);
      for (const [i, arm] of arms.entries()) {
        const side = i === 0 ? -1 : 1;
        gripTarget.set(side * 0.23, 0.97, 0.13).applyMatrix4(bars.matrix);
        shoulderWorld.copy(arm.position).applyMatrix4(torso.matrix).add(body.position);
        armDelta.subVectors(gripTarget, shoulderWorld);
        const reach = armDelta.length();
        const bend = Math.max(0.22, 0.72 - (reach - 0.36) * 0.9);
        const pitchForward = Math.atan2(-armDelta.z, -armDelta.y) - torso.rotation.x;
        const yawOut = Math.atan2(armDelta.x, Math.hypot(armDelta.y, armDelta.z));
        arm.rotation.set(pitchForward - bend * 0.48, 0, yawOut);
        forearms[i]!.rotation.set(bend, 0, 0);
      }
    } else if (skating) {
      // Sideways cruise stance turning forward into a straight-back push stroke with a natural glide pause.
      const pushPhase = input.skatePushPhase ?? 0;
      const pushProfile = skatePushProfile(pushPhase);
      const pushAmt = !airborne && !input.skateGrind ? Math.max(0, Math.min(1, input.skatePushAmount ?? 0)) : 0;
      const pushBlend = pushAmt * pushProfile.stroke;
      const grind = Boolean(input.skateGrind);
      const wallride = grind && (input.skateGrindTrick === 'WALLRIDE!' || input.skateGrindTrick === 'WALLIE!');
      const tuck = airborne ? 0.28 : grind ? 0.22 : 0.12 + landDip * 0.45;
      const pushBob = pushBlend * 0.056;
      root.rotation.set(grind && input.skateGrindTrick === '5-0 GRIND!' ? 0.16 : 0, 0, wallride ? 0.56 : -lean);
      body.position.set(0, 0.055 - tuck * 0.24 - pushBob - landDip * 0.4 + transformPop * 0.22, 0);
      body.rotation.set(0, lerp(-1.32, -0.18, pushBlend) + transformSpin, 0);
      torso.rotation.set(
        -(0.14 + tuck * 0.45 + pushBlend * 0.24) + 0.08 * pourBlend - 0.12 * grabBell,
        lerp(0.18, 0.06, pushBlend) - pushBlend * pushProfile.sweep * 0.11 + 0.14 * grabBell,
        0,
      );
      headGroup.rotation.set(
        0.12 + tuck * 0.35 + 0.36 * pourBlend - 0.12 * grabBell + gulpBob,
        lerp(1.14, 0.12, pushBlend) - torso.rotation.y * 0.55,
        0,
      );

      const deckPitch = wallride ? 0.16 : grind && input.skateGrindTrick === '5-0 GRIND!' ? 0.26 : airborne ? airPitch : 0;
      skateboard.position.set(0, -landDip * 0.16, 0);
      skateboard.rotation.set(deckPitch, 0, 0);
      const flipP = Math.max(0, Math.min(1, input.skateFlipProgress ?? 0));
      if (grind && input.skateGrindTrick === 'BOARDSLIDE!') {
        boardSpinGroup.rotation.y = 1.15;
      } else if (flipP > 0 && flipP < 1 && input.skateFlipTrick) {
        if (input.skateFlipTrick === 'KICKFLIP') boardSpinGroup.rotation.z = flipP * Math.PI * 2;
        else if (input.skateFlipTrick === 'HEELFLIP') boardSpinGroup.rotation.z = -flipP * Math.PI * 2;
        else if (input.skateFlipTrick === 'POP SHUVIT') {
          boardSpinGroup.rotation.y = flipP * Math.PI;
          boardSpinGroup.rotation.x = Math.sin(flipP * Math.PI) * 0.22;
        } else {
          boardSpinGroup.rotation.z = flipP * Math.PI * 2;
          boardSpinGroup.rotation.y = flipP * Math.PI * 2;
        }
      }

      // Front foot stays straight & deeply bent over front bolts; back leg plants forward (+0.42) then drives strongly straight back (-1.12).
      const kneeBend = airborne ? 0.72 : grind ? 0.48 : 0.24 + landDip * 0.75 + pushBlend * 0.18;
      legs[0]!.rotation.set(lerp(kneeBend * 0.65, 0.52, pushBlend), 0, lerp(-0.25, -0.04, pushBlend));
      shins[0]!.rotation.set(lerp(-kneeBend * 1.15, -0.78, pushBlend), 0, lerp(0.20, 0.04, pushBlend));
      if (pushBlend > 0.02) {
        legs[1]!.rotation.set(lerp(kneeBend * 0.65, pushProfile.sweep, pushBlend), 0, lerp(0.27, 0.08, pushBlend));
        shins[1]!.rotation.set(lerp(-kneeBend * 1.15, pushProfile.kneeBend, pushBlend), 0, lerp(-0.22, -0.05, pushBlend));
      } else {
        legs[1]!.rotation.set(kneeBend * 0.65, 0, 0.27);
        shins[1]!.rotation.set(-kneeBend * 1.15, 0, -0.22);
      }

      // Skater balance arms (athletic opposite-arm drive during push kick)
      const armSpread = airborne ? 0.85 : grind ? 0.92 : 0.46;
      arms[0]!.rotation.set(lerp(0.18, -pushProfile.sweep * 0.68, pushBlend), 0, lerp(-armSpread, -0.34, pushBlend));
      forearms[0]!.rotation.set(lerp(0.42, 0.72, pushBlend), 0, 0);
      arms[1]!.rotation.set(lerp(-0.12, pushProfile.sweep * 0.62, pushBlend), 0, lerp(armSpread, 0.36, pushBlend));
      forearms[1]!.rotation.set(lerp(0.46, 0.64, pushBlend), 0, 0);
    } else if (character === 'makar' && !airborne) {
      // Cale Makar skating glide: lower crouch, rhythmic lateral skate push-offs & stick sweep.
      const skateFreq = phase * 0.58;
      const glideSide = Math.sin(skateFreq) * strideAmp;
      const crouch = onPondIce
        ? -(sprinting ? 0.32 : 0.24)
        : -(sprinting ? 0.28 : 0.14) * Math.max(0.35, strideAmp);
      const bob = Math.abs(Math.sin(skateFreq)) * 0.025 * strideAmp;
      body.position.set(0, bob - landDip * 0.5 + transformPop * 0.22, 0);
      body.rotation.set(0, transformSpin, -glideSide * 0.12);
      torso.rotation.set(
        crouch + 0.10 * pourBlend - 0.14 * grabBell,
        glideSide * (sprinting ? 0.18 : 0.11) + 0.16 * grabBell,
        0,
      );
      headGroup.rotation.set(-crouch * 0.75 + 0.42 * pourBlend - 0.14 * grabBell + gulpBob, -torso.rotation.y * 0.55, -body.rotation.z * 0.6);
      root.rotation.set(0, 0, 0);

      const deke = onPondIce ? Math.sin(skateFreq * 1.45 + 0.4) * (0.35 + 0.65 * Math.min(1, strideAmp + 0.3)) : 0;
      const chargeT = smoothstep(shotCharge);
      const relT = smoothstep(shotRelease);
      if (onPondIce && showStick) {
        if (shotCharge > 0) {
          torso.rotation.y -= 0.62 * chargeT;
          headGroup.rotation.y += 0.48 * chargeT;
        } else if (shotRelease > 0) {
          torso.rotation.y += lerp(-0.62, 0.55, relT);
          headGroup.rotation.y += lerp(0.48, -0.36, relT);
        }
      }
      for (const [i, leg] of legs.entries()) {
        const opp = i === 0 ? 0 : Math.PI;
        const side = i === 0 ? -1 : 1;
        const stroke = Math.sin(skateFreq + opp);
        const pushOut = Math.max(0, stroke) * strideAmp;
        const reachFwd = Math.max(0, -stroke) * strideAmp;
        leg.rotation.set(reachFwd * 0.52 - pushOut * 0.45 + landDip * 0.4, side * 0.18 * strideAmp, side * pushOut * 0.46);
        shins[i]!.rotation.set(-(0.18 * strideAmp + reachFwd * 0.42 + landDip * 0.8), 0, 0);
        if (onPondIce && showStick) {
          if (shotCharge > 0) {
            if (i === 1) {
              arms[i]!.rotation.set(lerp(0.22, -0.82, chargeT), lerp(0.14, -0.45, chargeT), lerp(0.05, 0.32, chargeT));
              forearms[i]!.rotation.set(lerp(0.44, 0.62, chargeT), 0, 0);
              stickPivot.rotation.set(0.32 * chargeT, -0.68 * chargeT, -0.34 * chargeT);
            } else {
              arms[i]!.rotation.set(lerp(0.42, -0.18, chargeT), 0.08, lerp(0.42, 0.52, chargeT));
              forearms[i]!.rotation.set(lerp(0.26, 0.52, chargeT), 0, 0);
            }
          } else if (shotRelease > 0) {
            if (i === 1) {
              arms[i]!.rotation.set(lerp(-0.82, 1.05, relT), lerp(-0.45, 0.42, relT), lerp(0.32, -0.18, relT));
              forearms[i]!.rotation.set(lerp(0.62, 0.34, relT), 0, 0);
              stickPivot.rotation.set(lerp(0.32, -0.15, relT), lerp(-0.68, 0.78, relT), lerp(-0.34, 0.24, relT));
            } else {
              arms[i]!.rotation.set(lerp(-0.18, 0.85, relT), 0.12, lerp(0.52, 0.24, relT));
              forearms[i]!.rotation.set(lerp(0.52, 0.32, relT), 0, 0);
            }
          } else if (i === 1) {
            // Right hand drops stick blade cleanly onto the pond ice and stickhandles the puck.
            arms[i]!.rotation.set(0.22 - glideSide * 0.06, 0.14 + deke * 0.14, 0.05);
            forearms[i]!.rotation.set(0.44, 0, 0);
            stickPivot.rotation.set(0, deke * 0.14, 0);
          } else {
            // Left hand reaches across to cradle the stick shaft two-handed.
            arms[i]!.rotation.set(0.42 - glideSide * 0.06, 0.08 + deke * 0.08, 0.42);
            forearms[i]!.rotation.set(0.26, 0, 0);
          }
        } else if (i === 1) {
          // Right arm cradles hockey stick low across body during glide.
          arms[i]!.rotation.set(0.34 - glideSide * 0.18, 0.18, 0.12);
          forearms[i]!.rotation.set(0.62, 0, 0);
        } else {
          arms[i]!.rotation.set(-strideAmp * 0.55 * stroke, 0, side * (0.10 + 0.16 * pushOut));
          forearms[i]!.rotation.set(0.28 + strideAmp * 0.42, 0, 0);
        }
      }
    } else {
      const bob = airborne ? 0 : Math.abs(Math.sin(phase)) * (sprinting ? 0.042 : 0.022) * strideAmp;
      const forwardLean = airborne ? -0.14 : -(sprinting ? 0.22 : 0.07) * strideAmp;
      body.position.set(0, bob - landDip * 0.55 + transformPop * 0.22, 0);
      body.rotation.set(0, transformSpin, 0);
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

    const basketballRelease = input.basketballRelease ?? 0;
    if (parachuting) {
      // Parachute harness poses all limbs directly; skip walk/skate/item overrides.
    } else if (character === 'basketball' && (showBasketball || basketballRelease > 0)) {
      const lift = basketballRelease > 0 ? 1 - smoothstep(basketballRelease) : 0.4 + 0.6 * smoothstep(input.basketballCharge ?? 0);
      arms[1]!.rotation.set(0.6 + 1.75 * lift, 0, -0.16);
      forearms[1]!.rotation.set(1.1 - 0.8 * lift, 0, 0);
      arms[0]!.rotation.set(0.5 + 1.4 * lift, 0, 0.23);
      forearms[0]!.rotation.set(0.8, 0, 0);
      ballPivot.rotation.set(0, 0, 0);
    } else if (!swimming && !riding && !input.seated && (showBall || showLobster || throwRelease > 0 || spikeAnim > 0)) {
      if (spikeAnim > 0) {
        const up = spikeAnim < 0.36 ? smoothstep(spikeAnim / 0.36) : 1;
        const slam = spikeAnim >= 0.36 ? smoothstep((spikeAnim - 0.36) / 0.64) : 0;
        torso.rotation.x += lerp(0.16 * up, -0.46, slam);
        headGroup.rotation.x -= lerp(0.12 * up, -0.32, slam);
        arms[1]!.rotation.set(lerp(lerp(0.8, 2.85, up), 0.25, slam), 0.12, lerp(0.24, 0.05, slam));
        forearms[1]!.rotation.set(lerp(lerp(0.9, 0.35, up), 0.22, slam), 0, 0);
        arms[0]!.rotation.set(lerp(0.5, 1.45, up) * (1 - slam * 0.5), 0, -0.25);
        ballPivot.rotation.set(0.35, 0, 0);
      } else if (throwRelease > 0) {
        const rel = smoothstep(throwRelease);
        torso.rotation.y += lerp(-0.56, 0.44, rel);
        headGroup.rotation.y += lerp(0.42, -0.32, rel);
        arms[1]!.rotation.set(lerp(2.55, 0.52, rel), lerp(-0.32, 0.22, rel), lerp(0.38, -0.08, rel));
        forearms[1]!.rotation.set(lerp(1.28, 0.28, rel), 0, 0);
        arms[0]!.rotation.set(lerp(1.12, 0.22, rel), 0, 0.18);
      } else if (hasFootball || hasLobster) {
        if (throwCharge > 0) {
          const c = smoothstep(throwCharge);
          torso.rotation.y -= 0.56 * c;
          headGroup.rotation.y += 0.44 * c;
          arms[1]!.rotation.set(lerp(0.58, 2.55, c), lerp(0.22, -0.32, c), lerp(-0.08, 0.38, c));
          forearms[1]!.rotation.set(lerp(1.18, 1.28, c), 0, 0);
          arms[0]!.rotation.set(lerp(arms[0]!.rotation.x, 1.12, c), 0, 0.18 * c);
          ballPivot.rotation.set(-0.25 * c, 0, 0);
          lobsterPivot.rotation.set(-0.25 * c, 0, 0);
        } else {
          arms[1]!.rotation.set(0.56 - torso.rotation.x * 0.45 + Math.sin(phase + Math.PI) * 0.10, 0.24, -0.10);
          forearms[1]!.rotation.set(1.20, 0, 0);
          ballPivot.rotation.set(0.15, 0.15, 0);
          lobsterPivot.rotation.set(0.10, 0, 0);
        }
      }
    } else if (showJoint) {
      const raising = smoothstep(Math.min(1, (input.puffAnim ?? 0) * 3));
      arms[1]!.rotation.set(lerp(0.42, 0.94, raising) - torso.rotation.x, 0.22, -0.14);
      forearms[1]!.rotation.set(lerp(1.12, 1.54, raising), 0, 0);
    } else if (!swimming && (showBeer || drinkBlend > 0 || grabBell > 0)) {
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

      const totalPitch = torso.rotation.x + armRx + foreRx;
      beerPivot.rotation.set(-totalPitch - 0.10 + 1.25 * pourBlend + gulpBob * 2.2, 0, 0);
    }

    if (input.wavePhase !== undefined) {
      arms[1]!.rotation.set(2.23, 0.18, 0.58);
      forearms[1]!.rotation.set(0.48, 0, Math.sin(input.wavePhase) * 0.42);
    }

    if (input.glance !== undefined) headGroup.rotation.y = input.glance;
    if (input.skiMotion) poseSki(input.skiMotion, root.scale.x, body, headGroup, legs, shins, arms, forearms);
    root.updateMatrixWorld(true);
    if (showPuck) {
      puckWorld.setFromMatrixPosition(puckTarget.matrixWorld);
      puckPose.position.set(puckWorld.x, 0.016 - airHeight, puckWorld.z);
      puckPose.rotation.set(0, 0, 0);
      puckPose.scale.set(0.068, 0.032, 0.068);
      puckPose.updateMatrixWorld(true);
    }

    const targetIce = onPondIce ? 1 : 0;
    if (targetIce > 0) iceBlend = Math.max(0.65, iceBlend + (1 - iceBlend) * 0.3);
    else if (character !== 'makar') iceBlend = 0;
    else iceBlend = iceBlend < 0.02 ? 0 : iceBlend * 0.82;
    icePatch.visible = iceBlend > 0.01;
    if (icePatch.visible) {
      icePatch.position.set(0, 0.02 - airHeight, 0);
      iceMaterial.uniforms.uTime!.value = phase;
      iceMaterial.uniforms.uOpacity!.value = iceBlend;
    }

    const updateColors =
      colorDirty ||
      riding !== previousMode ||
      skating !== previousSkate ||
      snowRig !== previousSnow ||
      showParachute !== previousParachute ||
      showBeer !== previousBeer ||
      showJoint !== previousJoint ||
      showPuck !== previousPuck ||
      showBall !== previousBall ||
      showBasketball !== previousBasketball ||
      showLobster !== previousLobster ||
      character !== previousChar;
    parts.forEach((items, i) => {
      const mesh = meshes[i]!;
      let n = 0;
      for (const part of items) {
        const visible =
          part.bucket === character ||
          (part.bucket === 'bike' && riding) ||
          (part.bucket === 'skate' && skating) ||
          (part.bucket === 'skis' && showSkis) ||
          (part.bucket === 'skiPoles' && showSkis) ||
          (part.bucket === 'snowboard' && showSnowboard) ||
          (part.bucket === 'parachute' && showParachute) ||
          (part.bucket === 'beer' && showBeer) ||
          (part.bucket === 'joint' && showJoint) ||
          (part.bucket === 'stick' && showStick) ||
          (part.bucket === 'puck' && showPuck) ||
          (part.bucket === 'footballBall' && showBall) ||
          (part.bucket === 'basketballItem' && showBasketball) ||
          (part.bucket === 'lobsterItem' && showLobster);
        if (visible) {
          mesh.setMatrixAt(n, part.pose.matrixWorld);
          if (updateColors) mesh.setColorAt(n, part.color);
          n++;
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor && updateColors) mesh.instanceColor.needsUpdate = true;
    });

    badges?.update(character, torso.matrixWorld, headGroup.matrixWorld);

    colorDirty = false;
    previousMode = riding;
    previousSkate = skating;
    previousSnow = snowRig;
    previousParachute = showParachute;
    previousBeer = showBeer;
    previousJoint = showJoint;
    previousPuck = showPuck;
    previousBall = showBall;
    previousBasketball = showBasketball;
    previousLobster = showLobster;
    previousChar = character;
  }

  const limbs: FigureLimbs = {
    count: 0, axle: new Vector3(), wheels: [],
    from: Array.from({ length: FIGURE_LIMBS }, () => new Vector4()), to: Array.from({ length: FIGURE_LIMBS }, () => new Vector4()),
  };
  const limbEnd = new Vector3();
  /** The posed body as capsules in world space, for its shadow. */
  function shadowLimbs(): FigureLimbs {
    limbs.count = limbs.wheels.length = 0;
    if (!model.visible) return limbs;
    model.updateMatrix();
    const place = (out: Vector4, joint: Object3D, y: number, z: number, radius: number) => {
      limbEnd.set(0, y, z).applyMatrix4(joint.matrixWorld).applyMatrix4(model.matrix);
      return out.set(limbEnd.x, limbEnd.y, limbEnd.z, radius * 0.91);
    };
    const limb = (joint: Object3D, y0: number, z0: number, tip: Object3D, y1: number, z1: number, radius: number) => {
      const i = limbs.count++;
      place(limbs.from[i]!, joint, y0, z0, radius);
      place(limbs.to[i]!, tip, y1, z1, radius);
    };
    limb(torso, 0.04, 0, torso, 0.36, 0, 0.165);
    limb(headGroup, 0.06, 0, headGroup, 0.15, 0, 0.135);
    for (const side of [0, 1]) {
      limb(legs[side]!, 0, 0, shins[side]!, 0, 0, 0.082);
      limb(shins[side]!, 0, 0, shins[side]!, -0.42, -0.03, 0.072);
      limb(arms[side]!, 0, 0, forearms[side]!, 0, 0, 0.062);
      limb(forearms[side]!, 0, 0, forearms[side]!, -0.29, 0, 0.052);
    }
    if (previousMode) {
      limb(wheels[0]!, 0, 0, bars, 0.62, 0, 0.026);
      limb(bars, 0.35, 0, bars, 0.95, 0, 0.026);
      limbs.wheels = wheels.map(wheel => place(new Vector4(), wheel, 0, 0, 0.32));
      limbs.axle.set(1, 0, 0).transformDirection(bike.matrixWorld).transformDirection(model.matrix);
    } else if (previousSkate) limb(boardSpinGroup, 0, -0.34, boardSpinGroup, 0, 0.34, 0.07);
    else if (previousSnow) limb(body, 0.06, -0.7, body, 0.06, 0.7, 0.05);
    if (previousParachute) limb(parachuteGroup, 2.6, -0.4, parachuteGroup, 2.6, 0.4, 1.5);
    return limbs;
  }

  return {
    model,
    carried,
    shadowLimbs,
    sampleJointTip(target: Vector3) {
      if (!previousJoint || !model.visible) return false;
      model.updateMatrix();
      target.setFromMatrixPosition(jointTip.matrixWorld).applyMatrix4(model.matrix);
      return true;
    },
    poseAtRecRoom(character: CharacterId, phase: number, glance: number, wave: boolean, motion?: SkiMotion) {
      animate({ character, phase, glance, riding: false, sprinting: false, lean: 0, steer: 0, strideAmp: 0,
        airHeight: 0, airPitch: 0, landDip: 0, ...(wave && { wavePhase: phase * 8 }), ...(motion && { skiMotion: motion }) });
    },
    randomizeBikeColor,
    animate,
    dispose() {
      meshes.forEach(m => m.dispose());
      geometries.forEach(g => g.dispose());
      material.dispose();
      iceGeometry.dispose();
      iceMaterial.dispose();
      badges?.dispose();
    },
  };
}
