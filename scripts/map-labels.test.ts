import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  areaSpots, candidates, detached, fitView, leaderStrip, hitTest, labelPriority, mapName, mapPlaces, markerRect, overlaps, placeLabels, placementOrder,
  type LabelItem, type Rect, type Sheet,
} from '../src/ui/map-labels';
import type { ZonesData } from '../src/world/geodata';

const zones: ZonesData = JSON.parse(readFileSync(new URL('../public/world/zones.json', import.meta.url), 'utf8'));
const places = mapPlaces(zones);

// Map frame sizes: a 390x844 phone (campus-map.css), the real iPhone 13 in Safari, and a desktop window.
const FRAMES = { phone: [368, 455], iphone13: [364, 375], desktop: [770, 620] } as const;

/** The same layout the map draws: fit the sheet, project each anchor, estimate the text width on the wide side (Verdana, the fallback
 * where Tahoma is missing, runs ~6.6px a char at 11px, 7px at 12px and 8px bold). */
function layout(sheet: Sheet, width: number, height: number, discovered = new Set<string>(), player: [number, number] = [0, 0], zoom = 1) {
  const onSheet = places.filter(place => place.sheet === sheet);
  const { scale, ox, oy } = fitView(onSheet.flatMap(p => p.polygons.flatMap(polygon => polygon[0]!)), width, height, zoom);
  const blocked: Rect[] = [{ x: width - 37, y: 0, w: 37, h: 48 }];
  const items = onSheet.map(place => {
    const { tier, rank, area } = labelPriority(place, discovered, player);
    const text = mapName(place.name);
    const x = place.anchor[0] * scale + ox, y = place.anchor[1] * scale + oy;
    const spots = area ? areaSpots(place.polygons[0]![0]!.map(([wx, wz]) => [wx * scale + ox, wz * scale + oy] as const), [x, y]) : [];
    return { id: place.id, x, y, w: Math.ceil(text.length * (area ? 8 : width < 520 ? 6.6 : 7)) + 4, h: area ? 15 : 14, tier, rank, area, text, spots };
  }).filter(item => item.x >= 0 && item.x <= width && item.y >= 0 && item.y <= height);
  return { items, blocked, placed: placeLabels(items, width, height, blocked) };
}

function assertClean(items: LabelItem[], placed: ReadonlyMap<string, Rect | null>, width: number, height: number, blocked: Rect[], where: string) {
  const shown = items.filter(item => placed.get(item.id));
  for (const [i, a] of shown.entries()) {
    const ra = placed.get(a.id)!;
    assert.ok(ra.x >= 0 && ra.y >= 0 && ra.x + ra.w <= width && ra.y + ra.h <= height, `${where}: ${a.id} leaves the frame`);
    for (const b of shown.slice(i + 1)) assert.ok(!overlaps(ra, placed.get(b.id)!), `${where}: ${a.id} overlaps ${b.id}`);
    // Only an area name may fall back to covering markers (they are drawn over it).
    if (!a.area) for (const b of items) if (b.id !== a.id) assert.ok(!overlaps(ra, markerRect(b)), `${where}: ${a.id} covers the ${b.id} marker`);
    for (const r of blocked) assert.ok(!overlaps(ra, r), `${where}: ${a.id} covers a blocked area`);
  }
}

/** A seeded scatter of markers, deterministic across runs. */
function scatter(count: number, seed: number, width: number, height: number): LabelItem[] {
  let s = seed;
  const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  return Array.from({ length: count }, (_, i) => ({
    id: 'p' + i, x: 10 + rand() * (width - 20), y: 10 + rand() * (height - 20),
    w: 30 + Math.round(rand() * 90), h: 14, tier: Math.floor(rand() * 4), rank: rand() * 500,
  }));
}

test('map labels: no two visible label boxes overlap, and none covers a marker or leaves the frame', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const items = scatter(80, seed, 368, 455);
    assertClean(items, placeLabels(items, 368, 455), 368, 455, [], 'scatter ' + seed);
  }
  for (const sheet of ['campus', 'downtown'] as const) for (const [name, [w, h]] of Object.entries(FRAMES)) {
    for (const zoom of [1, 2, 4]) {
      const { items, placed, blocked } = layout(sheet, w, h, new Set(), [0, 0], zoom);
      assertClean(items, placed, w, h, blocked, `${sheet} ${name} x${zoom}`);
    }
  }
});

