import type { RoadGeometry } from './road-geometry';
import type { RoadJob } from './road-worker';

/**
 * Drapes the roads on a worker while the main thread builds the rest of campus. Resolves to undefined when workers
 * are unavailable or fail, so the caller can build them itself.
 */
export function buildRoadsInWorker(job: RoadJob): Promise<RoadGeometry[] | undefined> {
  return new Promise(resolve => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./road-worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(undefined);
      return;
    }
    const finish = (built?: RoadGeometry[]) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(built);
    };
    const timer = setTimeout(finish, 12_000);
    worker.onmessage = ({ data }: MessageEvent<RoadGeometry[]>) => finish(data);
    worker.onerror = () => finish();
    worker.onmessageerror = () => finish();
    worker.postMessage(job);
  });
}
