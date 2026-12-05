/**
 * Pointer input for the player camera and the mobile virtual thumbstick.
 * Left half touch = floating thumbstick, other pointers orbit, two orbit fingers pinch the camera boom.
 */
export const STICK_DEADZONE = 0.12;
export const STICK_SPRINT = 0.78;
const STICK_RADIUS = 54;
export const BOOM_MIN = 0.72;
export const BOOM_MAX = 1.9;

/** Radial deadzone + smooth ramp: 0 inside the deadzone, then blends linear and quadratic up to 1. */
export function shapeStick(x: number, y: number): [number, number] {
  const mag = Math.hypot(x, y);
  if (mag <= STICK_DEADZONE) return [0, 0];
  const clamped = Math.min(1, mag);
  const t = (clamped - STICK_DEADZONE) / (1 - STICK_DEADZONE);
  const out = t * (0.45 + 0.55 * t);
  return [(x / mag) * out, (y / mag) * out];
}

/** Each button owns one pointer independently of the canvas and other buttons. */
export function bindTouchButton(button: HTMLButtonElement, signal: AbortSignal,
  press: () => void, release?: () => void, cancel?: () => void) {
  let touchOwner: number | undefined;
  let mouseOwner: number | undefined;
  const options = { signal };
  const touchOptions = { signal, passive: false };
  function reset() {
    if (touchOwner === undefined && mouseOwner === undefined) return;
    touchOwner = mouseOwner = undefined;
    cancel?.();
  }
  button.addEventListener('touchstart', event => {
    event.preventDefault();
    event.stopPropagation();
    const changed = Array.from(event.changedTouches);
    if (touchOwner !== undefined && (changed.some(t => t.identifier === touchOwner) ||
      !Array.from(event.touches).some(t => t.identifier === touchOwner))) reset();
    if (touchOwner !== undefined || mouseOwner !== undefined) return;
    touchOwner = event.changedTouches[0]?.identifier;
    if (touchOwner !== undefined) press();
  }, touchOptions);
  for (const type of ['touchend', 'touchcancel'] as const) {
    button.addEventListener(type, event => {
      if (!Array.from(event.changedTouches).some(t => t.identifier === touchOwner)) return;
      event.preventDefault();
      event.stopPropagation();
      touchOwner = undefined;
      if (type === 'touchend') release?.();
      else cancel?.();
    }, touchOptions);
  }
  button.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || mouseOwner !== undefined || touchOwner !== undefined) return;
    event.preventDefault();
    event.stopPropagation();
    mouseOwner = event.pointerId;
    press();
  }, options);
  for (const type of ['pointerup', 'pointercancel'] as const) {
    window.addEventListener(type, event => {
      if (event.pointerType !== 'mouse' || event.pointerId !== mouseOwner) return;
      mouseOwner = undefined;
      if (type === 'pointerup') release?.();
      else cancel?.();
    }, { signal, capture: true });
  }
  window.addEventListener('blur', reset, options);
  signal.addEventListener('abort', reset, { once: true });
  return reset;
}

export interface TouchControlsOptions {
  inputPaused: () => boolean;
  onOrbit: (dx: number, dy: number) => void;
}

