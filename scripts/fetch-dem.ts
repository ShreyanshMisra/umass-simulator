import { join } from 'node:path';
import { fromArrayBuffer } from 'geotiff';
import type { HeightmapMetadata } from '../src/world/geodata';
import { sampleGrid } from '../src/world/elevation';
import { bounds as campus, origin, project, xMin, xMax, zMin, zMax } from './geography';
import { cache, download, readCache, world, writeAtomic } from './files';

const source = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer';
// Request one extra pixel on each side. The returned GeoTIFF transform places
// the sample centres exactly in the local coordinate system, for both resolutions.
async function sampleDem(bounds: typeof campus, width: number, height: number, pixel: number, filename: string) {
  const cachePath = join(cache, filename);
  const url = new URL(source + '/exportImage');
  const west = bounds.west - pixel, north = bounds.north + pixel;
  const cols = Math.ceil((bounds.east - bounds.west) / pixel) + 2;
  const rows = Math.ceil((bounds.north - bounds.south) / pixel) + 2;
  url.search = new URLSearchParams({
    bbox: [west, north - rows * pixel, west + cols * pixel, north].join(','),
    bboxSR: '4326', imageSR: '4326', size: [cols, rows].join(','),
    interpolation: 'RSP_BilinearInterpolation', format: 'tiff', pixelType: 'F32',
    renderingRule: JSON.stringify({ rasterFunction: 'None' }), f: 'image',
  }).toString();

  const cached = await readCache(cachePath);
  const bytes = cached ?? Buffer.from(await (await download(url)).arrayBuffer());
  const tiff = await fromArrayBuffer(Uint8Array.from(bytes).buffer);
  const image = await tiff.getImage();
  const [left, top] = image.getOrigin(), [dx, dy] = image.getResolution();
  const sourceWidth = image.getWidth(), sourceHeight = image.getHeight();
  const keys = image.getGeoKeys();
  if (keys?.GeographicTypeGeoKey !== 4326 || keys.GTRasterTypeGeoKey !== 1 ||
      image.getSamplesPerPixel() !== 1 || !(dx! > 0 && dy! < 0) ||
      left! + dx! / 2 > bounds.west || top! + dy! / 2 < bounds.north ||
      left! + dx! * (sourceWidth - 0.5) < bounds.east || top! + dy! * (sourceHeight - 0.5) > bounds.south) {
    throw new Error('Expected a WGS84 north-up elevation raster covering all grid sample centres.');
  }
  const raster = (await image.readRasters({ samples: [0] }))[0]!;
  const noData = image.getGDALNoData();
  if (!(raster instanceof Float32Array) || raster.some(v => !Number.isFinite(v) || v === noData || Math.abs(v) > 10000)) {
    throw new Error('USGS raster contains missing or invalid elevations.');
  }
  const samples = new Float32Array(width * height);
  let minimum = Infinity, maximum = -Infinity;
  for (let z = 0; z < height; z++) {
    const lat = bounds.north - (bounds.north - bounds.south) * z / (height - 1);
    for (let x = 0; x < width; x++) {
      const lon = bounds.west + (bounds.east - bounds.west) * x / (width - 1);
      const h = sampleGrid(raster, sourceWidth, sourceHeight, (lon - left!) / dx! - 0.5, (lat - top!) / dy! - 0.5);
      samples[z * width + x] = h;
      minimum = Math.min(minimum, samples[z * width + x]!);
      maximum = Math.max(maximum, samples[z * width + x]!);
    }
  }
  if (maximum - minimum < 1) throw new Error('USGS returned a flat elevation grid.');
  if (!cached) await writeAtomic(cachePath, bytes);
  return { samples, minimum, maximum };
}

async function saveGrid(file: string, meta: HeightmapMetadata, samples: Float32Array) {
  const bin = Buffer.alloc(samples.length * 4);
  samples.forEach((h, i) => bin.writeFloatLE(h - meta.baseElevationM, i * 4));
  await writeAtomic(join(world, file + '.bin'), bin);
  await writeAtomic(join(world, file + '.json'), JSON.stringify(meta));
}

const width = Math.ceil((xMax - xMin) / 10) + 1, height = Math.ceil((zMax - zMin) / 10) + 1;
const core = await sampleDem(campus, width, height, 1 / 12000, '3dep.tif');
const meta: HeightmapMetadata = {
  bounds: campus, origin, width, height, xMin, zMin, stepX: (xMax - xMin) / (width - 1),
  stepZ: (zMax - zMin) / (height - 1), baseElevationM: core.minimum, format: 'float32-le-north-to-south', source,
};

// A single ~100 m landscape ring gives the campus a measured horizon. Align its
// hole with the playable map and keep both rasters on the same elevation datum.
const colsAcrossCampus = 20, rowsAcrossCampus = 28, margin = 48;
const lonMargin = (campus.east - campus.west) * margin / colsAcrossCampus;
const latMargin = (campus.north - campus.south) * margin / rowsAcrossCampus;
const bounds = { west: campus.west - lonMargin, east: campus.east + lonMargin,
  north: campus.north + latMargin, south: campus.south - latMargin };
const [ringX, ringZ] = project(bounds.west, bounds.north);
const outerMeta: HeightmapMetadata = { ...meta, bounds, xMin: ringX, zMin: ringZ,
  width: colsAcrossCampus + 2 * margin + 1, height: rowsAcrossCampus + 2 * margin + 1,
  stepX: (xMax - xMin) / colsAcrossCampus, stepZ: (zMax - zMin) / rowsAcrossCampus };
const outer = await sampleDem(bounds, outerMeta.width, outerMeta.height, 1 / 1500, '3dep-surroundings.tif');
await saveGrid('heightmap', meta, core.samples);
await saveGrid('surroundings', outerMeta, outer.samples);
console.log(`USGS 3DEP: ${width} × ${height} campus samples, ${core.minimum.toFixed(1)}–${core.maximum.toFixed(1)} m. Surroundings: ${outerMeta.width} × ${outerMeta.height} samples.`);
