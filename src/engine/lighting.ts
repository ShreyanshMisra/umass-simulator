import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, Color, DirectionalLight, Fog,
  HemisphereLight, Mesh, PCFSoftShadowMap, ShaderMaterial, Vector3,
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

function createSky() {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    toneMapped: true,
    dithering: true,
    uniforms: {
      horizonCool: HORIZON_FOG_UNIFORMS.uFogHorizon,
      horizonSun: HORIZON_FOG_UNIFORMS.uFogHorizonSun,
      lowSky: { value: new Color('#c2d8ee') },
      zenith: { value: new Color('#719cd0') },
      sunlight: { value: new Color('#fff1c6') },
      toSun: { value: TO_SUN },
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
      varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        float height = max(ray.y, 0.0);
        float toward = pow(max(dot(normalize(ray.xz + vec2(1e-5)), normalize(toSun.xz)), 0.0), 4.0);
        vec3 horizon = mix(horizonCool, horizonSun, toward);
        vec3 sky = mix(horizon, lowSky, smoothstep(0.0, 0.20, height));
        sky = mix(sky, zenith, smoothstep(0.06, 0.85, height));

        // The aureole dies out at the horizon, where sky and fog share a color.
        float angle = max(1.0 - dot(ray, toSun), 0.0);
        float glow = 0.34 * exp2(-32.0 * angle) + 0.55 * exp2(-620.0 * angle);
        sky = mix(sky, sunlight * 1.15, glow * smoothstep(0.0, 0.12, height));
        float edge = max(fwidth(angle), 0.000001);
        float disc = 1.0 - smoothstep(0.000012 - edge, 0.000012 + edge, angle);
        gl_FragColor = vec4(mix(sky, sunlight * 1.4, disc), 1.0);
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
  return sky;
}

export function createAutumnLighting(renderer: WebGLRenderer, scene: Scene) {
  const previousFog = scene.fog;
  const previousToneMapping = renderer.toneMapping;
  const previousExposure = renderer.toneMappingExposure;
  const shadowMap = renderer.shadowMap;
  const previousShadows = { enabled: shadowMap.enabled, type: shadowMap.type };

  const fog = new Fog('#e7c8b6', 320, 4600);
  const sky = createSky();
  const fill = new HemisphereLight('#cbd5ff', '#aa8972', 1.35);
  const sun = new DirectionalLight('#ffd09a', 3.2);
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
  function update(focus: Vector3): void {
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
      sun.dispose();
      scene.fog = previousFog;
      renderer.toneMapping = previousToneMapping;
      renderer.toneMappingExposure = previousExposure;
      Object.assign(shadowMap, previousShadows);
    },
  };
}
