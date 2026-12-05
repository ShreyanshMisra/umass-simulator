import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapeStick, STICK_DEADZONE } from '../src/player/touch-controls';

test('stick deadzone swallows micro-tremors', () => {
  assert.deepEqual(shapeStick(STICK_DEADZONE * 0.9, 0), [0, 0]);
});

test('stick ramps smoothly and reaches full deflection', () => {
  const [, slow] = shapeStick(0, 0.3);
  const [, mid] = shapeStick(0, 0.6);
  const [, full] = shapeStick(0, 1);
  assert.ok(slow > 0 && slow < 0.3);
  assert.ok(mid > slow && mid < 0.6);
  assert.ok(Math.abs(full - 1) < 1e-9);
});

test('stick preserves direction', () => {
  const [x, y] = shapeStick(0.5, 0.5);
  assert.ok(Math.abs(x - y) < 1e-9);
});
