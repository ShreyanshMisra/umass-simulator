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
export const SKIN_IDS = /** @type {const} */ (['sam', 'minuteman', 'makar', 'cady', 'football']);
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
