import './style.css';
import { createEngine } from './engine';
import { mountTerrainUI } from './ui';
import { loadGroundOrtho, loadTerrainData } from './world/load-terrain';

const container = document.querySelector<HTMLElement>('#app');
if (!container) throw new Error('Missing #app mount point.');

const ui = mountTerrainUI(container, muted => engine?.soundscape.setMuted(muted),
  () => engine?.toggleBike(), () => engine?.toggleView(), () => engine?.toggleMap(),
  () => engine?.toggleRecord());
const controller = new AbortController();
let engine: ReturnType<typeof createEngine> | undefined;

async function start(mount: HTMLElement) {
  try {
    engine = createEngine(mount, ui.update, ui.setRecording, ui.setContextLost);
    const data = await loadTerrainData(controller.signal);
    if (controller.signal.aborted) return;
    engine.setTerrain(data);
    ui.ready();
    // The aerial ground layer streams in after first paint; the ground is complete without it.
    const active = engine;
    const ortho = loadGroundOrtho(controller.signal, Math.min(4, active.renderer.capabilities.getMaxAnisotropy()))
      .then(texture => { if (texture && !controller.signal.aborted) active.setGroundOrtho(texture); })
      .catch(() => undefined);
    if (engine.debugView) exposeDebugHooks(engine, ortho);
  } catch (error) {
    if (controller.signal.aborted) return;
    controller.abort();
    ui.error(engine ? 'Terrain unavailable' : 'WebGL unavailable');
    engine?.dispose();
    engine = undefined;
    console.error(error);
  }
}

/** Hooks for the screenshot grader: wait for landmarks, the aerial and a settled frame; read batch counts. */
function exposeDebugHooks(active: NonNullable<typeof engine>, ortho: Promise<void>) {
  document.body.classList.add('debug-cam');
  const ready = Promise.all([active.whenLandmarksReady(), ortho]).then(() => new Promise<void>(resolve => {
    active.requestRender();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  Object.assign(window, {
    __umass: {
      ready,
      stats: () => ({ ...active.renderer.info.render, geometries: active.renderer.info.memory.geometries }),
      markers: () => active.landmarkMarkers(),
    },
  });
}

void start(container);
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    controller.abort();
    engine?.dispose();
    ui.dispose();
  });
}
