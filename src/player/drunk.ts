/**
 * Drunk curve (roadmap Task 4.3). Pure functions, no DOM or Three.js, so the
 * thresholds can be unit tested. `level` is a percentage from 0 to 100.
 */

export const BEER_MIN = 14;
export const BEER_MAX = 18;
export const DECAY_PER_SECOND = 0.6;
export const BLACKOUT_LEVEL = 100;

export type DrunkTier = 'sober' | 'tipsy' | 'buzzed' | 'drunk' | 'sloppy' | 'blackout';

/** One beer adds 14 to 18 points, capped at the blackout level. */
export function drinkBeer(level: number, random: () => number = Math.random): number {
  return Math.min(BLACKOUT_LEVEL, level + BEER_MIN + (BEER_MAX - BEER_MIN) * random());
}

/** Slow recovery of 0.6 points a second. */
export function soberUp(level: number, seconds: number): number {
  return Math.max(0, level - DECAY_PER_SECOND * seconds);
}

export function drunkTier(level: number): DrunkTier {
  if (level >= BLACKOUT_LEVEL) return 'blackout';
  if (level >= 80) return 'sloppy';
  if (level >= 65) return 'drunk';
  if (level >= 35) return 'buzzed';
  return level > 0 ? 'tipsy' : 'sober';
}

export interface DrunkEffects {
  /** Camera roll sway amplitude, radians. */
  roll: number;
  /** Bike steering drift, added to the steer input (full lock is 0.5). */
  drift: number;
  /** Walking stride wobble, sideways metres per second. */
  wobble: number;
  /** Input smoothing time constant, seconds. */
  lag: number;
  /** Warm vignette opacity, 0 to 1. */
  vignette: number;
  /** Double-vision chromatic split, 0 to 1 (for the post-processing pass). */
  chroma: number;
  /** Screen blur, 0 to 1 (for the post-processing pass). */
  blur: number;
  /** Wavy UV distortion, 0 to 1 (for the post-processing pass). */
  wave: number;
}

/** 0 below `from`, 1 above `to`, linear between, so tiers blend instead of popping. */
function ramp(level: number, from: number, to: number) {
  return Math.min(1, Math.max(0, (level - from) / (to - from)));
}

/**
 * Effect strengths for a level:
 * 0–35 roll sway; 35–65 adds steering drift, stride wobble and vignette;
 * 65–80 adds input lag and chromatic split; 80–100 adds blur, wave and heavy slop.
 */
export function drunkEffects(level: number): DrunkEffects {
  return {
    roll: 0.014 * ramp(level, 0, 35) + 0.018 * ramp(level, 35, 80) + 0.03 * ramp(level, 80, 100),
    drift: 0.09 * ramp(level, 35, 65) + 0.05 * ramp(level, 65, 80) + 0.16 * ramp(level, 80, 100),
    wobble: 0.45 * ramp(level, 35, 65) + 0.25 * ramp(level, 65, 80) + 0.7 * ramp(level, 80, 100),
    lag: 0.04 * ramp(level, 35, 65) + 0.18 * ramp(level, 65, 80) + 0.3 * ramp(level, 80, 100),
    vignette: 0.45 * ramp(level, 35, 65) + 0.25 * ramp(level, 65, 100),
    chroma: 0.45 * ramp(level, 65, 80) + 0.55 * ramp(level, 80, 100),
    blur: ramp(level, 80, 100),
    wave: ramp(level, 80, 100),
  };
}
