/**
 * Beer coolers, grab/carry inventory, quick hold-to-drink, and the blackout/respawn sequence.
 * Coolers sit outside every downtown bar (from landmark `beer` markers) and near major
 * campus landmarks & residential quads. All coolers render in a single InstancedMesh.
 */
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AudioSystem } from '../audio';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { DrunkOverlay } from '../ui/drunk-overlay';
import type { LandmarkAnchor } from '../world/geodata';
import type { V3 } from '../world/landmarks/kit';
import { DEFAULT_PITCH, UPWARD_SPAWN_PITCH, type createController } from './controller';
import { BLACKOUT_LEVEL, drinkBeer, drunkEffects, soberUp } from './drunk';

type Controller = ReturnType<typeof createController>;
type Marker = { landmark: string; kind: string; position: V3 };

interface Spot {
  name: string;
  /** First line of the blackout card when the last beer came from here. */
  blackout: string;
  x: number;
  z: number;
  downtown?: boolean;
}

export interface CoolerSite {
  name: string;
  blackout: string;
  at: [number, number];
  yaw: number;
}

const BARS: Record<string, { name: string; blackout: string }> = {
  'the-spoke': { name: 'The Spoke Cooler', blackout: 'BLACKED OUT AT THE SPOKE.' },
  stackers: { name: "Stacker's Cooler", blackout: "TOO MANY AT STACKER'S." },
  'monkey-bar': { name: 'Monkey Bar Cooler', blackout: 'MONKEY BAR WINS AGAIN.' },
  mcmurphys: { name: "McMurphy's Cooler", blackout: "LAST CALL AT McMURPHY'S." },
};

const CAMPUS_COOLERS: CoolerSite[] = [
  { name: 'Campus Pond Cooler', blackout: 'CAMPUS POND CHILLED YOU OUT.', at: [-16, -2], yaw: 0.45 },
  { name: 'Old Chapel Cooler', blackout: 'OLD CHAPEL STOPPED TOLLING.', at: [-82, -38], yaw: 1.7 },
  { name: 'Du Bois Cooler', blackout: 'SHUSHED AT DU BOIS.', at: [-64, -138], yaw: 1.6 },
  { name: 'Fine Arts Cooler', blackout: 'BLACKED OUT AT FINE ARTS.', at: [35, 108], yaw: 0.3 },
  { name: 'Student Union Cooler', blackout: 'OUT COLD AT STUDENT UNION.', at: [-34, -238], yaw: 0.35 },
  { name: 'Campus Center Cooler', blackout: 'DOWN ON CAMPUS CENTER PLAZA.', at: [-16, -296], yaw: 1.85 },
  { name: 'Haigis Mall Cooler', blackout: 'PASSED OUT ON HAIGIS MALL.', at: [68, 225], yaw: 0.3 },
  { name: 'Mullins Cooler', blackout: 'OVERTIME AT MULLINS CENTER.', at: [-486, -88], yaw: 1.5 },
  { name: 'Southwest Cooler', blackout: 'THE SOUTHWEST COOLER WON.', at: [-222, 528], yaw: 0.4 },
  { name: 'Honors College Cooler', blackout: 'DROPPED HONORS OUTSIDE CHC.', at: [-305, 88], yaw: 0.5 },
  { name: 'Orchard Hill Cooler', blackout: 'ROLLED DOWN ORCHARD HILL.', at: [615, -365], yaw: -0.6 },
  { name: 'Central Cooler', blackout: 'LOST IN CENTRAL.', at: [475, -60], yaw: -1.1 },
  { name: 'Northeast Cooler', blackout: 'NORTHEAST NIGHTS WIN.', at: [128, -685], yaw: 2.1 },
];

const FALLBACK_SPOT: Spot = { name: 'Campus Cooler', blackout: 'BLACKED OUT ON CAMPUS.', x: 0, z: 0 };

/** Where you wake up. `look` sets the facing on arrival. */
const RESPAWNS: { line: string; at: [number, number]; look: [number, number] }[] = [
  { line: 'Woke up on a Southwest bench.', at: [-205, 560], look: [-261, 548] },
  { line: 'Respawned by Campus Pond.', at: [10, 8], look: [-104, -43] },
  { line: 'Woke up on the Du Bois lawn.', at: [-70, -110], look: [-126, -139] },
  { line: 'Came to in the Mullins lot.', at: [-505, -235], look: [-550, -90] },
  { line: 'Woke up halfway up Orchard Hill.', at: [540, -250], look: [-126, -139] },
  { line: 'Woke up face down on Haigis Mall.', at: [30, 150], look: [74, 42] },
];

