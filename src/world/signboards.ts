import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group,
  Mesh, MeshLambertMaterial, Object3D, OctahedronGeometry, PlaneGeometry, SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { Point, Polygon } from './geodata';

const SIGNS = [
  { kind: 'campus', point: [-61, -10], yaw: 1.03, title: 'Old Chapel', detail: 'HISTORIC CAMPUS' },
  { kind: 'campus', point: [47, -86], yaw: Math.PI / 2, title: 'Campus Pond', detail: 'CAMPUS CENTER' },
  { kind: 'campus', point: [-83, -128], yaw: 1.14, title: 'W.E.B. Du Bois Library', detail: 'UMASS AMHERST LIBRARIES' },
  { kind: 'campus', point: [109, 348], yaw: -0.2, title: 'Haigis Mall', detail: 'MASSACHUSETTS AVENUE' },
  { kind: 'gateway', point: [420, 380], yaw: -0.49, title: 'MASSACHUSETTS', detail: 'The Commonwealth’s Flagship Campus' },
  { kind: 'town', point: [629, 1448], yaw: -2.25, title: 'Amherst Town Common', detail: 'DOWNTOWN AMHERST' },
] as const;
type Sign = (typeof SIGNS)[number];

export const SIGN_CLEARINGS: Point[] = SIGNS.map(({ point: [x, z] }) => [x, z]);

const panelWidth = 512;
const panelHeight = 256;
const atlasWidth = panelWidth * 2;
const atlasHeight = panelHeight * 4;
const ink = '#f7f4eb';
const maroon = '#881c1c';
const metal = '#24292a';

