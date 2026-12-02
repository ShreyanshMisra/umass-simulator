import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

/**
 * Sixteen 128 px rows (128 x 2048 total) in one shared building atlas.
 * Each facade cell represents one window bay and one floor.
 *
 * Rows:
 *  0: Classic New England Red Brick + white sash windows (Central, Northeast, O-Hill, historic)
 *  1: Southwest Tower Brick (deep terracotta/red-brown brick + light concrete spandrel slabs)
 *  2: Lederle / Brutalist White Precast (pale off-white ribbed waffle + recessed shadow windows)
 *  3: Downtown Amherst Brick Storefront (warm glowing display glass + dark awning strip)
 *  4: New England Clapboard / Painted House Siding
 *  5: Utility / Small Outbuilding
 *  6: Dark Asphalt / Flat Roof
 *  7: Concrete Plinth / Cornice / Mechanical Trim
 *  8: Modern Academic Glass + Red Brick (ISB, Worcester, CHC, Rec Center)
 *  9: Sylvan Concrete Suite (weathered mid-grey precast panels + horizontal dorm windows)
 * 10: Warm Limestone / Buff Brick Academic (Whitmore, Herter, Tobin, Machmer, Morrill)
 * 11: Dark Curtain-Wall Glass & Charcoal Metal (LSL, ILC, modern wings)
 * 12: Copper / Weathered Timber Modern Panel (Olver Design, Isenberg Hub)
 * 13: Warm Red Brick Lowrise w/ Concrete Trim (Southwest low-rises)
 * 14: Standing-Seam Metal Roof (light silver-grey)
 * 15: Pitched Slate / Dark Shingle Roof (dorm & Georgian roofs)
 */

const CELL = 128;
const ROWS = 16;

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawBrickCourses(
  ctx: CanvasRenderingContext2D,
  mortar: string,
  shades: readonly string[],
  courseH: number,
  brickW: number,
  rand: () => number,
) {
  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, CELL, CELL);
  const rows = Math.ceil(CELL / courseH);
  for (let r = 0; r < rows; r++) {
    const y = r * courseH;
    const offset = r % 2 ? brickW * 0.5 : 0;
    for (let x = -brickW; x < CELL; x += brickW) {
      ctx.fillStyle = shades[Math.floor(rand() * shades.length)]!;
      ctx.fillRect(x + offset + 1, y + 1, brickW - 1.5, courseH - 1.5);
    }
  }
}

function drawGlass(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  topHex: string,
  botHex: string,
  frameHex: string,
  mullionHex?: string,
) {
  ctx.fillStyle = frameHex;
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, topHex);
  grad.addColorStop(1, botHex);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  if (mullionHex) {
    ctx.fillStyle = mullionHex;
    ctx.fillRect(x + w * 0.5 - 1.5, y, 3, h);
    ctx.fillRect(x, y + Math.round(h * 0.42), w, 3);
  }
}

