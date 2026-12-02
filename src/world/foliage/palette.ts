import { Color } from 'three';

/**
 * Peak-foliage palette for a late-October afternoon in Amherst.
 *
 * The four warm stops form one ramp, ordered from shade-deep to sunlit:
 * crimson (sugar maple and red oak at their deepest) -> burnt vermilion ->
 * pumpkin amber -> birch gold. Spruce green is held apart as the quiet
 * contrast that makes the warm canopy read. Hex values are sRGB; `Color`
 * converts them to the renderer's linear working space.
 */
export const FOLIAGE_HEX = {
  crimson: '#9e1b1b',
  vermilion: '#d94e1f',
  amber: '#e88c24',
  gold: '#f2c641',
  /** Muted blue-green, darker than any warm stop so evergreens sit back. */
  spruce: '#4a6a4e',
} as const;

/** Russet oak brown that the red oaks drift toward late in the season. */
export const OAK_RUSSET_HEX = '#7a3a1f';

export const BARK_HEX = {
  maple: '#5a4a3f',
  oak: '#4b4038',
  birch: '#e7e2d7',
  birchMark: '#3d3833',
  pine: '#4f3b2c',
} as const;

export type Species = 'sugarMaple' | 'redOak' | 'goldenBirch' | 'pine';
export const SPECIES: readonly Species[] = ['sugarMaple', 'redOak', 'goldenBirch', 'pine'];

/** Southwest quadrangle cherry blossom palette (blooming pink cultivars). */
export const CHERRY_BLOSSOM_HEX = ['#f7b2ca', '#f295b6', '#fad0df', '#ee82a9'] as const;
export const CHERRY_BARK_HEX = '#3d2824';

const RAMP = [FOLIAGE_HEX.crimson, FOLIAGE_HEX.vermilion, FOLIAGE_HEX.amber, FOLIAGE_HEX.gold].map(h => new Color(h));
const SPRUCE = new Color(FOLIAGE_HEX.spruce);
const RUSSET = new Color(OAK_RUSSET_HEX);

/** Sample the warm ramp: 0 is deep crimson, 1 is sunlit birch gold. Interpolates in linear space. */
export function sampleRamp(t: number, out = new Color()): Color {
  const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  return out.copy(RAMP[i]!).lerp(RAMP[i + 1]!, x - i);
}

/**
 * Where on the ramp each species turns. Sugar maples cover the whole fiery
 * range, red oaks stay deep and lean toward russet, birches go gold, and the
 * pines keep their green with only a slight lightness shift.
 */
export const SPECIES_RAMP: Record<Species, { from: number; to: number }> = {
  sugarMaple: { from: 0.0, to: 0.78 },
  redOak: { from: 0.0, to: 0.42 },
  goldenBirch: { from: 0.82, to: 1.0 },
  pine: { from: 0, to: 0 },
};

/**
 * A canopy colour for one tree. `random` supplies values in [0, 1), so a
 * seeded generator gives the same forest every load.
 */
export function canopyColor(species: Species, random: () => number, out = new Color()): Color {
  if (species === 'pine') return out.copy(SPRUCE).multiplyScalar(0.85 + random() * 0.3);
  const { from, to } = SPECIES_RAMP[species];
  sampleRamp(from + (to - from) * random(), out);
  if (species === 'redOak') out.lerp(RUSSET, random() * 0.45);
  // Small brightness wobble so neighbours of the same hue still separate.
  return out.multiplyScalar(0.9 + random() * 0.18);
}
