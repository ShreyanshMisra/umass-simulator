import type { TileRelief } from '../engine/surface-maps';
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

/**
 * Eighteen 128 px rows (128 x 2304 total) in one shared building atlas.
 * Each facade cell represents one window bay and one floor.
 *
 * Rows:
 *  0: Classic New England Red Brick + tight vertical sash windows (Central, Northeast, O-Hill, historic)
 *  1: Southwest Tower Brick (muted terracotta/red-brown brick + concrete piers & spandrel slabs)
 *  2: Lederle / Brutalist White Precast (pale off-white ribbed waffle + recessed shadow windows)
 *  3: Downtown Amherst Brick Storefront (dark storefront glass + brick pier divisions + cornice)
 *  4: New England Clapboard / Painted House Siding
 *  5: Utility / Small Outbuilding
 *  6: Dark Asphalt / Flat Roof
 *  7: Concrete Plinth / Cornice / Mechanical Trim
 *  8: Modern Academic Glass + Red Brick (ISB, Worcester, CHC, Rec Center, Studio Arts)
 *  9: Sylvan Red-Brown Brick (plain dark brick + one small punched window per bay)
 * 10: Warm Limestone / Buff Masonry Academic (Tobin, Machmer, Goessmann, Morrill I/III)
 * 11: Dark Curtain-Wall Glass & Charcoal Metal (LSL, ILC, modern wings)
 * 12: Copper / Weathered Timber Modern Panel (Olver Design, Isenberg Hub)
 * 13: Muted Red-Brown Brick w/ Concrete Spandrels & Divided Bays (Southwest low-rises)
 * 14: Standing-Seam Metal Roof (light silver-grey)
 * 15: Pitched Slate / Dark Shingle Roof (dorm & Georgian roofs)
 * 16: Plain Mid-Century Brick + wide aluminum windows (Morrill II & IV, Bartlett, Eng Lab II, UHS)
 * 17: Pale Brick + wide divided windows (Gorman)
 */

const CELL = 128;
export const ATLAS_ROWS = 18;

