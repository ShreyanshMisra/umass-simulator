import type { BuildingFootprint, Point, Polygon, RoadsPathsData, ZonesData } from '../world/geodata';
import type { Sheet } from '../world/map-sheet';
import { projection, visitPlaces, type VisitPlace, type ZoneVisits } from './visit-map';

async function loadMap(signal: AbortSignal) {
  async function layer<T>(file: string): Promise<T> {
    const response = await fetch('/world/' + file + '.json', { signal });
    if (!response.ok) throw new Error(file);
    return response.json();
  }
  const [zones, roads, buildings] = await Promise.all([
    layer<ZonesData>('zones'), layer<RoadsPathsData>('roads-paths'), layer<BuildingFootprint[]>('buildings'),
  ]);
  function trace(path: Path2D, points: Point[]) {
    path.moveTo(...points[0]!);
    for (let i = 1; i < points.length; i++) path.lineTo(...points[i]!);
  }
  function shapes(polygons: Polygon[]) {
    const path = new Path2D();
    for (const polygon of polygons) for (const ring of polygon) {
      trace(path, ring);
      path.closePath();
    }
    return path;
  }
  const streets = new Path2D(), paths = new Path2D();
  for (const road of roads.roads) {
    trace(/^(primary|secondary|tertiary|residential|unclassified)/.test(road.kind) ? streets : paths, road.points);
  }
  return {
    zones, streets, paths, pond: shapes(roads.pond),
    woods: shapes(zones.zones.filter(z => z.kind === 'woodland').map(z => z.polygon)),
    buildings: shapes([...buildings, ...zones.landmarkFootprints.filter(f => !f.id.startsWith('custom/'))].map(b => b.polygon)),
  };
}

const colors = ['#f4cb50', '#ed9332', '#e45c23', '#bb2f1e', '#78141b'];
const labels: Record<string, string> = {
  'mcguirk-stadium': 'McGuirk', 'mullins-center': 'Mullins', 'campus-pond': 'Campus Pond',
  'orchard-hill': 'Orchard Hill', southwest: 'Southwest', north: 'North',
  'amherst-rotary': 'Rotary', 'rec-room': 'The Rec Room', 'the-spoke': 'The Spoke', 'downtown-strip': 'N. Pleasant St',
  'amherst-cinema': 'Cinema', 'amherst-town-common': 'Town Common',
};

