import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindTouchButton, createTouchControls, shapeStick, STICK_DEADZONE } from '../src/player/touch-controls';

test('stick deadzone swallows micro-tremors', () => {
  assert.deepEqual(shapeStick(STICK_DEADZONE * 0.9, 0), [0, 0]);
});

test('stick ramps smoothly and reaches full deflection', () => {
  const [, slow] = shapeStick(0, 0.3);
  const [, mid] = shapeStick(0, 0.6);
  const [, full] = shapeStick(0, 1);
  assert.ok(slow > 0 && slow < 0.3);
  assert.ok(mid > slow && mid < 0.6);
  assert.ok(Math.abs(full - 1) < 1e-9);
});

test('stick preserves direction', () => {
  const [x, y] = shapeStick(0.5, 0.5);
  assert.ok(Math.abs(x - y) < 1e-9);
});

for (const id of [0, -1, -1428391023]) test(`floating stick moves, sprints and recovers during multitouch with identifier ${id}`, () => {
  class Element extends EventTarget {
    hidden = false;
    children: Element[] = [];
    classes = new Set<string>();
    classList = { toggle: (name: string, on: boolean) => on ? this.classes.add(name) : this.classes.delete(name) };
    style = { left: '', top: '', transform: '', removeProperty(key: 'left' | 'top' | 'transform') { this[key] = ''; } };
    append(child: Element) { this.children.push(child); }
    remove() {}
  }
  const parent = new Element();
  const canvas = Object.assign(new Element(), {
    parentElement: parent, focus() { assert.fail('touch must not focus canvas'); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400 }),
  });
  const doc = Object.assign(new EventTarget(), { createElement: () => new Element(), hidden: true });
  const win = new EventTarget();
  const globals = { document: doc, window: win };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { configurable: true, value });
  try {
    const controls = createTouchControls(canvas as unknown as HTMLCanvasElement, { inputPaused: () => false, onOrbit() {} });
    const stick = parent.children[0]!;
    const finger = (identifier: number, clientX: number, clientY: number) => ({ identifier, clientX, clientY });
    type Finger = ReturnType<typeof finger>;
    function touch(target: EventTarget, type: string, changedTouches: Finger[], touches: Finger[]) {
      const event = Object.assign(new Event(type, { cancelable: true }), { changedTouches, touches });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }
    function atHome() {
      assert.equal(stick.hidden, false);
      assert.equal(stick.classes.has('active'), false);
      assert.equal(stick.classes.has('sprint'), false);
      assert.equal(stick.style.left, '');
      assert.equal(stick.style.top, '');
      assert.equal(stick.children[0]!.style.transform, '');
      assert.deepEqual(controls.axes, [0, 0]);
    }
    atHome();
    const left = finger(id, 60, 150), up = finger(id, 60, 80);
    const right = finger(2, 350, 170), second = finger(3, 275, 170);
    assert.ok(touch(canvas, 'touchstart', [left], [left]));
    assert.ok(touch(canvas, 'touchmove', [up], [up]));
    canvas.dispatchEvent(Object.assign(new Event('lostpointercapture'), { pointerId: id }));
    assert.ok(controls.sprint);
    assert.deepEqual(controls.axes, [0, 1]);
    const button = new Element();
    let presses = 0, releases = 0;
    const listeners = new AbortController();
    bindTouchButton(button as unknown as HTMLButtonElement, listeners.signal, () => presses++, () => releases++);
    touch(button, 'touchstart', [right], [up, right]);
    touch(button, 'touchend', [right], [up]);
    assert.deepEqual([presses, releases], [1, 1]);
    assert.ok(controls.sprint);
    touch(canvas, 'touchstart', [right, second], [up, right, second]);
    const farther = finger(2, 390, 170);
    touch(canvas, 'touchmove', [farther], [farther, second]); // Lost stick end.
    assert.ok(controls.boom < 1 && controls.orbiting);
    atHome();
    touch(canvas, 'touchstart', [left], [left]); // Lost both orbit ends.
    assert.equal(controls.orbiting, false);
    touch(canvas, 'touchmove', [up], [up]);
    assert.ok(controls.sprint);
    touch(canvas, 'touchstart', [right], [up, right]);
    assert.equal(touch(win, 'touchend', [right], [up]), false);
    assert.equal(controls.orbiting, false);
    assert.ok(controls.sprint);
    assert.equal(touch(win, 'touchcancel', [up], []), false);
    atHome();
    touch(canvas, 'touchstart', [left], [left]);
    win.dispatchEvent(new Event('blur'));
    atHome();
    touch(canvas, 'touchstart', [left], [left]);
    doc.dispatchEvent(new Event('visibilitychange'));
    atHome();
    listeners.abort();
    controls.setRidingBus(true);
    assert.ok(stick.hidden);
    controls.setRidingBus(false);
    atHome();
    controls.dispose();
  } finally {
    for (const name of Object.keys(globals)) {
      const descriptor = Reflect.get(previous, name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
