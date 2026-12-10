import type { QuarterbackCue } from '../player/quarterback';
import type { RideType } from '../player/ride-preference';
import type { TrickComboSnapshot } from '../player/trick-combo';
import { bindTouchButton } from '../player/touch-controls';
import { saveQuality } from '../engine/quality';

export interface TerrainUIActions {
  setMuted: (muted: boolean) => void;
  toggleBike: () => void;
  toggleView: () => void;
  toggleMap: () => void;
  toggleMenu: () => void;
  openGraphics: () => void;
  toggleRecord: () => void;
  snapPostcard: () => void;
  cycleTime: () => string | undefined;
  cycleQuality: () => string | undefined;
  sportPress: (action: SportAction) => void;
  sportRelease: () => void;
  sportCancel: () => void;
  hop: () => void;
  thankDriver: () => void;
  react?: (id: 'bell' | 'wave' | 'cheers') => boolean;
  hasPresence?: () => boolean;
}

export type SportAction = 'THROW' | 'SHOOT' | 'CATCH';

export interface HudStateInput {
  mode?: 'walk' | 'bike' | 'skate' | undefined;
  ridePreference?: RideType | undefined;
  skateTrick?: { text: string; id: number } | undefined;
  trickCombo?: TrickComboSnapshot | undefined;
  parachuting?: boolean;
  parachuteGlide?: { heightM: number; distanceM: number } | undefined;
  sportAction?: SportAction | undefined;
  sportCharge?: number | undefined;
  quarterbackCue?: QuarterbackCue | 'goal' | undefined;
  drunkLevel: number;
  hasHaze?: boolean;
  ridingBus?: boolean;
  beers: number;
  carriedBeers?: number;
  timeTrialActive?: boolean;
  railJamActive?: boolean;
  onBasketballCourt?: boolean;
  onFootballField?: boolean;
  onPondIce?: boolean;
  speedBoostTimer?: number;
  speedBoostKind?: 'lobster' | 'pizza' | '';
  stadiumPulse?: number;
  motionIntensity?: number;
  timeSec?: number;
}

