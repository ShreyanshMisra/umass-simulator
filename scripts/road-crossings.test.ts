import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Point, RoadsPathsData } from '../src/world/geodata';
import { findRoadCrossings, MARKED_AVENUES, roadWidth, type CrosswalkSite, type Road } from '../src/world/terrain-roads';

// The brute-force scan findRoadCrossings used before it was pruned and memoised, kept here as the reference.
function segmentHit(a: Point, b: Point, c: Point, d: Point): Point | undefined {
  const [ax, az] = a, [bx, bz] = b, [cx, cz] = c, [dx, dz] = d;
  const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
  if (Math.abs(den) < 1e-6) return undefined;
  const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den;
  const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [ax + t * (bx - ax), az + t * (bz - az)];
  return undefined;
}

function referenceCrossings(roads: Road[]): CrosswalkSite[] {
  const mains = roads.filter(r => r.name && MARKED_AVENUES.has(r.name) && /^(primary|secondary|tertiary)/.test(r.kind));
  const crossers = roads.filter(r =>
    !r.name || !MARKED_AVENUES.has(r.name)
      ? /^(primary|primary_link|secondary|tertiary|residential|unclassified|footway|pedestrian|cycleway)$/.test(r.kind)
      : false,
  );
  const sites: CrosswalkSite[] = [];
  for (const main of mains) {
    const w = roadWidth(main.kind);
    for (let i = 1; i < main.points.length; i++) {
      const a = main.points[i - 1]!, b = main.points[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.1) continue;
      const dirX = (b[0] - a[0]) / len, dirZ = (b[1] - a[1]) / len;
      for (const cross of crossers) {
        for (let j = 1; j < cross.points.length; j++) {
          const hit = segmentHit(a, b, cross.points[j - 1]!, cross.points[j]!);
          if (!hit) continue;
          const [x, z] = hit;
          const inDowntown = x > 480 && x < 660 && z > 860 && z < 1460;
          const inPond = x > -350 && x < 350 && z > -400 && z < 360;
          if (!inDowntown && !inPond) continue;
          if (sites.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < 22 * 22)) continue;
          sites.push({ x, z, dirX, dirZ, width: w });
        }
      }
    }
  }
  return sites;
}

const shipped = (JSON.parse(readFileSync(new URL('../public/world/roads-paths.json', import.meta.url), 'utf8')) as RoadsPathsData).roads;

test('findRoadCrossings: byte-identical to the brute-force scan on the shipped roads', () => {
  const expected = JSON.stringify(referenceCrossings(shipped));
  const actual = JSON.stringify(findRoadCrossings(shipped.slice()));
  assert.equal(actual, expected);
  assert.ok(JSON.parse(actual).length > 0, 'the shipped roads have crossings');
});

test('findRoadCrossings: identical to the brute-force scan on random roads around and across the region edges', () => {
  let seed = 12345;
  const rand = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
  const names = [...MARKED_AVENUES, undefined, 'Some Lane'];
  const kinds = ['primary', 'secondary', 'tertiary', 'residential', 'footway', 'service', 'primary_link'];
  let total = 0;
  for (let round = 0; round < 40; round++) {
    const roads: Road[] = [];
    for (let r = 0; r < 60; r++) {
      // Points cluster near the region boxes and their edges (x in -400..700, z in -450..1500), with some long segments.
      const points: Point[] = [];
      let x = -400 + rand() * 1100, z = -450 + rand() * 1950;
      for (let p = 0, n = 2 + Math.floor(rand() * 5); p < n; p++) {
        points.push([x, z]);
        const reach = rand() < 0.2 ? 600 : 60;
        x += (rand() - 0.5) * reach; z += (rand() - 0.5) * reach;
      }
      roads.push({ name: names[Math.floor(rand() * names.length)], kind: kinds[Math.floor(rand() * kinds.length)]!, points } as Road);
    }
    const expected = referenceCrossings(roads);
    total += expected.length;
    assert.equal(JSON.stringify(findRoadCrossings(roads)), JSON.stringify(expected), `round ${round}`);
  }
  assert.ok(total > 40, `the random roads produce crossings (${total})`);
});

test('findRoadCrossings: the second call on the same roads array is memoised', () => {
  const roads = shipped.slice();
  const first = findRoadCrossings(roads);
  assert.equal(findRoadCrossings(roads), first);
  assert.notEqual(findRoadCrossings(roads.slice()), first, 'a different array is scanned afresh');
});
