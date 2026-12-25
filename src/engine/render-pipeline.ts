import {
  AdditiveBlending, BufferGeometry, Camera, ClampToEdgeWrapping, DepthTexture, Float32BufferAttribute, HalfFloatType, LinearFilter,
  Matrix4, Mesh, NearestFilter, NoBlending, RGBAFormat, ShaderMaterial, UnsignedByteType, UnsignedIntType, Vector2, Vector3,
  Vector4, WebGLRenderTarget, type PerspectiveCamera, type Scene, type Texture, type TextureDataType, type WebGLRenderer,
} from 'three';
import { HORIZON_FOG_UNIFORMS } from './horizon-fog';
import type { PostTier } from './quality';

/** Sub-pixel camera offsets the temporal filter cycles through (Halton 2, 3). */
const JITTER = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5] as const);
/** Frames a view that stands still needs before it stops changing. */
export const STILL_FRAMES = JITTER.length;
const BLOOM_LEVELS = 4;
/** A camera that moves further than this in one frame has cut to somewhere else. */
const CUT_METRES = 4;

export function halton(index: number, base: number): number {
  let result = 0, fraction = 1;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    fraction /= base;
    result += fraction * (i % base);
  }
  return result;
}

/** Look of the finished picture for a time of day, between sunset (night = 0.58) and full night. */
export function gradeFor(night: number) {
  const dusk = Math.max(0, 1 - Math.abs(night - 0.58) / 0.42);
  return {
    bloom: 0.05 + 0.1 * night,
    /** Only what outshines this glows: the sun and its glints by day, but every lit window after dark. */
    glowFrom: 2.4 - 1.35 * night,
    shafts: (1 - 0.72 * Math.max(0, night - 0.58) / 0.42) * 0.055,
    vignette: 0.13 + 0.07 * night,
    saturation: 1.03 + 0.03 * dusk,
  };
}

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/**
 * Colours are filtered as c / (1 + brightest channel), so one blazing window cannot flicker across its neighbours.
 */
const COMMON = `
  #include <common>
  varying vec2 vUv;
  vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
  vec3 expand(vec3 c) { return c / max(1e-3, 1.0 - max(c.r, max(c.g, c.b))); }
  float noise(vec2 pixel, float frame) {
    return fract(52.9829189 * fract(dot(pixel + frame * 5.588238, vec2(0.06711056, 0.00583715))));
  }
`;

/** Half-resolution crevice shading (R) and short-range sun shadows (G) from the depth buffer. BA packs the depth. */
const OCCLUSION = `
  ${COMMON}
  uniform sampler2D depthMap;
  uniform vec2 clip, unproject, texel;
  uniform vec3 toSun;
  uniform float frame, focal;
  float viewDepth(vec2 uv) {
    float z = texture2D(depthMap, uv).r * 2.0 - 1.0;
    return clip.y / (z + clip.x);
  }
  vec3 at(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * unproject * d, -d); }
  void main() {
    float depth = viewDepth(vUv);
    if (depth > 160.0) { gl_FragColor = vec4(1.0); return; }
    vec3 p = at(vUv, depth);
    vec2 dx = vec2(texel.x, 0.0), dy = vec2(0.0, texel.y);
    float l = viewDepth(vUv - dx), r = viewDepth(vUv + dx), d = viewDepth(vUv - dy), u = viewDepth(vUv + dy);
    // Take each slope from the nearer side, so silhouettes keep the normal of the surface they belong to.
    vec3 sx = abs(l - depth) < abs(r - depth) ? p - at(vUv - dx, l) : at(vUv + dx, r) - p;
    vec3 sy = abs(d - depth) < abs(u - depth) ? p - at(vUv - dy, d) : at(vUv + dy, u) - p;
    vec3 n = normalize(cross(sx, sy));
    float seed = noise(gl_FragCoord.xy, frame);
    float reach = min(0.6 * focal / depth, 0.07), angle = seed * 6.2831853, sum = 0.0;
    float metres = reach * depth / focal, bias = 0.055 + depth * 0.003;
    for (int i = 0; i < 8; i++) {
      float t = (float(i) + 0.5) / 8.0;
      vec2 uv = vUv + vec2(cos(angle), sin(angle)) * vec2(texel.x / texel.y, 1.0) * reach * t;
      angle += 2.3999632;
      vec3 v = at(uv, viewDepth(uv)) - p;
      float vv = dot(v, v), f = max(metres * metres - vv, 0.0) / (metres * metres);
      sum += f * f * max((dot(v, n) - bias) / sqrt(vv + 1e-4), 0.0);
    }
    float ao = clamp(1.0 - sum * 0.21, 0.0, 1.0);

    // Walk a few centimetres to half a metre towards the sun: the shadow under a bench leg or a kerb.
    float lit = 1.0;
    if (dot(n, toSun) > 0.03 && depth < 42.0) {
      float span = 0.16 + depth * 0.022;
      vec3 start = p + n * (0.006 + depth * 0.0016);
      for (int i = 0; i < 7; i++) {
        vec3 q = start + toSun * span * (float(i) + seed) / 7.0;
        vec2 uv = q.xy / (-q.z * unproject) * 0.5 + 0.5;
        float gap = -q.z - viewDepth(uv);
        if (gap > 0.02 + depth * 0.0016 && gap < span * 0.75) { lit = 0.0; break; }
      }
      lit = mix(lit, 1.0, smoothstep(24.0, 42.0, depth));
    }
    float packedDepth = depth / 160.0 * 255.0;
    gl_FragColor = vec4(mix(ao, 1.0, smoothstep(70.0, 160.0, depth)), lit, floor(packedDepth) / 255.0, fract(packedDepth));
  }`;

