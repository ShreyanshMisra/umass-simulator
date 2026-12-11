import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fitLetteringFont } from '../src/world/landmarks/atlas';
import { DECALS } from '../src/world/landmarks/kit';

// The 1 px step-down search lettering() used before, kept as the reference.
function referenceFont(ctx: FakeCtx, text: string, w: number, h: number, font: string, tracking = 0) {
  let size = h;
  do { ctx.font = font.replace('$', String(size)); size -= 1; }
  while (size > 6 && ctx.measureText(text).width + tracking * text.length > w * 0.92);
  return ctx.font;
}

/** A canvas stand-in whose text width is a monotonic function of the px size in ctx.font. */
class FakeCtx {
  font = '';
  measures = 0;
  constructor(private readonly advance: (size: number, ch: string, bold: boolean) => number) {}
  measureText(text: string) {
    this.measures++;
    const size = Number(this.font.match(/([\d.e+-]+)px/)![1]);
    const bold = this.font.includes('bold');
    let width = 0;
    for (const ch of text) width += this.advance(size, ch, bold);
    return { width } as TextMetrics;
  }
}

const glyph = (ch: string) => (ch === ' ' ? 0.28 : /[MW@]/.test(ch) ? 0.86 : /[il.,'!|]/.test(ch) ? 0.3 : /[A-Z]/.test(ch) ? 0.68 : 0.54);
const MODELS: Record<string, (size: number, ch: string, bold: boolean) => number> = {
  linear: (size, ch, bold) => size * glyph(ch) * (bold ? 1.08 : 1),
  hinted: (size, ch, bold) => Math.round(size * glyph(ch) * (bold ? 1.08 : 1)),
  quarterPx: (size, ch) => Math.ceil(size * glyph(ch) * 4) / 4,
  superlinear: (size, ch) => glyph(ch) * size ** 1.07,
  sublinear: (size, ch) => glyph(ch) * (size ** 0.93 + 1.5),
};

// Every lettering() call in atlas.ts: its text, font and tracking.
const source = readFileSync(new URL('../src/world/landmarks/atlas.ts', import.meta.url), 'utf8');
const calls = [...source.matchAll(/\blettering\(\s*c\s*,\s*(?:'([^']*)'|"([^"]*)"|(\w+))\s*,[^,]+,[^,]+,\s*'([^']+)'\s*,\s*'[^']+'\s*(?:,\s*\{([^}]*)\})?\s*\)/g)];
const labels = calls.flatMap(([, single, double, variable, font, options]) => {
  const tracking = Number(options?.match(/tracking:\s*(\d+)/)?.[1] ?? 0);
  const texts = variable ? [...'UMASSMINUTEMENUMSBC0123456789'] : [single ?? double!];
  return texts.map(text => ({ text, font: font!, tracking }));
});

test('lettering: every call in atlas.ts was found', () => {
  const total = source.match(/\blettering\(\s*c\s*,/g)!.length;
  assert.equal(calls.length, total);
  assert.ok(total >= 45);
});

test('fitLetteringFont picks the same font as the old 1 px search for every label', () => {
  // The decal sizes in use, the heights the painters pass (h, h - 4, h * 0.45, fixed 42 / 44 px ...) and a sweep.
  const widths = new Set<number>([...Object.values(DECALS).map(([, , w]) => w), 8, 30, 64, 100]);
  const heights = new Set<number>([42, 44, 3, 6, 7, 7.5, 8, 9.99]);
  for (const [, , , h] of Object.values(DECALS)) for (const f of [1, 0.35, 0.45, 0.46, 0.6]) heights.add(h * f).add(h - 4).add(h - 8);
  for (let h = 4; h <= 120; h += 3.7) heights.add(h);
  let cases = 0, oldMeasures = 0, newMeasures = 0;
  for (const [name, advance] of Object.entries(MODELS)) {
    for (const { text, font, tracking } of labels) {
      for (const w of widths) {
        for (const h of heights) {
          const before = new FakeCtx(advance), after = new FakeCtx(advance);
          const expected = referenceFont(before, text, w, h, font, tracking);
          fitLetteringFont(after as unknown as CanvasRenderingContext2D, text, w, h, font, tracking);
          assert.equal(after.font, expected, `${name}: "${text}" w ${w} h ${h} ${font}`);
          cases++;
          oldMeasures += before.measures;
          newMeasures += after.measures;
        }
      }
    }
  }
  assert.ok(cases > 10_000);
  assert.ok(newMeasures * 2 < oldMeasures, `measureText calls ${newMeasures} vs ${oldMeasures}`);
});
