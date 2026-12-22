import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { HEIGHT_FORMAT, packHeights } from './src/world/height-codec';

const MODULE = 'virtual:world-files';

/**
 * Serves `public/world` data under content-hashed names in builds (`assets/world-<name>-<hash>`), so returning visitors
 * keep it cached until a bake changes it, and packs the campus heightmap on the way. Development uses the raw files.
 */
export function worldFiles(): Plugin {
  let building = false, root = '', outDir = '';
  let files: { name: string; served: string; source: Uint8Array }[] | undefined;
  const collect = () => files ??= readdirSync(join(root, 'public/world')).filter(name => !name.endsWith('.txt')).map(name => {
    let source: Uint8Array = readFileSync(join(root, 'public/world', name));
    if (name === 'heightmap.json') {
      source = Buffer.from(JSON.stringify({ ...JSON.parse(source.toString()), format: HEIGHT_FORMAT }));
    } else if (name === 'heightmap.bin') {
      const { width } = JSON.parse(readFileSync(join(root, 'public/world/heightmap.json'), 'utf8'));
      source = packHeights(new Float32Array(new Uint8Array(source).buffer), width);
    }
    const [stem, extension] = name.split('.');
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 10);
    return { name, served: `assets/world-${stem}-${hash}.${extension}`, source };
  });
  return {
    name: 'world-files',
    configResolved(config) {
      building = config.command === 'build';
      root = config.root;
      outDir = config.build.outDir;
    },
    resolveId: id => id === MODULE ? '\0' + MODULE : undefined,
    load(id) {
      if (id !== '\0' + MODULE) return;
      const served = building ? Object.fromEntries(collect().map(file => [file.name, file.served])) : {};
      return `export const worldFiles = ${JSON.stringify(served)};`;
    },
    generateBundle() {
      for (const { served, source } of collect()) this.emitFile({ type: 'asset', fileName: served, source });
    },
    transformIndexHtml: html => building
      ? collect().reduce((page, { name, served }) => page.replace(`"./world/${name}"`, `"./${served}"`), html)
      : html,
    closeBundle() {
      // The raw copies from `public` are never requested by a build.
      if (building) for (const { name } of collect()) rmSync(join(resolve(root, outDir), 'world', name), { force: true });
    },
  };
}
