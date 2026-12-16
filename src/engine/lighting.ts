import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, DataTexture, DirectionalLight,
  HemisphereLight, LinearFilter, Mesh, PCFSoftShadowMap, RepeatWrapping, RGBAFormat, ShaderMaterial, Vector3,
  type Scene, type WebGLRenderer,
} from 'three';
import { applyAtmospherePreset, HORIZON_FOG_UNIFORMS, TIME_LABELS, TIME_ORDER, type TimeOfDay } from './horizon-fog';

const SHADOW_RADIUS = 96;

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

/** Tileable 512x512 painted cloud field storing density (R), billow lighting (G), and sparse starfield (B). */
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
      const density = Math.max(0, Math.min(1, (base - 0.48) / 0.25));
      const smooth = density * density * (3 - 2 * density);
      const shade = Math.max(0, Math.min(1, 0.45 + (detail - 0.5) * 0.9 + smooth * 0.35));

      let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      const star = ((h ^ (h >>> 16)) >>> 0) / 4294967295 > 0.9965 ? Math.round((0.55 + (h & 255) / 512) * 255) : 0;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(smooth * 255);
      data[idx + 1] = Math.round(shade * 255);
      data[idx + 2] = star;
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
      lowSky: HORIZON_FOG_UNIFORMS.uSkyMid,
      zenith: HORIZON_FOG_UNIFORMS.uSkyTop,
      sunlight: HORIZON_FOG_UNIFORMS.uSunTint,
      toSun: HORIZON_FOG_UNIFORMS.uSunDir,
      night: HORIZON_FOG_UNIFORMS.uNight,
      clouds: { value: cloudTexture },
      cloudTime,
    },
    vertexShader: `
      varying vec3 vRay;
      void main() {
        vRay = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      #include <common>
      #include <dithering_pars_fragment>
      uniform vec3 horizonCool, horizonSun, lowSky, zenith, sunlight, toSun;
      uniform float night, cloudTime;
      uniform sampler2D clouds;
      varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        float height = max(ray.y, 0.0);
        float toward = pow(max(dot(normalize(ray.xz + vec2(1e-5)), normalize(toSun.xz)), 0.0), 4.0);
        vec3 horizon = mix(horizonCool, horizonSun, toward);
        vec3 sky = mix(horizon, lowSky, smoothstep(0.0, 0.18, height));
        sky = mix(sky, zenith, smoothstep(0.09, 0.78, height));

        // Darker and deeper sky on the side away from the sun.
        float away = 0.5 - 0.5 * dot(normalize(ray.xz + 1e-4), normalize(toSun.xz + 1e-4));
        sky *= 1.0 - 0.12 * away * smoothstep(0.0, 0.5, height) * (1.0 - night * 0.5);

        // Starfield in clear upper sky at night (sampled from baked texture, no sin hash).
        if (night > 0.2) {
          float star = texture2D(clouds, ray.xz / (height + 0.55) * 0.45).b;
          sky += vec3(0.85, 0.90, 1.0) * smoothstep(0.45, 0.95, star) * smoothstep(0.18, 0.55, height) * smoothstep(0.2, 0.95, night) * 0.85;
        }

        // Sunny / sunset aureole around the solar or lunar disc.
        float angle = max(1.0 - dot(ray, toSun), 0.0);
        float glow = (0.52 * exp2(-13.0 * angle) + 1.15 * exp2(-160.0 * angle)) * (1.0 - night * 0.65);
        sky = mix(sky, sunlight * 1.45, glow * smoothstep(0.0, 0.08, height));

        // Painted cloud layers tinted in sky/sun palette (keeps cloud shadows blue/warm, never muddy grey).
        vec2 uv1 = ray.xz / (height + 0.24) * 0.20 + vec2(cloudTime * 0.0020, -cloudTime * 0.0007);
        vec2 uv2 = ray.xz / (height + 0.34) * 0.36 + vec2(cloudTime * 0.0012 + 0.41, cloudTime * 0.0004);
        vec2 c1 = texture2D(clouds, uv1).rg;
        vec2 c2 = texture2D(clouds, uv2).rg;
        float puff = clamp(c1.r * 0.78 + c2.r * 0.34 - 0.06, 0.0, 1.0);
        float billow = clamp(c1.g * 0.65 + c2.g * 0.35, 0.0, 1.0);
        float sunClear = smoothstep(0.03, 0.16, angle);
        float skyMask = smoothstep(0.03, 0.20, height) * sunClear;
        float sunRim = pow(max(dot(ray, toSun), 0.0), 3.0);
        vec3 cloudBase = mix(lowSky * 1.15 + vec3(0.08), horizonSun * 0.95, sunRim * 0.65);
        vec3 cloudLit = mix(sunlight * 1.05, horizonSun * 1.25, sunRim);
        vec3 cloudCol = mix(cloudBase, cloudLit, billow);
        sky = mix(sky, cloudCol, puff * skyMask * mix(0.84, 0.38, night));

        // Solar disc (warm bright in daytime, soft pale moon disc at night).
        float edge = max(fwidth(angle), 0.000001);
        float disc = 1.0 - smoothstep(0.00016 - edge, 0.00016 + edge, angle);
        vec3 discColor = mix(sunlight * 6.5, vec3(1.15, 1.22, 1.45), night);
        gl_FragColor = vec4(mix(sky, discColor, disc), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <dithering_fragment>
      }
    `,
  });
  const sky = new Mesh(new BoxGeometry(2, 2, 2), material);
  sky.name = 'October sky';
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  return { sky, cloudTime, cloudTexture };
}

