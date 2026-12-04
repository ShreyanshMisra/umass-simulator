import type { Point, Polygon } from '../world/geodata';
import type { TerrainData } from '../world/load-terrain';
import { BANKS } from '../world/pond-fires';
import './campus-map.css';

type Sheet = 'campus' | 'downtown';
// The downtown approach begins just north of the Triangle Street rotary.
function sheetAt(x: number, z: number): Sheet {
  return x > 0 && z >= 750 ? 'downtown' : 'campus';
}
type MapPlace = { id: string; name: string; kind: string; anchor: Point; sheet: Sheet; polygons: Polygon[]; shape: Path2D };
type Rect = { x: number; y: number; w: number; h: number };

function trace(path: Path2D, points: Point[], closed: boolean) {
  if (!points.length) return;
  path.moveTo(...points[0]!);
  for (let i = 1; i < points.length; i++) path.lineTo(...points[i]!);
  if (closed) path.closePath();
}

function outline(polygons: Polygon[]) {
  const path = new Path2D();
  for (const polygon of polygons) for (const ring of polygon) trace(path, ring, true);
  return path;
}

function center(polygon: Polygon): Point {
  const ring = polygon[0]!;
  let x = 0, z = 0, area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    const cross = ax * bz - bx * az;
    x += (ax + bx) * cross; z += (az + bz) * cross; area += cross;
  }
  return area ? [x / (3 * area), z / (3 * area)] : ring[0]!;
}

function prepare(data: TerrainData) {
  const woods = outline(data.zones.zones.filter(zone => zone.kind === 'woodland').map(zone => zone.polygon));
  const buildings = outline([...data.buildings, ...data.zones.landmarkFootprints].map(b => b.polygon));
  const pond = outline(data.roadsPaths.pond);
  const roads = new Path2D(), lanes = new Path2D(), walks = new Path2D();
  for (const road of data.roadsPaths.roads) {
    const major = /^(primary|secondary|tertiary)/.test(road.kind);
    const minor = ['service', 'residential', 'unclassified'].includes(road.kind);
    trace(major ? roads : minor ? lanes : walks, road.points, false);
  }
  const places = data.zones.discoveryZones.map((place): MapPlace => {
    const hero = data.zones.landmarks.find(site => site.id === place.id);
    const anchor: Point = place.travelPoint ?? (hero ? [hero.x, hero.z] : center(place.polygon));
    const polygons = [place.polygon, ...(place.additionalPolygons ?? [])];
    return { id: place.id, name: place.name, kind: place.kind, anchor, sheet: sheetAt(...anchor), polygons, shape: outline(polygons) };
  });
  const viewpoints: { id: string; name: string; kind: string; sheet: Sheet; anchor: Point }[] = [
    { id: 'du-bois-overlook', name: 'Du Bois 26F Overlook', kind: 'viewpoint', sheet: 'campus', anchor: [-126.4, -158] },
    { id: 'orchard-hill-crest', name: 'Orchard Hill Crest', kind: 'viewpoint', sheet: 'campus', anchor: [554, -246] },
    { id: 'mcguirk-press-box', name: 'McGuirk Press Box', kind: 'viewpoint', sheet: 'campus', anchor: [-832, 1256] },
  ];
  for (const vp of viewpoints) {
    if (places.some(p => p.id === vp.id)) continue;
    const [ax, az] = vp.anchor;
    places.push({
      id: vp.id,
      name: vp.name,
      kind: vp.kind,
      polygons: [[[[ax - 8, az - 8], [ax + 8, az - 8], [ax + 8, az + 8], [ax - 8, az + 8]]]],
      anchor: vp.anchor,
      sheet: vp.sheet,
      shape: new Path2D(),
    });
  }
  return { woods, buildings, pond, roads, lanes, walks, places };
}

function overlap(a: Rect, b: Rect) {
  return Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
}

export interface MapTravelTarget {
  id: string;
  name: string;
  anchor: Point;
}

