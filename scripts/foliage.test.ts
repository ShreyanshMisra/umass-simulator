import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, Vector3 } from 'three';
import { canopyColor, FOLIAGE_HEX, sampleRamp, SPECIES, type Species } from '../src/world/foliage/palette';
import { createTreeGeometry } from '../src/world/foliage/species';

const EXPECTED: Record<Species, { height: [number, number]; width: [number, number] }> = {
  sugarMaple: { height: [13.5, 16.5], width: [8, 12] },
  redOak: { height: [12.5, 15.5], width: [11, 16] },
  goldenBirch: { height: [9.5, 12.5], width: [4, 7] },
  pine: { height: [11.5, 14.5], width: [5, 8] },
};

for (const species of SPECIES) {
  test(`${species} is a closed-looking low-poly silhouette at its natural size`, () => {
    const g = createTreeGeometry(species);
    const pos = g.getAttribute('position'), nrm = g.getAttribute('normal'), canopy = g.getAttribute('canopy');
    const triangles = pos.count / 3;
    assert.ok(triangles >= 40 && triangles <= 200, `${species}: ${triangles} triangles`);
    const box = g.boundingBox!;
    const height = box.max.y, width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    assert.ok(box.min.y < 0 && box.min.y > -0.6, 'trunk base sinks just below grade');
    assert.ok(height >= EXPECTED[species].height[0] && height <= EXPECTED[species].height[1], `${species} height ${height}`);
    assert.ok(width >= EXPECTED[species].width[0] && width <= EXPECTED[species].width[1], `${species} width ${width}`);
    let leaves = 0, wood = 0;
    for (let i = 0; i < pos.count; i += 3) {
      const flags = [canopy.getX(i), canopy.getX(i + 1), canopy.getX(i + 2)];
      assert.ok(flags.every(f => f === flags[0]) && (flags[0] === 0 || flags[0] === 1), 'one part per triangle');
      const [a, b, c] = [0, 1, 2].map(k => new Vector3(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k))) as [Vector3, Vector3, Vector3];
      const face = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
      const shading = new Vector3(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
      assert.ok(face.dot(shading) > 0, 'winding agrees with the shading normal');
      if (flags[0]) leaves++; else wood++;
    }
    assert.ok(leaves > wood && wood > 0);
    g.dispose();
  });
}

test('the warm ramp hits the four curated stops and stays in order', () => {
  const hex = (t: number) => '#' + sampleRamp(t).getHexString();
  assert.equal(hex(0), FOLIAGE_HEX.crimson);
  assert.equal(hex(1 / 3), FOLIAGE_HEX.vermilion);
  assert.equal(hex(2 / 3), FOLIAGE_HEX.amber);
  assert.equal(hex(1), FOLIAGE_HEX.gold);
  assert.equal(hex(-1), FOLIAGE_HEX.crimson);
  // Brightness rises monotonically from crimson to gold.
  let last = -1;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const { r, g, b } = sampleRamp(t);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    assert.ok(luma > last); last = luma;
  }
});

test('species colours are deterministic and stay in character', () => {
  const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hsl = { h: 0, s: 0, l: 0 };
  for (const species of SPECIES) {
    const a = seeded(7), b = seeded(7);
    for (let i = 0; i < 200; i++) {
      const c = canopyColor(species, a), d = canopyColor(species, b);
      assert.ok(c.equals(d));
      c.getHSL(hsl);
      if (species === 'pine') assert.ok(hsl.h > 0.3 && hsl.h < 0.45, 'spruce stays green');
      else assert.ok(hsl.h < 0.16 || hsl.h > 0.97, `${species} stays warm`);
      if (species === 'goldenBirch') assert.ok(hsl.h > 0.075, 'birches stay gold, never crimson');
    }
  }
  const spruce = new Color(FOLIAGE_HEX.spruce).getHSL({ h: 0, s: 0, l: 0 });
  const crimson = new Color(FOLIAGE_HEX.crimson).getHSL({ h: 0, s: 0, l: 0 });
  assert.ok(spruce.s < crimson.s, 'spruce is the subtle, less saturated contrast');
});
