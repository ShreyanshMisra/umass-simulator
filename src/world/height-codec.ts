/**
 * Compact heightmap encoding for builds. Heights are rounded to centimetres and stored as the error of a planar
 * prediction from the west, north and north-west neighbours. Those errors are small, and with their low and high bytes
 * split into two runs the file compresses to about a quarter of the raw floats.
 */
export const HEIGHT_FORMAT = 'cm-planar-delta-int16-split';

function predict(grid: Int32Array, i: number, col: number, width: number) {
  if (i < width) return col ? grid[i - 1]! : 0;
  if (!col) return grid[i - width]!;
  return grid[i - 1]! + grid[i - width]! - grid[i - width - 1]!;
}

export function packHeights(samples: Float32Array, width: number): Uint8Array {
  const grid = Int32Array.from(samples, value => Math.round(value * 100));
  const bytes = new Uint8Array(grid.length * 2);
  for (let i = 0; i < grid.length; i++) {
    const error = grid[i]! - predict(grid, i, i % width, width);
    if (error < -32768 || error > 32767) throw new Error('Height step is too large to pack.');
    bytes[i] = error & 255;
    bytes[i + grid.length] = error >> 8 & 255;
  }
  return bytes;
}

export function unpackHeights(bytes: Uint8Array, width: number): Float32Array {
  const count = bytes.length / 2, grid = new Int32Array(count), samples = new Float32Array(count);
  for (let i = 0, col = 0; i < count; i++) {
    grid[i] = predict(grid, i, col, width) + ((bytes[i]! | bytes[i + count]! << 8) << 16 >> 16);
    samples[i] = grid[i]! / 100;
    if (++col === width) col = 0;
  }
  return samples;
}