const OCCLUSION_BLUR = `
  ${COMMON}
  uniform sampler2D source;
  uniform vec2 texel;
  float depthOf(vec4 s) { return (s.b * 255.0 + s.a) / 255.0; }
  void main() {
    vec4 centre = texture2D(source, vUv);
    float depth = depthOf(centre), total = 0.0;
    vec2 sum = vec2(0.0);
    for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
      vec4 s = texture2D(source, vUv + (vec2(float(x), float(y)) - 0.5) * texel);
      float w = max(0.0, 1.0 - abs(depthOf(s) - depth) / (0.0006 + depth * 0.05)) + 1e-4;
      sum += s.rg * w;
      total += w;
    }
    gl_FragColor = vec4(sum / total, centre.ba);
  }`;

/**
 * Temporal anti-aliasing and upsampling. Each frame is drawn slightly shifted and below full size; this gathers the
 * samples that land near every finished pixel and carries the rest over from the previous picture.
 */
const TEMPORAL = `
  ${COMMON}
  uniform sampler2D scene, depthMap, history, occlusion;
  uniform mat4 reproject;
  uniform vec2 renderSize, outputSize, jitter;
  uniform float blend, occlude, fresh, settled;
  vec3 toYCoCg(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * (c.r - c.b), -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
  vec3 fromYCoCg(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
  vec4 past(vec2 uv) {
    #ifdef SHARP_HISTORY
      // Catmull-Rom in five bilinear taps. Plain bilinear would blur the picture a little more every frame.
      vec2 p = uv * outputSize, c = floor(p - 0.5) + 0.5, f = p - c;
      vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
      vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
      vec2 a = (c - 1.0) / outputSize, b = (c + w2 / w12) / outputSize, d = (c + 2.0) / outputSize;
      vec4 mid = texture2D(history, b);
      vec4 sum = texture2D(history, vec2(b.x, a.y)) * w12.x * w0.y + texture2D(history, vec2(a.x, b.y)) * w0.x * w12.y
        + mid * w12.x * w12.y + texture2D(history, vec2(d.x, b.y)) * w3.x * w12.y + texture2D(history, vec2(b.x, d.y)) * w12.x * w3.y;
      return vec4(max(sum.rgb / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.0), mid.a);
    #else
      return texture2D(history, uv);
    #endif
  }
  void main() {
    vec2 at = vUv * renderSize;
    ivec2 base = ivec2(at), edge = ivec2(renderSize) - 1;
    vec3 sum = vec3(0.0), mean = vec3(0.0), square = vec3(0.0);
    float total = 0.0, best = 0.0, nearest = 1.0, count = 0.0, carried = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      #ifndef SHARP_HISTORY
        if (x != 0 && y != 0) continue;
      #endif
      ivec2 cell = clamp(base + ivec2(x, y), ivec2(0), edge);
      vec4 texel = texelFetch(scene, cell, 0);
      vec3 c = toYCoCg(squash(max(texel.rgb, 0.0)));
      vec2 away = (vec2(base + ivec2(x, y)) + 0.5 - jitter - at) * SHARPNESS;
      float w = exp(-dot(away, away));
      sum += c * w; total += w; best = max(best, w);
      mean += c; square += c * c; count += 1.0;
      // The nearest surface decides the movement, so edges travel with the object in front.
      float z = x == 0 || y == 0 ? texelFetch(depthMap, cell, 0).r : 1.0;
      if (z < nearest) { nearest = z; carried = texel.a < 0.0 ? 1.0 : 0.0; }
    }
    vec3 current = sum / max(total, 1e-4);
    mean /= count;
    vec3 spread = sqrt(max(square / count - mean * mean, 0.0)) * 1.15;
    float shade = 1.0;
    #ifdef OCCLUSION
      vec2 o = texture2D(occlusion, vUv).rg;
      float bright = smoothstep(0.55, 0.85, current.x);
      shade = mix(o.r, 1.0, bright * 0.7) * mix(1.0, mix(0.60, 1.0, o.g), occlude);
    #endif
    vec4 before = reproject * vec4(vUv * 2.0 - 1.0, nearest * 2.0 - 1.0, 1.0);
    vec2 uv = carried > 0.5 ? vUv : before.xy / before.w * 0.5 + 0.5;
    vec3 result = current * shade;
    if (fresh < 0.5 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
      vec3 old = toYCoCg(past(uv).rgb);
      vec3 offset = old - mean * shade;
      vec3 unit = abs(offset) / max(spread * mix(shade, 1.0, 0.3), vec3(2e-3));
      float outside = max(unit.x, max(unit.y, unit.z));
      if (blend < 0.999 && settled < 0.5 && outside > 1.0) old = mean * shade + offset / outside;
      float speed = length((uv - vUv) * outputSize);
      float weight = settled > 0.5 ? blend : mix(blend, 0.16, clamp(speed * 0.05, 0.0, 1.0)) * mix(0.35, 1.0, clamp(best, 0.0, 1.0));
      result = mix(old, result, weight);
    }
    gl_FragColor = vec4(max(fromYCoCg(result), 0.0), carried);
  }`;

