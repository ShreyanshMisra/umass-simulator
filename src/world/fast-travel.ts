import { DEFAULT_PITCH, UPWARD_SPAWN_PITCH, type OverlookDeck } from '../player/controller';
import type { Point, Polygon, ZonesData } from './geodata';
import { OVERLOOKS } from './overlooks.js';
import { RAIL_JAM_TRAVEL, SKATE_PARK_TRAVEL, SPOT_ARRIVALS } from './skate-spots';

export interface TravelPlace { id: string; name: string; kind: string; anchor: Point; polygons: Polygon[] }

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

const VIEWPOINTS: { id: string; name: string; anchor: Point }[] = [
  { id: 'du-bois-overlook', name: 'Du Bois 26F Overlook', anchor: [-126.4, -158] },
  { id: 'orchard-hill-crest', name: 'Orchard Hill Crest', anchor: [554, -246] },
  { id: 'mcguirk-press-box', name: 'McGuirk Press Box', anchor: [-832, 1256] },
  { id: 'umass-skate-park', name: 'UMass Skate Park', anchor: SKATE_PARK_TRAVEL },
  { id: 'southwest-rail-jam', name: 'Southwest Rail Jam', anchor: RAIL_JAM_TRAVEL },
];

/** Every labelled place on the campus and downtown map sheets, each one a fast-travel target. */
export function travelPlaces(zones: ZonesData): TravelPlace[] {
  const places = zones.discoveryZones
    .filter(place => place.id !== 'sam-minuteman-statue')
    .map((place): TravelPlace => {
      const hero = zones.landmarks.find(site => site.id === place.id);
      const anchor: Point = place.travelPoint ?? (hero ? [hero.x, hero.z] : center(place.polygon));
      return { id: place.id, name: place.name, kind: place.kind, anchor, polygons: [place.polygon, ...(place.additionalPolygons ?? [])] };
    });
  for (const { id, name, anchor: [ax, az] } of VIEWPOINTS) {
    if (places.some(p => p.id === id)) continue;
    places.push({ id, name, kind: 'viewpoint', anchor: [ax, az], polygons: [[[[ax - 8, az - 8], [ax + 8, az - 8], [ax + 8, az + 8], [ax - 8, az + 8]]]] });
  }
  return places;
}

export interface TravelPose {
  x: number;
  z: number;
  heading: number;
  pitch: number;
  /** Viewpoint decks: the deck at its nominal height; the controller snaps it to the built roof. */
  overlook?: OverlookDeck;
}

/** Where fast travel to `target` puts the player and which way they face. */
export function planFastTravel(
  target: { id: string; anchor: Point },
  arrivals: ReadonlyMap<string, Point>,
  clearSpot: (x: number, z: number, maxRadius: number) => Point | undefined,
  terrainHeight: (x: number, z: number) => number,
): TravelPose {
  if (target.id === 'du-bois-overlook' || target.id === 'mcguirk-press-box') {
    const { heightAboveTerrain, arrivalX, arrivalZ, ...deck } = OVERLOOKS[target.id];
    const [heading, pitch] = target.id === 'du-bois-overlook'
      ? [2.24, UPWARD_SPAWN_PITCH * 0.35]
      : [Math.PI / 2, 0.28];
    return {
      x: arrivalX, z: arrivalZ, heading, pitch,
      overlook: { ...deck, id: target.id, deckY: terrainHeight(deck.x, deck.z) + heightAboveTerrain },
    };
  }
  // Stand back from the entrance so the sign and friends are in frame.
  const spot = target.id === 'rec-room'
    ? { arrival: [667.9, 966.6] as Point, look: [667.54, 970.7] as Point }
    : SPOT_ARRIVALS[target.id];
  const [ax, az] = spot?.look ?? target.anchor;
  const arrival = spot?.arrival ?? ((target.id !== 'amherst-town-common' && arrivals.get(target.id)) || target.anchor);
  const [x, z] = clearSpot(...arrival, spot ? 12 : 90) ?? arrival;
  const look: Point = Math.hypot(ax - x, az - z) > 2 ? [ax, az] : [-10, -45];
  const heading = target.id === 'orchard-hill-crest'
    ? -1.25
    : target.id === 'amherst-town-common'
      ? 0.2
      : Math.atan2(look[0] - x, z - look[1]);
  const pitch = /(du-bois|old-chapel|campus-pond|rec-room)/i.test(target.id) ? UPWARD_SPAWN_PITCH : DEFAULT_PITCH;
  return { x, z, heading, pitch };
}
