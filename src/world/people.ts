import {
  Bone, BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Quaternion, Skeleton,
  SkinnedMesh, Sphere, SphereGeometry, TorusGeometry, Uint16BufferAttribute, Vector3, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * The people on campus, built to the same proportions and joints as the shot ski friends at The Rec Room
 * (`player/avatar.ts`), but merged into one skinned mesh each: one draw call per person. They face -Z.
 */
const JOINTS = ['torso', 'head', 'leftLeg', 'rightLeg', 'leftShin', 'rightShin', 'leftArm', 'rightArm', 'leftForearm', 'rightForearm'] as const;
export type Joint = (typeof JOINTS)[number];
const BIND: Record<Joint, { parent?: Joint; at: readonly [number, number, number] }> = {
  torso: { at: [0, 0.96, 0] },
  head: { parent: 'torso', at: [0, 0.56, -0.01] },
  leftLeg: { at: [-0.105, 0.92, 0] },
  rightLeg: { at: [0.105, 0.92, 0] },
  leftShin: { parent: 'leftLeg', at: [0, -0.40, 0] },
  rightShin: { parent: 'rightLeg', at: [0, -0.40, 0] },
  leftArm: { parent: 'torso', at: [-0.235, 0.38, 0] },
  rightArm: { parent: 'torso', at: [0.235, 0.38, 0] },
  leftForearm: { parent: 'leftArm', at: [0, -0.28, 0] },
  rightForearm: { parent: 'rightArm', at: [0, -0.28, 0] },
};
const SIDES = [
  { side: -1, leg: 'leftLeg', shin: 'leftShin', arm: 'leftArm', forearm: 'leftForearm' },
  { side: 1, leg: 'rightLeg', shin: 'rightShin', arm: 'rightArm', forearm: 'rightForearm' },
] as const;

/** Where a joint sits on the standing figure, from the ground up. */
export function jointOrigin(joint: Joint): Vector3 {
  const { parent, at } = BIND[joint];
  const origin = new Vector3(...at);
  return parent ? origin.add(jointOrigin(parent)) : origin;
}

type Shape = 'ball' | 'tube' | 'box' | 'ring' | 'cone';
type Triple = readonly [number, number, number];
interface Piece { geometry: BufferGeometry; joint: Joint; color: string }

function createBuilder(detail: number, build: number) {
  const make: Record<Shape, () => BufferGeometry> = {
    ball: () => new SphereGeometry(1, detail, Math.max(5, detail - 2)),
    tube: () => new CylinderGeometry(1, 1, 1, Math.max(6, detail - 4)),
    cone: () => new CylinderGeometry(0.62, 1, 1, Math.max(6, detail - 4)),
    box: () => new BoxGeometry(1, 1, 1),
    ring: () => new TorusGeometry(0.32, 0.032, 5, 18),
  };
  const pieces: Piece[] = [];
  function piece(joint: Joint, shape: Shape, color: string, at: Triple, size: Triple, turn: Triple = [0, 0, 0]) {
    // Clothing details follow the wearer's build so they sit on the chest, not in it.
    const girth = joint === 'torso' ? build : 1;
    const geometry = make[shape]();
    geometry.scale(...size).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at).scale(girth, 1, girth);
    geometry.translate(...jointOrigin(joint).toArray());
    pieces.push({ geometry, joint, color });
  }
  const up = new Vector3(0, 1, 0);
  function rod(joint: Joint, from: Triple, to: Triple, radius: number, color: string) {
    const start = new Vector3(...from), span = new Vector3(...to).sub(start);
    const geometry = make.tube();
    geometry.scale(radius, span.length(), radius)
      .applyQuaternion(new Quaternion().setFromUnitVectors(up, span.clone().normalize()));
    geometry.translate(...start.addScaledVector(span, 0.5).add(jointOrigin(joint)).toArray());
    pieces.push({ geometry, joint, color });
  }
  return { pieces, piece, rod };
}
type Builder = ReturnType<typeof createBuilder>;

export interface Look {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  shoes?: string;
  soles?: string;
  /** Sleeve colour of the forearm. Skin for a T-shirt, the shirt for long sleeves. */
  sleeves?: 'short' | 'long' | 'rolled';
  gloves?: string;
  lips?: string;
  build?: number;
  hairStyle?: 'short' | 'curly' | 'long' | 'bun';
  /** Only the hair below a hat is drawn. */
  hat?: boolean;
  beard?: boolean;
  glasses?: string;
  extras?: (builder: Builder) => void;
}

