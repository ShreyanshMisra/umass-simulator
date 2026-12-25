import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group,
  InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial, Object3D,
  PlaneGeometry, SRGBColorSpace, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AudioSystem } from '../audio';
import { HORIZON_FOG_UNIFORMS, patchHorizonFog } from '../engine/horizon-fog';
import type { createController } from '../player/controller';
import type { SecondaryPrompt } from '../player/bar';
import { createPvtaRoute } from './pvta-route';

const TIRE_RADIUS = 0.49;

type Piece = [geometry: BufferGeometry, x: number, y: number, z: number, color: string, glow?: number];
function mergePieces(pieces: Piece[]) {
  const parts = pieces.map(([raw, x, y, z, hex, glow = 0]) => {
    const g = raw.toNonIndexed().translate(x, y, z);
    raw.dispose();
    const { r, g: green, b } = new Color(hex);
    const count = g.attributes.position!.count;
    const color = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.set([r, green, b], i * 3);
    g.setAttribute('color', new Float32BufferAttribute(color, 3));
    g.setAttribute('lampGlow', new Float32BufferAttribute(new Float32Array(count).fill(glow), 1));
    return g;
  });
  const result = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return result;
}

export function createPvtaGeometry() {
  const body = mergePieces([
    [new BoxGeometry(2.54, 2.42, 11.4), 0, 1.69, 0, '#f3f2ed'],
    [new BoxGeometry(2.56, 0.38, 11.42), 0, 0.96, 0, '#22478a'],
    [new BoxGeometry(2.58, 0.11, 11.44), 0, 1.23, 0, '#e5ba39'],
    [new BoxGeometry(2.58, 0.86, 10.4), 0, 2.06, 0.07, '#233741'],
    [new BoxGeometry(2.30, 0.95, 0.035), 0, 2.11, 5.71, '#304750'],
    [new BoxGeometry(2.31, 0.71, 0.035), 0, 2.10, -5.71, '#253a42'],
    [new BoxGeometry(1.79, 0.15, 3.7), 0, 2.96, -0.9, '#d5d7d6'],
    [new BoxGeometry(2.46, 0.24, 0.12), 0, 0.54, 5.72, '#9b9fa0'],
    [new BoxGeometry(0.036, 1.9, 0.92), -1.302, 1.49, 3.68, '#2d424d'],
    [new BoxGeometry(0.042, 1.9, 0.052), -1.327, 1.49, 3.68, '#9fa4a0'],
    ...[-1, 1].flatMap(side => ([
      [new BoxGeometry(0.55, 0.26, 0.065), side * 0.81, 0.96, 5.76, '#fff0cb', 1],
      [new BoxGeometry(0.36, 0.21, 0.055), side * 0.93, 1.05, -5.75, '#d02f2c', 1],
      ...[-3.4, -1.65, 0.10, 1.85, 4.45].map(z => (
        [new BoxGeometry(0.036, 0.86, 0.052), side * 1.294, 2.06, z, '#ddddda'] satisfies Piece
      )),
    ] satisfies Piece[])),
  ]);
  const wheels = mergePieces([
    [new CylinderGeometry(TIRE_RADIUS, TIRE_RADIUS, 0.28, 10).rotateZ(Math.PI / 2), 0, 0, 0, '#232427'],
    [new CylinderGeometry(0.22, 0.22, 0.30, 7).rotateZ(Math.PI / 2), 0, 0, 0, '#84888a'],
  ]);
  return { body, wheels };
}

