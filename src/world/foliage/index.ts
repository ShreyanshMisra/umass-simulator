import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  ShaderChunk,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchHorizonFog } from '../../engine/horizon-fog';
import type { Point } from '../geodata';
import type { TerrainData } from '../load-terrain';
import { autumnRandom, forestSites } from './placement';
import { SPECIES, canopyColor } from './palette';
import { createTreeGeometry } from './species';
import { createGrassTufts } from './tufts';

/** Painted 128x128 leafy silhouette cutout + trunk for far tree LOD impostor cards. */
function createFarTreeTexture(): CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.clearRect(0, 0, size, size);

  // Trunk base in dark bark (#2b2019).
  ctx.fillStyle = '#33241c';
  ctx.fillRect(58, 74, 12, 54);
  ctx.fillRect(52, 114, 24, 14);

  // Neutral white/shaded leafy crown puffs (multiplied by per-tree autumn instanceColor).
  const puffs: [number, number, number, string][] = [
    [64, 52, 34, '#cfcfcf'],
    [40, 56, 24, '#dadada'],
    [88, 56, 24, '#d2d2d2'],
    [48, 34, 24, '#ececec'],
    [80, 36, 22, '#e6e6e6'],
    [64, 24, 22, '#f7f7f7'],
    [34, 72, 16, '#bdbdbd'],
    [94, 72, 16, '#bdbdbd'],
  ];
  for (const [cx, cy, r, fill] of puffs) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** 3 crossed planes (2 vertical + 1 top crown disc) so far trees read solidly from ground AND aerial views. */
