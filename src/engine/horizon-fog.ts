import { Color, Vector3, Vector4, type Material } from 'three';

// Shared late-October sun bearing (west-southwest, ~15° elevation).
export const TO_SUN = new Vector3(-0.812, 0.259, 0.523).normalize();

/**
 * Shared directional horizon fog uniforms (adapted from campus-simulator/references/look.md).
 * Kept in one object so sky and every fogged material match horizon colour in every direction.
 */
export const HORIZON_FOG_UNIFORMS = {
  uSunDir: { value: TO_SUN },
  uFogHorizon: { value: new Color('#c5d7ea') },
  uFogHorizonSun: { value: new Color('#f6dcc5') },
  // x: distance density, y: height density, z: height falloff (1/m), w: max fog
  uFogParams: { value: new Vector4(0.00010, 0.000022, 1 / 44, 0.68) },
  uFogDesat: { value: 0.08 },
};

export const HORIZON_FOG_GLSL = `
  uniform vec3 uSunDir, uFogHorizon, uFogHorizonSun;
  uniform vec4 uFogParams;
  uniform float uFogDesat;
  varying vec3 vFogWorldPos;
  vec3 horizonFogColor(vec3 dir) {
    vec2 hDir = normalize(dir.xz + vec2(1e-5));
    vec2 sDir = normalize(uSunDir.xz);
    float toward = pow(max(dot(hDir, sDir), 0.0), 4.0);
    return mix(uFogHorizon, uFogHorizonSun, toward);
  }
  vec3 applyHorizonFog(vec3 col, vec3 worldPos) {
    vec3 v = worldPos - cameraPosition;
    float d = length(v);
    float dFog = max(d - 160.0, 0.0);
    if (dFog <= 0.0) return col;
    float fd = 1.0 - exp(-uFogParams.x * dFog);
    float k = uFogParams.z;
    float dy = v.y;
    float hInt = abs(dy) > 0.01
      ? (exp(-k * max(cameraPosition.y, -20.0)) - exp(-k * max(worldPos.y, -20.0))) / (k * dy) * dFog
      : exp(-k * max(cameraPosition.y, -20.0)) * dFog;
    float fh = 1.0 - exp(-uFogParams.y * max(hInt, 0.0));
    float f = min(1.0 - (1.0 - fd) * (1.0 - fh), uFogParams.w);
    vec3 grey = vec3(dot(col, vec3(0.299, 0.587, 0.114)));
    col = mix(col, grey, uFogDesat * f);
    return mix(col, horizonFogColor(v / d), f);
  }
`;

/** Inject directional + height horizon fog into any Three.js standard/Lambert material, chaining existing hooks. */
export function patchHorizonFog<T extends Material>(material: T): T {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.call(material, shader, renderer);
    Object.assign(shader.uniforms, HORIZON_FOG_UNIFORMS);
    shader.vertexShader =
      'varying vec3 vFogWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 fogWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fogWorld = instanceMatrix * fogWorld;
        #endif
        fogWorld = modelMatrix * fogWorld;
        vFogWorldPos = fogWorld.xyz;`,
      );
    shader.fragmentShader =
      HORIZON_FOG_GLSL +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          gl_FragColor.rgb = applyHorizonFog(gl_FragColor.rgb, vFogWorldPos);
        #endif`,
      );
  };
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : 'std'}-hfog`;
  return material;
}
