import { Color, Vector2, Vector3, Vector4, type Material, type Texture } from 'three';
import { CROWD_BODIES, FIGURE_LIMBS, SURFACE_GLSL } from './surface-shading';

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
  /** Brightness of flat ground lit by the sky alone. Its colour comes from the sky itself. */
  ambient: number;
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
    sunTint: '#fff2d4',
    sunBoost: 1.18,
    ambient: 0.58,
    skyTop: '#1b56b5',
    skyMid: '#68aee8',
    horizon: '#a6cde9',
    horizonSun: '#fae0c2',
    fogParams: [0.00018, 0.00009, 1 / 46, 0.82],
    fogDesat: 0.12,
    night: 0,
    exposure: 1.02,
    waterSky: '#7fb2e0',
  },
  sunset: {
    sunDir: [-0.875, 0.105, 0.472],
    sunTint: '#ffb876',
    sunBoost: 1.24,
    ambient: 0.50,
    skyTop: '#243673',
    skyMid: '#8a5d8a',
    horizon: '#8a7099',
    horizonSun: '#ff8e52',
    fogParams: [0.00023, 0.00011, 1 / 42, 0.84],
    fogDesat: 0.11,
    night: 0.58,
    exposure: 1.04,
    waterSky: '#68598a',
  },
  night: {
    sunDir: [0.54, 0.44, 0.72],
    sunTint: '#849fd4',
    sunBoost: 0.96,
    ambient: 0.19,
    skyTop: '#091026',
    skyMid: '#142347',
    horizon: '#18294f',
    horizonSun: '#263c68',
    fogParams: [0.00027, 0.00013, 1 / 40, 0.84],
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
  uAmbient: { value: Array.from({ length: 9 }, () => new Vector3()) },
  uSkyTop: { value: new Color(TIME_OF_DAY.golden.skyTop) },
  uSkyMid: { value: new Color(TIME_OF_DAY.golden.skyMid) },
  uFogHorizon: { value: new Color(TIME_OF_DAY.golden.horizon) },
  uFogHorizonSun: { value: new Color(TIME_OF_DAY.golden.horizonSun) },
  uFogParams: { value: new Vector4(...TIME_OF_DAY.golden.fogParams) },
  uFogDesat: { value: TIME_OF_DAY.golden.fogDesat },
  uSpecQuality: { value: 2 },
  uSnow: { value: 0 },
  uNight: { value: TIME_OF_DAY.golden.night },
  uWaterSky: { value: new Color(TIME_OF_DAY.golden.waterSky) },
  uShadowCenter: { value: new Vector3() },
  uShadowRadius: { value: 96 },
  /** The sun shadow map again, read through the GPU's own depth comparison. */
  uSunShadow: { value: null as Texture | null },
  /** HDR capture of the sky, blurred step by step down its mipmaps, for reflections. */
  uEnvMap: { value: null as Texture | null },
  uEnvReady: { value: 0 },
  uGrain: { value: null as Texture | null },
  /** Changes every frame only while the temporal filter is there to average it out. */
  uFrameNoise: { value: 0 },
  /** 1 when materials draw straight to the canvas, without the HDR pipeline behind them. */
  uDirect: { value: 1 },
  /** Shadow capsules: the player's limbs first, then one body for each of the people nearest to them. */
  uFigureBeam: { value: new Vector4(0, 0, 0, 0) },
  uFigureA: { value: Array.from({ length: FIGURE_LIMBS + CROWD_BODIES }, () => new Vector4(0, 0, 0, 0)) },
  uFigureB: { value: Array.from({ length: FIGURE_LIMBS + CROWD_BODIES }, () => new Vector4(0, 0, 0, 0)) },
  uFigureWheels: { value: [new Vector4(0, 0, 0, 0), new Vector4(0, 0, 0, 0)] },
  uFigureAxle: { value: new Vector3(1, 0, 0) },
  /** Stadium floodlight channels: x = McGuirk Alumni Stadium (0..1), y = Garber Field (0..1). */
  uStadiumLights: { value: new Vector2(0, 0) },
};

