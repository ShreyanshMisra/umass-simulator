import { BufferAttribute, BufferGeometry } from 'three';
import type { TreeModel } from './tree-models';

// The checked-in meshes and texture atlas are produced by scripts/bake-campus-trees.mjs.
export function decodeTreeGeometry(data: TreeModel | undefined): BufferGeometry {
  if (!data) throw new Error('Tree geometry is missing a species.');
  // Copies: the parsed models are cached and shared, and scale() rewrites the normals in place.
  const geometry = new BufferGeometry();
  const positions = new Float32Array(data.positions.length);
  for (let i = 0; i < positions.length; i++) positions[i] = data.positions[i]! / 512;
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals.slice(), 3, true));
  geometry.setAttribute('uv', new BufferAttribute(data.uv, 2, true));
  geometry.setAttribute('color', new BufferAttribute(data.shades, 3, true));
  const canopy = new Float32Array(geometry.getAttribute('position').count);
  canopy.fill(1, data.branchVertexCount);
  geometry.setAttribute('canopy', new BufferAttribute(canopy, 1));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeBoundingBox();
  return geometry;
}
