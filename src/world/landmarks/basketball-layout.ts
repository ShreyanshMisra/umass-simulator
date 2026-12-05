export const COURT_ID = 'southwest-basketball-court';
export const COURT_HALF_WIDTH = 8.8;
export const COURT_HALF_LENGTH = 29.5;
export const BASKETBALL_RACK = [7.9, 9] as const;
export const RIM_HEIGHT = 3.05;
export const RIM_RADIUS = 0.23;
export const THREE_POINT_DISTANCE = 6.75;

export const COURT_CENTERS = [-14.2, 14.2];
export const COURT_HOOPS = COURT_CENTERS.flatMap(center => [-1, 1].map(direction => {
  const boardZ = center + direction * 12.5;
  return { direction, boardZ, rimZ: boardZ - direction * 0.33 };
}));

export function basketballDeck(ground: (x: number, z: number) => number) {
  return Math.max(ground(-8, -28), ground(8, 28), ground(0, 0)) + 0.08;
}
