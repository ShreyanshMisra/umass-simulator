import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshLambertMaterial, ShaderLib, UniformsUtils, Vector3, Vector4, type WebGLProgramParametersWithUniforms } from 'three';
import { ambientHarmonics, irradianceAt } from '../src/engine/environment';
import { updateFigureShadows, type Body, type FigureLimbs } from '../src/engine/figure-shadows';
import { HORIZON_FOG_UNIFORMS, patchHorizonFog, TIME_OF_DAY, type SurfaceOptions } from '../src/engine/horizon-fog';
import { profileFor } from '../src/engine/quality';
import { gradeFor, halton } from '../src/engine/render-pipeline';
import { CROWD_BODIES, FIGURE_LIMBS } from '../src/engine/surface-shading';
import { ATLAS_RELIEF, ATLAS_ROWS } from '../src/world/building-atlas';

const luma = (v: Vector3) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z;

test('sky light matches each time of day, warm by day and blue at night', () => {
  const up = new Vector3(0, 1, 0);
  for (const preset of Object.values(TIME_OF_DAY)) {
    const c = ambientHarmonics(preset);
    assert.ok(Math.abs(luma(irradianceAt(c, up)) - preset.ambient) < 0.02, 'flat ground gets the preset brightness');
    for (const n of [up, new Vector3(0, -1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1)]) {
      const light = irradianceAt(c, n);
      assert.ok(Math.min(light.x, light.y, light.z) > 0, 'no direction is black');
    }
  }
  const night = irradianceAt(ambientHarmonics(TIME_OF_DAY.night), up);
  assert.ok(night.z > night.x * 1.05);
  const towardsSun = irradianceAt(ambientHarmonics(TIME_OF_DAY.golden), new Vector3(...TIME_OF_DAY.golden.sunDir));
  assert.ok(towardsSun.x > towardsSun.z, 'the sunny side of the sky is warm');
});

test('camera offsets cover the pixel evenly and the grade keeps bloom for bright things', () => {
  const offsets = Array.from({ length: 16 }, (_, i) => halton(i + 1, 2));
  assert.equal(new Set(offsets).size, 16);
  assert.ok(Math.abs(offsets.reduce((a, b) => a + b) / 16 - 0.5) < 0.06);
  assert.ok(gradeFor(0).glowFrom > 2, 'a sunlit white wall does not glow by day');
  assert.ok(gradeFor(1).glowFrom < 1.2, 'lit windows do glow after dark');
});

test('phones on Low draw straight to the canvas and only High and up pay for the full stack', () => {
  assert.equal(profileFor('low', true).post, 0);
  assert.equal(profileFor('medium', true).post, 1);
  assert.equal(profileFor('high', false).post, 2);
  for (const preset of ['low', 'medium', 'high', 'extreme'] as const) for (const mobile of [true, false]) {
    const { renderScale } = profileFor(preset, mobile);
    assert.ok(renderScale > 0.6 && renderScale <= 1);
  }
});

test('the nearest people cast shadows, and an absent player casts none', () => {
  const crowd: Body[] = Array.from({ length: 20 }, (_, i) => [i * 4, 0, 0, 1.7]);
  updateFigureShadows(undefined, crowd.reverse(), new Vector3());
  const { uFigureA, uFigureB, uFigureBeam } = HORIZON_FOG_UNIFORMS;
  assert.equal(uFigureBeam.value.w, 0);
  assert.deepEqual(uFigureA.value.slice(FIGURE_LIMBS).map(v => v.x), Array.from({ length: CROWD_BODIES }, (_, i) => i * 4));
  assert.ok(uFigureB.value[FIGURE_LIMBS]!.y > 1.4);

  const limbs: FigureLimbs = {
    count: 1, axle: new Vector3(1, 0, 0), wheels: [],
    from: [new Vector4(0, 0, 0, 0.1)], to: [new Vector4(0, 2, 0, 0.1)],
  };
  updateFigureShadows(limbs, [], new Vector3());
  assert.ok(uFigureBeam.value.w >= 1.1 && uFigureBeam.value.y === 1);
  assert.equal(uFigureA.value[1]!.w, 0);
  assert.equal(uFigureA.value[FIGURE_LIMBS]!.w, 0);
  updateFigureShadows(undefined, [], new Vector3());
});

test('materials that differ only in roughness share a program, and only receivers pay for soft shadows', () => {
  const patch = (options: SurfaceOptions) => {
    const material = patchHorizonFog(new MeshLambertMaterial(), options);
    const shader = {
      vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader,
      uniforms: UniformsUtils.clone(ShaderLib.lambert.uniforms),
    } as unknown as WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, undefined as never);
    return { key: material.customProgramCacheKey(), shader };
  };
  const matte = patch({ rough: 0.9 }), shiny = patch({ rough: 0.2, metal: 1, grain: 1, snow: 'roof' }), floor = patch({ receiver: true });
  assert.equal(matte.key, shiny.key);
  assert.equal(matte.shader.fragmentShader, shiny.shader.fragmentShader);
  assert.notDeepEqual(matte.shader.uniforms.uSurface, shiny.shader.uniforms.uSurface);
  assert.notEqual(matte.key, floor.key);
  assert.doesNotMatch(matte.shader.fragmentShader, /#define RECEIVER/);
  assert.match(floor.shader.fragmentShader, /#define RECEIVER/);
  assert.doesNotMatch(floor.shader.fragmentShader, /#include <lights_fragment_(begin|maps|end)>/);
});

test('every painted facade row has a relief', () => assert.equal(ATLAS_RELIEF.length, ATLAS_ROWS));
