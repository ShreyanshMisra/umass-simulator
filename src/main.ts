import './style.css';
import { createEngine } from './engine';
import { mountTerrainUI } from './ui';
import { loadTerrainData } from './world/load-terrain';

const container = document.querySelector<HTMLElement>('#app');
if (!container) throw new Error('Missing #app mount point.');

const ui = mountTerrainUI(container, muted => engine?.soundscape.setMuted(muted));
const controller = new AbortController();
let engine: ReturnType<typeof createEngine> | undefined;

async function start(mount: HTMLElement) {
  try {
    engine = createEngine(mount);
    const data = await loadTerrainData(controller.signal);
    if (controller.signal.aborted) return;
    engine.setTerrain(data);
    ui.ready();
    if (engine.debugView) exposeDebugHooks(engine);
  } catch (error) {
    if (controller.signal.aborted) return;
    controller.abort();
    ui.error(engine ? 'Terrain unavailable' : 'WebGL unavailable');
    engine?.dispose();
    engine = undefined;
    console.error(error);
  }
}

/** Hooks for the screenshot grader: wait for landmarks and a settled frame, read batch counts. */
function exposeDebugHooks(active: NonNullable<typeof engine>) {
  document.body.classList.add('debug-cam');
  const ready = active.whenLandmarksReady().then(() => new Promise<void>(resolve => {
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
