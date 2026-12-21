import { CompressedTexture, LinearFilter, LinearMipmapLinearFilter, RGBA_ASTC_12x12_Format, SRGBColorSpace } from 'three';

const KTX2_ID = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
const VK_FORMAT_ASTC_12x12_SRGB_BLOCK = 184;

export interface Ktx2Level { data: Uint8Array; width: number; height: number }

/**
 * Reads the KTX2 written by `npm run bake:ortho-ktx2`: one 2D ASTC 12x12 sRGB
 * texture with its mip chain and no supercompression. The blocks are uploaded
 * as stored, so no Basis transcoder is needed. Anything else throws, and the
 * caller falls back to the WebP.
 */
export function parseKtx2(buffer: ArrayBuffer): Ktx2Level[] {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  if (bytes.length < 80 || KTX2_ID.some((b, i) => bytes[i] !== b)) throw new Error('Not a KTX2 file.');
  const u32 = (offset: number) => view.getUint32(offset, true);
  const u64 = (offset: number) => u32(offset) + u32(offset + 4) * 2 ** 32;
  const vkFormat = u32(12), width = u32(20), height = u32(24), depth = u32(28), layers = u32(32);
  const faces = u32(36), levelCount = u32(40), supercompression = u32(44);
  if (vkFormat !== VK_FORMAT_ASTC_12x12_SRGB_BLOCK) throw new Error(`Unsupported KTX2 vkFormat ${vkFormat}.`);
  if (depth || layers || faces !== 1 || supercompression || !width || !height || levelCount < 1 || levelCount > 16)
    throw new Error('Only plain 2D KTX2 textures without supercompression are supported.');
  const levels: Ktx2Level[] = [];
  for (let level = 0; level < levelCount; level++) {
    const offset = u64(80 + level * 24), length = u64(88 + level * 24);
    const w = Math.max(1, width >> level), h = Math.max(1, height >> level);
    if (length !== Math.ceil(w / 12) * Math.ceil(h / 12) * 16 || offset + length > bytes.length)
      throw new Error(`KTX2 level ${level} has the wrong size.`);
    levels.push({ data: new Uint8Array(buffer, offset, length), width: w, height: h });
  }
  return levels;
}

export function ktx2Texture(buffer: ArrayBuffer, anisotropy: number) {
  const levels = parseKtx2(buffer);
  const texture = new CompressedTexture(levels, levels[0]!.width, levels[0]!.height, RGBA_ASTC_12x12_Format);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = levels.length > 1 ? LinearMipmapLinearFilter : LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}
