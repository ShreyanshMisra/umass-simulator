export function mountTerrainUI(container: HTMLElement, setMuted: (muted: boolean) => void) {
  const status = document.createElement('div');
  status.className = 'view-status';
  status.setAttribute('role', 'status');
  status.textContent = 'Loading terrain';
  const hint = document.createElement('div');
  hint.className = 'view-hint';
  hint.textContent = matchMedia('(pointer: coarse)').matches
    ? 'Drag to pan · Pinch to zoom' : 'Drag to pan · Shift-drag to orbit · Scroll to zoom';
  const mute = document.createElement('button');
  let muted = false;
  mute.type = 'button';
  mute.textContent = '[N] Mute';
  mute.setAttribute('aria-label', 'Mute sound');
  mute.setAttribute('aria-pressed', 'false');
  function toggleMute() {
    muted = !muted;
    setMuted(muted);
    mute.setAttribute('aria-pressed', String(muted));
    mute.textContent = muted ? '[N] Unmute' : '[N] Mute';
  }
  function onKey(event: KeyboardEvent) {
    if (!hint.hidden && !event.repeat && !event.altKey && !event.metaKey && !event.ctrlKey &&
        event.key.toLowerCase() === 'n') toggleMute();
  }
  mute.addEventListener('click', toggleMute);
  window.addEventListener('keydown', onKey);
  hint.append(' · ', mute);
  const credit = document.createElement('a');
  credit.className = 'map-credit';
  credit.href = 'https://www.openstreetmap.org/copyright';
  credit.textContent = '© OpenStreetMap contributors';
  credit.target = '_blank';
  credit.rel = 'noopener noreferrer';
  hint.hidden = credit.hidden = true;
  container.append(status, hint, credit);
  return {
    ready() {
      status.hidden = true;
      hint.hidden = credit.hidden = false;
    },
    error(text: string) {
      status.hidden = false;
      status.textContent = text;
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      mute.removeEventListener('click', toggleMute);
      status.remove();
      hint.remove();
      credit.remove();
    },
  };
}
