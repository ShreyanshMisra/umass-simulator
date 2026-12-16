import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { TODO_ITEMS, TodoState } from '../src/ui/todo-state';
import { createDestinations } from '../src/world/destinations';
import type { ZonesData } from '../src/world/geodata';

const zones: ZonesData = JSON.parse(readFileSync(new URL('../public/world/zones.json', import.meta.url), 'utf8'));
const destinations = createDestinations(zones);

test('TodoState tracks curated campus highlights without duplicates', () => {
  const state = new TodoState(['pizza']);
  assert.equal(state.count, 1);
  assert.equal(state.total, 6);
  assert.equal(state.has('pizza'), true);
  assert.equal(state.complete('pizza'), false);
  assert.equal(state.complete('keg-stand'), true);
  assert.equal(state.count, 2);
  assert.deepEqual(state.values(), ['pizza', 'keg-stand']);
});

test('every Things to Do target resolves to a real campus travel destination', () => {
  assert.equal(TODO_ITEMS.length, 6);
  for (const item of TODO_ITEMS) {
    const resolvedId = item.targetId === 'mcguirk-tailgate' ? 'mcguirk-stadium' : item.targetId;
    assert.ok(destinations.resolve(resolvedId), `missing fast-travel destination for ${item.id}: ${resolvedId}`);
  }
});
