/**
 * Reader for campus-trees.bin, written by scripts/bake-campus-trees.mjs: a little-endian u32 header length, a JSON
 * header, then the arrays, each 4-byte aligned. The header gives each array as [byteOffset, length] from the start of
 * the data (the first 4-byte boundary after the header). 16-bit arrays are stored as two byte planes (all low bytes,
 * then all high bytes), which compresses about a third better over the wire than interleaved words.
 */
type Section = [byteOffset: number, length: number];
interface PackedTree { positions: Section; normals: Section; uv: Section; shades: Section; indices: Section; branchVertexCount: number }

export interface TreeModel {
  positions: Int16Array;
  normals: Int8Array;
  uv: Uint16Array;
  shades: Uint8Array;
  indices: Uint16Array;
  branchVertexCount: number;
}

export type TreeModels = Record<'near' | 'distant', Record<string, TreeModel | undefined>>;

export function parseTreeModels(buffer: ArrayBuffer): TreeModels {
  const headerLength = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength))) as
    { version: number } & Record<keyof TreeModels, Record<string, PackedTree>>;
  if (header.version !== 1) throw new Error('Unsupported tree mesh version');
  const data = (4 + headerLength + 3) & ~3;
  function words<T extends Int16Array | Uint16Array>(Type: new (length: number) => T, [offset, length]: Section): T {
    const bytes = new Uint8Array(buffer, data + offset, length * 2);
    const out = new Type(length);
    for (let i = 0; i < length; i++) out[i] = bytes[i]! | bytes[length + i]! << 8;
    return out;
  }
  const models: TreeModels = { near: {}, distant: {} };
  for (const set of ['near', 'distant'] as const) {
    for (const [species, { positions, normals, uv, shades, indices, branchVertexCount }] of Object.entries(header[set])) {
      models[set][species] = {
        positions: words(Int16Array, positions),
        normals: new Int8Array(buffer, data + normals[0], normals[1]),
        uv: words(Uint16Array, uv),
        shades: new Uint8Array(buffer, data + shades[0], shades[1]),
        indices: words(Uint16Array, indices),
        branchVertexCount,
      };
    }
  }
  return models;
}