function createFarTreeGeometry(): BufferGeometry {
  const cardA = new PlaneGeometry(1, 1);
  cardA.translate(0, 0.5, 0);
  const cardB = new PlaneGeometry(1, 1);
  cardB.rotateY(Math.PI / 2);
  cardB.translate(0, 0.5, 0);
  const top = new PlaneGeometry(0.92, 0.92);
  top.rotateX(-Math.PI / 2);
  top.translate(0, 0.64, 0);
  const parts = [cardA, cardB, top].map(g => {
    const non = g.toNonIndexed();
    g.dispose();
    const count = non.getAttribute('position').count;
    const normals = non.getAttribute('normal');
    // Bias card normals gently skyward so vertical billboards catch autumn sun cleanly.
    for (let i = 0; i < count; i++) {
      const ny = normals.getY(i);
      normals.setXYZ(i, normals.getX(i) * 0.45, Math.max(0.55, Math.abs(ny)), normals.getZ(i) * 0.45);
    }
    const cols = new Float32Array(count * 3).fill(1);
    non.setAttribute('color', new Float32BufferAttribute(cols, 3));
    return non;
  });
  const merged = mergeGeometries(parts) as BufferGeometry;
  parts.forEach(p => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

export function createFoliage(
  data: TerrainData,
  ground: (x: number, z: number) => number,
  clearings: Point[] = [],
) {
  const group = new Group(),
    time = { value: 0 },
    random = autumnRandom(1017);
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (s) => {
    s.uniforms.autumnTime = time;
    s.vertexShader =
      'uniform float autumnTime; attribute float canopy;\n' +
      s.vertexShader
        .replace(
          '#include <color_vertex>',
          ShaderChunk.color_vertex.replace(
            'vColor.xyz *= instanceColor.xyz;',
            'vColor.xyz *= mix(vec3(1.),instanceColor.xyz,canopy);',
          ),
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        vec2 site=instanceMatrix[3].xz;
        transformed.x += canopy * position.y * .014 * sin(autumnTime*1.4 + dot(site,vec2(.061,.083)) + position.y*.17);
      `,
        );
  };
  patchHorizonFog(material);
  const trees = forestSites(data, clearings).map((site) => {
    const pick = random();
    if (pick < 0.42) return { ...site, species: 'sugarMaple' };
    if (pick < 0.71) return { ...site, species: 'redOak' };
    if (pick < 0.91) return { ...site, species: 'goldenBirch' };
    return { ...site, species: 'pine' };
  });
  const { xMin, zMin, width, height, stepX, stepZ } = data.campus.metadata;
  const spanX = Math.max(1, (width - 1) * stepX),
    spanZ = Math.max(1, (height - 1) * stepZ);
  const gridCells = 4;
  const pose = new Object3D();
  const geometries = SPECIES.map((species) => createTreeGeometry(species));
  const meshes: InstancedMesh[] = [];
  const treeCells: {
    cell: number;
    mesh: InstancedMesh;
    cx: number;
    cz: number;
    radius: number;
    matrices: Float32Array;
    colors: Float32Array;
    count: number;
  }[] = [];

  SPECIES.forEach((species, speciesIndex) => {
    const geometry = geometries[speciesIndex]!;
    const box = geometry.boundingBox!;
    const naturalHeight = box.max.y;
    const naturalWidth = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const bySpecies = trees.filter((t) => t.species === species);
    const buckets = new Map<number, typeof bySpecies>();
    for (const tree of bySpecies) {
      const gx = Math.min(gridCells - 1, Math.max(0, Math.floor(((tree.x - xMin) / spanX) * gridCells)));
      const gz = Math.min(gridCells - 1, Math.max(0, Math.floor(((tree.z - zMin) / spanZ) * gridCells)));
      const cell = gz * gridCells + gx;
      const list = buckets.get(cell);
      if (list) list.push(tree);
      else buckets.set(cell, [tree]);
    }
    for (const [cell, batch] of buckets) {
      const mesh = new InstancedMesh(geometry, material, batch.length);
      const farMats = new Float32Array(batch.length * 16);
      const farCols = new Float32Array(batch.length * 3);
      const farM = new Matrix4();
      batch.forEach(({ x, z, canopyHeight }, i) => {
        const y = ground(x, z) - 0.15;
        const yaw = random() * Math.PI * 2;
        const variation = 0.65 + 0.48 * random();
        const heightScale = canopyHeight > 0 ? (canopyHeight + 0.15) / naturalHeight : variation;
        const crownScale = canopyHeight > 0 ? Math.sqrt(heightScale) : variation;
        pose.position.set(x, y, z);
        pose.rotation.set(0, yaw, 0);
        pose.scale.set(crownScale, heightScale, crownScale);
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
        const col = canopyColor(species, random);
        mesh.setColorAt(i, col);

        // Precompute Tier-2 far billboard matrix & color for this tree.
        pose.scale.set(naturalWidth * crownScale * 0.92, naturalHeight * heightScale, naturalWidth * crownScale * 0.92);
        pose.updateMatrix();
        farM.copy(pose.matrix);
        farMats.set(farM.elements, i * 16);
        farCols[i * 3] = col.r;
        farCols[i * 3 + 1] = col.g;
        farCols[i * 3 + 2] = col.b;
      });
      mesh.computeBoundingSphere();
      const sphere = mesh.boundingSphere!;
      mesh.name = `${species} ${cell}`;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      meshes.push(mesh);
      treeCells.push({
        cell,
        mesh,
        cx: sphere.center.x,
        cz: sphere.center.z,
        radius: sphere.radius,
        matrices: farMats,
        colors: farCols,
        count: batch.length,
      });
    }
  });

  // Tier-2 far billboard InstancedMesh (1 draw call for all distant/overview trees).
  const farTexture = createFarTreeTexture();
  const farGeometry = createFarTreeGeometry();
  const farMaterial = patchHorizonFog(new MeshLambertMaterial({
    map: farTexture ?? null,
    vertexColors: true,
    alphaTest: 0.42,
    side: DoubleSide,
  }));
  const farTrees = new InstancedMesh(farGeometry, farMaterial, Math.max(1, trees.length));
  farTrees.name = 'Far forest impostors';
  farTrees.castShadow = false;
  farTrees.receiveShadow = false;
  farTrees.frustumCulled = false;
  farTrees.setColorAt(0, new Color(1, 1, 1));
  farTrees.count = 0;
  group.add(farTrees);

  let detailScale = 1;
  let lastFarMask = '';

  function syncFarBatch() {
    let out = 0;
    const matArr = farTrees.instanceMatrix.array as Float32Array;
    const colArr = farTrees.instanceColor ? (farTrees.instanceColor.array as Float32Array) : undefined;
    for (const c of treeCells) {
      if (c.mesh.visible) continue;
      matArr.set(c.matrices, out * 16);
      if (colArr) colArr.set(c.colors, out * 3);
      out += c.count;
    }
    farTrees.count = out;
    farTrees.visible = out > 0;
    farTrees.instanceMatrix.needsUpdate = true;
    if (farTrees.instanceColor) farTrees.instanceColor.needsUpdate = true;
  }

  const leafMaterial = new MeshLambertMaterial({ side: DoubleSide });
  const focus = { value: new Vector3() };
  leafMaterial.onBeforeCompile = (s) => {
    s.uniforms.autumnTime = time;
    s.uniforms.leafFocus = focus;
    s.vertexShader =
      'uniform float autumnTime; uniform vec3 leafFocus;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vec3 seed=instanceMatrix[3].xyz;
      float phase=seed.x+autumnTime*2.4;
      transformed.x *= cos(phase);
      transformed.z += position.x*sin(phase);
      vec2 delta=mod(seed.xz+vec2(autumnTime*.7+sin(phase)*.5,cos(phase*.7)*.4)-leafFocus.xz+60.,120.)-60.;
      transformed *= 1.-smoothstep(48.,60.,length(delta));
      transformed += vec3(leafFocus.x+delta.x,leafFocus.y+mod(seed.y-autumnTime*.95,15.),leafFocus.z+delta.y)-seed;
    `,
      );
  };
  patchHorizonFog(leafMaterial);
  const leaves = new InstancedMesh(new PlaneGeometry(0.16, 0.09), leafMaterial, 640);
  leaves.name = 'Falling leaves';
  leaves.frustumCulled = false;
  pose.rotation.set(0, 0, 0);
  pose.scale.setScalar(1);
  for (let i = 0; i < leaves.count; i++) {
    pose.position.set(random() * 120, random() * 15, random() * 120);
    pose.updateMatrix();
    leaves.setMatrixAt(i, pose.matrix);
    leaves.setColorAt(i, new Color().setHSL(0.015 + random() * 0.095, 0.84, 0.43));
  }
  group.add(leaves);
  const tufts = createGrassTufts(data, ground, clearings, time);
  group.add(tufts.mesh);

  return {
    group,
    setDetail(scale: number) {
      detailScale = Math.max(0.4, Math.min(1, scale));
      tufts.setDetail(detailScale);
    },
    update(seconds: number, target: Vector3, cameraPosition?: Vector3) {
      time.value = seconds;
      focus.value.copy(target);
      tufts.update(target, cameraPosition);
      if (cameraPosition) {
        const overview = cameraPosition.y > 140;
        const nearRange = 210 + 170 * detailScale;
        const shadowRange = 135;
        let mask = '';
        for (const cell of treeCells) {
          if (overview || !farTexture) {
            // High aerial overview uses 1-draw-call impostors whenever texture is available.
            const showFull = !farTexture;
            cell.mesh.visible = showFull;
            cell.mesh.castShadow = false;
            mask += showFull ? '1' : '0';
            continue;
          }
          const d = Math.hypot(cell.cx - cameraPosition.x, cell.cz - cameraPosition.z) - cell.radius;
          const showFull = d <= nearRange;
          cell.mesh.visible = showFull;
          cell.mesh.castShadow = showFull && d <= shadowRange;
          mask += showFull ? '1' : '0';
        }
        if (mask !== lastFarMask) {
          lastFarMask = mask;
          if (farTexture) syncFarBatch();
        }
      }
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const mesh of meshes) mesh.dispose();
      farGeometry.dispose();
      farTrees.dispose();
      farTexture?.dispose();
      farMaterial.dispose();
      tufts.dispose();
      leaves.geometry.dispose();
      leaves.dispose();
      material.dispose();
      leafMaterial.dispose();
    },
  };
}
