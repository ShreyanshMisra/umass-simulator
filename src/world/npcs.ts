import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  SphereGeometry,
  type PerspectiveCamera,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AudioSystem } from '../audio';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { CoolerSite } from '../player/bar';
import type { createController } from '../player/controller';
import type { LandmarkAnchor } from './geodata';
import { toWorld } from './landmarks';
import { ENTRANCES } from './landmarks/entrances';
import { RAIL_JAM_COURSE, RAIL_JAM_RUNOUT_Y, railJamToWorld } from '../player/rail-jam-course';
import { railJamFloorY } from '../player/rail-jam';

type Controller = ReturnType<typeof createController>;

export interface NpcPrompt {
  action: string;
  detail: string;
  availableWithBeer?: boolean;
  trigger: () => void;
}

export interface NpcDescriptor {
  id: string;
  kind: 'lobster' | 'pizza' | 'reindeer' | 'lecture' | 'greeter' | 'bartender' | 'thad' | 'railjam';
  name: string;
  landmarkId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tableX?: number;
  tableZ?: number;
}

interface NpcInstance extends NpcDescriptor {
  root: Group;
  rightArm?: Group;
  leftArm?: Group;
  head?: Group;
  waveTimer: number;
  nodTimer: number;
  greeting?: string;
  greetedOnApproach?: boolean;
}

const INTERACT_REACH = 3.4;
const CULL_DIST_SQ = 180 * 180;
const REINDEER_LINE = 'Hi, I’m UMass Reindeer! Welcome to the Mullins Center. Go UMass!';

const DINING_HALLS: { id: string; label: string }[] = [
  { id: 'worcester-dining', label: 'Worcester Dining Chef' },
  { id: 'franklin-dining', label: 'Franklin Dining Chef' },
  { id: 'hampshire-dining', label: 'Hampshire Dining Chef' },
  { id: 'berkshire-dining', label: 'Berkshire Dining Chef' },
];

function paintPart(
  raw: BufferGeometry,
  hex: string,
  x = 0,
  y = 0,
  z = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0,
): BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x, y, z);
  const { r, g: gr, b } = new Color(hex);
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = r;
    colors[i * 3 + 1] = gr;
    colors[i * 3 + 2] = b;
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  raw.dispose();
  return g;
}

