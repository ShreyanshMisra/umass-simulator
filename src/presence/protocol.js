// One-byte connection slot on downlink only. Little-endian decimetres and byte angles.
export const POSE_BYTES = 9;
export const RECORD_BYTES = 1 + POSE_BYTES;
export const MAX_VISIBLE = 12;
export const RADIUS = 120;
export const TICK_MS = 100;

// The last pose byte retains the legacy bike bit. Bits 1–3 select a skin,
// bit 4 indicates a seated pose, bit 5 indicates swimming, bit 6 indicates pond ice skating,
// and bit 7 is the high reaction bit. The low reaction bit is bit 0 of the phase byte (offset 7),
// so a reaction is a 2-bit code: 0 none, 1 bike bell, 2 wave, 3 cheers. Phase keeps 128 steps.
export const BIKE_BIT = 1;
export const SEATED_BIT = 16;
export const SWIM_BIT = 32;
export const ICE_BIT = 64;
export const SKATE_BITS = BIKE_BIT | ICE_BIT;
export const SNOW_BITS = BIKE_BIT | SWIM_BIT;
export const SNOW_BOARD_BITS = BIKE_BIT | SWIM_BIT | ICE_BIT;
export const PARACHUTE_BITS = SWIM_BIT | ICE_BIT;
export const SKIN_IDS = /** @type {const} */ (['sam', 'minuteman', 'makar', 'cady', 'football', 'basketball']);
export const skinIndex = flags => (flags >> 1) & 7;
export const REACTION_HI_BIT = 128;
export const REACTION_LO_BIT = 1;
export const REACTIONS = /** @type {const} */ (['', 'bell', 'wave', 'cheers']);
export const REACTION_MS = 1500;
export const validAppearance = flags => (flags & ~(31 | SWIM_BIT | ICE_BIT | REACTION_HI_BIT)) === 0 && skinIndex(flags) < SKIN_IDS.length;
/** @param {number} flags @param {number} phase */
export const reactionCode = (flags, phase) => ((flags & REACTION_HI_BIT) ? 2 : 0) | (phase & REACTION_LO_BIT);
/** @param {number} code @returns {[number, number]} [flagsBits, phaseBits] */
export const encodeReaction = code => [code & 2 ? REACTION_HI_BIT : 0, code & 1];

export const APPEARANCE_ACK = 'appearance-v1';
/** Sent instead of APPEARANCE_ACK by servers that accept the reaction bits. */
export const REACTIONS_ACK = 'appearance-v2';

// Sports frames have distinct lengths from both a pose and a pose batch.
export const SPORTS_OPCODE = 0x02;
export const SPORTS_ACK = 'sports-v1:';
export const SPORT_ACTION_BYTES = 8;
export const SPORT_STATE_BYTES = 19;
export const SPORTS_TICK_MS = 50;
export const NO_SPORT_OWNER = 255;
export const FOOTBALL = 0;
export const PUCK = 1;
export const CLAIM_SPORT = 0;
export const LAUNCH_SPORT = 1;
export const QB_PASS = 2;
export const SPORT_HOME = 0;
export const SPORT_HELD = 1;
export const SPORT_MOVING = 2;
export const SPORT_LOOSE = 3;
export const SPORT_GOAL = 1;
export const SPORT_TOUCHDOWN = 2;
export const SPORT_QB_CATCH = 3;
export const SPORT_ZONES = [
  { x: -765.5, z: 1256.1, radius: 160 },
  { x: 19, z: -110.4, radius: 150 },
];
export const POND_GOALS = /** @type {const} */ ([[-10, -115, 1], [36, -115, -1]]);

/** @param {{x: number, z: number}} pos @param {number} kind */
export function inSportZone(pos, kind) {
  const zone = SPORT_ZONES[kind];
  return Boolean(zone && (pos.x - zone.x) ** 2 + (pos.z - zone.z) ** 2 <= zone.radius ** 2);
}

/** @param {number} kind @param {number} action @param {number} seq @param {number} yaw @param {number} charge */
export function encodeSportAction(kind, action, seq, yaw = 0, charge = 0) {
  const view = new DataView(new ArrayBuffer(SPORT_ACTION_BYTES));
  view.setUint8(0, SPORTS_OPCODE);
  view.setUint8(1, kind);
  view.setUint8(2, action);
  view.setUint8(3, Math.round(Math.max(0, Math.min(1, charge)) * 255));
  view.setUint16(4, Math.round(yaw * 65536 / (Math.PI * 2)) & 65535, true);
  view.setUint16(6, seq, true);
  return view.buffer;
}

/** @param {DataView} view */
export function decodeSportAction(view) {
  if (view.byteLength !== SPORT_ACTION_BYTES || view.getUint8(0) !== SPORTS_OPCODE) return;
  const kind = view.getUint8(1), action = view.getUint8(2);
  if (kind > PUCK || action > QB_PASS || (action === QB_PASS && kind !== FOOTBALL)) return;
  return { kind, action, charge: view.getUint8(3) / 255,
    yaw: view.getUint16(4, true) * Math.PI * 2 / 65536, seq: view.getUint16(6, true) };
}

/** @typedef {{ phase: number, owner: number, seq: number, event: number, x: number, y: number, z: number, vx: number, vy: number, vz: number }} SportState */
/** @param {number} kind @param {SportState} state */
export function encodeSportState(kind, state) {
  const view = new DataView(new ArrayBuffer(SPORT_STATE_BYTES));
  view.setUint8(0, SPORTS_OPCODE);
  view.setUint8(1, kind);
  view.setUint8(2, state.phase);
  view.setUint8(3, state.owner);
  [state.x, state.y, state.z, state.vx, state.vy, state.vz].forEach((value, i) => {
    view.setInt16(4 + i * 2, Math.max(-32768, Math.min(32767, Math.round(value * 10))), true);
  });
  view.setUint16(16, state.seq, true);
  view.setUint8(18, state.event);
  return view.buffer;
}

/** @param {DataView} view */
export function decodeSportState(view) {
  if (view.byteLength !== SPORT_STATE_BYTES || view.getUint8(0) !== SPORTS_OPCODE ||
      view.getUint8(1) > PUCK || view.getUint8(2) > SPORT_LOOSE) return;
  return {
    kind: view.getUint8(1), phase: view.getUint8(2), owner: view.getUint8(3),
    x: view.getInt16(4, true) / 10, y: view.getInt16(6, true) / 10, z: view.getInt16(8, true) / 10,
    vx: view.getInt16(10, true) / 10, vy: view.getInt16(12, true) / 10, vz: view.getInt16(14, true) / 10,
    seq: view.getUint16(16, true), event: view.getUint8(18),
  };
}
