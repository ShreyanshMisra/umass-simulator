import { garberFence, garberStand } from "../src/world/landmarks/garber-layout";
import type { AthleticFields, Archetype, LandmarkAnchor, LandmarkFootprint, Point, Polygon, RoofStyle, ZoneDef } from '../src/world/geodata';
import { centre, contains, rotation, round } from './geometry';

export type Tags = Record<string, string | undefined>;
export interface Footprint { id: string; tags: Tags; polygon: Polygon }
export interface Poi { id: string; tags: Tags; point: Point }

export interface BuildingOverride {
  archetype?: Archetype;
  facadeRow: number;
  roofStyle?: RoofStyle;
}

interface OverrideRule {
  ids?: readonly string[];
  match: RegExp;
  override: BuildingOverride;
}

/**
 * Deterministic material and roof registry for named UMass Amherst buildings.
 * Baked directly into buildings.json so runtime never guesses with seed % 4.
 */
export const BUILDING_OVERRIDES: readonly OverrideRule[] = [
  // Southwest Towers -> Row 1 (terracotta/red-brown brick + light concrete horizontal spandrels)
  {
    match: /^(washington|john adams|john quincy adams|kennedy|coolidge) hall$/,
    override: { archetype: 'southwest_tower', facadeRow: 1, roofStyle: 'flat' },
  },
  // Southwest Low-Rises -> Row 13 (warm red brick lowrise w/ concrete trim)
  {
    match: /^(cance|moore|pierpont|thoreau|melville|james|crampton|prince|patterson|mackimmie|emerson)\b|^hampden$/,
    override: { archetype: 'southwest_lowrise', facadeRow: 13, roofStyle: 'flat' },
  },
  // Lederle GRC Tower & Lowrise + Conte Polymer -> Row 2 (white precast brutalist)
  {
    ids: ['way/122196717', 'way/122196718', 'way/122196721'],
    match: /^(lederle graduate research|conte national polymer)/,
    override: { archetype: 'academic_brutalist', facadeRow: 2, roofStyle: 'flat' },
  },
  // Commonwealth Honors College -> chc_modern, Row 8 (modern glass + red brick)
  {
    match: /^(sycamore|oak|elm|maple|linden|birch)\b|^roots/,
    override: { archetype: 'chc_modern', facadeRow: 8, roofStyle: 'flat' },
  },
  // Sylvan -> sylvan_concrete, Row 9 (weathered mid-grey precast concrete panels)
  {
    match: /^(cashin|mcnamara|brown)\b/,
    override: { archetype: 'sylvan_concrete', facadeRow: 9, roofStyle: 'flat' },
  },
  // Central & Orchard Hill -> Row 0 (classic red brick) + Row 15 (slate roofs)
  {
    match: /^(gorman|wheeler|baker|chadbourne|greenough|brett|brooks|butterfield|van meter|grayson|field|noah webster|emily e dickinson)\b|^new africa house$/,
    override: { archetype: 'central_ohill_dorm', facadeRow: 0, roofStyle: 'pitched_slate' },
  },
  // Northeast -> Row 0 (classic Georgian red brick) + Row 15 (pitched slate roofs)
  {
    match: /^(hamlin|knowlton|crabtree|leach|dwight|mary lyon|lewis|johnson|thatcher|arnold)\b/,
    override: { archetype: 'northeast_brick', facadeRow: 0, roofStyle: 'pitched_slate' },
  },
  // Academic Core — white precast (Morrill IV)
  {
    match: /^morrill iv\b/,
    override: { archetype: 'academic_brutalist', facadeRow: 2, roofStyle: 'flat' },
  },
  // Academic Core — warm limestone / buff brick (Morrill I-III, Herter, Bartlett, Tobin, Whitmore, Machmer, Thompson)
  {
    match: /^(morrill i|morrill ii|morrill iii|herter|bartlett|tobin|whitmore|machmer|thompson|munson)\b/,
    override: { archetype: 'academic_brutalist', facadeRow: 10, roofStyle: 'flat' },
  },
  // Academic Core — historic / pitched-roof red brick halls & labs
  {
    match: /^(fernald|french|stockbridge|wilder|goodell|memorial|skinner|holdsworth)\b|^(clark hall|bowditch hall|university health services|west experiment station|east experiment station|draper hall)$/,
    override: { archetype: 'academic_brutalist', facadeRow: 0, roofStyle: 'pitched_slate' },
  },
  // Academic Core — flat-roof red brick labs & engineering
  {
    match: /^(goessmann|marcus|marston|hasbrouck|flint|paige|knowles|chenoweth|gunness|engineering laboratory)\b/,
    override: { archetype: 'academic_brutalist', facadeRow: 0, roofStyle: 'flat' },
  },
  // Athletic brick / metal-roof venues
  {
    match: /^(curry hicks|boyden gym|totman gym)\b/,
    override: { facadeRow: 0, roofStyle: 'metal' },
  },
  {
    match: /^(recreation center|mullins center community ice rink|football performance center|kennedy champions center)\b/,
    override: { facadeRow: 8, roofStyle: 'metal' },
  },
  {
    match: /^(west stadium stands|east stadium stands|south football building)\b/,
    override: { facadeRow: 9, roofStyle: 'metal' },
  },
  // Copper / timber modern architecture (Olver Design, Isenberg Hub, Crotty)
  {
    match: /^(john w olver design|isenberg school of management|crotty hall)\b/,
    override: { archetype: 'academic_brutalist', facadeRow: 12, roofStyle: 'flat' },
  },
  // Dark curtain-wall glass & charcoal metal modern wings (LSL, ILC, Studio Arts)
  {
    match: /^(life science laboratories|integrative learning center|studio arts)\b|^fieldstone slate$/,
    override: { archetype: 'academic_brutalist', facadeRow: 11, roofStyle: 'flat' },
  },
  // Modern Academic Glass + Red Brick (ISB, Worcester, Dining Commons, PSB, CS, South College, Health Hub)
  {
    match: /^(integrated sciences|worcester commons|berkshire dining|hampshire dining|franklin dining|physical sciences|computer science|south college|school of public health)\b|^fieldstone artisan$/,
    override: { archetype: 'academic_brutalist', facadeRow: 8, roofStyle: 'flat' },
  },
  // North Apartments
  {
    match: /^north [a-d]$/,
    override: { facadeRow: 8, roofStyle: 'pitched_slate' },
  },
];

