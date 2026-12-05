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
  let owner: number | undefined;
  const options = { signal };
  function reset() {
    if (owner === undefined) return;
    owner = undefined;
    cancel?.();
  }
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (owner !== undefined) return;
    owner = event.pointerId;
    button.setPointerCapture(owner);
    press();
  }, options);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    button.addEventListener(type, event => {
      if (owner !== event.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      if (type === 'pointerup') {
        owner = undefined;
        release?.();
      } else reset();
    }, options);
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
  let stick = -1,
    lastStickMoveAt = 0,
    startX = 0,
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
  const sprinting = () => stick >= 0 && Math.hypot(rawX, rawY) > STICK_SPRINT && rawY > 0.15;
  function updateStickVisual(cx = startX, cy = startY) {
    if (!stickEl || !stickKnob) return;
    stickEl.classList.toggle('active', stick >= 0);
    stickEl.classList.toggle('sprint', sprinting());
    if (stick < 0) {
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
      stick = -1;
      rawX = rawY = 0;
      updateStickVisual();
    }
    if (orbiters.delete(id)) pinchDist = pinchSpan();
  }

  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (opts.inputPaused() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      canvas.focus({ preventScroll: true });
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      const rect = canvas.getBoundingClientRect();
      const leftTouch = e.pointerType !== 'mouse' && e.clientX - rect.left < rect.width / 2 && !stickEl?.hidden;
      const now = performance.now();
      if (leftTouch && stick >= 0 && (e.isPrimary || now - lastStickMoveAt > 2500)) {
        if (stick !== e.pointerId && canvas.hasPointerCapture(stick)) canvas.releasePointerCapture(stick);
        release(stick);
      }
      if (leftTouch && stick < 0) {
        lastStickMoveAt = now;
        stick = e.pointerId;
        startX = e.clientX - rect.left;
        startY = e.clientY - rect.top;
        updateStickVisual();
      } else {
        orbiters.set(e.pointerId, { x: e.clientX, y: e.clientY });
        pinchDist = pinchSpan();
      }
    },
    options,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId === stick) {
        lastStickMoveAt = performance.now();
        const rect = canvas.getBoundingClientRect();
        const dx = e.clientX - rect.left - startX;
        const dy = e.clientY - rect.top - startY;
        const dist = Math.hypot(dx, dy);
        const k = dist > STICK_RADIUS ? STICK_RADIUS / dist : 1;
        rawX = (dx * k) / STICK_RADIUS;
        rawY = (-dy * k) / STICK_RADIUS;
        updateStickVisual(startX + dx * k, startY + dy * k);
        return;
      }
      const prev = orbiters.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x,
        dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;
      if (orbiters.size >= 2) {
        const span = pinchSpan();
        if (pinchDist > 0 && span > 0) boom = Math.min(BOOM_MAX, Math.max(BOOM_MIN, boom * (pinchDist / span)));
        pinchDist = span;
        return;
      }
      opts.onOrbit(dx, dy);
    },
    options,
  );
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, (e) => release(e.pointerId), options);

  function reset() {
    stick = -1;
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
      return stick >= 0 ? shapeStick(rawX, rawY) : [0, 0];
    },
    get sprint() {
      return sprinting();
    },
    get orbiting() {
      return orbiters.size > 0;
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
