// Pre-compress ground_ortho.webp into a GPU-native ASTC KTX2 for phones and Apple GPUs.
//
//   ASTCENC=/path/to/astcenc-avx2 npm run bake:ortho-ktx2
//
// The 2048² aerial costs about 22 MB of GPU memory as RGBA8 with mipmaps.
// As ASTC 12x12 it stays compressed on the GPU: 0.6 MB with its mipmaps. The client uses it only
// when WEBGL_compressed_texture_astc is available and keeps the WebP otherwise.
//
// Needs ARM's astcenc (Apache-2.0, not vendored):
// https://github.com/ARM-software/astc-encoder/releases
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { world, writeAtomic } from './files';

const astcenc = process.env.ASTCENC ?? 'astcenc';
// 12x12 blocks are 0.9 bits per texel. The photo is only blended in at ORTHO_WEIGHT,
// so the extra compression does not show on screen (34 dB before blending).
const blockW = 12, blockH = 12, blockArg = `${blockW}x${blockH}`;
const vkFormat = 184; // VK_FORMAT_ASTC_12x12_SRGB_BLOCK. The aerial is sRGB, like the WebP upload.

const { data, info } = await sharp(join(world, 'ground_ortho.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });

// Box-filtered mip chain in linear light, matching what WebGL does for sRGB textures.
const toLinear = new Float32Array(256).map((_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const toSrgb = (l: number) => Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055));
type Level = { width: number; height: number; rgb: Uint8Array };
const levels: Level[] = [{ width: info.width, height: info.height, rgb: data }];
for (let prev = levels[0]!; prev.width > 1 || prev.height > 1; prev = levels.at(-1)!) {
  const width = Math.max(1, prev.width >> 1), height = Math.max(1, prev.height >> 1);
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
          const sx = Math.min(prev.width - 1, x * 2 + dx), sy = Math.min(prev.height - 1, y * 2 + dy);
          sum += toLinear[prev.rgb[(sy * prev.width + sx) * 3 + c]!]!;
        }
        rgb[(y * width + x) * 3 + c] = toSrgb(sum / 4);
      }
    }
  }
  levels.push({ width, height, rgb });
}

// Encode each level with astcenc in sRGB mode, then strip the 16-byte .astc header.
const tmp = mkdtempSync(join(tmpdir(), 'ortho-astc-'));
const blocks: Buffer[] = [];
try {
  for (const [i, level] of levels.entries()) {
    const png = join(tmp, `${i}.png`), out = join(tmp, `${i}.astc`);
    await sharp(level.rgb, { raw: { width: level.width, height: level.height, channels: 3 } }).png().toFile(png);
    execFileSync(astcenc, ['-cs', png, out, blockArg, '-thorough', '-silent']);
    const astc = readFileSync(out);
    const expected = Math.ceil(level.width / blockW) * Math.ceil(level.height / blockH) * 16;
    if (astc.readUInt32LE(0) !== 0x5ca1ab13 || astc.length - 16 !== expected) throw new Error(`Bad astcenc output for level ${i}`);
    blocks.push(astc.subarray(16));
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

// A minimal KTX2 container: one 2D texture, no supercompression, a basic
// ASTC data format descriptor, and mip data stored smallest level first.
const dfdBody = Buffer.alloc(40);
dfdBody.writeUInt32LE(0, 0); // vendorId 0, descriptorType 0
dfdBody.writeUInt16LE(2, 4); // versionNumber
dfdBody.writeUInt16LE(40, 6); // descriptorBlockSize
dfdBody.set([162, 1, 2, 0], 8); // model ASTC, BT.709 primaries, sRGB transfer, straight alpha
dfdBody.set([blockW - 1, blockH - 1, 0, 0], 12);
dfdBody[16] = 16; // bytesPlane0
dfdBody.writeUInt16LE(0, 24); // sample bitOffset
dfdBody[26] = 127; // bitLength - 1
dfdBody.writeUInt32LE(0xffffffff, 36); // sampleUpper
const dfd = Buffer.concat([Buffer.from(Uint32Array.of(4 + dfdBody.length).buffer), dfdBody]);

const headerBytes = 80 + 24 * blocks.length;
const align = (n: number) => Math.ceil(n / 16) * 16;
let offset = align(headerBytes + dfd.length);
const offsets: number[] = [];
for (let i = blocks.length - 1; i >= 0; i--) {
  offsets[i] = offset;
  offset = align(offset + blocks[i]!.length);
}
const file = Buffer.alloc(offset);
file.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);
[vkFormat, 1, info.width, info.height, 0, 0, 1, blocks.length, 0].forEach((v, i) => file.writeUInt32LE(v, 12 + i * 4));
file.writeUInt32LE(headerBytes, 48);
file.writeUInt32LE(dfd.length, 52);
blocks.forEach((level, i) => {
  file.writeBigUInt64LE(BigInt(offsets[i]!), 80 + i * 24);
  file.writeBigUInt64LE(BigInt(level.length), 88 + i * 24);
  file.writeBigUInt64LE(BigInt(level.length), 96 + i * 24);
  file.set(level, offsets[i]);
});
file.set(dfd, headerBytes);

await writeAtomic(join(world, 'ground_ortho.ktx2'), file);
console.log(`ground_ortho.ktx2: ASTC ${blockArg}, ${levels.length} levels, ${file.length} bytes.`);
