import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, ShaderLib, SRGBColorSpace, Texture, UniformsUtils, type WebGLProgramParametersWithUniforms } from 'three';
import { createGroundMaterial, ORTHO_GRADE, ORTHO_WEIGHT } from '../src/world/terrain-palette';

function compile(material: ReturnType<typeof createGroundMaterial>) {
  const shader = {
    vertexShader: ShaderLib.lambert.vertexShader,
    fragmentShader: ShaderLib.lambert.fragmentShader,
    uniforms: UniformsUtils.clone(ShaderLib.lambert.uniforms),
  } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, undefined as never);
  return shader;
}

test('campus ground samples the aerial in world XZ and blends it inside the roadmap range', () => {
  const material = createGroundMaterial({ xMin: -804.8, zMin: -1212, width: 1971, depth: 2835.5 });
  const shader = compile(material);
  assert.match(shader.fragmentShader, /texture2D\(uOrtho, orthoUv\)/);
  assert.match(shader.fragmentShader, /\(vGroundXZ - uOrthoOrigin\) \/ uOrthoSize/);
  assert.match(shader.fragmentShader, /gradeOrtho/);
  assert.match(shader.vertexShader, /vGroundXZ = position\.xz/);
  const uniforms = shader.uniforms as Record<string, { value: unknown }>;
  // Before the texture arrives the ground renders exactly as the procedural material.
  assert.equal(uniforms.uOrthoWeight!.value, 0);
  const texture = new Texture();
  material.setOrtho(texture);
  assert.equal(uniforms.uOrtho!.value, texture);
  assert.equal(uniforms.uOrthoWeight!.value, ORTHO_WEIGHT);
  assert.ok(ORTHO_WEIGHT >= 0.25 && ORTHO_WEIGHT <= 0.4);
  assert.deepEqual((uniforms.uOrthoSize!.value as { toArray(): number[] }).toArray(), [1971, 2835.5]);
  material.dispose(); texture.dispose();
});

test('the far terrain ring keeps the procedural shader and its own program', () => {
  const ring = createGroundMaterial(), campus = createGroundMaterial({ xMin: 0, zMin: 0, width: 1, depth: 1 });
  assert.doesNotMatch(compile(ring).fragmentShader, /uOrtho/);
  assert.match(compile(ring).fragmentShader, /grassNoise\(vGroundXZ/);
  assert.notEqual(ring.customProgramCacheKey(), campus.customProgramCacheKey());
});

test('the October grade stops are warm autumn ground tones, darkest to lightest', () => {
  const hsl = { h: 0, s: 0, l: 0 };
  let lightness = 0;
  for (const hex of [ORTHO_GRADE.russet, ORTHO_GRADE.olive, ORTHO_GRADE.ochre]) {
    new Color(hex).getHSL(hsl, SRGBColorSpace);
    assert.ok(hsl.h > 0.05 && hsl.h < 0.18, `${hex} sits between russet and olive-yellow`);
    assert.ok(hsl.l > lightness); lightness = hsl.l;
  }
  new Color(ORTHO_GRADE.pavement).getHSL(hsl, SRGBColorSpace);
  assert.ok(hsl.s < 0.2 && hsl.h < 0.15, 'pavement is a warm neutral');
});
