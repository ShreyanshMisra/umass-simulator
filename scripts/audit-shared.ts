import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type AuditDistrict =
  | 'academic-core'
  | 'southwest'
  | 'central-ohill'
  | 'northeast'
  | 'sylvan-north'
  | 'downtown';

export const AUDIT_DISTRICTS: readonly AuditDistrict[] = [
  'academic-core',
  'southwest',
  'central-ohill',
  'northeast',
  'sylvan-north',
  'downtown',
];

export type Spot3 = [x: number, aboveGround: number, z: number];

export interface AuditManifestEntry {
  id: string;
  name: string;
  district: AuditDistrict;
  type: 'landmark' | 'generic';
  buildingIds: string[];
  archetypeOrModule: string;
  heightM: number;
  triangles?: number;
  cam: Spot3;
  look: Spot3;
  streetViewFile?: string;
  panoLatLng?: [lat: number, lng: number];
  headingDeg: number;
  pitchDeg: number;
  status: 'streetview' | 'game-only';
}

export interface AuditManifest {
  generatedAt: string;
  entries: AuditManifestEntry[];
}

export const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url));
export const AUDIT_DIR = join(ROOT_DIR, 'audit');
export const REFS_DIR = join(AUDIT_DIR, 'refs');
export const GAME_DIR = join(AUDIT_DIR, 'game');
export const PAIRS_DIR = join(AUDIT_DIR, 'pairs');
export const SHEETS_DIR = join(AUDIT_DIR, 'sheets');
export const MANIFEST_PATH = join(AUDIT_DIR, 'manifest.json');

/**
 * Compute compass heading in degrees [0, 360) in UMass Simulator coordinates
 * (+X east, +Z south) from camera (cx, cz) toward target (tx, tz).
 * North (-Z) = 0, East (+X) = 90, South (+Z) = 180, West (-X) = 270.
 */
export function computeHeadingDeg(cx: number, cz: number, tx: number, tz: number): number {
  return ((Math.atan2(tx - cx, -(tz - cz)) * 180) / Math.PI + 360) % 360;
}

/**
 * Compute camera pitch in degrees [-90, 90] from camera world point (cx, cy, cz)
 * toward target world point (tx, ty, tz).
 */
export function computePitchDeg(cx: number, cy: number, cz: number, tx: number, ty: number, tz: number): number {
  const horiz = Math.hypot(tx - cx, tz - cz);
  const raw = (Math.atan2(ty - cy, Math.max(0.01, horiz)) * 180) / Math.PI;
  return Math.max(-90, Math.min(90, raw));
}

/**
 * Horizontal FOV in degrees matching Three.js PerspectiveCamera(58) at 16:9 (~89 deg).
 */
export function streetViewHorizontalFovDeg(verticalFovDeg = 58, aspect = 16 / 9): number {
  const halfV = (verticalFovDeg * Math.PI) / 360;
  return Math.round((2 * Math.atan(aspect * Math.tan(halfV)) * 180) / Math.PI);
}

/** Round coordinate to 2 decimal places for clean manifest JSON & query strings. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Tiny zero-dependency .env.local loader (works on Node 20.11+ as well as Node 22+).
 * Populates process.env for any keys not already set in the environment.
 */
export async function loadEnvLocal(envPath = join(ROOT_DIR, '.env.local')): Promise<void> {
  let raw: string;
  try {
    raw = await readFile(envPath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eq = withoutExport.indexOf('=');
    if (eq <= 0) continue;
    const key = withoutExport.slice(0, eq).trim();
    let val = withoutExport.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    } else {
      const comment = val.indexOf(' #');
      if (comment >= 0) val = val.slice(0, comment).trim();
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

export interface AuditCliFlags {
  districts?: Set<AuditDistrict>;
  only?: Set<string>;
  force: boolean;
}

export function parseAuditFlags(argv = process.argv.slice(2)): AuditCliFlags {
  const flags: AuditCliFlags = { force: false };
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i]!;
    if (arg === '--district' || arg === '--only') {
      const value = argv[++i];
      if (!value || value.startsWith('-')) throw new Error('Missing value for ' + arg);
      arg += '=' + value;
    }
    if (arg === '--force') {
      flags.force = true;
    } else if (arg.startsWith('--district=')) {
      const list = arg
        .slice('--district='.length)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      if (!list.length || flags.districts) throw new Error('Empty or repeated --district');
      for (const d of list) {
        if (!AUDIT_DISTRICTS.includes(d as AuditDistrict)) {
          throw new Error(`Unknown district "${d}". Valid: ${AUDIT_DISTRICTS.join(', ')}`);
        }
      }
      flags.districts = new Set(list as AuditDistrict[]);
    } else if (arg.startsWith('--only=')) {
      const list = arg
        .slice('--only='.length)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      if (!list.length || flags.only) throw new Error('Empty or repeated --only');
      flags.only = new Set(list);
    } else {
      throw new Error('Unknown audit argument ' + arg);
    }
  }
  return flags;
}

export function matchesAuditFilter<T extends { id: string; district: AuditDistrict }>(
  item: T,
  flags: AuditCliFlags,
): boolean {
  if (flags.only && !flags.only.has(item.id)) return false;
  if (flags.districts && !flags.districts.has(item.district)) return false;
  return true;
}

export function captureKey(parameters: object): string {
  return createHash('sha256').update(JSON.stringify(parameters)).digest('hex').slice(0, 20);
}

export function pairFile(entry: AuditManifestEntry): string {
  return join(PAIRS_DIR, entry.id + '-' + captureKey(entry) + '.jpg');
}

export async function currentPair(entry: AuditManifestEntry): Promise<string | undefined> {
  if (entry.status !== 'streetview' || !entry.streetViewFile) return;
  const path = pairFile(entry);
  try {
    const [pair, game, ref] = await Promise.all([
      stat(path), stat(join(GAME_DIR, entry.id + '.png')), stat(join(ROOT_DIR, entry.streetViewFile)),
    ]);
    if (pair.mtimeMs >= Math.max(game.mtimeMs, ref.mtimeMs)) return path;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
