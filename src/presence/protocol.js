// One-byte connection slot on downlink only. Little-endian decimetres and byte angles.
export const POSE_BYTES = 9;
export const RECORD_BYTES = 1 + POSE_BYTES;
export const MAX_VISIBLE = 12;
export const RADIUS = 120;
export const TICK_MS = 80;
