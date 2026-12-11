import { WINTER_CANOPY_FRAGMENT, WINTER_CANOPY_VARYINGS, WINTER_CANOPY_VERTEX } from './winter-canopy';
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4,
  type Material, MeshDepthMaterial, MeshLambertMaterial, Object3D, RGBADepthPacking, ShaderChunk,
  SRGBColorSpace, TextureLoader, Vector2, type Vector3,
} from 'three';
import { patchHorizonFog } from '../../engine/horizon-fog';
import modelUrl from './campus-trees.bin?url';
import { parseTreeModels, type TreeModel, type TreeModels } from './tree-models';
import atlasUrl from './campus-leaves.webp';
import normalsUrl from './campus-leaf-normals.webp';
import { SPECIES, type Species } from './palette';

export type DetailedSpecies = Species | 'cherryBlossom';
const DETAILED_SPECIES: readonly DetailedSpecies[] = [...SPECIES, 'cherryBlossom'];

export interface TreeInstance {
  x: number;
  z: number;
  height: number;
  width: number;
  mesh: InstancedMesh;
  index: number;
}

const TREES_PER_SPECIES = 28;
const LOD_STEP = 8;

// The checked-in meshes and texture atlas are produced by scripts/bake-campus-trees.mjs.
function decodeTreeGeometry(data: TreeModel | undefined): BufferGeometry {
  if (!data) throw new Error('Tree geometry is missing a species.');
  // Copies: the parsed models are cached and shared, and scale() rewrites the normals in place.
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(data.positions, n => n / 512), 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals.slice(), 3, true));
  geometry.setAttribute('uv', new BufferAttribute(data.uv.slice(), 2, true));
  geometry.setAttribute('color', new BufferAttribute(data.shades.slice(), 3, true));
  const canopy = new Float32Array(geometry.getAttribute('position').count);
  canopy.fill(1, data.branchVertexCount);
  geometry.setAttribute('canopy', new BufferAttribute(canopy, 1));
  geometry.setIndex(new BufferAttribute(data.indices.slice(), 1));
  geometry.computeBoundingBox();
  return geometry;
}

let modelRequest: Promise<TreeModels> | undefined;

/**
 * Starts downloading the tree meshes, once. The engine calls it at boot when the quality tier will show the detailed
 * trees, so they arrive with the world data instead of being requested after setTerrain.
 */
export function prefetchDetailedTrees(): Promise<TreeModels> {
  if (!modelRequest) {
    const request = fetch(modelUrl).then(async response => {
      if (!response.ok) throw new Error(`Tree geometry HTTP ${response.status}`);
      return parseTreeModels(await response.arrayBuffer());
    });
    modelRequest = request;
    request.catch(() => { if (modelRequest === request) modelRequest = undefined; });
  }
  return modelRequest;
}

