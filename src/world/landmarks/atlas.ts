import {
  CanvasTexture, MeshLambertMaterial, RepeatWrapping, SRGBColorSpace, type Texture,
} from 'three';
import { patchHorizonFog } from '../../engine/horizon-fog';
import { DECALS, DECAL_SHEET, type Decal } from './kit';

/**
 * Two shared 512 x 512 canvas sheets for every hero landmark:
 * - a 4 x 4 grid of seamless 128 px surface tiles (brick, granite, slate...)
 * - a decal sheet for signs, clocks and Romanesque openings (alpha-tested)
 * Sharing them keeps each landmark to two draw calls and one texture upload.
 */

const TILE = 128;

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * (1 + amount))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

type Ctx = CanvasRenderingContext2D;
type Painter = (ctx: Ctx, random: () => number) => void;

/** Fill a rectangle that may wrap around the tile edges so every tile stays seamless. */
function wrapRect(ctx: Ctx, x: number, y: number, w: number, h: number) {
  for (const dx of [0, -TILE, TILE]) for (const dy of [0, -TILE, TILE]) {
    const rx = x + dx, ry = y + dy;
    if (rx + w > 0 && rx < TILE && ry + h > 0 && ry < TILE) ctx.fillRect(rx, ry, w, h);
  }
}

function speckle(ctx: Ctx, random: () => number, count: number, colors: string[], size = 1) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(random() * colors.length)]!;
    wrapRect(ctx, random() * TILE, random() * TILE, size, size);
  }
}

function bricks(ctx: Ctx, random: () => number, mortar: string, faces: string[], course: number, length: number) {
  ctx.fillStyle = mortar; ctx.fillRect(0, 0, TILE, TILE);
  for (let row = 0; row < TILE / course; row++) {
    const offset = row % 2 ? length / 2 : 0;
    for (let x = -length; x < TILE; x += length) {
      ctx.fillStyle = shade(faces[Math.floor(random() * faces.length)]!, (random() - 0.5) * 0.16);
      wrapRect(ctx, x + offset + 1, row * course + 1, length - 1.5, course - 1.5);
    }
  }
}

