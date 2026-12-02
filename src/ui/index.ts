import { saveQuality } from '../engine/quality';

export interface TerrainUIActions {
  setMuted: (muted: boolean) => void;
  toggleBike: () => void;
  toggleView: () => void;
  toggleMap: () => void;
  toggleMenu: () => void;
  toggleRecord: () => void;
  snapPostcard: () => void;
  cycleTime: () => string | undefined;
  cycleQuality: () => string | undefined;
  hop: () => void;
}

export interface HudStateInput {
  drunkLevel: number;
  beers: number;
  carriedBeers?: number;
  onFootballField?: boolean;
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
    previousCarried = -1,
    previousSegments = 0,
    previousField = false;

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
  control('B', 'Bike', 'Mount or dismount bike', actions.toggleBike);
  control('V', 'View', 'Change camera view', actions.toggleView);
  control('M', 'Map', 'Open campus map', actions.toggleMap);
  control('P', 'Snap', 'Save a PNG postcard snapshot [P]', actions.snapPostcard);
  control('R', '9:16', 'Toggle 9:16 recording frame', actions.toggleRecord);
  const timeBtn = control('T', 'Golden', 'Cycle time of day (Golden, Sunset, Night)', () => {
    const label = actions.cycleTime();
    if (label) timeBtn.textContent = touch ? label : `[T] ${label}`;
  });
  const qualityBtn = control('Q', 'Auto', 'Cycle graphics quality (Auto, High, Med, Low)', () => {
    const label = actions.cycleQuality();
    if (label) qualityBtn.textContent = touch ? label : `[Q] ${label}`;
  });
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

  const touchHop = document.createElement('button');
  touchHop.type = 'button';
  touchHop.className = 'touch-hop';
  touchHop.textContent = 'Hop';
  touchHop.hidden = true;
  touchHop.addEventListener('click', actions.hop, options);

  const credit = document.createElement('a');
  credit.className = 'map-credit';
  credit.href = 'https://www.openstreetmap.org/copyright';
  credit.textContent = '© OpenStreetMap contributors';
  credit.target = '_blank';
  credit.rel = 'noopener noreferrer';

  const recHint = document.createElement('div');
  recHint.className = 'rec-hint';
  recHint.setAttribute('role', 'status');
  recHint.textContent = touch ? 'Tap [R] or ESC to exit' : 'ESC / R to exit · P to snap';
  recHint.hidden = true;
  let recTimer: ReturnType<typeof setTimeout> | undefined;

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
  container.append(motionFx, meter, hint, touchHop, credit, recHint, lostCard);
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
    getQualityLabel() {
      return (qualityBtn.textContent ?? 'Auto').replace(/^\[Q\]\s*/, '');
    },
    isMuted() {
      return muted;
    },
    toggleMute,
    ready() {
      clearTimeout(slowTimer);
      if (bootFill) bootFill.style.width = '100%';
      existingBoot?.remove();
      hint.hidden = credit.hidden = false;
      if (touch) touchHop.hidden = false;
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
        recTimer = setTimeout(() => { recHint.hidden = true; }, 1500);
      } else {
        recHint.hidden = true;
      }
    },
    update(hud: HudStateInput) {
      const onField = Boolean(hud.onFootballField);
      if (onField) {
        const motion = Math.max(0, Math.min(1, hud.motionIntensity ?? 0));
        motionFx.style.opacity = (0.14 + 0.76 * motion).toFixed(2);
        const angle = ((hud.timeSec ?? 0) * (18 + 90 * motion)) % 360;
        motionFx.style.setProperty('--motion-angle', `${angle.toFixed(1)}deg`);
        const scale = 1 + 0.03 * motion * Math.sin((hud.timeSec ?? 0) * 18);
        motionFx.style.transform = `scale(${scale.toFixed(3)})`;
      } else if (motionFx.style.opacity !== '0') {
        motionFx.style.opacity = '0';
      }

      if (onField) {
        const pulse = Math.round(Math.max(0, Math.min(100, hud.stadiumPulse ?? 0)));
        const filled = Math.ceil(pulse / 10);
        if (previousField && pulse === previousLevel && filled === previousSegments) return;
        previousField = true;
        previousLevel = pulse;
        meter.hidden = false;
        meter.classList.add('stadium-pulse');
        meter.classList.toggle('unsteady', pulse > 85);
        bar.hidden = false;
        bar.setAttribute('aria-label', 'Stadium pulse');
        bar.setAttribute('aria-valuenow', String(pulse));
        if (filled !== previousSegments) {
          segments.forEach((segment, index) => segment.classList.toggle('filled', index < filled));
          previousSegments = filled;
        }
        if (count.textContent !== 'STADIUM PULSE') count.textContent = 'STADIUM PULSE';
        if (handCount.textContent !== 'MCGUIRK · 1.5× SPEED') handCount.textContent = 'MCGUIRK · 1.5× SPEED';
        handCount.hidden = false;
        return;
      }

      const carriedBeers = hud.carriedBeers ?? 0;
      const percent = Math.ceil(Math.max(0, Math.min(100, hud.drunkLevel)));
      if (!previousField && percent === previousLevel && hud.beers === previousBeers && carriedBeers === previousCarried) return;
      if (previousField) {
        previousField = false;
        meter.classList.remove('stadium-pulse');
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
      const label = percent > 0 ? `BEERS: ${hud.beers}` : `IN HAND: ${carriedBeers}`;
      if (count.textContent !== label) count.textContent = label;
      if (percent > 0 && carriedBeers > 0) {
        handCount.hidden = false;
        handCount.textContent = `IN HAND: ${carriedBeers}`;
      } else {
        handCount.hidden = true;
      }
      previousBeers = hud.beers;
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
      document.body.classList.remove('recording');
      listeners.abort();
      motionFx.remove();
      meter.remove();
      hint.remove();
      touchHop.remove();
      credit.remove();
      recHint.remove();
      lostCard.remove();
    },
  };
}
