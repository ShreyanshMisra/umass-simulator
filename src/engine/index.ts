import { PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import { createDrunkPass } from './drunk-pass';
import { createCampusMap } from '../ui/campus-map';
import { createDiscovery } from '../world/discovery';
import { createController } from '../player/controller';
import { createBarInteractions } from '../player/bar';
import { mountDrunkOverlay } from '../ui/drunk-overlay';
import { createSoundscape } from '../audio';
import { createFoliage } from '../world/foliage';
import { createPond } from '../world/pond';
import { createPondGeese } from '../world/geese';
import { createSkyBirds } from '../world/birds';
import { createBuildings } from '../world/buildings';
import { createLandmarks, terrainCutouts } from '../world/landmarks';
import { createTerrainSystem } from '../world/terrain';
import { createSurroundings } from '../world/surroundings';
import type { TerrainData } from '../world/load-terrain';
import type { HeightmapMetadata, Point } from '../world/geodata';
import { createAutumnLighting } from './lighting';
import { readDebugView } from './debug-views';
import { createIntro, type CameraPose } from './intro';
import { createPerfMonitor } from './perf';
import { mountTitle } from '../ui/title';

export function createEngine(
  container: HTMLElement,
  updateHud?: (level: number, beers: number, carriedBeers?: number) => void,
  onRecordChange?: (recording: boolean) => void,
  onContextLost?: (lost: boolean) => void,
) {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'UMass Amherst terrain. Use WASD to move and drag to look.');
  canvas.tabIndex = 0;
  container.append(canvas);
  const handleContextLost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    frame = 0;
    onContextLost?.(true);
  };
  const handleContextRestored = () => {
    onContextLost?.(false);
    lighting.invalidateShadows();
    requestRender();
  };
  canvas.addEventListener('webglcontextlost', handleContextLost);
  canvas.addEventListener('webglcontextrestored', handleContextRestored);

  const drunkPass = createDrunkPass(renderer);
  const soundscape = createSoundscape();
  const unlockAudio = () => { void soundscape.unlock(); };
  container.addEventListener('click', unlockAudio);

  const scene = new Scene();
  const camera = new PerspectiveCamera(58, 1, 0.5, 10000);
  const perf = createPerfMonitor(container, renderer, () => renderer.render(scene, camera));
  const lighting = createAutumnLighting(renderer, scene);
  let player: ReturnType<typeof createController> | undefined;
  let bar: ReturnType<typeof createBarInteractions> | undefined;
  let drunkOverlay: ReturnType<typeof mountDrunkOverlay> | undefined;
  let discovery: ReturnType<typeof createDiscovery> | undefined;
  let map: ReturnType<typeof createCampusMap> | undefined;
  const mapOpen = () => map?.open === true;
  let intro: ReturnType<typeof createIntro> | undefined;
  let title: ReturnType<typeof mountTitle> | undefined;
  const introActive = () => intro !== undefined && intro.phase !== 'done';
  const introFocus = new Vector3();
  let recording = false;
  function setRecording(next: boolean) {
    if (recording === next) return;
    recording = next;
    player?.setPortrait(recording);
    onRecordChange?.(recording);
    resize();
    requestRender();
  }
  function toggleRecord() {
    if (!player || introActive() || mapOpen()) return;
    setRecording(!recording);
  }
  function toggleMap() {
    if (!map || !player || introActive() || bar?.blackoutActive || recording) return;
    player.resetInput();
    map.update(player.pos.x, player.pos.z, player.state.heading);
    map.toggle();
  }
  function mapKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.ctrlKey ||
        event.target instanceof HTMLInputElement) return;
    if (map && event.code === 'KeyM' && !recording) {
      event.preventDefault();
      toggleMap();
    } else if (event.code === 'KeyR' && !introActive() && !mapOpen()) {
      event.preventDefault();
      toggleRecord();
    } else if (event.key === 'Escape') {
      if (map?.open) {
        event.preventDefault();
        toggleMap();
      } else if (recording) {
        event.preventDefault();
        setRecording(false);
      }
    }
  }
  window.addEventListener('keydown', mapKey);
  let lastTime = 0;

  let world: ReturnType<typeof createTerrainSystem> | undefined;
  let metadata: HeightmapMetadata | undefined;
  let ring: ReturnType<typeof createSurroundings> | undefined;
  let architecture: ReturnType<typeof createBuildings> | undefined;
  let landmarks: ReturnType<typeof createLandmarks> | undefined;
  let pond: ReturnType<typeof createPond> | undefined;
  let geese: ReturnType<typeof createPondGeese> | undefined;
  let birds: ReturnType<typeof createSkyBirds> | undefined;
  let foliage: ReturnType<typeof createFoliage> | undefined;
  let groundOrtho: Texture | undefined;
  let frame = 0;
  const debugView = readDebugView(location.search);
  const debugLook = new Vector3();

  const focus = new Vector3();
  function draw(target: Vector3) {
    const seconds = debugView ? 0 : performance.now() / 1000;
    perf.beginFrame();
    focus.copy(target);
    if (debugView && world) {
      const { x, y, z } = camera.position;
      const ground = world.sampler.getTerrainHeight(x,z);
      if (y-ground < 18) focus.set(x,ground,z);
    }
    architecture?.update(camera.position);
    foliage?.update(seconds, focus, camera.position);
    pond?.update(seconds, focus);
    geese?.cull(camera.position);
    birds?.update(seconds);
    if (pond) {
      let nearestSquared = Infinity;
      for (const fire of pond.fires) nearestSquared = Math.min(nearestSquared, fire.distanceToSquared(focus));
      soundscape.update(focus.y, Math.sqrt(nearestSquared));
    }
    renderer.render(scene, camera);
    if (player) drunkPass.draw(player.state.drunkLevel, seconds);
    perf.endFrame(lighting.shadowUpdates);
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
      lighting.update(debugLook.set(lx, ground(lx, lz), lz), 0);
      draw(debugLook);
      return;
    }
    if (!player) return;
    const now = performance.now();
    const dt = lastTime ? Math.min(.05, (now-lastTime)/1000) : 0;
    const seconds = now / 1000;
    lastTime = now;
    if (intro && introActive()) {
      intro.update(dt);
      lighting.update(intro.focus(introFocus), seconds);
      geese?.update(dt, seconds, introFocus, camera.position, false);
      draw(introFocus);
      intro.afterRender();
      return;
    }
    if (mapOpen()) {
      requestRender();
      return;
    }
    bar?.update(dt);
    player.update(dt);
    geese?.update(dt, seconds, player.pos, camera.position, !bar?.blackoutActive);
    if (!bar?.blackoutActive) discovery?.update(player.pos.x, player.pos.z);
    updateHud?.(player.state.drunkLevel, player.state.beers, player.state.carriedBeers);
    lighting.update(player.pos, seconds);
    draw(player.pos);
  }

  /** The camera pose gameplay would show this frame, without moving the camera. */
  function gameplayPose(active: NonNullable<typeof player>): CameraPose {
    const position = camera.position.clone(), quaternion = camera.quaternion.clone(), fov = camera.fov;
    camera.fov = 58; // The controller eases toward its walking FOV; a zero-length step keeps this value.
    active.update(0);
    const pose = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov };
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    return pose;
  }

  function startPlay() {
    if (!intro || !player || intro.phase !== 'attract') return;
    const active = player;
    active.model.visible = true;
    active.resetInput();
    intro.play(gameplayPose(active), () => active.resetInput());
    requestRender();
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
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  return {
    renderer, scene, camera, soundscape,
    debugView,
    toggleMap,
    toggleRecord,
    toggleBike: () => { if (!mapOpen() && !introActive()) player?.toggleBike(); },
    toggleView: () => { if (!mapOpen() && !introActive()) player?.toggleView(); },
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
      geese = createPondGeese(data, world.sampler.getTerrainHeight, soundscape);
      birds = createSkyBirds();
      const fireClearings = pond.fires.map(({ x, z }): Point => [x, z]);
      foliage = createFoliage(data, world.sampler.getTerrainHeight, fireClearings);
      scene.add(pond.group, geese.group, birds.mesh, foliage.group);
      scene.add(world.object, ring, architecture.group, landmarks.group);
      if (!debugView) {
        player = createController(canvas,camera,data,world.sampler.getTerrainHeight,soundscape,
          () => mapOpen() || introActive());
        scene.add(player.model);
        // Attract loop first; the avatar appears when the entry move starts.
        player.model.visible = false;
        intro = createIntro(camera, world.sampler.getTerrainHeight, canvas, container);
        title = mountTitle(container, startPlay);
        drunkOverlay = mountDrunkOverlay(container, () => bar?.promptAction());
        bar = createBarInteractions(
          player,
          landmarks.markers,
          world.sampler.getTerrainHeight,
          soundscape,
          drunkOverlay,
          mapOpen,
          zones.landmarks,
        );
        scene.add(bar.object);
        discovery = createDiscovery(container, zones.discoveryZones ?? []);
        map = createCampusMap(container, data, discovery.discovered);
      }
      lighting.invalidateShadows();
      perf.markTerrainReady();
      requestRender();
    },
    dispose() {
      setRecording(false);
      perf.dispose();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      container.removeEventListener('click', unlockAudio);
      soundscape.dispose();
      window.removeEventListener('keydown', mapKey);
      title?.dispose();
      intro?.dispose();
      map?.dispose();
      discovery?.dispose();
      observer.disconnect();
      bar?.dispose();
      drunkOverlay?.dispose();
      player?.dispose();
      cancelAnimationFrame(frame);
      pond?.dispose();
      geese?.dispose();
      birds?.dispose();
      foliage?.dispose();
      landmarks?.dispose();
      architecture?.dispose();
      world?.dispose();
      groundOrtho?.dispose();
      ring?.geometry.dispose();
      ring?.material.dispose();
      lighting.dispose();
      drunkPass.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
