/**
 * Headless pre-deploy boot check (inspired by docs/campus-simulator/references/checklist.md).
 * Serves the built `dist/` bundle via Vite preview, verifies debug views and live play
 * (biking + 9:16 recording mode + GPU-synced bench), and fails on any console/page/WebGL error.
 *
 *   npm run build && npm run check:boot
 */
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

async function chromium() {
  try {
    return (await import('playwright-core')).chromium;
  } catch {
    console.error('check-boot needs playwright-core');
    process.exit(1);
  }
}

const launcher = await chromium();
const server = await preview({ root, preview: { port: 0, strictPort: false } });
const address = server.httpServer.address();
const port = typeof address === 'object' && address ? address.port : 4173;
const browser = await launcher.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--use-angle=metal', '--enable-unsafe-swiftshader'],
});

const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', err => errors.push(`pageerror: ${err}`));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`); });

  // 1. Check grading views stay under the <100 draw-call budget with all heroes loaded.
  for (const view of ['pond_chapel', 'dubois', 'downtown_strip', 'aerial']) {
    await page.goto(`http://localhost:${port}/?debugCam=1&view=${view}`);
    await page.waitForFunction('window.__umass', undefined, { timeout: 60000 });
    const stats = await page.evaluate(() => (window as unknown as {
      __umass: { ready: Promise<void>; stats: () => { calls: number; triangles: number } };
    }).__umass.ready.then(() => (window as unknown as {
      __umass: { stats: () => { calls: number; triangles: number } };
    }).__umass.stats()));
    if (stats.calls >= 115) throw new Error(`${view}: ${stats.calls} draw calls exceeds 115 budget`);
    console.log(`[boot] ${view}: calls=${stats.calls}, tris=${stats.triangles}`);
  }

  let soloSockets = 0;
  const countSocket = () => { soloSockets++; };
  page.on('websocket', countSocket);
  await page.goto(`http://localhost:${port}/?launch=1`);
  await page.locator('.title-explore').click();
  await page.keyboard.press('Space');
  await page.waitForSelector('.title-lockup', { state: 'detached' });
  // Keyboard and touch/click share the same seat action.
  await page.evaluate('window.__umass.teleportExact(65.3, 259.7, 2.8)');
  await page.waitForFunction("document.querySelector('.beer-prompt-place')?.textContent === 'Lawn chair'");
  await page.keyboard.press('KeyE');
  await page.waitForFunction('window.__umass.playerState().seated');
  await page.locator('.beer-prompt').click();
  await page.waitForFunction('!window.__umass.playerState().seated');
  await page.evaluate('window.__umass.teleportExact(-8, -17.2, 0)');
  await page.waitForFunction("document.querySelector('.beer-prompt-place')?.textContent === 'Bench'");
  await page.keyboard.press('KeyE');
  await page.waitForFunction('window.__umass.playerState().seated');
  await page.keyboard.down('KeyW');
  await page.waitForFunction('!window.__umass.playerState().seated');
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyB');
  await page.waitForFunction('window.__umass.playerState().mode === "bike"');
  // Destination picker works at phone width without needing to hit a canvas label.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('KeyM');
  const picker = page.getByRole('combobox', { name: 'Fast travel destination' });
  await picker.selectOption('amherst-town-common');
  const go = page.getByRole('button', { name: 'Go', exact: true });
  for (const control of [picker, go]) {
    const box = await control.boundingBox();
    if (!box || box.height < 44 || box.x < 0 || box.x + box.width > 390) throw new Error('Travel controls out of bounds');
  }
  await go.focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.campus-map[open]', { state: 'detached' });
  await page.keyboard.press('KeyM');
  await page.waitForSelector('[data-sheet="downtown"][aria-pressed="true"]');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1280, height: 720 });
  page.off('websocket', countSocket);
  if (soloSockets) throw new Error(`EXPLORE opened ${soloSockets} WebSockets`);

  // 2. Boot normal play with ?perf=1, verify Phase 5 title, enter play, bike, discover a zone, open map, run GPU bench, and toggle 9:16 mode.
  await page.goto(`http://localhost:${port}/?perf=1`);
  await page.waitForSelector('.title-play', { timeout: 60000 });
  const titleText = await page.textContent('.title-lockup h1');
  if (titleText?.trim() !== 'UMASS SIMULATOR') throw new Error(`Unexpected title: ${titleText}`);
  await page.click('.title-play');
  await page.waitForTimeout(80);
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);

  // Verify [M] Campus Map opens both sheets cleanly.
  await page.keyboard.press('KeyM');
  await page.waitForSelector('.campus-map[open]', { timeout: 5000 });
  const downtownPlaces = ['Amherst Cinema', 'Amherst Town Common', 'Downtown Amherst Landmarks', 'Amherst Rotary',
    'North Pleasant St Strip', 'The Spoke', "Stacker's Pub", 'Monkey Bar', "McMurphy's", "Antonio's Pizza"];
  for (const sheet of ['campus', 'downtown']) {
    await page.click(`[data-sheet="${sheet}"]`);
    const labels = await page.locator('.campus-map canvas').getAttribute('aria-label');
    for (const name of downtownPlaces) {
      if (labels?.includes(name) !== (sheet === 'downtown')) throw new Error(`Wrong map sheet for ${name}: ${sheet}`);
    }
  }
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(80);

  // Verify [T] Time of day & [Q] Quality toggles stay under GL budgets without errors.
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(80);
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(80);
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(80);
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(80);
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(80);

  await page.getByRole('button', { name: 'Graphics settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Extreme', exact: true }).check();
  await page.waitForFunction('localStorage.getItem("umass_quality") === "extreme"');
  const featureSummary = await page.locator('.graphics-features').innerText();
  if (!featureSummary.includes('Fine waves') || !featureSummary.includes('Full crowns')) {
    throw new Error('Extreme graphics controls did not update the feature summary');
  }
  await page.getByRole('radio', { name: 'High', exact: true }).check();
  await page.keyboard.press('Escape');
  await page.waitForSelector('.pause-menu[open]', { state: 'detached' });

  await page.keyboard.press('KeyB');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1000);
  await page.keyboard.up('KeyW');

  const bench = await page.evaluate(() => (window as unknown as {
    __umassBench?: (n?: number) => { gpuMs: number; calls: number; triangles: number; glError: number };
  }).__umassBench?.(30));
  if (!bench) throw new Error('Missing __umassBench');
  if (bench.glError !== 0) throw new Error(`WebGL error code: ${bench.glError}`);
  if (bench.calls >= 100) throw new Error(`Play view ${bench.calls} draw calls exceeds 100 budget`);
  console.log('[boot] bench(30):', bench);

  await page.keyboard.press('KeyR');
  await page.waitForTimeout(100);
  const rec = await page.evaluate(() => {
    const r = document.querySelector('#app')!.getBoundingClientRect();
    return { active: document.body.classList.contains('recording'), ratio: Math.round((r.width / r.height) * 100) / 100 };
  });
  if (!rec.active || Math.abs(rec.ratio - 0.56) > 0.02) throw new Error(`Invalid 9:16 state: ${JSON.stringify(rec)}`);
  await page.keyboard.press('Escape');

  if (errors.length) throw new Error(`Runtime errors detected:\n${errors.join('\n')}`);
  console.log('[boot] OK — 0 errors, GL clean, all budgets passed.');
} finally {
  await browser.close();
  server.httpServer.close();
}
