import type { PlayerState } from './index';

/** State changes shared by input, scripted activities and fast travel. */
export function dismount(state: PlayerState, speed: number) {
  state.mode = 'walk';
  const carry = Math.max(-1.6, Math.min(8.2, speed));
  state.velocity.x = Math.sin(state.heading) * carry;
  state.velocity.z = -Math.cos(state.heading) * carry;
}

export function beginTeleport(state: PlayerState, heading: number) {
  state.ridingBus = state.seated = state.parachuting = false;
  state.mode = 'walk';
  state.heading = heading;
  state.velocity.x = state.velocity.y = state.velocity.z = 0;
}

export function arrive(state: PlayerState, x: number, z: number, floor: number, water: number | undefined, ice: boolean) {
  const depth = water === undefined ? 0 : water - floor;
  state.onPondIce = ice && depth > 0.02;
  state.swimming = !ice && depth > 0.65;
  const y = state.onPondIce ? water! : state.swimming ? water! - 0.90 : floor;
  Object.assign(state.position, { x, y, z });
  return y;
}
