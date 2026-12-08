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
const decks = Object.values(OVERLOOKS).map(deck => ({
  ...deck,
  y: terrainHeight(deck.x, deck.z) + deck.heightAboveTerrain,
}));

// Raised skate/snow zones where aerials & scaffolding towers exceed the standard +12m band.
const VERTICAL_PARK_ZONES = [
  // Northeast DIY Skate Club Mini-Ramp & air (~6m max above terrain)
  { xMin: 135, xMax: 162, zMin: -706, zMax: -678, maxAboveGround: 8 },
  // Southwest Beach Rail Jam scaffolding tower + big air kicker (~15m max above terrain)
  { xMin: -302, xMax: -275, zMin: 600, zMax: 678, maxAboveGround: 17 },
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
  return decks.some(deck =>
    y >= deck.y - 2 && y <= deck.y + 5 &&
    ((x - deck.x) ** 2 + (z - deck.z) ** 2 <= (deck.radius + poseRounding) ** 2 ||
      // The Du Bois arrival can be sent before the controller clamps it to the deck.
      (x - deck.arrivalX) ** 2 + (z - deck.arrivalZ) ** 2 <= poseRounding ** 2));
}
