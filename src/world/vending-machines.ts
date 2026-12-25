import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { createController } from '../player/controller';

const SITES = [
  { x: 645, z: -385, yaw: -Math.PI / 4 },
  { x: 358, z: -1008, yaw: Math.PI / 2 },
  { x: 502, z: 22, yaw: Math.PI },
];
const QUESTION = [
  '.###.',
  '#...#',
  '....#',
  '..##.',
  '..#..',
  '.....',
  '..#..',
];

function createCabinet() {
  const parts: BufferGeometry[] = [];
  function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: string) {
    const indexed = new BoxGeometry(w, h, d);
    const geometry = indexed.toNonIndexed().translate(x, y, z);
    indexed.dispose();
    const { r, g, b } = new Color(hex);
    const colors = new Float32Array(geometry.attributes.position!.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    parts.push(geometry);
  }
  box(0.86, 1.58, 0.67, 0, 0.79, 0, '#303a32');
  box(0.90, 0.11, 0.71, 0, 1.54, 0, '#4a5146');
  box(0.89, 0.12, 0.70, 0, 0.06, 0, '#1a211d');
  box(0.65, 0.72, 0.034, -0.015, 1.09, 0.337, '#111e19');
  box(0.49, 0.24, 0.032, -0.042, 0.32, 0.336, '#141914');
  box(0.56, 0.055, 0.054, -0.041, 0.18, 0.347, '#626958');
  box(0.13, 0.17, 0.02, 0.265, 0.64, 0.338, '#798070');
  box(0.014, 0.06, 0.022, 0.273, 0.668, 0.348, '#18231b');
  box(0.05, 0.025, 0.025, 0.265, 0.601, 0.352, '#484a3c');
  const cabinet = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return cabinet;
}

function createQuestion() {
  const parts = QUESTION.flatMap((row, y) => [...row].flatMap((pixel, x) =>
    pixel === '#' ? [new BoxGeometry(0.048, 0.048, 0.008).translate((x - 2) * 0.052 - 0.015, 1.12 + (3 - y) * 0.052, 0.357)] : []));
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return geometry;
}

export function createVendingMachines(player: ReturnType<typeof createController>, ground: (x: number, z: number) => number) {
  const root = new Group();
  root.name = 'Mystery vending machines';
  const cabinet = createCabinet(), question = createQuestion();
  const bodyMaterial = patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }), { rough: 0.32 });
  const signMaterial = patchHorizonFog(new MeshBasicMaterial({ color: '#c1eaba' }));
  const machines = new InstancedMesh(cabinet, bodyMaterial, SITES.length), signs = new InstancedMesh(question, signMaterial, SITES.length);
  const machine = new Object3D();
  let count = 0;
  const spots = SITES.flatMap(({ x, z, yaw }) => {
    const clear = player.clearSpot(x, z, 13);
    if (!clear) return [];
    const [px, pz] = clear;
    const y = ground(px, pz);
    machine.position.set(px, y, pz);
    machine.rotation.y = yaw;
    machine.updateMatrix();
    machines.setMatrixAt(count, machine.matrix);
    signs.setMatrixAt(count++, machine.matrix);
    return [{ x: px, y, z: pz }];
  });
  machines.count = signs.count = count;
  root.add(machines, signs);
  return {
    root,
    nearby: () => spots.some(spot => Math.abs(spot.y - player.pos.y) < 1.8 &&
      Math.hypot(spot.x - player.pos.x, spot.z - player.pos.z) <= 2.35),
    dispose() {
      root.clear();
      machines.dispose();
      signs.dispose();
      cabinet.dispose();
      question.dispose();
      bodyMaterial.dispose();
      signMaterial.dispose();
    },
  };
}
