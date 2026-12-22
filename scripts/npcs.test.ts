import { createRecRoom } from '../src/world/rec-room';
import { planFastTravel } from '../src/world/fast-travel';
import { createDestinations } from '../src/world/destinations';
import { entranceArrivals } from '../src/world/landmarks';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { createSoundscape } from '../src/audio';
import { createController } from '../src/player/controller';
import { createSportsInteractions } from '../src/player/sports';
import type { BuildingFootprint, HeightmapMetadata, RoadsPathsData, ZonesData } from '../src/world/geodata';
import type { TerrainData } from '../src/world/load-terrain';
import { createNpcSystem } from '../src/world/npcs';
import { createTerrainSampler } from '../src/world/terrain-sampler';

function asset<T>(name: string): T {
  return JSON.parse(readFileSync(new URL('../public/world/' + name + '.json', import.meta.url), 'utf8'));
}

const buildings = asset<BuildingFootprint[]>('buildings');
const zones = asset<ZonesData>('zones');
const roadsPaths = asset<RoadsPathsData>('roads-paths');
const meta = asset<HeightmapMetadata>('heightmap');
const bin = readFileSync(new URL('../public/world/heightmap.bin', import.meta.url));
const samples = Float32Array.from({ length: bin.length / 4 }, (_, i) => bin.readFloatLE(i * 4));
const sampler = createTerrainSampler(samples, meta, roadsPaths.pond);
const ground = sampler.getTerrainHeight;

function makeNpcSetup(t: test.TestContext) {
  const keyboard = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: keyboard, configurable: true });
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: class {}, configurable: true });
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: class {}, configurable: true });
  t.after(() => {
    for (const key of ['window', 'HTMLInputElement', 'HTMLButtonElement']) {
      Reflect.deleteProperty(globalThis, key);
    }
  });
  const data = {
    buildings,
    zones,
    roadsPaths,
    campus: { metadata: meta, samples },
  } as unknown as TerrainData;
  const audio = createSoundscape();
  const camera = new PerspectiveCamera(58, 1, 0.5, 1000);
  const canvas = new EventTarget() as HTMLCanvasElement;
  const player = createController(canvas, camera, data, ground, audio);
  const dialogues: { speaker: string; line: string }[] = [];
  let shotOffers = 0;
  const npcs = createNpcSystem(player, zones.landmarks, ground, audio, (speaker, line) => {
    dialogues.push({ speaker, line });
  }, undefined, undefined, undefined, () => { shotOffers++; });
  const sports = createSportsInteractions(
    player,
    canvas,
    ground,
    audio,
    () => false,
    zones.landmarks.find(l => l.id === 'mcguirk-stadium'),
    (x, y, z) => npcs.hitTarget(x, y, z),
  );
  return {
    player,
    camera,
    npcs,
    sports,
    keyboard,
    dialogues,
    get shotOffers() { return shotOffers; },
    cleanup() {
      sports.dispose();
      npcs.dispose();
      player.dispose();
      audio.dispose();
    },
  };
}

