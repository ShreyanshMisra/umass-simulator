// Map label placement: greedy, collision-aware, in priority order. Pure and DOM-free so it can be unit tested.
// Runs once per map draw (open, sheet switch, zoom, pan), never per frame.

import type { Point, Polygon, ZonesData } from '../world/geodata';
import { RAIL_JAM_TRAVEL, SKATE_PARK_TRAVEL } from '../world/skate-spots';

export type Rect = { x: number; y: number; w: number; h: number };
export type Sheet = 'campus' | 'downtown';
export type MapPlace = { id: string; name: string; kind: string; anchor: Point; sheet: Sheet; polygons: Polygon[] };

// The downtown approach begins just north of the Triangle Street rotary.
export function sheetAt(x: number, z: number): Sheet {
  return x > 0 && z >= 750 ? 'downtown' : 'campus';
}

function center(polygon: Polygon): Point {
  const ring = polygon[0]!;
  let x = 0, z = 0, area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    const cross = ax * bz - bx * az;
    x += (ax + bx) * cross; z += (az + bz) * cross; area += cross;
  }
  return area ? [x / (3 * area), z / (3 * area)] : ring[0]!;
}

/** Every place on the map: the discovery zones plus a few viewpoints and spots that have no zone. */
export function mapPlaces(zones: ZonesData): MapPlace[] {
  const places = zones.discoveryZones
    .filter(place => place.id !== 'sam-minuteman-statue')
    .map((place): MapPlace => {
      const hero = zones.landmarks.find(site => site.id === place.id);
      const anchor: Point = place.travelPoint ?? (hero ? [hero.x, hero.z] : center(place.polygon));
      const polygons = [place.polygon, ...(place.additionalPolygons ?? [])];
      return { id: place.id, name: place.name, kind: place.kind, anchor, sheet: sheetAt(...anchor), polygons };
    });
  const viewpoints: { id: string; name: string; anchor: Point }[] = [
    { id: 'du-bois-overlook', name: 'Du Bois 26F Overlook', anchor: [-126.4, -158] },
    { id: 'orchard-hill-crest', name: 'Orchard Hill Crest', anchor: [554, -246] },
    { id: 'mcguirk-press-box', name: 'McGuirk Press Box', anchor: [-832, 1256] },
    { id: 'umass-skate-park', name: 'UMass Skate Park', anchor: SKATE_PARK_TRAVEL },
    { id: 'southwest-rail-jam', name: 'Southwest Rail Jam', anchor: RAIL_JAM_TRAVEL },
  ];
  for (const vp of viewpoints) {
    if (places.some(p => p.id === vp.id)) continue;
    const [ax, az] = vp.anchor;
    places.push({ id: vp.id, name: vp.name, kind: 'viewpoint', anchor: vp.anchor, sheet: 'campus',
      polygons: [[[[ax - 8, az - 8], [ax + 8, az - 8], [ax + 8, az + 8], [ax - 8, az + 8]]]] });
  }
  return places;
}

/** A place's marker on screen plus the size of its label text. */
export interface LabelItem {
  id: string;
  /** Marker centre, CSS px. */
  x: number;
  y: number;
  /** Label box size, CSS px. */
  w: number;
  h: number;
  /** Lower tiers are placed first (0 = area names). */
  tier: number;
  /** Order inside a tier, lower first. Ties fall back to the id, so placement is deterministic. */
  rank: number;
  /** Area names sit centred on their anchor, like a district name on a paper map. */
  area?: boolean;
  /** Area names only: more label centres inside the district outline, tried after the spots around the anchor. */
  spots?: readonly (readonly [number, number])[];
  /** Label text. A second label with the same text as a placed one is not drawn (its marker still is). */
  text?: string;
}

/** World (x, z) to frame px: fit every coordinate with a margin, then apply zoom and pan. */
export function fitView(coords: readonly (readonly [number, number])[], width: number, height: number, zoom = 1, shiftX = 0, shiftY = 0) {
  const xs = coords.map(p => p[0]), zs = coords.map(p => p[1]);
  const west = Math.min(...xs) - 45, east = Math.max(...xs) + 45;
  const north = Math.min(...zs) - 62, south = Math.max(...zs) + 62;
  const scale = Math.min((width - 18) / (east - west), (height - 24) / (south - north)) * zoom;
  return { scale, ox: shiftX + (width - (east + west) * scale) / 2, oy: shiftY + (height - (south + north) * scale) / 2 };
}

export const MARKER_HALF = 4;
const FAR_STEP = 12;
const GAP = 3;
const PAD = 1;

export function overlaps(a: Rect, b: Rect, pad = 0) {
  return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
}

export function markerRect(item: { x: number; y: number }): Rect {
  return { x: item.x - MARKER_HALF, y: item.y - MARKER_HALF, w: MARKER_HALF * 2, h: MARKER_HALF * 2 };
}

