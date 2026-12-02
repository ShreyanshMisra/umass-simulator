import { Mesh, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import { createDrunkPass } from './drunk-pass';
import { createCampusMap, type MapTravelTarget } from '../ui/campus-map';
import { createPauseMenu } from '../ui/pause-menu';
import type { HudStateInput } from '../ui';
import { createDiscovery } from '../world/discovery';
import { createController, DEFAULT_PITCH, UPWARD_SPAWN_PITCH } from '../player/controller';
import { createBarInteractions } from '../player/bar';
import { mountDrunkOverlay } from '../ui/drunk-overlay';
import { createSoundscape } from '../audio';
import { createFoliage } from '../world/foliage';
import { createPond } from '../world/pond';
import { createPondGeese } from '../world/geese';
import { createSkyBirds } from '../world/birds';
import { createStreetProps } from '../world/props';
import { createBuildings } from '../world/buildings';
import { createLandmarks, terrainCutouts } from '../world/landmarks';
import { createTerrainSystem } from '../world/terrain';
import { createSurroundings } from '../world/surroundings';
import type { TerrainData } from '../world/load-terrain';
import type { HeightmapMetadata, Point } from '../world/geodata';
import { createAutumnLighting } from './lighting';
import { TIME_LABELS, type TimeOfDay } from './horizon-fog';
import { readDebugView } from './debug-views';
import { createIntro, type CameraPose } from './intro';
import { createPerfMonitor } from './perf';
import { computeEffectiveDpr, createQualityScaler, QUALITY_LABELS } from './quality';
import { mountTitle } from '../ui/title';

export interface EngineMenuSync {
  cycleTime: () => string | undefined;
  cycleQuality: () => string | undefined;
  toggleMute: () => boolean;
  getTimeLabel: () => string;
  getQualityLabel: () => string;
  isMuted: () => boolean;
}

export function createEngine(
  container: HTMLElement,
  updateHud?: (hud: HudStateInput) => void,
  onRecordChange?: (recording: boolean) => void,
  onContextLost?: (lost: boolean) => void,
  menuSync?: EngineMenuSync,
) {
  const renderer = new WebGLRenderer({ antialias: true });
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

  let world: ReturnType<typeof createTerrainSystem> | undefined;
  let metadata: HeightmapMetadata | undefined;
  let ring: ReturnType<typeof createSurroundings> | undefined;
  let architecture: ReturnType<typeof createBuildings> | undefined;
  let landmarks: ReturnType<typeof createLandmarks> | undefined;
  let pond: ReturnType<typeof createPond> | undefined;
  let geese: ReturnType<typeof createPondGeese> | undefined;
  let birds: ReturnType<typeof createSkyBirds> | undefined;
  let foliage: ReturnType<typeof createFoliage> | undefined;
  let props: ReturnType<typeof createStreetProps> | undefined;
  let groundOrtho: Texture | undefined;
  let detailScale = 1;
  let drunkPostEnabled = true;

  let lighting: ReturnType<typeof createAutumnLighting>;
  const quality = createQualityScaler((profile, resScale) => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(computeEffectiveDpr(w, h, profile.maxDpr, profile.maxPixels, resScale));
    lighting?.setShadowQuality(profile.shadowSize, profile.shadowStride);
    pond?.setReflections(profile.reflections);
    foliage?.setDetail(profile.detailScale);
    detailScale = profile.detailScale;
    drunkPostEnabled = profile.drunkPost;
  });

  lighting = createAutumnLighting(renderer, scene, quality.profile.shadowSize);

  let player: ReturnType<typeof createController> | undefined;
  let bar: ReturnType<typeof createBarInteractions> | undefined;
  let drunkOverlay: ReturnType<typeof mountDrunkOverlay> | undefined;
  let discovery: ReturnType<typeof createDiscovery> | undefined;
  let map: ReturnType<typeof createCampusMap> | undefined;
  const mapOpen = () => map?.open === true;
  let pauseMenu: ReturnType<typeof createPauseMenu> | undefined;
  const menuOpen = () => pauseMenu?.open === true;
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
    if (!map || !player || introActive() || bar?.blackoutActive || recording || menuOpen()) return;
    player.resetInput();
    map.update(player.pos.x, player.pos.z, player.state.heading);
    map.toggle();
  }
  function toggleMenu() {
    if (!pauseMenu || !player || introActive() || bar?.blackoutActive || recording || mapOpen()) return;
    player.resetInput();
    pauseMenu.toggle();
    requestRender();
  }
  function fastTravel(target: MapTravelTarget) {
    if (!player || introActive() || bar?.blackoutActive) return;
    const [ax, az] = target.anchor;
    const clear = player.clearSpot(ax, az, 90) ?? [ax, az];
    const [tx, tz] = clear;
    // Look toward the chosen landmark/bar if offset outside it, else toward Campus Pond.
    const lookTarget: Point = Math.hypot(ax - tx, az - tz) > 2 ? [ax, az] : [-10, -45];
    const heading = Math.atan2(lookTarget[0] - tx, tz - lookTarget[1]);
    const initialPitch = /(du-bois|old-chapel|campus-pond)/i.test(target.id) ? UPWARD_SPAWN_PITCH : DEFAULT_PITCH;
    player.teleport(tx, tz, heading, initialPitch);
    if (map?.open) map.toggle();
    discovery?.update(tx, tz);
    bar?.update(0);
    lighting.update(player.pos, performance.now() / 1000, true);
    requestRender();
  }
  function mapKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.ctrlKey ||
        event.target instanceof HTMLInputElement) return;
    if (map && event.code === 'KeyM' && !recording && !menuOpen()) {
      event.preventDefault();
      toggleMap();
    } else if (event.code === 'KeyR' && !introActive() && !mapOpen() && !menuOpen()) {
      event.preventDefault();
      toggleRecord();
    } else if (event.key === 'Escape') {
      if (map?.open) {
        event.preventDefault();
        toggleMap();
      } else if (recording) {
        event.preventDefault();
        setRecording(false);
      } else if (pauseMenu && !introActive() && !bar?.blackoutActive) {
        event.preventDefault();
        toggleMenu();
      }
    }
  }
  window.addEventListener('keydown', mapKey);
  let lastTime = 0;

  let frame = 0;
  const debugView = readDebugView(location.search);
  const debugLook = new Vector3();

  const focus = new Vector3();
  function draw(target: Vector3) {
    const t0 = performance.now();
    const seconds = debugView ? 0 : t0 / 1000;
    perf.beginFrame();
    focus.copy(target);
    if (debugView && world) {
      const { x, y, z } = camera.position;
      const ground = world.sampler.getTerrainHeight(x, z);
      if (y - ground < 18) focus.set(x, ground, z);
    }
    architecture?.update(camera.position);
    foliage?.update(seconds, focus, camera.position);
    props?.update(camera.position, detailScale);
    pond?.update(seconds, focus);
    geese?.cull(camera.position);
    birds?.update(seconds);
    if (pond) {
      let nearestSquared = Infinity;
      for (const fire of pond.fires) nearestSquared = Math.min(nearestSquared, fire.distanceToSquared(focus));
      soundscape.update(focus.y, Math.sqrt(nearestSquared));
    }
    renderer.render(scene, camera);
    if (player && drunkPostEnabled) drunkPass.draw(player.state.drunkLevel, seconds);
    perf.endFrame(lighting.shadowUpdates);
    if (!debugView) {
      quality.recordFrame(performance.now() - t0);
      requestRender();
    }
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
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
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
    if (mapOpen() || menuOpen()) {
      requestRender();
      return;
    }
    bar?.update(dt);
    player.update(dt);
    geese?.update(dt, seconds, player.pos, camera.position, !bar?.blackoutActive);
    if (!bar?.blackoutActive) discovery?.update(player.pos.x, player.pos.z);
    const { drunkLevel, beers, carriedBeers, onFootballField, stadiumPulse, velocity } = player.state;
    const motionIntensity = onFootballField ? Math.min(1, Math.hypot(velocity.x, velocity.z) / 12.0) : 0;
    updateHud?.({ drunkLevel, beers, carriedBeers, onFootballField, stadiumPulse, motionIntensity, timeSec: seconds });
    lighting.update(player.pos, seconds);
    draw(player.pos);
  }

  function gameplayPose(active: NonNullable<typeof player>): CameraPose {
    const position = camera.position.clone(), quaternion = camera.quaternion.clone(), fov = camera.fov;
    camera.fov = 58;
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

  function requestRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function resize() {
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight);
    const profile = quality.profile;
    renderer.setPixelRatio(computeEffectiveDpr(width, height, profile.maxDpr, profile.maxPixels, quality.resScale));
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
    toggleMenu,
    toggleRecord,
    toggleBike: () => { if (!mapOpen() && !menuOpen() && !introActive()) player?.toggleBike(); },
    toggleView: () => { if (!mapOpen() && !menuOpen() && !introActive()) player?.toggleView(); },
    hop: () => { if (!mapOpen() && !menuOpen() && !introActive()) player?.hop(); },
    cycleTimeOfDay: () => {
      const tod = lighting.cycleTimeOfDay();
      requestRender();
      return TIME_LABELS[tod];
    },
    setTimeOfDay: (tod: TimeOfDay) => { lighting.setTimeOfDay(tod); requestRender(); },
    cycleQuality: () => {
      const mode = quality.cycle();
      requestRender();
      return QUALITY_LABELS[mode];
    },
    qualityLabel: () => quality.label,
    whenLandmarksReady: () => landmarks?.ready ?? Promise.resolve(),
    landmarkMarkers: () => landmarks?.markers ?? [],
    requestRender,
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
      const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      world = createTerrainSystem(campus.samples, metadata, roadsPaths, terrainCutouts(zones), {
        buildings,
        zones,
        size: quality.profile.landCoverSize,
        anisotropy,
      });
      ring = createSurroundings(surroundings.samples, surroundings.metadata, metadata, world.sampler);
      architecture = createBuildings(buildings, world.sampler.getTerrainHeight);
      landmarks = createLandmarks(zones, world.sampler.getTerrainHeight, architecture.material, () => {
        lighting.invalidateShadows();
        requestRender();
      }, anisotropy);
      pond = createPond(data, world.sampler.getTerrainHeight);
      pond.setReflections(quality.profile.reflections);
      geese = createPondGeese(data, world.sampler.getTerrainHeight, soundscape);
      birds = createSkyBirds();
      props = createStreetProps(data, world.sampler.getTerrainHeight);
      const fireClearings = pond.fires.map(({ x, z }): Point => [x, z]);
      foliage = createFoliage(data, world.sampler.getTerrainHeight, fireClearings);
      foliage.setDetail(quality.profile.detailScale);
      detailScale = quality.profile.detailScale;
      scene.add(pond.group, geese.group, birds.mesh, foliage.group, props.group);
      scene.add(world.object, ring, architecture.group, landmarks.group);
      if (!debugView) {
        player = createController(canvas, camera, data, world.sampler.getTerrainHeight, soundscape,
          () => mapOpen() || menuOpen() || introActive());
        scene.add(player.model, player.trailMesh);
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
          () => mapOpen() || menuOpen(),
          zones.landmarks,
        );
        scene.add(bar.object);
        discovery = createDiscovery(container, zones.discoveryZones ?? []);
        map = createCampusMap(container, data, discovery.discovered, fastTravel);
        pauseMenu = createPauseMenu(container, {
          getSelectedCharacter: () => player?.state.selectedCharacter ?? 'sam',
          isOnFootballField: () => player?.state.onFootballField ?? false,
          onSelectCharacter: (id) => {
            player?.setCharacter(id);
            player?.update(0);
            requestRender();
          },
          onOpenMap: () => toggleMap(),
          onRespawnPond: () => {
            if (!player) return;
            const spot = player.clearSpot(-20, -14, 40) ?? [-20, -14];
            player.teleport(spot[0], spot[1], -1.18, UPWARD_SPAWN_PITCH);
            player.update(0);
            requestRender();
          },
          onCycleTime: () => menuSync?.cycleTime(),
          onCycleQuality: () => menuSync?.cycleQuality(),
          onToggleMute: () => menuSync?.toggleMute() ?? false,
          getTimeLabel: () => menuSync?.getTimeLabel() ?? 'Golden',
          getQualityLabel: () => menuSync?.getQualityLabel() ?? quality.label,
          isMuted: () => menuSync?.isMuted() ?? false,
          onClose: () => requestRender(),
        });
      }
      lighting.invalidateShadows();
      perf.markTerrainReady();
      requestRender();
    },
    dispose() {
      setRecording(false);
      perf.dispose();
      quality.dispose();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      container.removeEventListener('click', unlockAudio);
      soundscape.dispose();
      window.removeEventListener('keydown', mapKey);
      title?.dispose();
      intro?.dispose();
      map?.dispose();
      pauseMenu?.dispose();
      discovery?.dispose();
      observer.disconnect();
      bar?.dispose();
      drunkOverlay?.dispose();
      player?.dispose();
      cancelAnimationFrame(frame);
      pond?.dispose();
      geese?.dispose();
      birds?.dispose();
      props?.dispose();
      foliage?.dispose();
      landmarks?.dispose();
      architecture?.dispose();
      world?.dispose();
      groundOrtho?.dispose();
      ring?.traverse(child => {
        if (child instanceof Mesh) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
          else child.material.dispose();
        }
      });
      lighting.dispose();
      drunkPass.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
