/** Limbs of the player's own shadow, and bodies of the people nearest to them. */
export const FIGURE_LIMBS = 12;
export const CROWD_BODIES = 6;
const CAPSULES = FIGURE_LIMBS + CROWD_BODIES;

/**
 * Physically based lighting for every lit surface in the game: GGX sun highlights, sky reflections,
 * spherical-harmonic sky light, contact-hardening sun shadows and soft shadows from people.
 *
 * `uSpecQuality` is the tier: 0 keeps matte lighting and one shadow tap, 1 adds highlights and reflections,
 * 2 adds blocker-searched soft shadows.
 */
export const SURFACE_GLSL = `
  uniform vec3 uShadowCenter, uAmbient[9];
  uniform float uShadowRadius, uSpecQuality, uEnvReady, uFrameNoise;
  uniform vec2 uStadiumLights;
  uniform sampler2D uEnvMap, uGrain;
  uniform highp sampler2DShadow uSunShadow;
  uniform vec4 uFigureBeam, uFigureA[${CAPSULES}], uFigureB[${CAPSULES}], uFigureWheels[2];
  uniform vec3 uFigureAxle;

  float umassLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  float umassNoise(vec2 pixel) {
    return fract(52.9829189 * fract(dot(pixel + uFrameNoise * 5.588238, vec2(0.06711056, 0.00583715))));
  }

  // Sky light arriving at a surface facing n. The coefficients come from environment.ts.
  vec3 umassIrradiance(vec3 n) {
    return max(vec3(0.0), uAmbient[0] + uAmbient[1] * n.y + uAmbient[2] * n.z + uAmbient[3] * n.x
      + uAmbient[4] * (n.x * n.y) + uAmbient[5] * (n.y * n.z) + uAmbient[6] * (3.0 * n.z * n.z - 1.0)
      + uAmbient[7] * (n.x * n.z) + uAmbient[8] * (n.x * n.x - n.y * n.y));
  }

  // Tilt a normal by a tangent-space slope, taking the tangent frame from screen derivatives.
  vec3 umassTilt(vec3 n, vec3 viewPos, vec2 uv, vec2 slope) {
    vec3 q0 = dFdx(viewPos), q1 = dFdy(viewPos);
    vec2 st0 = dFdx(uv), st1 = dFdy(uv);
    vec3 a = cross(q1, n), b = cross(n, q0);
    vec3 t = a * st0.x + b * st1.x, s = a * st0.y + b * st1.y;
    float size = max(dot(t, t), dot(s, s));
    return size > 0.0 ? normalize(n + (t * slope.x + s * slope.y) * inversesqrt(size)) : n;
  }

  // Sun shadow with a penumbra that widens away from the caster, like the real sun's.
  float umassSunShadow(sampler2D packedDepth, vec3 at, vec2 mapSize) {
    if (at.x <= 0.0 || at.y <= 0.0 || at.x >= 1.0 || at.y >= 1.0 || at.z >= 1.0) return 1.0;
    vec2 texel = 1.0 / mapSize;
    if (uSpecQuality < 0.5) return texture(uSunShadow, at);
    #ifdef RECEIVER
    if (uSpecQuality > 1.5) {
      // Step round a golden-angle spiral by rotating one vector, so there is no trigonometry inside the loops.
      const mat2 STEP = mat2(-0.7373688, 0.6754902, -0.6754902, -0.7373688);
      float angle = umassNoise(gl_FragCoord.xy) * 6.2831853, gap = 0.0, blockers = 0.0, lit = 0.0;
      vec2 aim = vec2(cos(angle), sin(angle)) * texel;
      for (int i = 0; i < 4; i++) {
        float depth = unpackRGBAToDepth(texture2D(packedDepth, at.xy + aim * (1.2 + 1.5 * float(i))));
        if (depth < at.z) { gap += at.z - depth; blockers += 1.0; }
        aim = STEP * aim;
      }
      // Shadow depth spans 719 m. The sun is drawn a little larger than life so softness reads at walking distance.
      float spread = blockers > 0.0 ? clamp(gap / blockers * 719.0 * 0.021 * mapSize.x / (2.0 * uShadowRadius), 0.8, 6.0) : 1.0;
      for (int i = 0; i < 8; i++) {
        lit += texture(uSunShadow, vec3(at.xy + aim * sqrt((float(i) + 0.5) / 8.0) * spread, at.z));
        aim = STEP * aim;
      }
      return lit * 0.125;
    }
    #endif
    // Leaves overlap many deep, so everything else takes four fixed samples.
    vec4 o = texel.xyxy * vec4(0.45, 0.95, -0.95, 0.45);
    return 0.25 * (texture(uSunShadow, vec3(at.xy + o.xy, at.z)) + texture(uSunShadow, vec3(at.xy + o.zw, at.z))
      + texture(uSunShadow, vec3(at.xy - o.xy, at.z)) + texture(uSunShadow, vec3(at.xy - o.zw, at.z)));
  }

  #ifdef RECEIVER
  // How much of the sun a capsule hides from p: sharp at the feet, soft at the far end of a long evening shadow.
  float umassCapsule(vec3 p, vec4 a, vec4 b) {
    vec3 ba = b.xyz - a.xyz, oa = p - a.xyz;
    float along = dot(uSunDir, ba), size = max(dot(ba, ba), 1e-5), lift = dot(oa, uSunDir), slide = dot(oa, ba);
    float gap = max(size - along * along, 1e-5);
    float ray = max((slide * along - lift * size) / gap, 0.0);
    float s = clamp((slide + ray * along) / size, 0.0, 1.0);
    ray = max(dot(a.xyz + ba * s - p, uSunDir), 0.0);
    float miss = length(oa + uSunDir * ray - ba * s) - a.w, soft = 0.016 + ray * 0.028;
    return ray > 0.0 ? smoothstep(-soft, soft, miss) : 1.0;
  }
  float umassFigureShadow(vec3 p) {
    float lit = 1.0;
    vec3 toFigure = uFigureBeam.xyz - p;
    float along = dot(toFigure, uSunDir);
    // Only the slim beam behind the player pays for the limbs. Everyone else is a single capsule.
    bool behind = uFigureBeam.w > 0.0 && along > -uFigureBeam.w && along < 14.0
      && length(toFigure - uSunDir * along) < uFigureBeam.w + 0.03 * max(along, 0.0);
    float fade = smoothstep(8.0, 14.0, along);
    int last = uSpecQuality > 0.5 ? ${CAPSULES} : ${FIGURE_LIMBS};
    for (int i = behind ? 0 : ${FIGURE_LIMBS}; i < last; i++) {
      vec4 a = uFigureA[i];
      vec3 d = a.xyz - p;
      if (a.w > 0.0 && dot(d, d) < 196.0)
        lit = min(lit, mix(umassCapsule(p, a, uFigureB[i]), 1.0, i < ${FIGURE_LIMBS} ? fade : smoothstep(36.0, 100.0, dot(d, d))));
    }
    float slant = dot(uFigureAxle, uSunDir);
    if (behind && abs(slant) > 0.08) for (int i = 0; i < 2; i++) {
      vec4 wheel = uFigureWheels[i];
      float ray = dot(uFigureAxle, wheel.xyz - p) / slant;
      if (wheel.w > 0.0 && ray > 0.0) {
        float soft = 0.012 + ray * 0.028, rim = abs(length(p + uSunDir * ray - wheel.xyz) - wheel.w) - 0.026;
        lit = min(lit, mix(smoothstep(-soft, soft, rim), 1.0, fade));
      }
    }
    return lit;
  }

  #endif
  vec3 umassReflection(vec3 ray, float rough) {
    // A rough surface sees a wide patch of sky, which the harmonics already hold.
    if (uEnvReady < 0.5 || rough > 0.62) return umassIrradiance(ray);
    vec2 uv = vec2(atan(ray.z, ray.x) * 0.15915494 + 0.5, asin(clamp(ray.y, -1.0, 1.0)) * 0.31830989 + 0.5);
    vec3 sharp = textureLod(uEnvMap, uv, rough * 8.0).rgb;
    return mix(sharp, umassIrradiance(ray), smoothstep(0.45, 0.62, rough));
  }

  struct UmassSurface { float rough; float metal; float cavity; float f0; float leaf; };

  vec3 shadeSurface(vec3 albedo, vec3 n, vec3 flatN, vec3 eye, float shadow, UmassSurface s) {
    float facing = dot(flatN, uSunDir), ndl = dot(n, uSunDir);
    // Soft wrap keeps the game's painted warmth. The relief term gives normal maps their full bite.
    float lit = smoothstep(-0.12, 0.24, facing) * shadow;
    float relief = clamp(1.0 + 1.5 * (ndl - facing), 0.30, 1.75);
    // Leaves glow from both sides, and a crown is never fully dark inside.
    float soaked = mix(0.74, 1.12, smoothstep(-0.7, 0.8, ndl)) * mix(0.42, 1.0, shadow);
    vec3 sun = uSunTint * mix(mix(0.66, 0.88, clamp(facing, 0.0, 1.0)) * relief * lit, soaked * 0.80, s.leaf * (1.0 - 0.45 * uSnow));
    vec3 sky = umassIrradiance(n) * s.cavity * mix(vec3(1.0), vec3(0.96, 1.05, 1.27), uSnow);
    sky += uSnow * vec3(0.11, 0.13, 0.17) * (0.5 - 0.5 * n.y) * (1.0 - 0.8 * uNight);
    vec3 col = albedo * (1.0 - 0.85 * s.metal) * (sun + sky);

    vec2 mcD = vFogWorldPos.xz - vec2(-765.5, 1256.1), gbD = vFogWorldPos.xz - vec2(-213.3, 227.1);
    float wash = uStadiumLights.x * exp(-dot(mcD, mcD) * 0.00024) + uStadiumLights.y * exp(-dot(gbD, gbD) * 0.00068);
    col += albedo * vec3(1.0, 0.95, 0.82) * wash * (0.28 + 0.65 * uNight);
    if (uSpecQuality < 0.5) return col;

    vec3 f0 = mix(vec3(s.f0), albedo, s.metal);
    // Cloth, bark and brick shade their own pores, so little of the sky reaches the eye off them.
    float sheen = (1.0 - 0.82 * s.leaf) * (1.0 - 0.65 * smoothstep(0.45, 0.85, s.rough));
    float ndv = clamp(dot(n, eye), 0.001, 1.0);
    // Split-sum environment term (Karis).
    vec4 r = s.rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a004 = min(r.x * r.x, exp2(-9.28 * ndv)) * r.x + r.y;
    vec2 dfg = vec2(-1.04, 1.04) * a004 + r.zw;
    col += umassReflection(reflect(-eye, n), s.rough) * (f0 * dfg.x + dfg.y) * s.cavity * mix(0.45, 1.0, shadow) * sheen;

    float nl = clamp(ndl, 0.0, 1.0);
    if (nl * lit > 0.0) {
      vec3 h = normalize(uSunDir + eye);
      float a = max(s.rough * s.rough, 0.004), a2 = a * a;
      float ndh = clamp(dot(n, h), 0.0, 1.0), d = ndh * ndh * (a2 - 1.0) + 1.0;
      float visible = 0.5 / max(mix(2.0 * nl * ndv, nl + ndv, a), 1e-3);
      vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - clamp(dot(h, eye), 0.0, 1.0), 5.0);
      col += uSunTint * fresnel * min(a2 / (d * d) * visible * nl * lit, 22.0) * (1.0 - 0.55 * uNight) * sheen;
    }
    return col;
  }

  // World-space grain for surfaces without a painted map. x: fine grain, y: broad stains, zw: slope.
  vec4 umassGrain(vec3 p, vec3 n) {
    vec3 an = abs(n);
    vec2 uv = an.y > 0.6 ? p.xz : an.x > an.z ? p.zy : p.xy;
    vec4 fine = texture2D(uGrain, uv * 0.42), broad = texture2D(uGrain, uv * 0.053 + 0.37);
    return vec4(fine.b, broad.a, fine.rg * 2.0 - 1.0);
  }
`;
