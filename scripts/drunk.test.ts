import assert from 'node:assert/strict';
import test from 'node:test';
import { drinkBeer, drunkEffects, drunkTier, soberUp } from '../src/player/drunk';

test('beers add 14 to 18 points and accumulation caps at blackout', () => {
  assert.equal(drinkBeer(0, () => 0), 14);
  assert.equal(drinkBeer(0, () => 1), 18);
  let level = 0;
  for (let beer = 0; beer < 6; beer++) level = drinkBeer(level, () => 0.5);
  assert.equal(level, 96);
  assert.equal(drunkTier(level), 'sloppy');
  assert.equal(drinkBeer(level, () => 0.5), 100);
  assert.equal(drinkBeer(100, () => 0.5), 100);
});

test('sobering removes 0.6 points per second and stops at zero', () => {
  assert.equal(soberUp(21, 10), 15);
  assert.equal(soberUp(15, 0), 15);
  assert.ok(Math.abs(soberUp(15, 0.25) - 14.85) < 1e-9);
  assert.equal(soberUp(6, 10), 0);
  assert.equal(soberUp(6, 20), 0);
});

test('the tier changes at each exact threshold, with blackout starting at 100', () => {
  const cases = [
    [0, 'sober'], [0.01, 'tipsy'], [34.99, 'tipsy'], [35, 'buzzed'],
    [64.99, 'buzzed'], [65, 'drunk'], [79.99, 'drunk'], [80, 'sloppy'],
    [99.99, 'sloppy'], [100, 'blackout'],
  ] as const;
  for (const [level, tier] of cases) assert.equal(drunkTier(level), tier);
});

test('effects ramp from zero at their tier boundaries', () => {
  assert.ok(Object.values(drunkEffects(0)).every(value => value === 0));
  assert.equal(drunkEffects(35).vignette, 0);
  assert.ok(drunkEffects(36).vignette > 0);
  assert.equal(drunkEffects(65).chroma, 0);
  assert.ok(drunkEffects(66).chroma > 0);
  assert.equal(drunkEffects(80).blur, 0);
  assert.equal(drunkEffects(80).wave, 0);
  assert.equal(drunkEffects(90).blur, 0.5);
  assert.equal(drunkEffects(90).wave, 0.5);
});
