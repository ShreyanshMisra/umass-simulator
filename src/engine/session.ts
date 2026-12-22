import { TIME_ORDER, type TimeOfDay } from './horizon-fog';

const PLACE_KEY = 'umass-last-place', TIME_KEY = 'umass-time', MUTE_KEY = 'umass-muted';

/** A fixed light, or whatever it is in Amherst right now. */
export type TimeChoice = TimeOfDay | 'amherst';
export const TIME_CHOICES: readonly TimeChoice[] = [...TIME_ORDER, 'amherst'];

export interface SavedPlace { id: string; x: number; z: number; heading: number }

function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Private windows simply start fresh next time. */ }
}

export function loadPlace(): SavedPlace | undefined {
  try {
    const { id, x, z, heading } = JSON.parse(read(PLACE_KEY) ?? 'null') ?? {};
    if (typeof id === 'string' && [x, z, heading].every(Number.isFinite)) return { id, x, z, heading };
  } catch { /* A damaged entry is the same as none. */ }
  return undefined;
}
export function savePlace({ id, x, z, heading }: SavedPlace) {
  const round = (value: number) => Math.round(value * 100) / 100;
  write(PLACE_KEY, JSON.stringify({ id, x: round(x), z: round(z), heading: round(heading) }));
}
export const loadTimeChoice = () => TIME_CHOICES.find(choice => choice === read(TIME_KEY));
export const saveTimeChoice = (choice: TimeChoice) => write(TIME_KEY, choice);
export const loadMuted = () => read(MUTE_KEY) === '1';
export const saveMuted = (muted: boolean) => write(MUTE_KEY, muted ? '1' : '0');