function buildFigure(look: Look, detail: number): Piece[] {
  const builder = createBuilder(detail, look.build ?? 1);
  const { piece, rod } = builder;
  const { skin, hair, shirt, pants, shoes = '#1d1e20', soles = '#f3f2ee', sleeves = 'short', lips = '#a05a4c', hat = false, hairStyle = 'short' } = look;
  const forearm = sleeves === 'long' ? shirt : skin, hand = look.gloves ?? skin;

  piece('torso', 'ball', shirt, [0, 0.24, 0], [0.216, 0.29, 0.147]);
  piece('torso', 'box', pants, [0, -0.012, 0], [0.345, 0.10, 0.221]);
  piece('torso', 'tube', shirt, [0, 0.12, 0], [0.176, 0.26, 0.142]);

  piece('head', 'tube', skin, [0, -0.05, 0], [0.063, 0.12, 0.063]);
  piece('head', 'ball', skin, [0, 0.10, 0], [0.135, 0.155, 0.14]);
  piece('head', 'ball', skin, [0, 0.083, -0.136], [0.018, 0.021, 0.02]);
  if (hat) piece('head', 'ball', hair, [0, 0.115, 0.036], [0.139, 0.105, 0.112]);
  else piece('head', 'ball', hair, [0, 0.187, 0.018], [0.147, 0.088, 0.142]);
  if (hat && hairStyle !== 'long') {
    if (hairStyle === 'bun') piece('head', 'ball', hair, [0, 0.075, 0.148], [0.058, 0.060, 0.056]);
  } else if (hairStyle === 'curly') {
    for (let k = -2; k <= 2; k++) piece('head', 'ball', hair, [k * 0.047, 0.205 + 0.012 * Math.sin(k * 2), -0.088], [0.052, 0.052, 0.056]);
  } else if (hairStyle === 'short') {
    piece('head', 'ball', hair, [0.03, 0.212, -0.078], [0.098, 0.042, 0.062], [0, 0, -0.12]);
  } else if (hairStyle === 'long') {
    piece('head', 'ball', hair, [0, 0.055, 0.075], [0.142, 0.20, 0.082]);
    for (const side of [-1, 1]) piece('head', 'ball', hair, [side * 0.112, 0.06, 0.012], [0.042, 0.165, 0.068]);
    if (!hat) piece('head', 'ball', hair, [0.04, 0.216, -0.076], [0.10, 0.038, 0.062], [0, 0, -0.22]);
  } else if (hairStyle === 'bun') {
    piece('head', 'ball', hair, [0, 0.115, 0.062], [0.138, 0.13, 0.092]);
    piece('head', 'ball', hair, [0, 0.215, 0.125], [0.066, 0.068, 0.064]);
    piece('head', 'ball', hair, [0.04, 0.214, -0.076], [0.098, 0.038, 0.060], [0, 0, -0.22]);
  }
  if (look.beard) piece('head', 'ball', hair, [0, 0.008, -0.036], [0.114, 0.070, 0.098]);

  for (const { side, leg, shin, arm, forearm: lower } of SIDES) {
    piece('head', 'ball', skin, [side * 0.133, 0.086, 0], [0.023, 0.035, 0.02]);
    piece('head', 'ball', '#1d1e20', [side * 0.05, 0.107, -0.133], [0.012, 0.016, 0.009]);
    piece('head', 'box', hair, [side * 0.05, 0.145, -0.13], [0.049, 0.009, 0.01], [0, 0, side * -0.06]);
    piece('head', 'box', lips, [side * 0.018, 0.035, -0.134], [0.038, 0.009, 0.008], [0, 0, side * 0.2]);
    if (look.glasses) {
      piece('head', 'ring', look.glasses, [side * 0.056, 0.11, -0.147], [0.149, 0.112, 0.13]);
      piece('head', 'box', look.glasses, [side * 0.12, 0.12, -0.07], [0.009, 0.009, 0.16], [0, side * 0.19, 0]);
    }
    rod(leg, [0, 0.03, 0], [0, -0.40, 0], 0.079, pants);
    piece(leg, 'ball', pants, [0, -0.40, 0], [0.078, 0.078, 0.078]);
    rod(shin, [0, 0, 0], [0, -0.39, 0], 0.066, pants);
    piece(shin, 'box', shoes, [0, -0.43, -0.04], [0.118, 0.095, 0.22]);
    piece(shin, 'box', soles, [0, -0.49, -0.04], [0.124, 0.035, 0.23]);
    piece(arm, 'ball', shirt, [0, 0, 0], [0.072, 0.074, 0.072]);
    rod(arm, [0, 0, 0], [0, -0.28, 0], 0.057, sleeves === 'short' ? skin : shirt);
    if (sleeves === 'short') rod(arm, [0, 0, 0], [0, -0.16, 0], 0.070, shirt);
    piece(arm, 'ball', sleeves === 'short' ? skin : shirt, [0, -0.28, 0], [0.055, 0.055, 0.055]);
    if (sleeves === 'rolled') rod(lower, [0, 0, 0], [0, -0.07, 0], 0.061, shirt);
    rod(lower, [0, 0, 0], [0, -0.26, 0], 0.049, forearm);
    piece(lower, 'ball', hand, [0, -0.30, 0], [0.048, 0.064, 0.043]);
  }
  if (look.glasses) piece('head', 'box', look.glasses, [0, 0.117, -0.148], [0.024, 0.01, 0.009]);
  look.extras?.(builder);
  return builder.pieces;
}