const painters: Painter[] = [
  // 0 brick: the Du Bois Library's warm red-orange face brick with buff joints.
  (ctx, r) => {
    bricks(ctx, r, '#a89282', ['#9c4c3c', '#934636', '#a15442', '#8a4236', '#a85c4a'], 8, 21.333);
    speckle(ctx, r, 260, ['rgba(60,20,10,.18)', 'rgba(255,220,190,.10)']);
  },
  // 1 granite: rock-faced grey Pelham granite ashlar with warm stones.
  (ctx, r) => {
    ctx.fillStyle = '#8a8884'; ctx.fillRect(0, 0, TILE, TILE);
    const courses = [14, 10, 17, 12, 19, 9, 15, 11, 21];
    let y = 0;
    for (const h of courses) {
      let x = -r() * 40;
      while (x < TILE) {
        const w = 14 + r() * 30;
        const warm = r() < 0.15;
        const base = warm ? '#b3aa9c' : ['#b8b9b6', '#c2c2be', '#adaeab', '#c9c8c2'][Math.floor(r() * 4)]!;
        const grad = ctx.createLinearGradient(0, y, 0, y + h);
        grad.addColorStop(0, shade(base, 0.07)); grad.addColorStop(1, shade(base, -0.09));
        ctx.fillStyle = grad;
        wrapRect(ctx, x + 1, y + 1, w - 2, h - 2);
        x += w;
      }
      y += h;
    }
    speckle(ctx, r, 900, ['rgba(30,30,30,.22)', 'rgba(240,238,230,.20)', 'rgba(120,90,70,.15)']);
  },
  // 2 concrete: light, warm board-formed concrete with form ties.
  (ctx, r) => {
    ctx.fillStyle = '#c3c0b8'; ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < TILE; y += 8) {
      ctx.fillStyle = `rgba(${r() < 0.5 ? '255,255,250' : '70,68,64'},${0.015 + r() * 0.025})`;
      ctx.fillRect(0, y, TILE, 8);
    }
    ctx.fillStyle = 'rgba(70,66,60,.14)';
    for (let y = 0; y < TILE; y += 32) ctx.fillRect(0, y, TILE, 1);
    ctx.fillRect(0, 0, 1, TILE); ctx.fillRect(64, 0, 1, TILE);
    ctx.fillStyle = 'rgba(70,64,56,.35)';
    for (let y = 16; y < TILE; y += 32) for (let x = 16; x < TILE; x += 32) ctx.fillRect(x, y, 2, 2);
    for (let i = 0; i < 6; i++) {
      const x = r() * TILE, grad = ctx.createLinearGradient(0, 0, 0, TILE);
      grad.addColorStop(0, 'rgba(60,55,50,0)'); grad.addColorStop(1, 'rgba(60,55,50,.10)');
      ctx.fillStyle = grad; wrapRect(ctx, x, 0, 3 + r() * 6, TILE);
    }
    speckle(ctx, r, 700, ['rgba(40,36,30,.14)', 'rgba(255,255,250,.16)']);
  },
  // 3 slate: purple-grey slate courses with staggered joints.
  (ctx, r) => {
    ctx.fillStyle = '#3e3a42'; ctx.fillRect(0, 0, TILE, TILE);
    for (let row = 0; row < 8; row++) {
      const offset = row % 2 ? 8 : 0;
      for (let x = -16; x < TILE; x += 16) {
        const base = ['#6a6370', '#5f5a68', '#716a72', '#5a5660'][Math.floor(r() * 4)]!;
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.18);
        wrapRect(ctx, x + offset + 0.5, row * 16, 15, 15);
        ctx.fillStyle = 'rgba(20,18,24,.45)';
        wrapRect(ctx, x + offset + 0.5, row * 16 + 14, 15, 2);
      }
    }
    speckle(ctx, r, 300, ['rgba(255,255,255,.07)', 'rgba(0,0,0,.12)']);
  },
  // 4 pavers: rose concrete plaza pavers framed by pale concrete bands.
  (ctx, r) => {
    ctx.fillStyle = '#c9bfae'; ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 6; y < TILE - 6; y += 29) for (let x = 6; x < TILE - 6; x += 29) {
      ctx.fillStyle = shade(['#b98d7b', '#b2826f', '#c09684'][Math.floor(r() * 3)]!, (r() - 0.5) * 0.08);
      ctx.fillRect(x, y, 27, 27);
    }
    speckle(ctx, r, 600, ['rgba(60,40,30,.12)', 'rgba(255,245,235,.14)']);
  },
  // 5 slit: one bay of the library's narrow dark window slots, one floor tall.
  (ctx) => {
    ctx.fillStyle = '#3e332d'; ctx.fillRect(0, 0, TILE, TILE);
    const glass = ctx.createLinearGradient(0, 0, TILE, TILE);
    glass.addColorStop(0, '#3c4852'); glass.addColorStop(0.5, '#1b2127'); glass.addColorStop(1, '#2a333b');
    ctx.fillStyle = glass; ctx.fillRect(10, 8, 108, 98);
    ctx.fillStyle = '#2e2622'; ctx.fillRect(10, 106, 108, 22);
    ctx.fillStyle = '#8f8a82'; ctx.fillRect(10, 104, 108, 3); ctx.fillRect(62, 8, 4, 98);
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(14, 12, 44, 40);
  },
  // 6 oldBrick: darker, older downtown common brick.
  (ctx, r) => {
    bricks(ctx, r, '#8a7d72', ['#8c4636', '#7e3d30', '#93503c', '#743a2f', '#9b5641'], 6.4, 16);
    speckle(ctx, r, 300, ['rgba(30,10,5,.2)', 'rgba(255,230,210,.08)']);
  },
  // 7 clapboard: painted horizontal siding (tinted per building).
  (ctx, r) => {
    ctx.fillStyle = '#ece8df'; ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < TILE; y += 12.8) {
      const grad = ctx.createLinearGradient(0, y, 0, y + 12.8);
      grad.addColorStop(0, 'rgba(0,0,0,.02)'); grad.addColorStop(0.85, 'rgba(0,0,0,.06)'); grad.addColorStop(1, 'rgba(0,0,0,.30)');
      ctx.fillStyle = grad; ctx.fillRect(0, y, TILE, 12.8);
    }
    speckle(ctx, r, 200, ['rgba(0,0,0,.05)']);
  },
  // 8 plain: nearly white, lightly mottled. Vertex color supplies the hue.
  (ctx, r) => {
    ctx.fillStyle = '#ebe8e2'; ctx.fillRect(0, 0, TILE, TILE);
    speckle(ctx, r, 900, ['rgba(0,0,0,.05)', 'rgba(255,255,255,.25)'], 2);
  },
  // 9 metalRoof: standing-seam metal.
  (ctx, r) => {
    ctx.fillStyle = '#dcdcd8'; ctx.fillRect(0, 0, TILE, TILE);
    for (let x = 0; x < TILE; x += 21.333) {
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(x, 0, 1.5, TILE);
      ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(x + 1.5, 0, 2, TILE);
    }
    speckle(ctx, r, 300, ['rgba(0,0,0,.04)']);
  },
  // 10 storefront: dark-framed shop glass with a warm interior and transom.
  (ctx, r) => {
    ctx.fillStyle = '#2b2622'; ctx.fillRect(0, 0, TILE, TILE);
    const inside = ctx.createLinearGradient(0, 30, 0, 118);
    inside.addColorStop(0, '#6c5a45'); inside.addColorStop(0.55, '#c99a5c'); inside.addColorStop(1, '#5a4535');
    ctx.fillStyle = inside; ctx.fillRect(6, 32, 116, 86);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = `rgba(255,${200 + Math.floor(r() * 40)},140,.35)`;
      ctx.beginPath(); ctx.arc(14 + r() * 100, 42 + r() * 20, 5 + r() * 5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#3b3f45'; ctx.fillRect(6, 6, 116, 20);
    ctx.fillStyle = 'rgba(200,215,230,.18)'; ctx.fillRect(6, 6, 116, 8);
    ctx.fillStyle = 'rgba(255,255,255,.10)';
    ctx.beginPath(); ctx.moveTo(6, 118); ctx.lineTo(60, 32); ctx.lineTo(80, 32); ctx.lineTo(26, 118); ctx.fill();
    ctx.fillStyle = '#2b2622'; ctx.fillRect(0, 26, TILE, 6); ctx.fillRect(62, 32, 4, 86); ctx.fillRect(0, 118, TILE, 10);
  },
  // 11 panelGrid: precast concrete frame with recessed dark windows.
  (ctx) => {
    ctx.fillStyle = '#c6c0b3'; ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = '#7d7a73'; ctx.fillRect(14, 16, 100, 86);
    const glass = ctx.createLinearGradient(0, 22, 0, 100);
    glass.addColorStop(0, '#62707b'); glass.addColorStop(1, '#2d343b');
    ctx.fillStyle = glass; ctx.fillRect(20, 22, 94, 80);
    ctx.fillStyle = '#9a958c'; ctx.fillRect(14, 100, 100, 6); ctx.fillRect(62, 22, 3, 80);
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, 120, TILE, 8);
  },
  // 12 brickWindow: old brick bay with a white double-hung window and stone sill.
  (ctx, r) => {
    bricks(ctx, r, '#8a7d72', ['#8c4636', '#7e3d30', '#93503c', '#743a2f'], 6.4, 16);
    ctx.fillStyle = '#d9d2c3'; ctx.fillRect(34, 12, 60, 6); ctx.fillRect(30, 102, 68, 6);
    ctx.fillStyle = '#eeeae2'; ctx.fillRect(38, 18, 52, 84);
    const glass = ctx.createLinearGradient(0, 22, 0, 98);
    glass.addColorStop(0, '#7f8f9b'); glass.addColorStop(1, '#2c3238');
    ctx.fillStyle = glass; ctx.fillRect(42, 22, 44, 36); ctx.fillRect(42, 62, 44, 36);
  },
  // 13 curtain: modern blue-grey curtain wall reflecting the sky.
  (ctx) => {
    const glass = ctx.createLinearGradient(0, 0, 0, TILE);
    glass.addColorStop(0, '#a9bccb'); glass.addColorStop(0.45, '#6e8597'); glass.addColorStop(1, '#3b4a57');
    ctx.fillStyle = glass; ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.beginPath(); ctx.moveTo(0, 90); ctx.lineTo(90, 0); ctx.lineTo(128, 0); ctx.lineTo(0, 128); ctx.fill();
    ctx.fillStyle = '#c2c6c8'; ctx.fillRect(0, 0, 4, TILE); ctx.fillRect(0, 0, TILE, 4); ctx.fillRect(0, 84, TILE, 3);
  },
  // 14 ribs: deep vertical concrete ribs with sunlit and shaded flanks.
  (ctx, r) => {
    ctx.fillStyle = '#b9b6ae'; ctx.fillRect(0, 0, TILE, TILE);
    for (let x = 0; x < TILE; x += 32) {
      ctx.fillStyle = '#cfccc4'; ctx.fillRect(x, 0, 14, TILE);
      ctx.fillStyle = '#a3a098'; ctx.fillRect(x + 14, 0, 5, TILE);
      ctx.fillStyle = '#8c8982'; ctx.fillRect(x + 19, 0, 2, TILE);
    }
    speckle(ctx, r, 500, ['rgba(40,36,30,.15)', 'rgba(255,255,250,.15)']);
  },
  // 15 foliage: clipped hedges and planters touched by October color.
  (ctx, r) => {
    ctx.fillStyle = '#3f4a2a'; ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = ['#56663a', '#6b7a41', '#7d6a35', '#a5662d', '#4c5a31', '#8e8a45'][Math.floor(r() * 6)]!;
      const x = r() * TILE, y = r() * TILE, s = 3 + r() * 6;
      for (const dx of [0, -TILE, TILE]) for (const dy of [0, -TILE, TILE]) {
        ctx.beginPath(); ctx.arc(x + dx, y + dy, s, 0, Math.PI * 2); ctx.fill();
      }
    }
    speckle(ctx, r, 300, ['rgba(0,0,0,.25)']);
  },
];

