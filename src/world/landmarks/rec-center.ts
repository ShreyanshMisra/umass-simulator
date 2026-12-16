import type { LandmarkBuilder, Paint } from './kit';
import { clipRing, groundRange, ringCentre, samplePoints, scaleRing } from './kit';

/**
 * Recreation Center — muted warm tan-brown brick athletic anchor paired with
 * a sweeping curved curtain-glass east prow, silver-grey sloped wingspan roof,
 * horizontal sunshade louvers with vertical mullions, and glazed ground corner lobby.
 */

const ROOF: Paint = { surface: 'metalRoof', color: 0xadb3ba };
const FASCIA: Paint = { surface: 'metalRoof', color: 0xc1c6cc };
const BRICK: Paint = { surface: 'brick', color: 0xe6c1b0 };
const GLASS: Paint = { surface: 'curtain', color: 0x2c4252 };
const LOUVER: Paint = { surface: 'metalRoof', color: 0xb7bdc4 };
const PLINTH: Paint = { surface: 'concrete', color: 0xa9a59c };
const CANOPY: Paint = { surface: 'metalRoof', color: 0x4b5158 };

const build: LandmarkBuilder = (kit, site) => {
  const ring = site.footprints['way/147156712']!.polygon[0]!;
  const { min } = groundRange(site.ground, samplePoints(ring, 5));
  const floor = Math.min(0, site.ground(0, 0));
  const footing = min - 1.5;
  const brickTop = floor + 15.0;
  const center = ringCentre(ring);

  // Main brick body + muted metallic parapet coping.
  kit.prism([ring], footing, floor + 0.65, PLINTH, { top: ROOF });
  kit.prism([ring], floor + 0.65, brickTop, BRICK, { top: ROOF });
  kit.prism([scaleRing(ring, 1.005, center)], brickTop - 0.3, brickTop + 0.15, PLINTH, { top: ROOF });
  kit.solidRing(ring);

  // Curved glass prow overhanging the ground brick drum (expanded slightly past ring to prevent z-fighting)
  // + horizontal silver sunshade spandrel fins & vertical steel mullions around ring center.
  const drum = clipRing(ring, -1, 0, -31);
  if (drum.length >= 3) {
    const drumGlass = scaleRing(drum, 1.012, center);
    const drumFins = scaleRing(drum, 1.024, center);
    kit.prism([drumGlass], floor + 5.8, floor + 14.5, GLASS, { top: ROOF });
    for (const y of [floor + 5.65, floor + 8.65, floor + 11.65, floor + 14.45]) {
      kit.prism([drumFins], y - 0.18, y + 0.18, FASCIA, { top: ROOF });
    }
    for (let i = 0; i < drumFins.length; i++) {
      const [px, pz] = drumFins[i]!;
      if (px > -32) continue;
      kit.box([px - 0.12, floor + 5.7, pz - 0.12], [px + 0.12, floor + 14.55, pz + 0.12], LOUVER);
    }
  }
  // Glazed ground-floor multi-purpose corner window bay under the curved prow.
  kit.box([-44.95, floor + 0.65, 2.0], [-42.2, floor + 4.3, 12.5], GLASS);
  for (const z of [2.2, 5.6, 9.0, 12.3]) {
    kit.box([-45.05, floor + 0.65, z - 0.12], [-44.65, floor + 4.35, z + 0.12], LOUVER);
  }

  // Sweeping left/south curtain-glass fitness mezzanine + exterior vertical mullions & louvers.
  kit.box([-21, floor + 4.5, -28.65], [19, floor + 13.6, -24.4], GLASS, { top: FASCIA });
  for (const y of [floor + 4.45, floor + 7.45, floor + 10.45, floor + 13.55]) {
    kit.box([-21.4, y - 0.18, -29.2], [19.4, y + 0.16, -27.8], FASCIA);
  }
  for (let x = -21; x <= 19; x += 4.0) {
    kit.box([x - 0.16, floor + 4.5, -28.8], [x + 0.16, floor + 13.7, -28.2], LOUVER);
    kit.box([x - 0.35, footing, -28.8], [x + 0.35, floor + 4.5, -27.9], PLINTH);
  }

  // Opposite (+Z) window bay for all-around completeness.
  kit.box([-18, floor + 6.0, 25.15], [24, floor + 12.4, 25.8], GLASS, { top: FASCIA });
  for (const y of [floor + 6.0, floor + 9.2, floor + 12.4]) {
    kit.box([-18.4, y - 0.15, 25.2], [24.4, y + 0.15, 26.0], FASCIA);
  }

  // Sweeping sloped silver-grey athletic wing roofs above the main brick box.
  const deckA = floor + 15.0;
  kit.roof({ x0: -25.0, x1: 35.0, z0: -24.0, z1: 24.0, along: 'x', eave: deckA, ridge: deckA + 3.6, ends: ['gable', 'gable'], surface: 'metalRoof', color: 0xadb3ba, gableWall: LOUVER });
  kit.roof({ x0: -41.5, x1: -10.0, z0: -18.5, z1: 18.5, along: 'z', eave: floor + 14.8, ridge: floor + 17.8, ends: ['gable', 'gable'], surface: 'metalRoof', color: 0xadb3ba, gableWall: LOUVER });

  // Clean east main entrance canopy & glazed vestibule at ENTRANCES [42, 0.5] (100% walkable).
  kit.box([41.4, floor + 0.5, -3.5], [42.3, floor + 4.2, 4.5], GLASS);
  kit.box([41.8, floor + 3.85, -4.6], [44.8, floor + 4.3, 5.6], CANOPY);
  for (const z of [-4.1, 5.1]) {
    kit.box([44.0, footing, z - 0.18], [44.4, floor + 3.85, z + 0.18], LOUVER);
  }
  kit.decal('door', [42.15, floor + 1.4, 0.5], [1, 0, 0], 3.8, 2.7);
  kit.decal('recCenterSign', [44.85, floor + 4.08, 0.5], [1, 0, 0], 9.2, 0.72);
};

export default build;
