import {
  LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, ShaderMaterial, UnsignedByteType, Vector2, Vector4,
  WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HORIZON_FOG_UNIFORMS } from './horizon-fog';

/**
 * How one painted tile turns into relief. `height` picks what stands proud: `brick` reads redness, so mortar sits
 * back whether it is lighter or darker than the clay; `tone` reads brightness, so painted shadow lines become grooves.
 */
export interface TileRelief { height: 'brick' | 'tone'; depth: number; rough: number }

export interface SurfaceAtlas {
  map: Texture;
  columns: number;
  rows: number;
  /** One entry per tile, from the top left. */
  relief: readonly TileRelief[];
  /** The material reads the baked map from here: normal in RG, roughness in B, joint shading in A. */
  surface: { value: Texture | null };
}

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const ATLAS_FRAGMENT = (tiles: number) => `
  uniform sampler2D map;
  uniform vec2 grid, texel;
  uniform vec4 relief[${tiles}];
  varying vec2 vUv;
  float heightAt(vec2 cell, vec2 inside, vec4 tile) {
    vec3 c = sqrt(texture2D(map, (cell + fract(inside)) / grid).rgb);
    return tile.x > 0.5 ? clamp((c.r - 0.5 * (c.g + c.b)) * 3.4, 0.0, 1.0) : dot(c, vec3(0.30, 0.59, 0.11));
  }
  void main() {
    vec2 cell = floor(vUv * grid), inside = fract(vUv * grid), px = texel * grid;
    vec4 tile = relief[int((grid.y - 1.0 - cell.y) * grid.x + cell.x + 0.5)];
    float h = heightAt(cell, inside, tile);
    float l = heightAt(cell, inside - vec2(px.x, 0.0), tile), r = heightAt(cell, inside + vec2(px.x, 0.0), tile);
    float d = heightAt(cell, inside - vec2(0.0, px.y), tile), u = heightAt(cell, inside + vec2(0.0, px.y), tile);
    vec2 slope = clamp(vec2(l - r, d - u) * tile.y, -0.92, 0.92);
    float joint = clamp((max(max(l, r), max(d, u)) - h) * 1.7, 0.0, 0.55);
    gl_FragColor = vec4(slope * 0.5 + 0.5, clamp(tile.z + (0.5 - h) * 0.16 + joint * 0.2, 0.04, 1.0), 1.0 - joint);
  }`;

/** Tileable grain for paving and anything without its own texture: normal in RG, fine grain in B, broad stains in A. */
const GRAIN_FRAGMENT = `
  varying vec2 vUv;
  float hash(vec2 p, float period) {
    p = mod(p, period);
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 uv, float period) {
    vec2 p = uv * period, i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i, period), hash(i + vec2(1.0, 0.0), period), f.x),
               mix(hash(i + vec2(0.0, 1.0), period), hash(i + vec2(1.0), period), f.x), f.y);
  }
  float grain(vec2 uv) { return 0.42 * noise(uv, 64.0) + 0.38 * noise(uv + 0.31, 128.0) + 0.20 * noise(uv + 0.67, 23.0); }
  void main() {
    float e = 1.0 / 512.0;
    vec2 slope = vec2(grain(vUv - vec2(e, 0.0)) - grain(vUv + vec2(e, 0.0)),
                      grain(vUv - vec2(0.0, e)) - grain(vUv + vec2(0.0, e)));
    float stains = 0.5 * noise(vUv, 3.0) + 0.3 * noise(vUv + 0.4, 7.0) + 0.2 * noise(vUv + 0.8, 17.0);
    gl_FragColor = vec4(clamp(slope * 1.9, -0.95, 0.95) * 0.5 + 0.5, grain(vUv), stains);
  }`;

/**
 * Normal and roughness maps for the painted building tiles, derived on the GPU at boot. They always match the paint,
 * take about a millisecond and add nothing to the download.
 */
export function createSurfaceMaps(renderer: WebGLRenderer) {
  const targets: WebGLRenderTarget[] = [];
  const atlases: { atlas: SurfaceAtlas; target: WebGLRenderTarget }[] = [];
  let grain: WebGLRenderTarget | undefined;

  function createTarget(width: number, height: number, anisotropy: number) {
    const target = new WebGLRenderTarget(width, height, {
      format: RGBAFormat, type: UnsignedByteType, depthBuffer: false, generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy,
    });
    targets.push(target);
    return target;
  }
  function draw(target: WebGLRenderTarget, material: ShaderMaterial) {
    const previous = renderer.getRenderTarget(), quad = new FullScreenQuad(material);
    renderer.setRenderTarget(target);
    quad.render(renderer);
    renderer.setRenderTarget(previous);
    quad.dispose();
    material.dispose();
  }
  const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms'] = {}) =>
    new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

  function bakeAtlas({ map, columns, rows, relief }: SurfaceAtlas, target: WebGLRenderTarget) {
    draw(target, pass(ATLAS_FRAGMENT(relief.length), {
      map: { value: map }, grid: { value: new Vector2(columns, rows) },
      texel: { value: new Vector2(1 / target.width, 1 / target.height) },
      relief: { value: relief.map(tile => new Vector4(tile.height === 'brick' ? 1 : 0, tile.depth, tile.rough, 0)) },
    }));
  }
  function bakeGrain() {
    grain ??= createTarget(512, 512, 4);
    draw(grain, pass(GRAIN_FRAGMENT));
    HORIZON_FOG_UNIFORMS.uGrain.value = grain.texture;
  }
  bakeGrain();

  return {
    add(atlas: SurfaceAtlas) {
      const { width, height } = atlas.map.image as { width: number; height: number };
      const target = createTarget(width, height, atlas.map.anisotropy);
      bakeAtlas(atlas, target);
      atlas.surface.value = target.texture;
      atlases.push({ atlas, target });
    },
    /** A restored graphics context comes back with empty render targets. */
    rebake() {
      bakeGrain();
      for (const { atlas, target } of atlases) bakeAtlas(atlas, target);
    },
    dispose() {
      HORIZON_FOG_UNIFORMS.uGrain.value = null;
      for (const { atlas } of atlases) atlas.surface.value = null;
      for (const target of targets) target.dispose();
    },
  };
}
