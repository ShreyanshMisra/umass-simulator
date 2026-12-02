import {
  BufferGeometry, Color, Float32BufferAttribute, FramebufferTexture, Group, LinearFilter,
  Matrix4, Mesh, ShaderMaterial, ShapeUtils, Vector2, Vector3,
} from 'three';
import { HORIZON_FOG_GLSL, HORIZON_FOG_UNIFORMS } from '../engine/horizon-fog';
import { sampleHeight } from './elevation';
import type { TerrainData } from './load-terrain';
import { createBankFires } from './pond-fires';

function createWater(data: TerrainData) {
  const positions: number[] = [], indices: number[] = [];
  const min = new Vector2(Infinity, Infinity), max = new Vector2(-Infinity, -Infinity);
  for (const [shore, ...islands] of data.roadsPaths.pond) {
    if (!shore?.length) continue;
    const outer = shore.map(([x, z]) => new Vector2(x, z));
    const holes = islands.map(ring => ring.map(([x, z]) => new Vector2(x, z)));
    for (const point of outer) { min.min(point); max.max(point); }
    // The low shoreline samples give the water datum before the terrain sampler carves the bed.
    const heights = shore.map(([x, z]) => sampleHeight(data.campus.samples, data.campus.metadata, x, z));
    heights.sort((a, b) => a - b);
    const level = heights[Math.floor(heights.length * 0.08)]!;
    const base = positions.length / 3;
    const faces = ShapeUtils.triangulateShape(outer, holes);
    for (const { x, y: z } of [outer, ...holes].flat()) positions.push(x, level, z);
    for (const [a, b, c] of faces) indices.push(base + a!, base + c!, base + b!);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();

  const time = { value: 0 };
  const material = new ShaderMaterial({
    // Draw after opaque scenery and the sky, before transparent embers and leaves.
    transparent: true, toneMapped: true,
    uniforms: {
      ...HORIZON_FOG_UNIFORMS,
      time, campus: { value: null }, captured: { value: 0 },
      viewProjection: { value: new Matrix4() },
      shoreCenter: { value: min.clone().add(max).multiplyScalar(0.5) },
      shoreRadii: { value: max.clone().sub(min).multiplyScalar(0.5).addScalar(16) },
      skyHorizon: HORIZON_FOG_UNIFORMS.uFogHorizonSun, skyBlue: { value: new Color('#8daacb') },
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
      uniform float time, captured;
      uniform sampler2D campus;
      uniform mat4 viewProjection;
      uniform vec2 shoreCenter, shoreRadii;
      uniform vec3 skyHorizon, skyBlue;
      varying vec3 world;
      void main() {
        vec2 p = world.xz;
        // Fade waves below pixel size so the far shore remains still.
        float detail = 1. - smoothstep(.16, .95, length(fwidth(p)));
        float swell = sin(dot(p, vec2(.65, .27)) + time * .9);
        float ripple = sin(dot(p, vec2(.47, 2.8)) - time * 1.65 + swell * .9);
        float chop = sin(dot(p, vec2(1.1, 4.3)) + time * 1.8);
        vec3 normal = normalize(vec3(.016 * swell + .009 * ripple * detail, 1.,
                                     .011 * swell + (.023 * ripple + .01 * chop) * detail));
        vec3 eye = normalize(cameraPosition - world);
        vec3 ray = reflect(-eye, normal);
        vec3 sky = mix(horizonFogColor(ray), skyBlue, smoothstep(.02, .55, ray.y));
        // Intersect the reflected ray with an oval just behind the mapped bank.
        // Reproject that point into the opaque scene, which includes the actual chapel and trees.
        vec2 origin = (p - shoreCenter) / shoreRadii;
        vec2 direction = ray.xz / shoreRadii;
        float a = max(dot(direction, direction), .000001);
        float b = dot(origin, direction);
        float distanceToBank = (-b + sqrt(max(0., b*b + a*(1. - dot(origin,origin))))) / a;
        vec4 clip = viewProjection * vec4(world + ray * clamp(distanceToBank, 4., 550.), 1.);
        vec2 uv = clip.xy / max(.001, clip.w) * .5 + .5;
        // Continue the outer few pixels through the viewport edge. Fading inside the
        // viewport would leave a bright vertical band on either side of the water.
        vec2 edge = min(uv, 1. - uv);
        float onScreen = smoothstep(-.14, -.025, min(edge.x, edge.y)) * step(.001, clip.w) * captured;
        vec2 sampleUV = clamp(1. - abs(1. - abs(uv)), 0., 1.);
        vec3 frame = sRGBTransferEOTF(texture2D(campus, sampleUV)).rgb;
        vec3 reflection = mix(sky, frame, onScreen);
        float fresnel = .33 + .53 * pow(1. - max(0., dot(normal, eye)), 2.);
        vec3 water = mix(vec3(.042, .102, .101), reflection * vec3(.91,.97,.99), fresnel);
        float sun = pow(max(0., dot(ray, normalize(vec3(-.812,.259,.523)))), 310.);
        water += vec3(1., .64, .27) * sun * (.32 + .2 * ripple * detail);
        water = applyHorizonFog(water, vFogWorldPos);
        gl_FragColor = vec4(water, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const water = new Mesh(geometry, material);
  water.renderOrder = -10;
  water.name = 'Campus Pond water';
  const size = new Vector2(), cameraMatrix = new Matrix4();
  let frame: FramebufferTexture | undefined, lastCapture = -Infinity;
  water.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(size);
    if (!frame || size.x !== frame.image.width || size.y !== frame.image.height) {
      frame?.dispose();
      frame = new FramebufferTexture(size.x, size.y);
      frame.minFilter = frame.magFilter = LinearFilter;
      material.uniforms.campus!.value = frame;
      lastCapture = -Infinity;
    }
    cameraMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const capturedView = material.uniforms.viewProjection!.value as Matrix4;
    // A stationary view reuses the pixels between four foliage refreshes per second.
    if (!capturedView.equals(cameraMatrix) || time.value - lastCapture >= .25 || time.value === 0) {
      renderer.copyFramebufferToTexture(frame);
      capturedView.copy(cameraMatrix);
      material.uniforms.captured!.value = 1;
      lastCapture = time.value;
    }
  };
  return { water, time, dispose() { geometry.dispose(); material.dispose(); frame?.dispose(); } };
}

export function createPond(data: TerrainData, ground: (x: number, z: number) => number) {
  const group = new Group();
  group.name = 'Campus Pond and bank fires';
  const water = createWater(data), bank = createBankFires(ground);
  group.add(water.water, bank.group);
  return {
    group, fires: bank.fires,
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
