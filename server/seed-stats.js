// One-off: rebuild the stats lost in the Dec 4 reset from two published summaries.
//   A: the Dec 3 /stats screenshot (typed in below).
//   B: the live /stats.json after the reset (fetched, or read from a file).
// Individual visitor ids are gone, so people are recreated as anonymous "legacy-*" ids with the
// same unique/returning/visit counts. Anything the summaries don't show (country counts, most
// character picks, Dec 3 vs Dec 4 hour-of-day split, ...) is left at zero rather than invented.
//
//   node server/seed-stats.js --live https://umass-simulator.onrender.com/stats.json --out seed.json
//   DATABASE_URL=... node server/seed-stats.js --live ... --db        (refuses to overwrite a row)
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// ---- A: Dec 3 screenshot (since 2026-12-03T09:15:57.822Z) ----
const A = {
  since: '2026-12-03T09:15:57.822Z',
  day: '2026-12-03',
  people: 1285, visits: 1696, hours: 63.7, longestMin: 53.5, returningPct: 22,
  peakOnline: 20, peakOnlineAt: '2026-12-03T20:00:00.000Z', // "Thu, Dec 3, 3 PM" ET
  lateNight: 17, mobilePct: 76,
  totalKm: 1314.6, bikeKm: 917.4, skateKm: 13.8,
  zones: { 'campus-pond': 556, 'mcguirk-stadium': 59, 'du-bois-overlook': 12, stackers: 65 },
  beersDrunk: 947, blackouts: 83, postcards: 275, hops: 8274, stadiumLights: 30,
  sam: 1719,
  countries: ['US', 'DE', 'GB', 'ES', 'IN'],
};

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function readLive(src) {
  if (!src) throw new Error('pass --live <url or file> (the post-reset /stats.json)');
  if (/^https?:/.test(src)) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`live fetch failed: ${res.status}`);
    return res.json();
  }
  return JSON.parse(readFileSync(src, 'utf8'));
}

/** Anonymous visitors that add up to `people` unique, `visits` visits, `returning` with 2+ visits. */
function legacyVisitors(prefix, firstDay, people, visits, returning) {
  const out = {};
  let extra = visits - people;
  const counts = Array(people).fill(1);
  for (let i = 0; i < returning && extra > 0; i++, extra--) counts[i] = 2;
  for (let i = 0; extra > 0 && returning > 0; i = (i + 1) % returning, extra--) counts[i]++;
  counts.forEach((n, i) => { out[`legacy-${prefix}-${String(i).padStart(4, '0')}`] = { visits: n, firstDay }; });
  return out;
}

