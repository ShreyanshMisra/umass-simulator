import type { DiscoveryZone } from './geodata';
import { ringDistance } from './terrain-sampler';

/** Footprints and the pond are collision obstacles. Their adjoining sidewalk or
 * shore counts as a visit while the map retains the original surveyed outline. */
export function createDiscoveryTracker(zones: readonly DiscoveryZone[]) {
  const discovered = new Set<string>();
  const regions = zones.flatMap(zone => {
    const area = zone.kind === 'residential' || zone.kind === 'downtown';
    const margin = area ? 0 : zone.id === 'campus-pond' ? 16 : zone.kind === 'venue' ? 6 : 10;
    return [zone.polygon, ...(zone.additionalPolygons ?? [])].map(rings => {
      const outer = rings[0]!;
      const xs = outer.map(p => p[0]), zs = outer.map(p => p[1]);
      return { zone, rings, area, margin, minX: Math.min(...xs) - margin, maxX: Math.max(...xs) + margin,
        minZ: Math.min(...zs) - margin, maxZ: Math.max(...zs) + margin };
    });
  });
  let lastX = NaN, lastZ = NaN, current: DiscoveryZone | undefined;
  function update(x: number, z: number): DiscoveryZone | undefined {
    if (lastX === x && lastZ === z) return;
    lastX = x; lastZ = z;
    let best: DiscoveryZone | undefined, bestPriority = -1, bestDistance = -Infinity;
    for (const r of regions) {
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const rings = r.rings;
      let distance = ringDistance(x, z, rings[0]!);
      for (let i = 1; i < rings.length; i++) distance = Math.min(distance, -ringDistance(x, z, rings[i]!));
      if (distance < -r.margin) continue;
      // Discover both the district and its attraction, but show only the most
      // specific banner. Nearest frontage wins between neighbouring shops.
      if (r.area) discovered.add(r.zone.id);
      const priority = r.area ? 0 : 1;
      if (priority > bestPriority || priority === bestPriority && distance > bestDistance) {
        best = r.zone; bestPriority = priority; bestDistance = distance;
      }
    }
    if (best) discovered.add(best.id);
    if (current === best) return;
    current = best;
    return current;
  }
  return { update, discovered };
}
