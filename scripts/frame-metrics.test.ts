import assert from 'node:assert/strict';
import test from 'node:test';
import { createFrameMetrics } from '../src/engine/frame-metrics';

test('frame cadence includes wait time and ignores pauses, CPU phases stay separate', () => {
  const frames = createFrameMetrics(true);
  frames.record(1, 4, 9);
  assert.equal(frames.record(17, 20, 25), 16);
  frames.pause();
  assert.equal(frames.record(1000, 1001, 1005), 0);
  const result = frames.summary();
  assert.equal(result.samples, 1);
  assert.equal(result.intervalMs.p95, 16);
  assert.equal(result.simulationMs.median, 3);
  assert.equal(result.drawMs.median, 5);
  frames.reset();
  assert.equal(frames.summary().samples, 0);
  frames.dispose();
});
