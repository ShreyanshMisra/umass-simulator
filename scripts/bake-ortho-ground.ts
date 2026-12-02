// Bake a north-up, terrain-aligned texture from the MassGIS 2023 leaf-off tile cache.
import { join } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { cache, download, readCache, world, writeAtomic } from './files';
import { bounds } from './geography';

const service = 'https://tiles.arcgis.com/tiles/hGdibHYSPO59RG1h/arcgis/rest/services/orthos2023/MapServer';
const zoom = 16, tileSize = 256, outputSize = 2048;
const worldPixels = 2 ** zoom * tileSize;
const pixelX = (longitude: number) => (longitude + 180) / 360 * worldPixels;
const pixelY = (latitude: number) =>
  (1 - Math.asinh(Math.tan(latitude * Math.PI / 180)) / Math.PI) * worldPixels / 2;

// Web Mercator coordinates denote pixel edges. Include the neighbouring source
// pixels needed by bilinear filtering even if a bound lands on a tile edge.
const left = Math.floor((pixelX(bounds.west) - 0.5) / tileSize);
const right = Math.floor((pixelX(bounds.east) + 0.5) / tileSize);
const top = Math.floor((pixelY(bounds.north) - 0.5) / tileSize);
const bottom = Math.floor((pixelY(bounds.south) + 0.5) / tileSize);
const mosaicWidth = (right - left + 1) * tileSize;
const mosaicHeight = (bottom - top + 1) * tileSize;

let fetched = 0;
async function tile(column: number, row: number) {
  const path = join(cache, 'orthos2023', String(zoom), String(row), column + '.tile');
  const cached = await readCache(path);
  let bytes = cached;
  if (!bytes) {
    const response = await download(new URL(`${service}/tile/${zoom}/${row}/${column}?blankTile=false`));
    if (response.headers.get('blank-tile') === 'true') throw new Error(`Missing ortho tile ${row}/${column}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  const { data, info } = await sharp(bytes).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== tileSize || info.height !== tileSize || info.channels !== 3)
    throw new Error(`Invalid ortho tile ${row}/${column}`);
  if (!cached) {
    await writeAtomic(path, bytes);
    fetched++;
  }
  return { input: data, raw: { width: tileSize, height: tileSize, channels: 3 as const },
    left: (column - left) * tileSize, top: (row - top) * tileSize };
}

const overlays: OverlayOptions[] = [];
for (let row = top; row <= bottom; row++) {
  const columns = Array.from({ length: right - left + 1 }, (_, offset) => left + offset);
  overlays.push(...await Promise.all(columns.map(column => tile(column, row))));
}
const mosaic = await sharp({ create: { width: mosaicWidth, height: mosaicHeight, channels: 3, background: '#000' } })
  .composite(overlays).removeAlpha().raw().toBuffer();

// The terrain has uniform longitude along X and uniform latitude along Z.
// Inverse-map destination pixel centres into the source mosaic, row by row.
function samples(first: number, last: number, project: (degree: number) => number, tileOffset: number) {
  return Array.from({ length: outputSize }, (_, i) => {
    const coord = first + (last - first) * (i + 0.5) / outputSize;
    const pixel = project(coord) - tileOffset * tileSize - 0.5;
    const index = Math.floor(pixel);
    return { index, fraction: pixel - index };
  });
}
const columns = samples(bounds.west, bounds.east, pixelX, left);
const rows = samples(bounds.north, bounds.south, pixelY, top);
const rgb = Buffer.alloc(outputSize * outputSize * 3);
for (const [row, y] of rows.entries()) {
  for (const [col, x] of columns.entries()) {
    const upper = (y.index * mosaicWidth + x.index) * 3, lower = upper + mosaicWidth * 3;
    const out = (row * outputSize + col) * 3;
    for (let c = 0; c < 3; c++) {
      const a = mosaic[upper + c]! * (1 - x.fraction) + mosaic[upper + c + 3]! * x.fraction;
      const b = mosaic[lower + c]! * (1 - x.fraction) + mosaic[lower + c + 3]! * x.fraction;
      rgb[out + c] = Math.round(a * (1 - y.fraction) + b * y.fraction);
    }
  }
}

async function encode() {
  let low = 1, high = 100;
  let quality = 86;
  while (low <= high) {
    const bytes = await sharp(rgb, { raw: { width: outputSize, height: outputSize, channels: 3 } })
      .webp({ quality, effort: 6 }).toBuffer();
    if (bytes.length >= 350_000 && bytes.length <= 550_000) return bytes;
    if (bytes.length < 350_000) low = quality + 1;
    else high = quality - 1;
    quality = Math.floor((low + high) / 2);
  }
  throw new Error('Could not encode ground_ortho.webp within the 350–550 kB target.');
}

const output = await encode();
await writeAtomic(join(world, 'ground_ortho.webp'), output);
console.log(`MassGIS 2023: ${overlays.length} tiles at zoom ${zoom} (${fetched} fetched), ${outputSize} × ${outputSize} WebP, ${output.length} bytes.`);
