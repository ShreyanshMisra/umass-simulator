import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { build, preview } from 'vite';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { ZonesData } from '../src/world/geodata';
import { createDestinations } from '../src/world/destinations';

const results = 'browser-results';
const scratch = await mkdtemp(join(tmpdir(), 'campus-review-'));
const catalog = createDestinations(JSON.parse(await readFile('public/world/zones.json', 'utf8')) as ZonesData);
const route = process.argv.includes('--route');
let relay: ChildProcess | undefined;
let browser: Browser | undefined;
let server: Awaited<ReturnType<typeof preview>> | undefined;
let relayPort = 0, origin = '';
const errors: string[] = [];

async function startRelay() {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, DATABASE_URL: '', PORT: String(relayPort), STATS_FILE: join(scratch, 'stats.json') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  relay = child;
  const timeout = setTimeout(() => child.kill(), 10000);
  try {
    let output = '';
    for await (const chunk of child.stdout.iterator({ destroyOnReturn: false })) {
      output += String(chunk);
      const match = output.match(/listening on port (\d+)\r?\n/);
      if (match) { relayPort = Number(match[1]); child.stdout.resume(); return; }
    }
    throw new Error('Local relay failed to start');
  } finally { clearTimeout(timeout); }
}
async function stopRelay() {
  if (relay && relay.exitCode === null && relay.signalCode === null) {
    const exited = once(relay, 'exit');
    relay.kill();
    await exited;
  }
  relay = undefined;
}
async function until(check: () => boolean, message: string) {
  const end = Date.now() + 30000;
  while (!check()) {
    if (Date.now() > end) throw new Error(message);
    await delay(100);
  }
}
async function open(page: Page, url: string, play = false) {
  page.setDefaultTimeout(60000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url);
  await page.locator(play ? '.title-play' : '.title-explore').click();
  await page.waitForSelector('.title-lockup', { state: 'detached' });
  await page.keyboard.press('Space');
}
async function travel(page: Page, id: string) {
  await page.keyboard.press('KeyM');
  await page.locator('.map-picker select').selectOption(id);
  await page.locator('[data-go]').click();
  await page.waitForSelector('.campus-map[open]', { state: 'detached' });
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}
async function review(page: Page) {
  await page.evaluate('window.__umass.ready');
  for (const id of ['rec-room', 'old-chapel', 'du-bois', 'antonios']) {
    await travel(page, id);
    const { anchor } = catalog.resolve(id)!;
    for (const [width, height] of [[1280, 720], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      const info = await page.evaluate(`window.__umass.inspectArrival(${anchor.join(',')})`) as { clear: boolean; inFrame: boolean };
      await page.screenshot({ path: `${results}/${id}-${width}.png` });
      console.log(id, width, info);
      assert.ok(info.clear && info.inFrame, `Check ${id} arrival at ${width}px`);
    }
  }
  await page.keyboard.press('KeyM');
  await page.locator('[data-back]').click();
  await page.keyboard.press('KeyM');
  await page.waitForSelector('[data-sheet="campus"][aria-pressed="true"]');
  await page.locator('[data-unvisited]').click();
  assert.equal(await page.locator('.map-picker option[value="du-bois-overlook"]').count(), 0);
  await page.locator('[data-unvisited]').click();
  await page.locator('.map-picker select').selectOption('antonios');
  await page.evaluate("window.__umass.setTimeOfDay('night')");
  await page.locator('[data-share]').click();
  await page.screenshot({ path: results + '/map-390.png' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.screenshot({ path: results + '/map-1280.png' });
  assert.match(await page.locator('.map-share span').innerText(), /Antonio.*Night/);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await page.locator('.map-share button').click();
  await page.getByText('Copied!', { exact: true }).waitFor();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(link, origin + '/?loc=antonios&tod=night');
  await page.close();
  const fresh = await browser!.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
  await open(fresh, link);
  await fresh.keyboard.press('KeyM');
  await fresh.waitForSelector('[data-sheet="downtown"][aria-pressed="true"]');
  await fresh.locator('[data-share]').tap();
  assert.match(await fresh.locator('.map-share span').innerText(), /Night/);
  await fresh.locator('[data-share]').tap();
  await fresh.locator('.map-picker select').selectOption('du-bois-overlook');
  await fresh.locator('[data-go]').tap();
  await fresh.keyboard.press('KeyM');
  await fresh.locator('.map-picker select').selectOption('antonios');
  await fresh.locator('[data-go]').tap();
  await fresh.keyboard.press('KeyM');
  await fresh.locator('[data-back]').tap();
  await fresh.keyboard.press('KeyM');
  await fresh.waitForSelector('[data-sheet="campus"][aria-pressed="true"]');
  await fresh.close();
}
async function multiplayer() {
  const pages = await Promise.all([0, 1].map(() => browser!.newPage({ viewport: { width: 640, height: 480 } })));
  const frames = [0, 0];
  let closed = 0;
  for (const [i, page] of pages.entries()) {
    page.on('websocket', ws => {
      ws.on('close', () => closed++);
      ws.on('framereceived', ({ payload }) => {
        if (Buffer.isBuffer(payload) && payload.length === 10) frames[i] = frames[i]! + 1;
      });
    });
    await open(page, origin + '/?room=review&launch=1', true);
  }
  await until(() => frames.every(n => n > 0), 'Clients did not receive each other');
  await stopRelay();
  await until(() => closed >= 2, 'Clients failed to disconnect');
  frames.fill(0);
  await startRelay();
  await until(() => frames.every(n => n > 0), 'Clients did not resume receiving poses');
  console.log('Two clients exchanged poses before and after relay restart');
}
async function measure(page: Page) {
  await page.keyboard.down('KeyW');
  await page.waitForFunction('Math.hypot(window.__umass.playerState().velocity.x, window.__umass.playerState().velocity.z) > 0.1');
  const firstMovementMs = await page.evaluate(() => Math.round(performance.now()));
  await page.keyboard.up('KeyW');
  await page.evaluate('window.__umass.ready');
  const samples = [];
  for (const id of ['campus-pond', 'du-bois', 'antonios']) {
    await travel(page, id);
    await page.evaluate('window.__umassFrames.reset()');
    await page.keyboard.down('KeyW');
    await page.waitForFunction('window.__umassFrames.summary().samples >= 90');
    await page.keyboard.up('KeyW');
    samples.push({ id, metrics: await page.evaluate('window.__umassFrames.summary()') });
  }
  const report = { firstMovementMs, samples };
  console.log(JSON.stringify(report));
  await writeFile(results + '/route.json', JSON.stringify(report, null, 2));
}
try {
  await mkdir(results, { recursive: true });
  await startRelay();
  process.env.VITE_MP_URL = 'ws://127.0.0.1:' + relayPort;
  process.env.VITE_STATS_URL = '';
  const config = { build: { outDir: join(scratch, 'dist') }, logLevel: 'error' as const };
  await build(config);
  server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
  const address = server.httpServer.address();
  assert.ok(address && typeof address === 'object');
  origin = 'http://127.0.0.1:' + address.port;
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  let sockets = 0;
  page.on('websocket', () => sockets++);
  // Stall the real tree download so the lower tier must boot without it.
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  let requests = 0;
  if (!route) {
    await page.route('**/campus-trees-*.bin', async request => {
      requests++;
      await blocked;
      await request.continue();
    });
  }
  await open(page, origin + (route ? '/?launch=1&perf=1' : '/?launch=1'));
  if (!route) {
    await page.evaluate("window.__umass.setQuality('low')");
    assert.equal(requests, 1);
    await page.evaluate("window.__umass.setQuality('high')");
    release();
    await page.evaluate('window.__umass.ready');
    assert.equal(requests, 1);
  }
  if (route) await measure(page);
  else {
    await review(page);
    assert.equal(sockets, 0);
    await multiplayer();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server?.httpServer.close();
  await stopRelay();
  await rm(scratch, { recursive: true, force: true });
}
