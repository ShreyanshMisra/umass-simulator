import type { LandmarkAnchor, LandmarkFootprint, Point } from '../src/world/geodata';
import { RAIL_JAM_COURSE } from '../src/player/rail-jam-course';
import { SKATE_PARK_TRAVEL } from '../src/world/skate-spots';

// Authored venues are absent from OSM. Their footprints reserve clear ground.
function site(id: string, name: string, [x, z]: Point, rotY: number, height: number,
  [west, north, east, south]: [number, number, number, number]) {
  const sourceId = 'custom/' + id;
  const anchor: LandmarkAnchor = { id, name, x, z, rotY, sourceId, footprintIds: [sourceId] };
  const footprint: LandmarkFootprint & { name: string } = {
    id: sourceId, name, height,
    polygon: [[[west, north], [east, north], [east, south], [west, south]]],
  };
  return { anchor, footprint };
}

const { anchorX, anchorZ, yaw } = RAIL_JAM_COURSE;
export const openAirSites = [
  site('umass-skate-park', 'UMass Skate Park', SKATE_PARK_TRAVEL, 0, 2.2, [130.8, -699, 150.8, -673]),
  site('southwest-rail-jam', 'Southwest Rail Jam', [anchorX, anchorZ], yaw, 1, [-389.5, 633, -324.6, 663]),
];
