export const PASSPORT_STAMPS = [
  ['keg-stand', 'Tailgate Legend', 'Do a keg stand at the McGuirk tailgate'],
  ['shot-ski', 'Bottoms Up', 'Take the shot ski at The Rec Room'],
  ['parachute', 'Leap of Faith', 'Parachute off Du Bois 26F'],
  ['overlook', 'Top of the World', 'Visit the Du Bois 26F Overlook'],
  ['football', 'Minuteman QB', 'Throw a football at McGuirk'],
  ['skating', 'Cale Makar Mode', 'Skate on Campus Pond'],
  ['skate', 'Shred the Valley', 'Land a skateboard flip trick on campus'],
  ['rail-jam', 'Send It', 'Complete a run at the UMass Rail Jam'],
  ['pizza', 'Late-Night Slice', "Get a slice at Antonio’s"],
  ['lobster', '#1 Campus Dining', 'Eat a UMass Dining lobster'],
  ['double-jump', 'Zero Gravity', 'Double jump as Cady Coleman'],
  ['crest', 'King of the Hill', 'Reach Orchard Hill Crest'],
  ['blackout', 'Survived The Spoke', 'Black out from downtown beers'],
  ['reaction', 'Friendly Campus', 'Wave or ring the bell near a player'],
  ['lecture', 'Late for Lecture', 'Bike from Southwest to ISB in under 60s'],
  ['postcard', 'Postcard Home', 'Snap a postcard PNG'],
] as const;

export type StampId = (typeof PASSPORT_STAMPS)[number][0];

/** Where to go for a stamp. The rest can be earned anywhere. */
export const STAMP_PLACES: Partial<Record<StampId, string>> = {
  'keg-stand': 'mcguirk-tailgate', 'shot-ski': 'rec-room', parachute: 'du-bois-overlook', overlook: 'du-bois-overlook',
  football: 'mcguirk-stadium', skating: 'campus-pond', skate: 'umass-skate-park', 'rail-jam': 'southwest-rail-jam',
  pizza: 'antonios', lobster: 'worcester-dining', crest: 'orchard-hill-crest', blackout: 'the-spoke', lecture: 'southwest',
};
const STORAGE_KEY = 'umass-experience-passport';
const isLectureTime = (ms: unknown): ms is number =>
  typeof ms === 'number' && Number.isFinite(ms) && ms > 0 && ms < 60_000;

export function createPassport(onEarned: (title: string) => void) {
  const earned = new Set<StampId>();
  let lectureBestMs: number | undefined;
  function refresh() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(STORAGE_KEY + '/')) continue;
        const value = key.slice(STORAGE_KEY.length + 1);
        const stamp = PASSPORT_STAMPS.find(([id]) => id === value && id !== 'lecture');
        if (stamp) earned.add(stamp[0]);
        else if (isLectureTime(Number(value))) {
          lectureBestMs = Math.min(lectureBestMs ?? Infinity, Number(value));
          earned.add('lecture');
        }
      }
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      if (Array.isArray(saved?.earned)) {
        for (const [id] of PASSPORT_STAMPS) if (id !== 'lecture' && saved.earned.includes(id)) earned.add(id);
      }
      if (isLectureTime(saved?.lectureBestMs)) {
        lectureBestMs = Math.min(lectureBestMs ?? Infinity, saved.lectureBestMs);
        earned.add('lecture');
      }
    } catch { /* Storage may be unavailable or corrupted. */ }
  }
  refresh();
  try {
    // Stamps ticked off on the old Things to Do list.
    const done: unknown = JSON.parse(localStorage.getItem('umass-things-to-do') ?? '[]');
    if (Array.isArray(done)) for (const id of ['keg-stand', 'shot-ski', 'parachute'] as const) {
      if (!done.includes(id)) continue;
      earned.add(id);
      persist(id);
    }
    localStorage.removeItem('umass-things-to-do');
    localStorage.removeItem('umass-todo-collapsed');
  } catch { /* Nothing to carry over. */ }

  function persist(value: StampId | number) {
    try {
      localStorage.setItem(STORAGE_KEY + '/' + value, '1');
    } catch { /* Continue tracking for this session. */ }
  }

  function award(id: StampId) {
    if (earned.has(id)) return;
    earned.add(id);
    persist(id === 'lecture' ? lectureBestMs! : id);
    onEarned(PASSPORT_STAMPS.find(([stamp]) => stamp === id)![1]);
  }

  return {
    refresh,
    has: (id: StampId) => earned.has(id),
    get count() { return earned.size; },
    get lectureBestMs() { return lectureBestMs; },
    award: (id: Exclude<StampId, 'lecture'>) => award(id),
    recordLectureFinish(timeMs: number) {
      if (!isLectureTime(timeMs) || timeMs >= (lectureBestMs ?? Infinity)) return;
      lectureBestMs = timeMs;
      if (earned.has('lecture')) persist(timeMs);
      else award('lecture');
    },
  };
}

export type Passport = ReturnType<typeof createPassport>;
