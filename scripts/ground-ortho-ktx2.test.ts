import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { CompressedTexture, RGBA_ASTC_12x12_Format, SRGBColorSpace } from 'three';
import { ktx2Texture, parseKtx2 } from '../src/world/ktx2';
import { world } from './files';

const bytes = await readFile(join(world, 'ground_ortho.ktx2'));
const buffer = () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

test('the compressed aerial matches the WebP and carries a full ASTC 12x12 mip chain', async () => {
  const { width, height } = await sharp(join(world, 'ground_ortho.webp')).metadata();
  const levels = parseKtx2(buffer());
  assert.equal(levels[0]!.width, width);
  assert.equal(levels[0]!.height, height);
  assert.equal(levels.length, Math.log2(Math.max(width!, height!)) + 1);
  assert.deepEqual([levels.at(-1)!.width, levels.at(-1)!.height], [1, 1]);
  for (const level of levels) assert.equal(level.data.byteLength, Math.ceil(level.width / 12) * Math.ceil(level.height / 12) * 16);
  const texture = ktx2Texture(buffer(), 4);
  assert.ok(texture instanceof CompressedTexture);
  assert.equal(texture.format, RGBA_ASTC_12x12_Format);
  assert.equal(texture.colorSpace, SRGBColorSpace);
  assert.equal(texture.flipY, false);
  assert.equal(texture.generateMipmaps, false);
  texture.dispose();
});

test('the KTX2 parser refuses files the client cannot upload as stored', () => {
  assert.throws(() => parseKtx2(new ArrayBuffer(16)), /Not a KTX2/);
  const otherFormat = buffer();
  new DataView(otherFormat).setUint32(12, 166, true); // ASTC 6x6
  assert.throws(() => parseKtx2(otherFormat), /vkFormat 166/);
  const supercompressed = buffer();
  new DataView(supercompressed).setUint32(44, 2, true); // zstd
  assert.throws(() => parseKtx2(supercompressed), /supercompression/);
  const truncated = buffer().slice(0, bytes.byteLength - 1024);
  assert.throws(() => parseKtx2(truncated), /wrong size/);
});