/** Candidate label boxes in preference order: right, left, above, below, then the four corners. */
export function candidates(item: LabelItem): Rect[] {
  const { x, y, w, h } = item, g = MARKER_HALF + GAP;
  const right = { x: x + g, y: y - h / 2, w, h };
  const left = { x: x - g - w, y: y - h / 2, w, h };
  const above = { x: x - w / 2, y: y - g - h, w, h };
  const below = { x: x - w / 2, y: y + g, w, h };
  // An area name labels a whole district, so it may sit anywhere inside it, nearest the anchor first.
  // A small district can be narrower than its name, so the name may also slide sideways along the anchor.
  if (item.area) {
    const rows = [{ x: x - w / 2, y: y - h / 2, w, h }, above, below];
    return [...rows, ...[-.25, .25, -.45, .45].flatMap(f => rows.map(r => ({ ...r, x: r.x + f * w }))), right, left,
      ...(item.spots ?? []).map(([sx, sy]) => ({ x: sx - w / 2, y: sy - h / 2, w, h }))];
  }
  const near = [right, left, above, below,
    { x: x + g - 2, y: y - g - h + 3, w, h }, { x: x + g - 2, y: y + g - 3, w, h },
    { x: x - g - w + 2, y: y - g - h + 3, w, h }, { x: x - g - w + 2, y: y + g - 3, w, h }];
  if (item.tier > 1) return near;
  // Major landmarks sit in the busiest part of campus: let them step one line further out (drawn with a short leader).
  const far = FAR_STEP;
  return [...near, { ...above, y: above.y - far }, { ...below, y: below.y + far },
    { ...right, x: right.x + far / 2, y: right.y - far }, { ...right, x: right.x + far / 2, y: right.y + far },
    { ...left, x: left.x - far / 2, y: left.y - far }, { ...left, x: left.x - far / 2, y: left.y + far }];
}

/** Screen points inside a polygon on a grid, nearest the anchor first: candidate centres for an area name. */
export function areaSpots(ring: readonly (readonly [number, number])[], anchor: readonly [number, number], step = 10, max = 60) {
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  const inside = (px: number, py: number) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const spots: [number, number][] = [];
  for (let py = Math.min(...ys) + step / 2; py < Math.max(...ys); py += step) {
    for (let px = Math.min(...xs) + step / 2; px < Math.max(...xs); px += step) if (inside(px, py)) spots.push([px, py]);
  }
  const d = (p: readonly [number, number]) => Math.hypot(p[0] - anchor[0], p[1] - anchor[1]);
  return spots.sort((a, b) => d(a) - d(b) || a[0] - b[0] || a[1] - b[1]).slice(0, max);
}

/** True when a placed label sits away from its marker and needs a leader line back to it. */
export function detached(item: { x: number; y: number }, rect: Rect) {
  const dx = Math.max(rect.x - item.x, 0, item.x - rect.x - rect.w), dy = Math.max(rect.y - item.y, 0, item.y - rect.y - rect.h);
  return Math.hypot(dx, dy) > MARKER_HALF + GAP + 2;
}

/** Where a detached label's leader line meets the box: its near edge, as close to straight as the box allows. */
export function leaderEnd(item: { x: number; y: number }, rect: Rect): [number, number] {
  const tx = Math.max(rect.x + 2, Math.min(item.x, rect.x + rect.w - 2));
  const ty = item.y < rect.y ? rect.y + 1 : item.y > rect.y + rect.h ? rect.y + rect.h - 1 : item.y;
  return [tx, ty];
}

/** The box a leader line runs through, starting just past its own marker. */
export function leaderStrip(item: { x: number; y: number }, rect: Rect): Rect {
  const [tx, ty] = leaderEnd(item, rect);
  const len = Math.hypot(tx - item.x, ty - item.y) || 1, skip = MARKER_HALF + 1;
  const sx = item.x + (tx - item.x) / len * skip, sy = item.y + (ty - item.y) / len * skip;
  return { x: Math.min(sx, tx) - 1, y: Math.min(sy, ty) - 1, w: Math.abs(tx - sx) + 2, h: Math.abs(ty - sy) + 2 };
}

export function placementOrder<T extends LabelItem>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.tier - b.tier || a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * Greedy placement. Each label, in priority order, takes the first candidate box that stays inside the
 * view and touches no placed label, no other place's marker and no blocked area (compass, fires, player).
 * A label with no free candidate is hidden (null); its marker stays on the map and stays tappable.
 */
