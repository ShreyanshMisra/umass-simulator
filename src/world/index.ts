import type { WorldData } from '../types';

/** Contract for later terrain, building, foliage and pond implementations. */
export interface WorldSystem {
  data: WorldData;
  update(deltaSeconds: number): void;
  dispose(): void;
}
