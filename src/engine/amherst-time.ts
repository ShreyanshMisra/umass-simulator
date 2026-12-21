import type { TimeOfDay } from './horizon-fog';

const RADIANS = Math.PI / 180, LATITUDE = 42.39 * RADIANS, LONGITUDE = -72.53;

/** Degrees the sun stands above the horizon in Amherst, good to about half a degree. */
export function sunHeight(date: Date): number {
  const days = date.getTime() / 86_400_000 - 10_957.5;
  const mean = (357.529 + 0.98560028 * days) * RADIANS;
  const longitude = (280.459 + 0.98564736 * days + 1.915 * Math.sin(mean) + 0.02 * Math.sin(2 * mean)) * RADIANS;
  const tilt = (23.439 - 0.00000036 * days) * RADIANS;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude));
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude));
  const sidereal = (280.46062 + 360.98564737 * days + LONGITUDE) * RADIANS;
  return Math.asin(Math.sin(LATITUDE) * Math.sin(declination) +
    Math.cos(LATITUDE) * Math.cos(declination) * Math.cos(sidereal - ascension)) / RADIANS;
}

/** The game's light that matches the sky over Amherst right now. */
export function amherstTimeOfDay(date = new Date()): TimeOfDay {
  const height = sunHeight(date);
  return height > 7 ? 'golden' : height > -5 ? 'sunset' : 'night';
}
