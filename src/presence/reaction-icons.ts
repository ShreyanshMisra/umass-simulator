import { CanvasTexture, NearestFilter, Sprite, SpriteMaterial, SRGBColorSpace, type Scene } from 'three';
import { REACTION_MS } from './protocol.js';

export type ReactionId = 'bell' | 'wave' | 'cheers';

// 12×12 pixel art. Key: . clear, k outline, y gold, w cream, m maroon, s skin, a amber, f foam.
const ART: Record<ReactionId, string[]> = {
  bell: [
    '.....kk.....',
    '....kyyk....',
    '...kyyyyk...',
    '...kywyyk...',
    '..kywyyyyk..',
    '..kywyyyyk..',
    '..kyyyyyyk..',
    '.kyyyyyyyyk.',
    'kyyyyyyyyyyk',
    'kkkkkkkkkkkk',
    '.....kk.....',
    '.....kk.....',
  ],
  wave: [
    '..k.k.k.....',
    '.ksksksk....',
    '.ksksksk.k..',
    '.ksksksk.sk.',
    '.kssssssksk.',
    '.ksssssssk..',
    '.kssssssk...',
    '..kssssk....',
    '..kssssk....',
    '..kmmmmk....',
    '..kmmmmk....',
    '..kkkkkk....',
  ],
  cheers: [
    '.ff......ff.',
    'kffk....kffk',
    'kaak....kaak',
    'kaakk..kkaak',
    'kaaky..ykaak',
    'kaakk..kkaak',
    'kaak....kaak',
    'kaak....kaak',
    'kkkk....kkkk',
    '............',
    '............',
    '............',
  ],
};
const COLORS: Record<string, string> = {
  k: '#2a1a12', y: '#e2b04a', w: '#f4ebd9', m: '#881c1c', s: '#e9b98f', a: '#d98a2b', f: '#f4ebd9',
};

function texture(id: ReactionId) {
  const px = 4, pad = 2, size = 12 * px + pad * 2 * px;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  // Beveled cream tile behind the icon keeps it readable against sky and grass.
  ctx.fillStyle = '#f4ebd9';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, size, px);
  ctx.fillRect(0, 0, px, size);
  ctx.fillStyle = '#5a4a3a';
  ctx.fillRect(0, size - px, size, px);
  ctx.fillRect(size - px, 0, px, size);
  ART[id].forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    ctx.fillStyle = COLORS[c]!;
    ctx.fillRect(pad * px + x * px, pad * px + y * px, px, px);
  }));
  const tex = new CanvasTexture(canvas);
  tex.magFilter = tex.minFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** Pooled billboard icons floated above avatars for 1.5 s. Only active icons are visible. */
export function createReactionIcons(scene: Scene, capacity: number) {
  const materials = new Map<ReactionId, SpriteMaterial>();
  const material = (id: ReactionId) => {
    let m = materials.get(id);
    if (!m) materials.set(id, m = new SpriteMaterial({ map: texture(id), depthWrite: false, transparent: true }));
    return m;
  };
  const pool: Sprite[] = [];
  let used = 0;
  return {
    begin() { used = 0; },
    /** age in ms since the reaction began. */
    add(id: ReactionId, x: number, y: number, z: number, age: number) {
      if (used >= capacity) return;
      let sprite = pool[used];
      if (!sprite) {
        sprite = new Sprite(material(id));
        sprite.renderOrder = 10;
        pool.push(sprite);
        scene.add(sprite);
      }
      used++;
      sprite.material = material(id);
      const t = Math.min(1, age / REACTION_MS);
      const pop = Math.min(1, age / 120);
      sprite.material.opacity = t > 0.8 ? (1 - t) / 0.2 : 1;
      sprite.scale.setScalar(0.55 * pop);
      sprite.position.set(x, y + 2.35 + t * 0.35, z);
      sprite.visible = true;
    },
    end() { for (let i = used; i < pool.length; i++) pool[i]!.visible = false; },
    dispose() {
      for (const s of pool) scene.remove(s);
      for (const m of materials.values()) { m.map?.dispose(); m.dispose(); }
    },
  };
}
