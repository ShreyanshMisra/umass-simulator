import {
  CanvasTexture, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, RepeatWrapping, SRGBColorSpace, type Texture,
} from 'three';
import type { SurfaceAtlas, TileRelief } from '../../engine/surface-maps';
import { patchHorizonFog } from '../../engine/horizon-fog';
import { DECALS, DECAL_SHEET, type Decal } from './kit';

/**
 * Two shared canvas sheets for every hero landmark (Wave 1, Athletics, and Wave 2):
 * - an 8 x 4 grid (1024 x 512) of seamless 128 px surface tiles (brick, granite, slate,
 *   Southwest terracotta, Lederle waffle concrete, Isenberg copper fins, mass timber, turf...)
 * - a 1024 x 1024 decal sheet for signs, clocks, stadium endzones/scoreboards, and openings
 * Sharing them keeps every landmark on two shared materials with zero extra material binds.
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
  // 16 swTowerBrick: Southwest terracotta/red-brown brick piers + light concrete spandrel band + recessed dark glass.
  (ctx, r) => {
    bricks(ctx, r, '#6e4e42', ['#924232', '#85392a', '#9c4a39', '#7b3325'], 8, 21.333);
    ctx.fillStyle = '#d4cdc0'; ctx.fillRect(0, 0, TILE, 15); ctx.fillRect(0, 113, TILE, 15);
    ctx.fillStyle = '#5c5249'; ctx.fillRect(0, 15, TILE, 3);
    ctx.fillStyle = '#e4ddd0'; ctx.fillRect(0, 111, TILE, 2);
    ctx.fillStyle = '#332d2a'; ctx.fillRect(20, 18, 88, 93);
    const glass = ctx.createLinearGradient(0, 21, 0, 108);
    glass.addColorStop(0, '#51616b'); glass.addColorStop(1, '#1b2126');
    ctx.fillStyle = glass; ctx.fillRect(24, 21, 80, 87);
    ctx.fillStyle = '#3c3936'; ctx.fillRect(62, 21, 4, 87); ctx.fillRect(24, 57, 80, 3);
    speckle(ctx, r, 160, ['rgba(40,15,8,.16)', 'rgba(255,230,210,.08)']);
  },
  // 17 lederleWaffle: white/cream fluted precast concrete grid with deep shadowed window bays.
  (ctx, r) => {
    ctx.fillStyle = '#e4dfd3'; ctx.fillRect(0, 0, TILE, TILE);
    for (let x = 0; x < TILE; x += 16) {
      ctx.fillStyle = 'rgba(255,255,252,.35)'; ctx.fillRect(x, 0, 5, TILE);
      ctx.fillStyle = 'rgba(85,80,72,.14)'; ctx.fillRect(x + 12, 0, 3, TILE);
    }
    ctx.fillStyle = '#d2ccbe'; ctx.fillRect(0, 0, TILE, 22); ctx.fillRect(0, 104, TILE, 24);
    ctx.fillStyle = '#b4ada0'; ctx.fillRect(0, 22, TILE, 3);
    ctx.fillStyle = '#3b3834'; ctx.fillRect(16, 25, 96, 79);
    const glass = ctx.createLinearGradient(0, 28, 0, 101);
    glass.addColorStop(0, '#4c5b66'); glass.addColorStop(1, '#1b2228');
    ctx.fillStyle = glass; ctx.fillRect(20, 28, 88, 73);
    ctx.fillStyle = '#cdc7ba'; ctx.fillRect(62, 25, 4, 79);
    speckle(ctx, r, 360, ['rgba(50,45,38,.09)', 'rgba(255,255,250,.18)']);
  },
  // 18 copperFins: Isenberg Innovation Hub weathered copper vertical fins over reflective glass.
  (ctx, r) => {
    const glass = ctx.createLinearGradient(0, 0, 0, TILE);
    glass.addColorStop(0, '#6a8496'); glass.addColorStop(0.55, '#3b4e5c'); glass.addColorStop(1, '#24303a');
    ctx.fillStyle = glass; ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = 'rgba(255,255,255,.11)';
    ctx.beginPath(); ctx.moveTo(0, 96); ctx.lineTo(96, 0); ctx.lineTo(128, 0); ctx.lineTo(0, 128); ctx.fill();
    for (let x = 0; x < TILE; x += 32) {
      ctx.fillStyle = '#6c3c22'; ctx.fillRect(x, 0, 3, TILE);
      ctx.fillStyle = '#b26e44'; ctx.fillRect(x + 3, 0, 8, TILE);
      ctx.fillStyle = '#c88356'; ctx.fillRect(x + 4, 0, 2.5, TILE);
      ctx.fillStyle = 'rgba(25,18,14,.35)'; ctx.fillRect(x + 11, 0, 2, TILE);
    }
    ctx.fillStyle = '#3a3430'; ctx.fillRect(0, 0, TILE, 6); ctx.fillRect(0, 118, TILE, 10);
    speckle(ctx, r, 220, ['rgba(90,150,120,.08)', 'rgba(255,215,180,.08)']);
  },
  // 19 massTimber: Olver Design Building warm exposed Douglas-fir glulam beams & planks.
  (ctx, r) => {
    ctx.fillStyle = '#9c6234'; ctx.fillRect(0, 0, TILE, TILE);
    const tones = ['#b57a45', '#a86e3b', '#be834d', '#9e6435'];
    for (let y = 0; y < TILE; y += 16) {
      ctx.fillStyle = shade(tones[Math.floor(r() * tones.length)]!, (r() - 0.5) * 0.12);
      ctx.fillRect(0, y + 1, TILE, 14);
      ctx.fillStyle = 'rgba(55,30,12,.28)'; ctx.fillRect(0, y, TILE, 1.5);
      ctx.fillStyle = 'rgba(255,220,175,.10)'; ctx.fillRect(0, y + 1.5, TILE, 1.5);
    }
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(70,38,16,.10)';
      wrapRect(ctx, r() * TILE, Math.floor(r() * 8) * 16 + 4, 24 + r() * 48, 2);
    }
    speckle(ctx, r, 240, ['rgba(50,25,10,.10)', 'rgba(255,230,190,.09)']);
  },
  // 20 zincPanel: weathered charcoal-slate standing-seam zinc architectural cladding.
  (ctx, r) => {
    ctx.fillStyle = '#4c535b'; ctx.fillRect(0, 0, TILE, TILE);
    for (let x = 0; x < TILE; x += 32) {
      ctx.fillStyle = shade(['#535a63', '#4a5159', '#5a616b'][Math.floor(r() * 3)]!, (r() - 0.5) * 0.08);
      ctx.fillRect(x + 2, 0, 28, TILE);
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x, 0, 1.5, TILE);
      ctx.fillStyle = 'rgba(18,22,26,.45)'; ctx.fillRect(x + 1.5, 0, 2, TILE);
    }
    ctx.fillStyle = 'rgba(20,24,28,.30)';
    for (let y = 0; y < TILE; y += 64) ctx.fillRect(0, y, TILE, 2);
    speckle(ctx, r, 360, ['rgba(255,255,255,.06)', 'rgba(15,18,22,.12)']);
  },
  // 21 georgianBrick: classic Goodell / South College red brick with white cornice & stone sill.
  (ctx, r) => {
    bricks(ctx, r, '#9e8d7e', ['#a14d3b', '#944333', '#ac5846', '#8b3e2e', '#b35e4b'], 7.111, 18.285);
    ctx.fillStyle = '#f0ece1'; ctx.fillRect(0, 0, TILE, 14);
    ctx.fillStyle = '#d8d1c2'; ctx.fillRect(0, 14, TILE, 4);
    for (let x = 2; x < TILE; x += 12) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x, 8, 6, 6); }
    ctx.fillStyle = '#8b7e70'; ctx.fillRect(0, 18, TILE, 2);
    speckle(ctx, r, 240, ['rgba(50,15,8,.16)', 'rgba(255,230,210,.10)']);
  },
  // 22 turfStripes: lush athletic turf with alternating 5-yard mowed bands.
  (ctx, r) => {
    ctx.fillStyle = '#4e833a'; ctx.fillRect(0, 0, TILE, TILE / 2);
    ctx.fillStyle = '#5a9142'; ctx.fillRect(0, TILE / 2, TILE, TILE / 2);
    ctx.fillStyle = 'rgba(244,238,224,.75)';
    ctx.fillRect(0, 0, TILE, 1.5); ctx.fillRect(0, TILE / 2, TILE, 1.5);
    speckle(ctx, r, 900, ['rgba(25,55,15,.14)', 'rgba(180,220,120,.14)']);
  },
  // 23 endzoneMaroon: UMass maroon athletic turf / field apron.
  (ctx, r) => {
    ctx.fillStyle = '#821b1b'; ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = 'rgba(244,235,217,.14)'; ctx.fillRect(0, 0, TILE, 2);
    speckle(ctx, r, 850, ['rgba(45,8,8,.20)', 'rgba(200,80,80,.14)']);
  },
  // 24 terracottaBrick: solid deep Southwest terracotta brick without window openings.
  (ctx, r) => {
    bricks(ctx, r, '#6e4e42', ['#924232', '#85392a', '#9c4a39', '#7b3325'], 8, 21.333);
    speckle(ctx, r, 260, ['rgba(40,15,8,.18)', 'rgba(255,220,195,.09)']);
  },
  // 25 buffLimestone: smooth warm cream-buff limestone ashlar panels (CHC, ISB, South College).
  (ctx, r) => {
    ctx.fillStyle = '#d6cbb5'; ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < TILE; y += 32) {
      const offset = (y / 32) % 2 ? 32 : 0;
      ctx.fillStyle = 'rgba(85,72,56,.14)'; ctx.fillRect(0, y, TILE, 1.5);
      for (let x = 0; x < TILE; x += 64) ctx.fillRect((x + offset) % TILE, y, 1.5, 32);
    }
    speckle(ctx, r, 600, ['rgba(65,55,40,.08)', 'rgba(255,252,244,.16)']);
  },
  // 26 bleacher: stepped aluminum & concrete stadium seating tiers.
  (ctx, r) => {
    ctx.fillStyle = '#8b8780'; ctx.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < TILE; y += 16) {
      ctx.fillStyle = '#c8ccd0'; ctx.fillRect(0, y + 2, TILE, 7);
      ctx.fillStyle = '#eef1f4'; ctx.fillRect(0, y + 2, TILE, 2);
      ctx.fillStyle = 'rgba(28,26,24,.35)'; ctx.fillRect(0, y + 9, TILE, 3);
    }
    speckle(ctx, r, 320, ['rgba(30,30,30,.12)', 'rgba(255,255,255,.12)']);
  },
  // 27 warmGlass: modern low-iron curtain-wall glass for dining halls & academic atriums.
  (ctx, r) => {
    const glass = ctx.createLinearGradient(0, 0, 0, TILE);
    glass.addColorStop(0, '#8ba6b8'); glass.addColorStop(0.55, '#4f6878'); glass.addColorStop(1, '#36444e');
    ctx.fillStyle = glass; ctx.fillRect(0, 0, TILE, TILE);
    ctx.fillStyle = 'rgba(255,235,190,.16)'; ctx.fillRect(6, 54, TILE - 12, 66);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.beginPath(); ctx.moveTo(0, 80); ctx.lineTo(80, 0); ctx.lineTo(116, 0); ctx.lineTo(0, 116); ctx.fill();
    ctx.fillStyle = '#2d3238'; ctx.fillRect(0, 0, 4, TILE); ctx.fillRect(62, 0, 3, TILE);
    ctx.fillRect(0, 0, TILE, 4); ctx.fillRect(0, 50, TILE, 3);
    speckle(ctx, r, 100, ['rgba(255,255,255,.06)']);
  },
];

function paintSurfaces(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * 8;
  canvas.height = TILE * 4;
  const ctx = canvas.getContext('2d')!;
  painters.forEach((paint, i) => {
    ctx.save();
    ctx.translate((i % 8) * TILE, Math.floor(i / 8) * TILE);
    ctx.beginPath(); ctx.rect(0, 0, TILE, TILE); ctx.clip();
    paint(ctx, rng(1013 + i * 7919));
    ctx.restore();
  });
  return canvas;
}

// ---------------------------------------------------------------- decals

/**
 * Sets ctx.font ('$' in font is the px size) to the largest of h, h - 1, h - 2, ... (stopping at 7 or below) at which
 * text plus tracking fits in 92% of w. Text width grows with font size, so rather than measuring every 1 px step it
 * predicts the size from one measurement at h and steps +/-1 px to the same size the step-by-step search found.
 */