export function createCampusMap(
  container: HTMLElement,
  data: TerrainData,
  discovered: ReadonlySet<string>,
  onTravel?: (target: MapTravelTarget) => void,
  onShareLink?: (nearestId: string) => string,
) {
  const dialog = document.createElement('dialog');
  dialog.className = 'campus-map';
  dialog.setAttribute('aria-label', 'Campus and downtown map');
  dialog.innerHTML = `<header><h2>Amherst field map</h2><div class="map-header-actions"><button type="button" data-share title="Copy shareable link to your current spot &amp; time">Share Link</button><button type="button" data-close aria-label="Close map">Close ×</button></div></header>
    <nav aria-label="Map sheets"><button type="button" data-sheet="campus">UMass campus</button><button type="button" data-sheet="downtown">Downtown Amherst</button></nav>
    <div class="map-frame"><canvas role="img"></canvas><i class="map-player" aria-hidden="true"></i>
    <span class="map-north" aria-label="North is up">▲<br>N</span></div>
    <footer><span><i class="key-player"></i>You</span><span><i class="key-seen"></i>Discovered</span><span><i class="key-unseen"></i>Unexplored</span><span><i class="key-fire"></i>Pond fire</span><span class="map-travel-hint">Click a label to fast travel</span></footer>
    <small>© OpenStreetMap contributors</small>`;
  container.append(dialog);
  const canvas = dialog.querySelector('canvas')!;
  const frame = dialog.querySelector<HTMLElement>('.map-frame')!;
  const arrow = dialog.querySelector<HTMLElement>('.map-player')!;
  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-sheet]'));
  let layers: ReturnType<typeof prepare> | undefined;
  let sheet: Sheet = 'campus', x = 0, z = 0, heading = 0, scale = 1, ox = 0, oy = 0;
  let zoom = 1, shiftX = 0, shiftY = 0, wheelFrame = 0;
  let drawnCount = -1;
  let hitTargets: { place: MapPlace; px: number; py: number; rect: Rect }[] = [];
  function moveArrow() {
    const px = x * scale + ox, py = z * scale + oy;
    arrow.hidden = px < 0 || px > frame.clientWidth || py < 0 || py > frame.clientHeight;
    arrow.style.transform = `translate(${px}px, ${py}px) rotate(${heading}rad)`;
  }
  function draw() {
    if (!dialog.open) return;
    layers ??= prepare(data);
    const width = frame.clientWidth, height = frame.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d')!;
    const places = layers.places.filter(place => place.sheet === sheet);
    const coords = places.flatMap(p => p.polygons.flatMap(polygon => polygon[0]!));
    // Include the player's position on their current sheet, even at the terrain boundary.
    if (sheet === sheetAt(x, z)) coords.push([x, z]);
    const xs = coords.map(p => p[0]), zs = coords.map(p => p[1]);
    const west = Math.min(...xs) - 45, east = Math.max(...xs) + 45;
    const north = Math.min(...zs) - 62, south = Math.max(...zs) + 62;
    scale = Math.min((width - 18) / (east - west), (height - 24) / (south - north));
    scale *= zoom;
    ox = shiftX + (width - (east + west) * scale) / 2; oy = shiftY + (height - (south + north) * scale) / 2;
    ctx.setTransform(scale * ratio, 0, 0, scale * ratio, ox * ratio, oy * ratio);
    function fill(path: Path2D, color: string) { ctx.fillStyle = color; ctx.fill(path, 'evenodd'); }
    function stroke(path: Path2D, color: string, thickness: number) {
      ctx.strokeStyle = color; ctx.lineWidth = thickness; ctx.stroke(path);
    }
    fill(layers.woods, '#c1c8aa');
    for (const place of places) fill(place.shape, discovered.has(place.id) ? '#d2ae93' : '#d8cfb7');
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    stroke(layers.walks, '#d6ccb7', 2.6);
    stroke(layers.lanes, '#f8f2df', 6);
    stroke(layers.roads, '#b5a993', 11); stroke(layers.roads, '#faf3df', 7);
    fill(layers.buildings, '#baae97'); fill(layers.pond, '#8db2b0');
    for (const place of places) stroke(place.shape, discovered.has(place.id) ? '#98574d' : '#afa489', 1 / scale);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const used: Rect[] = [{ x: width - 37, y: 0, w: 37, h: 48 }];
    if (sheet === 'campus') for (const [fx, fz] of BANKS) {
      const px = fx * scale + ox, py = fz * scale + oy;
      ctx.save(); ctx.translate(px, py);
      ctx.beginPath(); ctx.moveTo(-3, 3); ctx.quadraticCurveTo(-5, 0, -1, -3);
      ctx.lineTo(0, -1); ctx.lineTo(1, -6); ctx.quadraticCurveTo(7, 1, 3, 3); ctx.closePath();
      ctx.fillStyle = '#af5229'; ctx.fill(); ctx.strokeStyle = '#fff3dc'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      used.push({ x: px - 4, y: py - 6, w: 9, h: 10 });
    }
    const labels = places.map(place => {
      const [ax, az] = place.anchor;
      return { place, px: ax * scale + ox, py: az * scale + oy };
    }).filter(({px, py}) => px >= 0 && px <= width && py >= 0 && py <= height).sort((a, b) => a.py - b.py);
    const markers = labels.map(({ px, py }) => ({ x: px - 4, y: py - 4, w: 8, h: 8 }));
    const captions = labels.map(({ place, px, py }) => {
      const name = place.name.replace(/ Residential Area$/i, '').replace('Commonwealth Honors College', 'Honors College').replace(/ Dining Commons$/, ' Dining');
      const weight = place.kind === 'residential' || place.kind === 'downtown' ? 'bold ' : '';
      const font = weight + '12px Tahoma, Verdana, sans-serif';
      ctx.font = font;
      const w = ctx.measureText(name).width + 5, h = 16;
      let best: Rect = { x: 0, y: 0, w, h }, score = Infinity;
      for (const offset of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6]) for (const side of [1, -1]) {
        const rect = { x: Math.max(2, Math.min(width - w - 2, side > 0 ? px + 9 : px - 9 - w)),
          y: Math.max(2, Math.min(height - h - 2, py - h / 2 + offset * h)), w, h };
        const cost = used.reduce((a, b) => a + overlap(rect, b) * 150, 0) +
          markers.reduce((a, b) => a + overlap(rect, b) * 8, 0) +
          Math.abs(rect.y + h / 2 - py) + Math.min(Math.abs(rect.x - px), Math.abs(rect.x + w - px));
        if (cost < score) { best = rect; score = cost; }
      }
      used.push(best);
      return { place, px, py, name, font, rect: best };
    });
    hitTargets = captions.map(({ place, px, py, rect }) => ({ place, px, py, rect }));
    for (const { px, py, rect } of captions) {
      const tx = Math.max(rect.x, Math.min(px, rect.x + rect.w)), ty = rect.y + rect.h / 2;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty);
      ctx.strokeStyle = '#776c58'; ctx.lineWidth = .85; ctx.stroke();
    }
    for (const { place, px, py, name, font, rect } of captions) {
      const seen = discovered.has(place.id);
      ctx.fillStyle = seen ? '#881c1c' : '#faf2de'; ctx.strokeStyle = seen ? '#672220' : '#675f4d';
      ctx.lineWidth = 1.2; ctx.fillRect(px - 2.5, py - 2.5, 5, 5); ctx.strokeRect(px - 2.5, py - 2.5, 5, 5);
      ctx.font = font; ctx.textBaseline = 'middle'; ctx.lineWidth = 3.5; ctx.strokeStyle = '#f4eddc';
      ctx.strokeText(name, rect.x + 2, rect.y + 8); ctx.fillStyle = seen ? '#782923' : '#37372e';
      ctx.fillText(name, rect.x + 2, rect.y + 8);
    }
    canvas.setAttribute('aria-label', places.map(place => place.name + (discovered.has(place.id) ? ', discovered' : ', unexplored')).join('. '));
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.sheet === sheet));
    moveArrow(); drawnCount = discovered.size;
  }
  function pickTarget(clientX: number, clientY: number) {
    const bounds = canvas.getBoundingClientRect();
    const lx = clientX - bounds.left, ly = clientY - bounds.top;
    let best: (typeof hitTargets)[number] | undefined, bestDist = Infinity;
    for (const item of hitTargets) {
      const inRect = lx >= item.rect.x - 4 && lx <= item.rect.x + item.rect.w + 4 &&
        ly >= item.rect.y - 3 && ly <= item.rect.y + item.rect.h + 3;
      const pinDist = Math.hypot(lx - item.px, ly - item.py);
      if (inRect || pinDist <= 14) {
        const d = inRect ? 0 : pinDist;
        if (d < bestDist) { best = item; bestDist = d; }
      }
    }
    return best?.place;
  }
  canvas.addEventListener('mousemove', event => {
    if (!onTravel) return;
    canvas.style.cursor = pickTarget(event.clientX, event.clientY) ? 'pointer' : 'crosshair';
  });
  canvas.addEventListener('click', event => {
    if (!onTravel) return;
    const hit = pickTarget(event.clientX, event.clientY);
    if (hit) onTravel({ id: hit.id, name: hit.name, anchor: hit.anchor });
  });
  canvas.addEventListener('wheel', event => {
    if (event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
    const next = Math.max(1, Math.min(6, zoom * Math.exp(-event.deltaY * unit * 0.002)));
    const ratio = next / zoom;
    const offset = (shift: number, cursor: number, size: number) => {
      const limit = size * (next - 1) / 2;
      return Math.max(-limit, Math.min(limit, shift * ratio + (cursor - size / 2) * (1 - ratio)));
    };
    shiftX = offset(shiftX, event.clientX - rect.left, rect.width);
    shiftY = offset(shiftY, event.clientY - rect.top, rect.height);
    zoom = next;
    if (!wheelFrame) wheelFrame = requestAnimationFrame(() => { wheelFrame = 0; draw(); });
  }, { passive: false });
  function resetZoom() { zoom = 1; shiftX = shiftY = 0; }
  for (const button of buttons) button.onclick = () => { sheet = button.dataset.sheet as Sheet; resetZoom(); draw(); };
  function toggle() {
    if (dialog.open) dialog.close();
    else { resetZoom(); sheet = sheetAt(x, z); dialog.showModal(); draw(); }
  }
  dialog.querySelector<HTMLButtonElement>('[data-close]')!.onclick = toggle;
  const shareBtn = dialog.querySelector<HTMLButtonElement>('[data-share]')!;
  let shareTimer: ReturnType<typeof setTimeout> | undefined;
  shareBtn.onclick = () => {
    if (!onShareLink) return;
    layers ??= prepare(data);
    let nearestId = 'campus-pond';
    let bestSq = Infinity;
    for (const p of layers.places) {
      const [ax, az] = p.anchor;
      const d = (ax - x) ** 2 + (az - z) ** 2;
      if (d < bestSq) { bestSq = d; nearestId = p.id; }
    }
    const url = onShareLink(nearestId);
    void navigator.clipboard?.writeText(url).catch(() => undefined);
    shareBtn.textContent = 'Copied!';
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => { shareBtn.textContent = 'Share Link'; }, 1600);
  };
  const resize = new ResizeObserver(draw);
  resize.observe(frame);
  return {
    toggle,
    get open() { return dialog.open; },
    update(nextX: number, nextZ: number, nextHeading: number) {
      const moved = nextX !== x || nextZ !== z || nextHeading !== heading;
      x = nextX; z = nextZ; heading = nextHeading;
      if (!dialog.open) return;
      if (drawnCount !== discovered.size) draw();
      else if (moved) moveArrow();
    },
    dispose() { cancelAnimationFrame(wheelFrame); clearTimeout(shareTimer); resize.disconnect(); if (dialog.open) dialog.close(); dialog.remove(); },
  };
}