function paintSurfaces(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE * 4;
  const ctx = canvas.getContext('2d')!;
  painters.forEach((paint, i) => {
    ctx.save();
    ctx.translate((i % 4) * TILE, Math.floor(i / 4) * TILE);
    ctx.beginPath(); ctx.rect(0, 0, TILE, TILE); ctx.clip();
    paint(ctx, rng(1013 + i * 7919));
    ctx.restore();
  });
  return canvas;
}

// ---------------------------------------------------------------- decals

function lettering(ctx: Ctx, text: string, w: number, h: number, font: string, fill: string,
  options: { stroke?: string; glow?: string; tracking?: number } = {}) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let size = h;
  do { ctx.font = font.replace('$', String(size)); size -= 1; }
  while (size > 6 && ctx.measureText(text).width + (options.tracking ?? 0) * text.length > w * 0.92);
  if ('letterSpacing' in ctx && options.tracking) (ctx as Ctx & { letterSpacing: string }).letterSpacing = `${options.tracking}px`;
  if (options.glow) { ctx.shadowColor = options.glow; ctx.shadowBlur = 6; }
  if (options.stroke) { ctx.lineWidth = 3; ctx.strokeStyle = options.stroke; ctx.strokeText(text, w / 2, h / 2 + 1); }
  // A same-colour outline keeps thin serifs above the decal alpha cut-off once mipmapped.
  ctx.lineWidth = 1.6; ctx.strokeStyle = fill; ctx.lineJoin = 'round';
  ctx.strokeText(text, w / 2, h / 2 + 1);
  ctx.fillStyle = fill; ctx.fillText(text, w / 2, h / 2 + 1);
  ctx.shadowBlur = 0;
  if ('letterSpacing' in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = '0px';
}