const BLOOM_DOWN = `
  ${COMMON}
  uniform sampler2D source;
  uniform vec2 texel;
  uniform float first, glowFrom;
  vec3 tap(vec2 offset) {
    vec3 c = texture2D(source, vUv + offset * texel).rgb;
    if (first < 0.5) return c;
    c = min(expand(c), vec3(24.0));
    float peak = max(c.r, max(c.g, c.b)), knee = clamp(peak - glowFrom + 0.35, 0.0, 0.7);
    return c * max(knee * knee / 1.4, peak - glowFrom) / max(peak, 1e-3);
  }
  void main() {
    vec3 c = tap(vec2(0.0)) * 4.0 + tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0));
    gl_FragColor = vec4(c * 0.125, 1.0);
  }`;

const BLOOM_UP = `
  ${COMMON}
  uniform sampler2D source;
  uniform vec2 texel;
  uniform float weight;
  void main() {
    vec3 c = texture2D(source, vUv + texel * vec2(-0.5, -0.5)).rgb + texture2D(source, vUv + texel * vec2(0.5, 0.5)).rgb
      + texture2D(source, vUv + texel * vec2(0.5, -0.5)).rgb + texture2D(source, vUv + texel * vec2(-0.5, 0.5)).rgb;
    c += (texture2D(source, vUv + texel * vec2(-1.0, 0.0)).rgb + texture2D(source, vUv + texel * vec2(1.0, 0.0)).rgb
      + texture2D(source, vUv + texel * vec2(0.0, -1.0)).rgb + texture2D(source, vUv + texel * vec2(0.0, 1.0)).rgb) * 0.5;
    gl_FragColor = vec4(c / 6.0 * weight, 1.0);
  }`;

/** Quarter-resolution light shafts: how much open sky lies between each pixel and the sun. */
const SHAFTS = `
  ${COMMON}
  uniform sampler2D depthMap;
  uniform vec2 sunAt;
  uniform float frame, aspect;
  void main() {
    vec2 toward = sunAt - vUv;
    float span = min(1.0, 0.62 / max(length(toward * vec2(aspect, 1.0)), 1e-3));
    float seed = noise(gl_FragCoord.xy, frame), light = 0.0, total = 0.0;
    for (int i = 0; i < 14; i++) {
      float t = (float(i) + seed) / 14.0;
      vec2 uv = vUv + toward * span * t;
      float w = 1.0 - 0.6 * t;
      vec2 near = (uv - sunAt) * vec2(aspect, 1.0);
      light += step(0.99999, texture2D(depthMap, clamp(uv, 0.0, 1.0)).r) * w * exp(-dot(near, near) * 7.0);
      total += w;
    }
    gl_FragColor = vec4(vec3(light / total), 1.0);
  }`;

