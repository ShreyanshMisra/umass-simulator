import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

export const ATLAS_TILE = 512;
export const ATLAS_GUTTER = 10;
export const ATLAS_WIDTH = ATLAS_TILE * 4;
export const ATLAS_HEIGHT = ATLAS_TILE * 3;
const size = ATLAS_TILE - 2 * ATLAS_GUTTER;

async function photos(directory, id) {
  const { data: color, info } = await sharp(join(directory, id + '-Color.jpg')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const normal = await sharp(join(directory, id + '-NormalGL.jpg')).removeAlpha().raw().toBuffer();
  const alpha = await sharp(join(directory, id + '-Opacity.jpg')).greyscale().raw().toBuffer();
  const { width, height } = info;
  const labels = new Int32Array(alpha.length);
  const queue = new Int32Array(alpha.length);
  const leaves = [];
  let label = 0;
  for (let start = 0; start < alpha.length; start++) {
    if (alpha[start] < 145 || labels[start]) continue;
    labels[start] = ++label;
    let left = width, right = 0, top = height, bottom = 0;
    let head = 0, tail = 1;
    queue[0] = start;
    while (head < tail) {
      const index = queue[head++];
      const x = index % width, y = (index / width) | 0;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (const next of [x > 0 ? index - 1 : -1, x + 1 < width ? index + 1 : -1, index - width, index + width]) {
        if (next < 0 || next >= alpha.length || labels[next] || alpha[next] < 145) continue;
        labels[next] = label;
        queue[tail++] = next;
      }
    }
    if (tail < 1500 || right - left < 35 || bottom - top < 35) continue;
    leaves.push({ label, left, top, width: right - left + 1, height: bottom - top + 1, area: tail });
  }
  leaves.sort((a, b) => b.area - a.area);
  if (leaves.length < 3) throw new Error(`Could not isolate leaves in scan ${id}`);
  return { color, normal, alpha, labels, width, leaves: leaves.slice(0, 8) };
}

const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
function autumnColor(r, g, b, species, variation) {
  if (species !== 'redOak' || variation > .84) return [r, g, b];
  // The oak scan is green. Shift its pigment toward late-season copper while
  // preserving local luminance, veins, and spotting from the photographed leaf.
  const luminance = r * .23 + g * .68 + b * .09;
  const copper = [luminance * 1.15 + 11, luminance * (.30 + variation * .29) + 9, luminance * .19 + 13];
  const grade = .83 - variation * .18;
  return copper.map((channel, i) => channel * grade + [r, g, b][i] * (1 - grade));
}

function blitLeaf(target, normals, scan, leaf, cx, cy, dilation, rotation, brightness, species, variation) {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const radius = Math.ceil(dilation * Math.hypot(leaf.width, leaf.height) / 2);
  const halfW = leaf.width / 2, halfH = leaf.height / 2;
  for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(size, cy + radius); y++) {
    for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(size, cx + radius); x++) {
      const rx = (x - cx) / dilation, ry = (y - cy) / dilation;
      const ux = Math.floor(rx * c + ry * s + halfW), uy = Math.floor(-rx * s + ry * c + halfH);
      if (ux < 0 || uy < 0 || ux >= leaf.width || uy >= leaf.height) continue;
      const pixel = (leaf.top + uy) * scan.width + leaf.left + ux;
      if (scan.labels[pixel] !== leaf.label) continue;
      const source = pixel * 3, dest = (y * size + x) * 4;
      const rgb = autumnColor(scan.color[source], scan.color[source + 1], scan.color[source + 2], species, variation);
      for (let i = 0; i < 3; i++) target[dest + i] = Math.round(clamp(rgb[i] * brightness, 0, 255));
      target[dest + 3] = scan.alpha[pixel];
      const nx = scan.normal[source] - 128, ny = scan.normal[source + 1] - 128;
      normals[dest] = clamp(Math.round(128 + c * nx + s * ny), 0, 255);
      normals[dest + 1] = clamp(Math.round(128 - s * nx + c * ny), 0, 255);
      normals[dest + 2] = scan.normal[source + 2];
      normals[dest + 3] = 255;
    }
  }
}

