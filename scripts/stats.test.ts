import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createStatsStore } from '../server/stats.js';

test('stats store aggregates sessions, distances, zones, actions, peaks, and persists to disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'umass-stats-'));
  const filePath = join(dir, 'stats.json');
  let clock = Date.parse('2026-12-03T06:30:00.000Z'); // 01:30 AM EST (America/New_York)

  try {
    const store = createStatsStore({ filePath, now: () => clock });

    // Visit 1: mobile user in Play mode at 1:30 AM EST (late night).
    assert.equal(
      store.recordPing(
        {
          event: 'start',
          visitId: 'visit-0001',
          visitorId: 'visitor-0001',
          isMobile: true,
          mode: 'play',
          character: 'sam',
          timeOfDay: 'night',
        },
        'US',
      ),
      true,
    );
    // Connecting WS with same visitId should NOT double-count onlineNow.
    store.wsConnect('ws:0', 'visit-0001');
    assert.equal(store.onlineNow(), 1);

    // Visit 2: desktop user in Explore mode at same time -> peakOnline = 2.
    assert.equal(
      store.recordPing(
        {
          event: 'start',
          visitId: 'visit-0002',
          visitorId: 'visitor-0002',
          isMobile: false,
          mode: 'explore',
          character: 'makar',
          timeOfDay: 'golden',
        },
        'CA',
      ),
      true,
    );
    assert.equal(store.onlineNow(), 2);

    clock += 30_000;
    store.recordPing(
      {
        event: 'heartbeat',
        visitId: 'visit-0001',
        visitorId: 'visitor-0001',
        activeSec: 30,
        walkM: 120,
        bikeM: 400,
        zones: ['southwest', 'du-bois', 'du-bois', 'mcguirk-stadium', 'unknown-id'],
        hops: 5,
        postcards: 1,
        busThanks: 2,
        beersGrabbed: 2,
        beersDrunk: 2,
        coolers: { 'The Spoke Cooler': { grabbed: 2, drunk: 2, blackouts: 0 } },
      },
      'US',
    );
    store.recordPing(
      {
        event: 'heartbeat',
        visitId: 'visit-0002',
        visitorId: 'visitor-0002',
        activeSec: 60,
        skateM: 360,
        zones: ['du-bois', 'the-spoke'],
        beersGrabbed: 7,
        beersDrunk: 7,
        blackouts: 1,
        stadiumLights: 1,
      },
      'CA',
    );

    // Returning visitor-0001 later the same day (10:00 AM EST = 15:00Z).
    clock = Date.parse('2026-12-03T15:00:00.000Z');
    store.wsDisconnect('ws:0');
    store.recordPing(
      {
        event: 'start',
        visitId: 'visit-0003',
        visitorId: 'visitor-0001',
        isMobile: true,
        mode: 'play',
        character: 'cady',
      },
      'US',
    );
    store.recordPing(
      {
        event: 'leave',
        visitId: 'visit-0003',
        visitorId: 'visitor-0001',
        activeSec: 120, // clamped to 90s max per ping
        bikeM: 9000, // clamped to 2500m max per ping
        zones: ['du-bois-overlook'],
      },
      'US',
    );

    const snap = store.getSnapshot();
    assert.equal(snap.uniquePeople, 2);
    assert.equal(snap.totalVisits, 3);
    assert.equal(snap.returningPeople, 1);
    assert.equal(snap.returningPct, 50);
    assert.equal(snap.peakOnline, 2);
    assert.equal(snap.lateNightVisits, 2);
    assert.equal(snap.mobilePct, 67);
    assert.equal(snap.countryCount, 2);
    assert.deepEqual(snap.topCountries, ['US', 'CA']);
    assert.equal(snap.topSpot?.id, 'du-bois');
    assert.equal(snap.topSpot?.visits, 2);
    assert.equal(snap.zoneVisits['du-bois'], 2);
    assert.equal(snap.zoneVisits['du-bois-overlook'], 1);
    assert.equal(snap.zoneVisits.southwest, 1);
    assert.equal(snap.zoneVisits['the-spoke'], 1);
    assert.equal(snap.zoneVisits.antonios, 0);
    assert.ok(!('unknown-id' in snap.zoneVisits));
    assert.equal(snap.mcguirkVisits, 1);
    assert.equal(snap.overlookVisits, 1);
    assert.equal(snap.actions.beersDrunk, 9);
    assert.equal(snap.actions.blackouts, 1);
    assert.equal(snap.actions.postcards, 1);
    assert.equal(snap.actions.hops, 5);
    assert.equal(snap.actions.busThanks, 2);
    assert.match(snap.text, /Riders thanked the PVTA driver 2 times/);
    assert.equal(snap.actions.stadiumLights, 1);
    // 30 + 60 + 90 (clamped from 120) = 180s = 3.0 min total, avg 1.0 min
    assert.equal(snap.longestVisitMin, 1.5);
    assert.equal(snap.avgVisitMin, 1.0);
    // walk 120 + bike (400 + 2500) + skate 350 = 3370 m = 3.4 km
    assert.equal(snap.totalKm, 3.4);
    assert.equal(snap.bikeKm, 2.9);
    assert.equal(snap.skateKm, 0.4);

    assert.match(snap.text, /^UMass Simulator stats \(America\/New_York\), since /);
    assert.match(snap.text, /W\.E\.B\. Du Bois Library \(2 visits\)/);
    assert.match(snap.text, /Per day:/);
    assert.match(snap.text, /Per hour:/);

    store.flushSync();
    const reloaded = createStatsStore({ filePath, now: () => clock });
    const snap2 = reloaded.getSnapshot();
    assert.deepEqual(snap2.zoneVisits, snap.zoneVisits);
    assert.equal(snap2.uniquePeople, 2);
    assert.equal(snap2.totalVisits, 3);
    assert.equal(snap2.actions.busThanks, 2);
    assert.equal(snap2.peakOnline, 2);
    assert.equal(snap2.topSpot?.id, 'du-bois');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server exposes /stats, /stats.json, /api/stats, and /health over HTTP', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'umass-server-'));
  const statsFile = join(dir, 'stats.json');
  let port = 0;
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, DATABASE_URL: '', PORT: '0', STATS_FILE: statsFile, ALLOWED_ORIGINS: 'https://preview.vercel.app' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Server start timeout')), 5000);
      let output = '';
      child.stdout.on('data', chunk => {
        output += String(chunk);
        const match = output.match(/listening on port (\d+)\r?\n/);
        if (match) {
          port = Number(match[1]);
          clearTimeout(timeout);
          resolve();
        }
      });
      child.stderr.on('data', chunk => {
        clearTimeout(timeout);
        reject(new Error(String(chunk)));
      });
    });

    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('Vary'), 'Origin');
    assert.equal(health.headers.get('Access-Control-Allow-Origin'), null);
    assert.equal((await health.text()).trim(), 'ok');

    for (const path of ['/api/stats', '/api/leaderboard/lecture']) {
      const rejected = await fetch(`http://127.0.0.1:${port}${path}`, {
        method: 'POST',
        headers: { Origin: 'https://unlisted.vercel.app' },
      });
      assert.equal(rejected.status, 403);
      assert.equal(rejected.headers.get('Vary'), 'Origin');
      assert.equal(rejected.headers.get('Access-Control-Allow-Origin'), null);
      const preflight = await fetch(`http://127.0.0.1:${port}${path}`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://preview.vercel.app', 'Access-Control-Request-Method': 'POST' },
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://preview.vercel.app');
    }

    const post = await fetch(`http://127.0.0.1:${port}/api/stats`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'CF-IPCountry': 'US' },
      body: JSON.stringify({
        event: 'start',
        visitId: 'http-visit-1',
        visitorId: 'http-visitor-1',
        isMobile: false,
        mode: 'explore',
        character: 'sam',
        zones: ['campus-pond'],
        bikeM: 500,
      }),
    });
    assert.equal(post.status, 204);

    const jsonRes = await fetch(`http://127.0.0.1:${port}/stats.json`);
    assert.equal(jsonRes.status, 200);
    const snap = (await jsonRes.json()) as { onlineNow: number; totalVisits: number; totalKm: number; zoneVisits: Record<string, number> };
    assert.equal(snap.onlineNow, 1);
    assert.equal(snap.totalVisits, 1);
    assert.equal(snap.totalKm, 0.5);
    assert.equal(snap.zoneVisits['campus-pond'], 1);

    const textRes = await fetch(`http://127.0.0.1:${port}/stats`);
    assert.equal(textRes.status, 200);
    assert.match(textRes.headers.get('content-type') ?? '', /^text\/plain/);
    const body = await textRes.text();
    assert.match(body, /Online now: 1/);
    assert.match(body, /1 different person played, over 1 visit\./);
    assert.match(body, /Campus Pond \(1 visit\)/);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('calendar windows deduplicate players, retain daily activity across restarts and roll off at local midnight', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stats-window-'));
  let now = 0;
  const options = { filePath: join(dir, 'stats.json'), now: () => now, timeZone: 'America/New_York' };
  try {
    const store = createStatsStore(options);
    // The week crosses the spring DST transition.
    for (const day of ['02-08', '02-09', '03-03', '03-04', '03-10']) {
      now = Date.parse('2026-' + day + 'T16:00:00Z');
      store.recordPing({ visitorId: day === '03-04' || day === '03-10' ? 'same-user' : 'user-' + day,
        visitId: 'visit-' + day, event: 'start', activeSec: 60, character: 'sam', characterSwitches: ['makar'],
        zones: ['du-bois', 'du-bois', 'unknown-id'], bikeM: 123, postcards: 2 });
    }
    store.flushSync();
    const restored = createStatsStore(options);
    const snap = restored.getSnapshot();
    const { today, week, month } = snap.ranges;
    assert.deepEqual([today.totalVisits, week.totalVisits, month.totalVisits, snap.totalVisits], [1, 2, 4, 5]);
    assert.deepEqual([today.uniquePeople, week.uniquePeople, month.uniquePeople, snap.uniquePeople], [1, 1, 3, 4]);
    assert.equal(week.activeSec, 120);
    assert.deepEqual(week.zones, { 'du-bois': 2 });
    assert.deepEqual(week.characters, { sam: 2, makar: 2 });
    assert.deepEqual(week.actions, { postcards: 4 });
    assert.deepEqual(week.distance, { bikeM: 246 });
    assert.equal(week.hours[11], 1);
    assert.equal(week.hours[12], 1);
    assert.ok(!JSON.stringify(snap).includes('same-user'));
    now = Date.parse('2026-03-11T04:00:00Z');
    const next = restored.getSnapshot().ranges;
    assert.equal(next.today.totalVisits, 0);
    assert.equal(next.week.totalVisits, 1);
    assert.equal(next.month.totalVisits, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