const COMPOSITE = `
  ${COMMON}
  uniform sampler2D picture, depthMap, bloom, shafts;
  uniform mat4 reproject;
  uniform vec2 texel;
  uniform vec3 shaftColor;
  uniform float bloomAmount, shutter, vignette, saturation, aspect, frame, sharpen;
  void main() {
    vec4 centre = texture2D(picture, vUv);
    vec3 around = texture2D(picture, vUv + vec2(texel.x, 0.0)).rgb + texture2D(picture, vUv - vec2(texel.x, 0.0)).rgb
      + texture2D(picture, vUv + vec2(0.0, texel.y)).rgb + texture2D(picture, vUv - vec2(0.0, texel.y)).rgb;
    vec3 detail = centre.rgb - around * 0.25;
    vec3 color = clamp(centre.rgb + clamp(detail * sharpen, -0.045, 0.045), 0.0, 0.99);
    #ifdef MOTION_BLUR
      if (shutter > 0.0 && centre.a < 0.5) {
        vec4 before = reproject * vec4(vUv * 2.0 - 1.0, texture2D(depthMap, vUv).r * 2.0 - 1.0, 1.0);
        vec2 velocity = (vUv - (before.xy / before.w * 0.5 + 0.5)) * shutter;
        float size = length(velocity * vec2(aspect, 1.0));
        velocity *= min(1.0, 0.016 / max(size, 1e-5));
        if (length(velocity / texel) > 1.0) {
          float seed = noise(gl_FragCoord.xy, frame) - 0.5, total = 1.0;
          for (int i = 0; i < 6; i++) {
            vec4 s = texture2D(picture, vUv + velocity * ((float(i) + 0.5 + seed) / 6.0 - 0.5));
            // The camera carries the player along, so they stay sharp and do not smear into the view.
            float w = 1.0 - step(0.5, s.a);
            color += s.rgb * w;
            total += w;
          }
          color /= total;
        }
      }
    #endif
    color = expand(color);
    color += texture2D(bloom, vUv).rgb * bloomAmount;
    #ifdef LIGHT_SHAFTS
      // Four taps smooth out the noise of a quarter-size pass.
      vec2 step2 = texel * 3.0;
      if (shaftColor.g > 0.0) color += shaftColor * 0.25 * (texture2D(shafts, vUv + step2).r + texture2D(shafts, vUv - step2).r
        + texture2D(shafts, vUv + step2 * vec2(1.0, -1.0)).r + texture2D(shafts, vUv - step2 * vec2(1.0, -1.0)).r);
    #endif
    vec2 off = (vUv - 0.5) * vec2(mix(1.0, aspect, 0.5), 1.0);
    color *= 1.0 - vignette * smoothstep(0.12, 0.95, dot(off, off) * 2.0);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    float grey = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor.rgb = clamp(mix(vec3(grey), gl_FragColor.rgb, saturation), 0.0, 1.0);
    #include <colorspace_fragment>
    // Half a step of noise hides banding in the night sky.
    gl_FragColor.rgb += (noise(gl_FragCoord.xy, 0.0) - 0.5) / 255.0;
  }`;

/** Whether this GPU can draw HDR colour. Without it the game draws straight to the canvas, as phones on Low do. */
export function supportsHdr(renderer: WebGLRenderer): boolean {
  return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
}

export interface PipelineSettings { tier: PostTier; scale: number }

/**
 * Draws a frame: the scene into an HDR buffer, then occlusion, temporal anti-aliasing, bloom, light shafts, motion blur
 * and tone mapping. The finished picture is on the canvas, so postcards and the drunk filter work on it unchanged.
 */
