import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, PerspectiveCamera, Vector3 } from 'three';
import { createController } from '../src/player/controller';
import { createSoundscape } from '../src/audio';
import { CHERRY_BLOSSOM_HEX } from '../src/world/foliage/palette';
import { createCherryBlossomGeometry } from '../src/world/foliage/species';
import type { TerrainData } from '../src/world/load-terrain';

function makeMockData(): TerrainData {
  return {
    buildings: [],
    zones: {
      landmarkFootprints: [],
      athleticFields: {
        mcguirk: [
          [
            [-10, 40],
            [10, 40],
            [10, 80],
            [-10, 80],
          ],
        ],
      },
    },
    roadsPaths: { pond: [] },
    campus: { metadata: { xMin: -1000, zMin: -1000, width: 201, height: 201, stepX: 10, stepZ: 10 } },
  } as unknown as TerrainData;
}

test('spawn camera looks slightly upward, Cady double jumps, Makar leaves ice trail, and McGuirk field activates 1.5x Football mode', (t) => {
  const keyboard = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: keyboard, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: class {}, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: class {}, configurable: true });
  t.after(() => {
    for (const key of ['window', 'HTMLInputElement', 'HTMLButtonElement']) {
      Reflect.deleteProperty(globalThis, key);
    }
  });

  const audio = createSoundscape();
  const camera = new PerspectiveCamera(58, 1, 0.5, 1000);
  const player = createController(
    new EventTarget() as HTMLCanvasElement,
    camera,
    makeMockData(),
    () => 0,
    audio,
  );
  const key = (type: string, code: string) =>
    keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  try {
    // 1. Default character is Sam (student) and spawn camera tilts slightly upward.
    assert.equal(player.state.character, 'sam');
    assert.equal(player.state.selectedCharacter, 'sam');
    player.update(0);
    const dir = new Vector3();
    camera.getWorldDirection(dir);
    assert.ok(dir.y > 0.04, `expected upward camera tilt on spawn, got dir.y=${dir.y}`);

    // 1b. Switch to Sam the Minuteman mascot cleanly.
    const studentCylCount = (player.model.children[1] as InstancedMesh).count;
    player.setCharacter('minuteman');
    player.update(1 / 60);
    assert.equal(player.state.character, 'minuteman');
    assert.notEqual((player.model.children[1] as InstancedMesh).count, studentCylCount);

    // 2. Single jump for Sam / Minuteman (mid-air Space does not re-trigger upward velocity).
    key('keydown', 'Space');
    player.update(1 / 60);
    key('keyup', 'Space');
    const vyAfterFirst = player.state.velocity.y;
    for (let i = 0; i < 16; i++) player.update(1 / 60);
    key('keydown', 'Space');
    player.update(1 / 60);
    key('keyup', 'Space');
    assert.ok(player.state.velocity.y < vyAfterFirst, 'Sam cannot double jump mid-air');
    for (let i = 0; i < 60; i++) player.update(1 / 60);
    assert.equal(player.pos.y, 0);

    // 3. Cady Coleman double jump while airborne.
    player.setCharacter('cady');
    assert.equal(player.state.character, 'cady');
    key('keydown', 'Space');
    player.update(1 / 60);
    key('keyup', 'Space');
    for (let i = 0; i < 16; i++) player.update(1 / 60);
    const vyBeforeDouble = player.state.velocity.y;
    key('keydown', 'Space');
    player.update(1 / 60);
    key('keyup', 'Space');
    assert.ok(player.state.velocity.y > vyBeforeDouble + 2.0, 'Cady fires mid-air double jump');
    for (let i = 0; i < 80; i++) player.update(1 / 60);
    assert.equal(player.pos.y, 0);

    // 4. Cale Makar skating gear + hockey stick + temporary ice trail.
    const samCylCount = (player.model.children[1] as InstancedMesh).count;
    player.setCharacter('makar');
    player.update(1 / 60);
    assert.equal(player.state.character, 'makar');
    const makarCylCount = (player.model.children[1] as InstancedMesh).count;
    assert.notEqual(makarCylCount, samCylCount, 'character rig swaps distinct parts');
    key('keydown', 'KeyW');
    for (let i = 0; i < 40; i++) player.update(1 / 60);
    key('keyup', 'KeyW');
    assert.ok(player.trailMesh.count > 0, 'Cale Makar leaves temporary ice trail when skating');

    // Measure Makar normal walk distance vs Football Player on-field distance (1.5x faster).
    player.teleport(0, 0, Math.PI); // heading Math.PI moves toward +Z
    for (let i = 0; i < 20; i++) player.update(1 / 60);
    const walkStartZ = player.pos.z;
    key('keydown', 'KeyW');
    for (let i = 0; i < 60; i++) player.update(1 / 60);
    key('keyup', 'KeyW');
    const normalWalkDist = player.pos.z - walkStartZ;

    // 5. Stepping onto McGuirk field switches into Football Player, 1.5x speed & Stadium Pulse.
    player.teleport(0, 50, Math.PI);
    player.update(1 / 60);
    assert.equal(player.state.onFootballField, true);
    assert.equal(player.state.character, 'football');
    assert.ok(player.state.stadiumPulse > 0, 'stadium pulse activates on field');
    const fieldStartZ = player.pos.z;
    key('keydown', 'KeyW');
    for (let i = 0; i < 60; i++) player.update(1 / 60);
    key('keyup', 'KeyW');
    const fieldWalkDist = player.pos.z - fieldStartZ;
    assert.ok(
      fieldWalkDist > normalWalkDist * 1.4,
      `expected ~1.5x field speed: field=${fieldWalkDist.toFixed(2)} vs normal=${normalWalkDist.toFixed(2)}`,
    );

    // Stepping back off field restores previously selected character ('makar').
    player.teleport(0, 0, 0);
    player.update(1 / 60);
    assert.equal(player.state.onFootballField, false);
    assert.equal(player.state.character, 'makar');
  } finally {
    player.dispose();
    audio.dispose();
  }
});

test('Southwest cherry blossom geometry is well-formed pink ornamental tree', () => {
  assert.ok(CHERRY_BLOSSOM_HEX.length >= 3);
  const g = createCherryBlossomGeometry();
  const pos = g.getAttribute('position');
  const canopy = g.getAttribute('canopy');
  assert.ok(pos.count / 3 >= 60);
  let leaves = 0, wood = 0;
  for (let i = 0; i < pos.count; i += 3) {
    if (canopy.getX(i) === 1) leaves++;
    else wood++;
  }
  assert.ok(leaves > wood && wood > 0);
  g.dispose();
});
