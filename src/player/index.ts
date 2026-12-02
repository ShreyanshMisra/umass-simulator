/** Local meter coordinates: +x east, +z south, +y up. */
export interface PlayerState {
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  heading: number;
  mode: 'walk' | 'bike';
  drunkLevel: number;
  beers: number;
  carriedBeers: number;
}

export function createPlayerState(): PlayerState {
  return {
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    heading: 0,
    mode: 'walk',
    drunkLevel: 0,
    beers: 0,
    carriedBeers: 0,
  };
}
