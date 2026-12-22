import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { unpackHeights } from '../src/world/height-codec';
import { worldFiles } from '../world-files';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const loader = readFileSync(new URL('../src/world/load-terrain.ts', import.meta.url), 'utf8');

const preloads = [...html.matchAll(/<link\b[^>]*\brel="preload"[^>]*>/g)].map(([tag]) => ({
  tag,
  href: tag.match(/\bhref="([^"]+)"/)?.[1],
}));

test('index.html preloads exactly the world files loadTerrainData fetches', () => {
  // FILE_WEIGHTS in load-terrain.ts lists every file loadTerrainData reads.
  const weights = loader.match(/const FILE_WEIGHTS[^{]*\{([^}]*)\}/)?.[1];
  assert.ok(weights, 'FILE_WEIGHTS found');
  const fetched = [...weights.matchAll(/'([^']+)':/g)].map(m => m[1]).sort();
  const preloaded = preloads.map(p => p.href?.replace(/^\.\/world\//, '')).sort();
  assert.deepEqual(preloaded, fetched);
  for (const { href } of preloads) assert.match(href!, /^\.\/world\/[\w.-]+$/, 'relative to the page, like BASE_URL ./ + world/');
});

test('the preloads can be reused by the fetches (no second download)', () => {
  // A fetch() only takes a preloaded response when the request matches it: same URL, destination "fetch",
  // mode "cors" and credentials "same-origin". That is as="fetch" with a bare crossorigin attribute (anonymous) on
  // the link, and fetch() with its defaults (no mode, credentials or cache override) in the loader.
  assert.ok(preloads.length > 0);
  for (const { tag } of preloads) {
    assert.match(tag, /\bas="fetch"/);
    assert.match(tag, /\scrossorigin(\s|\/?>)/, 'bare crossorigin, i.e. anonymous');
  }
  const calls = [...loader.matchAll(/fetch\(worldUrl\(([^)]+)\), \{([^}]*)\}\)/g)];
  assert.ok(calls.length >= 2, 'the world file fetches were found');
  for (const [, , init] of calls) assert.equal(init!.trim(), 'signal', 'fetch init must not change mode, credentials or cache');
  assert.match(loader, /worldFiles\[file\] \?\? 'world\/' \+ file/, 'the page and the loader share one name per file');
});

test('builds serve world data under content-hashed names and a packed heightmap', () => {
  const plugin = worldFiles() as unknown as {
    configResolved(config: object): void;
    load(id: string): string;
    transformIndexHtml(html: string): string;
    generateBundle(this: { emitFile(file: { fileName: string; source: Uint8Array }): void }): void;
  };
  plugin.configResolved({ command: 'build', root: fileURLToPath(new URL('..', import.meta.url)), build: { outDir: 'dist' } });
  const page = plugin.transformIndexHtml(html);
  const served: Record<string, string> = JSON.parse(plugin.load('\0virtual:world-files').match(/\{.*\}/)![0]);
  const emitted = new Map<string, Uint8Array>();
  plugin.generateBundle.call({ emitFile: file => { emitted.set(file.fileName, file.source); } });
  for (const { href } of preloads) {
    const path = served[href!.replace('./world/', '')]!;
    assert.match(path, /^assets\/world-[\w-]+-[0-9a-f]{10}\.(json|bin)$/, 'covered by the immutable /assets/ cache rule');
    assert.ok(page.includes(`href="./${path}"`), `${href} preload points at the hashed file`);
    assert.ok(emitted.has(path));
  }
  assert.doesNotMatch(page, /\.\/world\//);

  const meta = JSON.parse(readFileSync(new URL('../public/world/heightmap.json', import.meta.url), 'utf8'));
  const raw = readFileSync(new URL('../public/world/heightmap.bin', import.meta.url));
  const packed = emitted.get(served['heightmap.bin']!)!;
  assert.equal(packed.length, raw.length / 2);
  const heights = unpackHeights(packed, meta.width);
  let worst = 0;
  for (let i = 0; i < heights.length; i++) worst = Math.max(worst, Math.abs(heights[i]! - raw.readFloatLE(i * 4)));
  assert.ok(worst <= 0.00502, `heights stay within half a centimetre (${worst})`);
});