// Names correspond to mapped building outlines and amenity nodes. Alternate names
// retain historic venue names used by the simulator.
const heroes = [
  ['design-building', 'John W. Olver Design Building', /^john w olver design building$/],
  ['herter-hall', 'Herter Hall', /^herter hall$/],
  ['thompson-hall', 'Thompson Hall', /^thompson hall$/],
  ['goodell-hall', 'Goodell Hall', /^goodell hall$/],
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

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[.’']/g, '').replace(/\s+/g, ' ').trim();
}

function matches(tags: Tags, regex: RegExp) {
  return [tags.name, tags.alt_name, tags.old_name].some(names => names?.split(';').some(name =>
    regex.test(normalizeName(name))));
}

function findOverride(building: Footprint): BuildingOverride | undefined {
  for (const rule of BUILDING_OVERRIDES) {
    if (rule.ids?.includes(building.id)) return rule.override;
    if (matches(building.tags, rule.match)) return rule.override;
  }
  return undefined;
}

function numberTag(value?: string): number | undefined {
  const match = value?.match(/^(\d+(?:\.\d+)?)\s*(m|ft|')?$/i);
  if (!match || Number(match[1]) <= 0) return undefined;
  return Number(match[1]) * (/^(ft|')$/i.test(match[2] ?? '') ? 0.3048 : 1);
}

export function classify(
  building: Footprint,
  zones: ZoneDef[],
): { archetype: Archetype; height: number; facadeRow?: number; roofStyle?: RoofStyle } {
  const { tags } = building;
  const levels = numberTag(tags['building:levels']);
  const measured = numberTag(tags.height) ?? (levels ? levels * 3.2 : undefined);
  const p = centre(building.polygon);
  const zone = zones.find(z => z.kind !== 'woodland' && contains(p, z.polygon))?.name;
  const override = findOverride(building);

  let archetype: Archetype = override?.archetype ?? 'generic_campus';
  if (!override?.archetype) {
    const dorm = /^(dormitory|apartments|residential|yes|university)$/.test(tags.building ?? '');
    if (dorm && zone === 'Southwest Residential Area') {
      archetype = (levels ?? 0) >= 12 || (measured ?? 0) >= 40 ? 'southwest_tower' : 'southwest_lowrise';
    } else if (dorm && zone === 'Commonwealth Honors College') archetype = 'chc_modern';
    else if (dorm && zone === 'Sylvan') archetype = 'sylvan_concrete';
    else if (dorm && zone === 'Northeast Residential Area') archetype = 'northeast_brick';
    else if (dorm && (zone === 'Central Residential Area' || zone === 'Orchard Hill Residential Area')) archetype = 'central_ohill_dorm';
    else if (zone === 'North Pleasant Street' && !/^(house|apartments|garage|shed|detached)$/.test(tags.building ?? '')) archetype = 'downtown_storefront';
    else if (tags.building === 'university' || tags.amenity === 'university') archetype = 'academic_brutalist';
  }

  let facadeRow = override?.facadeRow;
  let roofStyle = override?.roofStyle;
  if (facadeRow === undefined) {
    if (archetype === 'southwest_tower') { facadeRow = 1; roofStyle ??= 'flat'; }
    else if (archetype === 'southwest_lowrise') { facadeRow = 13; roofStyle ??= 'flat'; }
    else if (archetype === 'chc_modern') { facadeRow = 8; roofStyle ??= 'flat'; }
    else if (archetype === 'sylvan_concrete') { facadeRow = 9; roofStyle ??= 'flat'; }
    else if (archetype === 'central_ohill_dorm' || archetype === 'northeast_brick') { facadeRow = 0; roofStyle ??= 'pitched_slate'; }
    else if (archetype === 'downtown_storefront') { facadeRow = 0; roofStyle ??= 'flat'; }
  }

  const fallback: Record<Archetype, number> = {
    southwest_tower: 68, southwest_lowrise: 12, northeast_brick: 13, central_ohill_dorm: 14,
    chc_modern: 20, sylvan_concrete: 25, downtown_storefront: 9, academic_brutalist: 15, generic_campus: 7,
  };
  return {
    archetype,
    height: round(measured ?? fallback[archetype]),
    ...(facadeRow !== undefined && { facadeRow }),
    ...(roofStyle !== undefined && { roofStyle }),
  };
}

export function extractLandmarks(buildings: Footprint[], pois: Poi[], tower: Footprint | undefined, fields: AthleticFields) {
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
  const stadiumIds = ['way/145173738', 'way/145173739', 'way/1391300171', 'way/307329662'];
  function pitchAnchor(id: string, name: string, sourceId: string, pitch: Polygon | undefined, footprintIds: string[]) {
    if (!pitch) throw new Error('Missing mapped pitch for ' + name);
    const [x, z] = centre(pitch);
    const [nw, ne] = [...pitch[0]!].sort((a,b) => a[1]-b[1]).slice(0,2).sort((a,b) => a[0]-b[0]);
    const anchor = { id, name, x, z, rotY: Math.atan2(nw![1]-ne![1], ne![0]-nw![0]), sourceId, footprintIds };
    landmarks.push(anchor);
    return anchor;
  }
  if (stadiumIds.some(id => !buildings.some(b => b.id === id))) throw new Error('Missing McGuirk stadium buildings');
  pitchAnchor('mcguirk-stadium', 'Warren McGuirk Alumni Stadium', 'way/182055817', fields.mcguirk, stadiumIds);

  // Garber's stand and fences are not OSM buildings. Bake just those solids
  // for the collision index and stand-in mesh, leaving the pitch and gate open.
  const garber = pitchAnchor('garber-field', 'Richard F. Garber Field', 'way/130730344', fields.garber, []);
  const c = Math.cos(garber.rotY), s = Math.sin(garber.rotY);
  const garberFootprints: LandmarkFootprint[] = [];
  function obstacle(id: string, x0: number, z0: number, x1: number, z1: number, height: number) {
    const rect: Point[] = [[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
    const ring = rect.map(([x,z]): Point => [round(garber.x+x*c+z*s), round(garber.z-x*s+z*c)]);
    garber.footprintIds.push(id);
    garberFootprints.push({ id, polygon: [ring], height });
  }
  const { west, north, east, south } = garberStand;
  obstacle('garber-stand', west,north,east,south,5);
  garberFence.forEach(([x,z,ex,ez],i) => obstacle('garber-fence-'+i,
    Math.min(x,ex)-0.12, Math.min(z,ez)-0.12, Math.max(x,ex)+0.12, Math.max(z,ez)+0.12, 1.4));
  stadiumIds.forEach(id => reserved.add(id));
  return { landmarks, reserved, garberFootprints };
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