export function createRenderPipeline(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
  const hdr = supportsHdr(renderer);
  const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let settings: PipelineSettings = { tier: 0, scale: 1 };

  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
  triangle.setAttribute('uv', new Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  const quad = new Mesh(triangle);
  quad.frustumCulled = false;
  const flat = new Camera();
  const pass = (fragmentShader: string, uniforms: ShaderMaterial['uniforms'], defines: Record<string, string> = {}, toneMapped = false) =>
    new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, defines, toneMapped, blending: NoBlending, depthTest: false, depthWrite: false });

  const reproject = { value: new Matrix4() }, depthMap = { value: null as Texture | null }, frame = { value: 0 }, aspect = { value: 1 };
  const occlusionPass = pass(OCCLUSION, {
    depthMap, frame, clip: { value: new Vector2() }, unproject: { value: new Vector2() }, texel: { value: new Vector2() },
    toSun: { value: new Vector3() }, focal: { value: 1 },
  });
  const blurPass = pass(OCCLUSION_BLUR, { source: { value: null }, texel: { value: new Vector2() } });
  const temporal = {
    scene: { value: null as Texture | null }, depthMap, history: { value: null as Texture | null }, occlusion: { value: null as Texture | null },
    reproject, renderSize: { value: new Vector2() }, outputSize: { value: new Vector2() }, jitter: { value: new Vector2() },
    blend: { value: 1 }, occlude: { value: 0 }, fresh: { value: 1 }, settled: { value: 0 },
  };
  const temporalPass = pass(TEMPORAL, temporal, { SHARPNESS: '1.0' });
  const downPass = pass(BLOOM_DOWN, { source: { value: null }, texel: { value: new Vector2() }, first: { value: 0 }, glowFrom: { value: 1 } });
  const upPass = pass(BLOOM_UP, { source: { value: null }, texel: { value: new Vector2() }, weight: { value: 1 } });
  upPass.blending = AdditiveBlending;
  upPass.premultipliedAlpha = true;
  upPass.transparent = true;
  const shaftPass = pass(SHAFTS, { depthMap, frame, aspect, sunAt: { value: new Vector2() } });
  const composite = {
    picture: { value: null as Texture | null }, depthMap, bloom: { value: null as Texture | null }, shafts: { value: null as Texture | null },
    reproject, texel: { value: new Vector2() }, shaftColor: { value: new Vector3() }, bloomAmount: { value: 0 }, shutter: { value: 0 },
    vignette: { value: 0 }, saturation: { value: 1 }, aspect, frame, sharpen: { value: 0.3 },
  };
  const compositePass = pass(COMPOSITE, composite, {}, true);
  const materials = [occlusionPass, blurPass, temporalPass, downPass, upPass, shaftPass, compositePass];

  let sceneTarget: WebGLRenderTarget | undefined;
  let history: [WebGLRenderTarget, WebGLRenderTarget] | undefined;
  let occlusionTargets: [WebGLRenderTarget, WebGLRenderTarget] | undefined;
  let shaftTarget: WebGLRenderTarget | undefined;
  let bloomTargets: WebGLRenderTarget[] = [];

  const size = new Vector2(), unjittered = new Matrix4(), viewProjection = new Matrix4(), previous = new Matrix4();
  const lastPosition = new Vector3(Infinity, Infinity, Infinity), toSun = new Vector3(), clipSun = new Vector4();
  let tick = 0, lastDraw = 0, fresh = true;

  function createTarget(width: number, height: number, type: TextureDataType = HalfFloatType, filter: typeof LinearFilter | typeof NearestFilter = LinearFilter) {
    return new WebGLRenderTarget(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)), {
      format: RGBAFormat, type, minFilter: filter, magFilter: filter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    });
  }
  function release() {
    sceneTarget?.depthTexture?.dispose();
    for (const target of [sceneTarget, shaftTarget, ...history ?? [], ...occlusionTargets ?? [], ...bloomTargets]) target?.dispose();
    sceneTarget = shaftTarget = history = occlusionTargets = undefined;
    bloomTargets = [];
    fresh = true;
  }
  /** Match every buffer to the canvas and the chosen tier. */
  function allocate() {
    renderer.getDrawingBufferSize(size);
    const { x: width, y: height } = size;
    if (history?.[0].width === width && history[0].height === height) return;
    release();
    // Pixels on a dense display are too small to miss a few, so the world can be drawn smaller there.
    const scale = settings.scale < 1 && renderer.getPixelRatio() > 1.3 ? settings.scale - 0.17 : settings.scale;
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    sceneTarget = createTarget(w, h, HalfFloatType, NearestFilter);
    sceneTarget.texture.name = 'HDR scene';
    sceneTarget.depthBuffer = true;
    sceneTarget.depthTexture = new DepthTexture(w, h, UnsignedIntType);
    depthMap.value = sceneTarget.depthTexture;
    history = [createTarget(width, height), createTarget(width, height)];
    const full = settings.tier === 2;
    if (full) {
      occlusionTargets = [createTarget(w / 2, h / 2, UnsignedByteType), createTarget(w / 2, h / 2, UnsignedByteType)];
      shaftTarget = createTarget(width / 4, height / 4, UnsignedByteType);
    }
    for (let i = 0, by = 4; i < BLOOM_LEVELS; i++, by *= 2) bloomTargets.push(createTarget(width / by, height / by));

    temporal.renderSize.value.set(w, h);
    temporal.outputSize.value.copy(size);
    composite.texel.value.set(1 / width, 1 / height);
    aspect.value = width / height;
    // Below full size the samples sit further apart, so each finished pixel trusts only the closest ones.
    temporalPass.defines = {
      SHARPNESS: (0.9 / scale).toFixed(3), ...(full && { OCCLUSION: '', SHARP_HISTORY: '' }),
    };
    compositePass.defines = full ? { LIGHT_SHAFTS: '', ...(!reducedMotion && { MOTION_BLUR: '' }) } : {};
    temporalPass.needsUpdate = compositePass.needsUpdate = true;
    composite.sharpen.value = scale < 1 ? 0.55 : 0.32;
  }
  function draw(material: ShaderMaterial, target: WebGLRenderTarget | null) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, flat);
  }

  function drawOcclusion() {
    const [raw, smooth] = occlusionTargets!;
    const u = occlusionPass.uniforms, { near, far } = camera, e = unjittered.elements;
    u.clip!.value.set(-(far + near) / (far - near), -2 * far * near / (far - near));
    u.unproject!.value.set(1 / e[0]!, 1 / e[5]!);
    u.texel!.value.set(1 / raw.width, 1 / raw.height);
    u.focal!.value = e[5]! * 0.5;
    u.toSun!.value.copy(HORIZON_FOG_UNIFORMS.uSunDir.value).transformDirection(camera.matrixWorldInverse);
    draw(occlusionPass, raw);
    blurPass.uniforms.source!.value = raw.texture;
    blurPass.uniforms.texel!.value.set(1 / raw.width, 1 / raw.height);
    draw(blurPass, smooth);
    temporal.occlusion.value = smooth.texture;
  }
  function drawBloom(source: Texture) {
    let from = source, width = size.x, height = size.y;
    bloomTargets.forEach((target, i) => {
      downPass.uniforms.source!.value = from;
      // The first step shrinks by four, so its samples reach twice as far.
      const reach = i === 0 ? 2 : 1;
      downPass.uniforms.texel!.value.set(reach / width, reach / height);
      downPass.uniforms.first!.value = i === 0 ? 1 : 0;
      draw(downPass, target);
      from = target.texture;
      width = target.width;
      height = target.height;
    });
    for (let i = bloomTargets.length - 1; i > 0; i--) {
      const small = bloomTargets[i]!;
      upPass.uniforms.source!.value = small.texture;
      upPass.uniforms.texel!.value.set(1 / small.width, 1 / small.height);
      upPass.uniforms.weight!.value = 0.85;
      draw(upPass, bloomTargets[i - 1]!);
    }
    composite.bloom.value = bloomTargets[0]!.texture;
  }
  function drawShafts(amount: number) {
    const sun = HORIZON_FOG_UNIFORMS.uSunDir.value;
    toSun.copy(camera.position).addScaledVector(sun, 5000);
    clipSun.set(toSun.x, toSun.y, toSun.z, 1).applyMatrix4(viewProjection);
    const x = clipSun.x / clipSun.w * 0.5 + 0.5, y = clipSun.y / clipSun.w * 0.5 + 0.5;
    const outside = Math.max(-x, x - 1, -y, y - 1, 0);
    const strength = clipSun.w > 0 ? amount * Math.max(0, 1 - outside / 0.35) : 0;
    const { r, g, b } = HORIZON_FOG_UNIFORMS.uSunTint.value;
    composite.shaftColor.value.set(r, g, b).multiplyScalar(strength);
    composite.shafts.value = shaftTarget!.texture;
    if (!strength) return;
    shaftPass.uniforms.sunAt!.value.set(x, y);
    draw(shaftPass, shaftTarget!);
  }

  /**
   * Draw one frame. `still` counts the frames of a view that stands still, such as behind the menu: from the second on
   * they average into one clean picture instead of following movement. It is 0 in play.
   */
  function render(still = 0) {
    if (!settings.tier) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    allocate();
    const now = performance.now(), dt = Math.min(100, Math.max(4, now - lastDraw));
    lastDraw = now;
    camera.updateMatrixWorld();
    unjittered.copy(camera.projectionMatrix);
    viewProjection.multiplyMatrices(unjittered, camera.matrixWorldInverse);
    if (lastPosition.distanceTo(camera.position) > CUT_METRES) fresh = true;
    lastPosition.copy(camera.position);
    if (fresh) previous.copy(viewProjection);
    reproject.value.copy(viewProjection).invert().premultiply(previous);

    tick = (tick + 1) % JITTER.length;
    const [jx, jy] = JITTER[tick]!, { x: w, y: h } = temporal.renderSize.value;
    camera.projectionMatrix.elements[8]! += 2 * jx / w;
    camera.projectionMatrix.elements[9]! += 2 * jy / h;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    HORIZON_FOG_UNIFORMS.uFrameNoise.value = frame.value = tick;

    const { autoClear } = renderer;
    renderer.setRenderTarget(sceneTarget!);
    try {
      renderer.render(scene, camera);
    } finally {
      camera.projectionMatrix.copy(unjittered);
      camera.projectionMatrixInverse.copy(unjittered).invert();
    }
    // Count the passes below on top of the scene's own draw calls.
    const { autoReset } = renderer.info;
    renderer.info.autoReset = renderer.autoClear = false;
    try {
      if (occlusionTargets) drawOcclusion();
      const [into, from] = history!;
      temporal.scene.value = sceneTarget!.texture;
      temporal.history.value = from.texture;
      // Adding to projection[8] slides the picture by minus the offset, in render pixels.
      temporal.jitter.value.set(-jx, -jy);
      temporal.fresh.value = fresh ? 1 : 0;
      temporal.settled.value = still > 1 ? 1 : 0;
      temporal.blend.value = still > 1 ? 1 / Math.min(still, STILL_FRAMES) : 0.1;
      temporal.occlude.value = 1 - 0.6 * HORIZON_FOG_UNIFORMS.uNight.value;
      draw(temporalPass, into);
      history = [from, into];

      const grade = gradeFor(HORIZON_FOG_UNIFORMS.uNight.value);
      downPass.uniforms.glowFrom!.value = grade.glowFrom;
      drawBloom(into.texture);
      if (shaftTarget) drawShafts(grade.shafts);
      composite.picture.value = into.texture;
      composite.bloomAmount.value = grade.bloom;
      composite.vignette.value = grade.vignette;
      composite.saturation.value = grade.saturation;
      composite.shutter.value = still || fresh ? 0 : 0.42 * 16.7 / dt;
      draw(compositePass, null);
    } finally {
      renderer.info.autoReset = autoReset;
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(null);
    }
    previous.copy(viewProjection);
    fresh = false;
  }

  return {
    render,
    get active() { return settings.tier > 0; },
    configure(next: PipelineSettings) {
      const tier = hdr ? next.tier : 0;
      if (tier === settings.tier && next.scale === settings.scale) return;
      settings = { tier, scale: next.scale };
      HORIZON_FOG_UNIFORMS.uDirect.value = tier ? 0 : 1;
      HORIZON_FOG_UNIFORMS.uFrameNoise.value = 0;
      release();
    },
    /** Forget the previous picture after a cut the camera's own movement does not give away. */
    reset() { fresh = true; },
    /** The browser gave a lost graphics context back, with every buffer empty. */
    restore: release,
    /** Issue every shader compile now, for the buffers they will really draw into. */
    compile() {
      if (!settings.tier) { renderer.compile(scene, camera); return; }
      allocate();
      renderer.setRenderTarget(sceneTarget!);
      try {
        renderer.compile(scene, camera);
        for (const material of materials) {
          if (material === compositePass) renderer.setRenderTarget(null);
          quad.material = material;
          renderer.compile(quad, flat);
        }
      } finally { renderer.setRenderTarget(null); }
    },
    dispose() {
      release();
      triangle.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
