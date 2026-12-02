import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, Color, DataTexture, DirectionalLight, Fog,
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

/** Tileable 256x256 FBM cloud density texture (pure Uint8Array so it has zero DOM dependency). */
function createCloudTexture(): DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const fbm =
        0.54 * noise2D(u * 5, v * 5, 5) +
        0.28 * noise2D(u * 10, v * 10, 10) +
        0.18 * noise2D(u * 20, v * 20, 20);
      // Soft wispy coverage (~28% sky cover) that stays delicate and translucent.
      const density = Math.max(0, Math.min(1, (fbm - 0.56) / 0.28));
      const smooth = density * density * (3 - 2 * density);
      const val = Math.round(smooth * 255);
      const idx = (y * size + x) * 4;
      data[idx] = data[idx + 1] = data[idx + 2] = val;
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
      lowSky: { value: new Color('#b8d6f3') },
      zenith: { value: new Color('#5f94d4') },
      sunlight: { value: new Color('#fff3cb') },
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
        vec3 sky = mix(horizon, lowSky, smoothstep(0.0, 0.22, height));
        sky = mix(sky, zenith, smoothstep(0.08, 0.82, height));

        // Clear sunny aureole and shining solar disc.
        float angle = max(1.0 - dot(ray, toSun), 0.0);
        float glow = 0.44 * exp2(-22.0 * angle) + 0.85 * exp2(-360.0 * angle);
        sky = mix(sky, sunlight * 1.45, glow * smoothstep(0.0, 0.10, height));

        // Sparse sunlit wisps kept away from the sun so the sun shines unimpeded.
        vec2 cloudUv = ray.xz / (height + 0.22) * 0.14 + vec2(cloudTime * 0.0014, -cloudTime * 0.0005);
        float wisp = texture2D(clouds, cloudUv).r * 0.72 + texture2D(clouds, cloudUv * 1.9 + vec2(0.37, 0.19)).r * 0.28;
        float skyMask = smoothstep(0.06, 0.28, height) * smoothstep(0.04, 0.22, angle);
        vec3 cloudColor = mix(vec3(0.92, 0.95, 0.99), vec3(1.08, 0.99, 0.89), pow(max(dot(ray, toSun), 0.0), 2.0));
        sky = mix(sky, cloudColor, wisp * skyMask * 0.34);

        float edge = max(fwidth(angle), 0.000001);
        float disc = 1.0 - smoothstep(0.000028 - edge, 0.000028 + edge, angle);
        gl_FragColor = vec4(mix(sky, sunlight * 4.5, disc), 1.0);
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

  const fog = new Fog('#e7c8b6', 320, 4600);
  const { sky, cloudTime, cloudTexture } = createSky();
  const fill = new HemisphereLight('#d4e2ff', '#b29177', 1.42);
  const sun = new DirectionalLight('#ffd6a4', 3.45);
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

  scene.fog = fog;
  scene.add(sky, fill, sun, sun.target);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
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