const MAROON = '#881c1c', CREAM = '#f4ebd9', WHITE = '#f6f5f0';

function hoodie({ piece }: Builder, shirt: string, trim = CREAM) {
  const shade = '#' + new Color(shirt).multiplyScalar(0.72).getHexString();
  piece('torso', 'box', shade, [0, 0.12, -0.137], [0.20, 0.12, 0.03]);
  piece('torso', 'ball', shade, [0, 0.45, 0.06], [0.15, 0.08, 0.13]);
  for (const side of [-1, 1]) piece('torso', 'tube', trim, [side * 0.045, 0.36, -0.135], [0.009, 0.14, 0.009]);
}
function backpack({ piece }: Builder, color: string) {
  piece('torso', 'box', color, [0, 0.24, 0.18], [0.27, 0.34, 0.13]);
  piece('torso', 'box', '#' + new Color(color).multiplyScalar(1.3).getHexString(), [0, 0.17, 0.25], [0.21, 0.16, 0.04]);
  for (const side of [-1, 1]) piece('torso', 'box', '#2d2f2b', [side * 0.12, 0.27, -0.012], [0.042, 0.33, 0.262]);
}
function apron({ piece }: Builder, color: string, tie: string) {
  piece('torso', 'box', color, [0, 0.20, -0.142], [0.24, 0.28, 0.026]);
  piece('torso', 'box', color, [0, -0.11, -0.122], [0.33, 0.33, 0.026]);
  piece('torso', 'box', tie, [0, 0.045, 0], [0.362, 0.03, 0.312]);
}

function chef(skin: string, hair: string, extra: Partial<Look> = {}): Look {
  return {
    skin, hair, shirt: WHITE, pants: '#2b2e35', shoes: '#1a1b1d', soles: '#3a3c40', sleeves: 'rolled', hat: true, ...extra,
    extras(builder) {
      const { piece } = builder;
      apron(builder, MAROON, '#6e1414');
      piece('torso', 'ball', MAROON, [0, 0.45, -0.035], [0.105, 0.045, 0.105]);
      piece('torso', 'box', MAROON, [0, 0.40, -0.135], [0.055, 0.075, 0.025], [0, 0, 0.6]);
      for (const y of [0.24, 0.32]) for (const side of [-1, 1]) piece('torso', 'ball', '#c8a45e', [side * 0.075, y, -0.158], [0.011, 0.011, 0.008]);
      // Pleated toque: a band with a soft crown of folds.
      piece('head', 'tube', WHITE, [0, 0.225, 0.006], [0.144, 0.085, 0.144]);
      piece('head', 'tube', '#fdfdfb', [0, 0.32, 0.006], [0.136, 0.13, 0.136]);
      for (let i = 0; i < 8; i++) {
        const angle = i / 8 * Math.PI * 2;
        piece('head', 'ball', '#ffffff', [Math.cos(angle) * 0.098, 0.392, 0.006 + Math.sin(angle) * 0.098], [0.062, 0.050, 0.062]);
      }
      piece('head', 'ball', '#ffffff', [0, 0.41, 0.006], [0.105, 0.052, 0.105]);
    },
  };
}

