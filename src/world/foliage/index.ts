import {
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  ShaderChunk,
  Vector3,
} from 'three';
import { patchHorizonFog } from '../../engine/horizon-fog';
import type { Point } from '../geodata';
import type { TerrainData } from '../load-terrain';
import { autumnRandom, forestSites } from './placement';
import { CHERRY_BLOSSOM_HEX, SPECIES, canopyColor } from './palette';
import { createCherryBlossomGeometry, createTreeGeometry } from './species';
import { createGrassTufts } from './tufts';

/** Southwest square between Hampshire Dining Commons, Prince, Coolidge, and Kennedy. */
export const SOUTHWEST_CHERRY_BLOSSOMS: readonly Point[] = [
  [-276, 529],
  [-262, 531],
  [-246, 529],
  [-234, 517],
];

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
  const allClearings = [...clearings, ...SOUTHWEST_CHERRY_BLOSSOMS];
  const trees = forestSites(data, allClearings).map((site) => {
    const pick = random();
    if (pick < 0.42) return { ...site, species: 'sugarMaple' };
    if (pick < 0.71) return { ...site, species: 'redOak' };
    if (pick < 0.91) return { ...site, species: 'goldenBirch' };
    return { ...site, species: 'pine' };
  });
  const { xMin, zMin, width, height, stepX, stepZ } = data.campus.metadata;
  const spanX = Math.max(1, (width - 1) * stepX),
    spanZ = Math.max(1, (height - 1) * stepZ);
  const gridCells = 2;
  const pose = new Object3D();
  const geometries = SPECIES.map((species) => createTreeGeometry(species));
  const meshes: InstancedMesh[] = [];
  const treeCells: { mesh: InstancedMesh; cx: number; cz: number; radius: number; maxDistSq: number }[] = [];

  SPECIES.forEach((species, speciesIndex) => {
    const geometry = geometries[speciesIndex]!;
    const naturalHeight = geometry.boundingBox!.max.y;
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
      batch.forEach(({ x, z, canopyHeight }, i) => {
        pose.position.set(x, ground(x, z) - 0.15, z);
        pose.rotation.y = random() * Math.PI * 2;
        const variation = 0.65 + 0.48 * random();
        const heightScale = canopyHeight > 0 ? (canopyHeight + 0.15) / naturalHeight : variation;
        const crownScale = canopyHeight > 0 ? Math.sqrt(heightScale) : variation;
        pose.scale.set(crownScale, heightScale, crownScale);
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
        mesh.setColorAt(i, canopyColor(species, random));
      });
      mesh.computeBoundingSphere();
      const sphere = mesh.boundingSphere!;
      mesh.name = `${species} ${cell}`;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      meshes.push(mesh);
      treeCells.push({
        mesh,
        cx: sphere.center.x,
        cz: sphere.center.z,
        radius: sphere.radius,
        maxDistSq: (1850 + sphere.radius) ** 2,
      });
    }
  });

  const cherryGeometry = createCherryBlossomGeometry();
  const cherryMesh = new InstancedMesh(cherryGeometry, material, SOUTHWEST_CHERRY_BLOSSOMS.length);
  cherryMesh.name = 'Southwest cherry blossoms';
  SOUTHWEST_CHERRY_BLOSSOMS.forEach(([x, z], i) => {
    pose.position.set(x, ground(x, z) - 0.15, z);
    pose.rotation.y = (i * 1.65) + 0.4;
    const scale = 0.88 + (i % 2) * 0.14;
    pose.scale.set(scale, scale, scale);
    pose.updateMatrix();
    cherryMesh.setMatrixAt(i, pose.matrix);
    cherryMesh.setColorAt(i, new Color(CHERRY_BLOSSOM_HEX[i % CHERRY_BLOSSOM_HEX.length]!));
  });
  cherryMesh.computeBoundingSphere();
  const cherrySphere = cherryMesh.boundingSphere!;
  cherryMesh.castShadow = cherryMesh.receiveShadow = true;
  group.add(cherryMesh);
  meshes.push(cherryMesh);
  geometries.push(cherryGeometry);
  treeCells.push({
    mesh: cherryMesh,
    cx: cherrySphere.center.x,
    cz: cherrySphere.center.z,
    radius: cherrySphere.radius,
    maxDistSq: (1850 + cherrySphere.radius) ** 2,
  });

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
      tufts.setDetail(scale);
    },
    update(seconds: number, target: Vector3, cameraPosition?: Vector3) {
      time.value = seconds;
      focus.value.copy(target);
      tufts.update(target, cameraPosition);
      if (cameraPosition) {
        const overview = cameraPosition.y > 140;
        const shadowRange = 145;
        for (const cell of treeCells) {
          if (overview) {
            cell.mesh.visible = true;
            cell.mesh.castShadow = false;
            continue;
          }
          const dx = cell.cx - cameraPosition.x, dz = cell.cz - cameraPosition.z;
          const distSq = dx * dx + dz * dz;
          cell.mesh.visible = distSq <= cell.maxDistSq;
          // Skip sun shadow casting for tree batches completely outside the 96m shadow box.
          cell.mesh.castShadow = cell.mesh.visible && Math.sqrt(distSq) - cell.radius <= shadowRange;
        }
      }
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const mesh of meshes) mesh.dispose();
      tufts.dispose();
      leaves.geometry.dispose();
      leaves.dispose();
      material.dispose();
      leafMaterial.dispose();
    },
  };
}
