import {
  decodeSportState, encodeSportAction, inSportZone, SPORT_HOME, SPORT_MOVING, SPORTS_TICK_MS,
} from './protocol.js';

export type SportSnapshot = NonNullable<ReturnType<typeof decodeSportState>>;
type Position = { x: number; y: number; z: number };
interface Track { current: SportSnapshot; from: Position; at: number }

export function createLiveSports(send: (frame: ArrayBuffer) => boolean) {
  const tracks = new Map<number, Track>();
  const events: { frame: SportSnapshot; at: number }[] = [];
  let slot: number | undefined;

  function sample(kind: number, now: number) {
    const track = tracks.get(kind);
    if (!track) return;
    const { current, from, at } = track;
    const elapsed = now - at;
    if (current.phase === SPORT_HOME || elapsed > 400 && current.phase === SPORT_MOVING) return;
    const t = Math.min(1, Math.max(0, elapsed / SPORTS_TICK_MS));
    return {
      ...current,
      x: from.x + (current.x - from.x) * t,
      y: from.y + (current.y - from.y) * t,
      z: from.z + (current.z - from.z) * t,
    };
  }

  return {
    get slot() { return slot; },
    connect(id: number) { slot = id; },
    reset() {
      slot = undefined;
      tracks.clear();
      events.length = 0;
    },
    update(position: Position) {
      for (const [kind] of tracks) if (!inSportZone(position, kind)) tracks.delete(kind);
    },
    receive(frame: SportSnapshot, now: number) {
      if (slot === undefined) return;
      const last = tracks.get(frame.kind)?.current;
      const previous = last && last.phase === frame.phase && last.owner === frame.owner ? sample(frame.kind, now) : undefined;
      tracks.set(frame.kind, { current: frame, from: previous ?? frame, at: now });
      if (frame.event && (frame.seq !== last?.seq || !last.event)) events.push({ frame, at: now });
    },
    sample,
    events: (now = performance.now()) => events.splice(0).filter(event => now - event.at < 850).map(event => event.frame),
    action(kind: number, action: number, yaw?: number, charge?: number) {
      return slot !== undefined && send(encodeSportAction(kind, action, tracks.get(kind)?.current.seq ?? 0, yaw, charge));
    },
  };
}
export type LiveSports = ReturnType<typeof createLiveSports>;