export function placeLabels(items: readonly LabelItem[], width: number, height: number, blocked: readonly Rect[] = []) {
  const placed = new Map<string, Rect | null>();
  const taken: Rect[] = [...blocked];
  const markers = items.map(item => ({ id: item.id, rect: markerRect(item) }));
  const texts = new Set<string>();
  for (const item of placementOrder(items)) {
    if (item.text !== undefined && texts.has(item.text)) { placed.set(item.id, null); continue; }
    let fit: Rect | undefined, lead: Rect | undefined;
    // An area name that cannot avoid every marker may sit over a few (they are drawn on top of it, still tappable).
    for (const avoidMarkers of item.area ? [true, false] : [true]) {
      for (const rect of candidates(item)) {
        if (rect.x < 2 || rect.y < 2 || rect.x + rect.w > width - 2 || rect.y + rect.h > height - 2) continue;
        // A detached label also keeps its leader line clear: the strip between the marker and the box.
        const strip = !item.area && detached(item, rect) ? leaderStrip(item, rect) : undefined;
        const clear = (r: Rect) => !taken.some(other => overlaps(r, other, PAD)) &&
          !(avoidMarkers && markers.some(m => m.id !== item.id && overlaps(r, m.rect, PAD)));
        if (clear(rect) && (!strip || clear(strip))) { fit = rect; lead = strip; break; }
      }
      if (fit) break;
    }
    placed.set(item.id, fit ?? null);
    if (fit) { taken.push(fit); if (lead) taken.push(lead); if (item.text !== undefined) texts.add(item.text); }
  }
  return placed;
}

/**
 * What a tap at (x, y) hits: `label` is the label under it, if any, and `near` lists the markers within
 * `radius`, nearest first, capped at `max`.
 */
export function hitTest(items: readonly { id: string; x: number; y: number }[], placed: ReadonlyMap<string, Rect | null>,
  x: number, y: number, radius = 16, max = 6) {
  const near = items.map(item => ({ id: item.id, d: Math.hypot(item.x - x, item.y - y) }))
    .filter(hit => hit.d <= radius)
    .sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1));
  const inside = (rect: Rect, slop: number) =>
    x >= rect.x - slop && x <= rect.x + rect.w + slop && y >= rect.y - slop * .75 && y <= rect.y + rect.h + slop * .75;
  const find = (slop: number) => [...placed].find(([, rect]) => rect && inside(rect, slop))?.[0];
  // A tap right on a marker is that marker, even over an area name; a centred area name answers for its own marker.
  const onMarker = near.length && near[0]!.d <= MARKER_HALF + 2 ? near[0]!.id : undefined;
  const strict = find(0);
  const label = onMarker ? (strict === onMarker ? strict : undefined) : strict ?? find(4);
  return { label, near: near.slice(0, max).map(hit => hit.id) };
}

/** Short map names; the full name still shows in the tap list and on arrival. */
const SHORT: Record<string, string> = {
  'Commonwealth Honors College': 'Honors College',
  'Lederle Graduate Research Center': 'Lederle GRC',
  'Silvio O. Conte Polymer Center': 'Conte Center',
  'Isenberg School of Management': 'Isenberg',
  'W.E.B. Du Bois Library': 'Du Bois Library',
  'Warren McGuirk Alumni Stadium': 'McGuirk Stadium',
  'Richard F. Garber Field': 'Garber Field',
  'Earl Lorden Baseball Field': 'Lorden Field',
  'UMass Track & Field Complex': 'Track & Field',
  'John W. Olver Design Building': 'Design Building',
  'Whitmore Administration Building': 'Whitmore',
  'Integrated Sciences Building': 'ISB',
  'Integrative Learning Center': 'ILC',
  'Life Science Laboratories': 'Life Sciences',
  'Physical Sciences Building': 'Physical Sciences',
  'Southwest Basketball Courts': 'SW Courts',
  'Newman Catholic Center': 'Newman Center',
  'Campus Center / Blue Wall': 'Campus Center',
  'Downtown Amherst Landmarks': 'Downtown Landmarks',
  'North Pleasant St Strip': 'N. Pleasant St',
};

export function mapName(name: string) {
  return SHORT[name] ?? name.replace(/ Residential Area$/i, '').replace(/ Dining Commons$/, ' Dining');
}

const AREA_KINDS = new Set(['residential', 'downtown']);
/** Big, well-known places that get a label before the rest, in this order. */
const MAJOR = ['campus-pond', 'du-bois', 'student-union', 'campus-center', 'old-chapel', 'mullins-center',
  'mcguirk-stadium', 'fine-arts-center', 'rec-center', 'haigis-mall', 'garber-field',
  'amherst-town-common', 'amherst-cinema', 'antonios', 'the-spoke', 'amherst-rotary'];
const NEARBY_M = 220;

/**
 * Priority: area names, then major landmarks, then places you have discovered or stand near, then the rest.
 * Inside the last two tiers the closer place to the player goes first.
 */
export function labelPriority(place: { id: string; kind: string; anchor: readonly [number, number] },
  discovered: ReadonlySet<string>, player: readonly [number, number]) {
  const distance = Math.hypot(place.anchor[0] - player[0], place.anchor[1] - player[1]);
  if (AREA_KINDS.has(place.kind)) return { tier: 0, rank: 0, area: true };
  const major = MAJOR.indexOf(place.id);
  if (major >= 0) return { tier: 1, rank: major, area: false };
  return { tier: discovered.has(place.id) || distance <= NEARBY_M ? 2 : 3, rank: distance, area: false };
}
