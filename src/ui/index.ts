import { saveQuality } from '../engine/quality';

export interface TerrainUIActions {
  setMuted: (muted: boolean) => void;
  toggleBike: () => void;
  toggleView: () => void;
  toggleMap: () => void;
  toggleRecord: () => void;
  cycleTime: () => string | undefined;
  cycleQuality: () => string | undefined;
  hop: () => void;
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
  let previousLevel = 0, previousBeers = -1, previousCarried = -1, previousSegments = 0;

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
  function toggleMute() {
    muted = !muted;
    actions.setMuted(muted);
    audio.setAttribute('aria-pressed', String(!muted));
    audio.title = muted ? 'Unmute sound' : 'Mute sound';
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
  recHint.textContent = touch ? 'Tap [R] or ESC to exit' : 'ESC / R to exit';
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
  container.append(meter, hint, touchHop, credit, recHint, lostCard);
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
    update(level: number, beers: number, carriedBeers = 0) {
      const percent = Math.ceil(Math.max(0, Math.min(100, level)));
      if (percent === previousLevel && beers === previousBeers && carriedBeers === previousCarried) return;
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
      const label = percent > 0 ? `BEERS: ${beers}` : `IN HAND: ${carriedBeers}`;
      if (count.textContent !== label) count.textContent = label;
      if (percent > 0 && carriedBeers > 0) {
        handCount.hidden = false;
        handCount.textContent = `IN HAND: ${carriedBeers}`;
      } else {
        handCount.hidden = true;
      }
      previousBeers = beers;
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
      meter.remove();
      hint.remove();
      touchHop.remove();
      credit.remove();
      recHint.remove();
      lostCard.remove();
    },
  };
}