function archPath(ctx: Ctx, x: number, y: number, w: number, h: number) {
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + h); ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, 0); ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function stainedGlass(ctx: Ctx, x: number, y: number, w: number, h: number) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#4b5a63'); g.addColorStop(0.5, '#262b31'); g.addColorStop(1, '#3a3530');
  return g;
}

const decalPainters: Record<Decal, (ctx: Ctx, w: number, h: number) => void> = {
  duBoisSign: (c, w, h) => lettering(c, 'W.E.B. DU BOIS LIBRARY', w, h, 'bold $px Georgia, serif', '#3a3029', { tracking: 2 }),
  studentUnionSign: (c, w, h) => lettering(c, 'STUDENT UNION', w, h, 'bold $px Georgia, serif', '#2f2a25', { tracking: 3 }),
  campusCenterSign: (c, w, h) => lettering(c, 'CAMPUS CENTER', w, h, 'bold $px Verdana, sans-serif', '#e9e3d6', { tracking: 2 }),
  facSign: (c, w, h) => lettering(c, 'FINE ARTS CENTER', w, h, 'bold $px Verdana, sans-serif', '#2e2b28', { tracking: 2 }),
  mullinsSign: (c, w, h) => {
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f4ebd9'; c.fillRect(0, h - 4, w, 2);
    lettering(c, 'MULLINS CENTER', w, h - 4, 'bold $px Verdana, sans-serif', '#ffffff', { tracking: 2 });
  },
  spokeSign: (c, w, h) => {
    c.fillStyle = '#3a2f6e'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#d6d2e8'; c.fillRect(0, 2, w, 2); c.fillRect(0, h - 4, w, 2);
    lettering(c, 'SPOKE', w, h - 8, 'bold $px "Arial Black", Verdana, sans-serif', '#ffffff', { tracking: 3 });
  },
  stackersSign: (c, w, h) => lettering(c, "STACKER'S PUB", w, h, 'bold $px Georgia, serif', '#d9b56a', { tracking: 2 }),
  monkeySign: (c, w, h) => {
    c.fillStyle = '#16191c'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d8d2c4'; c.lineWidth = 2; c.strokeRect(3, 3, w - 6, h - 6);
    lettering(c, 'MONKEY BAR', w, h, 'bold $px Georgia, serif', '#f2ede2', { tracking: 3 });
  },
  mcmurphysSign: (c, w, h) => {
    c.fillStyle = '#1f4a2c'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#c9a54e'; c.lineWidth = 2; c.strokeRect(3, 3, w - 6, h - 6);
    c.save(); c.translate(0, -6);
    lettering(c, "McMurphy's", w, h, 'bold italic $px Georgia, serif', '#e7c463');
    c.restore();
    c.save(); c.translate(0, 14);
    lettering(c, 'UPTOWN TAVERN', w, h * 0.35, 'bold $px Verdana, sans-serif', '#e7c463', { tracking: 1 });
    c.restore();
  },
  antoniosSign: (c, w, h) => {
    c.fillStyle = '#1d5a3a'; c.fillRect(20, h * 0.55, w - 40, h * 0.45);
    c.strokeStyle = '#9ff0c0'; c.lineWidth = 1.5; c.strokeRect(22, h * 0.55 + 2, w - 44, h * 0.45 - 4);
    c.save(); c.translate(0, h * 0.55);
    lettering(c, 'PIZZA BY THE SLICE', w, h * 0.45, 'bold $px Verdana, sans-serif', '#e9fff1', { glow: '#7dffb0', tracking: 1 });
    c.restore();
    lettering(c, "Antonio's", w, h * 0.6, 'bold italic $px Georgia, serif', '#ff3b2f', { stroke: '#ffd2c8', glow: '#ff5040' });
  },
  clock: (c, w) => {
    const r = w / 2;
    c.fillStyle = '#2b2622'; c.beginPath(); c.arc(r, r, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f3eee2'; c.beginPath(); c.arc(r, r, r - 4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1f1c19';
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      c.fillRect(r + Math.sin(a) * (r - 9) - 1.5, r - Math.cos(a) * (r - 9) - 1.5, 3, 3);
    }
    // A quarter past four, the hour the world is lit for.
    const hand = (angle: number, length: number, width: number) => {
      c.save(); c.translate(r, r); c.rotate(angle); c.fillRect(-width / 2, -length, width, length + 3); c.restore();
    };
    hand((4.25 / 12) * Math.PI * 2, r * 0.48, 3.5);
    hand((15 / 60) * Math.PI * 2, r * 0.74, 2.5);
  },
  rose: (c, w) => {
    const r = w / 2;
    c.fillStyle = '#8a4b3a'; c.beginPath(); c.arc(r, r, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = stainedGlass(c, 0, 0, w, w); c.beginPath(); c.arc(r, r, r - 6, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#a9a49a'; c.lineWidth = 2.5;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      c.beginPath(); c.moveTo(r + Math.cos(a) * 7, r + Math.sin(a) * 7); c.lineTo(r + Math.cos(a) * (r - 6), r + Math.sin(a) * (r - 6)); c.stroke();
      c.beginPath(); c.arc(r + Math.cos(a + Math.PI / 8) * (r - 15), r + Math.sin(a + Math.PI / 8) * (r - 15), 5, 0, Math.PI * 2); c.stroke();
    }
    c.beginPath(); c.arc(r, r, 7, 0, Math.PI * 2); c.stroke();
  },
  arch: (c, w, h) => {
    c.fillStyle = '#8a4b3a'; archPath(c, 0, 0, w, h); c.fill();
    c.fillStyle = stainedGlass(c, 0, 0, w, h); archPath(c, 4, 4, w - 8, h - 8); c.fill();
    c.fillStyle = '#b8b2a6'; c.fillRect(0, h - 5, w, 5); c.fillRect(w / 2 - 1, 16, 2, h - 20);
    c.fillRect(4, h * 0.55, w - 8, 2);
  },
  archPair: (c, w, h) => {
    c.fillStyle = '#8a4b3a'; archPath(c, 0, 0, w, h); c.fill();
    c.fillStyle = '#9d9c96'; archPath(c, 4, 4, w - 8, h - 8); c.fill();
    for (const x of [8, w / 2 + 2]) { c.fillStyle = stainedGlass(c, x, 0, w / 2 - 10, h); archPath(c, x, 14, w / 2 - 10, h - 18); c.fill(); }
    c.fillStyle = '#4a5560'; c.beginPath(); c.arc(w / 2, 13, 5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#b8b2a6'; c.fillRect(0, h - 5, w, 5);
  },
  portal: (c, w, h) => {
    c.fillStyle = '#8a4b3a'; archPath(c, 0, 0, w, h); c.fill();
    c.fillStyle = '#b07a5f'; archPath(c, 3, 3, w - 6, h - 3); c.fill();
    c.fillStyle = '#4a2c1f'; archPath(c, 6, 7, w - 12, h - 7); c.fill();
    c.fillStyle = '#2d1a12'; c.fillRect(w / 2 - 0.5, 20, 1, h - 20);
  },
  dormer: (c, w, h) => {
    c.fillStyle = '#e8e2d4'; c.fillRect(2, 2, w - 4, h - 2);
    c.fillStyle = stainedGlass(c, 0, 0, w, h); c.fillRect(6, 6, w - 12, h - 8);
    c.fillStyle = '#e8e2d4'; c.fillRect(w / 2 - 1, 6, 2, h - 8);
  },
  door: (c, w, h) => {
    c.fillStyle = '#3a3532'; c.fillRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#6d6152'); g.addColorStop(1, '#b38c5c');
    c.fillStyle = g; c.fillRect(4, 6, w - 8, h - 10);
    c.fillStyle = '#3a3532'; c.fillRect(w / 2 - 1, 6, 2, h - 10);
  },
  doorRed: (c, w, h) => {
    c.fillStyle = '#9c1d1d'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7a1414'; c.fillRect(5, h * 0.55, w - 10, h * 0.38);
    c.fillStyle = '#3b4148'; c.fillRect(6, 6, w - 12, h * 0.42);
    c.fillStyle = '#d8c27a'; c.fillRect(w - 9, h * 0.52, 3, 3);
  },
  neonBeer: (c, w, h) => lettering(c, 'BEER', w, h, 'bold $px Verdana, sans-serif', '#ffb347', { glow: '#ff7a1a', stroke: '#ff5a1a' }),
  neonOpen: (c, w, h) => lettering(c, 'OPEN', w, h, 'bold $px Verdana, sans-serif', '#ff4a5a', { glow: '#ff2040', stroke: '#ff8090' }),
  pizzaSlice: (c, w, h) => {
    c.fillStyle = '#e8b24a'; c.beginPath(); c.moveTo(w / 2, h - 4); c.lineTo(6, 10); c.lineTo(w - 6, 10); c.fill();
    c.fillStyle = '#b4472a'; c.fillRect(6, 6, w - 12, 7);
    c.fillStyle = '#c0392b';
    for (const [x, y] of [[24, 22], [40, 26], [32, 38], [30, 52]]) { c.beginPath(); c.arc(x!, y!, 4, 0, Math.PI * 2); c.fill(); }
  },
  shopWindow: (c, w, h) => {
    c.fillStyle = '#2b2622'; c.fillRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5c4b3a'); g.addColorStop(1, '#c59658');
    c.fillStyle = g; c.fillRect(3, 3, w - 6, h - 6);
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(3, 3, w - 6, 10);
  },
  sashWindow: (c, w, h) => {
    c.fillStyle = '#f0ece3'; c.fillRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8496a3'); g.addColorStop(1, '#2d343a');
    c.fillStyle = g; c.fillRect(4, 4, w - 8, h / 2 - 5); c.fillRect(4, h / 2 + 1, w - 8, h / 2 - 5);
  },
  bayArch: (c, w, h) => {
    c.fillStyle = '#c4bdb0'; archPath(c, 0, 0, w, h); c.fill();
    c.fillStyle = '#39424a'; archPath(c, 6, 6, w - 12, h - 6); c.fill();
    c.fillStyle = '#c4bdb0'; c.fillRect(w / 2 - 1, 6, 2, h); c.fillRect(6, h * 0.6, w - 12, 2);
  },
};

function paintDecals(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DECAL_SHEET;
  const ctx = canvas.getContext('2d')!;
  for (const [name, [x, y, w, h]] of Object.entries(DECALS) as [Decal, readonly number[]][]) {
    ctx.save();
    ctx.translate(x!, y!);
    ctx.beginPath(); ctx.rect(0, 0, w!, h!); ctx.clip();
    decalPainters[name](ctx, w!, h!);
    ctx.restore();
  }
  return canvas;
}

// ---------------------------------------------------------------- materials

function patchSurface(material: MeshLambertMaterial, tiled: boolean) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 surface;\nvarying vec2 vSurface;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vSurface = surface;');
    let fragment = 'varying vec2 vSurface;\n' + shader.fragmentShader;
    if (tiled) {
      fragment = fragment.replace('#include <map_fragment>', `
        float tileId = floor(vSurface.x + 0.5);
        vec2 cell = vec2(mod(tileId, 4.0), 3.0 - floor(tileId / 4.0));
        vec2 tileUV = (cell + mix(vec2(0.0078125), vec2(0.9921875), fract(vMapUv))) * 0.25;
        diffuseColor *= textureGrad(map, tileUV, dFdx(vMapUv) * 0.25, dFdy(vMapUv) * 0.25);
      `);
    }
    shader.fragmentShader = fragment.replace('#include <emissivemap_fragment>',
      tiled
        ? `#include <emissivemap_fragment>
           float tid = floor(vSurface.x + 0.5);
           float winTile = step(abs(tid - 5.0), 0.1) + step(abs(tid - 10.0), 0.1) + step(abs(tid - 12.0), 0.1) + step(abs(tid - 13.0), 0.1);
           vec2 wf = fract(vMapUv);
           float winMask = step(0.14, wf.x) * step(wf.x, 0.86) * step(0.18, wf.y) * step(wf.y, 0.86);
           totalEmissiveRadiance += diffuseColor.rgb * vSurface.y * (1.0 + uNight * 1.1)
             + vec3(1.0, 0.78, 0.42) * min(1.0, winTile) * winMask * uNight * 0.48;`
        : `#include <emissivemap_fragment>
           totalEmissiveRadiance += diffuseColor.rgb * (vSurface.y * (1.0 + uNight * 1.3) + uNight * 0.12);`);
  };
  material.customProgramCacheKey = () => tiled ? 'landmark-tiled' : 'landmark-decal';
  patchHorizonFog(material);
}

export interface LandmarkMaterials {
  surfaces: MeshLambertMaterial;
  decals: MeshLambertMaterial;
  dispose(): void;
}

export function createLandmarkMaterials(anisotropy = 4): LandmarkMaterials {
  const textures: Texture[] = [];
  const texture = (canvas: HTMLCanvasElement, repeat: boolean) => {
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = anisotropy;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
    textures.push(t);
    return t;
  };
  const surfaces = new MeshLambertMaterial({ map: texture(paintSurfaces(), true), vertexColors: true });
  patchSurface(surfaces, true);
  const decals = new MeshLambertMaterial({
    map: texture(paintDecals(), false), vertexColors: true, alphaTest: 0.4,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  patchSurface(decals, false);
  return {
    surfaces, decals,
    dispose() { surfaces.dispose(); decals.dispose(); textures.forEach(t => t.dispose()); },
  };
}
