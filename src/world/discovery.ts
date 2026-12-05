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
  const pendingStamps: string[] = [];
  let showingStamp = false;
  function showStamp() {
    const title = pendingStamps.shift();
    showingStamp = title !== undefined;
    if (title === undefined) {
      toast.hidden = true;
      return;
    }
    show('Stamp Earned', title, showStamp);
  }
  function show(title: string, detail: string, done: () => void) {
    clearTimeout(timer);
    name.textContent = title;
    kind.textContent = detail;
    toast.hidden = true;
    void toast.offsetWidth;
    toast.hidden = false;
    timer = setTimeout(done, 2800);
  }
  return {
    stampEarned(title: string) {
      pendingStamps.push(title);
      if (!showingStamp) showStamp();
    },
    showBasket(points: 2 | 3) {
      if (!showingStamp) show(`+${points}`, 'Southwest Basketball', () => { toast.hidden = true; });
    },
    discovered: tracker.discovered,
    update(x: number, z: number) {
      const zone = tracker.update(x, z);
      if (zone && !showingStamp) show(zone.name, labels[zone.kind], () => { toast.hidden = true; });
    },
    dispose() { clearTimeout(timer); toast.remove(); },
  };
}
