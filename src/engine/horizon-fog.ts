import { Color, Vector3, Vector4, type Material } from 'three';

// Shared late-October sun bearing (west-southwest, ~15° elevation).
export const TO_SUN = new Vector3(-0.812, 0.259, 0.523).normalize();

/**
 * Shared sky-horizon uniforms (used by the sky dome and Campus Pond reflection fallback).
 * World fog is disabled for a crisp, sunny October sky.
 */
export const HORIZON_FOG_UNIFORMS = {
  uSunDir: { value: TO_SUN },
  uFogHorizon: { value: new Color('#9ac4ea') },
  uFogHorizonSun: { value: new Color('#f6d7bc') },
  uFogParams: { value: new Vector4(0, 0, 1 / 44, 0) },
  uFogDesat: { value: 0 },
};

export const HORIZON_FOG_GLSL = `
  uniform vec3 uSunDir, uFogHorizon, uFogHorizonSun;
  varying vec3 vFogWorldPos;
  vec3 horizonFogColor(vec3 dir) {
    vec2 hDir = normalize(dir.xz + vec2(1e-5));
    vec2 sDir = normalize(uSunDir.xz);
    float toward = pow(max(dot(hDir, sDir), 0.0), 4.0);
    return mix(uFogHorizon, uFogHorizonSun, toward);
  }
  vec3 applyHorizonFog(vec3 col, vec3 _worldPos) {
    return col;
  }
`;

/** Fog is disabled for clear sunny visibility; returns material unmodified. */
export function patchHorizonFog<T extends Material>(material: T): T {
  return material;
}
