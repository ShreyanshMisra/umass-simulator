import { MathUtils, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { createSoundscape } from '../audio';
import { createFoliage } from '../world/foliage';
import { createPond } from '../world/pond';
import { createBuildings } from '../world/buildings';
import { createLandmarks, terrainCutouts } from '../world/landmarks';
import { createTerrainSystem } from '../world/terrain';
import { createSurroundings } from '../world/surroundings';
import type { TerrainData } from '../world/load-terrain';
import type { HeightmapMetadata, Point } from '../world/geodata';
import { createAutumnLighting } from './lighting';
import { readDebugView } from './debug-views';

export function createEngine(container: HTMLElement) {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'UMass Amherst terrain. Use arrow keys to pan.');
  canvas.tabIndex = 0;
  container.append(canvas);

  const soundscape = createSoundscape();
  const unlockAudio = () => { void soundscape.unlock(); };
  container.addEventListener('click', unlockAudio);

  const scene = new Scene();
  const camera = new PerspectiveCamera(58, 1, 0.5, 10000);
  const lighting = createAutumnLighting(renderer, scene);
  const controls = new MapControls(camera, canvas);
  controls.enabled = false;
  controls.listenToKeyEvents(canvas);
  controls.minDistance = 18;
  controls.maxDistance = 920;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.46;

  let world: ReturnType<typeof createTerrainSystem> | undefined;
  let metadata: HeightmapMetadata | undefined;
  let ring: ReturnType<typeof createSurroundings> | undefined;
  let architecture: ReturnType<typeof createBuildings> | undefined;
  let landmarks: ReturnType<typeof createLandmarks> | undefined;
  let pond: ReturnType<typeof createPond> | undefined;
  let foliage: ReturnType<typeof createFoliage> | undefined;
  let groundOrtho: Texture | undefined;
  let frame = 0;
  const debugView = readDebugView(location.search);
  const debugLook = new Vector3();

  const focus = new Vector3();
  function draw(target: Vector3) {
    const seconds = debugView ? 0 : performance.now() / 1000;
    // At street height the viewer is the listener. In the overhead map use the
    // point being explored so zooming out does not strand the effects in midair.
    const { x, y, z } = camera.position;
    const ground = world!.sampler.getTerrainHeight(x, z);
    if (y - ground < 18) focus.set(x, ground, z);
    else focus.copy(target);
    foliage?.update(seconds, focus);
    pond?.update(seconds, focus);
    if (pond) {
      let nearestSquared = Infinity;
      for (const fire of pond.fires) nearestSquared = Math.min(nearestSquared, fire.distanceToSquared(focus));
      soundscape.update(focus.y, Math.sqrt(nearestSquared));
    }
    renderer.render(scene, camera);
    if (!debugView) requestRender();
  }

  function render() {
    frame = 0;
    if (!world || !metadata) return;
    if (debugView) {
      const ground = world.sampler.getTerrainHeight;
      const [px, ph, pz] = debugView.position, [lx, lh, lz] = debugView.look;
      camera.position.set(px, ground(px, pz) + ph, pz);
      camera.lookAt(debugLook.set(lx, ground(lx, lz) + lh, lz));
      lighting.update(debugLook.set(lx, ground(lx, lz), lz));
      draw(debugLook);
      return;
    }
    const target = controls.target;
    const x = MathUtils.clamp(target.x, metadata.xMin, metadata.xMin + metadata.stepX * (metadata.width - 1));
    const z = MathUtils.clamp(target.z, metadata.zMin, metadata.zMin + metadata.stepZ * (metadata.height - 1));
    const y = world.sampler.getTerrainHeight(x, z);
    camera.position.x += x - target.x;
    camera.position.y += y - target.y;
    camera.position.z += z - target.z;
    target.set(x, y, z);
    camera.position.y = Math.max(camera.position.y, world.sampler.getTerrainHeight(camera.position.x, camera.position.z) + 3);
    camera.lookAt(target);
    lighting.update(target);
    draw(target);
  }

  // Coalesce animation, input, landmark loads and resize into one frame.
  function requestRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function resize() {
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    requestRender();
  }
  controls.addEventListener('change', requestRender);
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  return {
    renderer, scene, camera, soundscape,
    debugView,
    /** Resolves after every hero landmark has been built or kept its stand-in. */
    whenLandmarksReady: () => landmarks?.ready ?? Promise.resolve(),
    /** Sidewalk beer spots and other points the hero builders recorded (world space). */
    landmarkMarkers: () => landmarks?.markers ?? [],
    requestRender,
    /** Apply the baked aerial to the campus ground once it has decoded. */
    setGroundOrtho(texture: Texture) {
      if (!world) throw new Error('Terrain is not initialized.');
      groundOrtho?.dispose();
      groundOrtho = texture;
      world.setGroundOrtho(texture);
      requestRender();
    },
    setTerrain(data: TerrainData) {
      const { campus, surroundings, roadsPaths, buildings, zones } = data;
      if (world) throw new Error('Terrain already initialized.');
      metadata = campus.metadata;
      world = createTerrainSystem(campus.samples, metadata, roadsPaths, terrainCutouts(zones));
      ring = createSurroundings(surroundings.samples, surroundings.metadata, metadata, world.sampler);
      architecture = createBuildings(buildings, world.sampler.getTerrainHeight);
      // Hero models replace their stand-ins as each module loads; refresh the cached sun shadow.
      landmarks = createLandmarks(zones, world.sampler.getTerrainHeight, architecture.material, () => {
        lighting.invalidateShadows();
        requestRender();
      }, Math.min(4, renderer.capabilities.getMaxAnisotropy()));
      pond = createPond(data, world.sampler.getTerrainHeight);
      const fireClearings = pond.fires.map(({ x, z }): Point => [x, z]);
      foliage = createFoliage(data, world.sampler.getTerrainHeight, fireClearings);
      scene.add(pond.group, foliage.group);
      scene.add(world.object, ring, architecture.group, landmarks.group);
      // Look down from the northeast towards the pond and the late-afternoon southwest sky.
      controls.target.set(0, world.sampler.getTerrainHeight(0, -125), -125);
      camera.position.copy(controls.target);
      camera.position.x += 235;
      camera.position.y += 52;
      camera.position.z -= 170;
      controls.enabled = !debugView;
      controls.update();
      lighting.invalidateShadows();
      requestRender();
    },
    dispose() {
      container.removeEventListener('click', unlockAudio);
      soundscape.dispose();
      observer.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      cancelAnimationFrame(frame);
      pond?.dispose();
      foliage?.dispose();
      landmarks?.dispose();
      architecture?.dispose();
      world?.dispose();
      groundOrtho?.dispose();
      ring?.geometry.dispose();
      ring?.material.dispose();
      lighting.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
