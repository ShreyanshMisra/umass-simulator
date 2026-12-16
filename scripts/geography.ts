import type { Point } from '../src/world/geodata';

export const bounds = { north: 42.3995, south: 42.3740, west: -72.5415, east: -72.5125 };
export const origin = { lat: 42.3886, lon: -72.5267 };
const mPerDegree = 6371008.8 * Math.PI / 180;
const mPerLonDegree = mPerDegree * Math.cos(origin.lat * Math.PI / 180);
export function project(lon: number, lat: number): Point {
  return [(lon - origin.lon) * mPerLonDegree, (origin.lat - lat) * mPerDegree];
}
export function toLonLat(x: number, z: number): [lon: number, lat: number] {
  return [origin.lon + x / mPerLonDegree, origin.lat - z / mPerDegree];
}
export const [xMin, zMin] = project(bounds.west, bounds.north);
export const [xMax, zMax] = project(bounds.east, bounds.south);
