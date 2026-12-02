import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, Color, DataTexture, DirectionalLight,
  HemisphereLight, LinearFilter, Mesh, PCFSoftShadowMap, RepeatWrapping, RGBAFormat, ShaderMaterial, Vector3,
  type Scene, type WebGLRenderer,
} from 'three';
import { HORIZON_FOG_UNIFORMS, TO_SUN } from './horizon-fog';

// Local axes are east (+x) and south (+z). The light and its visible disc share
// this west-southwest bearing, about 15 degrees above the horizon.
const SHADOW_SIZE = 2048;
const SHADOW_RADIUS = 96;
const SHADOW_TEXEL = 2 * SHADOW_RADIUS / SHADOW_SIZE;
const SHADOW_REFRESH_DISTANCE = 5;
const SHADOW_RIGHT = new Vector3().crossVectors(new Vector3(0, 1, 0), TO_SUN).normalize();
const SHADOW_UP = new Vector3().crossVectors(TO_SUN, SHADOW_RIGHT);

function noise2D(x: number, y: number, period: number): number {
  const hash = (ix: number, iy: number) => {
    const px = ((ix % period) + period) % period;
    const py = ((iy % period) + period) % period;
    let h = Math.imul(px, 374761393) ^ Math.imul(py, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const tx = fx * fx * (3 - 2 * fx), ty = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0) * (1 - tx) + hash(x0 + 1, y0) * tx;
  const b = hash(x0, y0 + 1) * (1 - tx) + hash(x0 + 1, y0 + 1) * tx;
  return a * (1 - ty) + b * ty;
}

/** Tileable 512x512 FBM cloud field storing density (R) and billow shade (G). */
function createCloudTexture(): DataTexture {
  const size = 512;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const base =
        0.50 * noise2D(u * 4, v * 4, 4) +
        0.26 * noise2D(u * 8, v * 8, 8) +
        0.15 * noise2D(u * 16, v * 16, 16) +
        0.09 * noise2D(u * 32, v * 32, 32);
      const detail =
        0.60 * noise2D(u * 12 + 0.3, v * 12 + 0.7, 12) +
        0.40 * noise2D(u * 24, v * 24, 24);
      // Distinct fair-weather cumulus clusters with soft wispy borders.
      const density = Math.max(0, Math.min(1, (base - 0.50) / 0.25));
      const smooth = density * density * (3 - 2 * density);
      const shade = Math.max(0, Math.min(1, 0.45 + (detail - 0.5) * 0.9 + smooth * 0.35));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(smooth * 255);
      data[idx + 1] = Math.round(shade * 255);
      data[idx + 2] = 255;
      data[idx + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function createSky() {
  const cloudTexture = createCloudTexture();
  const cloudTime = { value: 0 };
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    toneMapped: true,
    dithering: true,
    uniforms: {
      horizonCool: HORIZON_FOG_UNIFORMS.uFogHorizon,
      horizonSun: HORIZON_FOG_UNIFORMS.uFogHorizonSun,
      lowSky: { value: new Color('#6eb0ec') },
      zenith: { value: new Color('#1f5ab8') },
      sunlight: { value: new Color('#fff4cc') },
      toSun: { value: TO_SUN },
      clouds: { value: cloudTexture },
      cloudTime,
    },
    vertexShader: `
      varying vec3 vRay;
      void main() {
        vRay = position;
        // Ignore camera translation. The sky stays at infinite distance.
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      #include <common>
      #include <dithering_pars_fragment>
      uniform vec3 horizonCool, horizonSun, lowSky, zenith, sunlight, toSun;
      uniform sampler2D clouds;
      uniform float cloudTime;
      varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        float height = max(ray.y, 0.0);
        float toward = pow(max(dot(normalize(ray.xz + vec2(1e-5)), normalize(toSun.xz)), 0.0), 4.0);
        vec3 horizon = mix(horizonCool, horizonSun, toward);
        vec3 sky = mix(horizon, lowSky, smoothstep(0.0, 0.16, height));
        sky = mix(sky, zenith, smoothstep(0.08, 0.72, height));

        // Clear sunny aureole around the western sun.
        float angle = max(1.0 - dot(ray, toSun), 0.0);
        float glow = 0.56 * exp2(-13.0 * angle) + 1.15 * exp2(-160.0 * angle);
        sky = mix(sky, sunlight * 1.55, glow * smoothstep(0.0, 0.08, height));

        // Crisp, sculpted fair-weather cumulus banks that stay clear of the sun disc.
        vec2 uv1 = ray.xz / (height + 0.24) * 0.20 + vec2(cloudTime * 0.0020, -cloudTime * 0.0007);
        vec2 uv2 = ray.xz / (height + 0.34) * 0.36 + vec2(cloudTime * 0.0012 + 0.41, cloudTime * 0.0004);
        vec2 c1 = texture2D(clouds, uv1).rg;
        vec2 c2 = texture2D(clouds, uv2).rg;
        float puff = clamp(c1.r * 0.78 + c2.r * 0.34 - 0.08, 0.0, 1.0);
        float billow = clamp(c1.g * 0.65 + c2.g * 0.35, 0.0, 1.0);
        float sunClear = smoothstep(0.04, 0.18, angle);
        float skyMask = smoothstep(0.04, 0.19, height) * sunClear;
        float sunRim = pow(max(dot(ray, toSun), 0.0), 3.0);
        vec3 cloudShadow = mix(vec3(0.68, 0.79, 0.94), vec3(0.96, 0.88, 0.82), sunRim);
        vec3 cloudLit = mix(vec3(1.10, 1.12, 1.16), vec3(1.38, 1.24, 1.05), sunRim);
        vec3 cloudCol = mix(cloudShadow, cloudLit, billow);
        sky = mix(sky, cloudCol, puff * skyMask * 0.86);

        // Bright unmistakable afternoon solar disc shining clearly through.
        float edge = max(fwidth(angle), 0.000001);
        float disc = 1.0 - smoothstep(0.00015 - edge, 0.00015 + edge, angle);
        gl_FragColor = vec4(mix(sky, sunlight * 8.5, disc), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <dithering_fragment>
      }
    `,
  });
  const sky = new Mesh(new BoxGeometry(2, 2, 2), material);
  sky.name = 'October sky';
  sky.frustumCulled = false;
  sky.renderOrder = 1000; // Opaque ground can reject covered sky pixels.
  return { sky, cloudTime, cloudTexture };
}

export function createAutumnLighting(renderer: WebGLRenderer, scene: Scene) {
  const previousFog = scene.fog;
  const previousToneMapping = renderer.toneMapping;
  const previousExposure = renderer.toneMappingExposure;
  const shadowMap = renderer.shadowMap;
  const previousShadows = { enabled: shadowMap.enabled, type: shadowMap.type };

  const { sky, cloudTime, cloudTexture } = createSky();
  const fill = new HemisphereLight('#d8eaff', '#b49277', 1.48);
  const sun = new DirectionalLight('#ffdaab', 3.6);
  sun.name = 'Late afternoon sun';
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
  const camera = sun.shadow.camera;
  camera.left = camera.bottom = -SHADOW_RADIUS;
  camera.right = camera.top = SHADOW_RADIUS;
  camera.near = 1;
  camera.far = 720;
  camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00012;
  sun.shadow.normalBias = 0.04;
  sun.shadow.autoUpdate = false;

  scene.fog = null;
  scene.add(sky, fill, sun, sun.target);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  shadowMap.enabled = true;
  shadowMap.type = PCFSoftShadowMap;

  let shadowUpdates = 0;
  function invalidateShadows(): void {
    shadowUpdates++;
    shadowMap.needsUpdate = true;
    sun.shadow.needsUpdate = true;
  }

  const lastFocus = new Vector3(Infinity, Infinity, Infinity);
  function update(focus: Vector3, seconds = 0): void {
    cloudTime.value = seconds;
    if (lastFocus.distanceToSquared(focus) < SHADOW_REFRESH_DISTANCE ** 2) return;
    lastFocus.copy(focus);

    // Snap both axes of the light's image plane, including the effect of hills.
    // Moving the target and lamp together keeps sunlight direction constant.
    const right = focus.dot(SHADOW_RIGHT);
    const up = focus.dot(SHADOW_UP);
    sun.target.position.copy(focus)
      .addScaledVector(SHADOW_RIGHT, Math.round(right / SHADOW_TEXEL) * SHADOW_TEXEL - right)
      .addScaledVector(SHADOW_UP, Math.round(up / SHADOW_TEXEL) * SHADOW_TEXEL - up);
    sun.position.copy(sun.target.position).addScaledVector(TO_SUN, 360);
    invalidateShadows();
  }
  update(new Vector3());

  return {
    update,
    invalidateShadows,
    get shadowUpdates() { return shadowUpdates; },
    dispose(): void {
      scene.remove(sky, fill, sun, sun.target);
      sky.geometry.dispose();
      sky.material.dispose();
      cloudTexture.dispose();
      sun.dispose();
      scene.fog = previousFog;
      renderer.toneMapping = previousToneMapping;
      renderer.toneMappingExposure = previousExposure;
      Object.assign(shadowMap, previousShadows);
    },
  };
}
