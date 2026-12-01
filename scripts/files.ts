import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const cache = fileURLToPath(new URL('../.cache/', import.meta.url));
export const world = fileURLToPath(new URL('../public/world/', import.meta.url));

export async function writeAtomic(path: string, data: string | Uint8Array) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(tmp, data);
    await rename(tmp, path);
  } finally {
    await rm(tmp, { force: true });
  }
}

export async function readCache(path: string) {
  if (process.argv.includes('--refresh')) return undefined;
  try {
    return await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return undefined;
  }
}

export async function download(url: URL, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init, signal: AbortSignal.timeout(90000),
    headers: { 'User-Agent': 'UMassSimulator/0.1 (offline campus world data bake)', ...init.headers },
  });
  if (!response.ok) throw new Error(`${url.hostname} returned HTTP ${response.status}`);
  return response;
}
