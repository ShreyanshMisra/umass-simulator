import { promises as fs, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_STATS_FILE = fileURLToPath(new URL('./data/stats.json', import.meta.url));
const ZONES_FILE = fileURLToPath(new URL('../public/world/zones.json', import.meta.url));
const DEFAULT_TZ = 'America/New_York';
const ACTIVE_TTL_MS = 60_000;
const MAX_HOUR_BUCKETS = 72;
const DB_WRITE_INTERVAL_MS = 60_000;
const DB_LOAD_ATTEMPTS = 5;
const MAX_ACTIVE_DELTA_SEC = 90;
const MAX_DIST_DELTA_M = 2500;
const VALID_MODES = new Set(['play', 'explore']);
const VALID_CHARACTERS = new Set(['sam', 'minuteman', 'makar', 'cady', 'football']);
const VALID_TIMES = new Set(['golden', 'sunset', 'night']);
const CHARACTER_NAMES = {
  sam: 'Sam',
  minuteman: 'Sam the Minuteman',
  makar: 'Cale Makar #16',
  cady: 'Cady Coleman',
  football: 'Football Gear',
};
const OVERLOOK_NAMES = {
  'du-bois-overlook': 'Du Bois 26F Overlook',
  'mcguirk-press-box': 'McGuirk Press Box',
};
const BAR_ZONE_IDS = new Set(['rec-room', 'the-spoke', 'stackers', 'monkey-bar', 'mcmurphys']);

function loadZoneCatalog() {
  const byId = new Map();
  try {
    const raw = JSON.parse(readFileSync(ZONES_FILE, 'utf8'));
    for (const z of raw.discoveryZones ?? []) {
      if (z?.id && z?.name) byId.set(z.id, { name: z.name, kind: z.kind ?? 'landmark' });
    }
  } catch {
    // Deployments rooted at server/ can omit the public map assets.
    const ids = JSON.parse(readFileSync(new URL('./zone-ids.json', import.meta.url), 'utf8'));
    for (const id of ids) byId.set(id, { kind: 'landmark' });
  }
  for (const [id, name] of Object.entries(OVERLOOK_NAMES)) {
    if (!byId.has(id)) byId.set(id, { name, kind: 'landmark' });
  }
  return byId;
}

const ZONE_CATALOG = loadZoneCatalog();

function zoneName(id) {
  return ZONE_CATALOG.get(id)?.name ?? id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function isSpecificSpot(id) {
  const entry = ZONE_CATALOG.get(id);
  if (!entry) return true;
  return entry.kind !== 'residential' && entry.kind !== 'downtown';
}

function cleanId(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^[a-zA-Z0-9_-]{4,80}$/.test(trimmed) ? trimmed : '';
}

function cleanZoneId(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().toLowerCase();
  return /^[a-z0-9-]{1,64}$/.test(trimmed) ? trimmed : '';
}

function cleanCountry(value) {
  if (typeof value !== 'string') return '';
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'T1') return '';
  return code;
}

function clampNonNegInt(value, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.round(n));
}

function clampNonNegFloat(value, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, n);
}

function makeTimeHelpers(timeZone) {
  const partsFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const peakFmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    hour12: true,
  });

  function getParts(ms = Date.now()) {
    const parts = partsFmt.formatToParts(new Date(ms));
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const day = `${map.year}-${map.month}-${map.day}`;
    const hourNum = Number(map.hour) % 24;
    const hourStr = String(hourNum).padStart(2, '0');
    return {
      day,
      hourKey: `${day} ${hourStr}:00`,
      hourNum,
    };
  }

  function formatPeak(iso) {
    if (!iso) return '';
    return peakFmt.format(new Date(iso));
  }

  return { getParts, formatPeak };
}

function formatHour12(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

// Work on local date labels, so DST never changes the number of calendar days.
function rangeStart(today, days) {
  const date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - days + 1);
  return date.toISOString().slice(0, 10);
}

function emptyDetail() {
  return { zones: {}, characters: {}, actions: {}, distance: {}, hours: Array(24).fill(0) };
}

function addCounts(target, counts) {
  for (const [key, value] of Object.entries(counts)) {
    if (value) target[key] = (target[key] ?? 0) + value;
  }
}

