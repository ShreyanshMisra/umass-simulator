import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createStatsStore } from '../server/stats.js';
import { buildSeed } from '../server/seed-stats.js';

const DAY = Date.parse('2026-12-05T15:00:00.000Z');
function memoryDb(initial: unknown = null) {
  const calls = { loads: 0, saves: [] as string[] };
  let row = initial;
  return {
    calls,
    async load() { calls.loads++; return row; },
    async save(json: string) { calls.saves.push(json); row = JSON.parse(json); },
    get row() { return row as any; },
  };
}
const ping = (store: ReturnType<typeof createStatsStore>, n: number) =>
  store.recordPing({ event: 'start', visitId: `visit-${n}000000`, visitorId: `visitor-${n}000000`, isMobile: true, mode: 'play', character: 'sam', timeOfDay: 'golden' }, 'US');

test('totals survive a restart through the database even with no local file', async () => {
  const db = memoryDb();
  const first = createStatsStore({ filePath: '', now: () => DAY, db });
  await first.init();
  ping(first, 1); ping(first, 2);
  await first.flush(true);
  assert.equal(db.row.totalVisits, 2);

  const second = createStatsStore({ filePath: '', now: () => DAY + 1000, db });
  await second.init();
  assert.equal(second.getSnapshot().totalVisits, 2);
  assert.equal(second.getSnapshot().uniquePeople, 2);
  assert.equal(second.getSnapshot().since, first.getSnapshot().since);
});

test('database writes are throttled but forced on shutdown', async () => {
  let clock = DAY;
  const db = memoryDb();
  const store = createStatsStore({ filePath: '', now: () => clock, db });
  await store.init();
  await store.flush(true);
  const base = db.calls.saves.length;
  ping(store, 3);
  clock += 15_000;
  await store.flush();
  assert.equal(db.calls.saves.length, base, 'within 60s: no write');
  clock += 50_000;
  await store.flush();
  assert.equal(db.calls.saves.length, base + 1);
  ping(store, 4);
  await store.flush(true);
  assert.equal(db.calls.saves.length, base + 2);
});

test('an unreadable database never gets overwritten with an empty state', async () => {
  const saves: string[] = [];
  const db = { async load() { throw new Error('connection refused'); }, async save(json: string) { saves.push(json); } };
  const realError = console.error;
  console.error = () => undefined;
  try {
    const store = createStatsStore({ filePath: '', now: () => DAY, db });
    await store.init();
    ping(store, 5);
    await store.flush(true);
    assert.equal(saves.length, 0);
    assert.equal(store.getSnapshot().totalVisits, 1, 'still counts visits in memory');
  } finally { console.error = realError; }
});

test('an unparseable stats file is kept aside instead of overwritten', () => {
  const dir = mkdtempSync(join(tmpdir(), 'umass-stats-bad-'));
  const filePath = join(dir, 'stats.json');
  const realError = console.error;
  console.error = () => undefined;
  try {
    writeFileSync(filePath, '{"totalVisits": 5, truncat');
    const store = createStatsStore({ filePath, now: () => DAY });
    assert.equal(store.getSnapshot().totalVisits, 0);
    assert.ok(readdirSync(dir).some(f => f.startsWith('stats.json.corrupt-')));
  } finally { console.error = realError; rmSync(dir, { recursive: true, force: true }); }
});

test('screenshot seed rebuilds both days and loads back into a store', async () => {
  const live = {
    uniquePeople: 710, totalVisits: 910, returningPeople: 118, peakOnline: 29, peakOnlineAt: '2026-12-05T00:34:26.420Z',
    lateNightVisits: 0, totalHours: 54, longestVisitMin: 64.2, totalKm: 1162.1, bikeKm: 840.8, skateKm: 42.3,
    topSpot: { id: 'campus-pond', visits: 337 }, mcguirkVisits: 43, overlookVisits: 16, antoniosVisits: 47,
    topBar: { id: 'the-spoke', visits: 69 }, topCharacter: { id: 'sam', picks: 912 },
    topCooler: { name: 'The Spoke Cooler', grabbed: 385, drunk: 242, blackouts: 16 },
    actions: { beersGrabbed: 3161, beersDrunk: 1294, blackouts: 91, hops: 8915, postcards: 238, fastTravels: 834, stadiumLights: 25 },
    mobilePct: 80, playModeVisits: 432, exploreModeVisits: 449, topCountries: ['US', 'FR', 'PK', 'CA', 'GB'],
    perDay: [{ day: '2026-12-04', people: 710, newPeople: 710, visits: 910, hours: 54, peakOnline: 29 }],
    perHour: [{ hour: '2026-12-04 18:00', people: 168, peakOnline: 25 }, { hour: '2026-12-04 19:00', people: 192, peakOnline: 29 }],
  };
  const db = memoryDb(buildSeed(live));
  const store = createStatsStore({ filePath: '', now: () => DAY, db });
  await store.init();
  const s = store.getSnapshot();
  assert.equal(s.totalVisits, 1696 + 910);
  assert.equal(s.uniquePeople, 1285 + 710);
  assert.equal(s.since, '2026-12-03T09:15:57.822Z');
  assert.equal(s.peakOnline, 29);
  assert.equal(s.returningPeople, Math.round(1285 * 0.22) + 118);
  assert.deepEqual(s.perDay.map((d: { day: string; people: number }) => [d.day, d.people]), [['2026-12-03', 1285], ['2026-12-04', 710]]);
  assert.equal(s.actions.hops, 8274 + 8915);
  assert.ok(Math.abs(s.totalHours - 117.7) < 0.1);
});