function paintFace(ctx: CanvasRenderingContext2D, sign: Sign, index: number) {
  ctx.save();
  ctx.translate(index % 2 * panelWidth, Math.floor(index / 2) * panelHeight);
  const gateway = sign.kind === 'gateway';
  const town = sign.kind === 'town';
  ctx.fillStyle = gateway ? '#773238' : town ? '#2e4c3b' : maroon;
  ctx.fillRect(0, 0, panelWidth, panelHeight);
  ctx.strokeStyle = gateway ? '#c0a477' : town ? '#d4bc8f' : '#aa6d6d';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, panelWidth - 24, panelHeight - 24);
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = gateway ? 'center' : 'left';
  const x = gateway ? 256 : 40;
  ctx.font = gateway ? '24px Georgia, serif' : 'bold 23px Arial, sans-serif';
  ctx.fillText(gateway ? 'UNIVERSITY OF' : town ? 'AMHERST, MASSACHUSETTS' : 'UMASS AMHERST', x, 62);
  ctx.fillStyle = gateway || town ? '#d1b78c' : '#c98c86';
  ctx.fillRect(gateway ? 92 : 40, 88, gateway ? 328 : 432, 2);
  ctx.fillStyle = ink;
  ctx.font = gateway ? 'bold 49px Georgia, serif' : town ? 'bold 40px Georgia, serif' : 'bold 43px Arial, sans-serif';
  ctx.fillText(sign.title, x, 133, gateway ? 450 : 432);
  ctx.font = gateway ? 'italic 22px Georgia, serif' : 'bold 21px Arial, sans-serif';
  ctx.fillText(sign.detail, x, 193, 432);
  ctx.fillStyle = '#aaa298';
  for (const bx of [21, 491]) for (const y of [21, 235]) {
    ctx.beginPath();
    ctx.arc(bx, y, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function createSignboards(ground: (x: number, z: number) => number) {
  const group = new Group();
  group.name = 'Campus and town signboards';
  const canvas = document.createElement('canvas');
  canvas.width = atlasWidth;
  canvas.height = atlasHeight;
  const ctx = canvas.getContext('2d')!;
  const atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  const faces: BufferGeometry[] = [];
  const frames: BufferGeometry[] = [];
  const obstacles: Polygon[] = [];
  const pose = new Object3D();
  const color = new Color();

  function frame(geometry: BufferGeometry, x: number, y: number, z: number, hex: string) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (part !== geometry) geometry.dispose();
    part.deleteAttribute('uv');
    part.translate(x, y, z).applyMatrix4(pose.matrix);
    const count = part.getAttribute('position').count;
    const rgb = new Float32Array(count * 3);
    color.set(hex);
    for (let i = 0; i < count; i++) color.toArray(rgb, i * 3);
    part.setAttribute('color', new Float32BufferAttribute(rgb, 3));
    frames.push(part);
  }

  function face(width: number, height: number, center: number, depth: number, index: number, back: boolean) {
    const plane = new PlaneGeometry(width, height);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const x = index % 2 * panelWidth + 3 + uv.getX(i) * (panelWidth - 6);
      const y = Math.floor(index / 2) * panelHeight + 3 + (1 - uv.getY(i)) * (panelHeight - 6);
      uv.setXY(i, x / atlasWidth, 1 - y / atlasHeight);
    }
    if (back) plane.rotateY(Math.PI);
    plane.translate(0, center, (back ? -1 : 1) * (depth / 2 + 0.004));
    plane.applyMatrix4(pose.matrix);
    faces.push(plane);
  }

  function obstacle(halfWidth: number, halfDepth: number, z: number) {
    const corners: Point[] = [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth]];
    const { x, z: worldZ } = pose.position;
    const cos = Math.cos(pose.rotation.y), sin = Math.sin(pose.rotation.y);
    obstacles.push([corners.map(([u, v]) => [x + cos * u + sin * (v + z), worldZ - sin * u + cos * (v + z)])]);
  }

  function gatewayPlanter() {
    frame(new BoxGeometry(5.25, 0.47, 1.94), 0, 0.13, 0.1, '#665b4d');
    frame(new BoxGeometry(4.79, 0.15, 1.52), 0, 0.40, 0.1, '#45382a');
    const stones = ['#867768', '#765f50', '#aa9780', '#786f61', '#5e574e'];
    for (let course = 0; course < 4; course++) {
      for (let i = 0; i < 13; i++) {
        const x = (i - 6) * 0.395 + (course % 2 ? 0.095 : -0.03);
        const y = 0.04 + course * 0.105;
        const tint = stones[(i * 3 + course * 4) % stones.length]!;
        const depth = 0.25 + 0.025 * Math.sin(i * 4.31 + course);
        frame(new BoxGeometry(0.375, 0.091, depth), x, y, 0.965, tint);
        frame(new BoxGeometry(0.375, 0.091, depth), x, y, -0.77, tint);
      }
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
        frame(new BoxGeometry(0.23, 0.091, 0.39), side * 2.54, 0.04 + course * 0.105,
          (i - 1.5) * 0.42 + 0.10, stones[(i + course * 2) % stones.length]!);
      }
    }
    frame(new BoxGeometry(5.34, 0.09, 0.30), 0, 0.45, 0.96, '#a09582');
    frame(new BoxGeometry(5.34, 0.09, 0.30), 0, 0.45, -0.77, '#a09582');
    for (let i = 0; i < 52; i++) {
      const x = Math.sin(i * 5.13) * 2.34;
      const z = Math.cos(i * 3.82) * 0.64 + 0.12;
      const peak = 0.63 + Math.cos(i * 8.43) * 0.11;
      const greens = i % 2 ? '#556640' : '#444f34';
      frame(new OctahedronGeometry(0.19).scale(1.25, 0.96, 0.8), x, 0.57, z, greens);
      const flower = Math.sin(x * 2.1 + z) < -0.04 ? '#aa4745' : '#e8e5d6';
      frame(new OctahedronGeometry(0.09).scale(1.2, 0.5, 1.1), x + 0.07, peak + 0.07, z, flower);
    }
  }

  SIGNS.forEach((sign, index) => {
    const [x, z] = sign.point;
    pose.position.set(x, ground(x, z), z);
    pose.rotation.y = sign.yaw;
    pose.updateMatrix();
    paintFace(ctx, sign, index);
    const gateway = sign.kind === 'gateway';
    const town = sign.kind === 'town';
    const width = gateway ? 3.56 : town ? 2.18 : 2.08;
    const height = gateway ? 1.60 : town ? 0.96 : 0.91;
    const center = gateway ? 1.99 : 1.47;
    const depth = gateway ? 0.12 : 0.062;
    if (gateway) gatewayPlanter();
    const postHeight = gateway ? 2.93 : 1.98;
    const postWidth = gateway ? 0.32 : 0.092;
    const postOffset = width / 2 + (gateway ? 0.12 : 0.035);
    if (gateway) obstacle(2.67, 0.98, 0.10);
    else obstacle(postOffset + 0.075, 0.08, 0);
    for (const side of [-1, 1]) {
      const postX = postOffset * side;
      frame(new BoxGeometry(postWidth, postHeight + 0.3, postWidth), postX, (postHeight - 0.3) / 2, 0, metal);
      frame(new BoxGeometry(postWidth + 0.054, 0.045, postWidth + 0.054), postX, postHeight, 0, '#3f4140');
      frame(new BoxGeometry(postWidth + 0.055, 0.055, postWidth + 0.055), postX, gateway ? 0.48 : 0.035, 0, '#55534a');
    }
    frame(new BoxGeometry(width + 0.036, height + 0.036, depth), 0, center, 0, metal);
    for (const side of [-1, 1])
      frame(new BoxGeometry(width + 0.07, 0.028, depth + 0.028), 0, center + side * (height / 2 + 0.016), 0, '#393737');
    face(width, height, center, depth, index, false);
    face(width, height, center, depth, index, true);
  });

  const structure = new Mesh(mergeGeometries(frames), patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }), { rough: 0.46, metal: 0.25 }));
  structure.castShadow = true;
  structure.receiveShadow = true;
  const graphics = new Mesh(mergeGeometries(faces), patchHorizonFog(new MeshLambertMaterial({ map: atlas, emissive: '#222021', emissiveMap: atlas, emissiveIntensity: 0.30 }), { rough: 0.42 }));
  graphics.receiveShadow = true;
  group.add(structure, graphics);
  for (const part of [...frames, ...faces]) part.dispose();

  return {
    group,
    obstacles,
    dispose() {
      atlas.dispose();
      for (const mesh of [structure, graphics]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      group.clear();
    },
  };
}
