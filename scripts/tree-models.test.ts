import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeTreeGeometry } from '../src/world/foliage/tree-geometry';
import { parseTreeModels } from '../src/world/foliage/tree-models';

test('campus-trees.bin: every near and distant model decodes with consistent attribute sizes', () => {
  const file = readFileSync(new URL('../src/world/foliage/campus-trees.bin', import.meta.url));
  const models = parseTreeModels(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  for (const set of ['near', 'distant'] as const) {
    assert.deepEqual(Object.keys(models[set]).sort(), ['cherryBlossom', 'goldenBirch', 'pine', 'redOak', 'sugarMaple']);
    for (const [species, model] of Object.entries(models[set])) {
      const vertices = model!.positions.length / 3;
      const mesh = decodeTreeGeometry(model);
      const original = model!.normals.slice();
      const pos = mesh.getAttribute('position');
      for (let i = 0; i < model!.positions.length; i++) assert.equal(pos.array[i], model!.positions[i]! / 512);
      assert.equal(mesh.index!.array, model!.indices);
      assert.equal(mesh.getAttribute('color').array, model!.shades);
      assert.equal(mesh.getAttribute('uv').array, model!.uv);
      mesh.scale(1, 2, 3);
      assert.deepEqual(model!.normals, original);
      mesh.dispose();
      assert.ok(Number.isInteger(vertices) && vertices > 0, `${set} ${species} positions`);
      assert.equal(model!.normals.length, vertices * 3);
      assert.equal(model!.uv.length, vertices * 2);
      assert.equal(model!.shades.length, vertices * 3);
      assert.ok(model!.indices.length % 3 === 0 && model!.indices.every(i => i < vertices), `${set} ${species} indices`);
      assert.ok(model!.branchVertexCount > 0 && model!.branchVertexCount < vertices);
      assert.ok(model!.positions.some(v => v < 0), 'signed 16-bit positions survive the byte planes');
    }
  }
});

test('unknown mesh versions fail before any geometry is created', () => {
  const bytes = readFileSync(new URL('../src/world/foliage/campus-trees.bin', import.meta.url));
  const version = bytes.indexOf('"version":1');
  assert.ok(version >= 0);
  bytes[version + 10] = 50;
  assert.throws(() => parseTreeModels(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), /version/);
});
