export const SEASON_LABELS = { fall: 'Peak Fall', winter: 'Winter Snow' } as const;
export type Season = keyof typeof SEASON_LABELS;
const STORAGE_KEY = 'umass-season';

export function loadSeason(): Season {
  try { return localStorage.getItem(STORAGE_KEY) === 'winter' ? 'winter' : 'fall'; }
  catch { return 'fall'; }
}

export function saveSeason(season: Season) {
  try { localStorage.setItem(STORAGE_KEY, season); }
  catch { /* The current session still uses the selected season. */ }
}