const brick: TileRelief = { height: 'brick', depth: 0.5, rough: 0.86 };
const plain = (rough: number, depth = 0.9): TileRelief => ({ height: 'tone', depth, rough });
/** How each row stands out in relief, and how rough it is. */
export const ATLAS_RELIEF: readonly TileRelief[] = [
  brick, brick, plain(0.8), brick, plain(0.6, 1.4), plain(0.8), plain(0.95), plain(0.86), brick, brick,
  plain(0.82, 1.2), plain(0.38), plain(0.44, 0.8), brick, plain(0.36), plain(0.7, 1.4), brick, plain(0.8, 1.2),
];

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
      ctx.fillRect(x + offset + 0.5, y + 0.5, brickW - 1, courseH - 1);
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
  canvas.height = CELL * ATLAS_ROWS;
  const ctx = canvas.getContext('2d')!;
  const rand = rng(1863);

  for (let row = 0; row < ATLAS_ROWS; row++) {
    ctx.save();
    ctx.translate(0, row * CELL);

    if (row === 0) {
      // 0: Classic New England Red Brick + tighter vertical multi-pane sash windows & subtle cornice
      drawBrickCourses(ctx, '#736057', ['#7e4d42', '#73453a', '#865549', '#693c33', '#78483d'], 16 / 3, 16, rand);
      ctx.fillStyle = '#c9c0b2';
      ctx.fillRect(0, 0, CELL, 6);
      ctx.fillStyle = '#d8d0c3';
      ctx.fillRect(32, 20, 64, 5);
      ctx.fillRect(30, 96, 68, 6);
      drawGlass(ctx, 36, 25, 56, 71, '#6f828d', '#2b343a', '#eae4d8', '#e2dcd0');
      // Extra 6-over-6 horizontal pane bars for tighter historic sash rhythm
      ctx.fillStyle = '#e2dcd0';
      ctx.fillRect(36, 48, 56, 2);
      ctx.fillRect(36, 73, 56, 2);
    } else if (row === 1) {
      // 1: Southwest Tower Brick (warm muted red-brown brick + exposed precast piers & spandrels + narrow vertical paired bays)
      drawBrickCourses(ctx, '#775b50', ['#925849', '#854d3f', '#9a6050', '#7d4739'], 16 / 3, 16, rand);
      // Exposed precast concrete edge piers and horizontal floor spandrels
      ctx.fillStyle = '#c7c0b3';
      ctx.fillRect(0, 0, 12, CELL);
      ctx.fillRect(116, 0, 12, CELL);
      ctx.fillStyle = '#d4cdc0';
      ctx.fillRect(0, 0, CELL, 15);
      ctx.fillRect(0, 113, CELL, 15);
      ctx.fillStyle = '#5c5249';
      ctx.fillRect(0, 15, CELL, 3);
      ctx.fillStyle = '#e0d9cc';
      ctx.fillRect(0, 111, CELL, 2);
      // Narrower divided vertical residential window bays separated by solid brick center pier
      drawGlass(ctx, 25, 25, 24, 72, '#536470', '#1d242a', '#2e2a28');
      drawGlass(ctx, 79, 25, 24, 72, '#536470', '#1d242a', '#2e2a28');
      ctx.fillStyle = '#403b38';
      ctx.fillRect(25, 58, 24, 3);
      ctx.fillRect(79, 58, 24, 3);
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
      // 3: Downtown Amherst Brick Storefront (dark storefront glass + brick pier divisions + cornice)
      drawBrickCourses(ctx, '#73584b', ['#8b4a3b', '#7e4133', '#955343', '#733a2d'], 16 / 3, 16, rand);
      // Subtle stone cornice and dark signage frieze
      ctx.fillStyle = '#cfc7b9';
      ctx.fillRect(0, 0, CELL, 6);
      ctx.fillStyle = '#38302b';
      ctx.fillRect(0, 6, CELL, 18);
      ctx.fillStyle = '#251f1c';
      ctx.fillRect(0, 22, CELL, 3);
      // Two dark storefront display bays separated by a central brick/stone pier
      drawGlass(ctx, 14, 30, 44, 88, '#465661', '#1b2228', '#2c2724', '#3b3531');
      drawGlass(ctx, 70, 30, 44, 88, '#465661', '#1b2228', '#2c2724', '#3b3531');
      // Subtle warm interior display band near sill
      ctx.fillStyle = 'rgba(210,165,105,0.18)';
      ctx.fillRect(16, 86, 40, 28);
      ctx.fillRect(72, 86, 40, 28);
      ctx.fillStyle = '#4e463f';
      ctx.fillRect(0, 118, CELL, 10);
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
      drawBrickCourses(ctx, '#876d60', ['#9d503e', '#924837', '#a85947', '#864031'], 16 / 3, 16, rand);
      ctx.fillStyle = '#cfc8b8';
      ctx.fillRect(0, 0, CELL, 12);
      ctx.fillRect(0, 114, CELL, 14);
      ctx.fillStyle = '#a8a193';
      ctx.fillRect(0, 12, CELL, 2);
      drawGlass(ctx, 18, 18, 92, 90, '#7e99a8', '#31424d', '#3a4046', '#454c54');
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(22, 22, 36, 34);
    } else if (row === 9) {
      // 9: Sylvan. Plain dark brick with one small, deep-set window per bay.
      drawBrickCourses(ctx, '#5a4941', ['#755249', '#694940', '#7e5b51', '#604239'], 16 / 3, 16, rand);
      ctx.fillStyle = '#3a2c26';
      ctx.fillRect(40, 30, 48, 8);
      drawGlass(ctx, 45, 38, 38, 46, '#55646d', '#1b2227', '#2f2b28');
      ctx.fillStyle = '#2f2b28';
      ctx.fillRect(45, 66, 38, 3);
      ctx.fillStyle = '#a2968a';
      ctx.fillRect(38, 87, 52, 5);
    } else if (row === 10) {
      // 10: Warm Limestone / Buff Masonry Academic (Tobin, Machmer, Goessmann, Morrill I/III)
      ctx.fillStyle = '#cbbda2';
      ctx.fillRect(0, 0, CELL, CELL);
      for (let y = 0; y < CELL; y += 16) {
        ctx.fillStyle = 'rgba(70,60,45,0.12)';
        ctx.fillRect(0, y, CELL, 1.5);
        for (let x = (y % 32 ? 16 : 0); x < CELL; x += 32) ctx.fillRect(x, y, 1.5, 16);
      }
      // Subtle horizontal spandrel & vertical bay pilasters
      ctx.fillStyle = '#dcd3be';
      ctx.fillRect(0, 0, CELL, 12);
      ctx.fillRect(0, 114, CELL, 14);
      ctx.fillStyle = '#b4a68b';
      ctx.fillRect(0, 12, CELL, 2);
      drawGlass(ctx, 22, 20, 34, 86, '#5c6e79', '#222a30', '#443f38');
      drawGlass(ctx, 72, 20, 34, 86, '#5c6e79', '#222a30', '#443f38');
      ctx.fillStyle = '#4e4840';
      ctx.fillRect(22, 54, 34, 2.5);
      ctx.fillRect(72, 54, 34, 2.5);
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
      // 13: Muted Red-Brown Brick Lowrise w/ Strong Concrete Spandrels & Narrow Vertical Bays
      drawBrickCourses(ctx, '#72594f', ['#8a5346', '#7c483c', '#915a4d', '#734237'], 16 / 3, 16, rand);
      ctx.fillStyle = '#d2cbc0';
      ctx.fillRect(0, 0, CELL, 15);
      ctx.fillRect(0, 104, CELL, 24);
      ctx.fillStyle = '#5a5149';
      ctx.fillRect(0, 15, CELL, 3);
      ctx.fillRect(0, 102, CELL, 2);
      // Exposed precast vertical pier strips + narrower vertical residential window bays
      ctx.fillStyle = '#bfb7aa';
      ctx.fillRect(0, 18, 9, 84);
      ctx.fillRect(119, 18, 9, 84);
      drawGlass(ctx, 23, 25, 25, 68, '#536470', '#1e262c', '#38332f');
      drawGlass(ctx, 80, 25, 25, 68, '#536470', '#1e262c', '#38332f');
      ctx.fillStyle = '#3b3632';
      ctx.fillRect(23, 56, 25, 3);
      ctx.fillRect(80, 56, 25, 3);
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
    } else if (row === 16) {
      // 16: Plain mid-century brick with a wide aluminum window in each bay
      drawBrickCourses(ctx, '#68534a', ['#784c42', '#6e443a', '#80544a', '#653d34'], 16 / 3, 16, rand);
      drawGlass(ctx, 20, 34, 88, 44, '#75868f', '#2a343b', '#d3d0c8');
      ctx.fillStyle = '#c4c1b9';
      ctx.fillRect(48, 34, 2.5, 44);
      ctx.fillRect(78, 34, 2.5, 44);
      ctx.fillRect(20, 64, 88, 2.5);
      ctx.fillStyle = '#b9b0a2';
      ctx.fillRect(15, 81, 98, 4);
    } else if (row === 17) {
      // 17: Pale painted brick with wide divided windows
      drawBrickCourses(ctx, '#c3b8a7', ['#d8cebf', '#d1c6b6', '#dfd6c8', '#cabfae'], 16 / 3, 16, rand);
      drawGlass(ctx, 30, 32, 68, 52, '#71828c', '#2b353c', '#8f8b83', '#a5a199');
      ctx.fillStyle = '#b5aa99';
      ctx.fillRect(25, 87, 78, 5);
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
