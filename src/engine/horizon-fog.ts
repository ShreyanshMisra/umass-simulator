import { Color, Vector2, Vector3, Vector4, type Material } from 'three';

export type TimeOfDay = 'golden' | 'sunset' | 'night';
export const TIME_ORDER: readonly TimeOfDay[] = ['golden', 'sunset', 'night'];
export const TIME_LABELS: Record<TimeOfDay, string> = {
  golden: 'Golden',
  sunset: 'Sunset',
  night: 'Night',
};

// Shared late-October sun bearing (west-southwest, ~15 deg elevation).
export const TO_SUN = new Vector3(-0.812, 0.259, 0.523).normalize();

export interface AtmospherePreset {
  sunDir: [number, number, number];
  sunTint: string;
  sunBoost: number;
  shadeMul: string;
  bounce: string;
  skyTop: string;
  skyMid: string;
  horizon: string;
  horizonSun: string;
  fogParams: [number, number, number, number];
  fogDesat: number;
  night: number;
  exposure: number;
  waterSky: string;
}

export const TIME_OF_DAY: Record<TimeOfDay, AtmospherePreset> = {
  golden: {
    sunDir: [-0.812, 0.259, 0.523],
    sunTint: '#fff2d6',
    sunBoost: 1.16,
    shadeMul: '#8899b3',
    bounce: '#2b1e12',
    skyTop: '#1d59ba',
    skyMid: '#68aee8',
    horizon: '#a4cbe9',
    horizonSun: '#fae0c2',
    fogParams: [0.00022, 0.00010, 1 / 42, 0.84],
    fogDesat: 0.14,
    night: 0,
    exposure: 1.02,
    waterSky: '#7fb2e0',
  },
  sunset: {
    sunDir: [-0.875, 0.105, 0.472],
    sunTint: '#ffbe82',
    sunBoost: 1.20,
    shadeMul: '#7c7ba6',
    bounce: '#341d14',
    skyTop: '#243673',
    skyMid: '#8a5d8a',
    horizon: '#8a7099',
    horizonSun: '#ff9659',
    fogParams: [0.00027, 0.00012, 1 / 40, 0.86],
    fogDesat: 0.12,
    night: 0.55,
    exposure: 1.04,
    waterSky: '#68598a',
  },
  night: {
    sunDir: [0.54, 0.44, 0.72],
    sunTint: '#7a92c4',
    sunBoost: 0.90,
    shadeMul: '#394a73',
    bounce: '#101624',
    skyTop: '#091026',
    skyMid: '#142347',
    horizon: '#18294f',
    horizonSun: '#263c68',
    fogParams: [0.00031, 0.00014, 1 / 38, 0.86],
    fogDesat: 0.08,
    night: 1.0,
    exposure: 1.10,
    waterSky: '#142347',
  },
};

/** Shared atmosphere & soft two-tone lighting uniforms referenced by all scene materials. */
export const HORIZON_FOG_UNIFORMS = {
  uSunDir: { value: TO_SUN.clone() },
  uSunTint: { value: new Color(TIME_OF_DAY.golden.sunTint).multiplyScalar(TIME_OF_DAY.golden.sunBoost) },
  uShadeMul: { value: new Color(TIME_OF_DAY.golden.shadeMul) },
  uBounce: { value: new Color(TIME_OF_DAY.golden.bounce) },
  uSkyTop: { value: new Color(TIME_OF_DAY.golden.skyTop) },
  uSkyMid: { value: new Color(TIME_OF_DAY.golden.skyMid) },
  uFogHorizon: { value: new Color(TIME_OF_DAY.golden.horizon) },
  uFogHorizonSun: { value: new Color(TIME_OF_DAY.golden.horizonSun) },
  uFogParams: { value: new Vector4(...TIME_OF_DAY.golden.fogParams) },
  uFogDesat: { value: TIME_OF_DAY.golden.fogDesat },
  uSnow: { value: 0 },
  uNight: { value: TIME_OF_DAY.golden.night },
  uWaterSky: { value: new Color(TIME_OF_DAY.golden.waterSky) },
  uShadowCenter: { value: new Vector3() },
  uShadowRadius: { value: 96 },
  /** Stadium floodlight channels: x = McGuirk Alumni Stadium (0..1), y = Garber Field (0..1). */
  uStadiumLights: { value: new Vector2(0, 0) },
};

