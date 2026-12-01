import type { BuildingFootprint, HeightmapMetadata, RoadsPathsData, ZonesData } from './geodata';

export interface TerrainGrid {
  metadata: HeightmapMetadata;
  samples: Float32Array;
}

export interface TerrainData {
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
  const [campus, surroundings, roadsPaths, buildings, zones] = await Promise.all([
    loadGrid('heightmap'), loadGrid('surroundings'),
    asset('roads-paths.json').then(r => r.json() as Promise<RoadsPathsData>),
    asset('buildings.json').then(r => r.json() as Promise<BuildingFootprint[]>),
    asset('zones.json').then(r => r.json() as Promise<ZonesData>),
  ]);
  if (!Array.isArray(zones.landmarks) || !Array.isArray(zones.landmarkFootprints)) throw new Error('Invalid landmark data.');
  if (!Array.isArray(roadsPaths.roads) || !Array.isArray(roadsPaths.pond)) throw new Error('Invalid road and pond data.');
  if (campus.metadata.baseElevationM !== surroundings.metadata.baseElevationM) throw new Error('Terrain elevation datums differ.');
  return { campus, surroundings, roadsPaths, buildings, zones };
}