test('map labels: higher priority wins a contested spot, and every hidden label was blocked by an earlier one', () => {
  // Two markers side by side whose labels can only go in the same strip of a short, narrow frame.
  const a: LabelItem = { id: 'a', x: 20, y: 10, w: 70, h: 14, tier: 3, rank: 0 };
  const b: LabelItem = { id: 'b', x: 30, y: 10, w: 70, h: 14, tier: 1, rank: 0 };
  for (const order of [[a, b], [b, a]]) {
    const placed = placeLabels(order, 120, 20);
    assert.ok(placed.get('b'), 'the tier 1 label is placed');
    assert.equal(placed.get('a'), null, 'the tier 3 label gives way');
  }
  for (const sheet of ['campus', 'downtown'] as const) for (const [name, [w, h]] of Object.entries(FRAMES)) {
    const { items, placed, blocked } = layout(sheet, w, h);
    const order = placementOrder(items);
    for (const [i, item] of order.entries()) {
      if (placed.get(item.id)) continue;
      const earlier = order.slice(0, i).flatMap(other => {
        const r = placed.get(other.id);
        return !r ? [] : !other.area && detached(other, r) ? [r, leaderStrip(other, r)] : [r];
      });
      for (const rect of candidates(item)) {
        const boxes = !item.area && detached(item, rect) ? [rect, leaderStrip(item, rect)] : [rect];
        const blockedHere = rect.x < 2 || rect.y < 2 || rect.x + rect.w > w - 2 || rect.y + rect.h > h - 2 ||
          boxes.some(box => [...blocked, ...earlier].some(r => overlaps(box, r, 1)) ||
            (!item.area && items.some(other => other.id !== item.id && overlaps(box, markerRect(other), 1)))) ||
          order.slice(0, i).some(other => other.text === item.text && placed.get(other.id));
        assert.ok(blockedHere, `${sheet} ${name}: ${item.id} was hidden although a candidate was free`);
      }
    }
  }
});

test('map labels: area names always get a label, and placement is deterministic', () => {
  for (const sheet of ['campus', 'downtown'] as const) for (const [name, [w, h]] of Object.entries(FRAMES)) {
    const { items, placed } = layout(sheet, w, h);
    for (const item of items.filter(i => i.area)) assert.ok(placed.get(item.id), `${sheet} ${name}: ${item.id} has no label`);
    const again = placeLabels([...items].reverse(), w, h, [{ x: w - 37, y: 0, w: 37, h: 48 }]);
    assert.deepEqual([...again].sort(), [...placed].sort(), `${sheet} ${name}: input order changed the result`);
  }
});

test('map labels: discovered and nearby places outrank the rest', () => {
  const lederle = places.find(p => p.id === 'lederle')!;
  const far: [number, number] = [5000, 5000];
  assert.equal(labelPriority(lederle, new Set(), far).tier, 3);
  assert.equal(labelPriority(lederle, new Set(['lederle']), far).tier, 2);
  assert.equal(labelPriority(lederle, new Set(), lederle.anchor).tier, 2);
  assert.equal(labelPriority(places.find(p => p.id === 'campus-pond')!, new Set(), far).tier, 1);
  assert.equal(labelPriority(places.find(p => p.id === 'southwest')!, new Set(), far).tier, 0);
});

test('map labels: every place stays reachable by its label or by tapping its marker', () => {
  for (const sheet of ['campus', 'downtown'] as const) for (const [name, [w, h]] of Object.entries(FRAMES)) {
    const { items, placed } = layout(sheet, w, h);
    assert.equal(items.length, places.filter(p => p.sheet === sheet).length, `${sheet} ${name}: a marker is off the map`);
    const shown = items.filter(item => placed.get(item.id)).length;
    assert.ok(shown >= Math.min(items.length, 12), `${sheet} ${name}: only ${shown} labels`);
    for (const item of items) {
      const rect = placed.get(item.id);
      if (rect) assert.equal(hitTest(items, placed, rect.x + rect.w / 2, rect.y + rect.h / 2).label, item.id, `${item.id} label tap`);
      assert.ok(hitTest(items, placed, item.x, item.y).near.includes(item.id), `${sheet} ${name}: tapping ${item.id} does not list it`);
    }
  }
});