export function applyAtmospherePreset(tod: TimeOfDay): AtmospherePreset {
  const p = TIME_OF_DAY[tod];
  HORIZON_FOG_UNIFORMS.uSunDir.value.set(...p.sunDir).normalize();
  HORIZON_FOG_UNIFORMS.uSunTint.value.set(p.sunTint).multiplyScalar(p.sunBoost);
  HORIZON_FOG_UNIFORMS.uShadeMul.value.set(p.shadeMul);
  HORIZON_FOG_UNIFORMS.uBounce.value.set(p.bounce);
  HORIZON_FOG_UNIFORMS.uSkyTop.value.set(p.skyTop);
  HORIZON_FOG_UNIFORMS.uSkyMid.value.set(p.skyMid);
  HORIZON_FOG_UNIFORMS.uFogHorizon.value.set(p.horizon);
  HORIZON_FOG_UNIFORMS.uFogHorizonSun.value.set(p.horizonSun);
  HORIZON_FOG_UNIFORMS.uFogParams.value.set(...p.fogParams);
  HORIZON_FOG_UNIFORMS.uFogDesat.value = p.fogDesat;
  HORIZON_FOG_UNIFORMS.uNight.value = p.night;
  HORIZON_FOG_UNIFORMS.uWaterSky.value.set(p.waterSky);
  return p;
}

export const HORIZON_FOG_GLSL = `
  uniform vec3 uSunDir, uFogHorizon, uFogHorizonSun;
  uniform vec4 uFogParams;
  uniform float uFogDesat, uSnow;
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
    if (d < 0.001) return col;
    float fd = 1.0 - exp(-uFogParams.x * d);
    float k = uFogParams.z;
    float dy = v.y;
    float hInt = abs(dy) > 0.01
      ? (exp(-k * cameraPosition.y) - exp(-k * worldPos.y)) / (k * dy) * d
      : exp(-k * cameraPosition.y) * d;
    float fh = 1.0 - exp(-uFogParams.y * max(hInt, 0.0));
    float f = min(1.0 - (1.0 - fd) * (1.0 - fh), uFogParams.w);
    vec3 grey = vec3(dot(col, vec3(0.2126, 0.7152, 0.0722)));
    col = mix(col, grey, uFogDesat * f);
    return mix(col, horizonFogColor(v / d), f);
  }
`;

const TWO_TONE_GLSL = `
  uniform vec3 uSunTint, uShadeMul, uBounce, uShadowCenter;
  uniform float uNight, uShadowRadius;
  uniform vec2 uStadiumLights;
  float umassLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  vec3 twoTone(vec3 albedo, vec3 n, float shadow) {
    float ndl = dot(n, uSunDir);
    float lit = smoothstep(-0.16, 0.22, ndl) * shadow;
    float wall = 1.0 - abs(n.y);
    vec3 sun = albedo * uSunTint;
    vec3 shadowTint = mix(uShadeMul, uShadeMul * vec3(0.79, 0.94, 1.17), uSnow);
    vec3 openSky = mix(shadowTint, mix(vec3(0.84, 0.85, 0.90), uSunTint * 0.90 + vec3(0.10), uNight), 0.58);
    vec3 form = albedo * openSky + albedo * uBounce * wall;
    vec3 castCol = albedo * shadowTint + albedo * uBounce * wall * 0.55;
    vec3 shade = ndl < 0.0 ? form : mix(form, castCol, 0.78);
    float cap = 0.76 * umassLuma(sun) / max(umassLuma(shade), 1e-4);
    shade *= min(1.0, cap);
    sun *= mix(1.0, mix(0.88, 1.0, clamp(ndl, 0.0, 1.0)), wall);
    vec3 col = mix(shade, sun, lit);
    vec2 mcD = vFogWorldPos.xz - vec2(-765.5, 1256.1);
    float mcWash = uStadiumLights.x * exp(-dot(mcD, mcD) * 0.00024);
    vec2 gbD = vFogWorldPos.xz - vec2(-213.3, 227.1);
    float gbWash = uStadiumLights.y * exp(-dot(gbD, gbD) * 0.00068);
    col += albedo * vec3(1.0, 0.95, 0.82) * (mcWash + gbWash) * (0.28 + 0.65 * uNight);
    return col;
  }
`;

