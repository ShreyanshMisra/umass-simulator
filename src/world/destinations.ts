import type { Point, ZonesData } from './geodata';
import { travelPlaces, type TravelPlace } from './fast-travel';

export interface MapTravelTarget {
  id: string;
  name: string;
  anchor: Point;
  returnHeading?: number;
}

const aliases = new Map([
  ['dubois-overlook', 'du-bois-overlook'], ['mcguirk', 'mcguirk-stadium'],
  ['garber', 'garber-field'], ['dubois', 'du-bois'], ['spoke', 'the-spoke'],
  ['pond', 'campus-pond'], ['chapel', 'old-chapel'], ['skate-park', 'umass-skate-park'],
  ['the-rec-room', 'rec-room'], ['rec room', 'rec-room'], ['the rec room', 'rec-room'],
  ['rail-jam', 'southwest-rail-jam'],
]);

/** Map pins, keyboard travel and shared links use the same arrival coordinates. */
export function createDestinations(zones: ZonesData) {
  const places = travelPlaces(zones);
  const targets = new Map<string, MapTravelTarget>(places.map(place => [place.id, place]));
  // Keep direct links to unlabelled landmarks available for contributors.
  for (const { id, name, x, z } of zones.landmarks) {
    if (!targets.has(id)) targets.set(id, { id, name, anchor: [x, z] });
  }
  // Beside the kegs at the south end of McGuirk, facing Thad.
  const stadium = zones.landmarks.find(({ id }) => id === 'mcguirk-stadium');
  if (stadium) {
    const c = Math.cos(stadium.rotY), s = Math.sin(stadium.rotY), at = (x: number, z: number): Point =>
      [stadium.x + x * c + z * s, stadium.z - x * s + z * c];
    const [ax, az] = at(8, 95), [tx, tz] = at(8, 90);
    targets.set('mcguirk-tailgate', { id: 'mcguirk-tailgate', name: 'McGuirk Tailgate', anchor: [ax, az], returnHeading: Math.atan2(tx - ax, az - tz) });
  }
  return {
    places,
    resolve(id: string) {
      const key = id.toLowerCase();
      return targets.get(aliases.get(key) ?? key);
    },
  };
}

export function unvisited(places: TravelPlace[], seen: ReadonlySet<string>) {
  return places.filter(place => place.kind !== 'viewpoint' && !seen.has(place.id));
}

export function viewpointUrl(location: URL, id: string, time: string) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('loc', id);
  url.searchParams.set('tod', time);
  return url.href;
}

// Only coordinates on a clear floor can be restored directly. A moving ride,
// jump or occupied spot returns to a named arrival, never to a saved activity.
export function previousStop(nearby: MapTravelTarget, position: Point, heading: number,
  transient: boolean, clear: boolean): MapTravelTarget {
  if (transient || !clear) return nearby;
  return { ...nearby, anchor: position, returnHeading: heading };
}