export function mountTerrainUI(container: HTMLElement, actions: TerrainUIActions) {
  const existingBoot = container.querySelector<HTMLElement>('#boot-status');
  const bootFill = existingBoot?.querySelector<HTMLElement>('#boot-fill');
  const bootLabel = existingBoot?.querySelector<HTMLElement>('#boot-label');
  const bootNote = existingBoot?.querySelector<HTMLElement>('#boot-note');
  const slowTimer = setTimeout(() => {
    if (bootNote && existingBoot?.isConnected) {
      bootNote.textContent = 'Still building campus geometry...';
    }
  }, 12000);

  const meter = document.createElement('div');
  meter.className = 'drunk-meter';
  meter.hidden = true;
  const count = document.createElement('strong');
  const handCount = document.createElement('span');
  handCount.className = 'drunk-hand';
  handCount.hidden = true;
  const bar = document.createElement('div');
  bar.className = 'drunk-segments';
  bar.setAttribute('role', 'meter');
  bar.setAttribute('aria-label', 'Drunkenness');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  const segments = Array.from({ length: 10 }, () => document.createElement('i'));
  bar.append(...segments);
  meter.append(count, handCount, bar);
  let previousLevel = 0,
    previousBeers = -1,
    previousHaze = false,
    previousCarried = -1,
    previousSegments = 0,
    previousSport: 'none' | 'football' | 'basketball' | 'hockey' | 'food' = 'none';

  const motionFx = document.createElement('div');
  motionFx.className = 'motion-fx';
  motionFx.setAttribute('aria-hidden', 'true');

  const hint = document.createElement('div');
  hint.className = 'view-hint';
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const touch = matchMedia('(pointer: coarse)').matches;
  function control(key: string, label: string, title: string, action: () => void) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = touch ? label : `[${key}] ${label}`;
    button.title = title;
    button.setAttribute('aria-keyshortcuts', key);
    button.addEventListener('click', action, options);
    hint.append(button);
    return button;
  }
  const bikeControlBtn = control('B', 'Bike', 'Mount or dismount ride [B] · Swap [K]', actions.toggleBike);
  control('V', 'View', 'Change camera view', actions.toggleView);
  control('M', 'Map', 'Open campus map', actions.toggleMap);
  control('P', 'Snap', 'Save a PNG postcard snapshot [P]', actions.snapPostcard);
  control('R', '9:16', 'Toggle 9:16 recording frame', actions.toggleRecord);
  const timeBtn = control('T', 'Golden', 'Cycle time of day (Golden, Sunset, Night)', () => {
    const label = actions.cycleTime();
    if (label) timeBtn.textContent = touch ? label : `[T] ${label}`;
  });
  const qualityBtn = control('Q', 'Auto', 'Open graphics settings. Press Q to cycle presets.', actions.openGraphics);
  qualityBtn.setAttribute('aria-label', 'Graphics settings');
  let muted = false;
  const audio = control('N', 'Audio', 'Mute sound', toggleMute);
  audio.setAttribute('aria-label', 'Game audio');
  audio.setAttribute('aria-pressed', 'true');
  control('ESC', 'Menu', 'Open menu, controls & character select', actions.toggleMenu);
  function toggleMute() {
    muted = !muted;
    actions.setMuted(muted);
    audio.setAttribute('aria-pressed', String(!muted));
    audio.title = muted ? 'Unmute sound' : 'Mute sound';
    return muted;
  }
  window.addEventListener('keydown', event => {
    if (hint.hidden || event.defaultPrevented || event.repeat || event.altKey || event.metaKey ||
        event.ctrlKey || event.target instanceof HTMLInputElement) return;
    if (event.code === 'KeyN') toggleMute();
    else if (event.code === 'KeyT') {
      const label = actions.cycleTime();
      if (label) timeBtn.textContent = touch ? label : `[T] ${label}`;
    } else if (event.code === 'KeyQ') {
      const label = actions.cycleQuality();
      if (label) qualityBtn.textContent = touch ? label : `[Q] ${label}`;
    }
  }, options);

  // Touch: only [Map] [Menu] stay up top; secondary toggles live in the Menu.
  if (touch) {
    hint.classList.add('touch-top');
    for (const button of [...hint.children]) if (!['Map', 'Menu'].includes(button.textContent ?? '')) button.remove();
  }
  const touchPad = document.createElement('div');
  touchPad.className = 'touch-pad';
  touchPad.hidden = true;
  function padButton(label: string, className: string) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    touchPad.append(button);
    return button;
  }
  // Silent reactions (Play mode only): [React] opens a tiny 3-button tray above it.
  const reactWrap = document.createElement('div');
  reactWrap.className = 'touch-react';
  reactWrap.hidden = true;
  const tray = document.createElement('div');
  tray.className = 'react-tray';
  tray.hidden = true;
  for (const [id, label] of [['bell', 'Bell'], ['wave', 'Wave'], ['cheers', 'Cheers']] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => { actions.react?.(id); tray.hidden = true; }, options);
    tray.append(button);
  }
  const reactBtn = document.createElement('button');
  reactBtn.type = 'button';
  reactBtn.className = 'touch-react-toggle';
  reactBtn.textContent = 'React';
  reactBtn.addEventListener('click', () => { tray.hidden = !tray.hidden; }, options);
  reactWrap.append(tray, reactBtn);
  touchPad.append(reactWrap);
  let multiplayer = false;
  const bikeButton = padButton('Bike', 'touch-bike');
  bindTouchButton(bikeButton, listeners.signal, actions.toggleBike);
  const sportButton = padButton('', 'touch-sport');
  sportButton.hidden = true;
  const sportLabel = document.createElement('span');
  const chargeBar = document.createElement('progress');
  chargeBar.hidden = true;
  sportButton.append(sportLabel, chargeBar);
  let currentSport: SportAction | undefined;
  const cancelSport = bindTouchButton(sportButton, listeners.signal,
    () => { if (currentSport) actions.sportPress(currentSport); },
    actions.sportRelease, actions.sportCancel);
  const jumpButton = padButton('Jump', 'touch-hop');
  bindTouchButton(jumpButton, listeners.signal, actions.hop);
  const thankButton = padButton('Thank Driver', 'touch-bus-action');
  thankButton.hidden = true;
  bindTouchButton(thankButton, listeners.signal, actions.thankDriver);
  const busView = padButton('View', 'touch-bus-action');
  busView.hidden = true;
  busView.setAttribute('aria-label', 'Change bus camera view');
  bindTouchButton(busView, listeners.signal, actions.toggleView);

  const touchHint = document.createElement('div');
  touchHint.className = 'touch-hint';
  touchHint.textContent = 'Drag Left: Move · Drag Right: Look';
  touchHint.hidden = true;
  let hintTimer: ReturnType<typeof setTimeout> | undefined;
  let hintCanvas: HTMLCanvasElement | undefined;
  function hideTouchHint() {
    hintCanvas?.removeEventListener('touchstart', hideTouchHint);
    clearTimeout(hintTimer);
    touchHint.hidden = true;
  }
  function onEnterGame(canvas: HTMLCanvasElement) {
    if (!touch) return;
    try {
      if (localStorage.getItem('umass-touch-hint')) return;
      localStorage.setItem('umass-touch-hint', '1');
    } catch {
      /* storage blocked: still show once per load */
    }
    touchHint.hidden = false;
    hintTimer = setTimeout(hideTouchHint, 3200);
    hintCanvas = canvas;
    canvas.addEventListener('touchstart', hideTouchHint, { signal: listeners.signal });
  }

  const credit = document.createElement('a');
  credit.className = 'map-credit';
  credit.href = 'https://www.openstreetmap.org/copyright';
  credit.textContent = '© OpenStreetMap contributors';
  credit.target = '_blank';
  credit.rel = 'noopener noreferrer';

  const recHint = document.createElement(touch ? 'button' : 'div');
  recHint.className = 'rec-hint';
  if (touch) recHint.addEventListener('click', actions.toggleRecord, options);
  else recHint.setAttribute('role', 'status');
  recHint.textContent = touch ? 'Exit 9:16' : 'ESC / R to exit · P to snap';
  recHint.hidden = true;
  let recTimer: ReturnType<typeof setTimeout> | undefined;

  const passCue = document.createElement('div');
  passCue.className = 'pass-cue';
  passCue.hidden = true;
  passCue.setAttribute('role', 'status');
  let previousPassCue: QuarterbackCue | 'goal' | undefined;

  const trickCue = document.createElement('div');
  trickCue.className = 'skate-trick';
  trickCue.hidden = true;
  trickCue.setAttribute('role', 'status');
  let trickTimer: ReturnType<typeof setTimeout> | undefined;
  let lastTrickId = 0;
  let lastRideLabel = '';

  const comboBox = document.createElement('div');
  comboBox.className = 'trick-combo';
  comboBox.hidden = true;
  comboBox.setAttribute('role', 'status');
  const comboScore = document.createElement('strong');
  comboScore.className = 'trick-combo-score';
  const comboList = document.createElement('span');
  comboList.className = 'trick-combo-list';
  const comboBar = document.createElement('span');
  comboBar.className = 'trick-combo-bar';
  const comboFill = document.createElement('i');
  comboBar.append(comboFill);
  comboBox.append(comboScore, comboList, comboBar);
  let lastComboCount = 0;
  let lastComboStatus = 'idle';
  let lastComboScoreText = '';
  let lastComboListText = '';
  let lastComboPct = -1;

  const glideBox = document.createElement('div');
  glideBox.className = 'glide-hud';
  glideBox.hidden = true;
  glideBox.setAttribute('role', 'status');
  const glideTitle = document.createElement('strong');
  const glideNote = document.createElement('span');
  glideNote.textContent = touch ? 'Drag Stick Steer & Dive · Jump Flare' : 'A/D Steer · W Dive · S Flare';
  glideBox.append(glideTitle, glideNote);
  let lastGlideText = '';

  const lostCard = document.createElement('div');
  lostCard.className = 'context-lost';
  lostCard.setAttribute('role', 'alert');
  lostCard.hidden = true;
  const lostMsg = document.createElement('strong');
  lostMsg.textContent = 'Graphics context lost';
  const lostNote = document.createElement('span');
  lostNote.textContent = 'Reload in Low graphics mode for stability.';
  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.textContent = '[ Reload Low ]';
  reloadBtn.addEventListener('click', () => {
    saveQuality('low');
    location.reload();
  }, options);
  lostCard.append(lostMsg, lostNote, reloadBtn);

  hint.hidden = credit.hidden = true;
  container.append(motionFx, meter, hint, touchPad, touchHint, credit, recHint, passCue, trickCue, comboBox, glideBox, lostCard);
  return {
    setProgress(fraction: number, label?: string) {
      const pct = Math.max(4, Math.min(100, Math.round(fraction * 100)));
      if (bootFill) bootFill.style.width = `${pct}%`;
      if (label && bootLabel) bootLabel.textContent = label;
    },
    setQualityLabel(label: string) {
      qualityBtn.textContent = touch ? label : `[Q] ${label}`;
    },
    setTimeLabel(label: string) {
      timeBtn.textContent = touch ? label : `[T] ${label}`;
    },
    getTimeLabel() {
      return (timeBtn.textContent ?? 'Golden').replace(/^\[T\]\s*/, '');
    },
    isMuted() {
      return muted;
    },
    toggleMute,
    onEnterGame,
    ready() {
      clearTimeout(slowTimer);
      if (bootFill) bootFill.style.width = '100%';
      existingBoot?.remove();
      hint.hidden = false;
      credit.hidden = touch;
      if (touch) {
        touchPad.hidden = false;
      }
    },
    setContextLost(lost: boolean) {
      lostCard.hidden = !lost;
    },
    setRecording(active: boolean) {
      document.body.classList.toggle('recording', active);
      clearTimeout(recTimer);
      if (active) {
        recHint.hidden = true;
        void recHint.offsetWidth;
        recHint.hidden = false;
        if (!touch) recTimer = setTimeout(() => { recHint.hidden = true; }, 1500);
      } else {
        recHint.hidden = true;
      }
    },
    update(hud: HudStateInput) {
      if (hud.ridePreference) {
        const mounted = hud.mode === 'bike' || hud.mode === 'skate';
        const shortLabel = hud.ridePreference === 'skate'
          ? (mounted ? 'Walk' : 'Board')
          : (mounted ? 'Walk' : 'Bike');
        if (shortLabel !== lastRideLabel) {
          lastRideLabel = shortLabel;
          if (touch) bikeButton.textContent = shortLabel;
          else bikeControlBtn.textContent = `[B] ${shortLabel}`;
        }
      }
      if (hud.skateTrick && hud.skateTrick.id !== lastTrickId) {
        lastTrickId = hud.skateTrick.id;
        clearTimeout(trickTimer);
        trickCue.textContent = hud.skateTrick.text;
        trickCue.hidden = true;
        void trickCue.offsetWidth;
        trickCue.hidden = false;
        trickTimer = setTimeout(() => { trickCue.hidden = true; }, 1100);
      }
      const combo = hud.trickCombo;
      if (!combo || !combo.active || combo.status === 'idle') {
        if (!comboBox.hidden) {
          comboBox.hidden = true;
          comboBox.classList.remove('landed', 'new-best', 'pop');
          lastComboCount = 0;
          lastComboStatus = 'idle';
        }
      } else {
        comboBox.hidden = false;
        const landed = combo.status === 'landed';
        comboBox.classList.toggle('landed', landed);
        comboBox.classList.toggle('new-best', landed && combo.isNewBest);
        const scoreText = landed
          ? `${combo.isNewBest ? 'NEW BEST!' : 'LANDED!'} ${combo.total.toLocaleString('en-US')} PTS`
          : `${combo.basePoints.toLocaleString('en-US')} × ${combo.multiplier} = ${combo.total.toLocaleString('en-US')} PTS`;
        if (scoreText !== lastComboScoreText) {
          comboScore.textContent = lastComboScoreText = scoreText;
        }
        const listText = combo.tricks.length > 4
          ? `… + ${combo.tricks.slice(-4).join(' + ')}`
          : combo.tricks.join(' + ');
        if (listText !== lastComboListText) {
          comboList.textContent = lastComboListText = listText;
        }
        if ((combo.tricks.length !== lastComboCount || combo.status !== lastComboStatus) &&
            !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          comboBox.classList.remove('pop');
          void comboBox.offsetWidth;
          comboBox.classList.add('pop');
        }
        lastComboCount = combo.tricks.length;
        lastComboStatus = combo.status;
        comboBar.hidden = landed;
        if (!landed) {
          const pct = Math.round(Math.max(0, Math.min(1, combo.timerFrac)) * 100);
          if (pct !== lastComboPct) {
            lastComboPct = pct;
            comboFill.style.width = `${pct}%`;
          }
        }
      }
      if (hud.parachuting) {
        const g = hud.parachuteGlide ?? { heightM: 0, distanceM: 0 };
        const glideText = `PARACHUTE GLIDE · ${g.heightM}m ALT · ${g.distanceM}m`;
        if (glideText !== lastGlideText) {
          glideTitle.textContent = lastGlideText = glideText;
        }
        glideBox.hidden = false;
      } else if (!glideBox.hidden) {
        glideBox.hidden = true;
      }
      const cue = hud.quarterbackCue;
      if (cue !== previousPassCue) {
        previousPassCue = cue;
        passCue.hidden = cue === undefined;
        if (cue !== undefined) {
          passCue.textContent = cue === 'goal' ? 'GOAL!' : cue === 'touchdown' ? 'TOUCHDOWN!' : cue === 'air' ? 'BALL IN THE AIR!' : `GO LONG! TURN IN ${cue}…`;
          passCue.classList.toggle('urgent', cue === 1 || cue === 2 || cue === 'air');
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            passCue.getAnimations?.().forEach(animation => animation.cancel());
            passCue.animate?.([{ opacity: 0.65 }, { opacity: 1 }], { duration: 220 });
          }
        }
      }
      if (touch && currentSport !== hud.sportAction) {
        cancelSport();
        currentSport = hud.sportAction;
        sportButton.hidden = !currentSport;
        sportLabel.textContent = currentSport ? `[${currentSport}]` : '';
        sportButton.classList.toggle('catch', currentSport === 'CATCH');
      }
      if (touch && currentSport) {
        chargeBar.hidden = hud.sportCharge === undefined;
        if (hud.sportCharge !== undefined) chargeBar.value = hud.sportCharge;
      }
      if (touch) {
        multiplayer ||= Boolean(actions.hasPresence?.());
        const riding = hud.ridingBus ?? false;
        reactWrap.hidden = !multiplayer || riding;
        bikeButton.hidden = riding || Boolean(hud.timeTrialActive) || Boolean(hud.railJamActive) || Boolean(hud.parachuting);
        jumpButton.hidden = riding;
        thankButton.hidden = busView.hidden = !riding;
      }
      const boostTimer = hud.speedBoostTimer ?? 0;
      const sport: 'none' | 'football' | 'basketball' | 'hockey' | 'food' = hud.onFootballField
        ? 'football'
        : hud.onBasketballCourt ? 'basketball'
        : hud.onPondIce
          ? 'hockey'
          : boostTimer > 0
            ? 'food'
            : 'none';
      if (sport !== 'none') {
        motionFx.classList.toggle('hockey', sport === 'hockey');
        const motion = Math.max(0, Math.min(1, hud.motionIntensity ?? 0));
        motionFx.style.opacity = (0.14 + 0.76 * motion).toFixed(2);
        const angle = ((hud.timeSec ?? 0) * (18 + 90 * motion)) % 360;
        motionFx.style.setProperty('--motion-angle', `${angle.toFixed(1)}deg`);
        const scale = 1 + 0.03 * motion * Math.sin((hud.timeSec ?? 0) * 18);
        motionFx.style.transform = `scale(${scale.toFixed(3)})`;
      } else if (motionFx.style.opacity !== '0') {
        motionFx.style.opacity = '0';
      }

      if (sport !== 'none') {
        const pulse = sport === 'food'
          ? Math.round(Math.max(0, Math.min(100, boostTimer * 10)))
          : Math.round(Math.max(0, Math.min(100, hud.stadiumPulse ?? 0)));
        const filled = Math.ceil(pulse / 10);
        const title = sport === 'hockey'
          ? 'POND HOCKEY'
          : sport === 'food'
            ? (hud.speedBoostKind === 'pizza' ? 'PIZZA BOOST' : 'LOBSTER BOOST')
            : sport === 'basketball' ? 'COURT PULSE' : 'STADIUM PULSE';
        const sub = sport === 'hockey'
          ? 'CAMPUS POND · 1.5× SPEED'
          : sport === 'food'
            ? `1.5× SPEED · ${Math.ceil(boostTimer)}s`
            : sport === 'basketball' ? 'SOUTHWEST · 1.5× SPEED & JUMP' : 'MCGUIRK · 1.5× SPEED';
        if (previousSport === sport && pulse === previousLevel && filled === previousSegments &&
            count.textContent === title && handCount.textContent === sub) return;
        previousSport = sport;
        previousLevel = pulse;
        meter.hidden = false;
        meter.classList.add('stadium-pulse');
        meter.classList.toggle('hockey', sport === 'hockey');
        meter.classList.toggle('unsteady', sport !== 'food' && pulse > 85);
        bar.hidden = false;
        bar.setAttribute('aria-label', sport === 'hockey' ? 'Pond hockey momentum' : sport === 'food' ? 'Speed boost timer' : 'Stadium pulse');
        bar.setAttribute('aria-valuenow', String(pulse));
        if (filled !== previousSegments) {
          segments.forEach((segment, index) => segment.classList.toggle('filled', index < filled));
          previousSegments = filled;
        }
        if (count.textContent !== title) count.textContent = title;
        if (handCount.textContent !== sub) handCount.textContent = sub;
        handCount.hidden = false;
        return;
      }

      const carriedBeers = hud.carriedBeers ?? 0;
      const percent = Math.ceil(Math.max(0, Math.min(100, hud.drunkLevel)));
      const hasHaze = hud.hasHaze ?? false;
      if (previousSport === 'none' && percent === previousLevel && hud.beers === previousBeers &&
          carriedBeers === previousCarried && hasHaze === previousHaze) return;
      if (previousSport !== 'none') {
        previousSport = 'none';
        meter.classList.remove('stadium-pulse', 'hockey');
        bar.setAttribute('aria-label', 'Drunkenness');
      }
      previousLevel = percent;
      meter.hidden = percent === 0 && carriedBeers === 0;
      meter.classList.toggle('unsteady', percent > 80);
      bar.hidden = percent === 0;
      bar.setAttribute('aria-valuenow', String(percent));
      const filled = Math.ceil(percent / 10);
      if (filled !== previousSegments) {
        segments.forEach((segment, index) => segment.classList.toggle('filled', index < filled));
        previousSegments = filled;
      }
      const label = percent > 0
        ? hasHaze && hud.beers === 0 ? 'HAZE' : `BEERS: ${hud.beers}`
        : `IN HAND: ${carriedBeers}`;
      if (count.textContent !== label) count.textContent = label;
      if (percent > 0 && carriedBeers > 0) {
        handCount.hidden = false;
        handCount.textContent = `IN HAND: ${carriedBeers}`;
      } else {
        handCount.hidden = true;
      }
      previousBeers = hud.beers;
      previousHaze = hasHaze;
      previousCarried = carriedBeers;
    },
    error(text: string) {
      clearTimeout(slowTimer);
      if (bootLabel) bootLabel.textContent = text;
      if (bootNote && existingBoot) {
        bootNote.textContent = '';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = '[ Reload ]';
        retry.style.cssText = 'margin-top:6px;padding:3px 10px;font:bold 11px Tahoma,sans-serif;color:#f4ebd9;background:#881c1c;border:2px solid;border-color:#c25a4c #3f0a0a #3f0a0a #c25a4c;cursor:pointer';
        retry.onclick = () => location.reload();
        bootNote.replaceChildren(retry);
      }
    },
    dispose() {
      clearTimeout(slowTimer);
      clearTimeout(recTimer);
      clearTimeout(trickTimer);
      document.body.classList.remove('recording');
      listeners.abort();
      motionFx.remove();
      meter.remove();
      hint.remove();
      clearTimeout(hintTimer);
      touchPad.remove();
      touchHint.remove();
      credit.remove();
      recHint.remove();
      passCue.remove();
      trickCue.remove();
      comboBox.remove();
      glideBox.remove();
      lostCard.remove();
    },
  };
}