export function createStatsStore(options = {}) {
  const filePath = options.filePath ?? process.env.STATS_FILE ?? DEFAULT_STATS_FILE;
  const timeZone = options.timeZone ?? process.env.STATS_TZ ?? DEFAULT_TZ;
  const nowFn = options.now ?? (() => Date.now());
  const { getParts, formatPeak } = makeTimeHelpers(timeZone);

  const freshState = (since = new Date(nowFn()).toISOString()) => ({
    since,
    detailSince: since,
    totalVisits: 0,
    totalActiveSec: 0,
    longestVisitSec: 0,
    lateNightVisits: 0,
    mobileVisits: 0,
    playModeVisits: 0,
    exploreModeVisits: 0,
    peakOnline: 0,
    peakOnlineAt: null,
    visitors: new Map(), // visitorId -> { visits, firstDay }
    countries: new Map(), // CC -> count
    zones: new Map(), // zoneId -> visitCount
    distance: { walkM: 0, bikeM: 0, skateM: 0 },
    actions: {
      beersGrabbed: 0,
      beersDrunk: 0,
      blackouts: 0,
      hops: 0,
      postcards: 0,
      fastTravels: 0,
      stadiumLights: 0,
      busThanks: 0,
    },
    characters: { sam: 0, minuteman: 0, makar: 0, cady: 0 },
    coolers: new Map(), // spotName -> { grabbed, drunk, blackouts }
    timesOfDay: { golden: 0, sunset: 0, night: 0 },
    days: new Map(), // YYYY-MM-DD -> { people: Set, newPeople: number, visits: number, activeSec: number, peakOnline: number }
    hours: new Map(), // YYYY-MM-DD HH:00 -> { people: Set, peakOnline: number }
    hourOfDayVisits: Array(24).fill(0),
  });
  let state = freshState();
  const db = options.db;
  let dbReady = false;
  let dbDirty = false;
  let lastDbWrite = -Infinity;

  // Live session tracking (not persisted across restarts).
  const wsPeers = new Map(); // peerKey -> { visitId }
  const activeHttp = new Map(); // visitId -> { lastSeenMs, visitorId }
  const visitStates = new Map(); // visitId -> { visitorId, activeSec, seenZones: Set, started: boolean, lastSeenMs }
  let dirty = false;

  const peopleCount = bucket => bucket.people?.size ?? bucket.peopleCount;
  function loadPeople(bucket) {
    return Array.isArray(bucket.people)
      ? { people: new Set(bucket.people) }
      : { peopleCount: Number(bucket.peopleCount) || 0 };
  }

  let lastPeriod;
  function compact(now = nowFn()) {
    const { day, hourKey } = getParts(now);
    if (hourKey === lastPeriod) return;
    lastPeriod = hourKey;
    const oldest = rangeStart(day, 30);
    for (const [key, bucket] of state.days) {
      if (key < oldest && bucket.detail) {
        delete bucket.detail;
        dirty = true;
      }
    }
    for (const [buckets, current] of [[state.days, day], [state.hours, hourKey]]) {
      for (const [key, bucket] of buckets) {
        if (key >= current || !bucket.people) continue;
        bucket.peopleCount = bucket.people.size;
        delete bucket.people;
        dirty = true;
      }
    }
  }

  function load() {
    if (!filePath || !existsSync(filePath)) return;
    try {
      applyRaw(JSON.parse(readFileSync(filePath, 'utf8')));
    } catch (err) {
      console.error('[stats] Failed to load existing stats file, starting fresh:', err);
      // Keep the unreadable file so the next save cannot silently destroy it.
      try { renameSync(filePath, `${filePath}.corrupt-${Date.now()}`); } catch { /* best effort */ }
      state = freshState();
    }
  }

  /** Applies a parsed snapshot to `state`. Throws on malformed input. */
  function applyRaw(raw) {
    {
      if (typeof raw.since === 'string') state.since = raw.since;
      if (typeof raw.detailSince === 'string') state.detailSince = raw.detailSince;
      state.totalVisits = Number(raw.totalVisits) || 0;
      state.totalActiveSec = Number(raw.totalActiveSec) || 0;
      state.longestVisitSec = Number(raw.longestVisitSec) || 0;
      state.lateNightVisits = Number(raw.lateNightVisits) || 0;
      state.mobileVisits = Number(raw.mobileVisits) || 0;
      state.playModeVisits = Number(raw.playModeVisits) || 0;
      state.exploreModeVisits = Number(raw.exploreModeVisits) || 0;
      state.peakOnline = Number(raw.peakOnline) || 0;
      state.peakOnlineAt = typeof raw.peakOnlineAt === 'string' ? raw.peakOnlineAt : null;

      if (raw.visitors && typeof raw.visitors === 'object') {
        for (const [id, info] of Object.entries(raw.visitors)) {
          if (info && typeof info === 'object') {
            state.visitors.set(id, {
              lastDay: info.lastDay ?? info.firstDay,
              visits: Number(info.visits) || 1,
              firstDay: typeof info.firstDay === 'string' ? info.firstDay : '',
            });
          }
        }
      }
      if (raw.countries && typeof raw.countries === 'object') {
        for (const [cc, n] of Object.entries(raw.countries)) {
          state.countries.set(cc, Number(n) || 0);
        }
      }
      if (raw.zones && typeof raw.zones === 'object') {
        for (const [z, n] of Object.entries(raw.zones)) {
          state.zones.set(z, Number(n) || 0);
        }
      }
      if (raw.distance && typeof raw.distance === 'object') {
        state.distance.walkM = Number(raw.distance.walkM) || 0;
        state.distance.bikeM = Number(raw.distance.bikeM) || 0;
        state.distance.skateM = Number(raw.distance.skateM) || 0;
      }
      if (raw.actions && typeof raw.actions === 'object') {
        for (const k of Object.keys(state.actions)) {
          state.actions[k] = Number(raw.actions[k]) || 0;
        }
      }
      if (raw.characters && typeof raw.characters === 'object') {
        for (const k of Object.keys(state.characters)) {
          state.characters[k] = Number(raw.characters[k]) || 0;
        }
      }
      if (raw.timesOfDay && typeof raw.timesOfDay === 'object') {
        for (const k of Object.keys(state.timesOfDay)) {
          state.timesOfDay[k] = Number(raw.timesOfDay[k]) || 0;
        }
      }
      if (raw.coolers && typeof raw.coolers === 'object') {
        for (const [name, c] of Object.entries(raw.coolers)) {
          if (c && typeof c === 'object') {
            state.coolers.set(name, {
              grabbed: Number(c.grabbed) || 0,
              drunk: Number(c.drunk) || 0,
              blackouts: Number(c.blackouts) || 0,
            });
          }
        }
      }
      if (raw.days && typeof raw.days === 'object') {
        for (const [day, d] of Object.entries(raw.days)) {
          if (d && typeof d === 'object') {
            state.days.set(day, {
              ...loadPeople(d),
              detail: d.detail,
              newPeople: Number(d.newPeople) || 0,
              visits: Number(d.visits) || 0,
              activeSec: Number(d.activeSec) || 0,
              peakOnline: Number(d.peakOnline) || 0,
            });
          }
        }
      }
      if (raw.hours && typeof raw.hours === 'object') {
        for (const [hr, h] of Object.entries(raw.hours)) {
          if (h && typeof h === 'object') {
            state.hours.set(hr, {
              ...loadPeople(h),
              peakOnline: Number(h.peakOnline) || 0,
            });
          }
        }
      }
      if (Array.isArray(raw.hourOfDayVisits) && raw.hourOfDayVisits.length === 24) {
        state.hourOfDayVisits = raw.hourOfDayVisits.map(n => Number(n) || 0);
      }
    }
  }

  function serialize() {
    const visitors = {};
    for (const [id, info] of state.visitors) visitors[id] = info;
    const countries = Object.fromEntries(state.countries);
    const zones = Object.fromEntries(state.zones);
    const coolers = Object.fromEntries(state.coolers);
    const days = {};
    for (const [day, d] of state.days) {
      days[day] = {
        ...(d.people ? { people: [...d.people] } : { peopleCount: d.peopleCount }),
        detail: d.detail,
        newPeople: d.newPeople,
        visits: d.visits,
        activeSec: Number(d.activeSec.toFixed(2)),
        peakOnline: d.peakOnline,
      };
    }
    const hours = {};
    for (const [hr, h] of state.hours) {
      hours[hr] = {
        ...(h.people ? { people: [...h.people] } : { peopleCount: h.peopleCount }),
        peakOnline: h.peakOnline,
      };
    }
    return {
      since: state.since,
      detailSince: state.detailSince,
      totalVisits: state.totalVisits,
      totalActiveSec: Number(state.totalActiveSec.toFixed(2)),
      longestVisitSec: Number(state.longestVisitSec.toFixed(2)),
      lateNightVisits: state.lateNightVisits,
      mobileVisits: state.mobileVisits,
      playModeVisits: state.playModeVisits,
      exploreModeVisits: state.exploreModeVisits,
      peakOnline: state.peakOnline,
      peakOnlineAt: state.peakOnlineAt,
      visitors,
      countries,
      zones,
      distance: {
        walkM: Number(state.distance.walkM.toFixed(2)),
        bikeM: Number(state.distance.bikeM.toFixed(2)),
        skateM: Number(state.distance.skateM.toFixed(2)),
      },
      actions: { ...state.actions },
      characters: { ...state.characters },
      timesOfDay: { ...state.timesOfDay },
      coolers,
      days,
      hours,
      hourOfDayVisits: [...state.hourOfDayVisits],
    };
  }

  let pending;
  /** `force` bypasses the database write throttle (used on shutdown). */
  function flush(force = false) {
    compact();
    if (pending) return pending;
    if (dirty) dbDirty = true;
    const toFile = dirty && filePath;
    const toDb = db && dbReady && dbDirty && (force || nowFn() - lastDbWrite >= DB_WRITE_INTERVAL_MS);
    if (!toFile && !toDb) return pending;
    const data = JSON.stringify(serialize());
    dirty = false;
    if (toDb) {
      dbDirty = false;
      lastDbWrite = nowFn();
    }
    pending = (async () => {
      if (toFile) {
        try {
          await fs.mkdir(dirname(filePath), { recursive: true });
          await fs.writeFile(`${filePath}.tmp`, data);
          await fs.rename(`${filePath}.tmp`, filePath);
        } catch (err) {
          dirty = true;
          console.error('[stats] Failed to save stats:', err);
        }
      }
      if (toDb) {
        try {
          await db.save(data);
        } catch (err) {
          dbDirty = true;
          console.error('[stats] Failed to save stats to database:', err);
        }
      }
    })().finally(() => { pending = undefined; });
    return pending;
  }

  /**
   * Loads the persisted totals from the database. The database wins over the local file.
   * If it cannot be read we keep running on the file and never write the database,
   * so an outage can't overwrite good totals with an empty state.
   */
  async function init() {
    if (!db) return;
    for (let attempt = 1; attempt <= DB_LOAD_ATTEMPTS; attempt++) {
      try {
        const raw = await db.load();
        if (raw) {
          state = freshState();
          applyRaw(raw);
          console.log(`[stats] Loaded ${state.totalVisits} visits from database (since ${state.since}).`);
        } else {
          console.log('[stats] Database is empty, seeding it from the current state.');
        }
        dbReady = true;
        dirty = true;
        return;
      } catch (err) {
        console.error(`[stats] Database load failed (attempt ${attempt}/${DB_LOAD_ATTEMPTS}):`, err);
        state = freshState();
        load();
        if (attempt < DB_LOAD_ATTEMPTS) await new Promise(resolve => setTimeout(resolve, attempt * 1500));
      }
    }
    console.error('[stats] Database unavailable. Running on the local file only; database writes are disabled until restart.');
  }

  function flushSync() {
    compact();
    if (!dirty || !filePath) return;
    try {
      mkdirSync(dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp`;
      writeFileSync(tmp, JSON.stringify(serialize()));
      renameSync(tmp, filePath);
      dirty = false;
    } catch (err) {
      console.error('[stats] Failed to save stats:', err);
    }
  }

  function ensureDay(day) {
    let entry = state.days.get(day);
    if (!entry) {
      entry = { people: new Set(), newPeople: 0, visits: 0, activeSec: 0, peakOnline: 0 };
      state.days.set(day, entry);
    }
    return entry;
  }

  function ensureHour(hourKey) {
    let entry = state.hours.get(hourKey);
    if (!entry) {
      entry = { people: new Set(), peakOnline: 0 };
      state.hours.set(hourKey, entry);
      if (state.hours.size > MAX_HOUR_BUCKETS) {
        const sortedKeys = [...state.hours.keys()].sort();
        while (sortedKeys.length > MAX_HOUR_BUCKETS) {
          const oldest = sortedKeys.shift();
          if (oldest) state.hours.delete(oldest);
        }
      }
    }
    return entry;
  }

  function pruneExpired(now = nowFn()) {
    for (const [visitId, session] of activeHttp) {
      if (now - session.lastSeenMs > ACTIVE_TTL_MS) activeHttp.delete(visitId);
    }
    // Keep per-visit dedupe memory bounded to recent visits (4 hours).
    for (const [visitId, v] of visitStates) {
      if (now - v.lastSeenMs > 4 * 3600_000) visitStates.delete(visitId);
    }
  }

  function onlineNow(now = nowFn()) {
    pruneExpired(now);
    const activeIds = new Set(activeHttp.keys());
    let anonWs = 0;
    for (const peer of wsPeers.values()) {
      if (peer.visitId) activeIds.add(peer.visitId);
      else anonWs++;
    }
    return activeIds.size + anonWs;
  }

  function updatePeaks(now = nowFn()) {
    const count = onlineNow(now);
    if (count <= 0) return count;
    const { day, hourKey } = getParts(now);
    const dayEntry = ensureDay(day);
    const hourEntry = ensureHour(hourKey);
    if (count > state.peakOnline) {
      state.peakOnline = count;
      state.peakOnlineAt = new Date(now).toISOString();
      dirty = true;
    }
    if (count > dayEntry.peakOnline) {
      dayEntry.peakOnline = count;
      dirty = true;
    }
    if (count > hourEntry.peakOnline) {
      hourEntry.peakOnline = count;
      dirty = true;
    }
    return count;
  }

  function wsConnect(peerKey, visitId) {
    const cleanV = cleanId(visitId);
    wsPeers.set(peerKey, { visitId: cleanV });
    updatePeaks();
  }

  function wsDisconnect(peerKey) {
    wsPeers.delete(peerKey);
  }

  function recordPing(payload, rawCountry) {
    if (!payload || typeof payload !== 'object') return false;
    const visitId = cleanId(payload.visitId);
    const visitorId = cleanId(payload.visitorId);
    if (!visitId || !visitorId) return false;

    const now = nowFn();
    const { day, hourKey, hourNum } = getParts(now);
    const dayEntry = ensureDay(day);
    const hourEntry = ensureHour(hourKey);
    const detail = dayEntry.detail ??= emptyDetail();
    const event = payload.event === 'start' || payload.event === 'leave' ? payload.event : 'heartbeat';

    let visit = visitStates.get(visitId);
    if (!visit) {
      visit = { visitorId, activeSec: 0, seenZones: new Set(), started: false, lastSeenMs: now };
      visitStates.set(visitId, visit);
    }
    visit.lastSeenMs = now;

    if (!visit.started && (event === 'start' || event === 'heartbeat')) {
      visit.started = true;
      state.totalVisits++;
      dayEntry.visits++;
      state.hourOfDayVisits[hourNum]++;
      detail.hours[hourNum]++;
      if (hourNum < 5) state.lateNightVisits++;
      if (payload.isMobile === true) state.mobileVisits++;
      if (VALID_MODES.has(payload.mode)) {
        if (payload.mode === 'play') state.playModeVisits++;
        else state.exploreModeVisits++;
      }
      if (VALID_CHARACTERS.has(payload.character) && payload.character !== 'football') {
        state.characters[payload.character]++;
        addCounts(detail.characters, { [payload.character]: 1 });
      }
      if (VALID_TIMES.has(payload.timeOfDay)) {
        state.timesOfDay[payload.timeOfDay]++;
      }
      const existingVisitor = state.visitors.get(visitorId);
      if (!existingVisitor) {
        state.visitors.set(visitorId, { visits: 1, firstDay: day });
        dayEntry.newPeople++;
      } else {
        existingVisitor.visits++;
      }
      const cc = cleanCountry(rawCountry);
      if (cc) state.countries.set(cc, (state.countries.get(cc) ?? 0) + 1);
      dirty = true;
    }

    // Only the last active date is needed to deduplicate all trailing windows.
    const visitor = state.visitors.get(visitorId);
    if (visitor && visitor.lastDay !== day) {
      visitor.lastDay = day;
      dirty = true;
    }
    if (!dayEntry.people.has(visitorId) || !hourEntry.people.has(visitorId)) dirty = true;
    dayEntry.people.add(visitorId);
    hourEntry.people.add(visitorId);

    const activeDelta = clampNonNegFloat(payload.activeSec, MAX_ACTIVE_DELTA_SEC);
    if (activeDelta > 0) {
      state.totalActiveSec += activeDelta;
      dayEntry.activeSec += activeDelta;
      visit.activeSec += activeDelta;
      if (visit.activeSec > state.longestVisitSec) state.longestVisitSec = visit.activeSec;
      dirty = true;
    }

    const walkM = clampNonNegFloat(payload.walkM, MAX_DIST_DELTA_M);
    const bikeM = clampNonNegFloat(payload.bikeM, MAX_DIST_DELTA_M);
    const skateM = clampNonNegFloat(payload.skateM, MAX_DIST_DELTA_M);
    if (walkM || bikeM || skateM) {
      addCounts(detail.distance, { walkM, bikeM, skateM });
      state.distance.walkM += walkM;
      state.distance.bikeM += bikeM;
      state.distance.skateM += skateM;
      dirty = true;
    }

    if (Array.isArray(payload.zones)) {
      for (const rawZone of payload.zones.slice(0, 64)) {
        const z = cleanZoneId(rawZone);
        if (!z || visit.seenZones.has(z)) continue;
        visit.seenZones.add(z);
        if (ZONE_CATALOG.has(z)) addCounts(detail.zones, { [z]: 1 });
        state.zones.set(z, (state.zones.get(z) ?? 0) + 1);
        dirty = true;
      }
    }

    const hops = clampNonNegInt(payload.hops, 200);
    const postcards = clampNonNegInt(payload.postcards, 50);
    const fastTravels = clampNonNegInt(payload.fastTravels, 50);
    const stadiumLights = clampNonNegInt(payload.stadiumLights, 50);
    const busThanks = clampNonNegInt(payload.busThanks, 50);
    const beersGrabbed = clampNonNegInt(payload.beersGrabbed, 50);
    const beersDrunk = clampNonNegInt(payload.beersDrunk, 50);
    const blackouts = clampNonNegInt(payload.blackouts, 20);
    if (hops || postcards || fastTravels || stadiumLights || busThanks || beersGrabbed || beersDrunk || blackouts) {
      const actions = { hops, postcards, fastTravels, stadiumLights, busThanks, beersGrabbed, beersDrunk, blackouts };
      addCounts(state.actions, actions);
      addCounts(detail.actions, actions);
      dirty = true;
    }

    if (payload.coolers && typeof payload.coolers === 'object') {
      for (const [rawSpot, counts] of Object.entries(payload.coolers).slice(0, 24)) {
        if (typeof rawSpot !== 'string' || !rawSpot.trim() || rawSpot.length > 60) continue;
        if (!counts || typeof counts !== 'object') continue;
        const spot = rawSpot.trim();
        const prev = state.coolers.get(spot) ?? { grabbed: 0, drunk: 0, blackouts: 0 };
        const g = clampNonNegInt(counts.grabbed, 50);
        const d = clampNonNegInt(counts.drunk, 50);
        const b = clampNonNegInt(counts.blackouts, 20);
        if (g || d || b) {
          prev.grabbed += g;
          prev.drunk += d;
          prev.blackouts += b;
          state.coolers.set(spot, prev);
          dirty = true;
        }
      }
    }

    if (Array.isArray(payload.characterSwitches)) {
      for (const ch of payload.characterSwitches.slice(0, 20)) {
        if (VALID_CHARACTERS.has(ch) && ch !== 'football') {
          state.characters[ch]++;
          addCounts(detail.characters, { [ch]: 1 });
          dirty = true;
        }
      }
    }

    if (event === 'leave') {
      activeHttp.delete(visitId);
    } else {
      activeHttp.set(visitId, { lastSeenMs: now, visitorId });
      updatePeaks(now);
    }
    return true;
  }

  function getSnapshot() {
    const now = nowFn();
    const online = onlineNow(now);
    const { day: today } = getParts(now);
    const windowFor = days => ({
      ...emptyDetail(), start: rangeStart(today, days), uniquePeople: 0, totalVisits: 0, activeSec: 0,
    });
    const windows = { today: windowFor(1), week: windowFor(7), month: windowFor(30) };
    const ranges = Object.values(windows);
    const uniquePeople = state.visitors.size;
    let returningPeople = 0;
    for (const info of state.visitors.values()) {
      for (const range of ranges) {
        if (info.lastDay >= range.start) range.uniquePeople++;
      }
      if (info.visits > 1) returningPeople++;
    }
    for (const [day, bucket] of state.days) {
      for (const range of ranges) {
        if (day < range.start || day > today) continue;
        // Older snapshots kept only counts for past days. Preserve that lower bound.
        range.uniquePeople = Math.max(range.uniquePeople, peopleCount(bucket));
        range.totalVisits += bucket.visits;
        range.activeSec += bucket.activeSec;
        if (!bucket.detail) continue;
        for (const key of ['zones', 'characters', 'actions', 'distance', 'hours']) {
          addCounts(range[key], bucket.detail[key]);
        }
      }
    }
    const returningPct = uniquePeople > 0 ? Math.round((returningPeople / uniquePeople) * 100) : 0;
    const totalHours = state.totalActiveSec / 3600;
    const avgVisitMin = state.totalVisits > 0 ? (state.totalActiveSec / 60) / state.totalVisits : 0;
    const longestVisitMin = state.longestVisitSec / 60;
    const totalKm = (state.distance.walkM + state.distance.bikeM + state.distance.skateM) / 1000;
    const bikeKm = state.distance.bikeM / 1000;
    const skateKm = state.distance.skateM / 1000;
    const trackLaps = Math.round((totalKm * 1000) / 400);

    let busiestDay = null;
    for (const [day, d] of state.days) {
      if (!busiestDay || peopleCount(d) > busiestDay.people || (peopleCount(d) === busiestDay.people && d.visits > busiestDay.visits)) {
        busiestDay = { day, people: peopleCount(d), visits: d.visits };
      }
    }

    let popularHour = null;
    let popularHourCount = 0;
    for (let h = 0; h < 24; h++) {
      if (state.hourOfDayVisits[h] > popularHourCount) {
        popularHourCount = state.hourOfDayVisits[h];
        popularHour = h;
      }
    }

    let topSpot = null;
    for (const [id, count] of state.zones) {
      if (!isSpecificSpot(id)) continue;
      if (!topSpot || count > topSpot.visits) topSpot = { id, name: zoneName(id), visits: count };
    }

    let topBar = null;
    let barTotalVisits = 0;
    for (const id of BAR_ZONE_IDS) {
      const count = state.zones.get(id) ?? 0;
      barTotalVisits += count;
      if (count > 0 && (!topBar || count > topBar.visits)) topBar = { id, name: zoneName(id), visits: count };
    }

    let topCharacter = null;
    for (const [id, count] of Object.entries(state.characters)) {
      if (count > 0 && (!topCharacter || count > topCharacter.picks)) {
        topCharacter = { id, name: CHARACTER_NAMES[id] ?? id, picks: count };
      }
    }

    let topCooler = null;
    for (const [name, counts] of state.coolers) {
      if (counts.drunk > 0 && (!topCooler || counts.drunk > topCooler.drunk)) {
        topCooler = { name, ...counts };
      }
    }

    const sortedCountries = [...state.countries.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const mobilePct = state.totalVisits > 0 ? Math.round((state.mobileVisits / state.totalVisits) * 100) : 0;

    const perDay = [...state.days.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([day, d]) => ({
        day,
        people: peopleCount(d),
        newPeople: d.newPeople,
        visits: d.visits,
        hours: Number((d.activeSec / 3600).toFixed(1)),
        peakOnline: d.peakOnline,
      }));

    const perHour = [...state.hours.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-48)
      .map(([hour, h]) => ({
        hour,
        people: peopleCount(h),
        peakOnline: h.peakOnline,
      }));

    const snapshot = {
      title: 'UMass Simulator stats',
      timeZone,
      since: state.since,
      onlineNow: online,
      today,
      detailSince: state.detailSince,
      detailDay: getParts(Date.parse(state.detailSince)).day,
      ranges: windows,
      activeSec: state.totalActiveSec,
      hours: [...state.hourOfDayVisits],
      characters: { ...state.characters },
      distance: { ...state.distance },
      uniquePeople,
      totalVisits: state.totalVisits,
      returningPeople,
      returningPct,
      peakOnline: state.peakOnline,
      peakOnlineAt: state.peakOnlineAt,
      peakOnlineLabel: formatPeak(state.peakOnlineAt),
      busiestDay,
      popularHour: popularHour !== null ? formatHour12(popularHour) : null,
      lateNightVisits: state.lateNightVisits,
      totalHours: Number(totalHours.toFixed(1)),
      avgVisitMin: Number(avgVisitMin.toFixed(1)),
      longestVisitMin: Number(longestVisitMin.toFixed(1)),
      totalKm: Number(totalKm.toFixed(1)),
      bikeKm: Number(bikeKm.toFixed(1)),
      skateKm: Number(skateKm.toFixed(1)),
      trackLaps,
      topSpot,
      // Publish only known places. The store counts each zone once per visit.
      zoneVisits: Object.fromEntries([...ZONE_CATALOG.keys()].map(id => [id, state.zones.get(id) ?? 0])),
      mcguirkVisits: state.zones.get('mcguirk-stadium') ?? 0,
      overlookVisits: state.zones.get('du-bois-overlook') ?? 0,
      antoniosVisits: state.zones.get('antonios') ?? 0,
      barTotalVisits,
      topBar,
      topCharacter,
      topCooler,
      actions: { ...state.actions },
      mobilePct,
      playModeVisits: state.playModeVisits,
      exploreModeVisits: state.exploreModeVisits,
      countryCount: sortedCountries.length,
      topCountries: sortedCountries.slice(0, 5).map(([code]) => code),
      perDay,
      perHour,
    };
    return {
      ...snapshot,
      text: formatStatsReport(snapshot),
    };
  }

  load();
  compact();

  return {
    init,
    recordPing,
    wsConnect,
    wsDisconnect,
    onlineNow,
    updatePeaks,
    getSnapshot,
    flushSync,
    flush,
    get isDirty() { return dirty; },
  };
}

export function formatStatsReport(s) {
  const lines = [
    `${s.title} (${s.timeZone}), since ${s.since}`,
    `Online now: ${s.onlineNow}`,
    '',
  ];

  if (s.totalVisits === 0) {
    lines.push('* No visits recorded yet.');
  } else {
    lines.push(`* ${s.uniquePeople} different ${s.uniquePeople === 1 ? 'person' : 'people'} played, over ${s.totalVisits} ${s.totalVisits === 1 ? 'visit' : 'visits'}.`);
    if (s.peakOnline > 0) {
      const when = s.peakOnlineLabel ? ` (${s.peakOnlineLabel})` : '';
      lines.push(`* The busiest moment had ${s.peakOnline} ${s.peakOnline === 1 ? 'player' : 'players'} on campus at once${when}.`);
    }
    if (s.busiestDay) {
      lines.push(`* The busiest day was ${s.busiestDay.day}, with ${s.busiestDay.people} ${s.busiestDay.people === 1 ? 'person' : 'people'}.`);
    }
    if (s.popularHour) {
      lines.push(`* The most popular hour to play is ${s.popularHour}.`);
    }
    lines.push(`* ${s.lateNightVisits} ${s.lateNightVisits === 1 ? 'visit' : 'visits'} started between midnight and 5 AM.`);
    lines.push(`* Together, players spent ${s.totalHours.toFixed(1)} hours on campus. The average visit lasted ${s.avgVisitMin.toFixed(1)} minutes.`);
    lines.push(`* The longest single visit was ${s.longestVisitMin.toFixed(1)} minutes.`);
    lines.push(`* ${s.returningPct}% of players came back for more than one visit.`);
    lines.push(`* Players covered ${s.totalKm.toFixed(1)} km getting around, about ${s.trackLaps} laps of the UMass Track.`);
    if (s.bikeKm > 0) {
      lines.push(`* Bikes carried riders ${s.bikeKm.toFixed(1)} km.`);
    }
    if (s.skateKm > 0) {
      lines.push(`* Cale Makar skated ${s.skateKm.toFixed(1)} km.`);
    }
    if (s.topSpot) {
      lines.push(`* The most visited spot is ${s.topSpot.name} (${s.topSpot.visits} ${s.topSpot.visits === 1 ? 'visit' : 'visits'}).`);
    }
    if (s.mcguirkVisits > 0) {
      lines.push(`* ${s.mcguirkVisits} ${s.mcguirkVisits === 1 ? 'visit' : 'visits'} made it to McGuirk Alumni Stadium.`);
    }
    if (s.overlookVisits > 0) {
      lines.push(`* ${s.overlookVisits} ${s.overlookVisits === 1 ? 'visit' : 'visits'} took the elevator up to the Du Bois 26F Overlook.`);
    }
    if (s.topBar) {
      lines.push(`* The most popular downtown bar is ${s.topBar.name} (${s.topBar.visits} ${s.topBar.visits === 1 ? 'visit' : 'visits'}).`);
    }
    if (s.actions.beersDrunk > 0 || s.actions.blackouts > 0) {
      lines.push(`* Players drank ${s.actions.beersDrunk} beers and blacked out ${s.actions.blackouts} ${s.actions.blackouts === 1 ? 'time' : 'times'}.`);
    }
    if (s.topCharacter) {
      lines.push(`* The favorite character is ${s.topCharacter.name} (${s.topCharacter.picks} ${s.topCharacter.picks === 1 ? 'pick' : 'picks'}).`);
    }
    if (s.actions.busThanks > 0) lines.push(`* Riders thanked the PVTA driver ${s.actions.busThanks} times.`);
    if (s.actions.postcards > 0 || s.actions.hops > 0) {
      lines.push(`* Players snapped ${s.actions.postcards} postcards and jumped ${s.actions.hops} times.`);
    }
    if (s.actions.stadiumLights > 0) {
      lines.push(`* Stadium floodlights were toggled ${s.actions.stadiumLights} ${s.actions.stadiumLights === 1 ? 'time' : 'times'}.`);
    }
    lines.push(`* ${s.mobilePct}% of visits came from phones.`);
    if (s.countryCount > 0) {
      lines.push(`* Players joined from ${s.countryCount} ${s.countryCount === 1 ? 'country' : 'countries'}. Top: ${s.topCountries.join(', ')}.`);
    }
  }

  if (s.perDay.length > 0) {
    lines.push('', 'Per day:');
    lines.push('day          people  new  visits  hours  peak online');
    for (const d of s.perDay) {
      lines.push(
        `${d.day}  ${String(d.people).padStart(6)}  ${String(d.newPeople).padStart(3)}  ${String(d.visits).padStart(6)}  ${d.hours.toFixed(1).padStart(5)}  ${String(d.peakOnline).padStart(11)}`,
      );
    }
  }

  if (s.perHour.length > 0) {
    lines.push('', 'Per hour:');
    lines.push('hour              people  peak online');
    for (const h of s.perHour) {
      lines.push(`${h.hour}  ${String(h.people).padStart(6)}  ${String(h.peakOnline).padStart(11)}`);
    }
  }

  return lines.join('\n');
}
