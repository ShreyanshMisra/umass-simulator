import { PASSPORT_STAMPS, STAMP_PLACES, type Passport } from '../world/passport';
import { DORMS, FIRST_CLASS, lastClass, type UCard } from '../world/ucard';
import { renderPassportCard } from './passport-card';
import { deliverPostcard } from './postcard-share';
import type { Point, Polygon } from '../world/geodata';
import type { TerrainData } from '../world/load-terrain';
import { BANKS } from '../world/pond-fires';
import './campus-map.css';
import { unvisited, type createDestinations, type MapTravelTarget } from '../world/destinations';
import { mountAbout } from './about';
import { areaSpots, detached, fitView, hitTest, leaderEnd, labelPriority, mapName, placeLabels, sheetAt, type MapPlace as MapPlaceData, type Rect, type Sheet } from './map-labels';

type MapPlace = MapPlaceData & { shape: Path2D };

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

type Destinations = ReturnType<typeof createDestinations>;

function prepare(data: TerrainData, catalog: Destinations) {
  const woods = outline(data.zones.zones.filter(zone => zone.kind === 'woodland').map(zone => zone.polygon));
  // Open-air skate/snow spots reserve ground for grass & tree culling but are not buildings on the map.
  const openAir = new Set(['custom/umass-skate-park', 'custom/southwest-rail-jam']);
  const buildings = outline([...data.buildings, ...data.zones.landmarkFootprints.filter(f => !openAir.has(f.id))].map(b => b.polygon));
  const pond = outline(data.roadsPaths.pond);
  const roads = new Path2D(), lanes = new Path2D(), walks = new Path2D();
  for (const road of data.roadsPaths.roads) {
    const major = /^(primary|secondary|tertiary)/.test(road.kind);
    const minor = ['service', 'residential', 'unclassified'].includes(road.kind);
    trace(major ? roads : minor ? lanes : walks, road.points, false);
  }
  const places = catalog.places.map((place): MapPlace => ({ ...place, sheet: sheetAt(...place.anchor), shape: place.kind === 'viewpoint' ? new Path2D() : outline(place.polygons) }));
  return { woods, buildings, pond, roads, lanes, walks, places };
}