const GREEN_RESPAWN_LINES = [
  'Woke up on a Southwest bench. The midterm moved on.',
  'Lost track of time by Campus Pond. The geese kept receipts.',
  'Woke up on the Du Bois lawn. Still technically studying.',
  'Came to in the Mullins lot. The Zamboni had questions.',
  'Woke up on Orchard Hill with a bag of dining hall snacks.',
  'Woke up on Haigis Mall. Missed the bus again.',
];

const PUFF_DURATION = 0.9;
const REACH = 3.0;
const TAP_GRAB_WINDOW = 0.16;
const DRINK_HOLD_TIME = 0.44;
const GRAB_ANIM_TIME = 0.30;
const DRINK_FINISH_TIME = 0.22;
// Blackout timeline, seconds: stagger, fade to black, 2.5 s message beat, fade back in.
const STAGGER_END = 0.6;
const BLACK_AT = 1.8;
const BEAT_END = BLACK_AT + 2.5;
const AWAKE_AT = BEAT_END + 1.2;

function createCoolerGeometry(): BufferGeometry {
  const parts: [BufferGeometry, number, number, number, string][] = [
    [new BoxGeometry(0.72, 0.05, 0.42), 0, 0.025, 0, '#2a221d'],
    [new BoxGeometry(0.76, 0.38, 0.46), 0, 0.24, 0, '#881c1c'],
    [new BoxGeometry(0.80, 0.08, 0.50), 0, 0.47, 0, '#f4ebd9'],
    [new BoxGeometry(0.30, 0.14, 0.02), 0, 0.25, 0.235, '#f4ebd9'],
    [new BoxGeometry(0.16, 0.06, 0.04), 0, 0.43, 0.255, '#d6cfc0'],
    [new BoxGeometry(0.04, 0.05, 0.22), -0.40, 0.36, 0, '#e4d8c0'],
    [new BoxGeometry(0.04, 0.05, 0.22), 0.40, 0.36, 0, '#e4d8c0'],
    [new CylinderGeometry(0.032, 0.032, 0.11, 8), 0.25, 0.565, 0.10, '#c23426'],
    [new CylinderGeometry(0.032, 0.032, 0.11, 8), 0.17, 0.565, 0.13, '#d4a240'],
  ];
  const geometries = parts.map(([raw, x, y, z, hex]) => {
    const g = raw.toNonIndexed();
    raw.dispose();
    g.translate(x, y, z);
    const { r, g: gr, b } = new Color(hex);
    const count = g.getAttribute('position').count;
    g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, gr, b]).flat(), 3));
    return g;
  });
  const merged = mergeGeometries(geometries) as BufferGeometry;
  geometries.forEach((g) => g.dispose());
  return merged;
}

export interface SecondaryPrompt {
  action: string;
  detail: string;
  trigger: () => void;
  availableWithBeer?: boolean;
  progress?: number;
  accent?: 'catch';
  transport?: true;
}

export interface BarStatsHooks {
  onGrab?: (spot: string) => void;
  onDrink?: (spot: string) => void;
  onBlackout?: (spot: string) => void;
  onRespawn?: () => void;
  onDowntownRecovery?: () => void;
}

