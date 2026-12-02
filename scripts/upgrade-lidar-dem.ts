import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { HeightmapMetadata, RoadsPathsData } from '../src/world/geodata';
import { source, sampleDem, saveGrid, saveSurroundings } from './dem';
import { cache, download, readCache, world, writeAtomic } from './files';
import { flattenPond } from './flatten-pond';
import { bounds, origin, xMin, xMax, zMin, zMax } from './geography';

const project = 'MA_Western_B24';
const tile = 'USGS_1M_18_x70y470_MA_Western_B24';
const sourceGeoTiff = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/' +
  project + '/TIFF/' + tile + '.tif';

interface RasterRecord {
  OBJECTID: number; LowPS: number; Name: string; URL: string; VerticalDatum: string;
  StartDate: number; EndDate: string;
}

// Resolve the current service ID from the stable native tile URL. An unlocked
// mosaic can silently return a coarser national DEM at the requested size.
async function findNativeTile() {
  const { west, south, east, north } = bounds;
  const url = new URL(source + '/query');
  url.search = new URLSearchParams({
    geometry: [west, south, east, north].join(','), geometryType: 'esriGeometryEnvelope',
    inSR: '4326', spatialRel: 'esriSpatialRelIntersects', where: `Name='${project}' AND LowPS=1`,
    outFields: 'OBJECTID,LowPS,Name,URL,VerticalDatum,StartDate,EndDate', returnGeometry: 'false', f: 'json',
  }).toString();
  const path = join(cache, tile + '-catalog.json');
  const cached = await readCache(path);
  const catalog = cached?.toString() ?? await (await download(url)).text();
  const records = JSON.parse(catalog).features as { attributes: RasterRecord }[] | undefined;
  const record = records?.map(f => f.attributes).find(r => r.URL === sourceGeoTiff && r.Name === project &&
    r.LowPS === 1 && r.VerticalDatum.includes('NAVD 88') && Number.isInteger(r.OBJECTID));
  if (!record) throw new Error('USGS catalog did not identify the expected 1 m NAVD88 campus DEM.');
  if (!cached) await writeAtomic(path, catalog);
  return record;
}

const { pond }: RoadsPathsData = JSON.parse(await readFile(join(world, 'roads-paths.json'), 'utf8'));
if (!pond.length) throw new Error('A baked Campus Pond shoreline is required.');
const record = await findNativeTile();
const width = 512, height = 512;
const halfLon = (bounds.east - bounds.west) / (width - 1) / 2;
const halfLat = (bounds.north - bounds.south) / (height - 1) / 2;
const extent = [bounds.west - halfLon, bounds.south - halfLat, bounds.east + halfLon, bounds.north + halfLat];
const core = await sampleDem({ bounds, width, height }, { filename: tile + '-' + width + '.tif',
  columns: width, rows: height, extent, rasterId: record.OBJECTID });
const meta: HeightmapMetadata = {
  bounds, origin, width, height, xMin, zMin, stepX: (xMax - xMin) / (width - 1), stepZ: (zMax - zMin) / (height - 1),
  baseElevationM: core.minimum, format: 'float32-le-north-to-south', source,
  lidar: { project, sourceGeoTiff, nativeResolutionM: record.LowPS, verticalDatum: record.VerticalDatum,
    acquiredFrom: String(record.StartDate), acquiredThrough: record.EndDate, imageServerRasterId: record.OBJECTID },
};
for (const polygon of pond) flattenPond(core.samples, meta, polygon);
await saveSurroundings(meta);
await saveGrid('heightmap', meta, core.samples);
console.log(`${tile}: ${width} × ${height} samples, ${meta.stepX.toFixed(2)} × ${meta.stepZ.toFixed(2)} m spacing, ` +
  `${core.minimum.toFixed(2)}–${core.maximum.toFixed(2)} m NAVD88.`);
