import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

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
  const calls = [...loader.matchAll(/fetch\(new URL\(([^,]+), base\), \{([^}]*)\}\)/g)];
  assert.ok(calls.length >= 2, 'the world file fetches were found');
  for (const [, , init] of calls) assert.equal(init!.trim(), 'signal', 'fetch init must not change mode, credentials or cache');
  assert.match(loader, /new URL\(import\.meta\.env\.BASE_URL \+ 'world\/', document\.baseURI\)/);
});
