const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown',
  'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyB', 'KeyK', 'KeyV']);

export function bindMovementKeys(actions: {
  paused(): boolean;
  clock(): number;
  toggleRide(): void;
  switchRide(): void;
  toggleView(): void;
  hop(): void;
  resetTouch(): void;
}) {
  const events = new AbortController();
  const options = { signal: events.signal };
  const keys = new Set<string>();
  const held = (key: string, alt: string) => Number(keys.has(key) || keys.has(alt));
  let tapSprint = false, lastTap = -Infinity;
  function reset() {
    keys.clear();
    tapSprint = false;
    lastTap = -Infinity;
    actions.resetTouch();
  }
  window.addEventListener('blur', reset, options);
  window.addEventListener('keydown', e => {
    if (actions.paused() || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement ||
        !movement.has(e.code) || (e.code === 'Space' && e.target instanceof HTMLButtonElement)) return;
    e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    switch (e.code) {
      case 'KeyB': actions.toggleRide(); break;
      case 'KeyK': actions.switchRide(); break;
      case 'KeyV': actions.toggleView(); break;
      case 'Space': actions.hop(); break;
      case 'KeyW':
      case 'ArrowUp':
        tapSprint = actions.clock() - lastTap <= 0.34;
        lastTap = actions.clock();
    }
  }, options);
  window.addEventListener('keyup', e => {
    keys.delete(e.code);
    if (!held('KeyW', 'ArrowUp')) tapSprint = false;
  }, options);
  return {
    reset,
    dispose: () => events.abort(),
    cancelSprint() { tapSprint = false; lastTap = -Infinity; },
    get brake() { return keys.has('Space'); },
    get forward() { return held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'); },
    get side() { return held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'); },
    sprint(forward: number) { return !!held('ShiftLeft', 'ShiftRight') || (tapSprint && forward > 0.1); },
  };
}