export function buildingAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = CELL;
  canvas.height = CELL * ROWS;
  const ctx = canvas.getContext('2d')!;
  const rand = rng(1863);

  for (let row = 0; row < ROWS; row++) {
    ctx.save();
    ctx.translate(0, row * CELL);

    if (row === 0) {
      // 0: Classic New England Red Brick + white sash windows
      drawBrickCourses(ctx, '#8b6e60', ['#9e4c3b', '#934434', '#aa5846', '#883f31', '#b05f4c'], 8, 21.333, rand);
      ctx.fillStyle = '#ddd6c7';
      ctx.fillRect(24, 18, 80, 6);
      ctx.fillRect(22, 102, 84, 7);
      drawGlass(ctx, 28, 24, 72, 78, '#7e939e', '#323c42', '#ece7db', '#e6e0d2');
    } else if (row === 1) {
      // 1: Southwest Tower Brick (terracotta/red-brown brick + light concrete horizontal spandrel slabs)
      drawBrickCourses(ctx, '#6e4e42', ['#924232', '#85392a', '#9c4a39', '#7b3325'], 8, 21.333, rand);
      // Light concrete horizontal floor spandrel bands (top & bottom)
      ctx.fillStyle = '#d4cdc0';
      ctx.fillRect(0, 0, CELL, 15);
      ctx.fillRect(0, 113, CELL, 15);
      ctx.fillStyle = '#5c5249';
      ctx.fillRect(0, 15, CELL, 3);
      ctx.fillStyle = '#e4ddd0';
      ctx.fillRect(0, 111, CELL, 2);
      // Recessed dark window bay between brick piers
      ctx.fillStyle = '#3c3633';
      ctx.fillRect(20, 18, 88, 93);
      drawGlass(ctx, 24, 21, 80, 87, '#51616b', '#1b2126', '#2e2a28', '#3c3936');
    } else if (row === 2) {
      // 2: Lederle / Brutalist White Precast (pale off-white waffle + recessed shadow windows)
      ctx.fillStyle = '#e5e0d4';
      ctx.fillRect(0, 0, CELL, CELL);
      // Ribbed concrete piers & horizontal spandrel shadow lines
      ctx.fillStyle = '#d2ccbe';
      ctx.fillRect(0, 0, 16, CELL);
      ctx.fillRect(112, 0, 16, CELL);
      ctx.fillRect(0, 0, CELL, 22);
      ctx.fillRect(0, 104, CELL, 24);
      ctx.fillStyle = '#b9b2a4';
      ctx.fillRect(0, 22, CELL, 3);
      ctx.fillRect(14, 22, 3, 82);
      ctx.fillRect(111, 22, 3, 82);
      // Deep shadow recess + twin dark windows
      ctx.fillStyle = '#47443f';
      ctx.fillRect(17, 25, 94, 79);
      drawGlass(ctx, 20, 28, 88, 73, '#4c5b66', '#1c2329', '#32302c');
      ctx.fillStyle = '#cbc5b8';
      ctx.fillRect(62, 25, 4, 79);
    } else if (row === 3) {
      // 3: Downtown Amherst Brick Storefront
      drawBrickCourses(ctx, '#7e5c4d', ['#9b5240', '#8f4938', '#a65c49', '#834132'], 8, 21.333, rand);
      drawGlass(ctx, 8, 24, 112, 92, '#e8c382', '#876338', '#332d29', '#4a433d');
      // Dark awning strip along upper bay
      ctx.fillStyle = '#5c2e28';
      ctx.fillRect(0, 6, CELL, 16);
      ctx.fillStyle = '#381c18';
      ctx.fillRect(0, 20, CELL, 4);
    } else if (row === 4) {
      // 4: New England Clapboard / Painted House Siding
      ctx.fillStyle = '#ccb99e';
      ctx.fillRect(0, 0, CELL, CELL);
      for (let y = 0; y < CELL; y += 10) {
        ctx.fillStyle = 'rgba(255,250,240,0.12)';
        ctx.fillRect(0, y, CELL, 2);
        ctx.fillStyle = 'rgba(55,44,32,0.16)';
        ctx.fillRect(0, y + 8, CELL, 2);
      }
      drawGlass(ctx, 38, 28, 52, 70, '#7f939e', '#363f44', '#ede7da', '#dfd8ca');
    } else if (row === 5) {
      // 5: Utility / Small Outbuilding
      ctx.fillStyle = '#8e877b';
      ctx.fillRect(0, 0, CELL, CELL);
      ctx.fillStyle = 'rgba(35,30,25,0.18)';
      for (let y = 0; y < CELL; y += 16) ctx.fillRect(0, y, CELL, 2);
      ctx.fillStyle = '#6c665d';
      ctx.fillRect(28, 26, 72, 26);
      ctx.fillStyle = '#4e4942';
      for (let y = 30; y < 50; y += 5) ctx.fillRect(32, y, 64, 2);
    } else if (row === 6) {
      // 6: Dark Asphalt / Flat Roof
      ctx.fillStyle = '#56504b';
      ctx.fillRect(0, 0, CELL, CELL);
      ctx.fillStyle = 'rgba(25,22,20,0.22)';
      for (let y = 0; y < CELL; y += 16) ctx.fillRect(0, y, CELL, 2);
    } else if (row === 7) {
      // 7: Concrete Plinth / Cornice / Mechanical Trim
      ctx.fillStyle = '#979084';
      ctx.fillRect(0, 0, CELL, CELL);
      ctx.fillStyle = 'rgba(35,30,25,0.18)';
      for (let y = 0; y < CELL; y += 32) ctx.fillRect(0, y, CELL, 2);
      ctx.fillRect(64, 0, 1.5, CELL);
    } else if (row === 8) {
      // 8: Modern Academic Glass + Red Brick (Worcester, ISB, CHC, Rec Center)
      drawBrickCourses(ctx, '#876d60', ['#9d503e', '#924837', '#a85947', '#864031'], 8, 21.333, rand);
      ctx.fillStyle = '#cfc8b8';
      ctx.fillRect(0, 0, CELL, 12);
      ctx.fillRect(0, 114, CELL, 14);
      ctx.fillStyle = '#a8a193';
      ctx.fillRect(0, 12, CELL, 2);
      drawGlass(ctx, 18, 18, 92, 90, '#7e99a8', '#31424d', '#3a4046', '#454c54');
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(22, 22, 36, 34);
    } else if (row === 9) {
      // 9: Sylvan Concrete Suite (weathered mid-grey precast panels + grouped horizontal dorm windows)
      ctx.fillStyle = '#8f928d';
      ctx.fillRect(0, 0, CELL, CELL);
      ctx.fillStyle = '#7c807a';
      ctx.fillRect(0, 0, CELL, 24);
      ctx.fillRect(0, 98, CELL, 30);
      ctx.fillStyle = '#686b66';
      ctx.fillRect(0, 0, 2, CELL);
      ctx.fillRect(126, 0, 2, CELL);
      ctx.fillRect(0, 24, CELL, 3);
      ctx.fillRect(0, 96, CELL, 2);
      drawGlass(ctx, 14, 28, 100, 66, '#657782', '#262f36', '#333639');
      ctx.fillStyle = '#404448';
      ctx.fillRect(46, 28, 4, 66);
      ctx.fillRect(78, 28, 4, 66);
    } else if (row === 10) {
      // 10: Warm Limestone / Buff Brick Academic (Whitmore, Herter, Tobin, Machmer, Morrill)
      ctx.fillStyle = '#cfc2a6';
      ctx.fillRect(0, 0, CELL, CELL);
      for (let y = 0; y < CELL; y += 16) {
        ctx.fillStyle = 'rgba(70,60,45,0.12)';
        ctx.fillRect(0, y, CELL, 1.5);
        for (let x = (y % 32 ? 16 : 0); x < CELL; x += 32) ctx.fillRect(x, y, 1.5, 16);
      }
      ctx.fillStyle = '#dfd5be';
      ctx.fillRect(18, 18, 92, 6);
      ctx.fillRect(18, 102, 92, 6);
      drawGlass(ctx, 22, 24, 84, 78, '#6e818c', '#2a3339', '#4c4740', '#5a544c');
    } else if (row === 11) {
      // 11: Dark Curtain-Wall Glass & Charcoal Metal (LSL, ILC, modern wings)
      ctx.fillStyle = '#2d3238';
      ctx.fillRect(0, 0, CELL, CELL);
      drawGlass(ctx, 5, 14, 118, 100, '#85a4b8', '#293a47', '#23272c', '#363d45');
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      ctx.fillRect(9, 18, 48, 36);
      ctx.fillRect(67, 60, 50, 42);
    } else if (row === 12) {
      // 12: Copper / Weathered Timber Modern Panel (Olver Design, Isenberg Hub)
      ctx.fillStyle = '#9f613d';
      ctx.fillRect(0, 0, CELL, CELL);
      const panelShades = ['#a96944', '#945634', '#b4744d', '#8a4f2f'];
      for (let x = 0; x < CELL; x += 16) {
        ctx.fillStyle = panelShades[(x / 16) % panelShades.length]!;
        ctx.fillRect(x + 2, 0, 12, CELL);
        ctx.fillStyle = '#6b3b22';
        ctx.fillRect(x, 0, 2, CELL);
        ctx.fillStyle = 'rgba(255,220,190,0.14)';
        ctx.fillRect(x + 2, 0, 1.5, CELL);
      }
      drawGlass(ctx, 34, 18, 60, 92, '#718491', '#273138', '#332f2c', '#45403b');
    } else if (row === 13) {
      // 13: Warm Red Brick Lowrise w/ Concrete Trim (Southwest low-rises)
      drawBrickCourses(ctx, '#816557', ['#9c4d3b', '#8f4433', '#a65745', '#843c2d'], 8, 21.333, rand);
      ctx.fillStyle = '#cdc5b6';
      ctx.fillRect(0, 0, CELL, 13);
      ctx.fillRect(0, 106, CELL, 22);
      ctx.fillStyle = '#6a6056';
      ctx.fillRect(0, 13, CELL, 2);
      ctx.fillRect(0, 104, CELL, 2);
      drawGlass(ctx, 22, 24, 84, 74, '#6a7e8a', '#283138', '#423c37');
      ctx.fillStyle = '#964938';
      ctx.fillRect(60, 21, 8, 80);
    } else if (row === 14) {
      // 14: Standing-Seam Metal Roof (light silver-grey)
      ctx.fillStyle = '#c5cacd';
      ctx.fillRect(0, 0, CELL, CELL);
      for (let x = 0; x < CELL; x += 16) {
        ctx.fillStyle = 'rgba(255,255,255,0.48)';
        ctx.fillRect(x, 0, 2, CELL);
        ctx.fillStyle = 'rgba(55,62,68,0.28)';
        ctx.fillRect(x + 2, 0, 2, CELL);
      }
    } else {
      // 15: Pitched Slate / Dark Shingle Roof (dorm & Georgian roofs)
      ctx.fillStyle = '#3f3b44';
      ctx.fillRect(0, 0, CELL, CELL);
      const slates = ['#524d57', '#46424c', '#5b555f', '#4b4750'];
      for (let r = 0; r < 8; r++) {
        const y = r * 16;
        const offset = r % 2 ? 8 : 0;
        for (let x = -16; x < CELL; x += 16) {
          ctx.fillStyle = slates[Math.floor(rand() * slates.length)]!;
          ctx.fillRect(x + offset + 0.5, y, 15, 14.5);
          ctx.fillStyle = 'rgba(18,16,22,0.48)';
          ctx.fillRect(x + offset + 0.5, y + 14.5, 15, 1.5);
        }
      }
    }

    ctx.restore();
  }

  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