/**
 * Patch any MeshLambertMaterial to use soft hue-keeping two-tone lighting
 * (fading cast shadow softly before the frustum rim so distant buildings don't pop)
 * + analytic height & horizon-directional fog.
 */
export function patchHorizonFog<T extends Material>(material: T, snow?: 'roof' | 'raised-roof'): T {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.(shader, renderer);
    Object.assign(shader.uniforms, HORIZON_FOG_UNIFORMS);
    shader.vertexShader = 'varying vec3 vFogWorldPos;\n' + (snow === 'raised-roof' ? 'varying float vSnowLocalY;\n' : '') + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      {
        vec4 fogWp = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
          fogWp = batchingMatrix * fogWp;
        #endif
        #ifdef USE_INSTANCING
          fogWp = instanceMatrix * fogWp;
        #endif
        vFogWorldPos = (modelMatrix * fogWp).xyz;
        ${snow === 'raised-roof' ? 'vSnowLocalY = position.y;' : ''}
      }`,
    );
    shader.fragmentShader =
      HORIZON_FOG_GLSL +
      TWO_TONE_GLSL +
      (snow === 'raised-roof' ? 'varying float vSnowLocalY;\n' : '') +
      shader.fragmentShader
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            float twoToneShadow = 1.0;
            #if ( NUM_DIR_LIGHTS > 0 ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
              float rawShadow = receiveShadow
                ? getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] )
                : 1.0;
              float rimFade = smoothstep(uShadowRadius * 0.64, uShadowRadius * 0.90, length(vFogWorldPos.xz - uShadowCenter.xz));
              twoToneShadow = mix(mix(rawShadow, 1.0, 0.18), 1.0, rimFade);
            #endif
            vec3 nWorld = normalize(vec3(
              dot(normal, viewMatrix[0].xyz),
              dot(normal, viewMatrix[1].xyz),
              dot(normal, viewMatrix[2].xyz)
            ));
            ${snow ? `if (uSnow > 0.0 && nWorld.y > 0.65) {
              float cover = smoothstep(0.65, 0.84, nWorld.y) * uSnow;
              ${snow === 'raised-roof' ? 'cover *= smoothstep(1.8, 3.0, vSnowLocalY);' : ''}
              float grain = sin(dot(vFogWorldPos.xz, vec2(.43, -.61))) * .035;
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .89, .94) + grain, cover);
            }` : ''}
            vec3 tt = twoTone(diffuseColor.rgb, nWorld, twoToneShadow);
            #if ( NUM_POINT_LIGHTS > 0 )
              vec3 ptAcc = vec3(0.0);
              IncidentLight ptLight;
              #pragma unroll_loop_start
              for ( int pi = 0; pi < NUM_POINT_LIGHTS; pi ++ ) {
                getPointLightInfo( pointLights[ pi ], -vViewPosition, ptLight );
                if ( ptLight.visible ) {
                  ptAcc += ptLight.color * saturate( dot( normal, ptLight.direction ) ) * RECIPROCAL_PI;
                }
              }
              #pragma unroll_loop_end
              tt += diffuseColor.rgb * ptAcc;
            #endif
            reflectedLight.directDiffuse = tt;
            reflectedLight.indirectDiffuse = vec3(0.0);
          }`,
        )
        .replace(
          'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
          'vec3 outgoingLight = applyHorizonFog(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vFogWorldPos) + totalEmissiveRadiance;',
        );
  };
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|two-tone-fog|${snow ?? ''}`;
  return material;
}
