import type { Point } from './geodata';
import { railJamToWorld } from '../player/rail-jam-course';

/** Map pin anchors for the skate & snow spots that get their own fast-travel labels. */
export const SKATE_PARK_TRAVEL: Point = [140, -686];
export const RAIL_JAM_TRAVEL: Point = railJamToWorld(0, 4);

/**
 * Where fast travel drops the player for each spot, and what the camera looks at:
 * the skate park is framed from the walkway (bike rack in the foreground, as in the
 * Northeast arrival); the Rail Jam from the finish corral up through the arch.
 */
export const SPOT_ARRIVALS: Record<string, { arrival: Point; look: Point }> = {
  'umass-skate-park': { arrival: [126.8, -688.6], look: [141, -686] },
  'amherst-rotary': { arrival: [607.5, 791.6], look: [607.5, 782] },
  'southwest-basketball-court': { arrival: [-314, 640], look: [-314, 656] },
  'southwest-rail-jam': { arrival: railJamToWorld(4.2, 34.4), look: railJamToWorld(0, -10) },
};
