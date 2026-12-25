import { createFrameMetrics } from './frame-metrics';
import { amherstTimeOfDay } from './amherst-time';
import { drawPostcard } from '../ui/postcard';
import { loadPlace, loadTimeChoice, savePlace, saveTimeChoice, TIME_CHOICES, type TimeChoice } from './session';
import type { createStudents } from '../world/students';
import { createUCard } from '../world/ucard';
import { loadSeason, saveSeason, type Season } from './season';
import { createPvtaBusLoop } from '../world/pvta-bus';
import { createVendingMachines } from '../world/vending-machines';
import { COURT_ID } from '../world/landmarks/basketball-layout';
import type { createLectureTrial } from '../player/time-trial';
import { LECTURE_START } from '../player/lecture-route';
import { deliverPostcard } from '../ui/postcard-share';
import { Mesh, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import { createDrunkPass } from './drunk-pass';
import { updateFigureShadows, type Body } from './figure-shadows';
import { createRenderPipeline, STILL_FRAMES } from './render-pipeline';
import { createSurfaceMaps } from './surface-maps';
import { createCampusMap } from '../ui/campus-map';
import { createDestinations, previousStop, viewpointUrl, type MapTravelTarget } from '../world/destinations';
import { createPauseMenu } from '../ui/pause-menu';
import type { HudStateInput } from '../ui';
import { createPassport } from '../world/passport';
import { createDiscovery } from '../world/discovery';
import { createController, UPWARD_SPAWN_PITCH } from '../player/controller';
import { createBarInteractions } from '../player/bar';
import { createSportsInteractions } from '../player/sports';
import type { createRecRoom } from '../world/rec-room';
import { createNpcSystem } from '../world/npcs';
import { mountDrunkOverlay } from '../ui/drunk-overlay';
import { createSoundscape } from '../audio';
import { createFoliage } from '../world/foliage';
import { prefetchDetailedTrees } from '../world/foliage/detailed-trees';
import { createPond } from '../world/pond';
import { createPondGeese } from '../world/geese';
import { createSkyBirds } from '../world/birds';
import { createStreetProps } from '../world/props';
import { createSignboards, SIGN_CLEARINGS } from '../world/signboards';
import { LandmarkPhysics } from '../player/landmark-physics';
import { createBuildings } from '../world/buildings';
import { createLandmarks, terrainCutouts, toWorld } from '../world/landmarks';
import { createTerrainSystem } from '../world/terrain';
import { buildRoadsInWorker } from '../world/road-job';
import { createSurroundings } from '../world/surroundings';
import type { LawnMaps } from '../world/terrain-palette';
import type { TerrainData } from '../world/load-terrain';
import type { HeightmapMetadata, Point } from '../world/geodata';
import { createAutumnLighting } from './lighting';
import { HORIZON_FOG_UNIFORMS, TIME_LABELS, type TimeOfDay } from './horizon-fog';
import { readDebugView } from './debug-views';
import { createBuildPause } from './build-steps';
import type { SelectableCharacterId } from '../player';
import { createIntro, type CameraPose } from './intro';
import { createPerfMonitor } from './perf';
import { isMobileClient, computeEffectiveDpr, createQualityScaler, QUALITY_LABELS, QUALITY_ORDER, type QualityMode, type QualityProfile } from './quality';
import { mountTitle } from '../ui/title';
import { createStatsTracker } from '../stats/tracker';
import { planFastTravel } from '../world/fast-travel';

export interface EngineMenuSync {
  onEnterGame?: (canvas: HTMLCanvasElement) => void;
  cycleTime: () => string | undefined;
  toggleMute: () => boolean;
  syncTimeLabel?: (label: string) => void;
  getTimeLabel: () => string;
  syncQualityLabel: (label: string) => void;
  isMuted: () => boolean;
}

export function createRenderer(): WebGLRenderer {
  // The render pipeline smooths edges over time, so the canvas needs no multisampling of its own.
  return new WebGLRenderer({ antialias: false });
}

export function createEngine(
  renderer: WebGLRenderer,
  container: HTMLElement,
  updateHud?: (hud: HudStateInput) => void,
  onRecordChange?: (recording: boolean) => void,
  onContextLost?: (lost: boolean) => void,
  menuSync?: EngineMenuSync,
) {
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', 'UMass Amherst terrain. Use WASD to move and drag to look.');
  canvas.tabIndex = 0;
  container.append(canvas);
  const handleContextLost = (event: Event) => {
    event.preventDefault();
    resolveFirstFrame();
    cancelAnimationFrame(frame);
    frame = 0;
    onContextLost?.(true);
  };
  const handleContextRestored = () => {
    onContextLost?.(false);
    surfaceMaps.rebake();
    pipeline.restore();
    lighting.restore();
    redraw();
  };
  canvas.addEventListener('webglcontextlost', handleContextLost);
  canvas.addEventListener('webglcontextrestored', handleContextRestored);

  const drunkPass = createDrunkPass(renderer);
  const soundscape = createSoundscape();
  const unlockAudio = () => { void soundscape.unlock(); };
  container.addEventListener('click', unlockAudio);

  const debugView = readDebugView(location.search);
  const previewOptions = new URLSearchParams(location.search);
  const animatePreview = Boolean(debugView && previewOptions.get('animate') === '1');
  const previewQuality = debugView && QUALITY_ORDER.find(mode => mode === previewOptions.get('quality'));
  const previewTod = debugView ? (['golden', 'sunset', 'night'].includes(previewOptions.get('tod') ?? '') ? previewOptions.get('tod') as TimeOfDay : undefined) : undefined;
  const previewSeason = debugView ? (previewOptions.get('season') === 'winter' ? 'winter' : previewOptions.get('season') === 'fall' ? 'fall' : undefined) : undefined;

  let season = previewSeason ?? loadSeason();
  HORIZON_FOG_UNIFORMS.uSnow.value = season === 'winter' ? 1 : 0;
  /** The world stands still behind the map, menu and dialogs. Frames left to draw until its picture has settled. */
  let stillFrames = 0;

  const scene = new Scene();
  const camera = new PerspectiveCamera(58, 1, 0.5, 10000);
  const pipeline = createRenderPipeline(renderer, scene, camera);
  const surfaceMaps = createSurfaceMaps(renderer);
  const perf = createPerfMonitor(container, renderer, () => pipeline.render());

  let world: ReturnType<typeof createTerrainSystem> | undefined;
  let metadata: HeightmapMetadata | undefined;
  let ring: ReturnType<typeof createSurroundings> | undefined;
  let architecture: ReturnType<typeof createBuildings> | undefined;
  let landmarks: ReturnType<typeof createLandmarks> | undefined;
  let pond: ReturnType<typeof createPond> | undefined;
  let geese: ReturnType<typeof createPondGeese> | undefined;
  let birds: ReturnType<typeof createSkyBirds> | undefined;
  let foliage: ReturnType<typeof createFoliage> | undefined;
  let vending: ReturnType<typeof createVendingMachines> | undefined;
  let busLoop: ReturnType<typeof createPvtaBusLoop> | undefined;
  let props: ReturnType<typeof createStreetProps> | undefined;
  let signs: ReturnType<typeof createSignboards> | undefined;
  let groundOrtho: Texture | undefined;
  let lawnMaps: LawnMaps | undefined;
  let detailScale = 1;
  let drunkPostEnabled = true;

  let lighting: ReturnType<typeof createAutumnLighting>;
  function applyLightingQuality(profile: QualityProfile) {
    const spec = profile.preset === 'low' ? 0 : profile.preset === 'medium' ? 1 : 2;
    HORIZON_FOG_UNIFORMS.uSpecQuality.value = spec;
    pipeline.configure({ tier: profile.post, scale: profile.renderScale });
    lighting?.setReflections(spec > 0);
    lighting?.setShadowQuality(profile.shadowSize, profile.shadowStride, isMobileClient() || spec < 2 ? 5 : 3.5);
  }
  const quality = createQualityScaler((profile, resScale) => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(computeEffectiveDpr(w, h, profile.maxDpr, profile.maxPixels, resScale));
    applyLightingQuality(profile);
    pond?.setSurfaceQuality(profile.surfaceDetail, profile.reflections);
    world?.setSurfaceDetail(profile.surfaceDetail);
    foliage?.setDetail(profile.detailScale);
    students?.setDetail(isMobileClient() ? 0.6 : profile.detailScale);
    detailScale = profile.detailScale;
    drunkPostEnabled = profile.drunkPost;
    pauseMenu?.syncGraphics();
  }, previewQuality || undefined);
  // Learn the display's refresh rate while the campus loads, before any frame is judged against it.
  let lastTick = performance.now(), ticks = 0;
  requestAnimationFrame(function measure(now) {
    quality.recordIdle(now - lastTick);
    lastTick = now;
    if (!disposed && ++ticks < 72) requestAnimationFrame(measure);
  });

  lighting = createAutumnLighting(renderer, scene, quality.profile.shadowSize);
  applyLightingQuality(quality.profile);
  if (previewTod) lighting.setTimeOfDay(previewTod);
  // Tiers that show the detailed trees fetch their meshes now, alongside the world data, not after setTerrain.
  if (quality.profile.detailScale >= 1) prefetchDetailedTrees().catch(() => undefined);

  let player: ReturnType<typeof createController> | undefined;
  let bar: ReturnType<typeof createBarInteractions> | undefined;
  let sports: ReturnType<typeof createSportsInteractions> | undefined;
  let npcs: ReturnType<typeof createNpcSystem> | undefined;
  let drunkOverlay: ReturnType<typeof mountDrunkOverlay> | undefined;
  let discovery: ReturnType<typeof createDiscovery> | undefined;
  let map: ReturnType<typeof createCampusMap> | undefined;
  const mapOpen = () => map?.open === true;
  let lecture: ReturnType<typeof createLectureTrial> | undefined;
  let recRoom: ReturnType<typeof createRecRoom> | undefined;
  const sceneActive = () => npcs?.kegStandActive === true || recRoom?.active === true;
  const interactionOpen = () => lecture?.open === true || drunkOverlay?.offerOpen === true;
  let pauseMenu: ReturnType<typeof createPauseMenu> | undefined;
  let students: ReturnType<typeof createStudents> | undefined;
  const menuOpen = () => pauseMenu?.open === true;
  let intro: ReturnType<typeof createIntro> | undefined;
  let presence: ReturnType<typeof import('../presence/client').connectPresence>;
  const stats = createStatsTracker();
  const ucard = createUCard();
  const passport = createPassport(title => discovery?.stampEarned(title));
  let disposed = false;
  let title: ReturnType<typeof mountTitle> | undefined;
  const introActive = () => intro !== undefined && intro.phase !== 'done';
  const introFocus = new Vector3();
  let recording = false;
  let snapRequested = false;

  async function capturePostcard(source: HTMLCanvasElement) {
    if (player && map) map.update(player.pos.x, player.pos.z, player.state.heading);
    const place = map?.place(player?.overlook?.id ?? map.nearestPlaceId())?.name ?? 'UMass Amherst';
    const card = await drawPostcard(source, place, ucard.line);
    card?.toBlob(blob => {
      if (!blob || disposed) return;
      if (!debugView) passport.award('postcard');
      void deliverPostcard(blob, `umass-simulator-${lighting.timeOfDay}.png`, container);
    }, 'image/png');
  }
  function snapPostcard() {
    if (!world || building) return;
    snapRequested = true;
    stats.recordPostcard();
    requestRender();
  }

  function setRecording(next: boolean) {
    if (recording === next) return;
    recording = next;
    player?.setPortrait(recording);
    onRecordChange?.(recording);
    resize();
    requestRender();
  }
  function toggleRecord() {
    if (lecture?.active || interactionOpen()) return;
    if (!player || introActive() || mapOpen()) return;
    setRecording(!recording);
  }
  function toggleMap() {
    if (interactionOpen() || sceneActive()) return;
    if (!map || !player || introActive() || bar?.blackoutActive || recording || menuOpen()) return;
    player.resetInput();
    map.update(player.pos.x, player.pos.z, player.state.heading);
    map.toggle();
  }
  function openPassport() {
    if (!map || !player || introActive() || bar?.blackoutActive) return;
    if (!mapOpen()) toggleMap();
    if (mapOpen()) map.togglePassport();
  }
  function toggleMenu(graphics = false) {
    if (interactionOpen() || sceneActive()) return;
    if (!pauseMenu || !player || introActive() || bar?.blackoutActive || recording || mapOpen()) return;
    player.resetInput();
    if (graphics) pauseMenu.openGraphics();
    else pauseMenu.toggle();
    requestRender();
  }
  function setSeason(next: Season) {
    if (next === season) return;
    season = next;
    saveSeason(season);
    HORIZON_FOG_UNIFORMS.uSnow.value = season === 'winter' ? 1 : 0;
    player?.setWinterSnow(season === 'winter');
    if (!busLoop?.riding) player?.update(0);
    redraw();
  }

  function setQuality(mode: QualityMode) {
    quality.setMode(mode);
    menuSync?.syncQualityLabel(quality.label);
    redraw();
  }
  /** The chosen light. "Amherst" follows the real sky over campus. */
  let timeChoice: TimeChoice = 'golden', skyChecked = 0;
  const timeLabel = () => timeChoice === 'amherst' ? 'Amherst Now' : TIME_LABELS[timeChoice];
  function setTime(choice: TimeChoice) {
    timeChoice = choice;
    lighting.setTimeOfDay(choice === 'amherst' ? amherstTimeOfDay() : choice);
    students?.setTimeOfDay(lighting.timeOfDay);
    menuSync?.syncTimeLabel?.(timeLabel());
    redraw();
  }
  function followSky(now: number) {
    if (timeChoice !== 'amherst' || now - skyChecked < 30_000) return;
    skyChecked = now;
    if (amherstTimeOfDay() !== lighting.timeOfDay) setTime('amherst');
  }

  function rememberPlace() {
    if (!player || !map || introActive() || debugView || sceneActive() || bar?.blackoutActive) return;
    const { x, z } = player.pos;
    map.update(x, z, player.state.heading);
    const id = player.overlook?.id ?? map.nearestPlaceId();
    const settled = !player.overlook && !player.airborne && !player.state.ridingBus && !player.railJamActive &&
      !player.parachuting && !player.state.swimming && !!player.clearSpot(x, z, 0);
    const [ax, az] = map.place(id)?.anchor ?? [x, z];
    savePlace(settled ? { id, x, z, heading: player.state.heading } : { id, x: ax, z: az, heading: 0 });
  }
  window.addEventListener('pagehide', rememberPlace);

  /** Outside your old front door, looking at the building. */
  function goHome(onLoad = false) {
    const { dorm } = ucard;
    if (!dorm || !home) return;
    const target = home(dorm.site);
    if (target) fastTravel(target, onLoad);
  }
  let home: ((site: string) => MapTravelTarget | undefined) | undefined;
  // Activities far from the pond arrive as you walk towards them, not while the campus is loading.
  const activities: { at: Point; reach: number; load: () => Promise<void> }[] = [];
  function loadActivities({ x, z }: { x: number; z: number }) {
    for (let i = activities.length - 1; i >= 0; i--) {
      const { at, reach, load } = activities[i]!;
      if (Math.hypot(at[0] - x, at[1] - z) > reach) continue;
      activities.splice(i, 1);
      void load().catch(error => console.warn('An activity could not be loaded.', error));
    }
  }
  let lastStop: MapTravelTarget | undefined;
  function fastTravel(target: MapTravelTarget, fromDeepLink = false) {
    if (!player || (!fromDeepLink && introActive()) || bar?.blackoutActive || sceneActive() || !world) return;
    if (!fromDeepLink && map) {
      const { x, z } = player.pos;
      const nearby = map.place(player.overlook?.id ?? map.nearestPlaceId());
      const transient = player.airborne || player.state.ridingBus || player.railJamActive || player.parachuting ||
        player.state.swimming || !!player.overlook || player.state.seated;
      if (nearby) lastStop = previousStop(nearby, [x, z], player.state.heading, transient,
        !transient && !!player.clearSpot(x, z, 0));
    }
    stats.markTeleport();
    player.cancelParachute();
    lecture?.stop();
    busLoop?.clearRide();
    sports?.cancelQuarterback();
    if (!fromDeepLink) stats.recordFastTravel();
    const back = target.returnHeading === undefined ? undefined : player.clearSpot(...target.anchor, 3);
    const destination = target.returnHeading === undefined ? target : map?.place(target.id) ?? target;
    const pose = back ? { x: back[0], z: back[1], heading: target.returnHeading!, pitch: UPWARD_SPAWN_PITCH, overlook: undefined }
      : planFastTravel(destination, landmarks?.arrivals ?? new Map(), player.clearSpot, world.sampler.getTerrainHeight);
    player.teleport(pose.x, pose.z, pose.heading, pose.pitch, pose.overlook);
    if (map?.open) map.toggle();
    students?.reset();
    discovery?.update(player.pos.x, player.pos.z);
    bar?.update(0);
    lighting.update(player.pos, performance.now() / 1000, true);
    requestRender();
  }
  function react(id: 'bell' | 'wave' | 'cheers') {
    if (!presence || !player || mapOpen() || menuOpen() || introActive()) return false;
    if (!presence.react(id)) return false;
    const { x, y, z } = player.pos;
    if (id !== 'cheers' && !passport.has('reaction') && presence.hasNearbyPlayer(x, y, z)) {
      passport.award('reaction');
    }
    requestRender();
    return true;
  }
  function thankDriver() {
    if (!mapOpen() && !menuOpen() && !interactionOpen() && !introActive()) busLoop?.thankDriver();
  }

  function mapKey(event: KeyboardEvent) {
    if (recRoom?.active && !interactionOpen() && event.key === 'Escape') {
      event.preventDefault();
      recRoom.finish();
      return;
    }
    if (interactionOpen() || sceneActive()) return;
    if (event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.ctrlKey ||
        event.target instanceof HTMLInputElement) return;
    if (event.code === 'KeyG' && busLoop?.riding) {
      event.preventDefault();
      thankDriver();
    } else if (map && event.code === 'KeyM' && !recording && !menuOpen()) {
      event.preventDefault();
      toggleMap();
    } else if (/^Digit[123]$/.test(event.code) && presence && !introActive() && !mapOpen() && !menuOpen() &&
        !event.repeat && !(event.target instanceof HTMLInputElement)) {
      react((['bell', 'wave', 'cheers'] as const)[Number(event.code.slice(5)) - 1]!);
    } else if (event.code === 'KeyR' && !introActive() && !mapOpen() && !menuOpen()) {
      event.preventDefault();
      if (!lecture?.retry()) toggleRecord();
    } else if (event.code === 'KeyP' && !introActive() && !mapOpen() && !menuOpen()) {
      event.preventDefault();
      snapPostcard();
    } else if (map && event.code === 'KeyL' && !menuOpen() && !recording) {
      event.preventDefault();
      openPassport();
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
  const metrics = createFrameMetrics(perf.enabled);
  if (perf.enabled) Object.assign(window, { __umassFrames: metrics });
  let lastTime = 0;

  let frame = 0;
  function visibilityChanged() {
    if (document.hidden) {
      metrics.pause();
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
      soundscape.setActive(false);
      rememberPlace();
    } else {
      soundscape.setActive(true);
      requestRender();
    }
  }
  document.addEventListener('visibilitychange', visibilityChanged);
  const debugLook = new Vector3();

  // The first draw used to compile every shader program on the spot, waiting for each link in turn. The first draw now
  // poses the scene as before but only issues the compiles (renderer.compile); with KHR_parallel_shader_compile the
  // driver links them in parallel, and three.js checks them when they are first used, on the next frame. The boot
  // screen stays up until that frame is drawn. (compileAsync was measured too: its completion polling left the main
  // thread idle and booted slower, by ~0.6 s on warm desktop loads and ~0.15 s on an iPhone 13.)
  let shadersCompiled = false;
  /** True while setTerrain is still building (it yields between phases): nothing is drawn until it is done. */
  let building = false;
  let resolveFirstFrame!: () => void;
  const firstFrame = new Promise<void>(resolve => { resolveFirstFrame = resolve; });
  function precompileShaders() {
    try {
      pipeline.compile();
    } catch (error) {
      console.warn('Shader precompile failed; compiling on the first frame.', error);
    }
  }

  /** Everyone near enough to need a shadow, except the player, whose limbs each cast one. */
  function* bodies(): Generator<Body> {
    for (const { x, y, z, kind } of npcs?.npcs() ?? []) yield [x, y, z, kind === 'reindeer' ? 1.5 : 1.7];
    for (const { active, x, z } of students?.walkers ?? []) if (active && world) yield [x, world.sampler.getTerrainHeight(x, z), z, 1.7];
    yield* presence?.bodies ?? [];
  }

  const focus = new Vector3();
  function draw(target: Vector3, gameplayStart?: number) {
    const t0 = performance.now();
    const seconds = debugView && !animatePreview ? 0 : t0 / 1000;
    perf.beginFrame();
    focus.copy(target);
    if (debugView && world) {
      const { x, y, z } = camera.position;
      const ground = world.sampler.getTerrainHeight(x, z);
      if (y - ground < 18) focus.set(x, ground, z);
    }
    architecture?.update(camera.position);
    landmarks?.update(camera.position);
    foliage?.update(seconds, focus, camera.position);
    props?.update(camera.position, detailScale);
    pond?.update(seconds, focus);
    geese?.cull(camera.position);
    birds?.update(seconds);
    if (pond) {
      let nearestSquared = Infinity;
      for (const fire of pond.fires) nearestSquared = Math.min(nearestSquared, fire.distanceToSquared(focus));
      soundscape.update(focus.y, Math.sqrt(nearestSquared));
      soundscape.updatePlaces(focus.x, focus.z, lighting.timeOfDay);
    }
    if (!shadersCompiled) {
      // The scene is now posed exactly as the first frame will draw it: compile it, then draw it on the next frame
      // (with the same zero time step the first frame had).
      shadersCompiled = true;
      precompileShaders();
      lastTime = 0;
      requestRender();
      return;
    }
    updateFigureShadows(player?.shadowLimbs(), bodies(), focus);
    lighting.prepare();
    // The world is drawn a little differently each frame until a still view has settled.
    pipeline.render(stillFrames && STILL_FRAMES + 1 - stillFrames);
    if (stillFrames && --stillFrames && pipeline.active) requestRender();
    else {
      stillFrames = 0;
      resolveFirstFrame();
    }
    if (player && drunkPostEnabled) drunkPass.draw(player.state.drunkLevel, seconds);
    if (snapRequested) {
      snapRequested = false;
      capturePostcard(canvas);
    }
    perf.endFrame(lighting.shadowUpdates);
    if (gameplayStart !== undefined) {
      const interval = metrics.record(gameplayStart, t0, performance.now());
      if (interval) quality.recordFrame(interval);
    }
    if (!debugView || animatePreview) requestRender();
  }

  function render() {
    frame = 0;
    if (!world || !metadata || building) return;
    if (debugView) {
      const ground = world.sampler.getTerrainHeight;
      const [px, ph, pz] = debugView.position, [lx, lh, lz] = debugView.look;
      camera.position.set(px, ground(px, pz) + ph, pz);
      camera.lookAt(debugLook.set(lx, ground(lx, lz) + lh, lz));
      lighting.update(debugLook.set(lx, ground(lx, lz), lz), 0);
      // A fixed view draws until it is clean, then stops.
      if (animatePreview) stillFrames = 0;
      else stillFrames ||= STILL_FRAMES;
      draw(debugLook);
      return;
    }
    if (!player) return;
    const now = performance.now();
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
    const seconds = now / 1000;
    lastTime = now;
    if (intro && introActive()) {
      metrics.pause();
      busLoop?.update(dt);
      intro.update(dt);
      lighting.update(intro.focus(introFocus), seconds);
      geese?.update(dt, seconds, introFocus, camera.position, false);
      draw(introFocus);
      intro.afterRender();
      return;
    }
    if (mapOpen() || menuOpen() || interactionOpen()) {
      metrics.pause();
      lecture?.update(now, false);
      if (!stillFrames) quality.recordIdle(dt * 1000);
      else {
        lighting.update(player.pos, seconds);
        draw(player.pos);
      }
      presence?.update(now, player.state, player.animationPhase, quality.profile.preset !== 'low', player.snowRig);
      requestRender();
      return;
    }
    stillFrames = 0;
    busLoop?.update(dt, player);
    sports?.update(dt);
    npcs?.update(dt, camera.position);
    bar?.update(dt);
    if (busLoop?.riding) busLoop.carryPlayer(player, dt);
    else if (!recRoom?.active) player.update(dt);
    recRoom?.update(dt);
    npcs?.animateKegStand(dt, camera, () => {
      bar?.drinkKegStand();
      passport.award('keg-stand');
    });
    lecture?.update(now);
    followSky(now);
    loadActivities(player.pos);
    students?.update(dt, player.pos, camera.position);
    if (!bar?.blackoutActive) {
      if (player.overlook?.id === 'du-bois-overlook') passport.award('overlook');
      if (player.state.onPondIce && player.state.character === 'makar') passport.award('skating');
      if (!passport.has('crest') && Math.hypot(player.pos.x - 554, player.pos.z + 246) <= 12) {
        passport.award('crest');
      }
      if (player.state.mode === 'skate' && player.lastTrickCallout) {
        const text = player.lastTrickCallout.text;
        if (['KICKFLIP!', 'HEELFLIP!', 'POP SHUVIT!', '360 FLIP!'].includes(text)) {
          passport.award('skate');
        }
      }
    }
    presence?.update(now, player.state, player.animationPhase, quality.profile.preset !== 'low', player.snowRig);
    geese?.update(dt, seconds, player.pos, camera.position, !bar?.blackoutActive);
    if (!bar?.blackoutActive) {
      discovery?.update(player.pos.x, player.pos.z);
      if (discovery) stats.syncDiscovered(discovery.discovered);
    }
    stats.tick(dt, player.pos, player.state.mode, player.state.character, player.overlook?.id, player.state.ridingBus);
    const { drunkLevel, beers, carriedBeers, onFootballField, onBasketballCourt, onPondIce, speedBoostTimer, speedBoostKind, stadiumPulse, velocity, character, mode, ridePreference } = player.state;
    const onHockeyIce = onPondIce && character === 'makar';
    const motionIntensity = onFootballField || onBasketballCourt || onPondIce || speedBoostTimer > 0
      ? Math.min(1, Math.hypot(velocity.x, velocity.z) / 12.0)
      : 0;
    updateHud?.({ mode, ridePreference, skateTrick: player.lastTrickCallout, parachuting: player.parachuting, parachuteGlide: player.parachuteGlideInfo, timeTrialActive: Boolean(lecture?.active), railJamActive: player.railJamActive, ridingBus: player.state.ridingBus, hasHaze: bar?.hasHaze ?? false, quarterbackCue: sports?.quarterbackCue, sportAction: drunkOverlay?.touch ? sports?.touchAction() : undefined,
      sportCharge: sports?.charging ? sports.chargeAmount : undefined, drunkLevel, beers, carriedBeers, onFootballField, onBasketballCourt, onPondIce: onHockeyIce, speedBoostTimer, speedBoostKind, stadiumPulse, motionIntensity, timeSec: seconds });
    lighting.update(player.pos, seconds);
    draw(player.pos, now);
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

  const mpUrl: string | undefined = import.meta.env.VITE_MP_URL;
  let presenceLoading = false;
  let playingMultiplayer = false;
  function ensurePresence() {
    if (presence) { presence.rejoin(); return; }
    if (!playingMultiplayer || !mpUrl || presenceLoading) return;
    presenceLoading = true;
    void import('../presence/client').then(({ connectPresence }) => {
      if (!disposed) presence = connectPresence(mpUrl, scene, stats.visitId);
    }).catch(() => { /* Offline play continues. */ }).finally(() => { presenceLoading = false; });
  }
  /** Live player count from the presence server's /health X-Online header. */
  async function fetchOnline(): Promise<number | undefined> {
    if (!mpUrl) return undefined;
    try {
      const health = new URL('/health', mpUrl.replace(/^ws/, 'http'));
      const res = await fetch(health, { cache: 'no-store' });
      const n = Number(res.headers.get('X-Online'));
      return res.ok && Number.isFinite(n) ? n : undefined;
    } catch { return undefined; }
  }
  /** Puts you in a private room and shares a ?room=&loc= link. Resolves to a short status label. */
  async function inviteFriend(): Promise<string> {
    const here = new URL(location.href);
    let room = here.searchParams.get('room');
    if (!room || !/^[a-z0-9-]{3,24}$/i.test(room)) {
      const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
      room = Array.from(crypto.getRandomValues(new Uint8Array(5)), b => chars[b % chars.length]).join('');
      here.searchParams.set('room', room);
      history.replaceState(history.state, '', here);
      if (player && !introActive()) ensurePresence();
    }
    const link = new URL(location.origin + location.pathname);
    link.searchParams.set('room', room);
    link.searchParams.set('loc', map?.nearestPlaceId() ?? 'campus-pond');
    link.searchParams.set('tod', lighting.timeOfDay);
    const url = link.toString();
    if (matchMedia('(pointer: coarse)').matches && navigator.share) {
      try {
        await navigator.share({ title: 'UMass Simulator', text: 'Meet me on campus', url });
        return 'Shared!';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return 'Invite Friend';
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      return 'Link Copied!';
    } catch {
      return 'Copy Failed';
    }
  }

  function startPlay(mode: 'play' | 'explore') {
    if (!intro || !player || intro.phase !== 'attract') return;
    stats.start(mode, player.state.selectedCharacter, lighting.timeOfDay);
    playingMultiplayer = mode === 'play';
    if (playingMultiplayer) ensurePresence();
    const active = player;
    active.model.visible = true;
    active.resetInput();
    intro.play(gameplayPose(active), () => active.resetInput());
    menuSync?.onEnterGame?.(canvas);
    requestRender();
  }

  function redraw() {
    stillFrames = STILL_FRAMES;
    requestRender();
  }

  function requestRender() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(render);
  }

  function resize() {
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight);
    const profile = quality.profile;
    renderer.setPixelRatio(computeEffectiveDpr(width, height, profile.maxDpr, profile.maxPixels, quality.resScale));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    redraw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  return {
    renderer, scene, camera, soundscape,
    debugView,
    toggleMap,
    toggleMenu,
    openGraphics: () => toggleMenu(true),
    toggleRecord,
    snapPostcard,
    inviteFriend,
    thankDriver,
    react,
    hasPresence: () => Boolean(presence),
    toggleBike: () => { if (!sceneActive() && !lecture?.active && !mapOpen() && !menuOpen() && !introActive()) player?.toggleBike(); },
    toggleView: () => { if (!sceneActive() && !mapOpen() && !menuOpen() && !introActive()) player?.toggleView(); },
    sportPress(action: NonNullable<HudStateInput['sportAction']>) {
      if (sports?.touchAction() !== action) return;
      if (action === 'CATCH') sports.catchNearby();
      else sports.startCharge();
    },
    sportRelease() {
      if (sports?.charging && sports.touchAction()) sports.releaseCharge();
      else sports?.cancelCharge();
    },
    sportCancel: () => sports?.cancelCharge(),
    hop: () => { if (!mapOpen() && !menuOpen() && !introActive()) player?.hop(); },
    cycleTimeOfDay: () => {
      setTime(TIME_CHOICES[(TIME_CHOICES.indexOf(timeChoice) + 1) % TIME_CHOICES.length]!);
      saveTimeChoice(timeChoice);
      return timeLabel();
    },
    setTimeOfDay: (tod: TimeOfDay) => setTime(tod),
    cycleQuality: () => {
      const mode = quality.cycle();
      menuSync?.syncQualityLabel(quality.label);
      redraw();
      return QUALITY_LABELS[mode];
    },
    setQuality,
    qualityLabel: () => quality.label,
    /** Resolves once the first frame has been drawn (or the context is lost), so the boot screen can come down. */
    firstFrame,
    whenLandmarksReady: () => Promise.all([landmarks?.ready, foliage?.ready]).then(() => undefined),
    landmarkMarkers: () => landmarks?.markers ?? [],
    teleport: (x: number, z: number, heading: number, pitch?: number) => {
      if (!player) return;
      recRoom?.finish();
      lecture?.stop();
      busLoop?.clearRide();
      stats.markTeleport();
      const spot = player.clearSpot(x, z, 40) ?? [x, z];
      player.teleport(spot[0], spot[1], heading, pitch);
      students?.reset();
      discovery?.update(spot[0], spot[1]);
      bar?.update(0);
      requestRender();
    },
    teleportExact: (x: number, z: number, heading: number, pitch?: number) => {
      if (!player) return;
      recRoom?.finish();
      lecture?.stop();
      busLoop?.clearRide();
      stats.markTeleport();
      player.teleport(x, z, heading, pitch);
      students?.reset();
      discovery?.update(x, z);
      bar?.update(0);
      requestRender();
    },
    setCharacter: (id: SelectableCharacterId) => {
      player?.setCharacter(id);
      player?.update(0);
      requestRender();
    },
    playerState: () => player?.state,
    inspectArrival: (x: number, z: number) => {
      if (!player || !world) return;
      const point = new Vector3(x, world.sampler.getTerrainHeight(x, z) + 2, z).project(camera);
      return {
        inFrame: Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) <= 1,
        clear: !!player.clearSpot(player.pos.x, player.pos.z, 0),
        time: lighting.timeOfDay,
      };
    },
    requestRender,
    setGroundOrtho(texture: Texture) {
      if (!world) throw new Error('Terrain is not initialized.');
      groundOrtho?.dispose();
      groundOrtho = texture;
      world.setGroundOrtho(texture);
      redraw();
    },
    setLawnMaps(maps: LawnMaps) {
      if (disposed) {
        Object.values(maps).forEach(texture => texture.dispose());
        return;
      }
      if (lawnMaps) Object.values(lawnMaps).forEach(texture => texture.dispose());
      lawnMaps = maps;
      world?.setLawnMaps(maps);
      redraw();
    },
    /**
     * Builds the world. It yields to the browser between the big phases (same calls, same order), so the boot screen
     * keeps painting instead of freezing for the whole build; nothing is drawn until it has finished. `onProgress`
     * gets the finished share of the build (0.2, 0.4, ...) at each pause.
     */
    async setTerrain(data: TerrainData, onProgress?: (fraction: number) => void) {
      const { campus, surroundings, roadsPaths, buildings, zones } = data;
      if (world) throw new Error('Terrain already initialized.');
      building = true;
      const pause = createBuildPause(5, () => disposed, onProgress);
      metadata = campus.metadata;
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const anisotropy = quality.profile.preset === 'low' ? 1
        : quality.profile.preset === 'medium' ? Math.min(2, maxAniso)
        : Math.min(4, maxAniso);
      const roads = buildRoadsInWorker({ samples: campus.samples, meta: metadata, roads: roadsPaths.roads, pond: roadsPaths.pond });
      world = createTerrainSystem(campus.samples, metadata, roadsPaths, terrainCutouts(zones), {
        buildings,
        zones,
        size: quality.profile.landCoverSize,
        anisotropy,
      }, true);
      if (!await pause()) return;
      ring = createSurroundings(surroundings.samples, surroundings.metadata, metadata, world.sampler);
      const buildingPhysics = new LandmarkPhysics(zones);
      architecture = createBuildings(buildings, world.sampler.getTerrainHeight, anisotropy, buildingPhysics);
      landmarks = createLandmarks(zones, world.sampler.getTerrainHeight, architecture.material, () => {
        lighting.invalidateShadows();
        redraw();
      }, anisotropy, buildingPhysics);
      surfaceMaps.add(architecture.surface);
      surfaceMaps.add(landmarks.surface);
      if (!await pause()) return;
      pond = createPond(data, world.sampler.getTerrainHeight);
      pond.setSurfaceQuality(quality.profile.surfaceDetail, quality.profile.reflections);
      world.setSurfaceDetail(quality.profile.surfaceDetail);
      if (lawnMaps) world.setLawnMaps(lawnMaps);
      geese = createPondGeese(data, world.sampler.getTerrainHeight, soundscape);
      birds = createSkyBirds();
      props = createStreetProps(data, world.sampler.getTerrainHeight);
      signs = createSignboards(world.sampler.getTerrainHeight);
      const clearings = pond.fires.map(({ x, z }): Point => [x, z]);
      const recAnchor = zones.landmarks.find(site => site.id === 'rec-room');
      if (recAnchor) {
        for (let i = -15; i <= 15; i += 3) clearings.push(toWorld(recAnchor, [i, 12.5]));
      }
      if (!await pause()) return;
      foliage = createFoliage(data, world.sampler.getTerrainHeight, clearings, SIGN_CLEARINGS, signs.obstacles);
      foliage.setDetail(quality.profile.detailScale);
      detailScale = quality.profile.detailScale;
      scene.add(pond.group, geese.group, birds.mesh, foliage.group, props.group, signs.group);
      scene.add(world.object, ring, architecture.group, landmarks.group);
      if (!await pause()) return;
      if (!debugView) {
        player = createController(canvas, camera, data, world.sampler.getTerrainHeight, soundscape,
          () => mapOpen() || menuOpen() || interactionOpen() || sceneActive() || introActive(), landmarks.physics, () => stats.recordHop(), signs.obstacles.concat(props.vehicleObstacles),
          () => passport.award('double-jump'));
        player.setWinterSnow(season === 'winter');
        scene.add(player.model, player.trailMesh);
        player.model.visible = false;
        intro = createIntro(camera, world.sampler.getTerrainHeight, canvas, container);
        title = mountTitle(container, startPlay, new URLSearchParams(location.search).has('room'));
        void fetchOnline().then(n => { if (n !== undefined) title?.setOnline(n); });
        drunkOverlay = mountDrunkOverlay(container, () => bar?.promptAction(), {
          start: () => bar?.beginInteraction(),
          end: () => bar?.endInteraction(true),
          cancel: () => bar?.cancelHold(),
        });
        const ground = world.sampler.getTerrainHeight;
        const walker = player, overlay = drunkOverlay;
        if (recAnchor) activities.push({ at: [recAnchor.x, recAnchor.z], reach: 170, load: async () => {
          const { createRecRoom } = await import('../world/rec-room');
          if (disposed) return;
          recRoom = createRecRoom(recAnchor, ground, walker, camera, overlay, soundscape, container, () => {
            bar?.drinkShotSki();
            passport.award('shot-ski');
          });
          scene.add(recRoom.group);
        } });
        const isbOutline = zones.discoveryZones?.find(zone => zone.id === 'isb')?.polygon[0];
        activities.push({ at: [...LECTURE_START], reach: 220, load: async () => {
          const { createLectureTrial } = await import('../player/time-trial');
          if (disposed) return;
          lecture = createLectureTrial(container, scene, walker, ground, isbOutline, () => stats.markTeleport(), ms => {
            passport.recordLectureFinish(ms);
            soundscape.playCelebration('hockey');
          }, () => overlay.showDialogue('Calc Student', 'Bold strategy. See you next semester.'));
        } });
        const studentSpot = player.clearSpot(LECTURE_START[0] + 2, LECTURE_START[1] + 2, 10) ?? LECTURE_START;
        npcs = createNpcSystem(
          player,
          zones.landmarks,
          world.sampler.getTerrainHeight,
          soundscape,
          (speaker, line) => drunkOverlay?.showDialogue(speaker, line),
          () => passport.award('pizza'),
          () => passport.award('lobster'),
          {
            x: studentSpot[0], z: studentSpot[1],
            open: () => lecture?.offer(),
            available: () => !!lecture && !lecture.active && !recording && !bar?.blackoutActive,
          },
          () => {
            if (interactionOpen() || !player || !bar || bar.blackoutActive) return;
            player.resetInput();
            drunkOverlay?.offer('Monkey Bar Bartender', "You bored of beer yet? Here's a green tea shot", 'Accept', {
              accept: () => {
                if (bar?.drinkGreenTeaShot() && !bar.blackoutActive) {
                  drunkOverlay?.showDialogue('Green Tea Shot!', 'Monkey Bar', 2400);
                }
              },
              decline: () => drunkOverlay?.showDialogue('Monkey Bar Bartender', 'Fair enough.'),
            });
          },
          () => {
            if (interactionOpen() || !player || !bar || bar.blackoutActive || lecture?.active) return;
            player.resetInput();
            drunkOverlay?.offer('Thad', 'Tryna hit a keg stand?', 'Approve', {
              accept: () => {
                if (npcs?.startKegStand()) {
                  bar?.cancelHold();
                  drunkOverlay?.hidePrompt();
                  drunkOverlay?.hideDialogue();
                }
              },
              decline: () => drunkOverlay?.showDialogue('Thad', 'Lame'),
            });
          },
          () => {
            if (interactionOpen() || !player || !bar || bar.blackoutActive || lecture?.active || player.railJamActive) return;
            player.resetInput();
            drunkOverlay?.offerChoice(
              'UMSBC Rail Jam Organizer',
              'Welcome to the UMass Rail Jam! Ready to drop in?',
              'Ski',
              'Snowboard',
              {
                first: () => {
                  bar?.cancelHold();
                  drunkOverlay?.hidePrompt();
                  drunkOverlay?.hideDialogue();
                  player?.startRailJam('ski', summary => {
                    passport.award('rail-jam');
                    drunkOverlay?.showDialogue('UMass Rail Jam', summary, 4200);
                  });
                },
                second: () => {
                  bar?.cancelHold();
                  drunkOverlay?.hidePrompt();
                  drunkOverlay?.hideDialogue();
                  player?.startRailJam('snowboard', summary => {
                    passport.award('rail-jam');
                    drunkOverlay?.showDialogue('UMass Rail Jam', summary, 4200);
                  });
                },
                decline: () => drunkOverlay?.showDialogue('UMSBC Organizer', 'No worries, grab a spot on the snowbank and watch!'),
              },
            );
          },
        );
        sports = createSportsInteractions(
          player,
          canvas,
          world.sampler.getTerrainHeight,
          soundscape,
          () => mapOpen() || menuOpen() || interactionOpen() || sceneActive() || introActive() || Boolean(busLoop?.riding || bar?.blackoutActive),
          zones.landmarks.find(l => l.id === 'mcguirk-stadium'),
          (x, y, z) => Boolean(npcs?.hitTarget(x, y, z) || presence?.hitPlayer(x, y, z)),
          () => passport.award('football'),
          () => passport.award('lobster'),
          zones.landmarks.find(l => l.id === COURT_ID),
          points => discovery?.showBasket(points),
          () => presence?.sports.slot !== undefined ? presence.sports : undefined,
        );
        activities.push({ at: [0, 0], reach: Infinity, load: async () => {
          const { createStudents } = await import('../world/students');
          if (disposed) return;
          students = createStudents(roadsPaths.roads, ground, (x, z) => !!walker.clearSpot(x, z, 0));
          students.setDetail(isMobileClient() ? 0.6 : quality.profile.detailScale);
          students.setTimeOfDay(lighting.timeOfDay);
          scene.add(students.mesh);
        } });
        scene.add(sports.group, npcs.group);
        const destinations = createDestinations(zones);
        busLoop = createPvtaBusLoop(ground, soundscape, stats.recordBusThanks,
          (speaker, line) => drunkOverlay?.showDialogue(speaker, line, 2700));
        vending = createVendingMachines(player, ground);
        bar = createBarInteractions(
          player,
          landmarks.markers,
          world.sampler.getTerrainHeight,
          soundscape,
          drunkOverlay,
          () => mapOpen() || menuOpen() || interactionOpen() || sceneActive(),
          zones.landmarks,
          () => {
            if (!player || introActive() || player.parachuting) return undefined;
            const bus = !lecture?.active && !bar?.blackoutActive && busLoop?.getPrompt(player, drunkOverlay?.touch ?? false);
            if (bus) return bus;
            if (player.state.seated) return { action: '[E] Stand up', detail: '', availableWithBeer: true, trigger: player.stand };
            const sportPrompt = sports?.getPrompt(drunkOverlay?.touch ?? false);
            if (sportPrompt && (sportPrompt.accent === 'catch' || sports?.charging || sportPrompt.action.includes('Catch') || sportPrompt.action.includes('TOUCHDOWN') || sportPrompt.action.includes('GOAL!'))) {
              return sportPrompt;
            }
            const npcPrompt = (!lecture?.active && recRoom?.getPrompt()) || npcs?.getPrompt(drunkOverlay?.touch ?? false);
            if (npcPrompt) return npcPrompt;
            if (sportPrompt) return sportPrompt;
            if (player.state.mode === 'walk') {
              const nearby = (s: { x: number; y: number; z: number }) =>
                Math.hypot(s.x-player!.pos.x,s.z-player!.pos.z) < 1.65 && Math.abs(s.y-0.44-player!.pos.y) < 1.05;
              const seat = props?.seats.find(nearby) ?? landmarks?.seats.find(nearby);
              if (seat) return { action: '[E] Sit down', detail: seat.name, availableWithBeer: true,
                trigger: () => player?.sit(seat.x,seat.z,seat.yaw,seat.y) };
            }
            if (
              player.state.mode !== 'skate' && !player.railJamActive && !player.state.swimming &&
              !player.state.onPondIce && !player.state.onFootballField && !player.state.onBasketballCourt && !lecture?.active
            ) {
              const rack = props?.nearbySkateRack(player.pos.x, player.pos.y, player.pos.z);
              if (rack) {
                return {
                  action: '[E] Grab Skateboard',
                  detail: rack.spot,
                  trigger: () => player?.mountSkateboard(),
                };
              }
            }
            if (player.overlook) {
              const { x: deckX, z: deckZ } = player.overlook;
              // Parachute from the edge of the roof, ride the elevator from the middle.
              if (player.overlook.id === 'du-bois-overlook' && Math.hypot(player.pos.x - deckX, player.pos.z - deckZ) > 8) {
                return {
                  action: drunkOverlay?.touch ? 'Parachute off Du Bois 26F' : '[E] Parachute off Du Bois 26F',
                  detail: 'Elevator down at the center of the roof',
                  availableWithBeer: true,
                  trigger: () => {
                    passport.award('parachute');
                    player?.startParachute(distanceM => {
                      drunkOverlay?.showDialogue('DU BOIS 26F JUMP', `LANDED! Glided ${distanceM} m from Du Bois 26F`, 3200);
                    });
                  },
                };
              }
              const lobby = destinations.resolve(player.overlook.id === 'du-bois-overlook' ? 'du-bois' : 'mcguirk-stadium');
              return {
                action: '[E] Elevator to Ground',
                detail: player.overlook.name,
                availableWithBeer: true,
                trigger: () => {
                  soundscape.playBreakerClunk();
                  if (lobby) fastTravel(lobby);
                },
              };
            }
            const { x, z } = player.pos;
            const nearMcGuirkSwitch = Math.hypot(x - (-744), z - 1321) < 10
              || (Math.abs(x - (-765.5)) < 48 && Math.abs(z - 1256.1) < 62 && Math.abs(x - (-765.5)) > 36);
            if (nearMcGuirkSwitch) {
              const lit = lighting.isStadiumLit('mcguirk');
              return {
                action: '[E] Toggle Stadium Lights',
                detail: `McGuirk Alumni Stadium (${lit ? 'ON' : 'OFF'})`,
                trigger: () => {
                  soundscape.playBreakerClunk();
                  lighting.toggleStadiumLights('mcguirk');
                  stats.recordStadiumLights();
                  requestRender();
                },
              };
            }
            if (Math.hypot(x - (-183), z - 218) < 10) {
              const lit = lighting.isStadiumLit('garber');
              return {
                action: '[E] Toggle Stadium Lights',
                detail: `Garber Field (${lit ? 'ON' : 'OFF'})`,
                trigger: () => {
                  soundscape.playBreakerClunk();
                  lighting.toggleStadiumLights('garber');
                  stats.recordStadiumLights();
                  requestRender();
                },
              };
            }
            return undefined;
          },
          {
            onGrab: spot => stats.recordBeerGrab(spot),
            onDrink: spot => stats.recordBeerDrink(spot),
            onBlackout: spot => stats.recordBlackout(spot),
            onRespawn: () => stats.markTeleport(),
            onDowntownRecovery: () => passport.award('blackout'),
          },
          vending.nearby,
          npcs.tailgateCooler,
        );
        scene.add(bar.object, vending.root, busLoop.group);
        discovery = createDiscovery(container, zones.discoveryZones ?? []);
        map = createCampusMap(
          container,
          data,
          destinations,
          discovery.discovered,
          passport,
          ucard,
          fastTravel,
          inviteFriend,
          (id) => ({
            url: viewpointUrl(new URL(location.href), id, lighting.timeOfDay),
            time: TIME_LABELS[lighting.timeOfDay],
          }),
          () => lastStop,
          () => playingMultiplayer && mpUrl ? presence?.connected ? 'Online' : 'Offline' : 'Solo',
          ensurePresence,
          goHome,
        );
        // Apply shareable deep-link (?loc=...&tod=golden|sunset|night) if present on load.
        const deepParams = new URLSearchParams(location.search);
        home = site => {
          const landmark = destinations.resolve(site);
          if (landmark) return landmark;
          const ring = buildings.find(building => building.name === site)?.polygon[0];
          if (!ring) return;
          const middle = ring.reduce(([x, z], point): Point => [x + point[0] / ring.length, z + point[1] / ring.length], [0, 0]);
          return { id: 'dorm', name: site, anchor: middle };
        };
        const deepTod = deepParams.get('tod');
        setTime(TIME_CHOICES.find(choice => choice === deepTod) ?? loadTimeChoice() ?? 'golden');
        const deepLoc = deepParams.get('loc')?.toLowerCase();
        if (deepLoc) {
          const resolved = destinations.resolve(deepLoc);
          if (resolved) fastTravel(resolved, true);
        } else if (ucard.startHere) {
          goHome(true);
        } else {
          const saved = loadPlace(), near = saved && destinations.resolve(saved.id);
          if (near) {
            fastTravel(near.id.endsWith('overlook') || near.id === 'mcguirk-press-box' ? near
              : { ...near, anchor: [saved.x, saved.z], returnHeading: saved.heading }, true);
          }
        }
        pauseMenu = createPauseMenu(container, {
          getSelectedCharacter: () => player?.state.selectedCharacter ?? 'sam',
          getSeason: () => season,
          onSetSeason: setSeason,
          getRidePreference: () => player?.state.ridePreference ?? 'bike',
          onSetRidePreference: (ride) => {
            player?.setRidePreference(ride);
            if (player) {
              player.update(0);
              updateHud?.({
                mode: player.state.mode,
                ridePreference: player.state.ridePreference,
                drunkLevel: player.state.drunkLevel,
                beers: player.state.beers,
                carriedBeers: player.state.carriedBeers,
              });
            }
            redraw();
          },
          isOnBasketballCourt: () => player?.state.onBasketballCourt ?? false,
          isOnFootballField: () => player?.state.onFootballField ?? false,
          isRailJamActive: () => player?.railJamActive ?? false,
          onExitRailJam: () => {
            player?.cancelRailJam();
            requestRender();
          },
          onSelectCharacter: (id) => {
            if (player && player.state.selectedCharacter !== id) stats.recordCharacterSwitch(id);
            player?.setCharacter(id);
            player?.update(0);
            redraw();
          },
          onOpenMap: () => toggleMap(),
          onToggleView: () => {
            player?.toggleView();
            player?.update(0);
            redraw();
          },
          onToggleRecord: () => toggleRecord(),
          onInvite: inviteFriend,
          onSnap: () => snapPostcard(),
          onRespawnPond: () => {
            if (!player) return;
            lecture?.stop();
            busLoop?.clearRide();
            stats.markTeleport();
            const spot = player.clearSpot(-20, -14, 40) ?? [-20, -14];
            player.teleport(spot[0], spot[1], -1.18, UPWARD_SPAWN_PITCH);
            player.update(0);
            requestRender();
          },
          onCycleTime: () => menuSync?.cycleTime(),
          onSetQuality: setQuality,
          onToggleMute: () => menuSync?.toggleMute() ?? false,
          getTimeLabel: () => menuSync?.getTimeLabel() ?? 'Golden',
          getGraphics: () => ({ mode: quality.mode, profile: quality.profile }),
          isMuted: () => menuSync?.isMuted() ?? false,
          onClose: () => requestRender(),
        });
      }
      const drapedRoads = await roads;
      if (disposed) return;
      world.addRoads(drapedRoads);
      lighting.invalidateShadows();
      perf.markTerrainReady();
      building = false;
      redraw();
    },
    dispose() {
      disposed = true;
      stats.dispose();
      presence?.dispose();
      setRecording(false);
      metrics.dispose();
      if (perf.enabled) Reflect.deleteProperty(window, '__umassFrames');
      perf.dispose();
      quality.dispose();
      document.removeEventListener('visibilitychange', visibilityChanged);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      container.removeEventListener('click', unlockAudio);
      soundscape.dispose();
      window.removeEventListener('keydown', mapKey);
      window.removeEventListener('pagehide', rememberPlace);
      title?.dispose();
      intro?.dispose();
      map?.dispose();
      pauseMenu?.dispose();
      students?.dispose();
      lecture?.dispose();
      discovery?.dispose();
      observer.disconnect();
      recRoom?.dispose();
      bar?.dispose();
      busLoop?.dispose();
      vending?.dispose();
      sports?.dispose();
      npcs?.dispose();
      drunkOverlay?.dispose();
      player?.dispose();
      cancelAnimationFrame(frame);
      pond?.dispose();
      geese?.dispose();
      birds?.dispose();
      props?.dispose();
      signs?.dispose();
      foliage?.dispose();
      landmarks?.dispose();
      architecture?.dispose();
      world?.dispose();
      groundOrtho?.dispose();
      if (lawnMaps) Object.values(lawnMaps).forEach(texture => texture.dispose());
      ring?.traverse(child => {
        if (child instanceof Mesh) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
          else child.material.dispose();
        }
      });
      lighting.dispose();
      pipeline.dispose();
      surfaceMaps.dispose();
      drunkPass.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
