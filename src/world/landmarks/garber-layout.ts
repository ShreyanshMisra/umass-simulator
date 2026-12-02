// Metres in the pitch frame, with +X toward the east sideline and +Z south.
export const garberStand = { west: -41, east: -32, north: -29, south: 29 };
export const garberFence = [
  [-42,-59, 33,-59], [33,-59, 33,-3], [33,3, 33,59],
  [33,59, -42,59], [-42,59, -42,-59],
] as const;
