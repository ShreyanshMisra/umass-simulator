import { groundRange, ringArea, samplePoints, type LandmarkBuilder, type Paint } from './kit';

/**
 * Amherst Cinema (28 Amity St): cream-tan stucco main auditorium box flanked by
 * the taller red-brick entrance tower with slate pyramid cap, twin white
 * backlit "amherst cinema" sign panels, 4-column white flat porte-cochere
 * canopy, arched aluminum street entrance awning, and the iconic brick-and-glass-block
 * corner marquee pylon facing Amity Street.
 */

const STUCCO: Paint = { surface: 'concrete', color: 0xe3d8c2 };
const BRICK: Paint = { surface: 'terracottaBrick', color: 0xe4c2b5 };
const SLATE: Paint = { surface: 'slate', color: 0x5c626a };
const WHITE: Paint = { surface: 'plain', color: 0xf4f2eb };
const STORE: Paint = { surface: 'storefront', color: 0x5b6b76 };
const CHARCOAL: Paint = { surface: 'zincPanel', color: 0x3b4046 };

const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/217242982']!.polygon[0]!;
  const terrain = groundRange(site.ground, samplePoints(ring, 4));
  const floor = terrain.max;
  const footing = terrain.min - 1.2;

  // Main pale-tan auditorium mass (`h ~ 9m`) with parapet trim.
  const mainTop = floor + 8.6;
  kit.prism([ring], footing, mainTop, STUCCO, { top: SLATE });

  // Locate the northernmost edge facing Amity Street (where x is most east in rotated frame -> find min world-Z or inspect ring edge near [-40..-25, -8..+8]).
  // In way/217242982 local frame (rot ~ 1.594), +X runs north/west or look for edge facing -X/+X longest/narrowest front.
  const xs = ring.map(p => p[0]);
  const cx = (Math.min(...xs) + Math.max(...xs)) * 0.5;
  // Wait: rotY = 1.594 (~91 deg): world (dx, dz) = (lz, -lx), so world north (-Z) is +X in local coords!
  const frontX = Math.max(...xs);
  const frontZ = ring.filter(p => p[0] > frontX - 6).reduce((s, p) => s + p[1], 0) / Math.max(1, ring.filter(p => p[0] > frontX - 6).length);

  // Red-brick northeast lobby entrance tower + slate pyramid cap (photo 01)
  const tx0 = frontX - 7.5, tx1 = frontX + 0.3, tz0 = frontZ - 4.2, tz1 = frontZ + 4.2;
  const towerTop = floor + 12.2;
  kit.box([tx0, footing, tz0], [tx1, towerTop, tz1], BRICK, { top: WHITE });
  kit.box([tx0 - 0.35, towerTop, tz0 - 0.35], [tx1 + 0.35, towerTop + 0.45, tz1 + 0.35], WHITE, { skip: [] });
  kit.pyramid((tx0 + tx1) * 0.5, (tz0 + tz1) * 0.5, tx1 - tx0 + 0.5, tz1 - tz0 + 0.5, towerTop + 0.45, towerTop + 2.4, SLATE);
  kit.decal('cinemaSign', [tx1 + 0.04, floor + 9.2, (tz0 + tz1) * 0.5], [1, 0, 0], 5.6, 2.2);
  kit.decal('cinemaSign', [(tx0 + tx1) * 0.5, floor + 9.2, tz1 + 0.04], [0, 0, 1], 5.6, 2.2);

  // Storefront glazing + 4-column white cantilevered entrance porte-cochere (photo 01 left)
  kit.wall(tx1 + 0.05, tz1, tx1 + 0.05, tz0, floor + 0.2, floor + 3.6, { ...STORE, fit: [3, 1] });
  const cX = tx1 + 4.6;
  kit.box([tx1 - 0.2, floor + 3.7, tz0 - 1.2], [cX, floor + 4.3, tz1 + 1.2], WHITE, { skip: [] });
  for (const pz of [tz0 - 0.7, tz0 + 1.6, tz1 - 1.6, tz1 + 0.7]) {
    kit.box([cX - 0.6, footing, pz - 0.22], [cX - 0.16, floor + 3.7, pz + 0.22], WHITE);
  }

  // Street-corner brick + glass-block + white-backlit "AMHERST CINEMA" marquee pylon (photo 02 foreground)
  const px = frontX + 6.4, pz = frontZ - 2.5;
  const pg = site.ground(px, pz);
  kit.box([px - 0.45, pg - 0.6, pz - 2.3], [px + 0.45, pg + 3.6, pz + 2.3], STUCCO, { top: CHARCOAL });
  kit.box([px - 0.5, pg + 3.6, pz - 2.4], [px + 0.5, pg + 5.2, pz + 2.4], CHARCOAL, { skip: [] });
  kit.decal('cinemaSign', [px + 0.52, pg + 4.4, pz], [1, 0, 0], 4.4, 1.3, { glow: 0.45 });
  kit.decal('cinemaSign', [px - 0.52, pg + 4.4, pz], [-1, 0, 0], 4.4, 1.3, { glow: 0.45 });

  void ringArea;
  void cx;
};

export default build;