/** Everyone who talks to you, plus the vendors. */
export const LOOKS = {
  'worcester-dining': chef('#8a5a3c', '#1c1714', { beard: true, build: 1.1 }),
  'franklin-dining': chef('#e2b08d', '#6b4426', { hairStyle: 'bun', lips: '#b0584f' }),
  'hampshire-dining': chef('#c58e66', '#241b17', { glasses: '#26262b' }),
  'berkshire-dining': chef('#edc3a4', '#8a8a88', { hairStyle: 'short', build: 1.08 }),
  pizza: {
    skin: '#dba583', hair: '#2a201b', shirt: '#b8241e', pants: '#2b2e35', beard: true, build: 1.08, hat: true,
    extras(builder: Builder) {
      const { piece } = builder;
      apron(builder, WHITE, '#d8d2c4');
      piece('torso', 'box', '#b8241e', [0, 0.27, -0.158], [0.12, 0.05, 0.008]);
      piece('torso', 'box', '#3f7d3c', [0, 0.22, -0.158], [0.12, 0.018, 0.008]);
      piece('head', 'ball', WHITE, [0, 0.195, 0.005], [0.147, 0.085, 0.147]);
      piece('head', 'box', '#b8241e', [0, 0.168, -0.15], [0.18, 0.018, 0.14], [0.12, 0, 0]);
      piece('head', 'box', '#b8241e', [0, 0.20, -0.137], [0.07, 0.04, 0.012]);
    },
  },
  student: {
    skin: '#d6a07b', hair: '#483020', shirt: '#5d6d44', pants: '#3a4a63', sleeves: 'long', hairStyle: 'curly', glasses: '#2a2a2e',
    shoes: '#d8d2c4',
    extras(builder: Builder) {
      hoodie(builder, '#5d6d44');
      backpack(builder, '#70261e');
      // Calc notes, clutched the night before the midterm.
      builder.piece('leftForearm', 'box', '#f4efdf', [0.05, -0.29, -0.075], [0.21, 0.018, 0.27], [0.25, 0, 0]);
      builder.piece('leftForearm', 'box', '#2f5a8c', [0.05, -0.305, -0.079], [0.22, 0.014, 0.28], [0.25, 0, 0]);
    },
  },
  jinu: {
    skin: '#d9a27c', hair: '#201b1d', shirt: MAROON, pants: '#3b4658', sleeves: 'long', beard: true, hairStyle: 'curly', build: 1.02,
    extras(builder: Builder) {
      const { piece } = builder;
      // RA quarter zip with a lanyard and room keys.
      piece('torso', 'ball', '#6e1414', [0, 0.465, -0.005], [0.103, 0.04, 0.098]);
      piece('torso', 'box', CREAM, [0, 0.38, -0.133], [0.014, 0.12, 0.012]);
      for (const side of [-1, 1]) piece('torso', 'box', CREAM, [side * 0.045, 0.33, -0.137], [0.012, 0.24, 0.01], [0, 0, side * 0.34]);
      piece('torso', 'box', '#fbfaf5', [0, 0.185, -0.153], [0.072, 0.10, 0.01]);
      piece('torso', 'box', MAROON, [0, 0.212, -0.159], [0.072, 0.028, 0.006]);
    },
  },
  sonny: {
    skin: '#e3b697', hair: '#272025', shirt: '#345770', pants: '#4b4a45', sleeves: 'long', glasses: '#272629', hairStyle: 'short', shoes: '#efe9da',
    extras(builder: Builder) {
      hoodie(builder, '#345770', '#c2d2cc');
      builder.piece('torso', 'box', '#c2d2cc', [0, 0.28, -0.15], [0.17, 0.045, 0.01]);
      // Laptop tucked under the left arm.
      builder.piece('leftForearm', 'box', '#a9afb6', [0.055, -0.20, -0.01], [0.022, 0.24, 0.32]);
      builder.piece('leftForearm', 'ball', MAROON, [0.041, -0.20, -0.01], [0.006, 0.032, 0.032]);
    },
  },
  bartender: {
    skin: '#c98f6d', hair: '#543125', shirt: '#2a2a2e', pants: '#23252b', hairStyle: 'bun', lips: '#a5433f',
    extras(builder: Builder) {
      const { piece } = builder;
      apron(builder, '#68502f', '#3f301c');
      piece('torso', 'box', '#8a6c43', [0.07, -0.08, -0.14], [0.13, 0.11, 0.014]);
      for (const side of [-1, 1]) piece('head', 'ball', '#e6b46c', [side * 0.138, 0.045, 0], [0.012, 0.019, 0.012]);
      // Bar towel and a pint glass being dried.
      piece('leftForearm', 'cone', '#dfe8ea', [0.03, -0.35, -0.05], [0.042, 0.13, 0.042], [Math.PI, 0, 0]);
      piece('rightForearm', 'box', WHITE, [-0.02, -0.34, -0.03], [0.10, 0.13, 0.035], [0.3, 0.2, 0]);
    },
  },
  thad: {
    skin: '#efc0a5', hair: '#7a5230', shirt: MAROON, pants: '#c9b48a', build: 1.14, hat: true, shoes: '#6b4a2c', soles: '#e9dfca',
    extras({ piece }: Builder) {
      piece('torso', 'box', CREAM, [0, 0.29, -0.146], [0.15, 0.085, 0.02]);
      piece('torso', 'box', MAROON, [0, 0.29, -0.157], [0.12, 0.028, 0.008]);
      // Backwards cap and sunglasses.
      piece('head', 'ball', '#233a52', [0, 0.182, 0.005], [0.148, 0.092, 0.148]);
      piece('head', 'box', '#233a52', [0, 0.158, 0.15], [0.18, 0.018, 0.13], [-0.12, 0, 0]);
      piece('head', 'box', '#d8ccb4', [0, 0.17, -0.142], [0.10, 0.02, 0.012]);
      for (const side of [-1, 1]) {
        piece('head', 'box', '#17181b', [side * 0.052, 0.108, -0.146], [0.078, 0.048, 0.014]);
        piece('head', 'box', '#17181b', [side * 0.122, 0.12, -0.07], [0.010, 0.012, 0.16], [0, side * 0.19, 0]);
      }
      piece('head', 'box', '#17181b', [0, 0.118, -0.148], [0.03, 0.012, 0.012]);
    },
  },
  reindeer: {
    skin: '#eac0a4', hair: '#4a3525', shirt: MAROON, pants: '#2c3d55', sleeves: 'long', hat: true, shoes: MAROON,
    extras(builder: Builder) {
      const { piece, rod } = builder;
      hoodie(builder, MAROON);
      piece('torso', 'box', CREAM, [0, 0.285, -0.148], [0.21, 0.045, 0.012]);
      // Knit reindeer cap: ear flaps, antlers and a red nose on the front.
      piece('head', 'ball', '#7a4526', [0, 0.19, 0.004], [0.152, 0.115, 0.152]);
      piece('head', 'tube', MAROON, [0, 0.172, 0.004], [0.153, 0.055, 0.153]);
      piece('head', 'ball', '#dc2626', [0, 0.215, -0.15], [0.034, 0.034, 0.034]);
      for (const side of [-1, 1]) {
        piece('head', 'ball', '#7a4526', [side * 0.142, 0.095, 0.01], [0.026, 0.085, 0.052]);
        piece('head', 'ball', CREAM, [side * 0.055, 0.236, -0.132], [0.017, 0.019, 0.012]);
        piece('head', 'ball', '#7a4526', [side * 0.155, 0.255, 0], [0.058, 0.024, 0.032], [0, 0, side * 0.35]);
        rod('head', [side * 0.075, 0.27, 0.01], [side * 0.145, 0.46, 0.02], 0.017, '#b88b5a');
        rod('head', [side * 0.115, 0.375, 0.015], [side * 0.225, 0.435, -0.02], 0.013, '#b88b5a');
        rod('head', [side * 0.13, 0.42, 0.018], [side * 0.095, 0.51, 0.01], 0.012, '#b88b5a');
      }
    },
  },
  organizer: {
    skin: '#e0ac89', hair: '#8a5a34', shirt: MAROON, pants: '#232830', sleeves: 'long', hairStyle: 'long', hat: true, gloves: '#1f2329',
    shoes: '#33363c', soles: '#17181b', build: 1.1, lips: '#b0584f',
    extras({ piece }: Builder) {
      // Quilted club parka, knit hat and goggles pushed up on the forehead.
      for (const y of [0.10, 0.20, 0.38]) piece('torso', 'tube', '#6e1414', [0, y, 0], [y > 0.3 ? 0.178 : 0.224, 0.012, y > 0.3 ? 0.13 : 0.152]);
      piece('torso', 'box', CREAM, [0, 0.29, 0], [0.436, 0.055, 0.302]);
      piece('torso', 'box', '#20242b', [0, 0.25, -0.158], [0.014, 0.36, 0.012]);
      piece('torso', 'ball', '#6e1414', [0, 0.46, 0], [0.115, 0.055, 0.112]);
      piece('head', 'ball', '#1a4a94', [0, 0.195, 0.004], [0.153, 0.112, 0.153]);
      piece('head', 'tube', CREAM, [0, 0.170, 0.004], [0.152, 0.045, 0.152]);
      piece('head', 'ball', CREAM, [0, 0.318, 0.004], [0.043, 0.043, 0.043]);
      piece('head', 'box', '#1e2126', [0, 0.205, -0.138], [0.225, 0.075, 0.05]);
      piece('head', 'box', '#f59a28', [0, 0.205, -0.163], [0.195, 0.055, 0.02]);
      // Clipboard with the start list.
      piece('leftForearm', 'box', '#8a6038', [0.04, -0.30, -0.10], [0.20, 0.016, 0.28], [0.35, 0, 0]);
      piece('leftForearm', 'box', '#fbfaf5', [0.04, -0.286, -0.103], [0.17, 0.010, 0.24], [0.35, 0, 0]);
    },
  },
} satisfies Record<string, Look>;
export type LookId = keyof typeof LOOKS;

