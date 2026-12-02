import type { WebGLRenderer } from 'three';

export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  calls: number;
  triangles: number;
  points: number;
  lines: number;
  geometries: number;
  textures: number;
  shadowUpdates: number;
  firstFrameMs: number | null;
  glError: number;
}

export interface BenchResult {
  gpuMs: number;
  calls: number;
  triangles: number;
  glError: number;
}

/**
 * Lightweight `?perf=1` profiler + GPU-synced `window.__umassBench(n)` (roadmap Task 6.2).
 * Inactive unless `?perf=1` is present in the URL query string.
 */
export function createPerfMonitor(
  container: HTMLElement,
  renderer: WebGLRenderer,
  renderOnce?: () => void,
  search = location.search,
) {
  function bench(count = 60): BenchResult {
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    const run = renderOnce ?? (() => {});
    run();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < count; i++) run();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const gpuMs = Math.round(((performance.now() - t0) / count) * 100) / 100;
    const { calls, triangles } = renderer.info.render;
    return { gpuMs, calls, triangles, glError: gl.getError() };
  }

  Object.assign(window, { __umassBench: bench, bench });

  const enabled = new URLSearchParams(search).get('perf') === '1';
  if (!enabled) {
    return {
      enabled: false,
      markTerrainReady() {},
      beginFrame() {},
      endFrame(_shadowUpdates: number) {},
      snapshot(): PerfSnapshot | undefined { return undefined; },
      dispose() {
        const w = window as { __umassBench?: unknown; bench?: unknown };
        delete w.__umassBench;
        delete w.bench;
      },
    };
  }

  const hud = document.createElement('div');
  hud.className = 'perf-hud';
  hud.setAttribute('aria-hidden', 'true');
  hud.textContent = 'PERF: measuring...';
  container.append(hud);

  const bootAt = performance.now();
  let terrainReadyAt = bootAt;
  let firstFrameMs: number | null = null;
  let frameStart = 0;
  let frames = 0;
  let windowStart = performance.now();
  let renderMsSum = 0;
  let lastLog = windowStart;
  let latest: PerfSnapshot = {
    fps: 0, frameMs: 0, calls: 0, triangles: 0, points: 0, lines: 0,
    geometries: 0, textures: 0, shadowUpdates: 0, firstFrameMs: null, glError: 0,
  };

  Object.assign(window, {
    __umassPerf: () => latest,
  });

  return {
    enabled: true,
    markTerrainReady() {
      terrainReadyAt = performance.now();
    },
    beginFrame() {
      frameStart = performance.now();
    },
    endFrame(shadowUpdates: number) {
      const now = performance.now();
      if (firstFrameMs === null) {
        firstFrameMs = Math.round((now - terrainReadyAt) * 10) / 10;
        console.info(`[perf] first frame ready in ${firstFrameMs} ms (total from boot: ${Math.round(now - bootAt)} ms)`);
      }
      frames++;
      renderMsSum += now - frameStart;
      const elapsed = now - windowStart;
      const { render, memory } = renderer.info;
      latest = {
        fps: elapsed > 0 ? Math.round((frames * 1000) / elapsed) : latest.fps,
        frameMs: Math.round((renderMsSum / frames) * 100) / 100,
        calls: render.calls,
        triangles: render.triangles,
        points: render.points,
        lines: render.lines,
        geometries: memory.geometries,
        textures: memory.textures,
        shadowUpdates,
        firstFrameMs,
        glError: latest.glError,
      };
      if (elapsed >= 500) {
        latest.glError = renderer.getContext().getError();
        hud.textContent =
          `FPS ${latest.fps} (${latest.frameMs.toFixed(1)} ms)\n` +
          `Calls ${latest.calls} | Tris ${(latest.triangles / 1000).toFixed(0)}k\n` +
          `Geom ${latest.geometries} | Tex ${latest.textures} | Shd ${latest.shadowUpdates}`;
        if (now - lastLog >= 2000) {
          console.info('[perf]', latest);
          lastLog = now;
        }
        frames = 0;
        renderMsSum = 0;
        windowStart = now;
      }
    },
    snapshot: () => latest,
    dispose() {
      hud.remove();
      const w = window as { __umassPerf?: unknown; __umassBench?: unknown; bench?: unknown };
      delete w.__umassPerf;
      delete w.__umassBench;
      delete w.bench;
    },
  };
}
