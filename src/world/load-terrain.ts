import { RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from 'three';
import lawnColor from './foliage/lawn-color.webp';
import lawnNormal from './foliage/lawn-normal.webp';
import lawnLitter from './foliage/leaf-litter.webp';
import { worldFiles } from 'virtual:world-files';
import { HEIGHT_FORMAT, unpackHeights } from './height-codec';
import { ktx2Texture } from './ktx2';
import type { LawnMaps } from './terrain-palette';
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

export type LoadProgress = (fraction: number, label: string) => void;

const FILE_WEIGHTS: Record<string, number> = {
  'heightmap.bin': 525_000,
  'roads-paths.json': 495_000,
  'buildings.json': 407_000,
  'tree-canopy.json': 107_000,
  'zones.json': 98_500,
  'surroundings.bin': 58_000,
  'heightmap.json': 800,
  'surroundings.json': 500,
};

/** Where a baked world file is served: a content-hashed asset in builds, the raw file in development. */
const worldUrl = (file: string) => new URL(import.meta.env.BASE_URL + (worldFiles[file] ?? 'world/' + file), document.baseURI);

export async function loadTerrainData(
  signal: AbortSignal,
  onProgress?: LoadProgress,
): Promise<TerrainData> {
  const loaded = new Map<string, number>();
  const totals = new Map<string, number>(Object.entries(FILE_WEIGHTS));

  function report(label: string) {
    if (!onProgress) return;
    let sumLoaded = 0;
    let sumTotal = 0;
    for (const [key, total] of totals) {
      sumTotal += total;
      sumLoaded += Math.min(total, loaded.get(key) ?? 0);
    }
    const frac = sumTotal > 0 ? Math.min(1, sumLoaded / sumTotal) : 0;
    onProgress(frac, label);
  }

  async function fetchOnce(file: string): Promise<Response> {
    const response = await fetch(worldUrl(file), { signal });
    if (!response.ok) throw new Error(`Failed to load ${file} (${response.status}).`);
    return response;
  }

  async function fetchWithRetry(file: string): Promise<Response> {
    try {
      return await fetchOnce(file);
    } catch (err) {
      if (signal.aborted) throw err;
      await new Promise(r => setTimeout(r, 150));
      return fetchOnce(file);
    }
  }

  async function readBytes(file: string, response: Response, label: string): Promise<Uint8Array> {
    const lenHeader = Number(response.headers.get('content-length') || 0);
    if (lenHeader > 0) totals.set(file, lenHeader);
    if (!response.body) {
      const buf = new Uint8Array(await response.arrayBuffer());
      loaded.set(file, buf.byteLength);
      totals.set(file, Math.max(buf.byteLength, totals.get(file) ?? 0));
      report(label);
      return buf;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        loaded.set(file, received);
        if (received > (totals.get(file) ?? 0)) totals.set(file, received);
        report(label);
      }
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged;
  }

  async function assetJson<T>(file: string, label: string): Promise<T> {
    const response = await fetchWithRetry(file);
    const bytes = await readBytes(file, response, label);
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  }

  async function assetBuffer(file: string, label: string): Promise<ArrayBuffer> {
    const response = await fetchWithRetry(file);
    const bytes = await readBytes(file, response, label);
    return bytes.slice().buffer;
  }

  async function loadGrid(name: string, label: string): Promise<TerrainGrid> {
    const [metadata, bytes] = await Promise.all([
      assetJson<HeightmapMetadata>(name + '.json', label),
      assetBuffer(name + '.bin', label),
    ]);
    const { width, height, stepX, stepZ, xMin, zMin } = metadata;
    const packed = metadata.format === HEIGHT_FORMAT;
    if ((!packed && metadata.format !== 'float32-le-north-to-south') || !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 2 || height < 2 || !(stepX > 0 && stepZ > 0) || ![xMin, zMin, stepX, stepZ].every(Number.isFinite) ||
        bytes.byteLength !== width * height * (packed ? 2 : 4)) throw new Error(`Invalid ${name} dimensions or format.`);
    if (packed) return { samples: unpackHeights(new Uint8Array(bytes), width), metadata };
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
    const response = await fetch(worldUrl('tree-canopy.json'), { signal });
    if (response.status === 404) {
      loaded.set('tree-canopy.json', FILE_WEIGHTS['tree-canopy.json']!);
      report('Loading canopy...');
      return [];
    }
    if (!response.ok) throw new Error(`Failed to load tree canopy (${response.status}).`);
    if (response.headers.get('content-type')?.includes('text/html')) return [];
    const bytes = await readBytes('tree-canopy.json', response, 'Loading canopy...');
    const { trees } = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(trees) || !trees.every(tree => Array.isArray(tree) && tree.length === 3 &&
        tree.every(Number.isFinite) && tree[2] > 4)) throw new Error('Invalid canopy coordinates or height.');
    return trees;
  }

  const [campus, surroundings, roadsPaths, buildings, zones, canopyTrees] = await Promise.all([
    loadGrid('heightmap', 'Downloading Amherst elevation...'),
    loadGrid('surroundings', 'Downloading valley terrain...'),
    assetJson<RoadsPathsData>('roads-paths.json', 'Downloading roads & pond...'),
    assetJson<BuildingFootprint[]>('buildings.json', 'Downloading campus buildings...'),
    assetJson<ZonesData>('zones.json', 'Downloading landmarks & zones...'),
    loadCanopy(),
  ]);
  if (!Array.isArray(zones.landmarks) || !Array.isArray(zones.landmarkFootprints)) throw new Error('Invalid landmark data.');
  if (!Array.isArray(roadsPaths.roads) || !Array.isArray(roadsPaths.pond)) throw new Error('Invalid road and pond data.');
  if (campus.metadata.baseElevationM !== surroundings.metadata.baseElevationM) throw new Error('Terrain elevation datums differ.');
  return { campus, surroundings, roadsPaths, buildings, zones, canopyTrees };
}

