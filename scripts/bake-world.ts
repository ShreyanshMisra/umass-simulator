import { parkCars } from './parked-cars';
import { bakeDiscovery } from './discovery-zones';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import osmtogeojson from 'osmtogeojson';
import type { AthleticFields, BuildingFootprint, Point, Polygon, RoadsPathsData, ZoneDef, ZonesData } from '../src/world/geodata';
import { classify, extractLandmarks, landmarkFootprints, type Footprint, type Poi, type Tags } from './buildings';
import { cache, world, writeAtomic } from './files';
import { project, bounds } from './geography';
import { clipLine, clipPolygon } from './geometry';

const source = JSON.parse(await readFile(join(cache, 'osm.json'), 'utf8').catch(error => {
  if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('Run npm run fetch:osm before baking.');
  throw error;
}));
if (source.remark || !Array.isArray(source.elements)) throw new Error('Incomplete OSM input.');
const features = osmtogeojson(source, { flatProperties: false }).features;
features.sort((a, b) => String(a.id).localeCompare(String(b.id), 'en'));
const footprints: Footprint[] = [], pois: Poi[] = [];
const roadsPaths: RoadsPathsData = { roads: [], pond: [] };
const zones: ZoneDef[] = [];
// Keep the original pitch outlines and the track's infield ring for the terrain painter.
const fieldWays = new Map<string, keyof AthleticFields>([
  ['way/182055817', 'mcguirk'], ['relation/5314380', 'track'],
  ['way/130730344', 'garber'], ['way/40692086', 'lorden'],
]);
const athleticFields: AthleticFields = {};
const parkingLots: Polygon[] = [];
const mappedTrees: Point[] = [], treeClearings: Polygon[] = [];
const residential = new Set(['Southwest Residential Area', 'Central Residential Area', 'Orchard Hill Residential Area',
  'Northeast Residential Area', 'Sylvan', 'Commonwealth Honors College', 'North Apartments']);
let haigisMall: Polygon | undefined;
let libraryTower: Footprint | undefined;
for (const feature of features) {
  const tags: Tags = feature.properties?.tags ?? {};
  const geometry = feature.geometry, id = String(feature.id);
  if (geometry.type === 'Point' && tags.natural === 'tree') {
    const [lon, lat] = geometry.coordinates;
    if (lon! >= bounds.west && lon! <= bounds.east && lat! >= bounds.south && lat! <= bounds.north) {
      const [x, z] = project(lon!, lat!);
      mappedTrees.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
    }
  }
  if (geometry.type === 'Point' && tags.amenity && tags.name) {
    const [lon, lat] = geometry.coordinates;
    pois.push({ id, tags, point: project(lon!, lat!) });
    continue;
  }
  if (geometry.type === 'LineString' && tags.highway && tags.area !== 'yes') {
    clipLine(geometry.coordinates).forEach((points, i) => {
      roadsPaths.roads.push({ id: i ? id + '#' + i : id, kind: tags.highway!,
        ...(tags.name && { name: tags.name }), ...(tags.surface && { surface: tags.surface }), points });
    });
    continue;
  }
  if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') continue;
  const building = tags.building && tags.building !== 'no';
  const woodland = tags.natural === 'wood' || tags.landuse === 'forest';
  const pond = tags.name === 'Campus Pond' && (tags.natural === 'water' || tags.water === 'pond');
  const district = tags.landuse === 'residential' && residential.has(tags.name ?? '');
  // This separate OSM building:part is the library's tall, above-ground tower.
  const tower = id === 'way/40694454' && tags['building:part'];
  const clearing = tags.amenity === 'parking' || tags.leisure === 'pitch' || tags.leisure === 'track';
  const mall = tags.leisure === 'park' && tags.name === 'Haigis Mall';
  if (!(mall || clearing || building || woodland || pond || district || tower)) continue;
  if (feature.properties?.tainted) throw new Error(`Incomplete OSM polygon ${id}; refresh the source.`);
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  polygons.flatMap(clipPolygon).forEach((polygon, i) => {
    const partId = i ? id + '#' + i : id;
    if (mall) haigisMall = polygon;
    if (building) footprints.push({ id: partId, tags, polygon });
    if (tower) libraryTower = { id: partId, tags, polygon };
    const field = fieldWays.get(id);
    if (field) athleticFields[field] = polygon;
    if (tags.amenity === 'parking' && !building && !['multi-storey', 'underground', 'rooftop'].includes(tags.parking ?? '')) parkingLots.push(polygon);
    if (clearing) treeClearings.push(field === 'track' ? [polygon[0]!] : polygon);
    if (pond) roadsPaths.pond.push(polygon);
    if (woodland || district) zones.push({ id: partId, kind: woodland ? 'woodland' : 'residential',
      name: tags.name ?? 'Woodland', polygon });
  });
}
const downtown = [[-72.5214, bounds.south], [-72.5185, bounds.south], [-72.5184, 42.3806], [-72.5200, 42.3806]];
zones.push({ id: 'downtown-strip', name: 'North Pleasant Street', kind: 'downtown', polygon: clipPolygon([downtown])[0]! });
if (!roadsPaths.pond.length || !roadsPaths.roads.length || !zones.some(z => z.kind === 'woodland') ||
    !zones.some(z => z.kind === 'residential')) throw new Error('Missing a required OSM layer.');
const { landmarks, reserved, garberFootprints } = extractLandmarks(footprints, pois, libraryTower, athleticFields);
const buildings: BuildingFootprint[] = footprints.filter(b => !reserved.has(b.id)).map(b => ({
  id: b.id, ...(b.tags.name && { name: b.tags.name }), ...(b.tags.building && { use: b.tags.building }),
  ...(b.tags["roof:shape"] && { roof: b.tags["roof:shape"] }),
  ...(b.tags["building:material"] && { material: b.tags["building:material"] }),
  polygon: b.polygon, ...classify(b, zones),
}));
const discoveryZones = bakeDiscovery(zones, landmarks, footprints, roadsPaths, haigisMall, athleticFields);
const parkedCars = parkCars(parkingLots, roadsPaths.roads, footprints.map(f => f.polygon).concat(roadsPaths.pond));
const parkingLotIndices = parkingLots.map(lot => treeClearings.indexOf(lot));
const zoneData: ZonesData = { parkedCars, parkingLotIndices, athleticFields, discoveryZones, zones, landmarks, treeClearings, mappedTrees,
  landmarkFootprints: [...landmarkFootprints(footprints, reserved, zones, libraryTower), ...garberFootprints] };
const outputs = [
  ['buildings.json', buildings], ['roads-paths.json', roadsPaths], ['zones.json', zoneData],
] as const;
for (const [file, data] of outputs) {
  if (!process.argv.includes('--zones-only') || file === 'zones.json') await writeAtomic(join(world, file), JSON.stringify(data));
}
console.log(`Baked ${buildings.length} buildings, ${roadsPaths.roads.length} roads/paths, ${landmarks.length} landmark anchors and ${zones.length} zones.`);