function labelTexture(text: string, sign: boolean) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = sign ? 128 : 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = sign ? '#f4ebd9' : '#12100b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = sign ? '#244a8b' : '#423424';
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = sign ? '#244a8b' : '#ff9e32';
  ctx.font = sign ? 'bold 44px Tahoma, sans-serif' : 'bold 30px Tahoma, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, canvas.height / 2, 228);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function createPvtaBusLoop(
  ground: (x: number, z: number) => number,
  audio: AudioSystem,
  onThanks: () => void,
  reply: (speaker: string, line: string) => void,
  nowSeconds = () => Date.now() / 1000,
) {
  const route = createPvtaRoute();
  const group = new Group();
  group.name = 'Rideable PVTA loop';
  const { body, wheels } = createPvtaGeometry();
  const rideCarried = { value: 0 };
  const base = new MeshLambertMaterial({ vertexColors: true });
  base.onBeforeCompile = shader => {
    shader.uniforms.uBusNight = HORIZON_FOG_UNIFORMS.uNight;
    shader.vertexShader = 'attribute float lampGlow; varying float vLampGlow;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vLampGlow = lampGlow;',
    );
    shader.fragmentShader = 'uniform float uBusNight; varying float vLampGlow;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vLampGlow * uBusNight * 1.9;',
    );
  };
  base.customProgramCacheKey = () => 'pvta-lamps';
  patchHorizonFog(base, { rough: 0.34, carried: rideCarried });
  const headsign = labelTexture('B43 / 30 / 31', false);
  const stopLabel = labelTexture('PVTA STOP', true);
  const signMaterial = patchHorizonFog(new MeshBasicMaterial({ map: headsign ?? null, color: headsign ? '#fff' : '#ff9e32', toneMapped: false }));
  // LEDs, a little brighter than white paper so they glow.
  signMaterial.color.multiplyScalar(1.7);
  const stopMaterial = patchHorizonFog(new MeshLambertMaterial({ map: stopLabel ?? null }), { rough: 0.45 });

  const busesMesh = new InstancedMesh(body, base, 2);
  const wheelMesh = new InstancedMesh(wheels, base, 8);
  const signs = new InstancedMesh(new PlaneGeometry(2, 0.34), signMaterial, 2);
  // Pole and plate share one draw call. The pole takes its colour from the label's blue border.
  const pole = new BoxGeometry(0.075, 2.65, 0.075).translate(0, 1.325, 0), plate = new BoxGeometry(0.72, 0.42, 0.065).translate(0, 2.48, 0);
  const poleUv = pole.getAttribute('uv');
  for (let i = 0; i < poleUv.count; i++) poleUv.setXY(i, 0.01, 0.01);
  const stops = new InstancedMesh(mergeGeometries([pole, plate])!, stopMaterial, route.stops.length);
  pole.dispose();
  plate.dispose();
  for (const mesh of [busesMesh, wheelMesh, signs]) mesh.frustumCulled = false;
  group.add(busesMesh, wheelMesh, signs, stops);

  const pose = new Object3D(), detail = new Object3D(), matrix = new Matrix4();
  const curbVector = new Vector3();
  const buses = [0, route.secondPhase].map(phase => ({
    phase, detailsVisible: false, x: 0, y: 0, z: 0, fx: 0, fz: 1, speed: 0, stop: undefined as string | undefined,
  }));
  let elapsed = 0;
  const hiddenDetail = new Matrix4().makeScale(0, 0, 0);
  let rider: typeof buses[number] | undefined;
  let priorCurb: [number, number] | undefined;
  let curbSearchAt = -Infinity;
  let lastThanks = -Infinity;

  route.stops.forEach(({ distance }, i) => {
    const { x, z, fx, fz } = route.positionAt(distance);
    const px = x - fz * 4.8 + fx * 4, pz = z + fx * 4.8 + fz * 4;
    const y = ground(px, pz);
    detail.position.set(px, y, pz);
    detail.rotation.set(0, Math.atan2(fx, fz), 0);
    detail.updateMatrix();
    stops.setMatrixAt(i, detail.matrix);
  });

  function findCurb(bus: typeof buses[number], player: ReturnType<typeof createController>) {
    const { x, z, fx, fz } = bus;
    for (const outward of [4.0, 5.4, 6.8, 8.2]) {
      for (const along of [2.8, 0, -2.8]) {
        const candidate = player.clearSpot(x - fz * outward + fx * along, z + fx * outward + fz * along, 0);
        if (candidate) return candidate;
      }
    }
  }

  function update(dt: number, player?: ReturnType<typeof createController>) {
    elapsed += dt;
    rideCarried.value = rider ? 1 : 0;
    const clock = nowSeconds() % route.cycle;
    if (rider && player && !player.state.ridingBus) clearRide();
    let detailsChanged = false;
    for (const [i, bus] of buses.entries()) {
      const trip = route.atTime(clock + bus.phase);
      const p = route.positionAt(trip.distance);
      const y = ground(p.x, p.z);
      if (trip.stop && trip.stop !== bus.stop && player && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 18) audio.playBusChime();
      Object.assign(bus, p, { y, stop: trip.stop, speed: trip.speed });
      const close = !player || (p.x - player.pos.x) ** 2 + (p.z - player.pos.z) ** 2 <= 260 ** 2;
      const pitch = close ? Math.atan2(ground(p.x + p.fx * 3, p.z + p.fz * 3) - ground(p.x - p.fx * 3, p.z - p.fz * 3), 6) : 0;
      const roll = close ? Math.atan2(ground(p.x + p.fz * 1.16, p.z - p.fx * 1.16) - ground(p.x - p.fz * 1.16, p.z + p.fx * 1.16), 2.32) : 0;
      pose.position.set(p.x, y + 0.035, p.z);
      pose.rotation.set(-pitch, Math.atan2(p.fx, p.fz), roll, 'YXZ');
      pose.updateMatrix();
      busesMesh.setMatrixAt(i, pose.matrix);
      if (close || bus.detailsVisible) detailsChanged = true;
      if (!close) {
        if (!bus.detailsVisible) continue;
        bus.detailsVisible = false;
        signs.setMatrixAt(i, hiddenDetail);
        for (let j = i * 4; j < i * 4 + 4; j++) wheelMesh.setMatrixAt(j, hiddenDetail);
        continue;
      }
      bus.detailsVisible = true;
      detail.position.set(0, 2.69, 5.745);
      detail.rotation.set(0, 0, 0);
      detail.updateMatrix();
      signs.setMatrixAt(i, matrix.multiplyMatrices(pose.matrix, detail.matrix));
      let wheelIndex = i * 4;
      for (const z of [-3.35, 3.35]) for (const x of [-1.17, 1.17]) {
        detail.position.set(x, TIRE_RADIUS, z);
        detail.rotation.set(trip.distance / TIRE_RADIUS, 0, 0);
        detail.updateMatrix();
        wheelMesh.setMatrixAt(wheelIndex++, matrix.multiplyMatrices(pose.matrix, detail.matrix));
      }
    }
    busesMesh.instanceMatrix.needsUpdate = true;
    if (detailsChanged) {
      wheelMesh.instanceMatrix.needsUpdate = true;
      signs.instanceMatrix.needsUpdate = true;
    }
    if (rider && player && elapsed - curbSearchAt >= 0.65) {
      curbSearchAt = elapsed;
      priorCurb = findCurb(rider, player) ?? priorCurb;
    }
    audio.setBusEngine(rider?.speed);
  }

  function clearRide() {
    rider = undefined;
    priorCurb = undefined;
    audio.setBusEngine(undefined);
  }

  function getPrompt(player: ReturnType<typeof createController>, touch: boolean): SecondaryPrompt | undefined {
    if (rider) return {
      action: touch ? 'Hop Off' : '[E] Hop Off',
      transport: true,
      detail: touch ? rider.stop ?? '' : '[G] Thank Bus Driver',
      availableWithBeer: true,
      trigger: () => {
        if (!rider) return;
        const heading = Math.atan2(rider.fx, -rider.fz);
        const nearbyCurb = priorCurb && Math.hypot(priorCurb[0] - rider.x, priorCurb[1] - rider.z) <= 10
          ? priorCurb : undefined;
        const exit = findCurb(rider, player) ?? nearbyCurb;
        if (!exit) {
          reply('PVTA Driver', 'Hang on until we reach a clear curb.');
          return;
        }
        clearRide();
        player.resetInput();
        player.teleport(exit[0], exit[1], heading);
      },
    };
    if (player.state.mode !== 'walk' || player.state.swimming || player.state.seated) return;
    const bus = buses.find(({ x, y, z, fx, fz, speed }) => speed <= 3.5 && Math.abs(y - player.pos.y) < 1.8 &&
      Math.hypot(x + fx * 3.2 - fz * 1.3 - player.pos.x, z + fz * 3.2 + fx * 1.3 - player.pos.z) < 4.4);
    if (!bus) return;
    return {
      action: touch ? 'Hop On PVTA Bus' : '[E] Hop On PVTA Bus',
      transport: true,
      detail: bus.stop ?? 'B43 / 30 / 31',
      availableWithBeer: true,
      trigger: () => {
        if (bus.speed > 3.5 || rider) return;
        priorCurb = player.clearSpot(player.pos.x, player.pos.z, 0);
        rider = bus;
        lastThanks = curbSearchAt = -Infinity;
        curbVector.set(bus.x, bus.y, bus.z);
        player.boardBus(curbVector, Math.atan2(bus.fx, -bus.fz));
      },
    };
  }

  update(0);
  return {
    group, update, clearRide, getPrompt,
    get riding() { return Boolean(rider); },
    carryPlayer(player: ReturnType<typeof createController>, dt: number) {
      if (!rider) return;
      player.followBus(curbVector.set(rider.x, rider.y, rider.z), Math.atan2(rider.fx, -rider.fz), dt);
    },
    thankDriver() {
      if (!rider || elapsed - lastThanks < 2.8) return false;
      lastThanks = elapsed;
      audio.playBusThanks();
      reply('PVTA Driver', 'Have a great day, Minuteman!');
      onThanks();
      return true;
    },
    dispose() {
      clearRide();
      for (const mesh of [busesMesh, wheelMesh, signs, stops]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      base.dispose();
      signMaterial.dispose();
      stopMaterial.dispose();
      headsign?.dispose();
      stopLabel?.dispose();
      group.clear();
    },
  };
}
