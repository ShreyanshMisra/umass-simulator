import { createEngine, createRenderer } from './engine';
import { mountTerrainUI } from './ui';
import { loadGroundOrtho, loadLawnMaps, loadTerrainData } from './world/load-terrain';

function supportsWebGL2(): boolean {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

export function bootGame(container: HTMLElement): () => void {
  const ui = mountTerrainUI(container, {
    setMuted: muted => engine?.soundscape.setMuted(muted),
    toggleBike: () => engine?.toggleBike(),
    toggleView: () => engine?.toggleView(),
    toggleMap: () => engine?.toggleMap(),
    toggleMenu: () => engine?.toggleMenu(),
    openGraphics: () => engine?.openGraphics(),
    toggleRecord: () => engine?.toggleRecord(),
    snapPostcard: () => engine?.snapPostcard(),
    cycleTime: () => engine?.cycleTimeOfDay(),
    cycleQuality: () => engine?.cycleQuality(),
    sportPress: action => engine?.sportPress(action),
    sportRelease: () => engine?.sportRelease(),
    sportCancel: () => engine?.sportCancel(),
    thankDriver: () => engine?.thankDriver(),
    hop: () => engine?.hop(),
    react: id => engine?.react(id) ?? false,
    hasPresence: () => engine?.hasPresence() ?? false,
  });
  const controller = new AbortController();
  let engine: ReturnType<typeof createEngine> | undefined;

  async function start(mount: HTMLElement) {
    let phase: 'webgl' | 'download' | 'init' = 'webgl';
    const webglMessage = 'WebGL 2 is required. On desktop, enable Hardware Acceleration in your browser settings or try Chrome/Edge/Safari.';
    if (!supportsWebGL2()) {
      ui.error(webglMessage);
      return;
    }
    let renderer: ReturnType<typeof createRenderer> | undefined;
    try {
      renderer = createRenderer();
      phase = 'init';
      engine = createEngine(renderer, mount, ui.update, ui.setRecording, ui.setContextLost, {
        cycleTime: () => {
          const label = engine?.cycleTimeOfDay();
          if (label) ui.setTimeLabel(label);
          return label;
        },
        onEnterGame: ui.onEnterGame,
        toggleMute: ui.toggleMute,
        syncTimeLabel: ui.setTimeLabel,
        getTimeLabel: ui.getTimeLabel,
        syncQualityLabel: ui.setQualityLabel,
        isMuted: ui.isMuted,
      });
      ui.setQualityLabel(engine.qualityLabel());
      ui.setProgress(0.06, 'Downloading UMass terrain...');
      phase = 'download';
      const data = await loadTerrainData(controller.signal, (frac, label) => {
        ui.setProgress(0.06 + frac * 0.66, label);
      });
      phase = 'init';
      if (controller.signal.aborted) return;
      ui.setProgress(0.80, 'Building campus landmarks and foliage...');
      await engine.setTerrain(data, frac => ui.setProgress(0.80 + frac * 0.15));
      if (controller.signal.aborted) return;
      ui.setProgress(0.95, 'Preparing golden-hour light...');
      const active = engine;
      const anisotropy = active.renderer.capabilities.getMaxAnisotropy();
      // Phones and Apple GPUs keep the aerial ASTC-compressed in GPU memory. ?ktx2=0 forces the WebP.
      const astc = active.renderer.extensions.has('WEBGL_compressed_texture_astc') &&
        new URLSearchParams(location.search).get('ktx2') !== '0';
      const ortho = loadGroundOrtho(controller.signal, Math.min(4, anisotropy), astc)
        .then(texture => {
          if (texture && !controller.signal.aborted) active.setGroundOrtho(texture);
          else texture?.dispose();
        }).catch(() => undefined);
      const lawn = loadLawnMaps(Math.min(8, anisotropy))
        .then(maps => { if (maps) active.setLawnMaps(maps); });
      const groundAssets = Promise.all([ortho, lawn]).then(() => undefined);
      if (engine.debugView) exposeDebugHooks(engine, groundAssets);
      else if (new URLSearchParams(location.search).get('launch') === '1') exposeLaunchHooks(engine, groundAssets);
      // The boot screen comes down right after the first frame is drawn (same frame), once its shaders are compiled.
      void active.firstFrame.then(() => { if (!controller.signal.aborted) ui.ready(); });
    } catch (error) {
      if (controller.signal.aborted) return;
      controller.abort();
      const messages = {
        webgl: webglMessage,
        download: 'Terrain data unavailable. Check your connection.',
        init: 'Could not start the 3D view on this browser.',
      };
      ui.error(messages[phase]);
      if (engine) engine.dispose();
      else renderer?.dispose();
      engine = undefined;
      console.error(error);
    }
  }

  /** Hooks for screenshot grading & diagnostics: expose stats, markers, and time-of-day helper. */
  function exposeDebugHooks(active: NonNullable<typeof engine>, groundAssets: Promise<void>) {
    document.body.classList.add('debug-cam');
    const ready = Promise.all([active.whenLandmarksReady(), groundAssets]).then(() => new Promise<void>(resolve => {
      active.requestRender();
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    Object.assign(window, {
      __umass: {
        ready,
        setTimeOfDay: active.setTimeOfDay,
        setQuality: active.setQuality,
        stats: () => ({ ...active.renderer.info.render, geometries: active.renderer.info.memory.geometries }),
        markers: () => active.landmarkMarkers(),
      },
    });
  }

  /** Hooks for automated Playwright launch clip capture (live UI intact). */
  function exposeLaunchHooks(active: NonNullable<typeof engine>, groundAssets: Promise<void>) {
    const ready = Promise.all([active.whenLandmarksReady(), groundAssets]).then(() => undefined);
    Object.assign(window, {
      __umass: {
        ready,
        teleport: active.teleport,
        teleportExact: active.teleportExact,
        setCharacter: active.setCharacter,
        setTimeOfDay: (tod: Parameters<typeof active.setTimeOfDay>[0]) => {
          active.setTimeOfDay(tod);
          ui.setTimeLabel(tod === 'golden' ? 'Golden' : tod === 'sunset' ? 'Sunset' : 'Night');
        },
        markers: () => active.landmarkMarkers(),
        playerState: () => active.playerState(),
        inspectArrival: active.inspectArrival,
        setQuality: active.setQuality,
        stats: () => ({ ...active.renderer.info.render, geometries: active.renderer.info.memory.geometries }),
      },
    });
  }

  void start(container);

  return () => {
    controller.abort();
    engine?.dispose();
    ui.dispose();
  };
}
