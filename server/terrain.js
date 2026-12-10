import { readFileSync } from 'node:fs';
import { OVERLOOKS } from '../src/world/overlooks.js';

const readWorld = file => readFileSync(new URL(`../public/world/${file}`, import.meta.url));
const heightmap = readWorld('heightmap.bin');
const { xMin, zMin, width, height, stepX, stepZ } = JSON.parse(readWorld('heightmap.json'));
const xMax = xMin + (width - 1) * stepX;
const zMax = zMin + (height - 1) * stepZ;
const lerp = (a, b, t) => a + (b - a) * t;

export function terrainHeight(x, z) {
  const gx = Math.max(0, Math.min(width - 1, (x - xMin) / stepX));
  const gz = Math.max(0, Math.min(height - 1, (z - zMin) / stepZ));
  const col = Math.min(width - 2, Math.floor(gx));
  const row = Math.min(height - 2, Math.floor(gz));
  const offset = (row * width + col) * 4;
  const a = lerp(heightmap.readFloatLE(offset), heightmap.readFloatLE(offset + 4), gx - col);
  const b = lerp(heightmap.readFloatLE(offset + 4 * width), heightmap.readFloatLE(offset + 4 * width + 4), gx - col);
  return lerp(a, b, gz - row);
}

// Poses are rounded to decimetres, including at the edge of a deck.
const poseRounding = 0.1;
const ducksSource = OVERLOOKS['du-bois-overlook'];
const duBoisTopY = terrainHeight(ducksSource.x, ducksSource.z) + ducksSource.heightAboveTerrain;
const decks = Object.values(OVERLOOKS).map(deck => ({
  ...deck,
  y: terrainHeight(deck.x, deck.z) + deck.heightAboveTerrain,
}));

// Raised play volumes where riders legitimately exceed the standard +12 m band.
// Southwest Beach UMass Rail Jam: 9.2 m scaffold drop-in + big-air apex over the gap.
// Must cover RAIL_JAM_BOUNDS from src/player/rail-jam-course.ts (checked in presence tests).
export const VERTICAL_PARK_ZONES = [
  { id: 'southwest-rail-jam', xMin: -392, xMax: -321, zMin: 633, zMax: 663, maxAboveGround: 24 },
];

export function isValidPose(x, y, z) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
  if (x < xMin || x > xMax || z < zMin || z > zMax) return false;

  const ground = terrainHeight(x, z);
  // Allow jumps, buses, and local differences between raw terrain and walkable surfaces.
  if (y >= ground - 8 && y <= ground + 12) return true;
  if (VERTICAL_PARK_ZONES.some(zBox => x >= zBox.xMin && x <= zBox.xMax && z >= zBox.zMin && z <= zBox.zMax && y >= ground - 8 && y <= ground + zBox.maxAboveGround)) {
    return true;
  }
  const distToDuBois = Math.hypot(x - ducksSource.x, z - ducksSource.z);
  if (distToDuBois <= 560 && y >= ground - 8 && y <= Math.max(ground + 12, duBoisTopY - distToDuBois * 0.14 + 5)) {
    return true;
  }
  return decks.some(deck =>
    y >= deck.y - 2 && y <= deck.y + 5 &&
    ((x - deck.x) ** 2 + (z - deck.z) ** 2 <= (deck.radius + poseRounding) ** 2 ||
      // The Du Bois arrival can be sent before the controller clamps it to the deck.
      (x - deck.arrivalX) ** 2 + (z - deck.arrivalZ) ** 2 <= poseRounding ** 2));
}
