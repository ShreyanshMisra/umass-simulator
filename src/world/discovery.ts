import './discovery.css';
import { createDiscoveryTracker } from './discovery-tracker';
import type { DiscoveryZone } from './geodata';

const labels: Record<DiscoveryZone['kind'], string> = {
  residential: 'Residential area', landmark: 'Campus landmark', dining: 'Dining commons',
  downtown: 'Downtown Amherst', venue: 'Downtown Amherst',
};

export function createDiscovery(container: HTMLElement, zones: readonly DiscoveryZone[]) {
  const tracker = createDiscoveryTracker(zones);
  const toast = document.createElement('div');
  toast.className = 'discovery-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-atomic', 'true');
  const name = document.createElement('strong'), kind = document.createElement('small');
  toast.append(name, kind);
  toast.hidden = true;
  container.append(toast);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    discovered: tracker.discovered,
    update(x: number, z: number) {
      const zone = tracker.update(x, z);
      if (!zone) return;
      clearTimeout(timer);
      name.textContent = zone.name;
      kind.textContent = labels[zone.kind];
      toast.hidden = true;
      void toast.offsetWidth;
      toast.hidden = false;
      timer = setTimeout(() => { toast.hidden = true; }, 2800);
    },
    dispose() { clearTimeout(timer); toast.remove(); },
  };
}