export function fitLetteringFont(ctx: Ctx, text: string, w: number, h: number, font: string, tracking = 0) {
  const sizes = [h];
  while (sizes[sizes.length - 1]! - 1 > 6) sizes.push(sizes[sizes.length - 1]! - 1);
  const last = sizes.length - 1;
  const use = (k: number) => { ctx.font = font.replace('$', String(sizes[k])); };
  let width = 0;
  const fits = (k: number) => {
    use(k);
    width = ctx.measureText(text).width;
    return !(width + tracking * text.length > w * 0.92);
  };
  let k = 0;
  if (last > 0 && !fits(0)) {
    k = Math.min(last, Math.max(1, Math.ceil(h - h * (w * 0.92 - tracking * text.length) / width))) || last;
    if (k < last && !fits(k)) {
      do k++; while (k < last && !fits(k));
    } else {
      while (k > 1 && fits(k - 1)) k--;
    }
  }
  use(k);
}

function lettering(ctx: Ctx, text: string, w: number, h: number, font: string, fill: string,
  options: { stroke?: string; glow?: string; tracking?: number } = {}) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  fitLetteringFont(ctx, text, w, h, font, options.tracking);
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
  recRoomSign: (c, w, h) => {
    c.fillStyle = '#762039';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = '#fff4de';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(w / 2, h / 2, 67, 40, 0, 0, Math.PI * 2);
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'italic 15px Georgia';
    c.fillText('the', 96, 15);
    c.font = '48px Georgia';
    c.fillText('REC', 96, 46);
    c.font = 'bold 12px Georgia';
    c.fillText('ROOM', 96, 73);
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
  stadiumSign: (c,w,h) => lettering(c, 'MCGUIRK ALUMNI STADIUM', w,h, 'bold $px Arial, sans-serif', '#ffffff'),
  scoreboard: (c,w,h) => {
    c.fillStyle = '#221b20'; c.fillRect(0,0,w,h);
    c.fillStyle = '#881c1c'; c.fillRect(0,0,w,h*0.46);
    lettering(c,'MASSACHUSETTS',w,h*0.46,'bold italic $px Georgia, serif','#ffffff');
    c.translate(0,h*0.49);
    lettering(c,'UMASS 28 - OPP 14 • 4TH QTR',w,h*0.45,'bold $px Arial, sans-serif','#ffdb8b');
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
  goodellSign: (c, w, h) => {
    c.fillStyle = '#2d2622'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d4b878'; c.lineWidth = 1.5; c.strokeRect(2, 2, w - 4, h - 4);
    lettering(c, 'GOODELL HALL', w, h, 'bold $px Georgia, serif', '#f4ebd9', { tracking: 2 });
  },
  isenbergSign: (c, w, h) => lettering(c, 'ISENBERG SCHOOL OF MANAGEMENT', w, h, 'bold $px Verdana, sans-serif', '#2c2926', { tracking: 1 }),
  isbSign: (c, w, h) => lettering(c, 'INTEGRATED SCIENCES BUILDING', w, h, 'bold $px Verdana, sans-serif', '#2a2e33', { tracking: 1 }),
  worcesterSign: (c, w, h) => lettering(c, 'WORCESTER COMMONS', w, h, 'bold $px Verdana, sans-serif', '#f3eee4', { tracking: 2 }),
  recCenterSign: (c, w, h) => {
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f4ebd9'; c.fillRect(0, h - 3, w, 2);
    lettering(c, 'RECREATION CENTER', w, h - 2, 'bold $px Verdana, sans-serif', '#ffffff', { tracking: 2 });
  },
  honorsSign: (c, w, h) => {
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#f4ebd9'; c.lineWidth = 1.5; c.strokeRect(2, 2, w - 4, h - 4);
    lettering(c, 'COMMONWEALTH HONORS COLLEGE', w, h, 'bold $px Georgia, serif', '#f4ebd9', { tracking: 1 });
  },
  berkshireSign: (c, w, h) => {
    c.fillStyle = '#7c1a1a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#e7d8b9'; c.fillRect(0, 2, w, 2); c.fillRect(0, h - 4, w, 2);
    lettering(c, 'BERKSHIRE DINING', w, h, 'bold $px Georgia, serif', '#ffffff', { tracking: 2 });
  },
  hampshireSign: (c, w, h) => {
    c.fillStyle = '#7c1a1a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#e7d8b9'; c.fillRect(0, 2, w, 2); c.fillRect(0, h - 4, w, 2);
    lettering(c, 'HAMPSHIRE DINING', w, h, 'bold $px Georgia, serif', '#ffffff', { tracking: 2 });
  },
  franklinSign: (c, w, h) => {
    c.fillStyle = '#7c1a1a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#e7d8b9'; c.fillRect(0, 2, w, 2); c.fillRect(0, h - 4, w, 2);
    lettering(c, 'FRANKLIN DINING', w, h, 'bold $px Georgia, serif', '#ffffff', { tracking: 2 });
  },
  garberMesh: (c,w,h) => {
    c.strokeStyle = '#383331'; c.lineWidth = 1.6;
    c.beginPath();
    for (let x=-h; x<=w+h; x+=12) {
      c.moveTo(x,0); c.lineTo(x+h,h);
      c.moveTo(x,0); c.lineTo(x-h,h);
    }
    c.stroke();
  },
  garberSign: (c, w, h) => {
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffffff'; c.fillRect(0, h - 3, w, 2);
    lettering(c, 'GARBER FIELD', w, h - 2, 'bold $px Verdana, sans-serif', '#ffffff', { tracking: 2 });
  },
  garberScoreboard: (c, w, h) => {
    c.fillStyle = '#1e191d'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, w, h * 0.44);
    lettering(c, 'UMASS LACROSSE', w, h * 0.44, 'bold $px Verdana, sans-serif', '#ffffff', { tracking: 1 });
    c.translate(0, h * 0.48);
    lettering(c, 'UMASS 14 - OPP 9 • 2ND HALF', w, h * 0.46, 'bold $px Arial, sans-serif', '#ffdb8b');
  },
  umassEndzone: (c, w, h) => {
    c.fillStyle = '#821b1b'; c.fillRect(0, 0, w, h);
    lettering(c, 'UMASS', w, h, 'bold $px Georgia, serif', '#f6f2e8', { tracking: 8 });
  },
  minutemenEndzone: (c, w, h) => {
    c.fillStyle = '#821b1b'; c.fillRect(0, 0, w, h);
    lettering(c, 'MINUTEMEN', w, h, 'bold $px Georgia, serif', '#f6f2e8', { tracking: 4 });
  },
  midfieldEmblem: (c, w, h) => {
    const r = Math.min(w, h) / 2;
    c.fillStyle = '#821b1b'; c.beginPath(); c.arc(w / 2, h / 2, r - 3, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#f4ebd9'; c.lineWidth = 4; c.beginPath(); c.arc(w / 2, h / 2, r - 6, 0, Math.PI * 2); c.stroke();
    lettering(c, 'UM', w, h, 'bold $px Georgia, serif', '#ffffff', { tracking: 2 });
  },
  palladianWindow: (c, w, h) => {
    c.fillStyle = '#f0ece2'; archPath(c, 0, 0, w, h); c.fill();
    c.fillStyle = '#d4cab6'; c.fillRect(0, h - 8, w, 8);
    c.fillStyle = stainedGlass(c, 0, 0, w, h); archPath(c, 5, 5, w - 10, h - 13); c.fill();
    c.fillStyle = '#f0ece2';
    c.fillRect(w / 2 - 1.5, 10, 3, h - 18);
    c.fillRect(5, h * 0.36, w - 10, 3);
    c.fillRect(5, h * 0.64, w - 10, 2);
  },
  cupolaWindow: (c, w, h) => {
    c.fillStyle = '#f3efe6'; archPath(c, 0, 0, w, h); c.fill();
    c.fillStyle = stainedGlass(c, 0, 0, w, h); archPath(c, 4, 4, w - 8, h - 8); c.fill();
    c.fillStyle = '#f3efe6'; c.fillRect(w / 2 - 1, 8, 2, h - 12); c.fillRect(4, h * 0.5, w - 8, 2);
  },
  haigisSign: (c, w, h) => lettering(c, 'University of Massachusetts', w, h, '600 $px Georgia, serif', '#34302a', { tracking: 1 }),
  cinemaSign: (c, w, h) => {
    c.fillStyle = '#f3f1ea'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#3b4248'; c.lineWidth = 2.5; c.strokeRect(3, 3, w - 6, h - 6);
    c.fillStyle = '#47525c';
    c.beginPath(); c.arc(w * 0.14, h * 0.5, 11, 0, Math.PI * 2); c.fill();
    c.save(); c.translate(w * 0.12, 0);
    lettering(c, 'AMHERST CINEMA', w * 0.84, h, 'bold $px Verdana, sans-serif', '#272c30', { tracking: 1 });
    c.restore();
  },
  rotarySign: (c, w, h) => {
    c.fillStyle = '#ddd4c4'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7c7468'; c.fillRect(0, h - 10, w, 10);
    lettering(c, 'AMHERST', w, h - 10, 'bold $px Georgia, serif', '#4a4339', { tracking: 3 });
  },
  umassSkateSign: (c, w, h) => {
    // Weathered plywood offcut, hand-stencilled "UMASS SKATE" in UMass maroon spray paint.
    c.fillStyle = '#c9a36c'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(120, 86, 48, 0.35)'; c.lineWidth = 2;
    for (let y = 9; y < h; y += 14) { c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + 4, w * 0.6, y - 4, w, y + 2); c.stroke(); }
    c.fillStyle = 'rgba(92, 64, 36, 0.28)';
    for (const [x, y, r] of [[30, 28, 7], [214, 132, 9], [140, 20, 5], [50, 140, 6]] as const) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
    c.strokeStyle = '#6f5132'; c.lineWidth = 4; c.strokeRect(2, 2, w - 4, h - 4);
    for (const [x, y] of [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]] as const) {
      c.fillStyle = '#4a4b4d'; c.beginPath(); c.arc(x, y, 3.2, 0, Math.PI * 2); c.fill();
    }
    c.save(); c.translate(0, 18);
    lettering(c, 'UMASS', w, 70, 'bold $px Impact, "Arial Black", sans-serif', '#881c1c', { tracking: 3 });
    c.translate(0, 62);
    lettering(c, 'SKATE', w, 70, 'bold $px Impact, "Arial Black", sans-serif', '#881c1c', { tracking: 3 });
    c.restore();
    c.strokeStyle = '#881c1c'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(w * 0.2, h - 22); c.quadraticCurveTo(w * 0.5, h - 30, w * 0.8, h - 20); c.stroke();
    c.fillStyle = 'rgba(136, 28, 28, 0.55)';
    for (const [x, y] of [[w * 0.84, h - 26], [w * 0.9, h - 38], [w * 0.12, 34]] as const) { c.beginPath(); c.arc(x, y, 2.4, 0, Math.PI * 2); c.fill(); }
  },
  umassRailJamBanner: (c, w, h) => {
    // Student-club vinyl banner: UMass maroon field, navy & silver bands, bold white type.
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d2a4a'; c.fillRect(0, 0, w, 12); c.fillRect(0, h - 12, w, 12);
    c.fillStyle = '#c9ced6'; c.fillRect(0, 12, w, 4); c.fillRect(0, h - 16, w, 4);
    c.fillStyle = '#ffffff';
    for (const x of [14, w - 14]) for (const y of [6, h - 6]) { c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill(); }
    c.save(); c.translate(0, 14);
    lettering(c, 'UMASS RAIL JAM', w, 62, 'bold $px Impact, "Arial Black", sans-serif', '#ffffff', { tracking: 4, stroke: '#1d2a4a' });
    c.translate(w * 0.1, 56);
    lettering(c, 'UMASS SKI & BOARD CLUB · UMSBC', w * 0.8, 22, 'bold $px Verdana, sans-serif', '#e8ebf0', { tracking: 2 });
    c.restore();
  },
  umsbcBanner: (c, w, h) => {
    c.fillStyle = '#1d2a4a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, 54, h); c.fillRect(w - 54, 0, 54, h);
    c.fillStyle = '#c9ced6'; c.fillRect(0, h - 5, w, 5);
    c.save(); c.translate(60, 3);
    lettering(c, 'UMASS SKI & BOARD CLUB', w - 120, h - 6, 'bold $px Impact, "Arial Black", sans-serif', '#ffffff', { tracking: 2 });
    c.restore();
    c.save(); c.translate(0, 0);
    lettering(c, 'UMSBC', 54, h, 'bold $px Impact, sans-serif', '#ffffff');
    c.translate(w - 54, 0);
    lettering(c, 'UMSBC', 54, h, 'bold $px Impact, sans-serif', '#ffffff');
    c.restore();
  },
  umsbcSideBanner: (c, w, h) => {
    // Tall upright banner: stacked UMSBC letters on maroon with a navy/silver edge.
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d2a4a'; c.fillRect(0, 0, w, 26); c.fillRect(0, h - 26, w, 26);
    c.fillStyle = '#c9ced6'; c.fillRect(0, 26, w, 3); c.fillRect(0, h - 29, w, 3);
    const letters = 'UMSBC';
    letters.split('').forEach((ch, i) => {
      c.save(); c.translate(0, 34 + i * 42);
      lettering(c, ch, w, 42, 'bold $px Impact, "Arial Black", sans-serif', '#ffffff');
      c.restore();
    });
    c.save(); c.translate(0, 2);
    lettering(c, 'SKI&BOARD', w, 22, 'bold $px Verdana, sans-serif', '#ffffff');
    c.restore();
  },
  snowFence: (c, w, h) => {
    // Orange plastic snow-fence mesh: top/bottom selvedge, vertical strands, wavy horizontal strands.
    c.strokeStyle = '#ef6a1d'; c.lineJoin = 'round'; c.lineCap = 'round';
    c.lineWidth = 4; c.beginPath(); c.moveTo(0, 2.5); c.lineTo(w, 2.5); c.moveTo(0, h - 2.5); c.lineTo(w, h - 2.5); c.stroke();
    c.lineWidth = 2.4;
    for (let x = 4; x < w; x += 11) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    c.lineWidth = 3;
    for (let y = 10; y < h - 6; y += 9) {
      c.beginPath();
      for (let x = 0; x <= w; x += 5.5) c.lineTo(x, y + ((x / 5.5) % 2 ? 2.2 : -2.2));
      c.stroke();
    }
  },
  skateScuffs: (c, w, h) => {
    // Subtle maroon paint transfer & wheel scuffs for weathered concrete / Jersey barriers.
    c.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const x = (i * 53) % w, y = 8 + ((i * 29) % (h - 16));
      c.strokeStyle = i % 3 ? 'rgba(136, 28, 28, 0.75)' : 'rgba(40, 36, 34, 0.7)';
      c.lineWidth = 2 + (i % 4);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 18 + (i % 5) * 7, y + ((i % 2) ? 3 : -2)); c.stroke();
    }
  },
  flagUmsbc: (c, w, h) => {
    // Feather flag skin: maroon sail, navy leading edge, vertical "UMSBC".
    c.fillStyle = '#881c1c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d2a4a'; c.fillRect(0, 0, 12, h);
    c.fillStyle = '#ffffff'; c.fillRect(12, 0, 3, h);
    'UMSBC'.split('').forEach((ch, i) => {
      c.save(); c.translate(14, 18 + i * 44);
      lettering(c, ch, w - 16, 44, 'bold $px Impact, sans-serif', '#ffffff');
      c.restore();
    });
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

const brick: TileRelief = { height: 'brick', depth: 0.5, rough: 0.86 };
const tone = (rough: number, depth = 0.9): TileRelief => ({ height: 'tone', depth, rough });
/** How each of the 32 tiles stands out in relief, in tile order, and how rough it is. */
const RELIEF: readonly TileRelief[] = [
  brick, tone(0.78, 1.1), tone(0.84), tone(0.7, 1.4), tone(0.8, 1.2), tone(0.6), brick, tone(0.6, 1.4),
  tone(0.8), tone(0.36), tone(0.5), tone(0.7), brick, tone(0.3), tone(0.78), tone(0.9, 0.7),
  brick, tone(0.8), tone(0.4, 0.7), tone(0.62, 1.1), tone(0.36), brick, tone(0.94, 0.4), tone(0.94, 0.4),
  brick, tone(0.76, 1.2), tone(0.4), tone(0.4), tone(0.8), tone(0.8), tone(0.8), tone(0.8),
];

function patchSurface(material: MeshLambertMaterial, tiled: boolean, surfaceMap: { value: Texture | null }) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uSurfaceMap = surfaceMap;
    shader.vertexShader = 'attribute vec2 surface;\nvarying vec2 vSurface;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vSurface = surface;');
    let fragment = 'varying vec2 vSurface;\nuniform sampler2D uSurfaceMap;\n' + shader.fragmentShader;
    if (tiled) {
      fragment = fragment.replace('#include <map_fragment>', `
        float tileId = floor(vSurface.x + 0.5);
        vec2 cell = vec2(mod(tileId, 8.0), 3.0 - floor(tileId / 8.0));
        vec2 tileUV = (cell + mix(vec2(0.0078125), vec2(0.9921875), fract(vMapUv))) * vec2(0.125, 0.25);
        vec2 tileDx = dFdx(vMapUv) * vec2(0.125, 0.25), tileDy = dFdy(vMapUv) * vec2(0.125, 0.25);
        diffuseColor *= textureGrad(map, tileUV, tileDx, tileDy);
      `);
    }
    shader.fragmentShader = fragment.replace('#include <emissivemap_fragment>',
      tiled
        ? `#include <emissivemap_fragment>
           float tid = floor(vSurface.x + 0.5);
           vec2 wf = fract(vMapUv);
           float gx0 = abs(tid - 5.0) < 0.1 ? 0.08 : abs(tid - 10.0) < 0.1 ? 0.05 : abs(tid - 11.0) < 0.1 ? 0.16 :
             abs(tid - 12.0) < 0.1 ? 0.33 : abs(tid - 16.0) < 0.1 ? 0.19 : abs(tid - 17.0) < 0.1 ? 0.16 : 0.03;
           float gy0 = abs(tid - 5.0) < 0.1 ? 0.17 : abs(tid - 10.0) < 0.1 ? 0.08 : abs(tid - 11.0) < 0.1 ? 0.20 :
             abs(tid - 12.0) < 0.1 ? 0.23 : abs(tid - 16.0) < 0.1 ? 0.16 : abs(tid - 17.0) < 0.1 ? 0.21 : 0.03;
           float gy1 = abs(tid - 5.0) < 0.1 ? 0.94 : abs(tid - 10.0) < 0.1 ? 0.75 : abs(tid - 11.0) < 0.1 ? 0.83 :
             abs(tid - 12.0) < 0.1 ? 0.83 : abs(tid - 16.0) < 0.1 ? 0.84 : abs(tid - 17.0) < 0.1 ? 0.78 : 0.97;
           float isWinTile = step(abs(tid - 5.0), 0.1) + step(abs(tid - 10.0), 0.1) + step(abs(tid - 11.0), 0.1)
             + step(abs(tid - 12.0), 0.1) + step(abs(tid - 13.0), 0.1) + step(abs(tid - 16.0), 0.1)
             + step(abs(tid - 17.0), 0.1) + step(abs(tid - 18.0), 0.1) + step(abs(tid - 27.0), 0.1);
           float winMask = min(1.0, isWinTile) * step(gx0, wf.x) * step(wf.x, 1.0 - gx0) * step(gy0, wf.y) * step(wf.y, gy1);
           if (abs(tid - 18.0) < 0.1) {
             float copperFin = step(fract(wf.x * 4.0), 0.42);
             winMask *= (1.0 - copperFin);
           } else if (abs(tid - 5.0) < 0.1 || abs(tid - 10.0) < 0.1 || abs(tid - 11.0) < 0.1 || abs(tid - 16.0) < 0.1 || abs(tid - 17.0) < 0.1) {
             winMask *= step(0.018, abs(wf.x - 0.5));
           }
           if (uSpecQuality > 0.5) {
             if (winMask > 0.5) {
               vec2 pane = floor(vMapUv);
               vec2 lean = fract(sin(vec2(dot(pane, vec2(12.99, 78.23)), dot(pane, vec2(39.35, 11.14))) + tid) * 43758.5) - 0.5;
               normal = normalize(normal + mat3(viewMatrix) * vec3(lean.x, lean.y * 0.6, -lean.x) * 0.03);
               umassSurface = UmassSurface(0.06, 0.0, 1.0, abs(tid - 13.0) < 0.1 && vSurface.y < 0.0 ? 0.14 : 0.09, 0.0);
             } else {
               vec4 relief = textureGrad(uSurfaceMap, tileUV, tileDx, tileDy);
               normal = umassTilt(normal, -vViewPosition, vMapUv, relief.rg * 2.0 - 1.0);
               umassSurface.rough = relief.b;
               umassSurface.cavity = relief.a;
               umassSurface.metal = abs(tid - 18.0) < 0.1 || abs(tid - 9.0) < 0.1 ? 0.55 : abs(tid - 20.0) < 0.1 ? 0.5 : abs(tid - 26.0) < 0.1 ? 0.45 : 0.0;
             }
           }
           float isFlood = step(2.5, -vSurface.y);
           float floodOn = vFogWorldPos.z > 700.0 ? uStadiumLights.x : uStadiumLights.y;
           float nightWindow = max(-vSurface.y, 0.0) * uNight * (1.0 - step(abs(tid - 13.0), 0.1)) * (1.0 - isFlood);
           float floodGlow = isFlood * floodOn * (2.2 + uNight * 2.6);
           totalEmissiveRadiance += diffuseColor.rgb * (max(vSurface.y, 0.0) * (1.0 + uNight * 1.1) + nightWindow + floodGlow)
             + vec3(1.0, 0.76, 0.40) * winMask * uNight * 0.55 * mix(0.6, 1.4, wf.y);`
        : `#include <emissivemap_fragment>
           totalEmissiveRadiance += diffuseColor.rgb * (vSurface.y * (1.0 + uNight * 1.3) + uNight * 0.12);`);
  };
  material.customProgramCacheKey = () => tiled ? 'landmark-tiled' : 'landmark-decal';
  patchHorizonFog(material, { receiver: true, ...(tiled ? { snow: 'raised-roof' } : { rough: 0.62 }) });
}

export interface LandmarkMaterials {
  surfaces: MeshLambertMaterial;
  decals: MeshLambertMaterial;
  /** The painted tiles and how their relief is read, for the normal and roughness maps. */
  surface: SurfaceAtlas;
  dispose(): void;
}

export function createLandmarkMaterials(anisotropy = 4): LandmarkMaterials {
  const textures: Texture[] = [];
  const texture = (canvas: HTMLCanvasElement, repeat: boolean) => {
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = anisotropy;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
    textures.push(t);
    return t;
  };
  const surfaceMap = { value: null as Texture | null };
  const tiles = texture(paintSurfaces(), true);
  const surfaces = new MeshLambertMaterial({ map: tiles, vertexColors: true });
  patchSurface(surfaces, true, surfaceMap);
  const decals = new MeshLambertMaterial({
    map: texture(paintDecals(), false), vertexColors: true, alphaTest: 0.4,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  patchSurface(decals, false, surfaceMap);
  return {
    surfaces, decals,
    surface: { map: tiles, columns: 8, rows: 4, relief: RELIEF, surface: surfaceMap },
    dispose() { surfaces.dispose(); decals.dispose(); textures.forEach(t => t.dispose()); },
  };
}