export function buildSeed(B) {
  const bDay = B.perDay[0];
  const bAt = B.peakOnlineAt && B.peakOnline > A.peakOnline ? B.peakOnlineAt : A.peakOnlineAt;
  const walkKm = (t, b, s) => Math.max(0, t - b - s);
  const m = km => Math.round(km * 1000);
  const bZones = {
    'campus-pond': B.topSpot?.id === 'campus-pond' ? B.topSpot.visits : 0,
    'mcguirk-stadium': B.mcguirkVisits, 'du-bois-overlook': B.overlookVisits,
    antonios: B.antoniosVisits, [B.topBar?.id ?? 'the-spoke']: B.topBar?.visits ?? 0,
  };
  const zones = {};
  for (const [id, n] of [...Object.entries(A.zones), ...Object.entries(bZones)]) zones[id] = (zones[id] ?? 0) + n;

  const aReturning = Math.round(A.people * A.returningPct / 100);
  const visitors = {
    ...legacyVisitors('d3', A.day, A.people, A.visits, aReturning),
    ...legacyVisitors('d4', bDay.day, B.uniquePeople, B.totalVisits, B.returningPeople),
  };
  const countryCodes = [...new Set([...A.countries, ...B.topCountries])];
  const hourTotal = B.perHour.reduce((a, h) => a + h.people, 0) || 1;
  const hourOfDayVisits = Array(24).fill(0);
  for (const h of B.perHour) hourOfDayVisits[Number(h.hour.slice(11, 13))] += Math.round(h.people * B.totalVisits / hourTotal);

  const state = {
    since: A.since,
    totalVisits: A.visits + B.totalVisits,
    totalActiveSec: Math.round((A.hours + B.totalHours) * 3600),
    longestVisitSec: Math.round(Math.max(A.longestMin, B.longestVisitMin) * 60),
    lateNightVisits: A.lateNight + B.lateNightVisits,
    mobileVisits: Math.round(A.visits * A.mobilePct / 100) + Math.round(B.totalVisits * B.mobilePct / 100),
    playModeVisits: B.playModeVisits,
    exploreModeVisits: B.exploreModeVisits,
    peakOnline: Math.max(A.peakOnline, B.peakOnline),
    peakOnlineAt: bAt,
    visitors,
    // Counts per country weren't published; ranks only, so the headline count and top list stay sensible.
    countries: Object.fromEntries(countryCodes.map((c, i) => [c, countryCodes.length - i])),
    zones,
    distance: {
      walkM: m(walkKm(A.totalKm, A.bikeKm, A.skateKm) + walkKm(B.totalKm, B.bikeKm, B.skateKm)),
      bikeM: m(A.bikeKm + B.bikeKm),
      skateM: m(A.skateKm + B.skateKm),
    },
    actions: {
      beersGrabbed: B.actions.beersGrabbed,
      beersDrunk: A.beersDrunk + B.actions.beersDrunk,
      blackouts: A.blackouts + B.actions.blackouts,
      hops: A.hops + B.actions.hops,
      postcards: A.postcards + B.actions.postcards,
      fastTravels: B.actions.fastTravels,
      stadiumLights: A.stadiumLights + B.actions.stadiumLights,
    },
    characters: { sam: A.sam + (B.topCharacter?.id === 'sam' ? B.topCharacter.picks : 0), minuteman: 0, makar: 0, cady: 0 },
    timesOfDay: { golden: 0, sunset: 0, night: 0 },
    coolers: B.topCooler ? { [B.topCooler.name]: { grabbed: B.topCooler.grabbed, drunk: B.topCooler.drunk, blackouts: B.topCooler.blackouts } } : {},
    days: {
      [A.day]: { peopleCount: A.people, newPeople: A.people, visits: A.visits, activeSec: Math.round(A.hours * 3600), peakOnline: A.peakOnline },
      [bDay.day]: { peopleCount: bDay.people, newPeople: bDay.newPeople, visits: bDay.visits, activeSec: Math.round(bDay.hours * 3600), peakOnline: bDay.peakOnline },
    },
    hours: Object.fromEntries(B.perHour.map(h => [h.hour, { peopleCount: h.people, peakOnline: h.peakOnline }])),
    hourOfDayVisits,
  };
  return state;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const state = buildSeed(await readLive(arg('live')));
  const json = JSON.stringify(state);
  if (arg('out')) {
    writeFileSync(arg('out'), json);
    console.log(`Wrote ${arg('out')}: ${state.totalVisits} visits, ${Object.keys(state.visitors).length} people.`);
  }
  if (process.argv.includes('--db')) {
    const { createStatsDb } = await import('./db.js');
    const db = await createStatsDb(process.env.DATABASE_URL);
    try {
      const existing = await db.load();
      if (existing && !process.argv.includes('--force')) {
        console.error(`Refusing to overwrite existing database stats (${existing.totalVisits} visits). Pass --force to replace.`);
        process.exitCode = 1;
      } else {
        await db.save(json);
        console.log(`Seeded database: ${state.totalVisits} visits, ${Object.keys(state.visitors).length} people.`);
      }
    } finally {
      await db.close();
    }
  }
}