export function createHeatmap() {
  const root = document.createElement('section');
  root.className = 'stats-section visit-map';
  root.innerHTML = `<header><h2>Visit heat map</h2><div role="group" aria-label="Map area">
    <button class="stats-btn" data-area="campus">Campus</button>
    <button class="stats-btn" data-area="downtown">Downtown</button>
    </div></header>
    <div class="visit-panels">
      <div class="visit-sheet"><canvas role="img"></canvas><i hidden></i>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
      </div>
      <div class="visit-list" role="group" aria-label="Visits by place"></div>
    </div>
    <footer><span>Each visit counts once per place.</span><span class="visit-scale" hidden></span></footer>`;
  const canvas = root.querySelector('canvas')!;
  const pin = root.querySelector('i')!;
  const list = root.querySelector<HTMLElement>('.visit-list')!;
  const tabs = root.querySelectorAll<HTMLButtonElement>('[data-area]');
  const scale = root.querySelector<HTMLElement>('.visit-scale')!;
  const abort = new AbortController();
  let map: Awaited<ReturnType<typeof loadMap>> | undefined;
  let pending = false, sheet: Sheet = 'campus', selected = '';
  let counts: ZoneVisits | undefined;
  let places: VisitPlace[] = [];
  let maximum = 0;
  const color = (n: number) => {
    const intensity = maximum <= 1 ? 1 : Math.sqrt((n - 1) / (maximum - 1));
    return colors[Math.round(intensity * (colors.length - 1))]!;
  };
  const number = (n: number) => n.toLocaleString('en-US');
  let pixels: Point[] = [];
  function select(index: number) {
    const place = places[index];
    selected = place?.id ?? '';
    pin.hidden = !place;
    if (place) {
      const [x, y] = pixels[index]!;
      pin.style.transform = `translate(${x}px, ${y}px)`;
    }
    for (let i = 0; i < list.children.length; i++) list.children[i]!.setAttribute('aria-pressed', String(i === index));
  }

  function draw() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!map || !places.length || width < 64 || height < 64) return;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d')!;
    const view = projection(places, width, height);
    pixels = places.map(p => view.pixel(p.point));
    ctx.scale(ratio, ratio);
    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    ctx.fillStyle = '#b5bd95'; ctx.fill(map.woods, 'evenodd');
    ctx.strokeStyle = '#c8bda4'; ctx.lineWidth = 0.7 / view.scale; ctx.stroke(map.paths);
    ctx.strokeStyle = '#fff9e6'; ctx.lineWidth = 2 / view.scale; ctx.stroke(map.streets);
    ctx.fillStyle = '#a99b84'; ctx.fill(map.buildings, 'evenodd');
    ctx.fillStyle = '#7dabb3'; ctx.fill(map.pond, 'evenodd');
    ctx.restore();
    // Draw the busiest sites last. Overlapping districts never add to a site's count.
    for (let i = places.length - 1; i >= 0; i--) {
      const place = places[i]!;
      if (!place.visits) continue;
      const [x, y] = pixels[i]!;
      const r = 10 + 19 * Math.sqrt(place.visits / maximum);
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
      gradient.addColorStop(0, color(place.visits));
      gradient.addColorStop(0.32, color(place.visits) + 'dc');
      gradient.addColorStop(0.72, '#ffa52780');
      gradient.addColorStop(1, '#ffcb4800');
      ctx.fillStyle = gradient;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    ctx.font = 'bold 11px Tahoma, Verdana, sans-serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#faf1d9';
    ctx.fillStyle = '#403226';
    places.forEach((place, i) => {
      const text = labels[place.id];
      if (!text) return;
      const [x, y] = pixels[i]!;
      const span = ctx.measureText(text).width + 16;
      const left = x > span && (x < width / 2 || x + span > width);
      ctx.textAlign = left ? 'right' : 'left';
      const dx = left ? x - 12 : x + 12;
      ctx.strokeText(text, dx, y + 4);
      ctx.fillText(text, dx, y + 4);
    });
    ctx.textAlign = 'center';
    ctx.fillText('▲', width - 16, 16);
    ctx.fillText('N', width - 16, 29);
    select(places.findIndex(p => p.id === selected));
  }

  canvas.onclick = e => {
    let index = -1, distance = 22;
    pixels.forEach(([x, y], i) => {
      const d = Math.hypot(e.offsetX - x, e.offsetY - y);
      if (places[i]!.visits && d < distance) { distance = d; index = i; }
    });
    if (index < 0) return;
    select(index);
    const row = list.children[index] as HTMLElement;
    list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
  };

  function render() {
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(sheet === tab.dataset.area));
    if (!map || !counts) return;
    list.replaceChildren();
    pin.hidden = true;
    const all = visitPlaces(map.zones, counts);
    maximum = all[0]?.visits ?? 0;
    places = all.filter(p => p.sheet === sheet);
    const active = places.filter(p => p.visits);
    canvas.setAttribute('aria-label', `${sheet === 'campus' ? 'Campus' : 'Downtown'} visits. Counts listed by place.`);
    scale.hidden = maximum <= 1 || !active.length;
    scale.replaceChildren('1', ...colors.map(c => {
      const swatch = document.createElement('b');
      swatch.style.backgroundColor = c;
      return swatch;
    }), number(maximum));
    if (!active.length) list.textContent = 'No visits recorded in this area yet.';
    for (const [i, place] of active.entries()) {
      const row = document.createElement('button');
      const name = document.createElement('span'), total = document.createElement('strong');
      name.textContent = place.name;
      total.textContent = number(place.visits);
      total.style.borderColor = color(place.visits);
      row.append(name, total);
      row.onclick = () => select(i);
      list.append(row);
    }
    if (!active.some(p => p.id === selected)) selected = active[0]?.id ?? '';
    draw();
  }
  for (const tab of tabs) tab.onclick = () => {
    sheet = tab.dataset.area === 'campus' ? 'campus' : 'downtown';
    list.scrollTop = 0;
    render();
  };
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);
  return {
    root,
    async update(next?: ZoneVisits) {
      counts = next;
      if (!counts) { root.hidden = true; return; }
      root.hidden = false;
      if (!map && !pending) {
        pending = true;
        render();
        list.textContent = 'Loading map...';
        try { map = await loadMap(abort.signal); }
        catch { list.textContent = 'Map unavailable. Refresh to retry.'; return; }
        finally { pending = false; }
      }
      if (map && !abort.signal.aborted) render();
    },
    dispose() { abort.abort(); resize.disconnect(); },
  };
}
