/**
 * Roadmap Task 2.3, step 1: capture the six fixed grading views.
 *
 *   npm run snap:views                 # all six grading views
 *   npm run snap:views -- dubois aerial # a subset, or any DEBUG_VIEWS name
 *
 * Starts Vite on a free port, opens each `?debugCam=1&view=<name>` page in
 * Chrome, waits until every hero landmark has replaced its stand-in, then
 * writes docs/grader-shots/<name>.png plus views.json with batch counts.
 *
 * Needs `playwright-core` (no bundled browser) and an installed Google Chrome,
 * or set CHROME_PATH to another Chromium executable.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { DEBUG_VIEWS } from '../src/engine/debug-views';

const GRADING = ['pond_chapel', 'dubois', 'southwest', 'ohill_view', 'downtown_strip', 'aerial', 'mcguirk', 'garber', 'dubois_overlook', 'southwest_blossoms'] as const;
const root = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('../docs/grader-shots/', import.meta.url));

type Browser = { newPage(o: object): Promise<Page>; close(): Promise<void> };
type Page = {
  goto(url: string): Promise<unknown>;
  waitForFunction(fn: string, arg?: unknown, o?: object): Promise<unknown>;
  evaluate<T>(fn: string): Promise<T>;
  screenshot(o: object): Promise<unknown>;
  on(event: 'console', fn: (m: { type(): string; text(): string }) => void): void;
};

async function chromium(): Promise<{ launch(o: object): Promise<Browser> }> {
  const name = 'playwright-core';
  try {
    return (await import(/* @vite-ignore */ name)).chromium;
  } catch {
    console.error('snap-views needs Playwright: npm install --save-dev playwright-core');
    process.exit(1);
  }
}

const requested = process.argv.slice(2).filter(a => !a.startsWith('-'));
const views = requested.length ? requested : [...GRADING];
for (const v of views) if (!(v in DEBUG_VIEWS)) throw new Error(`Unknown view "${v}". Known: ${Object.keys(DEBUG_VIEWS).join(', ')}`);

const launcher = await chromium();
const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false } });
await server.listen();
const address = server.httpServer?.address();
const port = typeof address === 'object' && address ? address.port : 5173;
const browser = await launcher.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--use-angle=metal', '--enable-unsafe-swiftshader'],
});
const summary: Record<string, unknown> = {};
try {
  await mkdir(out, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.warn(`[page] ${m.text()}`); });
  for (const view of views) {
    await page.goto(`http://localhost:${port}/?debugCam=1&view=${view}`);
    await page.waitForFunction('window.__umass', undefined, { timeout: 60000 });
    summary[view] = await page.evaluate('window.__umass.ready.then(() => window.__umass.stats())');
    await page.screenshot({ path: `${out}${view}.png` });
    console.log(`${view}.png`, summary[view]);
  }
  if (!requested.length) {
    for (const [name, view] of [['night_pond', 'pond_chapel'], ['night_mcguirk', 'mcguirk'], ['night_downtown', 'downtown_strip']] as const) {
      await page.goto(`http://localhost:${port}/?debugCam=1&view=${view}`);
      await page.waitForFunction('window.__umass', undefined, { timeout: 60000 });
      summary[name] = await page.evaluate('window.__umass.ready.then(() => { window.__umass.setTimeOfDay("night"); return window.__umass.stats(); })');
      await page.screenshot({ path: `${out}${name}.png` });
      console.log(`${name}.png`, summary[name]);
    }
  }
  await writeFile(`${out}views.json`, JSON.stringify({ capturedAt: new Date().toISOString(), views: summary }, null, 2));
} finally {
  await browser.close();
  await server.close();
}
