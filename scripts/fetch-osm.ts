import { join } from 'node:path';
import { bounds } from './geography';
import { cache, download, readCache, writeAtomic } from './files';

const { south, west, north, east } = bounds;
const cachePath = join(cache, 'osm.json');
const query = `[out:json][timeout:55][bbox:${south},${west},${north},${east}];
(nwr[building];way["building:part"]["building:levels"="28"];way[highway];node[natural=tree];way[leisure=park][name="Haigis Mall"];nwr[leisure~"^(pitch|track)$"];nwr[amenity=parking];nwr[natural~"^(wood|water)$"];
 nwr[landuse~"^(forest|residential)$"];nwr[water];nwr[amenity~"^(bar|pub|restaurant|fast_food)$"];);
(._;>;);out body qt;`;
interface Element {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags?: Record<string, string>;
  members?: { type: string; ref: number }[];
}
interface OsmData { elements: Element[]; remark?: string }

function parse(body: string): OsmData {
  const data: OsmData = JSON.parse(body);
  if (data.remark || !Array.isArray(data.elements) || !data.elements.length) {
    throw new Error(data.remark ?? 'Empty OSM response.');
  }
  return data;
}

// The map API includes intersecting relations but can omit their out-of-bounds
// member ways. Retrieve complete multipolygons before assembling and clipping.
async function completeRelations(data: OsmData) {
  const elements = new Map(data.elements.map(e => [e.type + '/' + e.id, e]));
  for (const e of data.elements) {
    const t = e.tags;
    if (t?.type !== 'multipolygon' || !(t.building || t.water || t.amenity === 'parking' || ['pitch','track'].includes(t.leisure ?? '') || ['wood', 'water'].includes(t.natural ?? '') ||
        ['residential', 'forest'].includes(t.landuse ?? ''))) continue;
    if (!e.members?.some(m => !elements.has(m.type + '/' + m.ref))) continue;
    const url = new URL(`https://api.openstreetmap.org/api/0.6/relation/${e.id}/full.json`);
    const full = parse(await (await download(url)).text());
    for (const member of full.elements) elements.set(member.type + '/' + member.id, member);
  }
  return { ...data, elements: [...elements.values()] };
}

const cached = await readCache(cachePath);
if (cached) {
  const original = parse(cached.toString());
  const completed = await completeRelations(original);
  if (completed.elements.length !== original.elements.length) await writeAtomic(cachePath, JSON.stringify(completed));
  console.log('Using .cache/osm.json (pass --refresh to download again).');
} else {
  let data: OsmData;
  try {
    const response = await download(new URL('https://overpass-api.de/api/interpreter'), {
      method: 'POST', body: new URLSearchParams({ data: query }),
    });
    data = parse(await response.text());
  } catch (error) {
    console.warn('Overpass unavailable, requesting the same bounds from the OSM map API.', String(error));
    const url = new URL('https://api.openstreetmap.org/api/0.6/map.json');
    url.searchParams.set('bbox', [west, south, east, north].join(','));
    data = parse(await (await download(url)).text());
  }
  await writeAtomic(cachePath, JSON.stringify(await completeRelations(data)));
  console.log('Saved OSM source to .cache/osm.json.');
}
