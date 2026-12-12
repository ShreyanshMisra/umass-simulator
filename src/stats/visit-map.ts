import type { Point, ZonesData } from '../world/geodata';
import { sheetAt, type Sheet } from '../world/map-sheet';
import { OVERLOOKS } from '../world/overlooks.js';

export type ZoneVisits = Record<string, number>;
export interface VisitPlace {
  id: string;
  name: string;
  sheet: Sheet;
  point: Point;
  visits: number;
}

// Keep this independent of the 3D scene, player and travel code.
export function visitPlaces(zones: ZonesData, counts: ZoneVisits) {
  const anchors = new Map(zones.landmarks.map(site => [site.id, site]));
  const places: VisitPlace[] = [];
  function add(id: string, name: string, point: Point) {
    const visits = counts[id] ?? 0;
    places.push({ id, name, point, sheet: sheetAt(...point),
      visits: Number.isSafeInteger(visits) && visits > 0 ? visits : 0 });
  }
  for (const zone of zones.discoveryZones) {
    const anchor = anchors.get(zone.id);
    const name = zone.id === 'chc' ? 'Honors College district' : zone.name;
    if (anchor) add(zone.id, name, [anchor.x, anchor.z]);
    else {
      // Residential areas and North Pleasant Street have outlines but no building.
      const ring = zone.polygon[0]!;
      const center = (axis: 0 | 1) => {
        const coords = ring.map(p => p[axis]);
        return (Math.min(...coords) + Math.max(...coords)) / 2;
      };
      add(zone.id, name, [center(0), center(1)]);
    }
  }
  for (const [id, deck] of Object.entries(OVERLOOKS)) add(id, deck.name, [deck.arrivalX, deck.arrivalZ]);
  return places.sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name, 'en'));
}

export function projection(places: VisitPlace[], width: number, height: number) {
  const xs = places.map(p => p.point[0]), zs = places.map(p => p.point[1]);
  const west = Math.min(...xs), north = Math.min(...zs);
  const dx = Math.max(1, Math.max(...xs) - west), dz = Math.max(1, Math.max(...zs) - north);
  const scale = Math.min((width - 60) / dx, (height - 60) / dz);
  const x = (width - dx * scale) / 2 - west * scale;
  const y = (height - dz * scale) / 2 - north * scale;
  return { x, y, scale, pixel: ([px, pz]: Point): Point => [x + px * scale, y + pz * scale] };
}