export function createAutumnLighting(renderer: WebGLRenderer, scene: Scene, initialShadowSize = 2048) {
  const previousFog = scene.fog;
  const previousToneMapping = renderer.toneMapping;
  const previousExposure = renderer.toneMappingExposure;
  const shadowMap = renderer.shadowMap;
  const previousShadows = { enabled: shadowMap.enabled, type: shadowMap.type };

  const { sky, cloudTime, cloudTexture } = createSky();
  const fill = new HemisphereLight('#d8eaff', '#b49277', 1.0);
  const sun = new DirectionalLight('#ffdaab', 1.0);
  sun.name = 'Late afternoon sun';
  sun.castShadow = true;
  let shadowSize = initialShadowSize;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const camera = sun.shadow.camera;
  camera.left = camera.bottom = -SHADOW_RADIUS;
  camera.right = camera.top = SHADOW_RADIUS;
  camera.near = 1;
  camera.far = 720;
  camera.updateProjectionMatrix();
  sun.shadow.bias = initialShadowSize <= 1024 ? -0.00032 : -0.00018;
  sun.shadow.normalBias = initialShadowSize <= 1024 ? 0.075 : 0.055;
  sun.shadow.autoUpdate = false;

  scene.fog = null;
  scene.add(sky, fill, sun, sun.target);
  renderer.toneMapping = ACESFilmicToneMapping;
  shadowMap.enabled = true;
  shadowMap.type = PCFSoftShadowMap;

  let currentTime: TimeOfDay = 'golden';
  let shadowUpdates = 0;
  let refreshDistance = 5;
  let frameStride = 1;
  let strideTick = 0;
  const shadowRight = new Vector3();
  const shadowUp = new Vector3();
  const upVec = new Vector3(0, 1, 0);
  const lastFocus = new Vector3(Infinity, Infinity, Infinity);
  const currentFocus = new Vector3();

  function syncShadowBasis() {
    const sunDir = HORIZON_FOG_UNIFORMS.uSunDir.value;
    shadowRight.crossVectors(upVec, sunDir).normalize();
    shadowUp.crossVectors(sunDir, shadowRight);
  }

  function invalidateShadows(): void {
    shadowUpdates++;
    shadowMap.needsUpdate = true;
    sun.shadow.needsUpdate = true;
  }

  const lightOverride: { mcguirk?: boolean; garber?: boolean } = {};
  function syncStadiumLights() {
    const autoOn = currentTime !== 'golden';
    HORIZON_FOG_UNIFORMS.uStadiumLights.value.set(
      (lightOverride.mcguirk ?? autoOn) ? 1 : 0,
      (lightOverride.garber ?? autoOn) ? 1 : 0,
    );
  }
  function isStadiumLit(id: 'mcguirk' | 'garber'): boolean {
    return (lightOverride[id] ?? (currentTime !== 'golden'));
  }
  function toggleStadiumLights(id: 'mcguirk' | 'garber'): boolean {
    const next = !isStadiumLit(id);
    lightOverride[id] = next;
    syncStadiumLights();
    return next;
  }

  function setTimeOfDay(tod: TimeOfDay) {
    currentTime = tod;
    const preset = applyAtmospherePreset(tod);
    renderer.toneMappingExposure = preset.exposure;
    sun.color.set(preset.sunTint);
    fill.color.set(preset.skyMid);
    fill.groundColor.set(preset.bounce);
    syncStadiumLights();
    syncShadowBasis();
    lastFocus.set(Infinity, Infinity, Infinity);
    update(currentFocus, cloudTime.value, true);
  }

  function setShadowQuality(size: number, stride = 1, distance = 5) {
    refreshDistance = distance;
    frameStride = Math.max(1, stride);
    sun.shadow.bias = size <= 1024 ? -0.00032 : -0.00018;
    sun.shadow.normalBias = size <= 1024 ? 0.075 : 0.055;
    if (size === shadowSize) return;
    shadowSize = size;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    invalidateShadows();
  }

  function update(focus: Vector3, seconds = 0, forceShadow = false): void {
    cloudTime.value = seconds;
    currentFocus.copy(focus);
    if (!forceShadow && lastFocus.distanceToSquared(focus) < refreshDistance ** 2) return;
    if (!forceShadow && frameStride > 1 && strideTick++ % frameStride !== 0) return;
    lastFocus.copy(focus);

    const texel = (2 * SHADOW_RADIUS) / shadowSize;
    const right = focus.dot(shadowRight);
    const up = focus.dot(shadowUp);
    sun.target.position
      .copy(focus)
      .addScaledVector(shadowRight, Math.round(right / texel) * texel - right)
      .addScaledVector(shadowUp, Math.round(up / texel) * texel - up);
    HORIZON_FOG_UNIFORMS.uShadowCenter.value.copy(sun.target.position);
    sun.position.copy(sun.target.position).addScaledVector(HORIZON_FOG_UNIFORMS.uSunDir.value, 360);
    invalidateShadows();
  }

  setTimeOfDay('golden');

  return {
    update,
    invalidateShadows,
    setTimeOfDay,
    cycleTimeOfDay() {
      const next = TIME_ORDER[(TIME_ORDER.indexOf(currentTime) + 1) % TIME_ORDER.length]!;
      setTimeOfDay(next);
      return next;
    },
    get timeOfDay() { return currentTime; },
    get timeLabel() { return TIME_LABELS[currentTime]; },
    isStadiumLit,
    toggleStadiumLights,
    setShadowQuality,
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
