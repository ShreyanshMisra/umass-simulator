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
import { createPerson, LOOKS, type LookId, type Person, type PersonPose } from './people';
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
  person: Person;
  idle: NonNullable<PersonPose['idle']>;
  /** Eased head turn towards the player, and the raised arm. */
  look: number;
  wave: number;
  waveTimer: number;
  nodTimer: number;
  greeting?: string;
  greetedOnApproach?: boolean;
}

const INTERACT_REACH = 3.4;
/** Shoulder to palm with a straight elbow. */
const ARM_LENGTH = 0.58;
const CULL_DIST_SQ = 95 * 95;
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
  function addPerson(look: LookId) {
    const person = createPerson(LOOKS[look], material);
    return { person, root: person.root, idle: 'stand' as NpcInstance['idle'], look: 0, wave: 0, waveTimer: 0, nodTimer: 0 };
  }

  if (lecture) {
    const { x, z } = lecture;
    const y = ground(x, z);
    const student = addPerson('student');
    student.root.position.set(x, y, z);
    student.root.rotation.y = 0.55;
    group.add(student.root);
    npcs.push({
      ...student, id: 'calc-student', name: 'Calc Student', kind: 'lecture', landmarkId: 'southwest',
      x, y, z, yaw: 0.55, idle: 'hold',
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
    const appearance = addPerson(id);
    appearance.root.name = name;
    appearance.root.position.set(x, y, z);
    appearance.root.rotation.y = spot.yaw;
    group.add(appearance.root);
    const npc: NpcInstance = {
      ...appearance, id, kind: id === 'bartender' || id === 'thad' ? id : 'greeter', name, landmarkId,
      x, y, z, yaw: spot.yaw, idle: id === 'bartender' ? 'polish' : id === 'sonny' ? 'hold' : 'hips',
      ...(greeting ? { greeting } : {}),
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
    const vendor = addPerson(kind === 'lobster' ? anchor.id as LookId : 'pizza');
    vendor.root.position.set(0, 0, -0.78);
    root.add(tableMesh, vendor.root);
    group.add(root);

    npcs.push({
      ...vendor,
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
      idle: 'serve',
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
    const reindeer = addPerson('reindeer');
    reindeer.root.scale.setScalar(1.07);
    reindeer.root.position.set(spot.x, y, spot.z);
    reindeer.root.rotation.y = spot.yaw;
    group.add(reindeer.root);
    npcs.push({
      ...reindeer,
      id: 'umass-reindeer',
      kind: 'reindeer',
      name: 'UMass Reindeer',
      landmarkId: 'mullins-center',
      x: spot.x,
      y,
      z: spot.z,
      yaw: spot.yaw,
    });
  }

  const railJam = anchors.find(a => a.id === 'southwest-rail-jam');
  if (railJam) {
    // Stands on the finish-corral snow beside the arch, outside the rider's lane.
    const [rx, rz] = railJamToWorld(RAIL_JAM_COURSE.npcX, RAIL_JAM_COURSE.npcZ);
    const ry = Math.max(ground(rx, rz), railJamFloorY(ground, RAIL_JAM_COURSE.npcZ) + RAIL_JAM_RUNOUT_Y);
    const npcYaw = RAIL_JAM_COURSE.npcYaw + RAIL_JAM_COURSE.yaw;
    const coach = addPerson('organizer');
    coach.root.position.set(rx, ry, rz);
    coach.root.rotation.y = npcYaw;
    group.add(coach.root);
    npcs.push({
      ...coach,
      id: 'southwest-rail-jam-npc',
      kind: 'railjam',
      name: 'UMSBC Rail Jam Organizer',
      landmarkId: railJam.id,
      x: rx,
      y: ry,
      z: rz,
      yaw: npcYaw,
      idle: 'hold',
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
  const straight = new Quaternion();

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
    if (thad) for (const arm of [thad.person.bones.leftArm, thad.person.bones.rightArm]) arm.scale.setScalar(1);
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

    const { torso, leftArm, rightArm, leftForearm, rightForearm } = thad.person.bones;
    thad.root.updateWorldMatrix(true, true);
    for (const [arm, forearm] of [[leftArm, leftForearm], [rightArm, rightForearm]] as const) {
      ankle.set(Math.sign(arm.position.x) * 0.11, 0.09, -0.035);
      ankle.multiply(player.model.scale).applyQuaternion(inverted).add(target);
      torso.worldToLocal(ankle).sub(arm.position);
      arm.scale.y = MathUtils.lerp(1, ankle.length() / ARM_LENGTH, lift);
      grip.copy(ankle).normalize();
      arm.quaternion.slerp(standing.setFromUnitVectors(armDown, grip), lift);
      forearm.quaternion.slerp(straight, lift);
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

  const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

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
      npc.waveTimer = Math.max(0, npc.waveTimer - dt);
      npc.nodTimer = Math.max(0, npc.nodTimer - dt);
      const waving = npc.waveTimer > 0;
      const px = player.pos.x - npc.x, pz = player.pos.z - npc.z;
      const facing = turnTo(npc.root.rotation.y, Math.atan2(px, pz));
      // Vendors stay square to their table; everyone else turns to whoever they wave at.
      const wanted = waving && npc.tableX === undefined ? facing : turnTo(npc.root.rotation.y, npc.yaw);
      npc.root.rotation.y += wanted * (1 - Math.exp(-(waving ? 8 : 4) * dt));
      const attentive = px * px + pz * pz < 64 && Math.abs(player.pos.y - npc.y) < 3 && Math.abs(facing) < 1.9;
      npc.look += ((attentive ? MathUtils.clamp(facing, -1.05, 1.05) : 0) - npc.look) * (1 - Math.exp(-5 * dt));
      npc.wave = MathUtils.clamp(npc.wave + (waving ? dt : -dt) * 7, 0, 1);
      npc.person.pose({
        clock: clock + npc.x, idle: npc.idle, look: npc.look, wave: npc.wave,
        nod: npc.nodTimer > 0 ? Math.sin(npc.nodTimer * Math.PI * 3) * 0.18 : 0,
      });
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
      for (const { person } of npcs) person.dispose();
      group.traverse(o => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      material.dispose();
      group.clear();
    },
  };
}
