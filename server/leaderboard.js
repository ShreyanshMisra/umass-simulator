import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultFile = fileURLToPath(new URL('./data/lecture-leaderboard.json', import.meta.url));
const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function lectureDay(now) {
  return dayFormat.format(now);
}

function validEntry(entry) {
  return typeof entry?.tag === 'string' && /^[A-Z0-9]{3}$/.test(entry.tag) &&
    Number.isInteger(entry.timeMs) && entry.timeMs >= 25_000 && entry.timeMs < 60_000;
}

/** @param {{file?: string, clock?: () => number, db?: {loadKey(key: string): Promise<any>, saveKey(key: string, json: string): Promise<void>}}} [options] */
export async function createLectureLeaderboard({
  file = process.env.STATS_FILE ? join(dirname(process.env.STATS_FILE), 'lecture-leaderboard.json') : defaultFile,
  clock = Date.now,
  db = undefined,
} = {}) {
  const key = 'lecture-leaderboard';
  let saved;
  let stored;
  try {
    stored = await db?.loadKey(key);
  } catch (error) {
    console.error('[lecture] Could not load Postgres leaderboard:', error);
  }
  try {
    const data = stored ?? JSON.parse(await readFile(file, 'utf8'));
    if (typeof data?.day === 'string' && Array.isArray(data.entries)) {
      saved = { day: data.day, entries: data.entries.filter(entry => validEntry(entry) && Number.isFinite(entry.at))
        .sort((a, b) => a.timeMs - b.timeMs || a.at - b.at).slice(0, 5) };
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[lecture] Could not load leaderboard:', error);
  }
  let queue = Promise.resolve();
  const limits = new Map();
  let windowStart = -Infinity;

  function snapshot(now = clock()) {
    const day = lectureDay(now);
    return saved?.day === day ? saved : { day, entries: [] };
  }

  function publicBoard(board) {
    return { day: board.day, entries: board.entries.map(({ tag, timeMs, at }) => ({ tag, timeMs, at })) };
  }

  return {
    snapshot: () => publicBoard(snapshot()),
    allowSubmission(ip) {
      const start = Math.floor(clock() / 60_000) * 60_000;
      if (start !== windowStart) {
        limits.clear();
        windowStart = start;
      }
      const attempts = limits.get(ip) ?? 0;
      if (attempts >= 5) return false;
      limits.set(ip, attempts + 1);
      return true;
    },
    submit(data) {
      if (!validEntry(data) || typeof data.runId !== 'string' || !/^[a-f0-9]{32}$/.test(data.runId)) return Promise.resolve({ status: 400, body: { error: 'Invalid arcade tag or time.' } });
      const result = queue.then(async () => {
        const at = clock();
        const board = snapshot(at);
        const prior = board.entries.find(entry => entry.runId === data.runId);
        if (prior && (!data.day || data.day === board.day)) {
          return { status: prior.timeMs === data.timeMs && prior.tag === data.tag ? 200 : 409, body: publicBoard(board) };
        }
        if ((data.day !== undefined && data.day !== board.day) ||
            (board.entries.length === 5 && data.timeMs >= board.entries[4].timeMs)) {
          return { status: 409, body: publicBoard(board) };
        }
        const entries = [...board.entries, { runId: data.runId, tag: data.tag, timeMs: data.timeMs, at }]
          .sort((a, b) => a.timeMs - b.timeMs || a.at - b.at).slice(0, 5);
        const next = { day: board.day, entries };
        const json = JSON.stringify(next);
        if (db) await db.saveKey(key, json);
        try {
          await mkdir(dirname(file), { recursive: true });
          await writeFile(`${file}.tmp`, json);
          await rename(`${file}.tmp`, file);
        } catch (error) {
          if (!db) throw error;
          console.error('[lecture] Could not save local leaderboard backup:', error);
        }
        saved = next;
        return { status: 201, body: publicBoard(next) };
      });
      queue = result.catch(() => {});
      return result;
    },
    flush: () => queue,
  };
}
