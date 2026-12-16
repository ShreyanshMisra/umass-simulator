import { access, mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { createServer } from 'vite';
import {
  type AuditDistrict,
  type AuditManifest,
  type AuditManifestEntry,
  GAME_DIR,
  MANIFEST_PATH,
  matchesAuditFilter,
  PAIRS_DIR,
  currentPair,
  pairFile,
  parseAuditFlags,
  ROOT_DIR,
  SHEETS_DIR,
} from './audit-shared';

type Browser = { newPage(o: object): Promise<Page>; close(): Promise<void> };
type Page = {
  goto(url: string): Promise<unknown>;
  waitForFunction(fn: string, arg?: unknown, o?: object): Promise<unknown>;
  waitForSelector(sel: string, o?: object): Promise<unknown>;
  evaluate<T>(fn: string): Promise<T>;
  screenshot(o: object): Promise<unknown>;
  on(event: 'console', fn: (m: { type(): string; text(): string }) => void): void;
};

async function chromium(): Promise<{ launch(o: object): Promise<Browser> }> {
  const name = 'playwright-core';
  try {
    return (await import(/* @vite-ignore */ name)).chromium;
  } catch {
    console.error('audit-snap needs Playwright: npm install --save-dev playwright-core');
    process.exit(1);
  }
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function buildCaptionSvg(entry: AuditManifestEntry): Buffer {
  const parts = [
    entry.id,
    entry.district,
    entry.archetypeOrModule,
    `${entry.heightM}m`,
    ...(entry.triangles !== undefined ? [`${entry.triangles} tris`] : []),
  ];
  const caption = escapeXml(parts.join('  |  '));
  const labelRight = escapeXml(`${entry.name}  (hdg ${entry.headingDeg}°, pitch ${entry.pitchDeg}°)`);
  const svg = `<svg width="1920" height="40" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="40" fill="#171513"/>
  <rect width="1920" height="2" fill="#881c1c"/>
  <text x="16" y="26" fill="#f4ebd9" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="16" font-weight="600">${caption}</text>
  <text x="1904" y="26" fill="#c9b593" text-anchor="end" font-family="system-ui, -apple-system, sans-serif" font-size="14">${labelRight}</text>
</svg>`;
  return Buffer.from(svg);
}

function buildPanelBadgeSvg(text: string): Buffer {
  const label = escapeXml(text);
  const w = Math.max(100, text.length * 9 + 24);
  const svg = `<svg width="${w}" height="28" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="${w}" height="28" rx="4" fill="#171513" fill-opacity="0.78"/>
  <text x="12" y="19" fill="#f4ebd9" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700">${label}</text>
</svg>`;
  return Buffer.from(svg);
}

async function stitchPairCard(entry: AuditManifestEntry, gamePngPath: string, svJpgPath: string, outPairPath: string) {
  const [leftBuf, rightBuf] = await Promise.all([
    sharp(gamePngPath).resize(960, 540, { fit: 'cover' }).toBuffer(),
    sharp(svJpgPath).resize(960, 540, { fit: 'cover' }).toBuffer(),
  ]);

  await sharp({
    create: {
      width: 1920,
      height: 580,
      channels: 3,
      background: { r: 23, g: 21, b: 19 },
    },
  })
    .composite([
      { input: leftBuf, left: 0, top: 0 },
      { input: rightBuf, left: 960, top: 0 },
      { input: buildPanelBadgeSvg('UMASS SIMULATOR'), left: 12, top: 12 },
      { input: buildPanelBadgeSvg('STREET VIEW'), left: 972, top: 12 },
      { input: buildCaptionSvg(entry), left: 0, top: 540 },
    ])
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(outPairPath);
}

async function buildDistrictSheet(district: AuditDistrict, entries: AuditManifestEntry[]) {
  const pairPaths: string[] = [];
  for (const entry of entries) {
    const p = await currentPair(entry);
    if (p) pairPaths.push(p);
  }
  if (!pairPaths.length) {
    await rm(join(SHEETS_DIR, district + '.jpg'), { force: true });
    return;
  }

  const cols = 2;
  const cardW = 1920;
  const cardH = 580;
  const headerH = 56;
  const rows = Math.ceil(pairPaths.length / cols);
  const sheetW = cols * cardW;
  const sheetH = headerH + rows * cardH;

  const headerSvg = Buffer.from(`<svg width="${sheetW}" height="${headerH}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${sheetW}" height="${headerH}" fill="#171513"/>
  <rect y="${headerH - 3}" width="${sheetW}" height="3" fill="#881c1c"/>
  <text x="24" y="37" fill="#f4ebd9" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="24" font-weight="700">DISTRICT: ${escapeXml(district.toUpperCase())}  (${pairPaths.length} Street View pairs)</text>
</svg>`);

  const composites: OverlayOptions[] = [{ input: headerSvg, left: 0, top: 0 }];
  for (let i = 0; i < pairPaths.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const buf = await sharp(pairPaths[i]!).toBuffer();
    composites.push({ input: buf, left: col * cardW, top: headerH + row * cardH });
  }

  const outSheet = join(SHEETS_DIR, `${district}.jpg`);
  await sharp({
    create: {
      width: sheetW,
      height: sheetH,
      channels: 3,
      background: { r: 23, g: 21, b: 19 },
    },
  })
    .composite(composites)
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(outSheet);
  console.log(`[SHEET] ${district} -> audit/sheets/${district}.jpg (${pairPaths.length} pairs)`);
}

async function main() {
  const flags = parseAuditFlags();
  let manifest: AuditManifest;
  try {
    manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8')) as AuditManifest;
  } catch {
    throw new Error('Missing audit/manifest.json. Run `npm run audit:fetch` first.');
  }

  const targets = manifest.entries.filter(e => matchesAuditFilter(e, flags));
  if (!targets.length) {
    throw new Error('No entries in audit/manifest.json matched the provided --district / --only filters.');
  }

  await Promise.all([
    mkdir(GAME_DIR, { recursive: true }),
    mkdir(PAIRS_DIR, { recursive: true }),
    mkdir(SHEETS_DIR, { recursive: true }),
  ]);

  const launcher = await chromium();
  const server = await createServer({
    root: ROOT_DIR,
    logLevel: 'error',
    server: { port: 0, strictPort: false },
  });
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const browser = await launcher.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    args: [
      '--enable-unsafe-swiftshader',
      ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
    ],
  });

  const touchedDistricts = new Set<AuditDistrict>();

  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    page.on('console', m => {
      if (m.type() === 'error') console.warn(`[page] ${m.text()}`);
    });

    for (let i = 0; i < targets.length; i++) {
      const entry = targets[i]!;
      touchedDistricts.add(entry.district);

      const camParam = entry.cam.join(',');
      const lookParam = entry.look.join(',');
      const url = `http://localhost:${port}/?debugCam=1&quality=high&cam=${camParam}&look=${lookParam}`;
      await page.goto(url);
      await page.waitForFunction('window.__umass', undefined, { timeout: 60000 });
      await page.evaluate('window.__umass.ready');
      await page.waitForSelector('#boot-status', { state: 'detached', timeout: 60000 }).catch(() => undefined);

      const gamePngPath = join(GAME_DIR, `${entry.id}.png`);
      await page.screenshot({ path: gamePngPath });

      if (entry.status === 'streetview' && entry.streetViewFile) {
        const svPath = join(ROOT_DIR, entry.streetViewFile);
        if (await fileExists(svPath)) {
          const outPairPath = pairFile(entry);
          await stitchPairCard(entry, gamePngPath, svPath, outPairPath);
          console.log(`[${i + 1}/${targets.length}] ${entry.id} -> game + pair (${entry.district})`);
          continue;
        }
      }
      console.log(`[${i + 1}/${targets.length}] ${entry.id} -> game-only (${entry.district})`);
    }
  } finally {
    await browser.close();
    await server.close();
  }

  for (const district of touchedDistricts) {
    const districtEntries = manifest.entries.filter(e => e.district === district);
    await buildDistrictSheet(district, districtEntries);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
