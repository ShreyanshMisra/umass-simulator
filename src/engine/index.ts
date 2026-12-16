import { createFrameMetrics } from './frame-metrics';
import { createWordmark } from '../ui/brand';
import { loadSeason, saveSeason, type Season } from './season';
import { createPvtaBusLoop } from '../world/pvta-bus';
import { createVendingMachines } from '../world/vending-machines';
import { COURT_ID } from '../world/landmarks/basketball-layout';
import { createLectureTrial, LECTURE_START } from '../player/time-trial';
import { deliverPostcard } from '../ui/postcard-share';
import { Mesh, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import { createDrunkPass } from './drunk-pass';
import { createCampusMap } from '../ui/campus-map';
import { createDestinations, previousStop, viewpointUrl, type MapTravelTarget } from '../world/destinations';
import { createPauseMenu } from '../ui/pause-menu';
import type { HudStateInput } from '../ui';
import { createPassport } from '../world/passport';
import { createDiscovery } from '../world/discovery';
import { createTodoChecklist, type TodoId } from '../ui/todo-checklist';
import { createController, UPWARD_SPAWN_PITCH } from '../player/controller';
import { createBarInteractions } from '../player/bar';
import { createSportsInteractions } from '../player/sports';
import { createRecRoom } from '../world/rec-room';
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
  const antialias = !isMobileClient();
  try {
    return new WebGLRenderer({ antialias });
  } catch (error) {
    if (!antialias) throw error;
    return new WebGLRenderer({ antialias: false, powerPreference: 'default' });
  }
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
    lighting.invalidateShadows();
    requestRender();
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
  let seasonRedraw = false;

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
    detailScale = profile.detailScale;
    drunkPostEnabled = profile.drunkPost;
    pauseMenu?.syncGraphics();
  }, previewQuality || undefined);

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
  let todo: ReturnType<typeof createTodoChecklist> | undefined;
  const menuOpen = () => pauseMenu?.open === true;
  let intro: ReturnType<typeof createIntro> | undefined;
  let presence: ReturnType<typeof import('../presence/client').connectPresence>;
  const stats = createStatsTracker();
  const passport = createPassport(title => discovery?.stampEarned(title));
  let disposed = false;
  let title: ReturnType<typeof mountTitle> | undefined;
  const introActive = () => intro !== undefined && intro.phase !== 'done';
  const introFocus = new Vector3();
  let recording = false;
  let snapRequested = false;

  async function capturePostcard(source: HTMLCanvasElement) {
    const shot = document.createElement('canvas');
    shot.width = source.width;
    shot.height = source.height;
    const ctx = shot.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(source, 0, 0);
    const scale = Math.max(1, source.height / 720);
    const pad = Math.round(14 * scale);
    ctx.font = `bold ${Math.round(13 * scale)}px Tahoma, Verdana, sans-serif`;
    const logo = createWordmark();
    try { await logo.decode(); } catch { return; }
    const width = Math.min(144 * scale, shot.width / 3);
    const height = width * logo.naturalHeight / logo.naturalWidth;
    ctx.drawImage(logo, shot.width - pad - width, shot.height - pad - height - 16 * scale, width, height);
    ctx.fillStyle = '#f4ebd9';
    ctx.textAlign = 'right';
    ctx.fillText('AMHERST, MA', shot.width - pad, shot.height - pad);
    shot.toBlob(blob => {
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
    seasonRedraw = true;
    requestRender();
  }

  function setQuality(mode: QualityMode) {
    quality.setMode(mode);
    menuSync?.syncQualityLabel(quality.label);
    requestRender();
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
    } else if (todo && event.code === 'KeyL' && !introActive() && !mapOpen() && !menuOpen() && !recording) {
      event.preventDefault();
      todo.toggle();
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
    } else requestRender();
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
      renderer.compile(scene, camera);
    } catch (error) {
      console.warn('Shader precompile failed; compiling on the first frame.', error);
    }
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
    renderer.render(scene, camera);
    resolveFirstFrame();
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
      if (seasonRedraw) {
        seasonRedraw = false;
        lighting.update(player.pos, seconds);
        draw(player.pos);
      }
      presence?.update(now, player.state, player.animationPhase, quality.profile.preset !== 'low', player.snowRig);
      requestRender();
      return;
    }
    seasonRedraw = false;
    busLoop?.update(dt, player);
    sports?.update(dt);
    npcs?.update(dt, camera.position);
    bar?.update(dt);
    if (busLoop?.riding) busLoop.carryPlayer(player, dt);
    else if (!recRoom?.active) player.update(dt);
    recRoom?.update(dt);
    npcs?.animateKegStand(dt, camera, () => {
      bar?.drinkKegStand();
      todo?.complete('keg-stand');
    });
    lecture?.update(now);
    todo?.setSuppressed(sceneActive() || Boolean(bar?.blackoutActive));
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
        if (
          ['KICKFLIP!', 'HEELFLIP!', 'POP SHUVIT!', '360 FLIP!', 'LIP AIR!', 'WALLIE!', 'BIG DROP!'].includes(text) ||
          text.includes('GRIND') || text.includes('SLIDE') || text.includes('50-50')
        ) {
          todo?.complete('skate-trick');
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
    todo?.onEnterGame();
    menuSync?.onEnterGame?.(canvas);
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
      const tod = lighting.cycleTimeOfDay();
      requestRender();
      return TIME_LABELS[tod];
    },
    setTimeOfDay: (tod: TimeOfDay) => { lighting.setTimeOfDay(tod); requestRender(); },
    cycleQuality: () => {
      const mode = quality.cycle();
      menuSync?.syncQualityLabel(quality.label);
      requestRender();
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
      requestRender();
    },
    setLawnMaps(maps: LawnMaps) {
      if (disposed) {
        Object.values(maps).forEach(texture => texture.dispose());
        return;
      }
      if (lawnMaps) Object.values(lawnMaps).forEach(texture => texture.dispose());
      lawnMaps = maps;
      world?.setLawnMaps(maps);
      requestRender();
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
      world = createTerrainSystem(campus.samples, metadata, roadsPaths, terrainCutouts(zones), {
        buildings,
        zones,
        size: quality.profile.landCoverSize,
        anisotropy,
      });
      if (!await pause()) return;
      ring = createSurroundings(surroundings.samples, surroundings.metadata, metadata, world.sampler);
      const buildingPhysics = new LandmarkPhysics(zones);
      architecture = createBuildings(buildings, world.sampler.getTerrainHeight, anisotropy, buildingPhysics);
      landmarks = createLandmarks(zones, world.sampler.getTerrainHeight, architecture.material, () => {
        lighting.invalidateShadows();
        requestRender();
      }, anisotropy, buildingPhysics);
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
        if (recAnchor) {
          recRoom = createRecRoom(recAnchor, ground, player, camera, drunkOverlay, soundscape, container,
            () => {
              bar?.drinkShotSki();
              todo?.complete('shot-ski');
            });
          scene.add(recRoom.group);
        }
        const isbOutline = zones.discoveryZones?.find(zone => zone.id === 'isb')?.polygon[0];
        lecture = createLectureTrial(container, scene, player, ground, isbOutline, () => stats.markTeleport(), ms => {
          passport.recordLectureFinish(ms);
          soundscape.playCelebration('hockey');
        }, () => drunkOverlay?.showDialogue('Calc Student', 'Bold strategy. See you next semester.'));
        const studentSpot = player.clearSpot(LECTURE_START[0] + 2, LECTURE_START[1] + 2, 10) ?? LECTURE_START;
        npcs = createNpcSystem(
          player,
          zones.landmarks,
          world.sampler.getTerrainHeight,
          soundscape,
          (speaker, line) => drunkOverlay?.showDialogue(speaker, line),
          () => {
            passport.award('pizza');
            todo?.complete('pizza');
          },
          () => passport.award('lobster'),
          {
            x: studentSpot[0], z: studentSpot[1],
            open: () => lecture?.offer(),
            available: () => !lecture?.active && !recording && !bar?.blackoutActive,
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
                    todo?.complete('rail-jam');
                    drunkOverlay?.showDialogue('UMass Rail Jam', summary, 4200);
                  });
                },
                second: () => {
                  bar?.cancelHold();
                  drunkOverlay?.hidePrompt();
                  drunkOverlay?.hideDialogue();
                  player?.startRailJam('snowboard', summary => {
                    passport.award('rail-jam');
                    todo?.complete('rail-jam');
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
        scene.add(sports.group, npcs.group);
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
              if (player.overlook.id === 'du-bois-overlook') {
                return {
                  action: drunkOverlay?.touch ? 'Parachute off Du Bois 26F' : '[E] Parachute off Du Bois 26F',
                  detail: 'Glide across campus · A/D to steer',
                  availableWithBeer: true,
                  trigger: () => {
                    todo?.complete('parachute');
                    player?.startParachute(distanceM => {
                      drunkOverlay?.showDialogue('DU BOIS 26F JUMP', `LANDED! Glided ${distanceM} m from Du Bois 26F`, 3200);
                    });
                  },
                };
              }
              return {
                action: '[E] Elevator to Ground',
                detail: player.overlook.name,
                trigger: () => {
                  soundscape.playBreakerClunk();
                  fastTravel({ id: 'mcguirk-stadium', name: 'Warren McGuirk Alumni Stadium', anchor: [-765.5, 1256.1] });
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
        const destinations = createDestinations(zones);
        const cinemaMode = previewOptions.get('cinema') === '1';
        if (!cinemaMode) {
          const initialTodo: TodoId[] = [];
          if (passport.has('rail-jam')) initialTodo.push('rail-jam');
          if (passport.has('skate')) initialTodo.push('skate-trick');
          if (passport.has('pizza')) initialTodo.push('pizza');
          todo = createTodoChecklist(container, {
            initialDone: initialTodo,
            onTravel: targetId => {
              if (targetId === 'mcguirk-tailgate') {
                const stadium = zones.landmarks.find(l => l.id === 'mcguirk-stadium');
                if (stadium) {
                  const [tx, tz] = toWorld(stadium, [8, 90]);
                  const [ax, az] = toWorld(stadium, [8, 95]);
                  fastTravel({
                    id: 'mcguirk-tailgate',
                    name: 'McGuirk Tailgate',
                    anchor: [ax, az],
                    returnHeading: Math.atan2(tx - ax, az - tz),
                  });
                  return;
                }
                targetId = 'mcguirk-stadium';
              }
              const target = destinations.resolve(targetId);
              if (target) fastTravel(target);
            },
          });
        }
        map = createCampusMap(
          container,
          data,
          destinations,
          discovery.discovered,
          passport,
          fastTravel,
          inviteFriend,
          (id) => ({
            url: viewpointUrl(new URL(location.href), id, lighting.timeOfDay),
            time: TIME_LABELS[lighting.timeOfDay],
          }),
          () => lastStop,
          () => playingMultiplayer && mpUrl ? presence?.connected ? 'Online' : 'Offline' : 'Solo',
          ensurePresence,
        );
        // Apply shareable deep-link (?loc=...&tod=golden|sunset|night) if present on load.
        const deepParams = new URLSearchParams(location.search);
        const deepTod = deepParams.get('tod');
        if (deepTod === 'golden' || deepTod === 'sunset' || deepTod === 'night') {
          lighting.setTimeOfDay(deepTod);
          menuSync?.syncTimeLabel?.(TIME_LABELS[deepTod]);
        }
        const deepLoc = deepParams.get('loc')?.toLowerCase();
        if (deepLoc) {
          const resolved = destinations.resolve(deepLoc);
          if (resolved) fastTravel(resolved, true);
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
            requestRender();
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
            requestRender();
          },
          onOpenMap: () => toggleMap(),
          onToggleView: () => {
            player?.toggleView();
            requestRender();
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
      lighting.invalidateShadows();
      perf.markTerrainReady();
      building = false;
      requestRender();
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
      title?.dispose();
      intro?.dispose();
      map?.dispose();
      pauseMenu?.dispose();
      todo?.dispose();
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
      drunkPass.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;
