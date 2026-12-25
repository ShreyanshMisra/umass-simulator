import { WINTER_CANOPY_FRAGMENT, WINTER_CANOPY_VARYINGS, WINTER_CANOPY_VERTEX } from './winter-canopy';
import {
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  ShaderChunk,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from 'three';
import { HORIZON_FOG_UNIFORMS, patchHorizonFog } from '../../engine/horizon-fog';
import type { Point, Polygon } from '../geodata';
import type { TerrainData } from '../load-terrain';
import { autumnRandom, forestSites } from './placement';
import { CHERRY_BLOSSOM_HEX, SPECIES, canopyColor } from './palette';
import { createCherryBlossomGeometry, createTreeGeometry } from './species';
import { createGrassTufts } from './tufts';
import { createDetailedTrees, type DetailedSpecies, type TreeInstance } from './detailed-trees';
import leafPhotoUrl from './falling-leaves.webp';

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
  propClearings: Point[] = [],
  hardscape: Polygon[] = [],
) {
  const group = new Group(),
    time = { value: 0 },
    random = autumnRandom(1017);
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.customProgramCacheKey = () => 'forest';
  material.onBeforeCompile = (s) => {
    s.uniforms.autumnTime = time;
    s.vertexShader =
      WINTER_CANOPY_VARYINGS + 'uniform float autumnTime; attribute float canopy;\n' +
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
        ${WINTER_CANOPY_VERTEX}
        vec2 site=instanceMatrix[3].xz;
        transformed.x += canopy * position.y * .014 * sin(autumnTime*1.4 + dot(site,vec2(.061,.083)) + position.y*.17);
      `,
        );
    s.fragmentShader = WINTER_CANOPY_VARYINGS + s.fragmentShader.replace(
      '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 ${WINTER_CANOPY_FRAGMENT}`,
    );
  };
  patchHorizonFog(material, { rough: 0.78, leaf: 0.5 });
  const allClearings = [...clearings, ...propClearings, ...SOUTHWEST_CHERRY_BLOSSOMS];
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

  const treeInstances = new Map<DetailedSpecies, TreeInstance[]>();
  SPECIES.forEach((species, speciesIndex) => {
    const instances: TreeInstance[] = [];
    treeInstances.set(species, instances);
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
        instances.push({ x, z, height: heightScale * naturalHeight, width: crownScale, mesh, index: i });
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
  const cherryHeight = cherryGeometry.boundingBox!.max.y;
  const cherryMesh = new InstancedMesh(cherryGeometry, material, SOUTHWEST_CHERRY_BLOSSOMS.length);
  cherryMesh.name = 'Southwest cherry blossoms';
  const cherryInstances: TreeInstance[] = [];
  treeInstances.set('cherryBlossom', cherryInstances);
  SOUTHWEST_CHERRY_BLOSSOMS.forEach(([x, z], i) => {
    pose.position.set(x, ground(x, z) - 0.15, z);
    pose.rotation.y = (i * 1.65) + 0.4;
    const scale = 0.88 + (i % 2) * 0.14;
    pose.scale.set(scale, scale, scale);
    pose.updateMatrix();
    cherryMesh.setMatrixAt(i, pose.matrix);
    cherryMesh.setColorAt(i, new Color(CHERRY_BLOSSOM_HEX[i % CHERRY_BLOSSOM_HEX.length]!));
    cherryInstances.push({ x, z, height: scale * cherryHeight, width: scale, mesh: cherryMesh, index: i });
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

  let disposed = false;
  const leafPhotos = new TextureLoader().load(leafPhotoUrl, texture => {
    if (disposed) texture.dispose();
    else leaves.visible = true;
  });
  leafPhotos.colorSpace = SRGBColorSpace;
  const leafMaterial = new MeshLambertMaterial({
    side: DoubleSide, map: leafPhotos, alphaTest: .36, alphaToCoverage: true,
  });
  const focus = { value: new Vector3() };
  leafMaterial.onBeforeCompile = shader => {
    shader.uniforms.autumnTime = time;
    shader.uniforms.leafFocus = focus;
    shader.vertexShader =
      'uniform float uSnow, autumnTime; uniform vec3 leafFocus; attribute float leafSpecies; attribute float leafSize; varying vec2 vFlakeUv;\n' +
      shader.vertexShader
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv.x = (vMapUv.x + leafSpecies) * .25;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFlakeUv = uv;
          vec3 seed = instanceMatrix[3].xyz;
          if (uSnow > .5) {
            float flutter = seed.x + autumnTime * .48;
            vec2 drift = vec2(autumnTime * .24 + sin(flutter) * .56, cos(flutter * .85) * .39);
            vec2 delta = mod(seed.xz * (2.0 / 3.0) + drift - leafFocus.xz + 36., 72.) - 36.;
            vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x);
            vec3 up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
            float scale = leafSize * .68 * (1. - smoothstep(29., 36., length(delta)));
            transformed = (right * position.x + up * position.y) * scale
              + vec3(leafFocus.x + delta.x, leafFocus.y + mod(seed.y - autumnTime * .40, 16.), leafFocus.z + delta.y) - seed;
          } else {
            float spin = seed.x + autumnTime * (1.0 + fract(seed.z) * 1.2);
            float roll = seed.y * .4 + autumnTime * 1.9;
            vec2 tilt = vec2(cos(roll), sin(roll)) * position.y;
            transformed = vec3(cos(spin) * position.x - sin(spin) * tilt.y,
                               tilt.x, sin(spin) * position.x + cos(spin) * tilt.y);
            vec2 drift = vec2(autumnTime * .56 + sin(spin) * .64, cos(spin * .71) * .44);
            vec2 delta = mod(seed.xz + drift - leafFocus.xz + 54., 108.) - 54.;
            transformed *= leafSize * (1. - smoothstep(41., 54., length(delta)));
            transformed += vec3(leafFocus.x + delta.x, leafFocus.y + mod(seed.y - autumnTime * .77, 16.),
                                leafFocus.z + delta.y) - seed;
          }
        `);
    shader.fragmentShader = 'varying vec2 vFlakeUv;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        if (uSnow > .5) {
          vec2 p = vFlakeUv * 2. - 1.;
          float r = length(p);
          float rays = abs(sin(atan(p.y, p.x + .00001) * 3.)) * r;
          float arms = 1. - smoothstep(.035, .17, rays);
          float diameter = 1. - smoothstep(.57, .98, r);
          diffuseColor = vec4(.94, .97, 1., max(arms * diameter, 1. - smoothstep(.12, .31, r)));
        } else {
          #include <map_fragment>
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(.17, .22, .30) * uSnow;');
  };
  leafMaterial.customProgramCacheKey = () => 'scanned-falling-leaves';
  patchHorizonFog(leafMaterial, { rough: 0.7, leaf: 1 });
  const leafGeometry = new PlaneGeometry(0.21, 0.19);
  const leafCount = 540;
  const variants = new Float32Array(leafCount), leafSizes = new Float32Array(leafCount);
  leafGeometry.setAttribute('leafSpecies', new InstancedBufferAttribute(variants, 1));
  leafGeometry.setAttribute('leafSize', new InstancedBufferAttribute(leafSizes, 1));
  const leaves = new InstancedMesh(leafGeometry, leafMaterial, leafCount);
  leaves.name = 'Seasonal leaf and snow particles';
  leaves.frustumCulled = false;
  leaves.visible = false;
  pose.rotation.set(0, 0, 0);
  const leafTint = new Color();
  for (let i = 0; i < leaves.count; i++) {
    variants[i] = i % 4;
    pose.position.set(random() * 108, random() * 16, random() * 108);
    leafSizes[i] = .68 + random() * .53;
    pose.scale.setScalar(1);
    pose.updateMatrix();
    leaves.setMatrixAt(i, pose.matrix);
    leaves.setColorAt(i, leafTint.setScalar(.7 + random() * .29));
  }
  group.add(leaves);
  const detailedTrees = createDetailedTrees(treeInstances, ground, time);
  let detail = 1;
  const tufts = createGrassTufts(data, ground, clearings, time, hardscape);
  group.add(tufts.mesh, detailedTrees.group);
  return {
    group,
    get ready() { return detailedTrees.ready; },
    setDetail(scale: number) {
      detail = scale;
      detailedTrees.setDetail(scale);
      tufts.setDetail(scale);
    },
    update(seconds: number, target: Vector3, cameraPosition?: Vector3) {
      time.value = seconds;
      focus.value.copy(target);
      const snow = HORIZON_FOG_UNIFORMS.uSnow.value > 0.5;
      if (snow) tufts.mesh.visible = false;
      else tufts.update(target, cameraPosition);
      const overview = Boolean(cameraPosition && cameraPosition.y - target.y > 75);
      detailedTrees.update(target, detail, overview);
      if (cameraPosition) {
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
      disposed = true;
      detailedTrees.dispose();
      for (const geometry of geometries) geometry.dispose();
      for (const mesh of meshes) mesh.dispose();
      tufts.dispose();
      leaves.geometry.dispose();
      leaves.dispose();
      material.dispose();
      leafMaterial.dispose();
      leafPhotos.dispose();
    },
  };
}
