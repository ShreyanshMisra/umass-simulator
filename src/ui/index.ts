export function mountTerrainUI(
  container: HTMLElement,
  setMuted: (muted: boolean) => void,
  toggleBike: () => void,
  toggleView: () => void,
  toggleMap: () => void,
  toggleRecord: () => void,
) {
  container.querySelector('#boot-status')?.remove();
  const status = document.createElement('div');
  status.className = 'view-status';
  status.setAttribute('role', 'status');
  status.textContent = 'Loading terrain';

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
  control('B', 'Bike', 'Mount or dismount bike', toggleBike);
  control('V', 'View', 'Change camera view', toggleView);
  control('M', 'Map', 'Open campus map', toggleMap);
  control('R', '9:16', 'Toggle 9:16 recording frame', toggleRecord);
  let muted = false;
  const audio = control('N', 'Audio', 'Mute sound', toggleMute);
  audio.setAttribute('aria-label', 'Game audio');
  audio.setAttribute('aria-pressed', 'true');
  function toggleMute() {
    muted = !muted;
    setMuted(muted);
    audio.setAttribute('aria-pressed', String(!muted));
    audio.title = muted ? 'Unmute sound' : 'Mute sound';
  }
  window.addEventListener('keydown', event => {
    if (!hint.hidden && !event.defaultPrevented && !event.repeat && !event.altKey && !event.metaKey &&
        !event.ctrlKey && event.code === 'KeyN') toggleMute();
  }, options);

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
  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.textContent = '[ Reload ]';
  reloadBtn.addEventListener('click', () => location.reload(), options);
  lostCard.append(lostMsg, reloadBtn);

  hint.hidden = credit.hidden = true;
  container.append(status, meter, hint, credit, recHint, lostCard);
  return {
    ready() {
      status.hidden = true;
      hint.hidden = credit.hidden = false;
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
      status.hidden = false;
      status.textContent = text;
    },
    dispose() {
      clearTimeout(recTimer);
      document.body.classList.remove('recording');
      listeners.abort();
      status.remove();
      meter.remove();
      hint.remove();
      credit.remove();
      recHint.remove();
      lostCard.remove();
    },
  };
}
