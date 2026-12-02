import { SRGBColorSpace, Texture } from 'three';
import type { BuildingFootprint, HeightmapMetadata, RoadsPathsData, ZonesData } from './geodata';

export interface TerrainGrid {
  metadata: HeightmapMetadata;
  samples: Float32Array;
}

export type CanopyTree = [x: number, z: number, heightM: number];

export interface TerrainData {
  canopyTrees?: CanopyTree[];
  buildings: BuildingFootprint[];
  campus: TerrainGrid;
  surroundings: TerrainGrid;
  roadsPaths: RoadsPathsData;
  zones: ZonesData;
}

export async function loadTerrainData(signal: AbortSignal): Promise<TerrainData> {
  const base = new URL(import.meta.env.BASE_URL + 'world/', document.baseURI);
  async function asset(file: string) {
    const response = await fetch(new URL(file, base), { signal });
    if (!response.ok) throw new Error(`Failed to load ${file} (${response.status}).`);
    return response;
  }
  async function loadGrid(name: string): Promise<TerrainGrid> {
    const [metadata, bytes] = await Promise.all([
      asset(name + '.json').then(r => r.json() as Promise<HeightmapMetadata>),
      asset(name + '.bin').then(r => r.arrayBuffer()),
    ]);
    const { width, height, stepX, stepZ, xMin, zMin } = metadata;
    if (metadata.format !== 'float32-le-north-to-south' || !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 2 || height < 2 || !(stepX > 0 && stepZ > 0) || ![xMin, zMin, stepX, stepZ].every(Number.isFinite) ||
        bytes.byteLength !== width * height * 4) throw new Error(`Invalid ${name} dimensions or format.`);
    const view = new DataView(bytes);
    const samples = new Float32Array(width * height);
    for (let i = 0; i < samples.length; i++) {
      const value = view.getFloat32(i * 4, true);
      if (!Number.isFinite(value)) throw new Error(`Missing elevation in ${name}.`);
      samples[i] = value;
    }
    return { samples, metadata };
  }
  async function loadCanopy(): Promise<CanopyTree[]> {
    const response = await fetch(new URL('tree-canopy.json', base), { signal });
    // Older baked worlds predate the canopy layer. Static SPA servers can also
    // return their HTML index for a missing file.
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`Failed to load tree canopy (${response.status}).`);
    if (response.headers.get('content-type')?.includes('text/html')) return [];
    const { trees } = await response.json();
    if (!Array.isArray(trees) || !trees.every(tree => Array.isArray(tree) && tree.length === 3 &&
        tree.every(Number.isFinite) && tree[2] > 4)) throw new Error('Invalid canopy coordinates or height.');
    return trees;
  }
  const [campus, surroundings, roadsPaths, buildings, zones, canopyTrees] = await Promise.all([
    loadGrid('heightmap'), loadGrid('surroundings'),
    asset('roads-paths.json').then(r => r.json() as Promise<RoadsPathsData>),
    asset('buildings.json').then(r => r.json() as Promise<BuildingFootprint[]>),
    asset('zones.json').then(r => r.json() as Promise<ZonesData>), loadCanopy(),
  ]);
  if (!Array.isArray(zones.landmarks) || !Array.isArray(zones.landmarkFootprints)) throw new Error('Invalid landmark data.');
  if (!Array.isArray(roadsPaths.roads) || !Array.isArray(roadsPaths.pond)) throw new Error('Invalid road and pond data.');
  if (campus.metadata.baseElevationM !== surroundings.metadata.baseElevationM) throw new Error('Terrain elevation datums differ.');
  return { campus, surroundings, roadsPaths, buildings, zones, canopyTrees };
}

/**
 * The baked MassGIS aerial for the ground shader, or undefined when it is not
 * present. The WebP follows the repository's photo exclusion, so a fresh
 * checkout has none until `npm run bake:ortho`; the ground then stays fully
 * procedural. Rows run north to south, matching the terrain grid.
 */
export async function loadGroundOrtho(signal: AbortSignal, anisotropy = 4): Promise<Texture | undefined> {
  const url = new URL(import.meta.env.BASE_URL + 'world/ground_ortho.webp', document.baseURI);
  try {
    const response = await fetch(url, { signal });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return undefined;
    const bitmap = await createImageBitmap(await response.blob(), { imageOrientation: 'from-image' });
    const texture = new Texture(bitmap);
    texture.flipY = false;
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = anisotropy;
    texture.needsUpdate = true;
    return texture;
  } catch (error) {
    if (signal.aborted) throw error;
    console.warn('Ground aerial unavailable; using procedural ground only.', error);
    return undefined;
  }
}
