import type { Archetype, LandmarkAnchor, LandmarkFootprint, Point, Polygon, ZoneDef } from '../src/world/geodata';
import { centre, contains, rotation, round } from './geometry';

export type Tags = Record<string, string | undefined>;
export interface Footprint { id: string; tags: Tags; polygon: Polygon }
export interface Poi { id: string; tags: Tags; point: Point }

// Names correspond to mapped building outlines and amenity nodes. Alternate names
// retain historic venue names used by the simulator.
const heroes = [
  ['du-bois', 'W.E.B. Du Bois Library', /^(w\s*e\s*b\s*)?du\s?bois library$/],
  ['fine-arts-center', 'Fine Arts Center', /^(fine arts center|.*bromery center for (the )?arts)$/],
  ['old-chapel', 'Old Chapel', /^old chapel$/],
  ['mullins-center', 'Mullins Center', /^mullins center$/],
  ['campus-center', 'Campus Center / Blue Wall', /^(murray d lincoln )?campus cent(er|re)$/],
  ['student-union', 'Student Union', /^student union$/],
  ['the-spoke', 'The Spoke', /^(the )?spoke$/],
  ['stackers', "Stacker's Pub", /^stackers( pub)?$/],
  ['monkey-bar', 'Monkey Bar', /\bmonkey bar\b/],
  ['mcmurphys', "McMurphy's", /^mcmurphys\b/],
  ['antonios', "Antonio's Pizza", /^antonios pizza\b/],
] as const;

function matches(tags: Tags, regex: RegExp) {
  return [tags.name, tags.alt_name, tags.old_name].some(names => names?.split(';').some(name =>
    regex.test(name.toLowerCase().replace(/[.’']/g, '').trim())));
}

function numberTag(value?: string): number | undefined {
  const match = value?.match(/^(\d+(?:\.\d+)?)\s*(m|ft|')?$/i);
  if (!match || Number(match[1]) <= 0) return undefined;
  return Number(match[1]) * (/^(ft|')$/i.test(match[2] ?? '') ? 0.3048 : 1);
}

export function classify(building: Footprint, zones: ZoneDef[]): { archetype: Archetype; height: number } {
  const { tags } = building;
  const levels = numberTag(tags['building:levels']);
  const measured = numberTag(tags.height) ?? (levels ? levels * 3.2 : undefined);
  const p = centre(building.polygon);
  const zone = zones.find(z => z.kind !== 'woodland' && contains(p, z.polygon))?.name;
  let archetype: Archetype = 'generic_campus';
  const dorm = /^(dormitory|apartments|residential|yes|university)$/.test(tags.building ?? '');
  if (dorm && zone === 'Southwest Residential Area') {
    archetype = (levels ?? 0) >= 12 || (measured ?? 0) >= 40 ? 'southwest_tower' : 'southwest_lowrise';
  } else if (dorm && zone === 'Northeast Residential Area') archetype = 'northeast_brick';
  else if (dorm && (zone === 'Central Residential Area' || zone === 'Orchard Hill Residential Area')) archetype = 'central_ohill_dorm';
  else if (zone === 'North Pleasant Street' && !/^(house|apartments|garage|shed|detached)$/.test(tags.building ?? '')) archetype = 'downtown_storefront';
  else if (tags.building === 'university' || tags.amenity === 'university') archetype = 'academic_brutalist';
  const fallback: Record<Archetype, number> = {
    southwest_tower: 68, southwest_lowrise: 12, northeast_brick: 13, central_ohill_dorm: 14,
    downtown_storefront: 9, academic_brutalist: 15, generic_campus: 7,
  };
  return { archetype, height: round(measured ?? fallback[archetype]) };
}

export function extractLandmarks(buildings: Footprint[], pois: Poi[], tower: Footprint | undefined) {
  const landmarks: LandmarkAnchor[] = [];
  const reserved = new Set<string>();
  for (const [id, name, regex] of heroes) {
    const named = buildings.filter(b => matches(b.tags, regex));
    const poi = pois.find(p => matches(p.tags, regex));
    const hosts = named.length ? named : poi ? buildings.filter(b => contains(poi.point, b.polygon)) : [];
    if (!hosts.length) throw new Error(`Cannot locate mapped footprint for ${name}; check OSM names and geometry.`);
    // Prefer the detailed tower outline over its podium for multi-level complexes.
    const main = hosts.slice().sort((a, b) => (numberTag(b.tags['building:levels']) ?? 0) -
      (numberTag(a.tags['building:levels']) ?? 0))[0]!;
    const axis = id === 'du-bois' && tower ? tower : main;
    const [x, z] = !named.length && poi ? poi.point : centre(axis.polygon);
    const footprintIds = hosts.map(b => b.id);
    hosts.forEach(b => reserved.add(b.id));
    if (axis !== main) footprintIds.push(axis.id);
    landmarks.push({ id, name, x: round(x), z: round(z), rotY: rotation(axis.polygon),
      sourceId: !named.length && poi ? poi.id : axis.id, footprintIds });
  }
  return { landmarks, reserved };
}

/** Reserved outlines with stand-in heights. Hero builders and later colliders use the same set. */
export function landmarkFootprints(buildings: Footprint[], reserved: Set<string>, zones: ZoneDef[],
  tower: Footprint | undefined): LandmarkFootprint[] {
  const out = buildings.filter(b => reserved.has(b.id)).map(b => ({
    id: b.id, polygon: b.polygon,
    // The library multipolygon repeats its tower's measured height. Below the
    // separately mapped tower part, the host is the one-level entrance podium.
    height: tower && contains(centre(tower.polygon), b.polygon) ? 4.5 : classify(b, zones).height,
  }));
  if (tower) out.push({ id: tower.id, polygon: tower.polygon, height: classify(tower, zones).height });
  return out;
}