function tint(geometry: BufferGeometry, color: string) {
  const { r, g, b } = new Color(color), count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
}

export interface PersonPose {
  /** Seconds of idle time; offsets keep neighbours out of step. */
  clock: number;
  /** Head turn towards whoever is close, in radians. Positive looks to the person's left. */
  look?: number;
  nod?: number;
  /** 0 to 1: how far the right arm has come up to wave. */
  wave?: number;
  idle?: 'stand' | 'serve' | 'hold' | 'polish' | 'hips';
}

export function createPerson(look: Look, material: Material) {
  const pieces = buildFigure(look, 12);
  for (const { geometry, joint, color } of pieces) {
    tint(geometry, color);
    geometry.deleteAttribute('uv');
    const count = geometry.getAttribute('position').count, index = JOINTS.indexOf(joint);
    const indices = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { indices[i * 4] = index; weights[i * 4] = 1; }
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  }
  const geometry = mergeGeometries(pieces.map(piece => piece.geometry))!;
  for (const piece of pieces) piece.geometry.dispose();

  const bones = Object.fromEntries(JOINTS.map(name => {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(...BIND[name].at);
    return [name, bone];
  })) as Record<Joint, Bone>;
  const mesh = new SkinnedMesh(geometry, material);
  for (const name of JOINTS) {
    const { parent } = BIND[name];
    (parent ? bones[parent] : mesh).add(bones[name]);
  }
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(JOINTS.map(name => bones[name])));
  mesh.boundingSphere = new Sphere(new Vector3(0, 0.95, 0), 1.5);
  mesh.castShadow = mesh.receiveShadow = false;
  // World code points people along +Z; the figure itself faces -Z like the player avatar.
  mesh.rotation.y = Math.PI;
  const root = new Group();
  root.add(mesh);

  function pose({ clock, look: turn = 0, nod = 0, wave = 0, idle = 'stand' }: PersonPose) {
    const { torso, head, leftLeg, rightLeg, leftShin, rightShin, leftArm, rightArm, leftForearm, rightForearm } = bones;
    const breath = Math.sin(clock * 1.7), sway = Math.sin(clock * 0.43), glance = Math.sin(clock * 0.61) * Math.sin(clock * 0.23);
    // Weight drifts from one hip to the other, with the free knee easing.
    torso.position.set(sway * 0.016, 0.96 + breath * 0.003, 0);
    torso.rotation.set(-0.02 + breath * 0.008, sway * 0.045 + turn * 0.18, -sway * 0.022);
    for (const [side, leg, shin] of [[-1, leftLeg, leftShin], [1, rightLeg, rightShin]] as const) {
      const ease = Math.max(0, side * sway) * 0.16;
      leg.rotation.set(ease, side * -0.05, sway * 0.016 + side * 0.035);
      shin.rotation.set(-ease * 1.7, 0, 0);
    }
    head.rotation.set(nod + breath * 0.012, turn * 0.82 + (turn ? 0 : glance * 0.42), sway * 0.03);
    const relax = breath * 0.018;
    leftArm.rotation.set(0.05 + relax, 0, -0.10);
    rightArm.rotation.set(0.05 - relax, 0, 0.10);
    leftForearm.rotation.set(0.24, 0, 0);
    rightForearm.rotation.set(0.24, 0, 0);
    if (idle === 'serve') {
      const busy = Math.sin(clock * 1.1);
      leftArm.rotation.set(0.46 + busy * 0.07, 0, -0.08);
      leftForearm.rotation.set(0.92 - busy * 0.10, 0, 0.12);
      rightArm.rotation.set(0.46 - busy * 0.07, 0, 0.08);
      rightForearm.rotation.set(0.92 + busy * 0.10, 0, -0.12);
      if (!turn) head.rotation.x -= 0.16;
    } else if (idle === 'hold') {
      leftArm.rotation.set(0.30, 0, -0.03);
      leftForearm.rotation.set(1.18 + relax, 0, 0.22);
      if (!turn) head.rotation.x -= 0.20 * Math.max(0, Math.sin(clock * 0.31));
    } else if (idle === 'polish') {
      const rub = Math.sin(clock * 5) * 0.5 + 0.5;
      leftArm.rotation.set(0.42, 0, 0.05);
      leftForearm.rotation.set(1.36, 0, 0.42);
      rightArm.rotation.set(0.44, 0, -0.05);
      rightForearm.rotation.set(1.26 + rub * 0.16, 0, -0.44 - rub * 0.10);
    } else if (idle === 'hips') {
      leftArm.rotation.set(-0.30, 0, -0.62);
      leftForearm.rotation.set(0.35, 0, 1.25);
    }
    if (wave > 0) {
      const lift = wave * wave * (3 - 2 * wave), mix = (from: number, to: number) => from + (to - from) * lift;
      rightArm.rotation.set(mix(rightArm.rotation.x, 2.23), 0.18 * lift, mix(rightArm.rotation.z, 0.58));
      rightForearm.rotation.set(mix(rightForearm.rotation.x, 0.48), 0, mix(rightForearm.rotation.z, Math.sin(clock * 9) * 0.42));
    }
  }
  pose({ clock: 0 });
  return { root, bones, pose, dispose() { geometry.dispose(); mesh.skeleton.dispose(); } };
}
export type Person = ReturnType<typeof createPerson>;

