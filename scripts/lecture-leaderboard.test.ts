import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createLectureLeaderboard } from '../server/leaderboard.js';

test('lecture scores validate, persist in sorted order, and reset at midnight in New York', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lecture-board-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let now = Date.parse('2026-12-06T04:59:59Z');
  const options = { file: join(dir, 'lecture.json'), clock: () => now };
  const board = await createLectureLeaderboard(options);
  assert.equal(board.snapshot().day, '2026-12-05');
  assert.equal((await board.submit({ tag: 'BAD!', timeMs: 30_000 })).status, 400);
  assert.equal((await board.submit({ tag: 'BAD', timeMs: 24_999 })).status, 400);
  assert.equal((await board.submit({ tag: 'BAD', timeMs: 60_001 })).status, 400);
  assert.equal((await board.submit({ runId: '0'.repeat(32), tag: 'AB', timeMs: 30_000 })).status, 400);
  assert.equal((await board.submit({ runId: '0'.repeat(32), tag: 'ABC', timeMs: 60_000 })).status, 400);
  const results = await Promise.all([46_000, 42_000, 52_000, 54_000, 47_000, 39_000].map((timeMs, index) =>
    board.submit({ runId: String(index).repeat(32), tag: `AA${index}`, timeMs })));
  assert.ok(results.every(result => result.status === 201));
  assert.equal((await board.submit({ runId: 'a'.repeat(32), tag: 'TIE', timeMs: 52_000 })).status, 409);
  const reloaded = await createLectureLeaderboard(options);
  assert.equal((await reloaded.submit({ runId: '5'.repeat(32), tag: 'AA5', timeMs: 39_000 })).status, 200);
  assert.deepEqual(reloaded.snapshot().entries.map((entry: { timeMs: number }) => entry.timeMs), [39_000, 42_000, 46_000, 47_000, 52_000]);
  for (let i = 0; i < 5; i++) assert.equal(board.allowSubmission('ip-a'), true);
  assert.equal(board.allowSubmission('ip-a'), false);
  assert.equal(board.allowSubmission('ip-b'), true);
  now += 1000;
  assert.equal(board.allowSubmission('ip-a'), true);
  assert.deepEqual(board.snapshot(), { day: '2026-12-06', entries: [] });
  assert.equal((await board.submit({ day: '2026-12-05', runId: 'b'.repeat(32), tag: 'AAA', timeMs: 40_000 })).status, 409);
});

test('accepted scores survive a restart through the dedicated Postgres key', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lecture-db-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'lecture.json');
  const rows = new Map<string, string>();
  const db = {
    async loadKey(key: string) { return JSON.parse(rows.get(key) ?? 'null'); },
    async saveKey(key: string, json: string) { rows.set(key, json); },
  };
  const clock = () => Date.UTC(2026, 11, 5, 16);
  const local = await createLectureLeaderboard({ file, clock });
  await local.submit({ runId: 'a'.repeat(32), tag: 'AAA', timeMs: 45000 });
  const board = await createLectureLeaderboard({ file, clock, db });
  assert.deepEqual(board.snapshot(), local.snapshot());
  await Promise.all([35000, 40000].map((timeMs, i) =>
    board.submit({ runId: String(i).repeat(32), tag: 'BBB', timeMs })));
  assert.deepEqual([...rows.keys()], ['lecture-leaderboard']);
  assert.deepEqual((await createLectureLeaderboard({ file, clock })).snapshot(), board.snapshot());
  await rm(file);
  assert.deepEqual((await createLectureLeaderboard({ file, clock, db })).snapshot(), board.snapshot());
});

test('startup uses the local leaderboard when the Postgres read fails', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'lecture-db-fallback-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const options = { file: join(dir, 'lecture.json'), clock: () => Date.UTC(2026, 11, 5, 16) };
  const local = await createLectureLeaderboard(options);
  await local.submit({ runId: 'a'.repeat(32), tag: 'AAA', timeMs: 40000 });
  const error = new Error('Postgres temporarily unavailable');
  const log = t.mock.method(console, 'error', () => {});
  const restored = await createLectureLeaderboard({
    ...options,
    db: {
      async loadKey() { throw error; },
      async saveKey() {},
    },
  });
  assert.deepEqual(restored.snapshot(), local.snapshot());
  assert.equal(restored.snapshot().entries.length, 1);
  assert.equal(log.mock.calls[0]?.arguments[1], error);
});