export function createCampusMap(
  container: HTMLElement,
  data: TerrainData,
  catalog: Destinations,
  discovered: ReadonlySet<string>,
  experiences: Passport,
  ucard: UCard,
  onTravel?: (target: MapTravelTarget) => void,
  onInvite?: () => Promise<string>,
  onShareLink?: (nearestId: string) => { url: string; time: string },
  previous?: () => MapTravelTarget | undefined,
  connection?: () => string,
  reconnect?: () => void,
  onGoHome?: () => void,
) {
  const dialog = document.createElement('dialog');
  dialog.className = 'campus-map';
  dialog.setAttribute('aria-label', 'Campus and downtown map');
  dialog.innerHTML = `<header><h2>Amherst field map</h2><div class="map-header-actions"><button type="button" data-about aria-haspopup="dialog">About</button><button type="button" data-invite>Invite Friend</button><button type="button" data-share title="Preview the selected or nearest place and time">Share Link</button><button type="button" data-close aria-label="Close map">Close ×</button></div></header>
    <nav aria-label="Map sheets"><button type="button" data-sheet="campus">UMass campus</button><button type="button" data-sheet="downtown">Downtown</button><button type="button" data-tab="passport">Passport</button></nav>
    <div class="map-share" hidden><span></span><button type="button">Copy link</button></div>
    <section class="map-passport" hidden aria-label="Campus Passport"><div class="passport-card"><strong>UCard</strong><select data-year aria-label="Class year"></select><select data-dorm aria-label="Where did you live?"></select><button type="button" data-home>Go</button><label data-start><input type="checkbox">Start here</label></div><div class="passport-heading"><h3></h3><button type="button" data-share-passport>[ Share Passport ]</button></div><div class="passport-stamps"></div></section>
    <div class="map-picker">
      <select aria-label="Fast travel destination"></select>
      <button type="button" data-go>Go</button>
      <button type="button" data-unvisited aria-pressed="false">Unvisited</button>
      <button type="button" data-back hidden>Return</button>
    </div>
    <div class="map-quick" role="group" aria-label="Quick fast travel"></div>
    <div class="map-frame"><canvas role="img"></canvas><i class="map-player" aria-hidden="true"></i>
    <span class="map-north" aria-label="North is up">▲<br>N</span></div>
    <footer><span><i class="key-player"></i>You</span><span><i class="key-seen"></i>Discovered</span><span><i class="key-unseen"></i>Unexplored</span><span><i class="key-fire"></i>Pond fire</span><span class="map-travel-hint"></span></footer>
    <small><button type="button" data-network hidden>Reconnect</button> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></small>`;
  container.append(dialog);
  mountAbout(dialog, 'map-about-title');
  dialog.querySelector('.map-travel-hint')!.textContent = matchMedia('(pointer: coarse)').matches
    ? 'Pinch to zoom, tap to travel' : 'Scroll to zoom, click to travel';
  const canvas = dialog.querySelector('canvas')!;
  const frame = dialog.querySelector<HTMLElement>('.map-frame')!;
  const arrow = dialog.querySelector<HTMLElement>('.map-player')!;
  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-sheet]'));
  let layers: ReturnType<typeof prepare> | undefined;
  let sheet: Sheet = 'campus', x = 0, z = 0, heading = 0, scale = 1, ox = 0, oy = 0;
  let zoom = 1, shiftX = 0, shiftY = 0, wheelFrame = 0;
  let drawnCount = -1;
  let hitItems: { id: string; place: MapPlace; x: number; y: number }[] = [];
  let hitPlaced: ReadonlyMap<string, Rect | null> = new Map();
  const callout = document.createElement('div');
  callout.className = 'map-callout';
  callout.setAttribute('role', 'group');
  callout.setAttribute('aria-label', 'Places here');
  callout.hidden = true;
  frame.append(callout);
  function moveArrow() {
    const px = x * scale + ox, py = z * scale + oy;
    arrow.hidden = px < 0 || px > frame.clientWidth || py < 0 || py > frame.clientHeight;
    arrow.style.transform = `translate(${px}px, ${py}px) rotate(${heading}rad)`;
  }
  function draw() {
    if (!dialog.open) return;
    layers ??= prepare(data, catalog);
    const width = frame.clientWidth, height = frame.clientHeight;
    if (!width || !height) return;
    callout.hidden = true;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d')!;
    const places = layers.places.filter(place => place.sheet === sheet);
    const coords = places.flatMap(p => p.polygons.flatMap(polygon => polygon[0]!));
    // Include the player's position on their current sheet, even at the terrain boundary.
    if (sheet === sheetAt(x, z)) coords.push([x, z]);
    ({ scale, ox, oy } = fitView(coords, width, height, zoom, shiftX, shiftY));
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
    // The player's arrow is drawn on top as HTML; keep labels off it.
    const playerX = x * scale + ox, playerY = z * scale + oy;
    used.push({ x: playerX - 9, y: playerY - 9, w: 18, h: 18 });
    const narrow = width < 520;
    const items = places.map(place => {
      const [ax, az] = place.anchor;
      return { place, x: ax * scale + ox, y: az * scale + oy };
    }).filter(({ x: px, y: py }) => px >= 0 && px <= width && py >= 0 && py <= height).map(({ place, x: px, y: py }) => {
      const { tier, rank, area } = labelPriority(place, discovered, [x, z]);
      const text = mapName(place.name);
      const font = (area ? 'bold 12px' : narrow ? '11px' : '12px') + ' Tahoma, Verdana, sans-serif';
      ctx.font = font;
      const spots = area ? areaSpots(place.polygons[0]![0]!.map(([wx, wz]) => [wx * scale + ox, wz * scale + oy] as const), [px, py]) : [];
      return { id: place.id, place, x: px, y: py, w: Math.ceil(ctx.measureText(text).width) + 4, h: area ? 15 : 14, tier, rank, area, text, font, spots };
    });
    const placed = placeLabels(items, width, height, used);
    hitItems = items.map(item => ({ id: item.id, place: item.place, x: item.x, y: item.y }));
    hitPlaced = placed;
    const shown = items.filter(item => placed.get(item.id));
    ctx.strokeStyle = '#776c58'; ctx.lineWidth = .85;
    for (const item of shown) {
      const rect = placed.get(item.id)!;
      if (item.area || !detached(item, rect)) continue;
      ctx.beginPath(); ctx.moveTo(item.x, item.y); ctx.lineTo(...leaderEnd(item, rect)); ctx.stroke();
    }
    ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const item of shown) {
      const rect = placed.get(item.id)!, seen = discovered.has(item.place.id);
      ctx.font = item.font; ctx.lineWidth = 3.5; ctx.strokeStyle = '#f4eddc';
      ctx.strokeText(item.text, rect.x + 2, rect.y + rect.h / 2 + .5); ctx.fillStyle = seen ? '#782923' : '#37372e';
      ctx.fillText(item.text, rect.x + 2, rect.y + rect.h / 2 + .5);
    }
    // Markers go on top, so one under an area name still shows.
    for (const item of items) {
      const rect = placed.get(item.id);
      // A centred area name stands in for its own marker.
      if (item.area && rect && rect.x < item.x && rect.x + rect.w > item.x && rect.y < item.y && rect.y + rect.h > item.y) continue;
      const seen = discovered.has(item.place.id);
      ctx.fillStyle = seen ? '#881c1c' : '#faf2de'; ctx.strokeStyle = seen ? '#672220' : '#675f4d';
      ctx.lineWidth = 1.2; ctx.fillRect(item.x - 2.5, item.y - 2.5, 5, 5); ctx.strokeRect(item.x - 2.5, item.y - 2.5, 5, 5);
    }
    canvas.dataset.labels = `${shown.length}/${items.length}`;
    canvas.setAttribute('aria-label', places.map(place => place.name + (discovered.has(place.id) ? ', discovered' : ', unexplored')).join('. '));
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.sheet === sheet));
    moveArrow(); drawnCount = discovered.size;
  }
  function pick(clientX: number, clientY: number) {
    const bounds = canvas.getBoundingClientRect();
    const lx = clientX - bounds.left, ly = clientY - bounds.top;
    const hit = hitTest(hitItems, hitPlaced, lx, ly);
    const byId = (id: string) => hitItems.find(item => item.id === id)!.place;
    return { lx, ly, label: hit.label ? byId(hit.label) : undefined, near: hit.near.map(byId) };
  }
  function travel(place: MapPlace) { onTravel?.({ id: place.id, name: place.name, anchor: place.anchor }); }
  // Tapping a marker without a label (or a cluster) lists the places there, each one a fast travel button.
  function showCallout(places: MapPlace[], lx: number, ly: number) {
    callout.replaceChildren(...places.map(place => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = place.name;
      if (discovered.has(place.id)) button.className = 'seen';
      button.onclick = () => { callout.hidden = true; travel(place); };
      return button;
    }));
    callout.hidden = false;
    const w = callout.offsetWidth, h = callout.offsetHeight;
    const left = Math.max(4, Math.min(frame.clientWidth - w - 4, lx + 10));
    const top = ly + 12 + h <= frame.clientHeight - 4 ? ly + 12 : Math.max(4, ly - 12 - h);
    callout.style.transform = `translate(${left}px, ${top}px)`;
  }
  canvas.addEventListener('mousemove', event => {
    if (!onTravel) return;
    const hit = pick(event.clientX, event.clientY);
    canvas.style.cursor = hit.label || hit.near.length ? 'pointer' : 'crosshair';
  });
  canvas.addEventListener('click', event => {
    if (!onTravel) return;
    callout.hidden = true;
    const hit = pick(event.clientX, event.clientY);
    const only = hit.near.length === 1 ? hit.near[0]! : undefined;
    if (hit.label) travel(hit.label);
    else if (only && hitPlaced.get(only.id)) travel(only);
    else if (hit.near.length) showCallout(hit.near, hit.lx, hit.ly);
  });
  function scheduleDraw() {
    if (!wheelFrame) wheelFrame = requestAnimationFrame(() => { wheelFrame = 0; draw(); });
  }
  function clampShift(value: number, size: number) {
    const limit = size * (zoom - 1) / 2;
    return Math.max(-limit, Math.min(limit, value));
  }
  function zoomAt(target: number, clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    const next = Math.max(1, Math.min(6, target));
    const ratio = next / zoom;
    const offset = (shift: number, cursor: number, size: number) => {
      const limit = size * (next - 1) / 2;
      return Math.max(-limit, Math.min(limit, shift * ratio + (cursor - size / 2) * (1 - ratio)));
    };
    shiftX = offset(shiftX, clientX - rect.left, rect.width);
    shiftY = offset(shiftY, clientY - rect.top, rect.height);
    zoom = next;
    scheduleDraw();
  }
  canvas.addEventListener('wheel', event => {
    if (event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
    zoomAt(zoom * Math.exp(-event.deltaY * unit * 0.002), event.clientX, event.clientY);
  }, { passive: false });
  // Touch: one finger drags the map, two fingers pinch-zoom. A drag suppresses the travel tap.
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchSpan = 0, dragged = 0;
  const span = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') return;
    try { canvas.setPointerCapture(event.pointerId); } catch { /* gone */ }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) dragged = 0;
    pinchSpan = span();
  });
  canvas.addEventListener('pointermove', event => {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    const dx = event.clientX - prev.x, dy = event.clientY - prev.y;
    prev.x = event.clientX; prev.y = event.clientY;
    dragged += Math.hypot(dx, dy);
    if (pointers.size >= 2) {
      const next = span();
      const [a, b] = [...pointers.values()];
      if (pinchSpan > 0 && next > 0) zoomAt(zoom * (next / pinchSpan), (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
      pinchSpan = next;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    shiftX = clampShift(shiftX + dx, rect.width);
    shiftY = clampShift(shiftY + dy, rect.height);
    scheduleDraw();
  });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, event => {
    pointers.delete(event.pointerId);
    pinchSpan = span();
  });
  canvas.addEventListener('click', event => {
    if (dragged > 8) { event.stopImmediatePropagation(); dragged = 0; }
  }, { capture: true });
  const QUICK: [string, string][] = [
    ['campus-pond', 'Pond'], ['du-bois-overlook', 'Du Bois 26F'], ['mcguirk-stadium', 'McGuirk'],
    ['garber-field', 'Garber'], ['southwest-rail-jam', 'Rail Jam'], ['umass-skate-park', 'Skate Park'],
    ['southwest', 'Southwest'], ['orchard-hill', 'O-Hill'], ['the-spoke', 'The Spoke'], ['antonios', "Antonio's"],
  ];
  const quick = dialog.querySelector<HTMLElement>('.map-quick')!;
  if (!onTravel) quick.hidden = true;
  const controls = dialog.querySelector<HTMLElement>('.map-picker')!;
  const picker = controls.querySelector('select')!;
  const go = controls.querySelector<HTMLButtonElement>('[data-go]')!;
  const filter = controls.querySelector<HTMLButtonElement>('[data-unvisited]')!;
  const back = controls.querySelector<HTMLButtonElement>('[data-back]')!;
  const network = dialog.querySelector<HTMLButtonElement>('[data-network]')!;
  let networkTimer: number | undefined;
  function showConnection() {
    network.hidden = connection?.() !== 'Offline';
    network.textContent = 'Offline · Reconnect';
  }
  network.onclick = () => {
    reconnect?.();
    network.textContent = 'Reconnecting…';
    window.clearTimeout(networkTimer);
    networkTimer = window.setTimeout(showConnection, 2500);
  };
  let onlyNew = false;
  function fillPicker() {
    const choices = onlyNew ? unvisited(catalog.places, discovered) : catalog.places;
    picker.replaceChildren(new Option(!choices.length ? 'All places visited' : onlyNew ? 'Unvisited places' : 'All destinations', ''));
    for (const region of ['campus', 'downtown']) {
      const group = document.createElement('optgroup');
      group.label = region === 'campus' ? 'UMass campus' : 'Downtown';
      const options = choices.filter(place => sheetAt(...place.anchor) === region);
      for (const place of options.sort((a, b) => a.name.localeCompare(b.name, 'en'))) group.append(new Option(place.name, place.id));
      if (options.length) picker.append(group);
    }
    picker.disabled = !choices.length;
    go.disabled = true;
    filter.setAttribute('aria-pressed', String(onlyNew));
    const stop = previous?.();
    back.hidden = !stop;
    if (stop) back.textContent = 'Return · ' + stop.name;
  }
  picker.onkeydown = event => { if (event.key !== 'Escape') event.stopPropagation(); };
  picker.onchange = () => { go.disabled = !picker.value; preview.hidden = true; };
  filter.onclick = () => { onlyNew = !onlyNew; fillPicker(); preview.hidden = true; };
  back.onclick = () => { const stop = previous?.(); if (stop) onTravel?.(stop); };
  function visit(id: string) {
    const place = catalog.resolve(id);
    if (place) onTravel?.(place);
  }
  go.onclick = () => visit(picker.value);
  for (const [id, label] of QUICK) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = () => visit(id);
    quick.append(button);
  }
  const passport = dialog.querySelector<HTMLElement>('.map-passport')!;
  const passportTab = dialog.querySelector<HTMLButtonElement>('[data-tab="passport"]')!;
  const legend = dialog.querySelector<HTMLElement>('footer')!;
  const share = passport.querySelector<HTMLButtonElement>('[data-share-passport]')!;
  let card: Blob | null = null;
  let cardVersion = '';
  const year = passport.querySelector<HTMLSelectElement>('[data-year]')!;
  const dorm = passport.querySelector<HTMLSelectElement>('[data-dorm]')!;
  const home = passport.querySelector<HTMLButtonElement>('[data-home]')!;
  const start = passport.querySelector<HTMLElement>('[data-start]')!, startBox = start.querySelector('input')!;
  year.append(new Option('Class of…', ''));
  for (let y = lastClass(); y >= FIRST_CLASS; y--) year.append(new Option(`Class of ${y}`, String(y)));
  dorm.append(new Option('Where did you live?', ''));
  for (const { area, halls } of DORMS) {
    const group = document.createElement('optgroup');
    group.label = area;
    group.append(...halls.map(({ id, name }) => new Option(name, id)));
    dorm.append(group);
  }
  function syncCard() {
    year.value = String(ucard.year ?? '');
    dorm.value = ucard.dorm?.id ?? '';
    home.hidden = start.hidden = !ucard.dorm;
    startBox.checked = ucard.startHere;
  }
  for (const field of [year, dorm]) field.onkeydown = event => { if (event.key !== 'Escape') event.stopPropagation(); };
  year.onchange = () => { ucard.setYear(Number(year.value) || undefined); drawPassport(); };
  dorm.onchange = () => { ucard.setDorm(dorm.value); drawPassport(); };
  startBox.onchange = () => ucard.setStartHere(startBox.checked);
  home.onclick = () => onGoHome?.();
  function drawPassport() {
    syncCard();
    experiences.refresh();
    const version = PASSPORT_STAMPS.map(([id]) => Number(experiences.has(id))).join('') + '/' + experiences.lectureBestMs + '/' + ucard.line;
    if (version !== cardVersion) {
      cardVersion = version;
      share.disabled = true;
      renderPassportCard(experiences, ucard.line, png => {
        if (version !== cardVersion) return;
        card = png;
        share.disabled = !png;
        if (!png) cardVersion = '';
      });
    }
    passport.querySelector('h3')!.textContent = `${experiences.count} / ${PASSPORT_STAMPS.length} Stamps Earned`;
    passport.querySelector('.passport-stamps')!.replaceChildren(...PASSPORT_STAMPS.map(([id, title, hint]) => {
      const earned = experiences.has(id), spot = onTravel && STAMP_PLACES[id];
      const stamp = document.createElement(spot ? 'button' : 'div');
      stamp.className = earned ? 'stamp got' : 'stamp';
      if (spot) {
        stamp.title = 'Go to ' + catalog.resolve(spot)!.name;
        stamp.onclick = () => visit(spot);
      }
      const badge = document.createElement('b');
      badge.textContent = earned ? '✓ EARNED' : spot ? 'GO →' : 'ANYWHERE';
      const name = document.createElement('strong');
      name.textContent = title;
      stamp.append(badge, name);
      if (!earned) {
        const detail = document.createElement('span');
        detail.textContent = hint;
        stamp.append(detail);
      }
      return stamp;
    }));
  }
  share.onclick = () => {
    if (card) void deliverPostcard(card, 'umass-experience-passport.png', dialog, 'UMass Experience Passport');
  };
  function showPassport(on: boolean) {
    passport.hidden = !on;
    frame.hidden = legend.hidden = on;
    quick.hidden = controls.hidden = on || !onTravel;
    preview.hidden = true;
    passportTab.setAttribute('aria-pressed', String(on));
    if (on) {
      drawPassport();
      for (const button of buttons) button.setAttribute('aria-pressed', 'false');
    }
  }
  function refreshOpenPassport(event: StorageEvent) {
    if (dialog.open && !passport.hidden && event.key?.startsWith('umass-experience-passport')) drawPassport();
  }
  window.addEventListener('storage', refreshOpenPassport);
  passportTab.onclick = () => showPassport(true);
  function nearestPlaceId() {
    layers ??= prepare(data, catalog);
    let nearestId = 'campus-pond', bestSq = Infinity;
    for (const p of layers.places) {
      const d = (p.anchor[0] - x) ** 2 + (p.anchor[1] - z) ** 2;
      if (d < bestSq) { bestSq = d; nearestId = p.id; }
    }
    return nearestId;
  }
  const inviteBtn = dialog.querySelector<HTMLButtonElement>('[data-invite]')!;
  if (!onInvite) inviteBtn.remove();
  let inviteTimer: ReturnType<typeof setTimeout> | undefined;
  inviteBtn.onclick = async () => {
    inviteBtn.textContent = await onInvite!();
    clearTimeout(inviteTimer);
    inviteTimer = setTimeout(() => { inviteBtn.textContent = 'Invite Friend'; }, 1800);
  };
  function resetZoom() { zoom = 1; shiftX = shiftY = 0; }
  for (const button of buttons) button.onclick = () => { showPassport(false); sheet = button.dataset.sheet as Sheet; resetZoom(); draw(); };
  function toggle() {
    if (dialog.open) dialog.close();
    else {
      fillPicker();
      showConnection();
      resetZoom();
      sheet = sheetAt(x, z);
      showPassport(false);
      dialog.showModal();
      draw();
    }
  }
  /** Straight to the Passport, or away from it if it is already showing. */
  function togglePassport() {
    if (dialog.open && !passport.hidden) return toggle();
    if (!dialog.open) toggle();
    showPassport(true);
  }
  dialog.querySelector<HTMLButtonElement>('[data-close]')!.onclick = toggle;
  const shareBtn = dialog.querySelector<HTMLButtonElement>('[data-share]')!;
  const preview = dialog.querySelector<HTMLElement>('.map-share')!;
  const copy = preview.querySelector('button')!;
  shareBtn.onclick = () => {
    if (!onShareLink || !preview.hidden) { preview.hidden = true; return; }
    const id = (!controls.hidden && picker.value) || nearestPlaceId();
    const { url, time } = onShareLink(id);
    preview.querySelector('span')!.textContent = catalog.resolve(id)!.name + ' · ' + time;
    preview.hidden = false;
    copy.textContent = 'Copy link';
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = 'Copied!';
      } catch { copy.textContent = 'Copy failed'; }
    };
    copy.focus();
  };
  const resize = new ResizeObserver(draw);
  resize.observe(frame);
  return {
    toggle,
    togglePassport,
    get open() { return dialog.open; },
    nearestPlaceId,
    place: catalog.resolve,
    update(nextX: number, nextZ: number, nextHeading: number) {
      const moved = nextX !== x || nextZ !== z || nextHeading !== heading;
      x = nextX; z = nextZ; heading = nextHeading;
      if (!dialog.open) return;
      if (drawnCount !== discovered.size) draw();
      else if (moved) moveArrow();
    },
    dispose() { window.removeEventListener('storage', refreshOpenPassport); cancelAnimationFrame(wheelFrame); clearTimeout(inviteTimer); clearTimeout(networkTimer); resize.disconnect(); if (dialog.open) dialog.close(); dialog.remove(); },
  };
}
