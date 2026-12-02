import assert from 'node:assert/strict';
import test from 'node:test';
import { bikeAcceleration } from '../src/player/bike-physics';

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `Expected ${expected}, got ${actual}`);
}

test('pedaling on a 10% grade adds or subtracts the gravitational term', () => {
  near(bikeAcceleration(5, 0, 1, 0), 3.2);
  near(bikeAcceleration(5, 0.1, 1, 0), 2.219);
  near(bikeAcceleration(5, -0.1, 1, 0), 4.181);
});

test('a downhill bike accelerates while coasting until drag or braking slows it', () => {
  near(bikeAcceleration(2, -0.1, 0, 0), 0.443);
  near(bikeAcceleration(2, 0.1, 0, 0), -1.519);
  assert.ok(bikeAcceleration(10, -0.1, 0, 0) < 0);
  near(bikeAcceleration(2, -0.1, 0, 1), -7.557);
});
