import { loadRidePreference, type RideType } from './ride-preference';

/** Playable characters selectable in the ESC menu (4 total choices). */
export type SelectableCharacterId = 'sam' | 'minuteman' | 'makar' | 'cady';

/** All rendered character forms, including automatic McGuirk Stadium football gear. */
export type CharacterId = SelectableCharacterId | 'football' | 'basketball';

/** Local meter coordinates: +x east, +z south, +y up. */
export interface PlayerState {
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  heading: number;
  mode: 'walk' | 'bike' | 'skate';
  ridePreference: RideType;
  seated: boolean;
  ridingBus: boolean;
  swimming: boolean;
  onPondIce: boolean;
  parachuting: boolean;
  hasFootball: boolean;
  hasBasketball: boolean;
  onBasketballCourt: boolean;
  hasLobster: boolean;
  speedBoostTimer: number;
  speedBoostKind: 'lobster' | 'pizza' | '';
  selectedCharacter: SelectableCharacterId;
  character: CharacterId;
  onFootballField: boolean;
  stadiumPulse: number;
  drunkLevel: number;
  beers: number;
  carriedBeers: number;
  puffsRemaining: number;
}

export function createPlayerState(): PlayerState {
  return {
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    heading: 0,
    mode: 'walk',
    ridePreference: loadRidePreference(),
    seated: false,
    ridingBus: false,
    swimming: false,
    onPondIce: false,
    parachuting: false,
    hasFootball: false,
    hasBasketball: false,
    onBasketballCourt: false,
    hasLobster: false,
    speedBoostTimer: 0,
    speedBoostKind: '',
    selectedCharacter: 'sam',
    character: 'sam',
    onFootballField: false,
    stadiumPulse: 0,
    drunkLevel: 0,
    beers: 0,
    carriedBeers: 0,
    puffsRemaining: 0,
  };
}
