import type { AthleticFields, DiscoveryZone, LandmarkAnchor, Point, Polygon, RoadsPathsData, ZoneDef } from '../src/world/geodata';
import type { Footprint } from './buildings';
import { round } from './geometry';

const districts = [
  ['southwest', 'Southwest', 'Southwest Residential Area'],
  ['central', 'Central', 'Central Residential Area'],
  ['orchard-hill', 'Orchard Hill', 'Orchard Hill Residential Area'],
  ['northeast', 'Northeast', 'Northeast Residential Area'],
  ['sylvan', 'Sylvan', 'Sylvan'],
  ['chc', 'Commonwealth Honors College', 'Commonwealth Honors College'],
  ['north', 'North', 'North Apartments'],
] as const;

export function bakeDiscovery(zones: ZoneDef[], heroes: LandmarkAnchor[], buildings: Footprint[],
  roads: RoadsPathsData, mall: Polygon | undefined, fields: AthleticFields): DiscoveryZone[] {
  const result: DiscoveryZone[] = [];
  function add(id: string, name: string, kind: DiscoveryZone['kind'], polygon?: Polygon) {
    if (!polygon?.[0]?.length) throw new Error('Missing mapped discovery outline for ' + name);
    const zone: DiscoveryZone = { id, name, kind, polygon };
    result.push(zone);
    return zone;
  }
  for (const [id, name, source] of districts)
    add(id, name, 'residential', zones.find(z => z.name === source)?.polygon);

  // Follow the mapped street from the East Pleasant fork to the south end of
  // North Pleasant Street, including the sidewalks and facing shop lots.
  const spine = new Map<number, number>();
  for (const r of roads.roads) {
    if (r.name !== 'North Pleasant Street') continue;
    for (const [x, z] of r.points) if (z >= 936) spine.set(z, x);
  }
  const ordered = [...spine].sort(([az], [bz]) => az - bz);
  if (ordered.length < 2) throw new Error('Missing downtown North Pleasant Street centerline');
  const side = (width: number): Point[] => ordered.map(([z, x]) => [round(x + width), z]);
  add('downtown-strip', 'North Pleasant St Strip', 'downtown', [[...side(-34), ...side(34).reverse()]]);
  const venues = new Set(['rec-room', 'the-spoke', 'stackers', 'monkey-bar', 'mcmurphys', 'antonios']);
  const dining = new Set(['worcester-dining', 'berkshire-dining', 'hampshire-dining', 'franklin-dining']);
  for (const h of heroes) {
    // The library podium reaches the walkways around the tower. Venue POIs
    // use their mapped host building even when their source is an amenity node.
    const f = buildings.find(b => b.id === h.sourceId) ?? buildings.find(b => h.footprintIds.includes(b.id));
    const zone = add(h.id, h.name, venues.has(h.id) ? 'venue' : dining.has(h.id) ? 'dining' : 'landmark',
      h.id === 'mcguirk-stadium' ? fields.mcguirk
        : h.id === 'garber-field' ? fields.garber
        : h.id === 'baseball-field' ? fields.lorden
        : h.id === 'track-complex' ? (fields.track && [fields.track[0]!])
        : h.id === 'southwest-basketball-court' ? [[[-324, 620], [-305, 620], [-305, 675], [-324, 675]]]
        : h.id === 'sam-minuteman-statue' ? [[[-54, -75], [-38, -75], [-38, -60], [-54, -60]]]
        : h.id === 'haigis-mall' ? mall
        : h.id === 'campus-pond' ? roads.pond[0]
        : h.id === 'amherst-rotary' ? [[[594, 769], [621, 769], [621, 795], [594, 795]]]
        : f?.polygon);
    if (f && zone.polygon === f.polygon) {
      const others = buildings.filter(b => b !== f && h.footprintIds.includes(b.id));
      if (others.length) zone.additionalPolygons = others.map(b => b.polygon);
    }
    if (h.id === 'amherst-town-common') {
      // Keep the established public arrival on the Common alongside its surrounding buildings.
      zone.travelPoint = [604, 1458];
      const [x, z] = zone.travelPoint;
      (zone.additionalPolygons ??= []).push([[[x - 8, z - 8], [x + 8, z - 8], [x + 8, z + 8], [x - 8, z + 8]]]);
    }
  }
  if (!result.some(z => z.id === 'track-complex')) {
    add('track-complex', 'UMass Track & Field Complex', 'landmark', fields.track && [fields.track[0]!]);
  }
  if (!result.some(z => z.id === 'campus-pond')) add('campus-pond', 'Campus Pond', 'landmark', roads.pond[0]);
  if (!result.some(z => z.id === 'haigis-mall')) add('haigis-mall', 'Haigis Mall', 'landmark', mall);
  for (const name of ['Berkshire', 'Hampshire', 'Worcester', 'Franklin']) {
    const id = name.toLowerCase() + '-dining';
    if (result.some(z => z.id === id)) continue;
    const full = name + ' Dining Commons';
    add(id, full, 'dining', buildings.find(b =>
      b.tags.name === full || b.tags.name === name + ' Commons')?.polygon);
  }
  return result;
}