async function scannedCluster(scan, species, distant) {
  const color = Buffer.alloc(size * size * 4);
  const normal = Buffer.alloc(size * size * 4);
  for (let i = 0; i < normal.length; i += 4) {
    normal[i] = normal[i + 1] = 128;
    normal[i + 2] = normal[i + 3] = 255;
  }
  const clumps = distant ? 11 : 6;
  for (let branch = 0; branch < clumps; branch++) {
    const phase = branch * 2.399963;
    const radius = (distant ? 151 : 136) * Math.sqrt(branch / clumps);
    const bx = size * .5 + Math.cos(phase) * radius;
    const by = size * .51 + Math.sin(phase) * radius;
    const leaves = distant ? 12 : 8;
    for (let i = 0; i < leaves; i++) {
      const angle = phase + (i % 2 ? 1 : -1) * (0.48 + (i % 5) * .22);
      const reach = (i - 1.6) * (distant ? 7 : 10);
      const leaf = scan.leaves[(branch * 3 + i * 5) % scan.leaves.length];
      const width = (distant ? 48 : 68) + (i * 11 % 37);
      const variation = (branch * 17 + i * 31) % 97 / 96;
      const brightness = .78 + variation * .37;
      blitLeaf(color, normal, scan, leaf, bx + Math.cos(angle) * reach, by + Math.sin(angle) * reach,
        width / Math.max(leaf.width, leaf.height), angle + Math.PI / 2, brightness, species, variation);
    }
  }
  return { color, normal };
}

async function pineCluster(input, distant) {
  const decals = [];
  const count = distant ? 17 : 8;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.39996;
    const radius = Math.sqrt(i / count) * 144;
    const pixels = (distant ? 158 : 177) + i % 4 * 14;
    const copy = await sharp(input).rotate(i * 53, { background: '#17231200' }).resize(pixels, pixels).png().toBuffer();
    decals.push({ input: copy, left: Math.round(size / 2 + Math.cos(angle) * radius - pixels / 2), top: Math.round(size / 2 + Math.sin(angle) * radius - pixels / 2) });
  }
  const color = await sharp({ create: { width: size, height: size, channels: 4, background: '#17231200' } })
    .composite(decals).raw().toBuffer();
  const normal = Buffer.alloc(size * size * 4);
  for (let i = 0; i < color.length; i += 4) {
    const light = color[i + 1] / 255;
    normal[i] = 128;
    normal[i + 1] = 113 + 30 * light;
    normal[i + 2] = 252;
    normal[i + 3] = 255;
  }
  return { color, normal };
}

function padColorEdges(pixels, passes = 5) {
  // Keep coverage in alpha while extending nearby surface color into the
  // transparent gutters, which avoids dark fringes in the mip chain.
  for (let pass = 0; pass < passes; pass++) {
    const last = Buffer.from(pixels);
    for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
      const i = (y * size + x) * 4;
      if (last[i + 3] > 16) continue;
      let rSum = 0, gSum = 0, bSum = 0, hits = 0;
      for (const step of [-4, 4, -size * 4, size * 4]) {
        if (last[i + step + 3] <= 16) continue;
        rSum += last[i + step];
        gSum += last[i + step + 1];
        bSum += last[i + step + 2];
        hits++;
      }
      if (hits > 0) {
        pixels[i] = Math.round(rSum / hits);
        pixels[i + 1] = Math.round(gSum / hits);
        pixels[i + 2] = Math.round(bSum / hits);
      }
    }
  }
  return pixels;
}

/**
 * Neutralize and lift photographic green/autumn leaf pixels into a luminous
 * warm-ivory-to-sage base so per-tree `instanceColor` can tint crimson,
 * scarlet, amber, gold, and late-green cleanly without turning muddy.
 */