function mergeParts(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function createTableGeometry(kind: 'lobster' | 'pizza'): BufferGeometry {
  const parts: BufferGeometry[] = [
    // Banquet legs
    paintPart(new CylinderGeometry(0.03, 0.03, 0.74, 6), '#4c525a', -0.68, 0.37, -0.34),
    paintPart(new CylinderGeometry(0.03, 0.03, 0.74, 6), '#4c525a', 0.68, 0.37, -0.34),
    paintPart(new CylinderGeometry(0.03, 0.03, 0.74, 6), '#4c525a', -0.68, 0.37, 0.34),
    paintPart(new CylinderGeometry(0.03, 0.03, 0.74, 6), '#4c525a', 0.68, 0.37, 0.34),
    // Tablecloth top & festive trim skirt
    paintPart(new BoxGeometry(1.56, 0.06, 0.86), '#f5f0e4', 0, 0.77, 0),
    paintPart(new BoxGeometry(1.58, 0.16, 0.88), kind === 'lobster' ? '#881c1c' : '#b8241e', 0, 0.68, 0),
  ];

  if (kind === 'lobster') {
    // Silver catering tray + 3 boiled red lobsters
    parts.push(paintPart(new BoxGeometry(1.08, 0.03, 0.56), '#c4cad2', 0, 0.815, 0));
    for (const [lx, lz, ry] of [[-0.32, 0.02, 0.2], [0.02, -0.04, -0.15], [0.34, 0.04, 0.35]] as const) {
      parts.push(paintPart(new SphereGeometry(1, 8, 6), '#d9381e', lx, 0.86, lz, 0.065, 0.045, 0.145, 0, ry));
      parts.push(paintPart(new BoxGeometry(0.11, 0.022, 0.06), '#c22914', lx, 0.855, lz + 0.14, 1, 1, 1, 0, ry));
      parts.push(paintPart(new SphereGeometry(1, 6, 6), '#ec4b2a', lx - 0.06, 0.865, lz - 0.13, 0.035, 0.024, 0.07, 0, ry + 0.3));
      parts.push(paintPart(new SphereGeometry(1, 6, 6), '#ec4b2a', lx + 0.06, 0.865, lz - 0.13, 0.035, 0.024, 0.07, 0, ry - 0.3));
    }
  } else {
    // Open pizza box + hot cheese & pepperoni pizza
    parts.push(paintPart(new BoxGeometry(0.68, 0.04, 0.68), '#d6b484', 0, 0.82, 0.04));
    parts.push(paintPart(new BoxGeometry(0.68, 0.42, 0.03), '#d6b484', 0, 1.03, -0.29, 1, 1, 1, -0.22));
    parts.push(paintPart(new CylinderGeometry(0.28, 0.28, 0.025, 14), '#df9d42', 0, 0.848, 0.04));
    parts.push(paintPart(new CylinderGeometry(0.25, 0.25, 0.028, 14), '#f4cd56', 0, 0.852, 0.04));
    for (const [px, pz] of [[-0.1, -0.04], [0.09, -0.05], [-0.05, 0.11], [0.11, 0.09], [0, 0.02]] as const) {
      parts.push(paintPart(new CylinderGeometry(0.036, 0.036, 0.032, 8), '#c72e1e', px, 0.858, 0.04 + pz));
    }
  }
  return mergeParts(parts);
}

type CampusLook = 'jinu' | 'sonny' | 'bartender' | 'thad';
const CAMPUS_CLOTHES = {
  jinu: { skin: '#bd8863', coat: '#881c1c', accent: '#eee1c4' },
  sonny: { skin: '#dab394', coat: '#345770', accent: '#c2d2cc' },
  thad: { skin: '#efc0a5', coat: '#881c1c', accent: '#f0ddba' },
  bartender: { skin: '#bd8468', coat: '#68502f', accent: '#e6b46c' },
} satisfies Record<CampusLook, { skin: string; coat: string; accent: string }>;

function campusFace(look: CampusLook, skin: string): BufferGeometry[] {
  const hair = look === 'bartender' ? '#543125' : '#272025';
  const head = [
    paintPart(new SphereGeometry(1, 12, 8), hair, 0, 0.252, -0.023, 0.139, 0.082, 0.132),
    paintPart(new SphereGeometry(1, 10, 8), skin, 0, 0.135, 0.132, 0.025, 0.025, 0.026),
  ];
  if (look === 'jinu') {
    head.push(
      paintPart(new SphereGeometry(1, 10, 8), hair, 0, 0.169, -0.075, 0.14, 0.155, 0.076),
      paintPart(new SphereGeometry(1, 8, 6), hair, -0.098, 0.213, 0.067, 0.047, 0.103, 0.045, 0, 0, -0.35),
      paintPart(new SphereGeometry(1, 10, 8), hair, 0, 0.076, 0.066, 0.115, 0.063, 0.061),
    );
  } else if (look === 'sonny') {
    const frame = '#272629';
    for (const side of [-1, 1]) {
      const x = side * 0.053;
      for (const y of [0.151, 0.198]) head.push(paintPart(new BoxGeometry(0.081, 0.008, 0.009), frame, x, y, 0.143));
      for (const edge of [-1, 1]) head.push(paintPart(new BoxGeometry(0.008, 0.050, 0.009), frame, x + edge * 0.037, 0.174, 0.143));
      head.push(paintPart(new BoxGeometry(0.009, 0.008, 0.11), frame, side * 0.092, 0.18, 0.09, 0, side * 0.18));
    }
    head.push(paintPart(new BoxGeometry(0.032, 0.008, 0.009), frame, 0, 0.183, 0.154));
  } else if (look === 'thad') {
    const cap = '#233a52';
    head.push(
      paintPart(new SphereGeometry(1, 12, 8), cap, 0, 0.245, 0, 0.146, 0.08, 0.15),
      paintPart(new BoxGeometry(0.19, 0.02, 0.16), cap, 0, 0.218, -0.15),
      paintPart(new BoxGeometry(0.10, 0.02, 0.014), '#d8ccb4', 0, 0.22, 0.149),
    );
  } else {
    head.push(
      paintPart(new SphereGeometry(1, 10, 8), hair, 0, 0.172, -0.072, 0.137, 0.155, 0.077),
      paintPart(new SphereGeometry(1, 10, 8), hair, 0, 0.166, -0.151, 0.063, 0.071, 0.067),
      paintPart(new SphereGeometry(1, 8, 6), hair, 0.071, 0.234, 0.09, 0.082, 0.043, 0.03, 0, 0, -0.4),
    );
    for (const side of [-1, 1]) {
      head.push(paintPart(new SphereGeometry(1, 6, 5), '#e6b46c', side * 0.127, 0.116, 0.012, 0.012, 0.019, 0.012));
    }
  }

  // A curved smile with a small light edge, visible from the approach.
  const mouthZ = look === 'jinu' ? 0.131 : 0.137;
  head.push(paintPart(new BoxGeometry(0.041, 0.009, 0.010), '#633b31', 0, 0.102, mouthZ));
  for (const side of [-1, 1]) {
    head.push(paintPart(new BoxGeometry(0.021, 0.008, 0.009), '#633b31', side * 0.023, 0.107, mouthZ - 0.002, 0, 0, side * 0.45));
  }
  head.push(paintPart(new BoxGeometry(0.039, 0.004, 0.006), '#f0d9bb', 0, 0.105, mouthZ + 0.006));
  return head;
}

function createVendorNpc(kind: 'chef' | 'pizza' | 'student' | CampusLook, material: MeshLambertMaterial): { root: Group; rightArm: Group; leftArm?: Group; head: Group } {
  const root = new Group();
  const campus = kind in CAMPUS_CLOTHES ? CAMPUS_CLOTHES[kind as CampusLook] : undefined;
  const SKIN = campus?.skin ?? '#d6a07b';
  const PANTS = '#23262c';
  const COAT = campus?.coat ?? (kind === 'chef' ? '#f6f5f0' : kind === 'student' ? '#627146' : '#961e1e');
  const ACCENT = campus?.accent ?? (kind === 'chef' ? '#881c1c' : '#f5f2ea');

  const bodyParts: BufferGeometry[] = [
    // Legs + shoes
    paintPart(new CylinderGeometry(0.075, 0.068, 0.78, 8), PANTS, -0.105, 0.46, 0),
    paintPart(new CylinderGeometry(0.075, 0.068, 0.78, 8), PANTS, 0.105, 0.46, 0),
    paintPart(new BoxGeometry(0.11, 0.08, 0.22), '#1a1b1d', -0.105, 0.04, 0.04),
    paintPart(new BoxGeometry(0.11, 0.08, 0.22), '#1a1b1d', 0.105, 0.04, 0.04),
    // Torso
    paintPart(new BoxGeometry(0.38, 0.52, 0.24), COAT, 0, 1.12, 0),
    // Apron / double-breasted front panel + kerchief
    ...(kind === 'student' ? [
      paintPart(new BoxGeometry(0.34, 0.43, 0.21), '#70261e', 0, 1.14, -0.19),
      paintPart(new BoxGeometry(0.04, 0.40, 0.04), '#3b2b24', -0.13, 1.15, 0.13),
      paintPart(new BoxGeometry(0.04, 0.40, 0.04), '#3b2b24', 0.13, 1.15, 0.13),
    ] : kind === 'bartender' ? [
      paintPart(new BoxGeometry(0.28, 0.51, 0.032), '#282827', 0, 1.00, 0.128),
      paintPart(new BoxGeometry(0.25, 0.025, 0.014), '#9f8054', 0, 0.98, 0.151),
      paintPart(new BoxGeometry(0.11, 0.080, 0.012), '#3d3b36', 0.062, 0.88, 0.151),
    ] : campus ? [
      paintPart(new BoxGeometry(0.03, 0.40, 0.016), ACCENT, 0, 1.10, 0.13),
      paintPart(new BoxGeometry(0.09, 0.043, 0.013), ACCENT, -0.096, 1.23, 0.134),
    ] : [paintPart(new BoxGeometry(0.30, 0.48, 0.03), '#f6f5f0', 0, 1.00, 0.125)]),
    paintPart(new BoxGeometry(0.14, 0.06, 0.06), ACCENT, 0, 1.37, 0.11),
    // Thad’s left arm is articulated for the lift.
    ...(kind === 'thad' ? [] : [paintPart(new CylinderGeometry(0.052, 0.046, 0.48, 8), COAT, -0.245, 1.12, 0.04, 1, 1, 1, -0.2),
    paintPart(new SphereGeometry(1, 8, 6), SKIN, -0.245, 0.87, 0.09, 0.048, 0.052, 0.045)]),
  ];
  const bodyMesh = new Mesh(mergeParts(bodyParts), material);
  bodyMesh.castShadow = bodyMesh.receiveShadow = false;

  const rightArm = new Group();
  rightArm.position.set(0.245, 1.34, 0);
  const armGeo = mergeParts([
    paintPart(new CylinderGeometry(0.052, 0.046, 0.48, 8), COAT, 0, -0.22, 0.04, 1, 1, 1, -0.25),
    paintPart(new SphereGeometry(1, 8, 6), SKIN, 0, -0.46, 0.10, 0.048, 0.052, 0.045),
  ]);
  const armMesh = new Mesh(armGeo, material);
  armMesh.castShadow = armMesh.receiveShadow = false;
  rightArm.add(armMesh);

  const head = new Group();
  head.position.set(0, 1.44, 0);
  const headParts: BufferGeometry[] = [
    paintPart(new CylinderGeometry(0.06, 0.06, 0.10, 8), SKIN, 0, 0.02, 0),
    paintPart(new SphereGeometry(1, 10, 8), SKIN, 0, 0.16, 0, 0.135, 0.155, 0.14),
    paintPart(new SphereGeometry(1, 6, 6), '#221d1a', -0.045, 0.175, 0.13, 0.015, 0.018, 0.012),
    paintPart(new SphereGeometry(1, 6, 6), '#221d1a', 0.045, 0.175, 0.13, 0.015, 0.018, 0.012),
    ...(campus ? [] : [paintPart(new BoxGeometry(0.052, 0.014, 0.012), '#8b4d3e', 0, 0.105, 0.132)]),
  ];
  if (kind === 'chef') {
    // Tall pleated white chef toque
    headParts.push(paintPart(new CylinderGeometry(0.14, 0.135, 0.09, 10), '#f7f7f2', 0, 0.27, 0));
    headParts.push(paintPart(new CylinderGeometry(0.165, 0.145, 0.17, 10), '#ffffff', 0, 0.39, 0));
  } else if (kind === 'student') {
    headParts.push(
      paintPart(new SphereGeometry(1, 10, 8), '#483020', 0, 0.25, -0.023, 0.137, 0.075, 0.14),
      paintPart(new BoxGeometry(0.047, 0.015, 0.017), '#483020', -0.045, 0.207, 0.134, 1, 1, 1, 0.28),
      paintPart(new BoxGeometry(0.047, 0.015, 0.017), '#483020', 0.045, 0.207, 0.134, 1, 1, 1, -0.28),
    );
  } else if (kind === 'jinu' || kind === 'sonny' || kind === 'bartender' || kind === 'thad') {
    headParts.push(...campusFace(kind, SKIN));
    if (kind === 'bartender') root.scale.setScalar(0.95);
  } else {
    // Pizzeria cap
    headParts.push(paintPart(new SphereGeometry(1, 10, 8), '#f5f2ea', 0, 0.23, 0, 0.142, 0.085, 0.145));
    headParts.push(paintPart(new BoxGeometry(0.17, 0.02, 0.13), '#b8241e', 0, 0.21, 0.14, 1, 1, 1, -0.1));
  }
  const headMesh = new Mesh(mergeParts(headParts), material);
  headMesh.castShadow = headMesh.receiveShadow = false;
  head.add(headMesh);

  root.add(bodyMesh, rightArm, head);
  if (kind === 'thad') {
    const leftArm = new Group();
    leftArm.position.set(-0.245, 1.34, 0);
    leftArm.add(new Mesh(armGeo.clone(), material));
    root.add(leftArm);
    return { root, rightArm, leftArm, head };
  }
  return { root, rightArm, head };
}

function createReindeerNpc(material: MeshLambertMaterial): { root: Group; rightArm: Group; head: Group } {
  // Tall white guy in jeans and UMass maroon hoodie, clean-shaven (no beard), wearing a reindeer winter cap.
  const root = new Group();
  root.scale.setScalar(1.07);
  const SKIN = '#eac0a4';
  const JEANS = '#2c3d55';
  const HOODIE = '#881c1c';
  const CREAM = '#f4ebd9';
  const HAIR = '#4a3525';

  const bodyParts: BufferGeometry[] = [
    // Tall jeans legs + sneakers
    paintPart(new CylinderGeometry(0.080, 0.068, 0.84, 8), JEANS, -0.11, 0.48, 0),
    paintPart(new CylinderGeometry(0.080, 0.068, 0.84, 8), JEANS, 0.11, 0.48, 0),
    paintPart(new BoxGeometry(0.115, 0.08, 0.23), HOODIE, -0.11, 0.05, 0.04),
    paintPart(new BoxGeometry(0.115, 0.08, 0.23), HOODIE, 0.11, 0.05, 0.04),
    paintPart(new BoxGeometry(0.12, 0.025, 0.24), CREAM, -0.11, 0.012, 0.04),
    paintPart(new BoxGeometry(0.12, 0.025, 0.24), CREAM, 0.11, 0.012, 0.04),
    // UMass maroon hoodie torso + kangaroo pocket + drawstrings + hood
    paintPart(new BoxGeometry(0.39, 0.54, 0.25), HOODIE, 0, 1.17, 0),
    paintPart(new BoxGeometry(0.22, 0.13, 0.03), '#6e1414', 0, 1.03, 0.13),
    paintPart(new CylinderGeometry(0.01, 0.01, 0.15, 6), CREAM, -0.045, 1.29, 0.135),
    paintPart(new CylinderGeometry(0.01, 0.01, 0.15, 6), CREAM, 0.045, 1.29, 0.135),
    paintPart(new BoxGeometry(0.22, 0.04, 0.015), CREAM, 0, 1.23, 0.136), // UMass chest stripe
    paintPart(new SphereGeometry(1, 8, 6), '#721616', 0, 1.40, -0.08, 0.15, 0.08, 0.13),
    // Left arm
    paintPart(new CylinderGeometry(0.058, 0.048, 0.52, 8), HOODIE, -0.255, 1.15, 0, 1, 1, 1, 0, 0, -0.06),
    paintPart(new SphereGeometry(1, 8, 6), SKIN, -0.27, 0.87, 0.01, 0.046, 0.056, 0.040),
  ];
  const bodyMesh = new Mesh(mergeParts(bodyParts), material);
  bodyMesh.castShadow = bodyMesh.receiveShadow = false;

  // Articulated right arm (pivots at shoulder to wave at player!)
  const rightArm = new Group();
  rightArm.position.set(0.255, 1.38, 0);
  const armMesh = new Mesh(mergeParts([
    paintPart(new CylinderGeometry(0.058, 0.048, 0.52, 8), HOODIE, 0, -0.23, 0),
    paintPart(new BoxGeometry(0.09, 0.025, 0.09), CREAM, 0, -0.47, 0),
    paintPart(new SphereGeometry(1, 8, 6), SKIN, 0, -0.53, 0, 0.048, 0.058, 0.042),
  ]), material);
  armMesh.castShadow = armMesh.receiveShadow = false;
  rightArm.add(armMesh);

  // Clean-shaven white face (no beard) + Reindeer winter knit cap with antlers & red Rudolph pom-pom!
  const head = new Group();
  head.position.set(0, 1.50, 0);
  const headParts: BufferGeometry[] = [
    paintPart(new CylinderGeometry(0.062, 0.062, 0.11, 8), SKIN, 0, 0.02, 0),
    paintPart(new SphereGeometry(1, 12, 10), SKIN, 0, 0.16, 0, 0.135, 0.155, 0.14),
    paintPart(new SphereGeometry(1, 8, 6), HAIR, 0, 0.18, -0.04, 0.138, 0.10, 0.115),
    paintPart(new SphereGeometry(1, 6, 6), '#1e1b18', -0.046, 0.17, 0.132, 0.016, 0.019, 0.012),
    paintPart(new SphereGeometry(1, 6, 6), '#1e1b18', 0.046, 0.17, 0.132, 0.016, 0.019, 0.012),
    paintPart(new SphereGeometry(1, 6, 6), '#d9a484', 0, 0.145, 0.142, 0.017, 0.020, 0.018),
    paintPart(new BoxGeometry(0.050, 0.012, 0.012), '#a56256', 0, 0.098, 0.132), // friendly clean-shaven smile
    // Knit winter beanie + earflaps + cuff
    paintPart(new SphereGeometry(1, 12, 8), '#7a4526', 0, 0.24, 0, 0.148, 0.11, 0.148),
    paintPart(new CylinderGeometry(0.152, 0.152, 0.065, 12), '#881c1c', 0, 0.225, 0),
    paintPart(new BoxGeometry(0.04, 0.12, 0.08), '#7a4526', -0.142, 0.16, 0),
    paintPart(new BoxGeometry(0.04, 0.12, 0.08), '#7a4526', 0.142, 0.16, 0),
    // Red reindeer nose pom-pom on front of cap
    paintPart(new SphereGeometry(1, 8, 6), '#dc2626', 0, 0.235, 0.155, 0.036, 0.036, 0.036),
  ];
  // Reindeer antlers branching out from the winter cap
  for (const side of [-1, 1] as const) {
    headParts.push(paintPart(new CylinderGeometry(0.016, 0.022, 0.22, 6), '#b88b5a', side * 0.11, 0.39, 0.01, 1, 1, 1, 0, 0, -side * 0.35));
    headParts.push(paintPart(new CylinderGeometry(0.012, 0.015, 0.11, 6), '#b88b5a', side * 0.16, 0.43, 0.03, 1, 1, 1, 0.2, 0, -side * 0.85));
    headParts.push(paintPart(new CylinderGeometry(0.012, 0.015, 0.10, 6), '#b88b5a', side * 0.09, 0.44, 0.02, 1, 1, 1, 0.1, 0, side * 0.32));
  }
  const headMesh = new Mesh(mergeParts(headParts), material);
  headMesh.castShadow = headMesh.receiveShadow = false;
  head.add(headMesh);

  root.add(bodyMesh, rightArm, head);
  return { root, rightArm, head };
}

function entranceSpot(anchor: LandmarkAnchor, distOut: number, sideOffset: number): { x: number; z: number; yaw: number } {
  const ent = ENTRANCES[anchor.id];
  const nearest = ent?.reduce((a, b) => (Math.hypot(a[0], a[1]) < Math.hypot(b[0], b[1]) ? a : b));
  if (!nearest) return { x: anchor.x, z: anchor.z, yaw: anchor.rotY };
  const [lx, lz, lyaw] = nearest;
  const c = Math.cos(lyaw);
  const s = Math.sin(lyaw);
  const [x, z] = toWorld(anchor, [lx + distOut * s + sideOffset * c, lz + distOut * c - sideOffset * s]);
  return { x, z, yaw: anchor.rotY + lyaw };
}

function createRailJamNpc(material: MeshLambertMaterial): { root: Group; rightArm: Group; head: Group } {
  // Friendly UMass Ski & Board Club coordinator: winter parka, knit beanie, reflective goggles on forehead.
  const root = new Group();
  const SKIN = '#e0ac89';
  const PARKA = '#881c1c';
  const PANTS = '#232830';
  const BEANIE = '#1a4a94';
  const CREAM = '#f4ebd9';

  const bodyParts: BufferGeometry[] = [
    paintPart(new CylinderGeometry(0.082, 0.072, 0.78, 8), PANTS, -0.11, 0.46, 0),
    paintPart(new CylinderGeometry(0.082, 0.072, 0.78, 8), PANTS, 0.11, 0.46, 0),
    paintPart(new BoxGeometry(0.12, 0.09, 0.24), '#1c1d20', -0.11, 0.045, 0.04),
    paintPart(new BoxGeometry(0.12, 0.09, 0.24), '#1c1d20', 0.11, 0.045, 0.04),
    paintPart(new BoxGeometry(0.41, 0.56, 0.27), PARKA, 0, 1.12, 0),
    paintPart(new BoxGeometry(0.42, 0.09, 0.28), CREAM, 0, 1.18, 0),
    paintPart(new CylinderGeometry(0.058, 0.050, 0.48, 8), PARKA, -0.255, 1.12, 0.04, 1, 1, 1, -0.2),
    paintPart(new SphereGeometry(1, 8, 6), '#1f2329', -0.255, 0.87, 0.09, 0.052, 0.054, 0.048),
  ];
  const bodyMesh = new Mesh(mergeParts(bodyParts), material);
  bodyMesh.castShadow = bodyMesh.receiveShadow = false;

  const rightArm = new Group();
  rightArm.position.set(0.255, 1.34, 0);
  rightArm.add(new Mesh(mergeParts([
    paintPart(new CylinderGeometry(0.058, 0.050, 0.48, 8), PARKA, 0, -0.22, 0.04, 1, 1, 1, -0.25),
    paintPart(new SphereGeometry(1, 8, 6), '#1f2329', 0, -0.46, 0.10, 0.052, 0.054, 0.048),
  ]), material));

  const head = new Group();
  head.position.set(0, 1.44, 0);
  head.add(new Mesh(mergeParts([
    paintPart(new CylinderGeometry(0.06, 0.06, 0.10, 8), SKIN, 0, 0.02, 0),
    paintPart(new SphereGeometry(1, 10, 8), SKIN, 0, 0.16, 0, 0.135, 0.155, 0.14),
    paintPart(new SphereGeometry(1, 6, 6), '#221d1a', -0.045, 0.17, 0.13, 0.015, 0.018, 0.012),
    paintPart(new SphereGeometry(1, 6, 6), '#221d1a', 0.045, 0.17, 0.13, 0.015, 0.018, 0.012),
    paintPart(new BoxGeometry(0.052, 0.012, 0.012), '#7d4436', 0, 0.102, 0.134),
    paintPart(new SphereGeometry(1, 10, 8), BEANIE, 0, 0.24, -0.01, 0.148, 0.105, 0.148),
    paintPart(new SphereGeometry(1, 8, 6), CREAM, 0, 0.35, -0.01, 0.042, 0.042, 0.042),
    paintPart(new BoxGeometry(0.24, 0.075, 0.055), '#1e2126', 0, 0.23, 0.135),
    paintPart(new BoxGeometry(0.21, 0.058, 0.025), '#f59a28', 0, 0.23, 0.158),
  ]), material));
  root.add(bodyMesh, rightArm, head);
  return { root, rightArm, head };
}

export function createNpcSystem(
  player: Controller,
  anchors: readonly LandmarkAnchor[],
  ground: (x: number, z: number) => number,
  audio: AudioSystem,
  onDialogue: (speaker: string, line: string) => void,
  onEatPizza?: () => void,
  onEatLobster?: () => void,
  lecture?: { x: number; z: number; open: () => void; available: () => boolean },
  onShotOffer?: () => void,
  onKegOffer?: () => void,
  onRailJamOffer?: () => void,
) {
  const group = new Group();
  group.name = 'Campus NPCs';
  const material = patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }));
  const lobsterTableGeo = createTableGeometry('lobster');
  const pizzaTableGeo = createTableGeometry('pizza');
  const npcs: NpcInstance[] = [];

  if (lecture) {
    const { x, z } = lecture;
    const y = ground(x, z);
    const student = createVendorNpc('student', material);
    student.root.position.set(x, y, z);
    student.root.rotation.y = 0.55;
    group.add(student.root);
    npcs.push({
      ...student, id: 'calc-student', name: 'Calc Student', kind: 'lecture', landmarkId: 'southwest',
      x, y, z, yaw: 0.55, waveTimer: 0, nodTimer: 0,
    });
  }

  function addCampusNpc(
    id: CampusLook, name: string, landmarkId: string,
    spot: { x: number; z: number; yaw: number }, greeting?: string,
  ) {
    const clear = player.clearSpot(spot.x, spot.z, 6);
    if (!clear) return;
    const [x, z] = clear;
    const y = ground(x, z);
    const appearance = createVendorNpc(id, material);
    appearance.root.name = name;
    appearance.root.position.set(x, y, z);
    appearance.root.rotation.y = spot.yaw;
    group.add(appearance.root);
    const npc: NpcInstance = {
      ...appearance, id, kind: id === 'bartender' || id === 'thad' ? id : 'greeter', name, landmarkId,
      x, y, z, yaw: spot.yaw, waveTimer: 0, nodTimer: 0, ...(greeting ? { greeting } : {}),
    };
    npcs.push(npc);
    return npc;
  }

  // Gorman is an OSM building without a hero landmark entrance.
  addCampusNpc('jinu', 'Jinu', 'gorman-hall', { x: 458.5, z: 118, yaw: -Math.PI / 2 },
    "Hi, I'm Jinu the RA. Welcome to Gorman Residential Hall.");
  const cics = anchors.find(anchor => anchor.id === 'cics');
  if (cics) addCampusNpc('sonny', 'Sonny', cics.id, entranceSpot(cics, 3.8, 1.8), 'Hey, welcome to UMass CICS!');
  const monkeyBar = anchors.find(anchor => anchor.id === 'monkey-bar');
  if (monkeyBar) addCampusNpc('bartender', 'Monkey Bar Bartender', monkeyBar.id, entranceSpot(monkeyBar, 2.8, -1.65));

  let thad: NpcInstance | undefined;
  let tailgateCooler: CoolerSite | undefined;
  const keg = new Vector3();
  const stadium = anchors.find(anchor => anchor.id === 'mcguirk-stadium');
  if (stadium) {
    // Open south approach, to the side of the scoreboard.
    const [x, z] = toWorld(stadium, [8, 90]);
    const host = addCampusNpc('thad', 'Thad', stadium.id, { x, z, yaw: stadium.rotY });
    thad = host;
    if (host) {
      const up = new Vector3(0, 1, 0);
      host.root.scale.setScalar(1.23);
      const kegs = new Mesh(mergeParts([
        new Vector3(0, 0, 0.58), new Vector3(0.9, 0, 0.45), new Vector3(1.67, 0, 0.49),
      ].flatMap(offset => {
        const at = offset.applyAxisAngle(up, host.yaw).add(host.root.position);
        at.y = ground(at.x, at.z);
        return [
          paintPart(new CylinderGeometry(0.29, 0.29, 0.54, 14), '#aeb6bd', at.x, at.y + 0.27, at.z),
          ...[0.055, 0.48].map(y => paintPart(new CylinderGeometry(0.312, 0.312, 0.07, 14), '#666f78', at.x, at.y + y, at.z)),
          paintPart(new CylinderGeometry(0.055, 0.072, 0.10, 10), '#4a5059', at.x, at.y + 0.57, at.z),
        ];
      })), material);
      kegs.name = 'Tailgate kegs';
      group.add(kegs);
      keg.set(0, 0, 0.58).applyAxisAngle(up, host.yaw).add(host.root.position);
      keg.y = ground(keg.x, keg.z);
      const [cx, cz] = toWorld(stadium, [15, 91]);
      tailgateCooler = { name: 'McGuirk Tailgate Cooler', blackout: 'THE TAILGATE TAPPED YOU OUT.', at: [cx, cz], yaw: stadium.rotY };
    }
  }

  function addTableVendor(id: string, name: string, kind: 'lobster' | 'pizza', anchor: LandmarkAnchor) {
    const spot = entranceSpot(anchor, 4.2, 2.4);
    const fx = Math.sin(spot.yaw);
    const fz = Math.cos(spot.yaw);
    const tableX = spot.x;
    const tableZ = spot.z;
    const npcX = spot.x - fx * 0.78;
    const npcZ = spot.z - fz * 0.78;
    const y = ground(tableX, tableZ);

    const root = new Group();
    root.position.set(tableX, y, tableZ);
    root.rotation.y = spot.yaw;

    const tableMesh = new Mesh(kind === 'lobster' ? lobsterTableGeo : pizzaTableGeo, material);
    tableMesh.castShadow = tableMesh.receiveShadow = false;
    const vendor = createVendorNpc(kind === 'lobster' ? 'chef' : 'pizza', material);
    vendor.root.position.set(0, 0, -0.78);
    root.add(tableMesh, vendor.root);
    group.add(root);

    npcs.push({
      id,
      kind,
      name,
      landmarkId: anchor.id,
      x: npcX,
      y,
      z: npcZ,
      yaw: spot.yaw,
      tableX,
      tableZ,
      root,
      rightArm: vendor.rightArm,
      head: vendor.head,
      waveTimer: 0,
      nodTimer: 0,
    });
  }

  for (const hall of DINING_HALLS) {
    const anchor = anchors.find(a => a.id === hall.id);
    if (anchor) addTableVendor(hall.id, hall.label, 'lobster', anchor);
  }

  const antonios = anchors.find(a => a.id === 'antonios');
  if (antonios) addTableVendor('antonios-pizza', "Antonio's Pizza Man", 'pizza', antonios);

  const mullins = anchors.find(a => a.id === 'mullins-center');
  if (mullins) {
    const spot = entranceSpot(mullins, 4.0, 2.4);
    const y = ground(spot.x, spot.z);
    const reindeer = createReindeerNpc(material);
    reindeer.root.position.set(spot.x, y, spot.z);
    reindeer.root.rotation.y = spot.yaw;
    group.add(reindeer.root);
    npcs.push({
      id: 'umass-reindeer',
      kind: 'reindeer',
      name: 'UMass Reindeer',
      landmarkId: 'mullins-center',
      x: spot.x,
      y,
      z: spot.z,
      yaw: spot.yaw,
      root: reindeer.root,
      rightArm: reindeer.rightArm,
      head: reindeer.head,
      waveTimer: 0,
      nodTimer: 0,
    });
  }

  const railJam = anchors.find(a => a.id === 'southwest-rail-jam');
  if (railJam) {
    // Stands on the finish-corral snow beside the arch, outside the rider's lane.
    const [rx, rz] = railJamToWorld(RAIL_JAM_COURSE.npcX, RAIL_JAM_COURSE.npcZ);
    const ry = Math.max(ground(rx, rz), railJamFloorY(ground, RAIL_JAM_COURSE.npcZ) + RAIL_JAM_RUNOUT_Y);
    const npcYaw = RAIL_JAM_COURSE.npcYaw + RAIL_JAM_COURSE.yaw;
    const coach = createRailJamNpc(material);
    coach.root.position.set(rx, ry, rz);
    coach.root.rotation.y = npcYaw;
    group.add(coach.root);
    npcs.push({
      id: 'southwest-rail-jam-npc',
      kind: 'railjam',
      name: 'UMSBC Rail Jam Organizer',
      landmarkId: railJam.id,
      x: rx,
      y: ry,
      z: rz,
      yaw: npcYaw,
      root: coach.root,
      rightArm: coach.rightArm,
      head: coach.head,
      waveTimer: 0,
      nodTimer: 0,
    });
  }

  let kegTime = -1;
  let wasVisible = true;
  let gulped = false;
  const inverted = new Quaternion();
  const standing = new Quaternion();
  const previousView = new Quaternion();
  const target = new Vector3();
  const ankle = new Vector3();
  const armDown = new Vector3(0, -1, 0);
  const cameraOffset = new Vector3(3.4, 1.7, 2.2);
  const up = new Vector3(0, 1, 0);
  const grip = new Vector3();

  function canKegStand() {
    const state = player.state;
    return kegTime < 0 && state.mode === 'walk' && !state.swimming && !state.ridingBus && !state.seated &&
      !state.hasFootball && !state.hasBasketball && !state.hasLobster;
  }

  function startKegStand() {
    if (!thad || !canKegStand() || nearestNpc() !== thad) return false;
    kegTime = 0;
    gulped = false;
    wasVisible = player.model.visible;
    player.resetInput();
    player.setFrozen(true);
    return true;
  }

  function finishKegStand() {
    kegTime = -1;
    player.model.visible = wasVisible;
    player.setFrozen(false);
    for (const arm of [thad?.leftArm, thad?.rightArm]) {
      arm?.rotation.set(0, 0, 0);
      arm?.scale.setScalar(1);
    }
  }

  function animateKegStand(dt: number, camera: PerspectiveCamera, onDrink: () => void) {
    if (!thad || kegTime < 0) return;
    kegTime += dt;
    if (kegTime >= 3 - 1e-8) {
      finishKegStand();
      onDrink();
      return;
    }
    if (!gulped && kegTime >= 1.1) {
      gulped = true;
      audio.playGulp();
    }

    const lift = MathUtils.smoothstep(Math.min(kegTime, 3 - kegTime), 0, 0.52);
    player.model.visible = true;
    // The inverted avatar faces Thad; its mouth ends up just above the tap.
    const tilt = Math.sin(kegTime * 11) * 0.025;
    standing.copy(player.model.quaternion);
    player.model.rotation.set(0, thad.yaw, Math.PI + tilt, 'YXZ');
    inverted.copy(player.model.quaternion);
    player.model.quaternion.copy(standing).slerp(inverted, lift);
    target.copy(keg);
    target.y += 0.66 + 1.48 * player.model.scale.y + Math.sin(kegTime * 12) * 0.025;
    player.model.position.lerp(target, lift);

    for (const arm of [thad.leftArm, thad.rightArm]) {
      if (!arm) continue;
      ankle.set(-Math.sign(arm.position.x) * 0.11, 0.09, -0.035);
      ankle.multiply(player.model.scale).applyQuaternion(inverted).add(target);
      thad.root.worldToLocal(ankle).sub(arm.position);
      arm.scale.y = MathUtils.lerp(1, ankle.length() / 0.47, lift);
      grip.copy(ankle).normalize();
      arm.quaternion.identity().slerp(standing.setFromUnitVectors(armDown, grip), lift);
    }

    previousView.copy(camera.quaternion);
    target.copy(cameraOffset).applyAxisAngle(up, thad.yaw).add(keg);
    camera.position.lerp(target, lift);
    target.copy(keg);
    target.y += 1.1;
    camera.lookAt(target);
    camera.quaternion.slerp(previousView, 1 - lift);
  }

  let clock = 0;
  let nearest: NpcInstance | undefined;

  function nearestNpc(): NpcInstance | undefined {
    const { x, y, z } = player.pos;
    let best = INTERACT_REACH * INTERACT_REACH;
    let found: NpcInstance | undefined;
    for (const npc of npcs) {
      const tx = npc.tableX ?? npc.x;
      const tz = npc.tableZ ?? npc.z;
      const d = (tx - x) ** 2 + (tz - z) ** 2;
      if (d < best && Math.abs(npc.y - y) < 3.0) {
        best = d;
        found = npc;
      }
    }
    return found;
  }

  function interactNpc(npc: NpcInstance) {
    if (npc.kind === 'lobster') {
      if (player.state.mode !== 'walk' || player.state.swimming) return;
      if (player.state.hasLobster) {
        player.state.hasLobster = false;
        player.grantSpeedBoost('lobster', 10);
        onEatLobster?.();
        audio.playGulp();
        player.celebrate(player.pos.x, player.pos.y, player.pos.z, 'football');
      } else {
        player.state.hasFootball = player.state.hasBasketball = false;
        player.state.hasLobster = true;
        npc.nodTimer = 0.7;
        audio.playGrabBeer();
      }
    } else if (npc.kind === 'pizza') {
      player.grantSpeedBoost('pizza', 10);
      onEatPizza?.();
      npc.nodTimer = 0.7;
      audio.playGulp();
      player.celebrate(player.pos.x, player.pos.y, player.pos.z, 'football');
    } else if (npc.kind === 'lecture') {
      if (lecture?.available()) lecture.open();
    } else if (npc.kind === 'thad') {
      if (canKegStand()) onKegOffer?.();
    } else if (npc.kind === 'bartender') {
      onShotOffer?.();
    } else if (npc.kind === 'railjam') {
      npc.waveTimer = 2.0;
      onRailJamOffer?.();
    } else if (npc.kind === 'reindeer' || npc.greeting) {
      npc.waveTimer = 2.4;
      audio.playGrabBeer();
      onDialogue(npc.name, npc.greeting ?? REINDEER_LINE);
    }
  }

  function getPrompt(touch: boolean): NpcPrompt | undefined {
    if (!nearest) return undefined;
    if (nearest.kind === 'lecture') {
      if (!lecture?.available()) return;
      const student = nearest;
      return {
        action: touch ? 'Talk to Student' : '[E] Talk to Student',
        detail: 'Calc Midterm',
        availableWithBeer: true,
        trigger: () => interactNpc(student),
      };
    }
    if (nearest.kind === 'thad') {
      if (!canKegStand()) return;
      const npc = nearest;
      return {
        action: touch ? 'Talk to Thad' : '[E] Talk to Thad',
        detail: 'McGuirk Tailgate',
        availableWithBeer: true,
        trigger: () => interactNpc(npc),
      };
    }
    if (nearest.kind === 'greeter' || nearest.kind === 'bartender') {
      const npc = nearest;
      const action = npc.kind === 'bartender' ? 'Talk to Bartender' : `Talk to ${npc.name}`;
      return {
        action: touch ? action : `[E] ${action}`,
        detail: npc.landmarkId === 'cics' ? 'UMass CICS' : npc.kind === 'bartender' ? 'Monkey Bar' : 'Gorman Hall',
        availableWithBeer: true,
        trigger: () => interactNpc(npc),
      };
    }
    if (nearest.kind === 'railjam') {
      const npc = nearest;
      return {
        action: touch ? 'Talk to UMSBC Organizer' : '[E] Talk to UMSBC Organizer',
        detail: 'UMass Rail Jam · Southwest Beach',
        availableWithBeer: true,
        trigger: () => interactNpc(npc),
      };
    }
    if (nearest.kind === 'lobster') {
      if (player.state.hasLobster) {
        return {
          action: touch ? 'Eat Lobster' : '[E] Eat Lobster · Hold [F] Throw',
          detail: '1.5× Speed for 10s (or throw at someone!)',
          availableWithBeer: true,
          trigger: () => interactNpc(nearest!),
        };
      }
      return {
        action: touch ? 'Grab Lobster' : '[E] Grab Lobster',
        detail: `${nearest.name} · Eat or Throw`,
        availableWithBeer: true,
        trigger: () => interactNpc(nearest!),
      };
    }
    if (nearest.kind === 'pizza') {
      return {
        action: touch ? 'Eat Pizza' : '[E] Eat Pizza',
        detail: "Antonio's Pizza · 1.5× Speed (10s)",
        availableWithBeer: true,
        trigger: () => interactNpc(nearest!),
      };
    }
    return {
      action: touch ? 'Talk to UMass Reindeer' : '[E] Talk to UMass Reindeer',
      detail: 'Mullins Center',
      availableWithBeer: true,
      trigger: () => interactNpc(nearest!),
    };
  }

  function hitTarget(x: number, y: number, z: number): boolean {
    for (const npc of npcs) {
      if (y < npc.y || y > npc.y + 2.2) continue;
      const dNpc = (x - npc.x) ** 2 + (z - npc.z) ** 2;
      if (dNpc < 0.75 * 0.75) return true;
      if (npc.tableX !== undefined && npc.tableZ !== undefined && y <= npc.y + 1.05) {
        const dTable = (x - npc.tableX) ** 2 + (z - npc.tableZ) ** 2;
        if (dTable < 0.95 * 0.95) return true;
      }
    }
    return false;
  }

  function update(dt: number, cameraPos: Vector3) {
    clock += dt;
    nearest = nearestNpc();
    for (const npc of npcs) {
      const dx = npc.x - cameraPos.x;
      const dz = npc.z - cameraPos.z;
      npc.root.visible = dx * dx + dz * dz <= CULL_DIST_SQ;
      if (!npc.root.visible) continue;

      if (npc.kind === 'greeter') {
        const close = Math.abs(player.pos.y - npc.y) < 3 && Math.hypot(player.pos.x - npc.x, player.pos.z - npc.z) < 7;
        if (close && !npc.greetedOnApproach) npc.waveTimer = 2.4;
        npc.greetedOnApproach = close;
      }
      if (npc.waveTimer > 0) {
        npc.waveTimer = Math.max(0, npc.waveTimer - dt);
        const toPlayer = Math.atan2(player.pos.x - npc.x, player.pos.z - npc.z);
        const diff = Math.atan2(Math.sin(toPlayer - npc.root.rotation.y), Math.cos(toPlayer - npc.root.rotation.y));
        npc.root.rotation.y += diff * (1 - Math.exp(-8 * dt));
        if (npc.rightArm) {
          npc.rightArm.rotation.z = 2.45 + Math.sin(clock * 11) * 0.42;
          npc.rightArm.rotation.x = -0.25;
        }
        if (npc.head) npc.head.rotation.x = Math.sin(clock * 4) * 0.06;
      } else {
        const diff = Math.atan2(Math.sin(npc.yaw - npc.root.rotation.y), Math.cos(npc.yaw - npc.root.rotation.y));
        npc.root.rotation.y += diff * (1 - Math.exp(-4 * dt));
        if (npc.rightArm) {
          npc.rightArm.rotation.z = Math.sin(clock * 1.8) * 0.04;
          npc.rightArm.rotation.x = 0;
        }
        if (npc.nodTimer > 0) {
          npc.nodTimer = Math.max(0, npc.nodTimer - dt);
          if (npc.head) npc.head.rotation.x = Math.sin(npc.nodTimer * Math.PI * 3) * 0.18;
        } else if (npc.head) {
          npc.head.rotation.x = Math.sin(clock * 1.4) * 0.03;
        }
      }
    }
  }

  return {
    group,
    tailgateCooler,
    get kegStandActive() { return kegTime >= 0; },
    startKegStand,
    animateKegStand,
    npcs: (): NpcDescriptor[] => npcs.map(({ id, kind, name, landmarkId, x, y, z, yaw, tableX, tableZ }) => ({
      id,
      kind,
      name,
      landmarkId,
      x,
      y,
      z,
      yaw,
      ...(tableX !== undefined ? { tableX } : {}),
      ...(tableZ !== undefined ? { tableZ } : {}),
    })),
    getPrompt,
    interactNearby: () => {
      const target = nearestNpc();
      if (!target) return false;
      interactNpc(target);
      return true;
    },
    hitTarget,
    update,
    dispose() {
      if (kegTime >= 0) finishKegStand();
      lobsterTableGeo.dispose();
      pizzaTableGeo.dispose();
      group.traverse(o => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      material.dispose();
      group.clear();
    },
  };
}
