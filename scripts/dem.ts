import { join } from 'node:path';
import { fromArrayBuffer } from 'geotiff';
import type { HeightmapMetadata } from '../src/world/geodata';
import { sampleGrid } from '../src/world/elevation';
import { bounds as campus, project, xMin, xMax, zMin, zMax } from './geography';
import { cache, download, readCache, world, writeAtomic } from './files';

export const source = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer';
/** ArcGIS takes a pixel-edge envelope. The gameplay grid includes both boundary nodes. */
export async function sampleDem(grid: { bounds: typeof campus; width: number; height: number }, request: {
  filename: string; columns: number; rows: number; extent: number[]; rasterId?: number;
}) {
  const { bounds, width, height } = grid;
  const { filename, columns, rows, extent, rasterId } = request;
  const cachePath = join(cache, filename);
  const url = new URL(source + '/exportImage');
  url.search = new URLSearchParams({
    bbox: extent.join(','), bboxSR: '4326', imageSR: '4326', size: [columns, rows].join(','),
    adjustAspectRatio: 'false', interpolation: 'RSP_BilinearInterpolation', format: 'tiff', pixelType: 'F32',
    ...(rasterId === undefined ? {} : { mosaicRule: JSON.stringify({
      mosaicMethod: 'esriMosaicLockRaster', lockRasterIds: [rasterId],
    }) }),
    renderingRule: JSON.stringify({ rasterFunction: 'None' }), f: 'image',
  }).toString();

  const cached = await readCache(cachePath);
  const bytes = cached ?? Buffer.from(await (await download(url)).arrayBuffer());
  const tiff = await fromArrayBuffer(Uint8Array.from(bytes).buffer);
  const image = await tiff.getImage();
  const [left, top] = image.getOrigin(), [dx, dy] = image.getResolution();
  const sourceWidth = image.getWidth(), sourceHeight = image.getHeight();
  const keys = image.getGeoKeys();
  const tolerance = 1e-9; // GeoTIFF transforms may round the last decimal place.
  if (sourceWidth !== columns || sourceHeight !== rows || keys?.GeographicTypeGeoKey !== 4326 || keys.GTRasterTypeGeoKey !== 1 ||
      image.getSamplesPerPixel() !== 1 || !(dx! > 0 && dy! < 0) ||
      left! + dx! / 2 > bounds.west + tolerance || top! + dy! / 2 < bounds.north - tolerance ||
      left! + dx! * (sourceWidth - 0.5) < bounds.east - tolerance || top! + dy! * (sourceHeight - 0.5) > bounds.south + tolerance) {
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

export async function saveGrid(file: string, meta: HeightmapMetadata, samples: Float32Array) {
  const bin = Buffer.alloc(samples.length * 4);
  samples.forEach((h, i) => bin.writeFloatLE(h - meta.baseElevationM, i * 4));
  await writeAtomic(join(world, file + '.bin'), bin);
  await writeAtomic(join(world, file + '.json'), JSON.stringify(meta));
}

export async function saveSurroundings(meta: HeightmapMetadata) {
  // A single ~100 m landscape ring gives the campus a measured horizon. Align its
  // hole with the playable map and keep both rasters on the same elevation datum.
  const colsAcrossCampus = 20, rowsAcrossCampus = 28, margin = 48;
  const lonMargin = (campus.east - campus.west) * margin / colsAcrossCampus;
  const latMargin = (campus.north - campus.south) * margin / rowsAcrossCampus;
  const bounds = { west: campus.west - lonMargin, east: campus.east + lonMargin,
    north: campus.north + latMargin, south: campus.south - latMargin };
  const [ringX, ringZ] = project(bounds.west, bounds.north);
  const outerMeta: HeightmapMetadata = { origin: meta.origin, baseElevationM: meta.baseElevationM,
    format: meta.format, source, bounds, xMin: ringX, zMin: ringZ,
    width: colsAcrossCampus + 2 * margin + 1, height: rowsAcrossCampus + 2 * margin + 1,
    stepX: (xMax - xMin) / colsAcrossCampus, stepZ: (zMax - zMin) / rowsAcrossCampus };
  const pixel = 1 / 1500;
  const cols = Math.ceil((bounds.east - bounds.west) / pixel) + 2;
  const rows = Math.ceil((bounds.north - bounds.south) / pixel) + 2;
  const west = bounds.west - pixel, north = bounds.north + pixel;
  const outer = await sampleDem(outerMeta, { filename: '3dep-surroundings.tif', columns: cols, rows,
    extent: [west, north - rows * pixel, west + cols * pixel, north] });
  await saveGrid('surroundings', outerMeta, outer.samples);
}
