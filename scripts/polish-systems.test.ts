import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshLambertMaterial, ShaderLib, UniformsUtils, type WebGLProgramParametersWithUniforms } from 'three';
import { applyAtmospherePreset, HORIZON_FOG_UNIFORMS, patchHorizonFog } from '../src/engine/horizon-fog';
import { computeEffectiveDpr, createQualityScaler, profileFor } from '../src/engine/quality';
import { createBuildings } from '../src/world/buildings';
import type { BuildingFootprint } from '../src/world/geodata';

test('atmosphere presets drive shared uniforms and patch shared shading + horizon fog onto lambert shaders', () => {
  const golden = applyAtmospherePreset('golden');
  assert.equal(golden.night, 0);
  assert.equal(HORIZON_FOG_UNIFORMS.uNight.value, 0);

  applyAtmospherePreset('sunset');
  assert.ok(HORIZON_FOG_UNIFORMS.uNight.value > 0.4 && HORIZON_FOG_UNIFORMS.uNight.value < 0.8);

  applyAtmospherePreset('night');
  assert.equal(HORIZON_FOG_UNIFORMS.uNight.value, 1);

  HORIZON_FOG_UNIFORMS.uSnow.value = 1;
  for (const preset of ['golden', 'sunset', 'night'] as const) {
    applyAtmospherePreset(preset);
    assert.equal(HORIZON_FOG_UNIFORMS.uSnow.value, 1);
  }
  HORIZON_FOG_UNIFORMS.uSnow.value = 0;
  applyAtmospherePreset('golden');

  const mat = patchHorizonFog(new MeshLambertMaterial({ color: '#881c1c' }));
  const shader = {
    vertexShader: ShaderLib.lambert.vertexShader,
    fragmentShader: ShaderLib.lambert.fragmentShader,
    uniforms: UniformsUtils.clone(ShaderLib.lambert.uniforms),
  } as unknown as WebGLProgramParametersWithUniforms;
  mat.onBeforeCompile(shader, undefined as never);
  assert.match(shader.fragmentShader, /shadeSurface\(/);
  assert.match(shader.fragmentShader, /applyHorizonFog\(/);
  assert.ok('uSunTint' in shader.uniforms && 'uFogHorizon' in shader.uniforms);
  assert.equal(shader.uniforms.uSnow, HORIZON_FOG_UNIFORMS.uSnow);
  mat.dispose();
});

test('quality presets cap pixels/shadows safely and auto scaler steps down on slow frames', () => {
  const lowMob = profileFor('low', true);
  assert.equal(lowMob.shadowSize, 1024);
  assert.equal(lowMob.reflections, false);

  const highMob = profileFor('high', true);
  assert.ok(highMob.shadowSize <= 2048, 'mobile never allocates a 4096 shadow map');
  assert.ok(computeEffectiveDpr(1280, 720, 2, 1_000_000, 1) <= 1.05);

  let applied = 0;
  const scaler = createQualityScaler(() => { applied++; }, 'auto');
  scaler.setMode('auto');
  assert.equal(scaler.resScale, 1);
  // Feed 45 slow 28ms frames -> should reduce resScale automatically.
  for (let i = 0; i < 45; i++) scaler.recordFrame(28);
  assert.ok(scaler.resScale < 1, `expected auto scaler to step down resScale, got ${scaler.resScale}`);
  assert.ok(applied >= 2);
  scaler.dispose();
});

test('Extreme adds surface detail and stays selected on slow frames', () => {
  const high = profileFor('high', false);
  const extreme = profileFor('extreme', false);
  assert.ok(extreme.surfaceDetail > high.surfaceDetail);
  assert.ok(extreme.detailScale > high.detailScale);
  assert.equal(extreme.shadowSize, 2048);
  assert.equal(profileFor('extreme', true).shadowSize, high.shadowSize);
  const scaler = createQualityScaler(() => {}, 'extreme');
  for (let i = 0; i < 90; i++) scaler.recordFrame(38);
  assert.equal(scaler.mode, 'extreme');
  assert.equal(scaler.profile.preset, 'extreme');
  assert.equal(scaler.resScale, 1);
  scaler.dispose();
});

test('buildings chunk spatially so whole districts can be frustum culled', (t) => {
  Object.defineProperty(globalThis, 'document', {
    value: {
      createElement() {
        return {
          width: 0,
          height: 0,
          getContext() {
            const noop = () => {};
            return {
              save: noop, restore: noop, translate: noop, fillRect: noop,
              createLinearGradient: () => ({ addColorStop: noop }),
            };
          },
        };
      },
    },
    configurable: true,
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'document'));

  const buildings: BuildingFootprint[] = [
    { id: 'a', archetype: 'generic_campus', height: 10, polygon: [[[0, 0], [10, 0], [10, 10], [0, 10]]] },
    { id: 'b', archetype: 'generic_campus', height: 10, polygon: [[[700, 0], [710, 0], [710, 10], [700, 10]]] },
  ];
  const system = createBuildings(buildings, () => 0);
  try {
    assert.equal(system.group.children.length, 2, 'buildings 700 m apart should land in distinct chunks');
  } finally {
    system.dispose();
  }
});

test('auto recovers slowly at 60 Hz and avoids reacting to alternating windows', () => {
  const scaler = createQualityScaler(() => {}, 'auto');
  const feed = (ms: number, n = 45) => { for (let i = 0; i < n; i++) scaler.recordFrame(ms); };
  feed(27);
  const reduced = scaler.resScale;
  for (let i = 0; i < 4; i++) { feed(16.67); feed(18); }
  assert.equal(scaler.resScale, reduced);
  feed(16.67, 180);
  assert.ok(scaler.resScale > reduced);
  for (const tier of ['low', 'medium', 'high', 'extreme'] as const) {
    for (const mobile of [false, true]) {
      const profile = profileFor(tier, mobile);
      assert.ok(profile.maxDpr <= 1.5 && profile.shadowSize <= 2048);
    }
  }
});