function toneForInstanceTint(buf, mode) {
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3];
    if (a < 8) continue;
    const r = buf[i], g = buf[i + 1], b = buf[i + 2];
    const luma = 0.25 * r + 0.62 * g + 0.13 * b;
    if (mode === 'maple') {
      const nr = clamp(luma * 1.15 + (r - g) * 0.20 + 26, 0, 255);
      const ng = clamp(luma * 1.07 + (g - b) * 0.12 + 20, 0, 255);
      const nb = clamp(luma * 0.90 + 14, 0, 255);
      buf[i] = Math.round(nr);
      buf[i + 1] = Math.round(ng);
      buf[i + 2] = Math.round(nb);
    } else if (mode === 'oak') {
      // Oak scan is deeper green; lift luminance generously so crimson/copper tints stay bright.
      const nr = clamp(luma * 1.38 + (r - g) * 0.18 + 42, 0, 255);
      const ng = clamp(luma * 1.24 + (g - b) * 0.10 + 32, 0, 255);
      const nb = clamp(luma * 1.02 + 22, 0, 255);
      buf[i] = Math.round(nr);
      buf[i + 1] = Math.round(ng);
      buf[i + 2] = Math.round(nb);
    } else if (mode === 'birch') {
      const nr = clamp(luma * 1.10 + (r - b) * 0.16 + 22, 0, 255);
      const ng = clamp(luma * 1.06 + (g - b) * 0.12 + 20, 0, 255);
      const nb = clamp(luma * 0.86 + 12, 0, 255);
      buf[i] = Math.round(nr);
      buf[i + 1] = Math.round(ng);
      buf[i + 2] = Math.round(nb);
    } else if (mode === 'pine') {
      // Lift dark pine needle shadows slightly while keeping lush evergreen chroma.
      buf[i] = Math.round(clamp(r * 1.14 + 6, 0, 255));
      buf[i + 1] = Math.round(clamp(g * 1.18 + 10, 0, 255));
      buf[i + 2] = Math.round(clamp(b * 1.10 + 4, 0, 255));
    }
  }
  return buf;
}

