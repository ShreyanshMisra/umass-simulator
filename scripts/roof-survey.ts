import { createHash } from 'node:crypto';
import type { BuildingFootprint } from '../src/world/geodata';

// Preserve surveyed roof heights independently of the generated world files.
// A changed outline must be measured again, even when its OSM id is unchanged.
export type RoofSurvey = Record<string, [outline: string, metres: number]>;

function outline(building: BuildingFootprint) {
  return createHash('sha256').update(JSON.stringify(building.polygon)).digest('hex').slice(0, 24);
}

export function extractSurvey(buildings: BuildingFootprint[]): RoofSurvey {
  const survey: RoofSurvey = {};
  for (const building of buildings) {
    if (building.heightSource === 'usgs-lidar-p90') survey[building.id] = [outline(building), building.height];
  }
  return survey;
}

export function applySurvey(buildings: BuildingFootprint[], survey: RoofSurvey) {
  for (const building of buildings) {
    const measurement = survey[building.id];
    if (measurement && measurement[0] === outline(building)) {
      building.heightSource = 'usgs-lidar-p90';
      building.preLidarHeight = building.height;
      building.height = measurement[1];
    } else {
      building.heightSource = 'osm-or-archetype';
    }
  }
}