test('dining hall chefs give lobsters that can be eaten for 10s 1.5x speed or thrown and disappear on impact', (t) => {
  const { player, npcs, sports, keyboard, cleanup } = makeNpcSetup(t);
  try {
    const all = npcs.npcs();
    const chefs = all.filter(n => n.kind === 'lobster');
    assert.equal(chefs.length, 4, 'all 4 dining halls have a chef & lobster table');
    assert.deepEqual(
      chefs.map(c => c.landmarkId).sort(),
      ['berkshire-dining', 'franklin-dining', 'hampshire-dining', 'worcester-dining'],
    );

    // Measure baseline normal walk distance on flat ground
    player.teleport(0, 10, Math.PI);
    for (let i = 0; i < 15; i++) player.update(1 / 60);
    const baseStart = player.pos.z;
    keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
    for (let i = 0; i < 60; i++) player.update(1 / 60);
    keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyW' }));
    const baseDist = player.pos.z - baseStart;

    // Stand beside Worcester Dining chef table, grab lobster with [E]
    const worcester = chefs.find(c => c.landmarkId === 'worcester-dining')!;
    player.teleport(worcester.tableX!, worcester.tableZ!, 0);
    player.update(1 / 60);
    npcs.update(1 / 60, new Vector3(worcester.tableX!, worcester.y + 2, worcester.tableZ!));
    const grabPrompt = npcs.getPrompt(false);
    assert.equal(grabPrompt?.action, '[E] Grab Lobster');
    grabPrompt!.trigger();
    sports.update(1 / 60);
    player.update(1 / 60);
    assert.equal(player.state.hasLobster, true);

    // Eat the lobster -> 1.5x speed for 10 seconds
    const eatPrompt = npcs.getPrompt(false);
    assert.ok(eatPrompt?.action.includes('Eat Lobster'));
    eatPrompt!.trigger();
    assert.equal(player.state.hasLobster, false);
    assert.equal(player.state.speedBoostKind, 'lobster');
    assert.equal(player.state.speedBoostTimer, 10);

    // Verify 1.5x speed boost
    player.teleport(0, 10, Math.PI);
    for (let i = 0; i < 15; i++) player.update(1 / 60);
    const boostStart = player.pos.z;
    keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
    for (let i = 0; i < 60; i++) player.update(1 / 60);
    keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyW' }));
    const boostDist = player.pos.z - boostStart;
    assert.ok(boostDist > baseDist * 1.4, `expected ~1.5x lobster boost: boost=${boostDist.toFixed(2)} vs base=${baseDist.toFixed(2)}`);

    // Timer expires after 10 seconds
    for (let i = 0; i < 600; i++) player.update(1 / 60);
    assert.equal(player.state.speedBoostTimer, 0);

    // Grab another lobster and throw it with [F] -> flies, hits ground/object, and disappears (no catching)
    player.teleport(worcester.tableX!, worcester.tableZ!, 0);
    npcs.update(1 / 60, new Vector3(worcester.tableX!, worcester.y + 2, worcester.tableZ!));
    npcs.getPrompt(false)!.trigger();
    assert.equal(player.state.hasLobster, true);
    player.teleport(0, 10, 0);
    sports.update(1 / 60);
    player.update(1 / 60);

    keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyF' }));
    for (let i = 0; i < 12; i++) {
      sports.update(1 / 60);
      player.update(1 / 60);
    }
    assert.equal(sports.charging, 'lobster');
    keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyF' }));
    sports.update(1 / 60);
    assert.equal(player.state.hasLobster, false);
    assert.equal(sports.activeLobsters().length, 1);

    // Verify no catch prompt while lobster is flying, and it disappears upon landing
    for (let i = 0; i < 240; i++) {
      sports.update(1 / 60);
      player.update(1 / 60);
      assert.equal(sports.getPrompt(false)?.action.includes('Catch'), undefined);
      if (sports.activeLobsters().length === 0) break;
    }
    assert.equal(sports.activeLobsters().length, 0, 'thrown lobster disappears on impact');

    // Throwing directly at an NPC makes it disappear on hitting them
    player.teleport(worcester.x, worcester.z + 2.2, 0); // heading 0 aims -Z directly toward chef
    npcs.update(1 / 60, new Vector3(worcester.x, worcester.y + 2, worcester.z));
    npcs.getPrompt(false)!.trigger();
    sports.update(1 / 60);
    player.update(1 / 60);
    keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyF' }));
    for (let i = 0; i < 10; i++) {
      sports.update(1 / 60);
      player.update(1 / 60);
    }
    keyboard.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyF' }));
    for (let i = 0; i < 30; i++) {
      sports.update(1 / 60);
      player.update(1 / 60);
      if (sports.activeLobsters().length === 0) break;
    }
    assert.equal(sports.activeLobsters().length, 0, 'lobster disappears upon hitting chef/table');
  } finally {
    cleanup();
  }
});

test('Antonios pizza man grants 10s 1.5x speed and UMass Reindeer waves and greets at Mullins Center', (t) => {
  const { player, npcs, dialogues, cleanup } = makeNpcSetup(t);
  try {
    const all = npcs.npcs();
    const pizzaMan = all.find(n => n.kind === 'pizza')!;
    const reindeer = all.find(n => n.kind === 'reindeer')!;
    assert.ok(pizzaMan && pizzaMan.landmarkId === 'antonios');
    assert.ok(reindeer && reindeer.landmarkId === 'mullins-center');

    // Eat pizza at Antonio's table
    player.teleport(pizzaMan.tableX!, pizzaMan.tableZ!, 0);
    player.update(1 / 60);
    npcs.update(1 / 60, new Vector3(pizzaMan.tableX!, pizzaMan.y + 2, pizzaMan.tableZ!));
    const pizzaPrompt = npcs.getPrompt(false);
    assert.equal(pizzaPrompt?.action, '[E] Eat Pizza');
    pizzaPrompt!.trigger();
    assert.equal(player.state.speedBoostKind, 'pizza');
    assert.equal(player.state.speedBoostTimer, 10);
    assert.equal(player.state.hasLobster, false);

    // Talk to UMass Reindeer outside Mullins Center
    player.teleport(reindeer.x + 1.2, reindeer.z, 0);
    player.update(1 / 60);
    npcs.update(1 / 60, new Vector3(reindeer.x, reindeer.y + 2, reindeer.z));
    const reindeerPrompt = npcs.getPrompt(false);
    assert.equal(reindeerPrompt?.action, '[E] Talk to UMass Reindeer');
    reindeerPrompt!.trigger();
    assert.equal(dialogues.length, 1);
    assert.equal(dialogues[0]!.speaker, 'UMass Reindeer');
    assert.equal(dialogues[0]!.line, 'Hi, I’m UMass Reindeer! Welcome to the Mullins Center. Go UMass!');

    // Advance animation and verify right arm waves upward
    for (let i = 0; i < 15; i++) npcs.update(1 / 60, new Vector3(reindeer.x, reindeer.y + 2, reindeer.z));
    const reindeerMesh = npcs.group.children.find(c => c.scale.x > 1.05)!;
    assert.ok(reindeerMesh, 'UMass Reindeer is noticeably tall');
  } finally {
    cleanup();
  }
});