/** Generate a detailed tangent-space normal map from leaf luminance + spherical spray curvature. */
function normalsFromColor(colorBuf, strength = 2.4) {
  const normal = Buffer.alloc(size * size * 4);
  const lumaAt = (x, y) => {
    const cx = clamp(x, 0, size - 1), cy = clamp(y, 0, size - 1);
    const idx = (cy * size + cx) * 4;
    if (colorBuf[idx + 3] < 20) return 0.35;
    return (0.299 * colorBuf[idx] + 0.587 * colorBuf[idx + 1] + 0.114 * colorBuf[idx + 2]) / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const gx = (lumaAt(x + 1, y - 1) + 2 * lumaAt(x + 1, y) + lumaAt(x + 1, y + 1)) -
                 (lumaAt(x - 1, y - 1) + 2 * lumaAt(x - 1, y) + lumaAt(x - 1, y + 1));
      const gy = (lumaAt(x - 1, y + 1) + 2 * lumaAt(x, y + 1) + lumaAt(x + 1, y + 1)) -
                 (lumaAt(x - 1, y - 1) + 2 * lumaAt(x, y - 1) + lumaAt(x + 1, y - 1));
      // Gentle radial pillow curvature so each spray catches directional sunlight like a 3D tuft.
      const rx = (x / size - 0.5) * 0.42;
      const ry = (y / size - 0.5) * 0.42;
      let nx = -gx * strength + rx;
      let ny = -gy * strength - ry;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      normal[idx] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
      normal[idx + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
      normal[idx + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
      normal[idx + 3] = 255;
    }
  }
  return normal;
}

async function compositeBranchSprays(inputPath, distant, mode) {
  const count = distant ? 8 : 6;
  const decals = [];
  for (let i = 0; i < count; i++) {
    const angle = i * 2.399963 + (distant ? 0.3 : 0.15);
    const deg = (angle * 180 / Math.PI) % 360;
    const radial = Math.sqrt(i / count);
    const radius = (distant ? 105 : 96) * radial;
    const basePx = mode === 'pine' ? (distant ? 310 : 285) : (distant ? 348 : 325);
    const px = Math.round(basePx + (i % 3) * 18);
    const rotated = await sharp(inputPath)
      .rotate(deg, { background: '#00000000' })
      .resize(px, px, { fit: 'contain', background: '#00000000' })
      .modulate({ brightness: 0.86 + radial * 0.24 })
      .png()
      .toBuffer();
    decals.push({
      input: rotated,
      left: Math.round(size / 2 + Math.cos(angle) * radius - px / 2),
      top: Math.round(size / 2 + Math.sin(angle) * radius - px / 2),
    });
  }
  const color = await sharp({ create: { width: size, height: size, channels: 4, background: '#00000000' } })
    .composite(decals)
    .raw()
    .toBuffer();
  toneForInstanceTint(color, mode);
  const normal = normalsFromColor(color, mode === 'pine' ? 1.8 : 2.6);
  return { color, normal };
}

async function compositeMapleSprays(fallingPath, distant) {
  const leafA = await sharp(fallingPath).extract({ left: 0, top: 0, width: 128, height: 128 }).png().toBuffer();
  const leafB = await sharp(fallingPath).extract({ left: 384, top: 0, width: 128, height: 128 }).png().toBuffer();
  const count = distant ? 31 : 22;
  const decals = [];
  for (let i = 0; i < count; i++) {
    const angle = i * 2.399963;
    const radial = Math.sqrt(i / count);
    const radius = (distant ? 162 : 152) * radial;
    const px = Math.round((distant ? 118 : 124) + (i % 4) * 14);
    const deg = ((angle + 1.57) * 180 / Math.PI + ((i % 3) - 1) * 28) % 360;
    const src = i % 2 === 0 ? leafA : leafB;
    const leafBuf = await sharp(src)
      .rotate(deg, { background: '#00000000' })
      .resize(px, px, { fit: 'contain', background: '#00000000' })
      .modulate({ brightness: 0.78 + radial * 0.28 })
      .png()
      .toBuffer();
    decals.push({
      input: leafBuf,
      left: Math.round(size / 2 + Math.cos(angle) * radius - px / 2),
      top: Math.round(size / 2 + Math.sin(angle) * radius - px / 2),
    });
  }
  const color = await sharp({ create: { width: size, height: size, channels: 4, background: '#00000000' } })
    .composite(decals)
    .raw()
    .toBuffer();
  toneForInstanceTint(color, 'maple');
  const normal = normalsFromColor(color, 2.5);
  return { color, normal };
}

export async function bakeBotanicalAtlas(assetsDir) {
  const fallingPath = new URL('../src/world/foliage/falling-leaves.webp', import.meta.url).pathname;
  const configs = [
    ['sugarMaple', null, 'willow', 'maple'],
    ['redOak', 'leaves/oak_color.png', 'oak', 'oak'],
    ['goldenBirch', 'leaves/aspen_color.png', 'birch', 'birch'],
    ['pine', 'leaves/pine_color.png', 'pine', 'pine'],
  ];
  const colorParts = [], normalParts = [];
  const raw = { width: size, height: size, channels: 4 };
  for (const [column, [, leafFile, bark, mode]] of configs.entries()) {
    const left = column * ATLAS_TILE + ATLAS_GUTTER;
    for (const row of [0, 1]) {
      const cluster = leafFile
        ? await compositeBranchSprays(join(assetsDir, leafFile), row === 1, mode)
        : await compositeMapleSprays(fallingPath, row === 1);
      const top = row * ATLAS_TILE + ATLAS_GUTTER;
      colorParts.push({ input: await sharp(padColorEdges(cluster.color), { raw }).png().toBuffer(), left, top });
      normalParts.push({ input: await sharp(cluster.normal, { raw }).png().toBuffer(), left, top });
    }
    const top = ATLAS_TILE * 2 + ATLAS_GUTTER;
    for (const [parts, map] of [[colorParts, 'color'], [normalParts, 'normal']]) {
      const input = await sharp(join(assetsDir, `bark/${bark}_${map}_1k.jpg`)).resize(size, size).png().toBuffer();
      parts.push({ input, left, top });
    }
  }
  const createAtlas = parts => sharp({
    create: { width: ATLAS_WIDTH, height: ATLAS_HEIGHT, channels: 4, background: '#8080ff00' },
  }).composite(parts);
  await Promise.all([
    createAtlas(colorParts).webp({ quality: 90, alphaQuality: 100 }).toFile(new URL('../src/world/foliage/campus-leaves.webp', import.meta.url).pathname),
    createAtlas(normalParts).removeAlpha().webp({ quality: 88 }).toFile(new URL('../src/world/foliage/campus-leaf-normals.webp', import.meta.url).pathname),
  ]);
}

export async function bakeFoliageAtlas(directory, assetsDir) {
  const configs = [['sugarMaple', '027', 'oak'], ['redOak', '016', 'oak'], ['goldenBirch', '008', 'birch'], ['pine', null, 'pine']];
  const colorParts = [], normalParts = [], fallingParts = [];
  const raw = { width: size, height: size, channels: 4 };
  for (const [column, [species, id, bark]] of configs.entries()) {
    const left = column * ATLAS_TILE + ATLAS_GUTTER;
    const scan = id ? await photos(directory, id) : null;
    const needles = scan ? null : await readFile(join(assetsDir, 'leaves/pine_color.png'));
    if (scan) {
      const leaf = scan.leaves[0];
      const copy = Buffer.alloc(size * size * 4);
      blitLeaf(copy, Buffer.alloc(copy.length), scan, leaf, size / 2, size / 2,
        size * .79 / Math.max(leaf.width, leaf.height), column === 2 ? -Math.PI / 2 : 0,
        1.15, species, .44);
      fallingParts.push({
        input: await sharp(copy, { raw }).resize(128, 128).png().toBuffer(),
        top: 0, left: column * 128,
      });
      if (column === 0) {
        const alternate = scan.leaves[3];
        const copy = Buffer.alloc(size * size * 4);
        blitLeaf(copy, Buffer.alloc(copy.length), scan, alternate, size / 2, size / 2,
          size * .79 / Math.max(alternate.width, alternate.height), -.3, 1.12, species, .67);
        fallingParts.push({ input: await sharp(copy, { raw }).resize(128).png().toBuffer(), top: 0, left: 384 });
      }
    }
    for (const row of [0, 1]) {
      const cluster = scan ? await scannedCluster(scan, species, row === 1) : await pineCluster(needles, row === 1);
      const top = row * ATLAS_TILE + ATLAS_GUTTER;
      colorParts.push({ input: await sharp(padColorEdges(cluster.color), { raw }).png().toBuffer(), left, top });
      normalParts.push({ input: await sharp(cluster.normal, { raw }).png().toBuffer(), left, top });
    }
    const top = ATLAS_TILE * 2 + ATLAS_GUTTER;
    for (const [parts, map] of [[colorParts, 'color'], [normalParts, 'normal']]) {
      const input = await sharp(join(assetsDir, `bark/${bark}_${map}_1k.jpg`)).resize(size, size).png().toBuffer();
      parts.push({ input, left, top });
    }
  }
  const createAtlas = parts => sharp({
    create: { width: ATLAS_WIDTH, height: ATLAS_HEIGHT, channels: 4, background: '#8080ff00' },
  }).composite(parts);
  await Promise.all([
    createAtlas(colorParts).webp({ quality: 88, alphaQuality: 100 }).toFile(new URL('../src/world/foliage/campus-leaves.webp', import.meta.url).pathname),
    createAtlas(normalParts).removeAlpha().webp({ quality: 87 }).toFile(new URL('../src/world/foliage/campus-leaf-normals.webp', import.meta.url).pathname),
    sharp({ create: { width: 512, height: 128, channels: 4, background: '#00000000' } })
      .composite(fallingParts).webp({ quality: 88, alphaQuality: 100 })
      .toFile(new URL('../src/world/foliage/falling-leaves.webp', import.meta.url).pathname),
  ]);
}
