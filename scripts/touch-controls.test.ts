import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTouchControls, shapeStick, STICK_DEADZONE } from '../src/player/touch-controls';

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

test('floating stick returns home and recovers stale touch and pen pointers', () => {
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
    parentElement: parent, focus() {}, setPointerCapture() {}, hasPointerCapture: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400 }),
  });
  const doc = Object.assign(new EventTarget(), { createElement: () => new Element(), hidden: true });
  const win = new EventTarget();
  const globals = { document: doc, window: win, performance: { now: () => clock } };
  let clock = 0;
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { configurable: true, value });
  try {
    const controls = createTouchControls(canvas as unknown as HTMLCanvasElement, { inputPaused: () => false, onOrbit() {} });
    const stick = parent.children[0]!;
    function pointer(type: string, id: number, y: number, primary = false) {
      canvas.dispatchEvent(Object.assign(new Event(type), {
        pointerId: id, pointerType: id === 1 ? 'pen' : 'touch', button: -1,
        clientX: 60, clientY: y, isPrimary: primary,
      }));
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
    pointer('pointerdown', 1, 150);
    clock = 2400;
    pointer('pointermove', 1, 80);
    assert.ok(stick.classes.has('sprint'));
    clock = 2700;
    pointer('pointerdown', 2, 170);
    assert.ok(controls.orbiting && controls.sprint);
    pointer('pointerup', 2, 170);
    clock = 5000;
    pointer('pointerdown', 3, 190);
    pointer('pointerup', 1, 80);
    assert.ok(stick.classes.has('active') && !controls.orbiting);
    pointer('pointermove', 3, 110);
    assert.ok(controls.sprint);
    pointer('pointerdown', 4, 140, true);
    assert.deepEqual(controls.axes, [0, 0]);
    pointer('pointermove', 4, 80);
    assert.ok(controls.sprint);
    pointer('pointerup', 4, 80);
    atHome();
    pointer('pointerdown', 5, 150);
    win.dispatchEvent(new Event('blur'));
    atHome();
    pointer('pointerdown', 6, 150);
    doc.dispatchEvent(new Event('visibilitychange'));
    atHome();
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