export function createBarInteractions(
  player: Controller,
  markers: readonly Marker[],
  ground: (x: number, z: number) => number,
  audio: AudioSystem,
  overlay: DrunkOverlay,
  inputPaused = () => false,
  anchors: readonly LandmarkAnchor[] = [],
  secondaryInteract?: () => SecondaryPrompt | undefined,
  stats?: BarStatsHooks,
  nearMysteryMachine = () => false,
  tailgateCooler?: CoolerSite,
) {
  const state = player.state;
  const spots: Spot[] = [];
  const maxCoolers = CAMPUS_COOLERS.length + Object.keys(BARS).length + Number(Boolean(tailgateCooler));
  const coolers = new InstancedMesh(createCoolerGeometry(), patchHorizonFog(new MeshLambertMaterial({ vertexColors: true }), { rough: 0.38 }), maxCoolers);
  coolers.name = 'Beer coolers';
  coolers.castShadow = coolers.receiveShadow = true;
  coolers.frustumCulled = false;

  const instancePose = new Object3D();
  let instanceCount = 0;

  function placeCooler(spot: Spot, yaw: number) {
    spots.push(spot);
    if (instanceCount >= maxCoolers) return;
    instancePose.position.set(spot.x, ground(spot.x, spot.z), spot.z);
    instancePose.rotation.set(0, yaw, 0);
    instancePose.updateMatrix();
    coolers.setMatrixAt(instanceCount++, instancePose.matrix);
    coolers.count = instanceCount;
    coolers.instanceMatrix.needsUpdate = true;
  }

  for (const site of tailgateCooler ? [...CAMPUS_COOLERS, tailgateCooler] : CAMPUS_COOLERS) {
    const clear = player.clearSpot(...site.at);
    if (!clear) continue;
    placeCooler({ name: site.name, blackout: site.blackout, x: clear[0], z: clear[1] }, site.yaw);
  }

  // Bar markers arrive as each hero builder finishes; pick up new ones each frame.
  let seenMarkers = 0;
  function collectMarkers() {
    for (; seenMarkers < markers.length; seenMarkers++) {
      const { landmark, kind, position } = markers[seenMarkers]!;
      const bar = BARS[landmark];
      if (kind !== 'beer' || !bar) continue;
      const [x, , z] = position;
      const anchor = anchors.find((a) => a.id === landmark);
      const yaw = anchor ? Math.atan2(x - anchor.x, z - anchor.z) : 0;
      placeCooler({ ...bar, x, z, downtown: true }, yaw);
    }
  }
  collectMarkers();

  let near: Spot | undefined,
    lastSpot: Spot | undefined,
    blackoutClock = -1,
    greenout = false,
    haze = 0,
    puffClock = -1,
    lastRespawn = -1,
    grabClock = -1,
    drinkClock = 0,
    drinkFinishClock = -1,
    eHeld = false,
    eHoldClock = 0,
    eConsumedByGrab = false,
    eDrinkActive = false,
    eFinishedThisHold = false,
    autoDrinking = false,
    poppedThisDrink = false,
    gulpedThisDrink = false;
  const beerOrigins: Spot[] = [];

  function grabFrom(spot: Spot | undefined = near) {
    if (inputPaused() || !spot || blackoutClock >= 0) return;
    state.carriedBeers++;
    beerOrigins.push(spot);
    lastSpot = spot;
    grabClock = 0;
    audio.playGrabBeer();
    stats?.onGrab?.(spot.name);
  }

  function startDrinkNow() {
    if (inputPaused() || blackoutClock >= 0 || state.carriedBeers <= 0) return;
    if (eDrinkActive || autoDrinking) return;
    autoDrinking = true;
    drinkClock = 0;
    drinkFinishClock = -1;
    poppedThisDrink = gulpedThisDrink = false;
  }

  function startBlackout(green: boolean) {
    blackoutClock = 0;
    greenout = green;
    cancelHold();
    state.puffsRemaining = 0;
    player.setFrozen(true);
    overlay.hidePrompt();
  }

  function canUseJoint() {
    return !state.ridingBus && state.mode === 'walk' && !state.swimming && !state.hasFootball && !state.hasBasketball && !state.hasLobster;
  }

  function dispenseJoint() {
    if (!canUseJoint() || state.puffsRemaining || !nearMysteryMachine()) return false;
    state.puffsRemaining = 3;
    autoDrinking = false;
    audio.playGrabBeer();
    return true;
  }

  function finishPuff() {
    puffClock = -1;
    eFinishedThisHold = true;
    const strength = state.puffsRemaining === 3 ? 36 : 34;
    state.puffsRemaining--;
    state.drunkLevel = Math.min(BLACKOUT_LEVEL, state.drunkLevel + strength);
    haze = Math.min(state.drunkLevel, haze + strength);
    audio.playPuff(false);
    if (state.puffsRemaining === 0 || state.drunkLevel >= BLACKOUT_LEVEL) startBlackout(true);
  }

  function showVignette(level: number) {
    overlay.setVignette(Math.max(drunkEffects(level).vignette, Math.min(0.36, haze * 0.008)), haze > 0);
  }

  function applyDrink(spot: Spot, beers: number, level: number) {
    lastSpot = spot;
    state.beers += beers;
    state.drunkLevel = Math.min(BLACKOUT_LEVEL, level);
    for (let i = 0; i < beers; i++) stats?.onDrink?.(spot.name);
    if (state.drunkLevel >= BLACKOUT_LEVEL) {
      startBlackout(false);
      stats?.onBlackout?.(spot.name);
    }
  }

  function completeDrink() {
    if (state.carriedBeers <= 0) return;
    state.carriedBeers--;
    const spot = beerOrigins.shift() ?? near ?? lastSpot ?? FALLBACK_SPOT;
    drinkClock = 0;
    drinkFinishClock = 0;
    eDrinkActive = false;
    autoDrinking = false;
    eFinishedThisHold = true;
    applyDrink(spot, 1, drinkBeer(state.drunkLevel));
  }

  function drinkGreenTeaShot() {
    if (inputPaused() || blackoutClock >= 0) return false;
    cancelHold();
    drinkClock = 0;
    drinkFinishClock = 0;
    audio.playGrabBeer();
    audio.playGulp();
    const spot = { ...BARS['monkey-bar']!, x: player.pos.x, z: player.pos.z, downtown: true };
    applyDrink(spot, 3, state.drunkLevel + 48 + Math.random() * 6);
    return true;
  }

  function drinkRound(beers: number, spot: Omit<Spot, 'x' | 'z'>) {
    if (inputPaused() || blackoutClock >= 0) return;
    cancelHold();
    let level = state.drunkLevel;
    for (let i = 0; i < beers; i++) level = drinkBeer(level);
    applyDrink({ ...spot, x: player.pos.x, z: player.pos.z }, beers, level);
  }

  function respawn() {
    let pick = Math.floor(Math.random() * RESPAWNS.length);
    if (pick === lastRespawn) pick = (pick + 1) % RESPAWNS.length;
    lastRespawn = pick;
    let choice = RESPAWNS[pick]!;
    let at = player.clearSpot(...choice.at);
    if (!at) {
      pick = 1;
      choice = RESPAWNS[pick]!;
      at = player.clearSpot(...choice.at) ?? [state.position.x, state.position.z];
    }
    const [x, z] = at;
    const pitch = pick === 1 || pick === 2 ? UPWARD_SPAWN_PITCH : DEFAULT_PITCH;
    stats?.onRespawn?.();
    player.teleport(x, z, Math.atan2(choice.look[0] - x, z - choice.look[1]), pitch);
    player.randomizeBikeColor();
    state.drunkLevel = 0;
    state.beers = 0;
    state.carriedBeers = 0;
    state.puffsRemaining = 0;
    haze = 0;
    beerOrigins.length = 0;
    grabClock = drinkFinishClock = -1;
    drinkClock = 0;
    return greenout ? GREEN_RESPAWN_LINES[pick]! : choice.line;
  }

  function cancelHold() {
    puffClock = -1;
    eHeld = false;
    eHoldClock = 0;
    eConsumedByGrab = false;
    eDrinkActive = false;
    eFinishedThisHold = false;
    autoDrinking = false;
  }

  function onKeyDown(e: KeyboardEvent) {
    if (inputPaused() || blackoutClock >= 0 || e.code !== 'KeyE' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    beginInteraction();
  }

  function hasPriority(extra: SecondaryPrompt) {
    return Boolean(extra && (extra.transport || extra.accent === 'catch' ||
      (state.puffsRemaining > 0 && extra.availableWithBeer)));
  }

  function beginInteraction() {
    if (inputPaused() || blackoutClock >= 0 || eHeld) return;
    eHeld = true;
    eHoldClock = 0;
    eDrinkActive = false;
    eConsumedByGrab = false;
    eFinishedThisHold = false;
    const extra = secondaryInteract?.();
    if (extra && hasPriority(extra)) {
      extra.trigger();
      eConsumedByGrab = true;
    } else if (canUseJoint() && state.puffsRemaining > 0) {
      autoDrinking = false;
      drinkClock = 0;
      puffClock = 0;
      eConsumedByGrab = true;
      audio.playPuff(true);
    } else if (dispenseJoint()) {
      eConsumedByGrab = true;
    } else if (extra?.availableWithBeer) {
      extra.trigger();
      eConsumedByGrab = true;
    } else if (near) {
      // Empty hands grab right away; holding beers lets a quick tap grab more or a hold chug.
      if (state.carriedBeers === 0) {
        grabFrom(near);
        eConsumedByGrab = true;
      }
    } else if (extra && state.carriedBeers === 0) {
      extra.trigger();
      eConsumedByGrab = true;
    } else if (state.carriedBeers > 0) {
      eDrinkActive = true;
      drinkClock = 0;
      drinkFinishClock = -1;
      poppedThisDrink = gulpedThisDrink = false;
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.code === 'KeyE') endInteraction();
  }

  function endInteraction(touchTap = false) {
    puffClock = -1;
    if (touchTap && eHeld && eDrinkActive && !near && !eFinishedThisHold &&
        drinkClock * DRINK_HOLD_TIME < TAP_GRAB_WINDOW) autoDrinking = true;
    if (eHeld && near && !eConsumedByGrab && !eDrinkActive && !eFinishedThisHold && eHoldClock < TAP_GRAB_WINDOW) {
      grabFrom(near);
    }
    eHeld = false;
    eHoldClock = 0;
    eConsumedByGrab = false;
    eDrinkActive = false;
    eFinishedThisHold = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', cancelHold);

  function promptAction() {
    if (inputPaused() || blackoutClock >= 0) return;
    const extra = secondaryInteract?.();
    if (extra && hasPriority(extra)) extra.trigger();
    else if (canUseJoint() && state.puffsRemaining > 0) return;
    else if (dispenseJoint()) return;
    else if (extra?.availableWithBeer) extra.trigger();
    else if (near) grabFrom(near);
    else if (extra && state.carriedBeers === 0) extra.trigger();
    else if (state.carriedBeers > 0) startDrinkNow();
  }

  /** Advance beer coolers, holds, drinking animations and blackout state. */
  function update(dt: number) {
    collectMarkers();

    if (inputPaused() || state.ridingBus) cancelHold();

    if (blackoutClock >= 0) {
      const before = blackoutClock;
      blackoutClock += dt;
      const t = blackoutClock;
      player.setStagger(t < BLACK_AT ? Math.min(1, t / STAGGER_END) : 0);
      if (before < BLACK_AT && t >= BLACK_AT) {
        const wake = respawn();
        overlay.showMessage([greenout ? 'GREENED OUT...' : lastSpot?.blackout ?? 'BLACKED OUT.', wake]);
      }
      if (before < BEAT_END && t >= BEAT_END) overlay.showMessage(undefined);
      const fadeOut = Math.min(1, Math.max(0, (t - STAGGER_END) / (BLACK_AT - STAGGER_END)));
      const fadeIn = Math.min(1, Math.max(0, (t - BEAT_END) / (AWAKE_AT - BEAT_END)));
      overlay.setBlackout(t < BEAT_END ? fadeOut * fadeOut : 1 - fadeIn, greenout);
      showVignette(t < BLACK_AT ? state.drunkLevel : 0);
      if (t >= AWAKE_AT) {
        blackoutClock = -1;
        player.setFrozen(false);
        overlay.setBlackout(0);
        if (!greenout && lastSpot?.downtown) stats?.onDowntownRecovery?.();
        greenout = false;
      }
      player.setBeerPose({ hasBeer: false, grabAnim: 0, drinkAnim: 0, drinkFinish: 0 });
      return;
    }

    state.drunkLevel = soberUp(state.drunkLevel, dt);
    if (state.drunkLevel === 0) state.beers = 0;
    haze = Math.min(haze, state.drunkLevel);
    showVignette(state.drunkLevel);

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

    if (puffClock >= 0) {
      if (!canUseJoint()) puffClock = -1;
      else {
        puffClock += dt / PUFF_DURATION;
        if (puffClock >= 1 - 1e-8) finishPuff();
      }
    }
    if (blackoutClock >= 0) return;

    if (grabClock >= 0) {
      grabClock += dt / GRAB_ANIM_TIME;
      if (grabClock >= 1) grabClock = -1;
    }
    if (drinkFinishClock >= 0) {
      drinkFinishClock += dt / DRINK_FINISH_TIME;
      if (drinkFinishClock >= 1) drinkFinishClock = -1;
    }

    if (eHeld && near && !eConsumedByGrab && !eDrinkActive && !eFinishedThisHold) {
      eHoldClock += dt;
      if (eHoldClock >= TAP_GRAB_WINDOW && state.carriedBeers > 0) {
        eDrinkActive = true;
        drinkClock = 0;
        drinkFinishClock = -1;
        poppedThisDrink = gulpedThisDrink = false;
      }
    }

    const drinking = (eDrinkActive || autoDrinking) && state.carriedBeers > 0;
    if (drinking) {
      drinkClock += dt / DRINK_HOLD_TIME;
      if (drinkClock >= 0.25 && !poppedThisDrink) {
        poppedThisDrink = true;
        audio.playBottlePop();
      }
      if (drinkClock >= 0.62 && !gulpedThisDrink) {
        gulpedThisDrink = true;
        audio.playGulp();
      }
      if (drinkClock >= 1) completeDrink();
    } else if (drinkClock > 0) {
      drinkClock = Math.max(0, drinkClock - dt / 0.18);
    }

    player.setBeerPose({
      hasBeer: state.carriedBeers > 0,
      grabAnim: grabClock >= 0 ? Math.min(1, grabClock) : 0,
      drinkAnim: drinkClock,
      drinkFinish: drinkFinishClock >= 0 ? Math.min(1, drinkFinishClock) : 0,
    });

    if (blackoutClock >= 0) return;
    if (inputPaused()) {
      overlay.hidePrompt();
      return;
    }
    const extra = secondaryInteract?.();
    if (extra && hasPriority(extra)) {
      overlay.showPrompt(extra.action, extra.detail, extra.progress ?? 0, extra.accent);
    } else if (canUseJoint() && state.puffsRemaining > 0) {
      overlay.showPrompt(overlay.touch ? 'Hold to Puff' : 'Hold [E] Puff',
        `${state.puffsRemaining} ${state.puffsRemaining === 1 ? 'puff' : 'puffs'} left`, Math.max(0, puffClock));
    } else if (canUseJoint() && nearMysteryMachine()) {
      overlay.showPrompt(overlay.touch ? 'Mystery Machine' : '[E] Mystery Machine');
    } else if ((eDrinkActive || autoDrinking) && state.carriedBeers > 0) {
      overlay.showPrompt('Drinking Beer', `${state.carriedBeers} in hand`, drinkClock);
    } else if (extra?.availableWithBeer) {
      overlay.showPrompt(extra.action, extra.detail, extra.progress ?? 0, extra.accent);
    } else if (near) {
      const action = overlay.touch ? 'Grab Beer' : state.carriedBeers > 0 ? '[E] Grab / Hold Drink' : '[E] Grab Beer';
      const detail = state.carriedBeers > 0 ? `${near.name} (${state.carriedBeers} in hand)` : near.name;
      overlay.showPrompt(action, detail, 0);
    } else if (extra && state.carriedBeers === 0) {
      overlay.showPrompt(extra.action, extra.detail, extra.progress ?? 0, extra.accent);
    } else if (state.carriedBeers > 0) {
      const action = overlay.touch ? 'Drink Beer' : 'Hold [E] Drink Beer';
      overlay.showPrompt(action, `${state.carriedBeers} in hand`, 0);
    } else {
      overlay.hidePrompt();
    }
  }

  return {
    get blackoutActive() { return blackoutClock >= 0; },
    get hasHaze() { return haze > 0; },
    object: coolers,
    update,
    grab: () => grabFrom(near),
    drink: startDrinkNow,
    drinkGreenTeaShot,
    drinkKegStand: () => drinkRound(5, { name: 'Thad’s Keg Stand', blackout: 'THE KEG STOOD. YOU DIDN’T.' }),
    drinkShotSki: () => drinkRound(4, {
      name: 'The Rec Room', blackout: 'BLACKED OUT AT THE REC ROOM.', downtown: true,
    }),
    promptAction, beginInteraction, endInteraction, cancelHold,
    /** Beer cooler spots found so far, for debugging and tests. */
    spots: () => spots.map(({ name, x, z }) => ({ name, x, z })),
    dispose() {
      cancelHold();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', cancelHold);
      coolers.geometry.dispose();
      (coolers.material as MeshLambertMaterial).dispose();
    },
  };
}
