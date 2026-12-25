import {
  AdditiveBlending, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry,
  Float32BufferAttribute, Group, InstancedMesh, MeshLambertMaterial, Object3D, PlaneGeometry,
  PointLight, Points, ShaderMaterial, Vector3,
} from 'three';
import { patchHorizonFog } from '../engine/horizon-fog';
import type { Point } from './geodata';

// Open patches on the west, east and north banks, checked against both road widths and footprints.
export const BANKS: Point[] = [[-4, -41], [39, -68], [4, -217], [-16, -137]];
const TAU = Math.PI * 2;

export function createBankFires(ground: (x: number, z: number) => number) {
  const group = new Group();
  const fires = BANKS.map(([x, z]) => new Vector3(x, ground(x, z), z));
  const surface = patchHorizonFog(new MeshLambertMaterial({ flatShading: true }), { rough: 0.92, grain: 0.7 });
  const stones = new InstancedMesh(new DodecahedronGeometry(1), surface, fires.length * 13);
  const logs = new InstancedMesh(new CylinderGeometry(.125, .16, 1.4, 7), surface, fires.length * 5);
  const clock = { value: 0 };
  const flameMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: true,
    uniforms: { time: clock },
    vertexShader: `
      uniform float time;
      varying vec2 flameUV;
      varying float seed;
      void main() {
        flameUV = uv;
        vec3 center = instanceMatrix[3].xyz;
        seed = dot(center.xz, vec2(2.7, 1.9));
        float sway = sin(time * 4.7 + seed) * .08 + sin(time * 8.2 - seed) * .045;
        vec4 mv = modelViewMatrix * vec4(center, 1.);
        mv.xy += vec2(position.x * instanceMatrix[0].x + sway * uv.y * uv.y,
                      uv.y * instanceMatrix[1].y * (1. + .09 * sin(time * 7. + seed)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec2 flameUV;
      varying float seed;
      uniform float time;
      void main() {
        float y = flameUV.y;
        float x = (flameUV.x - .5) * 2. + .23 * y * sin(y * 8. - time * 4. + seed);
        float radius = .93 * pow(max(0., 1. - y), .72) * smoothstep(-.19, .19, y);
        float body = 1. - smoothstep(radius * .58, radius, abs(x));
        float core = (1. - smoothstep(.03, .67, abs(x) + y * .83));
        float alpha = body * smoothstep(0., .10, y) * (1. - smoothstep(.9, 1., y));
        if (alpha < .025) discard;
        gl_FragColor = vec4(mix(vec3(2.6, .30, .025), vec3(4.6, 3.1, .95), core), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const flames = new InstancedMesh(new PlaneGeometry(1, 1, 1, 4), flameMaterial, fires.length * 6);
  stones.name = 'Fieldstone rings and ash'; logs.name = 'Stacked firewood'; flames.name = 'Firelight';
  logs.receiveShadow = stones.receiveShadow = true;
  const pose = new Object3D(), color = new Color(), up = new Vector3(0, 1, 0);
  const a = new Vector3(), b = new Vector3(), axis = new Vector3();
  const emberPositions: number[] = [], emberSeeds: number[] = [];
  fires.forEach((fire, site) => {
    pose.position.copy(fire);
    pose.rotation.set(0, site, 0);
    pose.scale.set(1.35, .13, 1.32);
    pose.updateMatrix();
    stones.setMatrixAt(site * 13, pose.matrix);
    stones.setColorAt(site * 13, color.set('#322823'));
    for (let i = 0; i < 12; i++) {
      const theta = i * TAU / 12 + site;
      const x = fire.x + 1.19 * Math.cos(theta), z = fire.z + 1.19 * Math.sin(theta);
      pose.position.set(x, ground(x, z) + .10, z);
      pose.rotation.set(.21 * Math.cos(i), -theta, .19 * Math.sin(i));
      pose.scale.set(.28 + .05 * Math.sin(i * 2), .22 + .035 * Math.cos(i), .36);
      pose.updateMatrix();
      stones.setMatrixAt(site * 13 + 1 + i, pose.matrix);
      stones.setColorAt(site * 13 + 1 + i, color.setHSL(.068, .09, .28 + .075 * Math.sin(i + site)));
    }
    for (let i = 0; i < 5; i++) {
      const theta = site * .8 + (i < 2 ? 0 : i < 4 ? 1.5 : .3);
      const offset = i === 4 ? 0 : i % 2 ? .27 : -.27;
      const dx = Math.cos(theta), dz = Math.sin(theta);
      const x = fire.x - dz * offset, z = fire.z + dx * offset;
      const lift = .20 + Math.floor(i / 2) * .20;
      a.set(x - .71 * dx, 0, z - .71 * dz); a.y = ground(a.x, a.z) + lift;
      b.set(x + .71 * dx, 0, z + .71 * dz); b.y = ground(b.x, b.z) + lift + .04 * Math.sin(i);
      pose.position.addVectors(a, b).multiplyScalar(.5);
      pose.quaternion.setFromUnitVectors(up, axis.subVectors(b, a).normalize());
      pose.scale.set(1, 1, 1);
      pose.updateMatrix();
      logs.setMatrixAt(site * 5 + i, pose.matrix);
      logs.setColorAt(site * 5 + i, color.set(i % 2 ? '#462a1e' : '#65402b'));
    }
    pose.rotation.set(0, 0, 0);
    for (let i = 0; i < 6; i++) {
      const ring = i === 0 ? 0 : .30, theta = i * 2.4 + site;
      pose.position.set(fire.x + ring * Math.cos(theta), fire.y + .22, fire.z + ring * Math.sin(theta));
      pose.scale.set(i === 0 ? 1.02 : .63, i === 0 ? 1.65 : 1.08 + .23 * Math.sin(theta), 1);
      pose.updateMatrix();
      flames.setMatrixAt(site * 6 + i, pose.matrix);
    }
    for (let i = 0; i < 22; i++) {
      emberPositions.push(fire.x, fire.y + .56, fire.z);
      emberSeeds.push((i + .37 * site) / 22, (i * .618034 + site * .39) % 1);
    }
  });

  const emberGeometry = new BufferGeometry();
  emberGeometry.setAttribute('position', new Float32BufferAttribute(emberPositions, 3));
  emberGeometry.setAttribute('seed', new Float32BufferAttribute(emberSeeds, 2));
  emberGeometry.computeBoundingSphere();
  emberGeometry.boundingSphere!.radius += 4;
  const emberMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: true,
    uniforms: { time: clock, viewportHeight: { value: 700 } },
    vertexShader: `
      attribute vec2 seed;
      uniform float time, viewportHeight;
      varying float light;
      void main() {
        float age = fract(seed.x + time * (.31 + .22 * seed.y));
        float angle = seed.y * 31. + age * 4.;
        vec3 spark = position + vec3(.58 * age + (.12 + .27 * age) * cos(angle),
                                     age * (1.7 + 1.6 * seed.y), (.14 + .23 * age) * sin(angle));
        vec4 mv = modelViewMatrix * vec4(spark, 1.);
        light = smoothstep(0., .12, age) * (1. - smoothstep(.46, 1., age));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(viewportHeight * projectionMatrix[1][1] * .023 / max(.1, -mv.z), 1., 5.);
      }`,
    fragmentShader: `
      varying float light;
      void main() {
        float disc = 1. - smoothstep(.15, .5, length(gl_PointCoord - .5));
        gl_FragColor = vec4(5., 1.6, .19, disc * light);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const embers = new Points(emberGeometry, emberMaterial);
  embers.name = 'Rising pond fire embers';
  embers.onBeforeRender = renderer => {
    emberMaterial.uniforms.viewportHeight!.value = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
  };
  const lights = [new PointLight('#ff7929', 0, 15), new PointLight('#ff7929', 0, 15)];
  group.add(stones, logs, flames, embers, ...lights);
  const nearest = [...fires];
  return {
    group, fires,
    update(seconds: number, focus: Vector3) {
      clock.value = seconds;
      nearest.sort((left, right) => left.distanceToSquared(focus) - right.distanceToSquared(focus));
      const nearestSq = nearest[0]!.distanceToSquared(focus);
      const nearFx = nearestSq <= 550 * 550;
      const nearProps = nearestSq <= 750 * 750;
      flames.visible = embers.visible = nearFx;
      stones.visible = logs.visible = nearProps;
      const lit = nearestSq <= 50 * 50;
      lights.forEach((light, i) => {
        const fire = nearest[i]!;
        light.position.copy(fire); light.position.y += 1.05;
        if (!lit) { light.intensity = 0; return; }
        const phase = seconds * 5 + fire.z;
        light.intensity = 29 + 2.9 * Math.sin(phase) + 1.6 * Math.sin(phase * 2.17);
      });
    },
    dispose() {
      for (const mesh of [stones, logs, flames]) { mesh.geometry.dispose(); mesh.dispose(); }
      surface.dispose(); flameMaterial.dispose(); emberGeometry.dispose(); emberMaterial.dispose();
      for (const light of lights) light.dispose();
      group.clear();
    },
  };
}
