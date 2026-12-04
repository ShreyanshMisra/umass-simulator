import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, PerspectiveCamera } from 'three';
import { createSoundscape } from '../src/audio';
import { createBarInteractions } from '../src/player/bar';
import { createController } from '../src/player/controller';
import type { TerrainData } from '../src/world/load-terrain';
import type { DrunkOverlay } from '../src/ui/drunk-overlay';

function mockEnvironment(t: test.TestContext) {
  const keyboard = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: keyboard, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: class {}, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: class {}, configurable: true });
  t.after(() => {
    for (const key of ['window', 'HTMLInputElement', 'HTMLButtonElement']) {
      Reflect.deleteProperty(globalThis, key);
    }
  });
  return keyboard;
}

function mockOverlay(): DrunkOverlay & { lastAction: string; lastDetail: string; lastProgress: number } {
  const state = {
    touch: false,
    lastAction: '',
    lastDetail: '',
    lastProgress: 0,
    showPrompt(action: string, detail = '', progress = 0) {
      state.lastAction = action;
      state.lastDetail = detail;
      state.lastProgress = progress;
    },
    hidePrompt() {
      state.lastAction = '';
      state.lastDetail = '';
      state.lastProgress = 0;
    },
    setVignette() {},
    setBlackout() {},
    showMessage() {},
    showDialogue() {},
    hideDialogue() {},
    dispose() {},
  };
  return state;
}

test('coolers spawn around campus landmarks and outside every bar in one InstancedMesh', (t) => {
  const keyboard = mockEnvironment(t);
  const audio = createSoundscape();
  const camera = new PerspectiveCamera(58, 1, 0.5, 1000);
  const data = {
    buildings: [],
    zones: { landmarkFootprints: [] },
    roadsPaths: { pond: [] },
    campus: { metadata: { xMin: -1000, zMin: -1200, width: 241, height: 281, stepX: 10, stepZ: 10 } },
  } as unknown as TerrainData;
  const player = createController(new EventTarget() as HTMLCanvasElement, camera, data, () => 0, audio);
  const overlay = mockOverlay();
  const markers = [
    { landmark: 'the-spoke', kind: 'beer', position: [620, 0, 938] as [number, number, number] },
    { landmark: 'stackers', kind: 'beer', position: [576, 0, 1334] as [number, number, number] },
    { landmark: 'monkey-bar', kind: 'beer', position: [577, 0, 1323] as [number, number, number] },
    { landmark: 'mcmurphys', kind: 'beer', position: [538, 0, 1380] as [number, number, number] },
  ];
  const bar = createBarInteractions(player, markers, () => 0, audio, overlay);

  const key = (type: string, code: string) =>
    keyboard.dispatchEvent(Object.assign(new Event(type), { code, preventDefault() {} }));
  const step = (seconds: number, steps = Math.max(1, Math.round(seconds * 60))) => {
    const dt = seconds / steps;
    for (let i = 0; i < steps; i++) {
      bar.update(dt);
      player.update(dt);
    }
  };

  try {
    assert.ok(bar.object instanceof InstancedMesh);
    const spots = bar.spots();
    assert.equal(spots.length, 17);
    assert.equal(bar.object.count, 17);
    for (const barName of ['The Spoke Cooler', "Stacker's Cooler", 'Monkey Bar Cooler', "McMurphy's Cooler"]) {
      assert.ok(spots.some(s => s.name === barName), `missing ${barName}`);
    }

    // Move next to the first cooler (Campus Pond Cooler).
    const pondCooler = spots[0]!;
    player.teleport(pondCooler.x + 1, pondCooler.z, 0);
    step(0.05);
    assert.equal(overlay.lastAction, '[E] Grab Beer');

    // Empty hands: pressing E grabs immediately and shows bottle instances on the avatar.
    const cylBefore = (player.model.children[1] as InstancedMesh).count;
    key('keydown', 'KeyE');
    step(0.05);
    assert.equal(player.state.carriedBeers, 1);
    const cylWithBeer = (player.model.children[1] as InstancedMesh).count;
    assert.ok(cylWithBeer > cylBefore, 'held beer bottle cylinders should appear in hand');
    key('keyup', 'KeyE');
    step(0.05);

    // Quick taps while near cooler stock unlimited beers without accidentally drinking.
    for (let i = 0; i < 6; i++) {
      key('keydown', 'KeyE');
      step(0.06);
      key('keyup', 'KeyE');
      step(0.04);
    }
    assert.equal(player.state.carriedBeers, 7);
    assert.equal(player.state.beers, 0);

    // Hold E right next to cooler (>= tap window + 0.44s drink) drinks quickly.
    key('keydown', 'KeyE');
    step(0.70, 42);
    key('keyup', 'KeyE');
    assert.equal(player.state.carriedBeers, 6);
    assert.equal(player.state.beers, 1);
    assert.ok(player.state.drunkLevel >= 14);

    // Walk away, sprint + hop while holding E: early release aborts drink without consuming.
    player.teleport(0, 0, 0);
    step(0.05);
    assert.equal(overlay.lastAction, 'Hold [E] Drink Beer');
    key('keydown', 'KeyW');
    key('keydown', 'ShiftLeft');
    key('keydown', 'KeyE');
    step(0.20, 12);
    assert.ok(overlay.lastProgress > 0);
    key('keyup', 'KeyE');
    step(0.10, 6);
    assert.equal(player.state.carriedBeers, 6);
    assert.equal(player.state.beers, 1);

    // Hold E full quick duration while biking & moving to consume a beer on the bike.
    key('keydown', 'KeyB');
    key('keydown', 'Space');
    key('keydown', 'KeyE');
    step(0.55, 33);
    key('keyup', 'KeyE');
    assert.equal(player.state.mode, 'bike');
    assert.equal(player.state.carriedBeers, 5);
    assert.equal(player.state.beers, 2);
  } finally {
    bar.dispose();
    player.dispose();
    audio.dispose();
  }
});
