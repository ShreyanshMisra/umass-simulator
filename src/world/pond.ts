import {
  BufferGeometry, DataTexture, Float32BufferAttribute, FramebufferTexture, Frustum, Group, LinearFilter,
  Matrix4, Mesh, RedFormat, ShaderMaterial, ShapeUtils, UnsignedByteType, Vector2, Vector3,
} from 'three';
import type { SurfaceDetail } from '../engine/quality';
import { HORIZON_FOG_GLSL, HORIZON_FOG_UNIFORMS } from '../engine/horizon-fog';
import type { TerrainData } from './load-terrain';
import { createBankFires } from './pond-fires';
import { computePondLevel } from './terrain-sampler';

const DEPTH_SPAN = 4;

function createDepthMap(min: Vector2, span: Vector2, levels: { outer: Vector2[]; level: number }[],
  ground: (x: number, z: number) => number) {
  const width = Math.max(2, Math.min(256, Math.ceil(span.x / 0.95)));
  const height = Math.max(2, Math.min(384, Math.ceil(span.y / 0.95)));
  const values = new Uint8Array(width * height);
  const point = new Vector2();
  const pools = levels.map(({ outer, level }) => ({
    min: outer.reduce((a, b) => a.min(b), new Vector2(Infinity, Infinity)),
    max: outer.reduce((a, b) => a.max(b), new Vector2(-Infinity, -Infinity)),
    level,
  }));
  for (let z = 0; z < height; z++) for (let x = 0; x < width; x++) {
    point.set(min.x + (x + .5) * span.x / width, min.y + (z + .5) * span.y / height);
    const pool = pools.find(({ min, max }) => point.x >= min.x && point.x <= max.x && point.y >= min.y && point.y <= max.y);
    if (!pool) continue;
    const depth = Math.min(DEPTH_SPAN, Math.max(0, pool.level - ground(point.x, point.y)));
    values[z * width + x] = Math.round(255 * depth / DEPTH_SPAN);
  }
  const texture = new DataTexture(values, width, height, RedFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function createWater(data: TerrainData, ground: (x: number, z: number) => number) {
  const positions: number[] = [], indices: number[] = [];
  const levels: { outer: Vector2[]; level: number }[] = [];
  const min = new Vector2(Infinity, Infinity), max = new Vector2(-Infinity, -Infinity);
  for (const [shore, ...islands] of data.roadsPaths.pond) {
    if (!shore?.length) continue;
    const outer = shore.map(([x, z]) => new Vector2(x, z));
    const holes = islands.map(ring => ring.map(([x, z]) => new Vector2(x, z)));
    for (const point of outer) { min.min(point); max.max(point); }
    // The low shoreline samples give the water datum before the terrain sampler carves the bed.
    const level = computePondLevel(shore, data.campus.samples, data.campus.metadata);
    levels.push({ outer, level });
    const base = positions.length / 3;
    const faces = ShapeUtils.triangulateShape(outer, holes);
    for (const { x, y: z } of [outer, ...holes].flat()) positions.push(x, level, z);
    for (const [a, b, c] of faces) indices.push(base + a!, base + c!, base + b!);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();

  if (!levels.length) {
    min.set(0, 0);
    max.set(1, 1);
  }
  const depthSpan = max.clone().sub(min).addScalar(2);
  const depthOrigin = min.clone().subScalar(1);
  const depthMap = createDepthMap(depthOrigin, depthSpan, levels, ground);
  const time = { value: 0 };
  const material = new ShaderMaterial({
    // Draw after opaque scenery and the sky, before transparent embers and leaves.
    transparent: true, toneMapped: true,
    uniforms: {
      ...HORIZON_FOG_UNIFORMS,
      time, campus: { value: null }, captured: { value: 0 },
      depthMap: { value: depthMap },
      depthOrigin: { value: depthOrigin }, depthSpan: { value: depthSpan },
      surfaceDetail: { value: 2 },
      frameTexel: { value: new Vector2(1, 1) },
      viewProjection: { value: new Matrix4() },
      shoreCenter: { value: min.clone().add(max).multiplyScalar(0.5) },
      shoreRadii: { value: max.clone().sub(min).multiplyScalar(0.5).addScalar(16) },
      skyBlue: HORIZON_FOG_UNIFORMS.uWaterSky,
      waterNight: HORIZON_FOG_UNIFORMS.uNight,
    },
    vertexShader: `
      varying vec3 world;
      varying vec3 vFogWorldPos;
      void main() {
        world = (modelMatrix * vec4(position, 1.)).xyz;
        vFogWorldPos = world;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      #include <common>
      ${HORIZON_FOG_GLSL}
      uniform float time, captured, waterNight, surfaceDetail;
      uniform sampler2D campus, depthMap;
      uniform mat4 viewProjection;
      uniform vec2 shoreCenter, shoreRadii, depthOrigin, depthSpan, frameTexel;
      uniform vec3 skyBlue;
      varying vec3 world;

      vec2 waveSlope(vec2 p, vec2 direction, float frequency, float speed, float height, float warp, float pixel) {
        float fade = 1.0 - smoothstep(0.48, 2.4, pixel * frequency);
        float phase = dot(p, direction) * frequency - time * speed + warp;
        return direction * (cos(phase) + .22 * cos(phase * 2.0)) * height * fade;
      }

      uniform float uDirect, uFrameNoise, uEnvReady;
      vec3 campusLight(vec2 uv) {
        vec4 c = texture2D(campus, uv);
        return uDirect > .5 ? sRGBTransferEOTF(c).rgb : min(c.rgb, 6.);
      }
      // The HDR picture keeps view depth in its alpha.
      float depthAt(vec2 uv) { return abs(texelFetch(campus, ivec2(uv / frameTexel), 0).a); }

      vec3 sceneReflection(vec2 uv, float roughness) {
        vec2 spread = frameTexel * (7.0 + roughness * 17.0);
        vec3 value = campusLight(uv) * .35;
        value += campusLight(uv + spread * vec2(.95,.33)) * .23;
        value += campusLight(uv - spread * vec2(.70,.42)) * .23;
        if (surfaceDetail > 1.5) {
          value += campusLight(uv + spread * vec2(.16,-.81)) * .095;
          value += campusLight(uv + spread * vec2(-.17,.95)) * .095;
        } else {
          value += campusLight(uv) * .19;
        }
        return value;
      }

      // Follow a mirrored ray across the picture until it meets something: x, y where it hit, z how far to trust it.
      vec3 traceBank(vec3 from, vec3 ray) {
        ray.y = max(ray.y, .012);
        float reach = .7, before = 0.;
        float seed = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFrameNoise * 5.588238, vec2(.06711056, .00583715))));
        reach *= .75 + .5 * seed;
        for (int i = 0; i < 18; i++) {
          vec4 clip = viewProjection * vec4(from + ray * reach, 1.);
          if (clip.w < .5) break;
          vec2 uv = clip.xy / clip.w * .5 + .5;
          if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
          float gap = clip.w - depthAt(uv);
          if (gap > 0. && gap < (reach - before) * 1.4 + .8) {
            float near = before, far = reach;
            for (int j = 0; j < 4; j++) {
              float middle = .5 * (near + far);
              clip = viewProjection * vec4(from + ray * middle, 1.);
              uv = clip.xy / clip.w * .5 + .5;
              if (clip.w > depthAt(uv)) far = middle; else near = middle;
            }
            vec2 edge = min(uv, 1. - uv);
            return vec3(uv, smoothstep(0., .09, min(edge.x, edge.y)));
          }
          before = reach;
          reach *= 1.42;
        }
        return vec3(0.);
      }

      void main() {
        vec2 p = world.xz;
        vec2 bedUv = (p - depthOrigin) / depthSpan;
        float depth = texture2D(depthMap, bedUv).r * ${DEPTH_SPAN.toFixed(1)};
        float shallow = 1.0 - smoothstep(.12, 1.8, depth);
        float pixel = max(length(dFdx(p)), length(dFdy(p)));
        if (uSnow > .5) {
          vec3 eye = normalize(cameraPosition - world);
          float cloud = sin(dot(p, vec2(.31, .16))) * sin(dot(p, vec2(-.18, .35)));
          vec3 normal = normalize(vec3(.013 * sin(p.x * .38 + p.y * .23), 1., .015 * cos(p.y * .47)));
          vec3 ray = reflect(-eye, normal);
          float facing = clamp(dot(normal, eye), 0., 1.);
          vec3 reflection = mix(horizonFogColor(ray), skyBlue, smoothstep(-.05, .62, ray.y));
          if (captured > 0.) {
            if (uDirect < .5) {
              vec3 hit = traceBank(world, ray);
              reflection = mix(reflection, sceneReflection(clamp(hit.xy, .02, .98), .5), hit.z * .8);
            } else {
              vec4 clip = viewProjection * vec4(world + ray * 65., 1.);
              vec2 uv = clip.xy / max(.001, clip.w) * .5 + .5;
              vec2 edge = min(uv, 1. - uv);
              float captureWeight = smoothstep(.02, .16, min(edge.x, edge.y)) * step(.001, clip.w);
              reflection = mix(reflection, sceneReflection(clamp(uv, .02, .98), .72), captureWeight * .30);
            }
          }
          float seam = abs(sin(dot(p, vec2(.46, .22)) + .6 * sin(p.y * .37)));
          float fracture = (1. - smoothstep(.015, .076 + pixel * .2, seam)) *
            smoothstep(.3, .84, cos(p.x * .22 - p.y * .17)) * (1. - smoothstep(.2, .9, pixel));
          vec3 ice = mix(vec3(.34, .53, .66), vec3(.075, .16, .27), waterNight) * (1.0 + cloud * .18);
          ice += fracture * mix(vec3(.11, .15, .17), vec3(.025, .041, .064), waterNight);
          ice = mix(ice, reflection, .22 + .58 * pow(1. - facing, 3.0));
          ice = mix(ice, mix(vec3(.71, .79, .85), vec3(.16, .23, .35), waterNight), shallow * .66);
          vec3 halfRay = normalize(eye + normalize(uSunDir));
          ice += vec3(.72, .80, .90) * pow(max(dot(normal, halfRay), 0.), 96.) * (.58 - waterNight * .34);
          gl_FragColor = vec4(applyHorizonFog(ice, vFogWorldPos), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        float crossing = .72 * sin(dot(p, vec2(.115,-.21)) + time*.52);
        float breeze = .70 + .29 * sin(dot(p, vec2(.086,.14)) - time*.83);
        vec2 slope = waveSlope(p, vec2(.78,.626), 1.67, 1.6, .061, crossing, pixel);
        slope += waveSlope(p, vec2(-.27,.963), 3.7, 2.8, .054, crossing * -1.2, pixel) * breeze;
        if (surfaceDetail > .5) {
          slope += waveSlope(p, vec2(.41,.912), 8.0, 4.1, .049, crossing * 2.3, pixel) * breeze;
          slope += waveSlope(p, vec2(.95,-.312), 11.1, 5.1, .031, crossing, pixel);
        }
        if (surfaceDetail > 1.5) {
          slope += waveSlope(p, vec2(-.68,.733), 16.6, 6.2, .032, crossing * 2.5, pixel);
          slope += waveSlope(p, vec2(.15,.989), 23.3, 5.5, .018, crossing, pixel) * breeze;
        }
        if (surfaceDetail > 2.5) {
          slope += waveSlope(p, vec2(-.51,.86), 32.0, 7.1, .021, crossing * 2.7, pixel);
          vec2 bedGradient = vec2(dFdx(depth), dFdy(depth));
          vec2 shoreNormal = normalize(vec2(dot(bedGradient, vec2(dFdx(p.x), dFdy(p.x))),
                                            dot(bedGradient, vec2(dFdx(p.y), dFdy(p.y)))) + vec2(.0001));
          slope += shoreNormal * cos(depth * 19.5 - time * 2.25 + crossing)
                   * (.064 * shallow) * (1.0 - smoothstep(.12, .83, pixel));
        }
        vec3 normal = normalize(vec3(-slope.x, 1., -slope.y));
        vec3 eye = normalize(cameraPosition - world);
        vec3 ray = reflect(-eye, normal);
        float facing = clamp(dot(normal, eye), 0.0, 1.0);
        float fresnel = .055 + .65 * pow(1.0 - facing, 2.65);
        vec3 sky = mix(horizonFogColor(ray), skyBlue, smoothstep(-.08, .58, ray.y));
        sky *= vec3(.75, .88, .92);

        // The bank stands in the water where the picture already shows it. Where it leaves the view the sky takes over.
        vec3 reflection = sky;
        if (captured > .0) {
          if (uDirect < .5) {
            // Long waves tilt the mirror; the finest ripples only soften it.
            vec3 calm = reflect(-eye, normalize(vec3(-slope.x * .55, 1., -slope.y * .55)));
            vec3 hit = traceBank(world, calm);
            if (hit.z > 0.) reflection = mix(sky, sceneReflection(clamp(hit.xy, .004, .996), .05 + breeze * .1) * vec3(.86,.93,.93), hit.z);
          } else {
            vec2 origin = (p - shoreCenter) / shoreRadii;
            vec2 direction = ray.xz / shoreRadii;
            float a = max(dot(direction, direction), .000001);
            float b = dot(origin, direction);
            float shore = (-b + sqrt(max(0., b*b + a*(1. - dot(origin,origin))))) / a;
            vec4 clip = viewProjection * vec4(world + ray * clamp(shore, 4., 420.), 1.);
            vec2 uv = clip.xy / max(.001, clip.w) * .5 + .5;
            vec2 edge = min(uv, 1. - uv);
            float onScreen = smoothstep(.015, .14, min(edge.x, edge.y)) * step(.001, clip.w);
            float bankWeight = onScreen * mix(.29, .47, smoothstep(.25, .78, 1.0 - facing));
            if (bankWeight > .001) reflection = mix(sky, sceneReflection(clamp(uv, .021, .979), .58 + breeze*.21), bankWeight);
          }
        }

        vec3 deep = mix(vec3(.025,.077,.076), vec3(.008,.022,.044), waterNight);
        vec3 silt = mix(vec3(.115,.142,.078), vec3(.026,.043,.048), waterNight);
        float bottomGrain = sin(dot(p, vec2(2.0,-1.58)) + crossing * 4.) * sin(dot(p, vec2(.71,2.97)));
        vec3 body = mix(deep, silt * (1.0 + bottomGrain * .10), shallow);
        body *= 1.0 + (slope.x * .65 + slope.y * .79) * (1.22 - waterNight * .55);
        vec3 water = mix(body, reflection, fresnel);
        vec3 halfRay = normalize(eye + normalize(uSunDir));
        float glint = pow(max(dot(normal, halfRay), 0.), mix(110., 215., breeze));
        float glintBroad = pow(max(dot(normal, halfRay), 0.), 26.);
        vec3 shimmer = mix(vec3(.88,.63,.34), vec3(.48,.65,.88), waterNight);
        water += shimmer * (glint * .64 + glintBroad * .065) * (1. - waterNight * .71);
        // Small near-bank highlights catch the same directional ripples without drawing a foam ring.
        float rimSparkle = pow(max(0., cos(depth * 20.5 - time * 2.25 + crossing)), 5.);
        water += vec3(.075,.092,.065) * rimSparkle * shallow * (.62 - waterNight * .42)
                 * (1. - smoothstep(.08,.60,pixel)) * step(2.5, surfaceDetail);
        water = applyHorizonFog(water, vFogWorldPos);
        gl_FragColor = vec4(water, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const water = new Mesh(geometry, material);
  water.renderOrder = -10;
  water.name = 'Campus Pond water';
  const size = new Vector2(), cameraMatrix = new Matrix4(), frustum = new Frustum();
  const shoreCenter = material.uniforms.shoreCenter!.value as Vector2;
  let frame: FramebufferTexture | undefined, lastCapture = -Infinity, reflectionsEnabled = true;
  water.onBeforeRender = (renderer, _scene, camera) => {
    if (!reflectionsEnabled) {
      material.uniforms.captured!.value = 0;
      return;
    }
    const dx = camera.position.x - shoreCenter.x, dz = camera.position.z - shoreCenter.y;
    if (dx * dx + dz * dz > 350 * 350) {
      material.uniforms.captured!.value = 0;
      return;
    }
    cameraMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(cameraMatrix);
    if (!frustum.intersectsSphere(geometry.boundingSphere!)) {
      material.uniforms.captured!.value = 0;
      return;
    }
    const target = renderer.getRenderTarget();
    if (target) size.set(target.width, target.height);
    else renderer.getDrawingBufferSize(size);
    const type = target?.texture.type ?? UnsignedByteType;
    if (!frame || size.x !== frame.image.width || size.y !== frame.image.height || type !== frame.type) {
      frame?.dispose();
      frame = new FramebufferTexture(size.x, size.y);
      frame.type = type;
      frame.minFilter = frame.magFilter = LinearFilter;
      material.uniforms.frameTexel!.value.set(1 / size.x, 1 / size.y);
      material.uniforms.campus!.value = frame;
      lastCapture = -Infinity;
    }
    const capturedView = material.uniforms.viewProjection!.value as Matrix4;
    // On the canvas a stationary view reuses the pixels between four foliage refreshes per second.
    if (target || !capturedView.equals(cameraMatrix) || time.value - lastCapture >= .25 || time.value === 0) {
      renderer.copyFramebufferToTexture(frame);
      capturedView.copy(cameraMatrix);
      material.uniforms.captured!.value = 1;
      lastCapture = time.value;
    }
  };
  return {
    water,
    time,
    setSurfaceQuality(detail: SurfaceDetail, reflections: boolean) {
      material.uniforms.surfaceDetail!.value = detail;
      if (reflections === reflectionsEnabled) return;
      reflectionsEnabled = reflections;
      lastCapture = -Infinity;
      if (!reflections) {
        material.uniforms.captured!.value = 0;
        material.uniforms.campus!.value = null;
        frame?.dispose();
        frame = undefined;
      }
    },
    dispose() { geometry.dispose(); material.dispose(); depthMap.dispose(); frame?.dispose(); },
  };
}

export function createPond(data: TerrainData, ground: (x: number, z: number) => number) {
  const group = new Group();
  group.name = 'Campus Pond and bank fires';
  const water = createWater(data, ground), bank = createBankFires(ground);
  group.add(water.water, bank.group);
  return {
    group,
    fires: bank.fires,
    setSurfaceQuality: water.setSurfaceQuality,
    update(seconds: number, focus: Vector3) {
      const center = water.water.material.uniforms.shoreCenter!.value as Vector2;
      const dx = focus.x - center.x, dz = focus.z - center.y;
      water.water.visible = dx * dx + dz * dz <= 1250 * 1250;
      water.time.value = seconds;
      bank.update(seconds, focus);
    },
    dispose() { water.dispose(); bank.dispose(); group.clear(); },
  };
}