/** Which instance colour a crowd vertex takes. Untinted parts keep their own colour. */
export const CROWD_TINTS = { none: 0, shirt: 1, pants: 2, skin: 3, hair: 4 } as const;

/**
 * One student for the instanced crowd: a lighter figure whose vertices carry `limb` (x: joint index, y: tint), so the
 * walk cycle and every outfit come from the vertex shader in a single draw call.
 */
export function crowdGeometry(): BufferGeometry {
  const keys = { shirt: '#010101', pants: '#020202', skin: '#030303', hair: '#040404' };
  const pieces = buildFigure({
    ...keys, sleeves: 'long', hairStyle: 'short', shoes: '#e6dfd0', lips: '#8b4d3e',
    extras: builder => backpack(builder, '#3c4839'),
  }, 8);
  for (const { geometry, joint, color } of pieces) {
    const key = (Object.keys(keys) as (keyof typeof keys)[]).find(name => keys[name] === color);
    tint(geometry, key ? '#ffffff' : color);
    geometry.deleteAttribute('uv');
    const count = geometry.getAttribute('position').count, limb = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) limb.set([JOINTS.indexOf(joint), key ? CROWD_TINTS[key] : 0], i * 2);
    geometry.setAttribute('limb', new Float32BufferAttribute(limb, 2));
  }
  const geometry = mergeGeometries(pieces.map(piece => piece.geometry))!;
  for (const piece of pieces) piece.geometry.dispose();
  return geometry;
}