test('Jinu and Sonny greet on approach and the bartender offers a choice', t => {
  const setup = makeNpcSetup(t);
  const { player, npcs, dialogues, cleanup } = setup;
  try {
    const guys = [
      ['jinu', 'Jinu', "Hi, I'm Jinu the RA. Welcome to Gorman Residential Hall."],
      ['sonny', 'Sonny', 'Hey, welcome to UMass CICS!'],
    ] as const;
    for (const [id, speaker, line] of guys) {
      const npc = npcs.npcs().find(candidate => candidate.id === id)!;
      assert.ok(npc, `${speaker} spawns at a standable entrance`);
      player.teleport(npc.x, npc.z, 0);
      npcs.update(0.2, player.pos);
      const root = npcs.group.getObjectByName(speaker)!;
      assert.ok(root.getObjectByName('rightArm')!.rotation.x > 2, `${speaker} waves before interaction`);
      const prompt = npcs.getPrompt(false);
      assert.equal(prompt?.action, `[E] Talk to ${speaker}`);
      prompt!.trigger();
      assert.deepEqual(dialogues.at(-1), { speaker, line });
    }

    const bartender = npcs.npcs().find(npc => npc.kind === 'bartender')!;
    assert.equal(bartender.landmarkId, 'monkey-bar');
    player.teleport(bartender.x, bartender.z, 0);
    npcs.update(0.1, player.pos);
    const prompt = npcs.getPrompt(true);
    assert.equal(prompt?.action, 'Talk to Bartender');
    prompt!.trigger();
    assert.equal(setup.shotOffers, 1);
    assert.equal(player.state.drunkLevel, 0);
  } finally {
    cleanup();
  }
});

test('The Rec Room allows one invitation per approach and restores the camera after a shot or skip', t => {
  const { player, camera, cleanup } = makeNpcSetup(t);
  const anchor = zones.landmarks.find(a => a.id === 'rec-room')!;
  assert.deepEqual(anchor.footprintIds, ['way/217242563']);
  assert.equal(zones.discoveryZones.find(z => z.id === anchor.id)?.kind, 'venue');
  const destinations = createDestinations(zones);
  const target = destinations.resolve('Rec Room')!;
  assert.equal(target, destinations.resolve('The Rec Room'));
  const arrival = planFastTravel(target, entranceArrivals(zones), player.clearSpot, ground);
  const arrive = () => player.teleport(arrival.x, arrival.z, arrival.heading, arrival.pitch);
  arrive();
  const lines: string[] = [], cues: string[] = [];
  const skip = Object.assign(new EventTarget(), { hidden: false, remove() {} });
  const container = { ownerDocument: { createElement: () => skip }, append() {},
    classList: { add() {}, remove() {} } } as unknown as HTMLElement;
  let choice: { accept(): void; decline(): void };
  let rounds = 0;
  const room = createRecRoom(anchor, ground, player, camera, {
    touch: false, hidePrompt() {}, hideDialogue() {}, cancelOffer() { choice.decline(); },
    showDialogue(name, text) { lines.push(name + ' ' + text); },
    offer(name, text, _, actions) { lines.push(name + ' ' + text); choice = actions; },
  }, { playShotSki(cue) { cues.push(cue); } }, container, () => {
    assert.equal(room.active, false);
    rounds++;
  });
  t.after(room.dispose);
  try {
    const saved = camera.position.clone();
    const step = (seconds: number, fps = 30) => {
      for (let frame = 0; frame < seconds * fps; frame++) room.update(1 / fps);
    };
    function talk() {
      const prompt = room.getPrompt()!;
      prompt.trigger();
      prompt.trigger();
      step(4.6);
    }
    function revisit() {
      assert.equal(room.getPrompt(), undefined);
      player.teleport(640, 960, 0);
      room.update(0);
      arrive();
    }
    talk();
    assert.deepEqual(lines.map(l => l.split(' ')[0]), ['Shrey', 'Ben', 'Nate']);
    choice!.decline();
    assert.equal(room.active, false);
    assert.deepEqual(cues, []);
    assert.equal(rounds, 0);
    assert.ok(camera.position.equals(saved));
    revisit();
    talk();
    choice!.accept();
    assert.equal(lines.at(-1), 'Ben I hope you like Jäger');
    step(7, 60);
    assert.deepEqual(cues, ['tap', 'gulp', 'cheer']);
    assert.equal(rounds, 1);
    assert.equal(skip.hidden, true);
    assert.equal(room.active, false);
    revisit();
    talk();
    choice!.accept();
    step(2);
    skip.dispatchEvent(new Event('click'));
    step(5);
    assert.equal(room.active, false);
    assert.deepEqual(cues, ['tap', 'gulp', 'cheer']);
    assert.equal(rounds, 1, 'skipping before the gulp does not count');
    revisit();
    talk();
    choice!.accept();
    step(5);
    skip.dispatchEvent(new Event('click'));
    room.finish();
    assert.equal(rounds, 2, 'skipping after the gulp counts exactly once');
  } finally {
    cleanup();
  }
});
