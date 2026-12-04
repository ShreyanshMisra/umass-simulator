// One-byte connection slot on downlink only. Little-endian decimetres and byte angles.
export const POSE_BYTES = 9;
export const RECORD_BYTES = 1 + POSE_BYTES;
export const MAX_VISIBLE = 12;
export const RADIUS = 120;
export const TICK_MS = 80;

// The last pose byte retains the legacy bike bit. Bits 1–3 select a skin,
// bit 4 indicates a seated pose, bit 5 indicates swimming, bit 6 indicates pond ice skating,
// and bit 7 is reserved.
export const BIKE_BIT = 1;
export const SEATED_BIT = 16;
export const SWIM_BIT = 32;
export const ICE_BIT = 64;
export const SKIN_IDS = /** @type {const} */ (['sam', 'minuteman', 'makar', 'cady', 'football']);
export const skinIndex = flags => (flags >> 1) & 7;
export const validAppearance = flags => (flags & ~(31 | SWIM_BIT | ICE_BIT)) === 0 && skinIndex(flags) < SKIN_IDS.length;

export const APPEARANCE_ACK = 'appearance-v1';
