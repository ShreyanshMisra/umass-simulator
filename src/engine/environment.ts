import {
  Color, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoBlending, RepeatWrapping, ShaderMaterial, Vector3, WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HORIZON_FOG_UNIFORMS, type AtmospherePreset } from './horizon-fog';

/** Width of the captured sky. It has no hard edges, so this stays crisp in window glass. */
const WIDTH = 512;
/** Share of the sky the painted clouds cover, for the ambient light only. */
const CLOUD_COVER = 0.24;
const AUTUMN_GROUND = new Color('#94805f');

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Sunlit lawn seen from above: what the lower half of the environment reflects back up. */
export function groundRadiance(preset: AtmospherePreset, out = new Color()): Color {
  const sun = new Color(preset.sunTint).multiplyScalar(preset.sunBoost * 1.3);
  return out.copy(AUTUMN_GROUND).multiply(sun.add(new Color(preset.skyMid).multiplyScalar(0.35)));
}

/**
 * The gradient sky of `lighting.ts` in one direction, without the sun disc (the directional light is the disc).
 * The ambient light comes from this, so it always matches the sky on screen.
 */
export function skyRadiance(ray: Vector3, preset: AtmospherePreset, out = new Color()): Color {
  if (ray.y < 0) return groundRadiance(preset, out);
  const sun = new Vector3(...preset.sunDir).normalize();
  const flat = Math.hypot(ray.x, ray.z) || 1, sunFlat = Math.hypot(sun.x, sun.z);
  const facing = (ray.x * sun.x + ray.z * sun.z) / (flat * sunFlat);
  const sunColor = new Color(preset.sunTint).multiplyScalar(preset.sunBoost);
  out.set(preset.horizon).lerp(new Color(preset.horizonSun), Math.max(0, facing) ** 4)
    .lerp(new Color(preset.skyMid), smooth(0, 0.18, ray.y))
    .lerp(new Color(preset.skyTop), smooth(0.09, 0.78, ray.y));
  const angle = Math.max(0, 1 - ray.dot(sun));
  const glow = 0.52 * 2 ** (-13 * angle) * (1 - preset.night * 0.65) * smooth(0, 0.08, ray.y);
  out.lerp(sunColor.clone().multiplyScalar(1.45), glow);
  return out.lerp(sunColor, CLOUD_COVER * smooth(0.03, 0.2, ray.y) * (1 - 0.55 * preset.night));
}

/**
 * Nine spherical-harmonic coefficients of the sky's irradiance, folded so the shader evaluates a plain polynomial of
 * the normal. Scaled so that flat ground receives `preset.ambient`, and pulled part of the way to neutral: a clear
 * sky is far bluer than campus should look.
 */
export function ambientHarmonics(preset: AtmospherePreset, samples = 1024): Vector3[] {
  const sums = Array.from({ length: 9 }, () => new Vector3());
  const ray = new Vector3(), color = new Color();
  for (let i = 0; i < samples; i++) {
    const y = 1 - 2 * (i + 0.5) / samples, r = Math.sqrt(1 - y * y), phi = i * 2.399963229728653;
    ray.set(r * Math.cos(phi), y, r * Math.sin(phi));
    skyRadiance(ray, preset, color);
    const { x, z } = ray;
    // Basis constant squared x cosine lobe (1, 2/3, 1/4) x 4 pi / samples.
    [1, 2 * y, 2 * z, 2 * x, 3.75 * x * y, 3.75 * y * z, 0.3125 * (3 * z * z - 1), 3.75 * x * z, 0.9375 * (x * x - y * y)]
      .forEach((weight, k) => {
        const sum = sums[k]!, w = weight / samples;
        sum.x += color.r * w; sum.y += color.g * w; sum.z += color.b * w;
      });
  }
  const luma = (v: Vector3) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;
  const up = irradianceAt(sums, new Vector3(0, 1, 0));
  const scale = preset.ambient / Math.max(1e-4, luma(up));
  const grey = new Vector3();
  // Late October light: warm by day, still blue after dark.
  const warm = 1 - preset.night;
  for (const sum of sums) {
    const l = luma(sum);
    sum.lerp(grey.set(l * (1 + 0.06 * warm), l, l * (1 - 0.08 * warm)), 0.68).multiplyScalar(scale);
  }
  return sums;
}

/** The same polynomial as `umassIrradiance` in the shader. */
export function irradianceAt(c: readonly Vector3[], n: Vector3): Vector3 {
  const { x, y, z } = n;
  return c[0]!.clone().addScaledVector(c[1]!, y).addScaledVector(c[2]!, z).addScaledVector(c[3]!, x)
    .addScaledVector(c[4]!, x * y).addScaledVector(c[5]!, y * z).addScaledVector(c[6]!, 3 * z * z - 1)
    .addScaledVector(c[7]!, x * z).addScaledVector(c[8]!, x * x - y * y);
}

/**
 * Image-based lighting from the game's own sky. The sky is captured as an HDR panorama whose mipmaps blur it for rougher
 * surfaces, so glass, metal and water reflect the light that is really overhead, and there is no HDRI to download.
 */
export function createEnvironment(renderer: WebGLRenderer, sky: ShaderMaterial) {
  const material = new ShaderMaterial({
    dithering: true,
    // The live uniforms, so the capture follows the time of day.
    uniforms: { ...sky.uniforms, envCapture: { value: 1 }, direct: { value: 0 } },
    vertexShader: 'varying vec2 vPanorama; void main() { vPanorama = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: sky.fragmentShader
      .replace('varying vec3 vRay;', 'varying vec2 vPanorama;')
      .replace('vec3 ray = normalize(vRay);', `vec2 turn = (vPanorama - 0.5) * vec2(PI2, PI);
        vec3 ray = vec3(cos(turn.x) * cos(turn.y), sin(turn.y), sin(turn.x) * cos(turn.y));`),
    blending: NoBlending, depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  let target: WebGLRenderTarget | undefined;
  let enabled = false, stale = true;

  function release() {
    target?.dispose();
    target = undefined;
    HORIZON_FOG_UNIFORMS.uEnvMap.value = null;
    HORIZON_FOG_UNIFORMS.uEnvReady.value = 0;
  }
  function capture() {
    if (!enabled || !stale) return;
    stale = false;
    target ??= new WebGLRenderTarget(WIDTH, WIDTH / 2, {
      type: HalfFloatType, depthBuffer: false, generateMipmaps: true, wrapS: RepeatWrapping,
      minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
    });
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    quad.render(renderer);
    renderer.setRenderTarget(previous);
    HORIZON_FOG_UNIFORMS.uEnvMap.value = target.texture;
    HORIZON_FOG_UNIFORMS.uEnvReady.value = 1;
  }

  return {
    /** The time of day changed, or the graphics context was restored. */
    invalidate() { stale = true; },
    /** Redraw the capture if it is out of date. Call before drawing the scene. */
    capture,
    setEnabled(next: boolean) {
      if (next === enabled) return;
      enabled = next;
      stale = true;
      if (!next) release();
    },
    dispose() {
      release();
      quad.dispose();
      material.dispose();
    },
  };
}