function loadDetailedTrees(
  instances: Map<DetailedSpecies, TreeInstance[]>,
  ground: (x: number, z: number) => number,
  time: { value: number },
) {
  const group = new Group();
  group.name = 'EZ-Tree near foliage';
  group.visible = false;
  let disposed = false;
  const loader = new TextureLoader();
  function loadTexture(url: string) {
    let settle!: (loaded: boolean) => void;
    const ready = new Promise<boolean>(resolve => { settle = resolve; });
    const texture = loader.load(url, loaded => {
      if (disposed) loaded.dispose();
      settle(true);
    }, undefined, () => settle(false));
    texture.anisotropy = 8;
    return { texture, ready };
  }

  const { texture: map, ready: colorReady } = loadTexture(atlasUrl);
  const { texture: normalMap, ready: surfaceReady } = loadTexture(normalsUrl);
  map.colorSpace = SRGBColorSpace;
  const material = new MeshLambertMaterial({
    map, normalMap, normalScale: new Vector2(1.05, 1.05),
    vertexColors: true, alphaTest: .34, alphaToCoverage: true, side: DoubleSide,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.uTreeWindTime = time;
    shader.vertexShader = WINTER_CANOPY_VARYINGS + 'attribute float canopy; varying float vCanopy; uniform float uTreeWindTime;\n' + shader.vertexShader
      .replace('#include <color_vertex>', ShaderChunk.color_vertex.replace(
        'vColor.xyz *= instanceColor.xyz;',
        `float greenBias = smoothstep(-0.02, 0.05, instanceColor.g - instanceColor.r);
        vec3 warmTint = instanceColor.xyz * 1.48 + vec3(0.03);
        vec3 pineTint = instanceColor.xyz * 2.25 + vec3(0.24);
        vec3 speciesTint = mix(warmTint, pineTint, greenBias);
        vColor.xyz *= mix(vec3(1.0), speciesTint, mix(0.84, 0.52, greenBias) * canopy);`,
      ))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${WINTER_CANOPY_VERTEX}
        vCanopy = canopy;
        vec2 site = instanceMatrix[3].xz;
        float sway = sin(uTreeWindTime * 1.15 + dot(site, vec2(.055, .079)) + position.y * .16);
        float gust = sin(uTreeWindTime * 2.1 + dot(site, vec2(.09, -.04)) + position.x * .35);
        float flutter = sin(uTreeWindTime * 4.4 + dot(position, vec3(1.5, 2.1, -1.1)));
        float heightFrac = clamp(position.y / 14.0, 0.0, 1.0);
        transformed.x += (.010 * position.y * heightFrac * sway) + canopy * (.016 * position.y * gust + .026 * flutter);
        transformed.z += (.005 * position.y * heightFrac * sway) + canopy * (.009 * position.y * gust + .020 * flutter);`);

    shader.fragmentShader = WINTER_CANOPY_VARYINGS + 'varying float vCanopy;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 ${WINTER_CANOPY_FRAGMENT}`)
      .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      if (vCanopy > .5) {
        vec3 sun = normalize(mat3(viewMatrix) * uSunDir);
        vec3 eye = normalize(vViewPosition);
        vec3 halfAngle = normalize(sun + eye);
        float lamina = dot(normal, sun);
        float coat = pow(max(dot(normal, halfAngle), 0.0), 24.0);
        float edge = pow(1.0 - max(dot(normal, eye), 0.0), 2.0);
        float back = smoothstep(.04, .92, -lamina) * (0.42 + 0.58 * pow(max(0.0, dot(-sun, eye)), 1.6));
        vec3 leafColor = diffuseColor.rgb;
        float lit = clamp(umassLuma(reflectedLight.directDiffuse) / max(.018, umassLuma(leafColor)), .12, 1.0);
        vec3 transmitted = leafColor * vec3(1.32, 1.02, .58) * back * (.34 + .44 * lit);
        vec3 sheen = uSunTint * coat * (.075 + .085 * edge) * clamp(lamina, 0.0, 1.0) * lit;
        reflectedLight.directDiffuse += mix(transmitted + sheen, sheen * .8, uSnow) * (1.0 - .93 * uNight);
      }`,
    );
  };
  material.customProgramCacheKey = () => 'campus-leaf-surface';
  patchHorizonFog(material);
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map, alphaTest: material.alphaTest, side: DoubleSide });
  const geometryAssets: BufferGeometry[] = [];
  const batches: { species: DetailedSpecies; mesh: InstancedMesh; active: Map<TreeInstance, Matrix4> }[] = [];
  const swaps: {
    tree: InstancedMesh;
    origGeometry: BufferGeometry;
    origMaterial: Material | Material[];
    origDepth: Material | undefined;
    distant: BufferGeometry;
  }[] = [];
  let applied = false;
  let desiredEnabled = false;
  let previousX = NaN, previousZ = NaN, previousRange = 0;

  function setApplied(next: boolean) {
    if (applied === next) return;
    applied = next;
    group.visible = next;
    if (!next) {
      for (const { mesh, active } of batches) {
        for (const [tree, original] of active) {
          tree.mesh.setMatrixAt(tree.index, original);
          tree.mesh.instanceMatrix.needsUpdate = true;
        }
        active.clear();
        mesh.count = 0;
        mesh.visible = false;
      }
      for (const s of swaps) {
        s.tree.geometry = s.origGeometry;
        s.tree.material = s.origMaterial;
        s.tree.customDepthMaterial = s.origDepth;
        s.tree.computeBoundingSphere();
      }
      previousX = NaN;
      previousZ = NaN;
      previousRange = 0;
      return;
    }
    for (const s of swaps) {
      s.tree.geometry = s.distant;
      s.tree.material = material;
      s.tree.customDepthMaterial = depth;
      s.tree.computeBoundingSphere();
    }
    previousX = NaN;
  }

  const ready = Promise.all([prefetchDetailedTrees(), colorReady, surfaceReady]).then(([data, loaded, surfaceLoaded]) => {
    if (disposed || !loaded) return;
    if (!surfaceLoaded) {
      material.normalMap = null;
      material.needsUpdate = true;
    }
    for (const species of DETAILED_SPECIES) {
      const count = instances.get(species)?.length ?? 0;
      const cap = Math.max(1, Math.min(TREES_PER_SPECIES, count));
      const geometry = decodeTreeGeometry(data.near[species]);
      const mesh = new InstancedMesh(geometry, material, cap);
      mesh.name = `EZ-Tree ${species}`;
      mesh.count = 0;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.customDepthMaterial = depth;
      group.add(mesh);
      batches.push({ species, mesh, active: new Map() });
      geometryAssets.push(geometry);

      const originals = new Set(instances.get(species)?.map(tree => tree.mesh));
      if (!originals.size) continue;
      const distant = decodeTreeGeometry(data.distant[species]);
      const original = originals.values().next().value!;
      const scale = original.geometry.boundingBox!.max.y / distant.boundingBox!.max.y;
      distant.scale(scale, scale, scale);
      geometryAssets.push(distant);
      for (const tree of originals) {
        swaps.push({
          tree,
          origGeometry: tree.geometry,
          origMaterial: tree.material,
          origDepth: tree.customDepthMaterial,
          distant,
        });
      }
    }
    if (desiredEnabled) setApplied(true);
  }).catch(error => {
    if (!disposed) console.warn('Campus tree assets could not load', error);
  });
  const matrix = new Matrix4();
  const pose = new Object3D();
  const color = new Color();

  return {
    group,
    ready,
    update(focus: Vector3, detail: number, overview: boolean) {
      // Enable EZ-Tree detailed foliage on High (detail = 1.0) and Extreme (1.35) only.
      desiredEnabled = detail >= 1;
      if (!batches.length) return;
      setApplied(desiredEnabled);
      if (!desiredEnabled) return;
      const x = Math.round(focus.x / LOD_STEP) * LOD_STEP;
      const z = Math.round(focus.z / LOD_STEP) * LOD_STEP;
      const range = overview ? 0 : Math.round(42 + 68 * detail);
      if (x === previousX && z === previousZ && range === previousRange) return;
      previousX = x;
      previousZ = z;
      previousRange = range;
      for (const { species, mesh, active } of batches) {
        const distanceSq = (tree: TreeInstance) => (tree.x - x) ** 2 + (tree.z - z) ** 2;
        const sites = range ? (instances.get(species) ?? [])
          .filter(tree => distanceSq(tree) < ((active.has(tree) ? range + LOD_STEP : range)) ** 2)
          .sort((a, b) => distanceSq(a) - distanceSq(b))
          .slice(0, Math.min(mesh.instanceMatrix.count, Math.max(8, Math.round(22 * detail)))) : [];
        const nearby = new Set(sites);
        for (const [tree, original] of active) {
          if (nearby.has(tree)) continue;
          tree.mesh.setMatrixAt(tree.index, original);
          tree.mesh.instanceMatrix.needsUpdate = true;
          active.delete(tree);
        }
        sites.forEach((tree, i) => {
          let original = active.get(tree);
          if (!original) {
            original = new Matrix4();
            tree.mesh.getMatrixAt(tree.index, original);
            active.set(tree, original);
            matrix.copy(original).setPosition(tree.x, -10000, tree.z);
            tree.mesh.setMatrixAt(tree.index, matrix);
            tree.mesh.instanceMatrix.needsUpdate = true;
          }
          pose.setRotationFromMatrix(matrix.extractRotation(original));
          pose.position.set(tree.x, ground(tree.x, tree.z) - 0.15, tree.z);
          pose.scale.set(tree.width, tree.height / mesh.geometry.boundingBox!.max.y, tree.width);
          pose.updateMatrix();
          mesh.setMatrixAt(i, pose.matrix);
          tree.mesh.getColorAt(tree.index, color);
          mesh.setColorAt(i, color);
        });
        mesh.count = sites.length;
        mesh.visible = sites.length > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        if (sites.length) mesh.computeBoundingSphere();
      }
    },
    dispose() {
      disposed = true;
      setApplied(false);
      for (const { mesh } of batches) mesh.dispose();
      for (const geometry of geometryAssets) geometry.dispose();
      map.dispose();
      normalMap.dispose();
      material.dispose();
      depth.dispose();
      group.clear();
    },
  };
}

export function createDetailedTrees(...args: Parameters<typeof loadDetailedTrees>) {
  const group = new Group();
  let trees: ReturnType<typeof loadDetailedTrees> | undefined;
  function release() {
    if (!trees) return;
    group.remove(trees.group);
    trees.dispose();
    trees = undefined;
  }
  return {
    group,
    get ready() { return trees?.ready ?? Promise.resolve(); },
    setDetail(detail: number) {
      if (detail < 1) release();
      else if (!trees) {
        trees = loadDetailedTrees(...args);
        group.add(trees.group);
      }
    },
    update(focus: Vector3, detail: number, overview: boolean) {
      this.setDetail(detail);
      trees?.update(focus, detail, overview);
    },
    dispose: release,
  };
}
