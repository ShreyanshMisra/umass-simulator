import { groundRange, samplePoints, type LandmarkBuilder, type Paint } from './kit';

/**
 * Amherst Cinema (28 Amity St): clean single-volume muted red-brown brick box
 * with crisp horizontal dark/stone parapet coping, a tall dark central vertical
 * glass facade bay facing Amity Street, and a slim projecting theater marquee.
 *
 * Local frame: rotY = 1.594 (~91 deg), so +X faces Amity Street (world north).
 */

const BRICK: Paint = { surface: 'terracottaBrick', color: 0xd6a596 };
const SLATE: Paint = { surface: 'slate', color: 0x4c5058 };
const STONE: Paint = { surface: 'concrete', color: 0xd5cec2 };
const GLASS: Paint = { surface: 'curtain', color: 0x455866 };
const CHARCOAL: Paint = { surface: 'zincPanel', color: 0x2e3339 };

const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/217242982']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(ring, 4));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  // Clean single-volume muted red-brown brick box (~9.2m) with parapet trim
  const mainTop = floor + 9.0;
  kit.prism([ring], footing, mainTop, BRICK, { top: SLATE });
  kit.prism([ring], mainTop, mainTop + 0.42, CHARCOAL, { top: SLATE });

  // Locate the Amity Street frontage (+X face in local frame)
  const xs = ring.map(p => p[0]);
  const frontX = Math.max(...xs);
  const frontPts = ring.filter(p => p[0] > frontX - 6);
  const frontZ = frontPts.reduce((s, p) => s + p[1], 0) / Math.max(1, frontPts.length);

  // Subtle stone base plinth along the Amity St front
  const bz0 = frontZ - 7.0, bz1 = frontZ + 7.0;
  kit.box([frontX - 0.5, footing, bz0], [frontX + 0.08, floor + 0.65, bz1], STONE);

  // Tall dark central vertical glass facade bay (y = floor+0.3 .. floor+8.4)
  const gz0 = frontZ - 4.0, gz1 = frontZ + 4.0;
  kit.box([frontX - 0.3, floor + 0.3, gz0 - 0.25], [frontX + 0.16, floor + 8.6, gz0], CHARCOAL);
  kit.box([frontX - 0.3, floor + 0.3, gz1], [frontX + 0.16, floor + 8.6, gz1 + 0.25], CHARCOAL);
  kit.box([frontX - 0.3, floor + 8.35, gz0 - 0.25], [frontX + 0.16, floor + 8.65, gz1 + 0.25], CHARCOAL);
  kit.wall(frontX + 0.12, gz1, frontX + 0.12, gz0, floor + 0.3, floor + 8.35, { ...GLASS, fit: [3, 3] });
  // Vertical mullions on the central glass bay
  for (const mz of [frontZ - 1.4, frontZ + 1.4]) {
    kit.box([frontX + 0.06, floor + 0.3, mz - 0.08], [frontX + 0.18, floor + 8.35, mz + 0.08], CHARCOAL);
  }

  // Slim projecting horizontal marquee canopy + scaled AMHERST CINEMA signs
  kit.box([frontX - 0.1, floor + 3.45, gz0 - 0.6], [frontX + 1.75, floor + 4.35, gz1 + 0.6], CHARCOAL, { skip: [] });
  kit.decal('cinemaSign', [frontX + 1.78, floor + 3.9, frontZ], [1, 0, 0], 5.6, 0.85, { glow: 0.4 });
  kit.decal('cinemaSign', [frontX + 0.85, floor + 3.9, gz0 - 0.63], [0, 0, -1], 1.7, 0.72, { glow: 0.3 });
  kit.decal('cinemaSign', [frontX + 0.85, floor + 3.9, gz1 + 0.63], [0, 0, 1], 1.7, 0.72, { glow: 0.3 });
};

export default build;
