/**
 * Beer spots, drinking and the blackout/respawn sequence (roadmap Task 4.3).
 * Bar spots come from the sidewalk `beer` markers the hero builders record;
 * the Southwest courtyard cooler is placed here.
 */
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshLambertMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AudioSystem } from '../audio';
import type { DrunkOverlay } from '../ui/drunk-overlay';
import type { V3 } from '../world/landmarks/kit';
import type { createController } from './controller';
import { BLACKOUT_LEVEL, drinkBeer, drunkEffects, soberUp } from './drunk';

type Controller = ReturnType<typeof createController>;
type Marker = { landmark: string; kind: string; position: V3 };

interface Spot {
  name: string;
  /** First line of the blackout card when the last beer came from here. */
  blackout: string;
  x: number;
  z: number;
}

const BARS: Record<string, Omit<Spot, 'x' | 'z'>> = {
  'the-spoke': { name: 'The Spoke', blackout: 'BLACKED OUT AT THE SPOKE.' },
  stackers: { name: "Stacker's Pub", blackout: "TOO MANY AT STACKER'S." },
  'monkey-bar': { name: 'Monkey Bar', blackout: 'MONKEY BAR WINS AGAIN.' },
  mcmurphys: { name: "McMurphy's", blackout: "LAST CALL AT McMURPHY'S." },
};
const COOLER = { name: 'Southwest Cooler', blackout: 'THE SOUTHWEST COOLER WON.' };
/** Open ground in the Southwest courtyard between Kennedy and Coolidge towers. */
const COOLER_SITE: [number, number] = [-222, 528];

/** Where you wake up. `look` sets the facing on arrival. */
const RESPAWNS: { line: string; at: [number, number]; look: [number, number] }[] = [
  { line: 'Woke up on a Southwest bench.', at: [-205, 560], look: [-261, 548] },
  { line: 'Respawned by Campus Pond.', at: [10, 8], look: [-104, -43] },
  { line: 'Woke up on the Du Bois lawn.', at: [-70, -110], look: [-126, -139] },
  { line: 'Came to in the Mullins lot.', at: [-505, -235], look: [-550, -90] },
  { line: 'Woke up halfway up Orchard Hill.', at: [540, -250], look: [-126, -139] },
  { line: 'Woke up face down on Haigis Mall.', at: [30, 150], look: [74, 42] },
];

const REACH = 2.6;
const COOLDOWN = 1.1;
// Blackout timeline, seconds: stagger, fade to black, 2.5 s message beat, fade back in.
const STAGGER_END = 0.6;
const BLACK_AT = 1.8;
const BEAT_END = BLACK_AT + 2.5;
const AWAKE_AT = BEAT_END + 1.2;

