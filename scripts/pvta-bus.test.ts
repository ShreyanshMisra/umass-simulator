import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PerspectiveCamera } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import type { RoadsPathsData } from '../src/world/geodata';
import type { TerrainData } from '../src/world/load-terrain';
import { createPvtaBusLoop, createPvtaGeometry } from '../src/world/pvta-bus';
import { createPvtaRoute } from '../src/world/pvta-route';
import { PVTA_CENTERLINE } from '../src/world/pvta-route-data';

test('PVTA route initializes on browsers without Array.prototype.at', () => {
  const original = Object.getOwnPropertyDescriptor(Array.prototype, 'at');
  Reflect.deleteProperty(Array.prototype, 'at');
  try {
    assert.ok(createPvtaRoute().length > 0);
  } finally {
    if (original) Object.defineProperty(Array.prototype, 'at', original);
  }
});

test('PVTA follows baked roads, pauses at all six stops, and starts half a loop apart', () => {
  const data: RoadsPathsData = JSON.parse(readFileSync(new URL('../public/world/roads-paths.json', import.meta.url), 'utf8'));
  const edges = new Set<string>();
  for (const road of data.roads) {
    for (let i = 1; i < road.points.length; i++) {
      edges.add(JSON.stringify([road.points[i - 1], road.points[i]]));
      edges.add(JSON.stringify([road.points[i], road.points[i - 1]]));
    }
  }
  for (const [i, point] of PVTA_CENTERLINE.entries()) {
    assert.ok(edges.has(JSON.stringify([point, PVTA_CENTERLINE[(i + 1) % PVTA_CENTERLINE.length]])));
  }
  const route = createPvtaRoute();
  assert.deepEqual(route.stops.map(stop => stop.name), [
    'Haigis Mall', 'Southwest', 'Mullins Center', 'Campus Center', 'Downtown Amherst', 'Amherst Town Common',
  ]);
  assert.equal(route.atTime(0).stop, 'Haigis Mall');
  assert.equal(route.atTime(4.99).speed, 0);
  assert.equal(route.atTime(5.01).stop, undefined);
  const dwells = new Map<string, number>();
  for (let i = 0; i < route.cycle * 20; i++) {
    const trip = route.atTime(i / 20);
    assert.ok(Number.isFinite(route.positionAt(trip.distance).x));
    if (trip.stop) dwells.set(trip.stop, (dwells.get(trip.stop) ?? 0) + 1);
  }
  assert.deepEqual([...dwells.values()], [100, 100, 100, 100, 100, 100]);
  assert.ok(Math.abs(route.atTime(route.secondPhase).distance - route.atTime(0).distance - route.length / 2) < 0.001);
  assert.equal(route.atTime(route.cycle).stop, 'Haigis Mall');
});

test('both buses fit the triangle budget and boarding keeps the player with the bus until curb exit', () => {
  const geometry = createPvtaGeometry();
  const triangles = 2 * (geometry.body.attributes.position!.count + 4 * geometry.wheels.attributes.position!.count) / 3 + 4;
  assert.ok(triangles < 1500, `PVTA fleet uses ${triangles} triangles`);
  geometry.body.dispose();
  geometry.wheels.dispose();

  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  const audio = createSoundscape(), camera = new PerspectiveCamera();
  const ground = () => 0;
  const data = {
    buildings: [], zones: { landmarkFootprints: [] }, roadsPaths: { pond: [] },
    campus: { metadata: { xMin: -1000, zMin: -1200, width: 241, height: 301, stepX: 10, stepZ: 10 } },
  } as unknown as TerrainData;
  const player = createController(new EventTarget() as HTMLCanvasElement, camera, data, ground, audio);
  let thanks = 0, line = '';
  let clock = 0;
  const loop = createPvtaBusLoop(ground, audio, () => { thanks++; }, (_, reply) => { line = reply; }, () => clock);
  try {
    const route = createPvtaRoute();
    const { x, z, fx, fz } = route.positionAt(route.stops[0]!.distance);
    player.teleport(x - fz * 4 + fx * 3, z + fx * 4 + fz * 3, 0);
    const board = loop.getPrompt(player, false);
    assert.equal(board?.action, '[E] Hop On PVTA Bus');
    board!.trigger();
    assert.equal(player.state.ridingBus, true);
    assert.equal(loop.thankDriver(), true);
    assert.equal(loop.thankDriver(), false);
    assert.equal(thanks, 1);
    assert.equal(line, 'Have a great day, Minuteman!');

    clock = route.cycle + 10;
    loop.update(0.1, player);
    assert.equal(loop.thankDriver(), false);
    loop.carryPlayer(player, 1 / 60);
    assert.ok(Math.hypot(player.pos.x - x, player.pos.z - z) > 10);
    const third = camera.position.clone();
    player.toggleView();
    loop.carryPlayer(player, 1 / 60);
    assert.ok(camera.position.distanceTo(third) > 8);
    const bus = { x: player.pos.x, z: player.pos.z };
    const exit = loop.getPrompt(player, true);
    assert.equal(exit?.action, 'Hop Off');
    exit!.trigger();
    assert.equal(player.state.ridingBus, false);
    assert.ok(Math.hypot(bus.x - player.pos.x, bus.z - player.pos.z) >= 4);
    assert.equal(player.pos.y, 0);
  } finally {
    loop.dispose();
    player.dispose();
    audio.dispose();
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