export function applyAtmospherePreset(tod: TimeOfDay): AtmospherePreset {
  const p = TIME_OF_DAY[tod];
  HORIZON_FOG_UNIFORMS.uSunDir.value.set(...p.sunDir).normalize();
  HORIZON_FOG_UNIFORMS.uSunTint.value.set(p.sunTint).multiplyScalar(p.sunBoost);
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
  uniform vec3 uSunDir, uSunTint, uFogHorizon, uFogHorizonSun, uSkyMid;
  uniform vec4 uFogParams;
  uniform float uFogDesat, uSnow, uNight;
  varying vec3 vFogWorldPos;
  vec3 horizonFogColor(vec3 dir) {
    vec2 hDir = normalize(dir.xz + vec2(1e-5));
    vec2 sDir = normalize(uSunDir.xz);
    float toward = pow(max(dot(hDir, sDir), 0.0), 4.0);
    return mix(uFogHorizon, uFogHorizonSun, toward);
  }
  // Aerial perspective. Blue scatters first, so distance cools before it pales, and haze glows towards the sun.
  vec3 applyHorizonFog(vec3 col, vec3 worldPos) {
    vec3 v = worldPos - cameraPosition;
    float d = length(v);
    if (d < 0.001) return col;
    float k = uFogParams.z;
    float dy = v.y;
    float hInt = abs(dy) > 0.01
      ? (exp(-k * cameraPosition.y) - exp(-k * worldPos.y)) / (k * dy) * d
      : exp(-k * cameraPosition.y) * d;
    float depth = uFogParams.x * d + uFogParams.y * max(hInt, 0.0);
    vec3 f = min(1.0 - exp(-depth * vec3(0.84, 1.0, 1.26)), vec3(uFogParams.w));
    vec3 grey = vec3(dot(col, vec3(0.2126, 0.7152, 0.0722)));
    col = mix(col, grey, uFogDesat * f.g);
    float sunward = pow(max(dot(v / d, uSunDir), 0.0), 9.0);
    return mix(col, horizonFogColor(v / d) + uSunTint * sunward * 0.09 * (1.0 - 0.8 * uNight), f);
  }
`;

export interface SurfaceOptions {
  /** Which faces settle under snow in winter. */
  snow?: 'roof' | 'raised-roof';
  /** 0 is a mirror, 1 is chalk. */
  rough?: number;
  metal?: number;
  /** Strength of the shared world-space grain. Leave at 0 for anything that moves, or the grain slides over it. */
  grain?: number;
  /** 1 for leaves and grass: sunlight soaks through them, and their sheen is faint. */
  leaf?: number;
  /**
   * Set for what people stand on or beside: it adds their soft shadows, and sun shadows that blur with distance.
   * Each compiled program with these takes far longer to build, so leave it off for everything else.
   */
  receiver?: boolean;
  /** 1 while the camera carries this object along, so the temporal filter and motion blur leave it alone. */
  carried?: { value: number };
}

/**
 * Give a material the game's shared lighting (`shadeSurface`) and aerial fog.
 *
 * Materials that know more about a pixel can change `umassSurface` (roughness, metalness, joint shading, reflectance)
 * anywhere before `lights_fragment_begin`.
 */
export function patchHorizonFog<T extends Material>(material: T, options: SurfaceOptions = {}): T {
  const { snow, rough = 0.86, metal = 0, grain = 0, leaf = 0, receiver = false, carried } = options;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  // Uniforms rather than constants, so that materials differing only in these share one compiled program.
  const surface = { value: new Vector4(rough, metal, grain, leaf) };
  const settles = { value: snow ? 1 : 0 };
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.(shader, renderer);
    Object.assign(shader.uniforms, HORIZON_FOG_UNIFORMS, { uSurface: surface, uSettles: settles }, carried && { uCarried: carried });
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
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${HORIZON_FOG_GLSL}
        #ifdef LAMBERT
          uniform vec4 uSurface;
          uniform float uSettles;
          ${receiver ? '#define RECEIVER' : ''}
          ${SURFACE_GLSL}
        #endif
        ${snow === 'raised-roof' ? 'varying float vSnowLocalY;' : ''}
        ${carried ? 'uniform float uCarried;' : ''}
        void main() {`)
      .replace(
        'vec3 totalEmissiveRadiance = emissive;',
        `vec3 totalEmissiveRadiance = emissive;
        UmassSurface umassSurface = UmassSurface(uSurface.x, uSurface.y, 1.0, 0.04, uSurface.w);`,
      )
      // three.js would light the surface once more here, shadow taps included, only for it to be thrown away.
      .replace('#include <lights_fragment_begin>', 'vec3 geometryPosition = -vViewPosition;')
      .replace('#include <lights_fragment_maps>', '')
      .replace(
        '#include <lights_fragment_end>',
        `{
          vec3 nWorld = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 nFlat = normalize((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);
          vec3 eye = normalize(cameraPosition - vFogWorldPos);
          if (uSpecQuality > 0.5 && uSurface.z > 0.0) {
            vec4 grain = umassGrain(vFogWorldPos, nFlat);
            float near = 1.0 - smoothstep(14.0, 70.0, length(cameraPosition - vFogWorldPos));
            diffuseColor.rgb *= 1.0 + uSurface.z * ((grain.x - 0.5) * 0.55 * near + (grain.y - 0.5) * 0.42);
            umassSurface.rough = clamp(umassSurface.rough + uSurface.z * (grain.y - 0.5) * 0.3, 0.05, 1.0);
            vec3 side = abs(nFlat.y) > 0.6 ? vec3(grain.z, 0.0, grain.w)
              : abs(nFlat.x) > abs(nFlat.z) ? vec3(0.0, grain.w, grain.z) : vec3(grain.z, grain.w, 0.0);
            nWorld = normalize(nWorld + side * uSurface.z * 0.42 * near);
          }
          if (uSnow * uSettles > 0.0 && nFlat.y > 0.65) {
            float cover = smoothstep(0.65, 0.84, nFlat.y) * uSnow;
            ${snow === 'raised-roof' ? 'cover *= smoothstep(1.8, 3.0, vSnowLocalY);' : ''}
            float drift = sin(dot(vFogWorldPos.xz, vec2(.43, -.61))) * .035;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .89, .94) + drift, cover);
            umassSurface.rough = mix(umassSurface.rough, 0.7, cover);
            umassSurface.metal *= 1.0 - cover;
            nWorld = normalize(mix(nWorld, nFlat, cover));
          }
          float sunlight = 1.0;
          #if ( NUM_DIR_LIGHTS > 0 ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            float rimFade = smoothstep(uShadowRadius * 0.64, uShadowRadius * 0.90, length(vFogWorldPos.xz - uShadowCenter.xz));
            if (receiveShadow && rimFade < 1.0) {
              vec3 at = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
              at.z += directionalLightShadows[ 0 ].shadowBias;
              sunlight = mix(umassSunShadow(directionalShadowMap[ 0 ], at, directionalLightShadows[ 0 ].shadowMapSize), 1.0, rimFade);
            }
          #endif
          #ifdef RECEIVER
            if (sunlight > 0.0) sunlight = min(sunlight, umassFigureShadow(vFogWorldPos));
          #endif
          vec3 lit = shadeSurface(diffuseColor.rgb, nWorld, nFlat, eye, sunlight, umassSurface);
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
            lit += diffuseColor.rgb * ptAcc;
          #endif
          reflectedLight.directDiffuse = lit;
          reflectedLight.indirectDiffuse = vec3(0.0);
        }`,
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        'vec3 outgoingLight = applyHorizonFog(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vFogWorldPos) + totalEmissiveRadiance;',
      )
      // Opaque alpha is free, so it holds the view depth for water reflections, negative for what the camera carries.
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        ${material.transparent ? '' : `gl_FragColor.a = ${carried ? '(1.0 - 2.0 * uCarried)' : '1.0'} / gl_FragCoord.w;`}`);
  };
  material.customProgramCacheKey = () =>
    `${prevKey ? prevKey() : ''}|surface|${snow === 'raised-roof' ? snow : ''}|${receiver ? 'receiver' : ''}|${carried ? 'carried' : ''}|${material.transparent}`;
  return material;
}