/**
 * The baked MassGIS aerial for the ground shader, or undefined when it is not present.
 * With `astc`, the GPU-compressed KTX2 is tried first (about 0.6 MB of GPU memory instead
 * of 22 MB) and the WebP is the fallback.
 */
export async function loadGroundOrtho(signal: AbortSignal, anisotropy = 4, astc = false): Promise<Texture | undefined> {
  if (astc) {
    try {
      const response = await fetch(worldUrl('ground_ortho.ktx2'), { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return ktx2Texture(await response.arrayBuffer(), anisotropy);
    } catch (error) {
      if (signal.aborted) throw error;
      console.warn('Compressed ground aerial unavailable; using the WebP.', error);
    }
  }
  try {
    const response = await fetch(worldUrl('ground_ortho.webp'), { signal });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return undefined;
    const blob = await response.blob();
    let texture: Texture;
    if (typeof createImageBitmap === 'function') {
      try {
        texture = new Texture(await createImageBitmap(blob, { imageOrientation: 'from-image' }));
      } catch (error) {
        if (signal.aborted) throw error;
        texture = new Texture(await createImageBitmap(blob));
      }
    } else {
      const objectUrl = URL.createObjectURL(blob);
      try {
        texture = await new TextureLoader().loadAsync(objectUrl);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }
    texture.flipY = false;
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = anisotropy;
    texture.needsUpdate = true;
    return texture;
  } catch (error) {
    if (signal.aborted) throw error;
    console.warn('Ground aerial unavailable; using procedural + painted ground.', error);
    return undefined;
  }
}

export async function loadLawnMaps(anisotropy: number): Promise<LawnMaps | undefined> {
  const loader = new TextureLoader();
  const [color, normal, litter] = await Promise.allSettled(
    [lawnColor, lawnNormal, lawnLitter].map(url => loader.loadAsync(url)),
  );
  if (color?.status !== 'fulfilled' || normal?.status !== 'fulfilled' || litter?.status !== 'fulfilled') {
    for (const map of [color, normal, litter]) if (map?.status === 'fulfilled') map.value.dispose();
    return undefined;
  }
  for (const texture of [color.value, normal.value, litter.value]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = anisotropy;
  }
  color.value.colorSpace = litter.value.colorSpace = SRGBColorSpace;
  return { color: color.value, normal: normal.value, litter: litter.value };
}