export function createTouchControls(canvas: HTMLCanvasElement, opts: TouchControlsOptions) {
  const events = new AbortController();
  const options = { signal: events.signal };
  let stick: number | undefined;
  let startX = 0,
    startY = 0,
    rawX = 0,
    rawY = 0,
    boom = 1,
    pinchDist = 0;
  const orbiters = new Map<number, { x: number; y: number }>();

  let stickEl: HTMLDivElement | undefined;
  let stickKnob: HTMLElement | undefined;
  if (typeof document !== 'undefined' && canvas.parentElement) {
    stickEl = document.createElement('div');
    stickEl.className = 'touch-stick';
    stickKnob = document.createElement('i');
    stickEl.append(stickKnob);
    canvas.parentElement.append(stickEl);
  }
  const sprinting = () => stick !== undefined && Math.hypot(rawX, rawY) > STICK_SPRINT && rawY > 0.15;
  function updateStickVisual(cx = startX, cy = startY) {
    if (!stickEl || !stickKnob) return;
    stickEl.classList.toggle('active', stick !== undefined);
    stickEl.classList.toggle('sprint', sprinting());
    if (stick === undefined) {
      stickEl.style.removeProperty('left');
      stickEl.style.removeProperty('top');
      stickKnob.style.removeProperty('transform');
      return;
    }
    stickEl.style.left = `${startX - 48}px`;
    stickEl.style.top = `${startY - 48}px`;
    stickKnob.style.transform = `translate(${cx - startX}px, ${cy - startY}px)`;
  }
  function pinchSpan() {
    const [a, b] = [...orbiters.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  function release(id: number) {
    if (id === stick) {
      stick = undefined;
      rawX = rawY = 0;
      updateStickVisual();
    }
    if (orbiters.delete(id)) pinchDist = pinchSpan();
  }

  const touchOptions = { ...options, passive: false };
  function reconcileTouches(touches: TouchList) {
    const active = Array.from(touches, touch => touch.identifier);
    if (stick !== undefined && !active.includes(stick)) release(stick);
    for (const id of orbiters.keys()) if (!active.includes(id)) release(id);
  }

  canvas.addEventListener('touchstart', event => {
    reconcileTouches(event.touches);
    if (opts.inputPaused()) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    for (const touch of Array.from(event.changedTouches)) {
      const id = touch.identifier;
      release(id); // A browser may reuse an identifier after dropping its end event.
      if (stick === undefined && !stickEl?.hidden && touch.clientX - rect.left < rect.width / 2) {
        stick = id;
        startX = touch.clientX - rect.left;
        startY = touch.clientY - rect.top;
        updateStickVisual();
      } else {
        orbiters.set(id, { x: touch.clientX, y: touch.clientY });
        pinchDist = pinchSpan();
      }
    }
  }, touchOptions);

  canvas.addEventListener('touchmove', event => {
    event.preventDefault();
    reconcileTouches(event.touches);
    const rect = canvas.getBoundingClientRect();
    for (const touch of Array.from(event.changedTouches)) {
      if (touch.identifier === stick) {
        const dx = touch.clientX - rect.left - startX;
        const dy = touch.clientY - rect.top - startY;
        const k = Math.min(1, STICK_RADIUS / Math.hypot(dx, dy));
        rawX = dx * k / STICK_RADIUS;
        rawY = -dy * k / STICK_RADIUS;
        updateStickVisual(startX + dx * k, startY + dy * k);
      } else {
        const prev = orbiters.get(touch.identifier);
        if (!prev) continue;
        if (orbiters.size === 1) opts.onOrbit(touch.clientX - prev.x, touch.clientY - prev.y);
        prev.x = touch.clientX;
        prev.y = touch.clientY;
      }
    }
    if (orbiters.size >= 2) {
      const span = pinchSpan();
      if (pinchDist > 0 && span > 0) boom = Math.min(BOOM_MAX, Math.max(BOOM_MIN, boom * pinchDist / span));
      pinchDist = span;
    }
  }, touchOptions);
  function finishTouches(event: TouchEvent) {
    for (const touch of Array.from(event.changedTouches)) release(touch.identifier);
    reconcileTouches(event.touches);
  }
  for (const type of ['touchend', 'touchcancel'] as const) {
    canvas.addEventListener(type, event => {
      event.preventDefault();
      finishTouches(event);
    }, touchOptions);
    if (typeof window !== 'undefined') {
      window.addEventListener(type, event => {
        if (event.target !== canvas) finishTouches(event);
      }, { ...options, capture: true, passive: true });
    }
  }

  let mouse: { id: number; x: number; y: number } | undefined;
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || opts.inputPaused()) return;
    canvas.focus({ preventScroll: true });
    mouse = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }, options);
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || !mouse || mouse.id !== event.pointerId) return;
      opts.onOrbit(event.clientX - mouse.x, event.clientY - mouse.y);
      mouse.x = event.clientX;
      mouse.y = event.clientY;
    }, options);
    for (const type of ['pointerup', 'pointercancel'] as const) {
      window.addEventListener(type, event => {
        if (event.pointerType === 'mouse' && event.pointerId === mouse?.id) mouse = undefined;
      }, options);
    }
  }

  function reset() {
    mouse = undefined;
    stick = undefined;
    rawX = rawY = 0;
    orbiters.clear();
    pinchDist = 0;
    updateStickVisual();
  }
  if (typeof window !== 'undefined') window.addEventListener('blur', reset, options);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset();
  }, options);

  return {
    /** Shaped stick axes: x = strafe, y = forward. */
    get axes(): [number, number] {
      return stick !== undefined ? shapeStick(rawX, rawY) : [0, 0];
    },
    get sprint() {
      return sprinting();
    },
    get orbiting() {
      return Boolean(mouse) || orbiters.size > 0;
    },
    /** Camera boom multiplier set by pinch (1 = default distance). */
    get boom() {
      return boom;
    },
    reset,
    setRidingBus(riding: boolean) {
      if (stickEl) stickEl.hidden = riding;
    },
    dispose() {
      events.abort();
      stickEl?.remove();
    },
  };
}