function createCooler(): Mesh {
  const parts: [w: number, h: number, d: number, y: number, color: string][] = [
    [0.72, 0.4, 0.44, 0.2, '#881c1c'],
    [0.76, 0.08, 0.48, 0.44, '#f4ebd9'],
    [0.3, 0.04, 0.06, 0.5, '#f4ebd9'],
  ];
  const geometries = parts.map(([w, h, d, y, hex]) => {
    const box = new BoxGeometry(w, h, d).toNonIndexed();
    box.translate(0, y, 0);
    const { r, g, b } = new Color(hex);
    const count = box.getAttribute('position').count;
    box.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
    return box;
  });
  const geometry = mergeGeometries(geometries) as BufferGeometry;
  geometries.forEach((g) => g.dispose());
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'Southwest courtyard cooler';
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function createBarInteractions(
  player: Controller,
  markers: readonly Marker[],
  ground: (x: number, z: number) => number,
  camera: PerspectiveCamera,
  canvas: HTMLCanvasElement,
  audio: AudioSystem,
  overlay: DrunkOverlay,
) {
  const state = player.state;
  const spots: Spot[] = [];
  const cooler = createCooler();
  const coolerAt = player.clearSpot(...COOLER_SITE);
  if (coolerAt) {
    const [x, z] = coolerAt;
    cooler.position.set(x, ground(x, z), z);
    cooler.rotation.y = 0.4;
    spots.push({ ...COOLER, x, z });
  } else cooler.visible = false;

  // Bar markers arrive as each hero builder finishes; pick up new ones each frame.
  let seenMarkers = 0;
  function collectMarkers() {
    for (; seenMarkers < markers.length; seenMarkers++) {
      const { landmark, kind, position } = markers[seenMarkers]!;
      const bar = BARS[landmark];
      if (kind === 'beer' && bar) spots.push({ ...bar, x: position[0], z: position[2] });
    }
  }

  let cooldown = 0,
    near: Spot | undefined,
    lastSpot: Spot | undefined,
    blackoutClock = -1,
    lastRespawn = -1,
    disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  function drink() {
    if (!near || cooldown > 0 || blackoutClock >= 0) return;
    cooldown = COOLDOWN;
    lastSpot = near;
    state.beers++;
    state.drunkLevel = drinkBeer(state.drunkLevel);
    audio.playBottlePop();
    const gulp = setTimeout(() => {
      timers.delete(gulp);
      if (!disposed) audio.playGulp();
    }, 380);
    timers.add(gulp);
    if (state.drunkLevel >= BLACKOUT_LEVEL) {
      blackoutClock = 0;
      player.setFrozen(true);
      overlay.hidePrompt();
    }
  }

  function respawn() {
    let pick = Math.floor(Math.random() * RESPAWNS.length);
    if (pick === lastRespawn) pick = (pick + 1) % RESPAWNS.length;
    lastRespawn = pick;
    let choice = RESPAWNS[pick]!;
    let at = player.clearSpot(...choice.at);
    if (!at) {
      choice = RESPAWNS[1]!;
      at = player.clearSpot(...choice.at) ?? [state.position.x, state.position.z];
    }
    const [x, z] = at;
    player.teleport(x, z, Math.atan2(choice.look[0] - x, z - choice.look[1]));
    state.drunkLevel = 0;
    state.beers = 0;
    return choice.line;
  }

  function onKey(e: KeyboardEvent) {
    if (e.code !== 'KeyE' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    drink();
  }
  window.addEventListener('keydown', onKey);

  const screen = new Vector3();
  function placePrompt(spot: Spot) {
    screen.set(spot.x, ground(spot.x, spot.z) + 2.1, spot.z).project(camera);
    if (screen.z > 1 || Math.abs(screen.x) > 1.1 || Math.abs(screen.y) > 1.1) return overlay.hidePrompt();
    const x = ((screen.x + 1) / 2) * canvas.clientWidth,
      y = ((1 - screen.y) / 2) * canvas.clientHeight;
    overlay.showPrompt(x, y, spot.name);
  }

  /** Call after the player has moved and the camera is placed for this frame. */
  function update(dt: number) {
    collectMarkers();
    cooldown = Math.max(0, cooldown - dt);

    if (blackoutClock >= 0) {
      const before = blackoutClock;
      blackoutClock += dt;
      const t = blackoutClock;
      player.setStagger(t < BLACK_AT ? Math.min(1, t / STAGGER_END) : 0);
      if (before < BLACK_AT && t >= BLACK_AT) {
        const wake = respawn();
        overlay.showMessage([lastSpot?.blackout ?? 'BLACKED OUT.', wake]);
      }
      if (before < BEAT_END && t >= BEAT_END) overlay.showMessage(undefined);
      const fadeOut = Math.min(1, Math.max(0, (t - STAGGER_END) / (BLACK_AT - STAGGER_END)));
      const fadeIn = Math.min(1, Math.max(0, (t - BEAT_END) / (AWAKE_AT - BEAT_END)));
      overlay.setBlackout(t < BEAT_END ? fadeOut * fadeOut : 1 - fadeIn);
      overlay.setVignette(t < BLACK_AT ? drunkEffects(state.drunkLevel).vignette : 0);
      if (t >= AWAKE_AT) {
        blackoutClock = -1;
        player.setFrozen(false);
        overlay.setBlackout(0);
      }
      return;
    }

    state.drunkLevel = soberUp(state.drunkLevel, dt);
    if (state.drunkLevel === 0) state.beers = 0;
    overlay.setVignette(drunkEffects(state.drunkLevel).vignette);

    const { x, z } = state.position;
    let best = REACH * REACH;
    near = undefined;
    for (const spot of spots) {
      const d = (spot.x - x) ** 2 + (spot.z - z) ** 2;
      if (d < best) {
        best = d;
        near = spot;
      }
    }
    if (near) placePrompt(near);
    else overlay.hidePrompt();
  }

  return {
    object: cooler,
    update,
    drink,
    /** Beer spots found so far, for debugging. */
    spots: () => spots.map(({ name, x, z }) => ({ name, x, z })),
    dispose() {
      disposed = true;
      timers.forEach(clearTimeout);
      window.removeEventListener('keydown', onKey);
      cooler.geometry.dispose();
      (cooler.material as MeshLambertMaterial).dispose();
    },
  };
}
