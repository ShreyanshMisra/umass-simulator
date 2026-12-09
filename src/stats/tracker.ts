import type { TimeOfDay } from '../engine/horizon-fog';
import type { CharacterId, SelectableCharacterId } from '../player';
import { isTelemetryDisabled, resolveStatsBaseUrl } from './config';

const VISITOR_KEY = 'umass_sim_visitor_id';
const HEARTBEAT_MS = 25_000;

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,80}$/.test(existing)) return existing;
    const created = randomId();
    localStorage.setItem(VISITOR_KEY, created);
    return created;
  } catch {
    return randomId();
  }
}

function detectMobile(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return coarse || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function createStatsTracker() {
  const baseUrl = resolveStatsBaseUrl();
  const disabled = baseUrl === undefined || isTelemetryDisabled();
  const endpoint = baseUrl !== undefined ? `${baseUrl}/api/stats` : '';
  const visitId = randomId();
  const visitorId = disabled ? '' : getOrCreateVisitorId();
  const isMobile = disabled ? false : detectMobile();

  let started = false;
  let disposed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let lastX = NaN;
  let lastZ = NaN;
  let justTeleported = false;

  // Pending delta buffers flushed on each heartbeat / pagehide.
  let activeSec = 0;
  let walkM = 0;
  let bikeM = 0;
  let skateM = 0;
  let hops = 0;
  let postcards = 0;
  let fastTravels = 0;
  let stadiumLights = 0;
  let busThanks = 0;
  let beersGrabbed = 0;
  let beersDrunk = 0;
  let blackouts = 0;
  const seenZones = new Set<string>();
  const pendingZones = new Set<string>();
  const coolerDeltas = new Map<string, { grabbed: number; drunk: number; blackouts: number }>();
  const characterSwitches: SelectableCharacterId[] = [];

  function hasPendingDeltas() {
    return (
      activeSec > 0 ||
      walkM > 0 ||
      bikeM > 0 ||
      skateM > 0 ||
      hops > 0 ||
      postcards > 0 ||
      fastTravels > 0 ||
      stadiumLights > 0 ||
      busThanks > 0 ||
      beersGrabbed > 0 ||
      beersDrunk > 0 ||
      blackouts > 0 ||
      pendingZones.size > 0 ||
      coolerDeltas.size > 0 ||
      characterSwitches.length > 0
    );
  }

  function drainPayload(
    event: 'start' | 'heartbeat' | 'leave',
    extra?: { mode?: 'play' | 'explore'; character?: SelectableCharacterId; timeOfDay?: TimeOfDay },
  ) {
    const coolers: Record<string, { grabbed: number; drunk: number; blackouts: number }> = {};
    for (const [spot, counts] of coolerDeltas) coolers[spot] = counts;
    const payload = {
      event,
      visitId,
      visitorId,
      isMobile,
      ...(extra ?? {}),
      activeSec: Number(activeSec.toFixed(2)),
      walkM: Number(walkM.toFixed(2)),
      bikeM: Number(bikeM.toFixed(2)),
      skateM: Number(skateM.toFixed(2)),
      hops,
      postcards,
      fastTravels,
      stadiumLights,
      busThanks,
      beersGrabbed,
      beersDrunk,
      blackouts,
      zones: [...pendingZones],
      coolers,
      characterSwitches: [...characterSwitches],
    };
    activeSec = 0;
    walkM = bikeM = skateM = 0;
    hops = postcards = fastTravels = stadiumLights = busThanks = 0;
    beersGrabbed = beersDrunk = blackouts = 0;
    pendingZones.clear();
    coolerDeltas.clear();
    characterSwitches.length = 0;
    return JSON.stringify(payload);
  }

  function send(body: string, useBeacon = false) {
    if (disabled || !endpoint) return;
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try {
        navigator.sendBeacon(endpoint, new Blob([body], { type: 'text/plain' }));
        return;
      } catch {
        // Fall through to keepalive fetch.
      }
    }
    if (typeof fetch === 'function') {
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body,
        keepalive: true,
      }).catch(() => undefined);
    }
  }

  function flush(event: 'heartbeat' | 'leave' = 'heartbeat', useBeacon = false) {
    if (disabled || !started) return;
    if (event === 'heartbeat' && !hasPendingDeltas() && document.visibilityState !== 'visible') return;
    send(drainPayload(event), useBeacon);
  }

  function onPageHide() {
    flush('leave', true);
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') flush('heartbeat', true);
  }

  function start(mode: 'play' | 'explore', character: SelectableCharacterId, timeOfDay: TimeOfDay) {
    if (disabled || disposed || started) return;
    started = true;
    send(drainPayload('start', { mode, character, timeOfDay }));
    timer = setInterval(() => flush('heartbeat', false), HEARTBEAT_MS);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  function recordZone(id: string) {
    if (disabled || !started || seenZones.has(id)) return;
    seenZones.add(id);
    pendingZones.add(id);
  }

  function syncDiscovered(discovered: ReadonlySet<string>) {
    if (disabled || !started) return;
    for (const id of discovered) recordZone(id);
  }

  function tick(
    dt: number,
    pos: { x: number; z: number },
    mode: 'walk' | 'bike' | 'skate',
    character: CharacterId,
    overlookId?: string,
    ridingBus = false,
  ) {
    if (disabled || !started || disposed) return;
    if (document.visibilityState === 'visible' && dt > 0 && dt <= 0.1) {
      activeSec += dt;
    }
    if (justTeleported || Number.isNaN(lastX)) {
      lastX = pos.x;
      lastZ = pos.z;
      justTeleported = false;
    } else {
      const dist = Math.hypot(pos.x - lastX, pos.z - lastZ);
      lastX = pos.x;
      lastZ = pos.z;
      if (!ridingBus && dist > 0 && dist <= 5) {
        if (mode === 'bike') bikeM += dist;
        else if (mode === 'skate' || character === 'makar') skateM += dist;
        else walkM += dist;
      }
    }
    if (overlookId) recordZone(overlookId);
  }

  function coolerEntry(spot: string) {
    let entry = coolerDeltas.get(spot);
    if (!entry) {
      entry = { grabbed: 0, drunk: 0, blackouts: 0 };
      coolerDeltas.set(spot, entry);
    }
    return entry;
  }

  return {
    visitId,
    start,
    tick,
    markTeleport() { justTeleported = true; },
    recordZone,
    syncDiscovered,
    recordHop() { if (!disabled && started) hops++; },
    recordPostcard() { if (!disabled && started) postcards++; },
    recordFastTravel() { if (!disabled && started) fastTravels++; },
    recordBusThanks() { if (!disabled && started) busThanks++; },
    recordStadiumLights() { if (!disabled && started) stadiumLights++; },
    recordBeerGrab(spot: string) {
      if (disabled || !started) return;
      beersGrabbed++;
      coolerEntry(spot).grabbed++;
    },
    recordBeerDrink(spot: string) {
      if (disabled || !started) return;
      beersDrunk++;
      coolerEntry(spot).drunk++;
    },
    recordBlackout(spot: string) {
      if (disabled || !started) return;
      blackouts++;
      coolerEntry(spot).blackouts++;
    },
    recordCharacterSwitch(id: SelectableCharacterId) {
      if (!disabled && started) characterSwitches.push(id);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (timer) clearInterval(timer);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (started) flush('leave', true);
    },
  };
}

export type StatsTracker = ReturnType<typeof createStatsTracker>;
