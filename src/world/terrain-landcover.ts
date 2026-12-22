import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, Vector4 } from 'three';
import type { AthleticFields, Point, Polygon } from './geodata';
import type { TerrainData } from './load-terrain';
import { findRoadCrossings, MARKED_AVENUES } from './terrain-roads';

function tracePolygon(ctx: CanvasRenderingContext2D, polygon: Polygon, toX: (x: number) => number, toY: (z: number) => number) {
  ctx.beginPath();
  for (const ring of polygon) {
    if (!ring.length) continue;
    ctx.moveTo(toX(ring[0]![0]), toY(ring[0]![1]));
    for (let i = 1; i < ring.length; i++) ctx.lineTo(toX(ring[i]![0]), toY(ring[i]![1]));
    ctx.closePath();
  }
}

function strokePolyline(ctx: CanvasRenderingContext2D, points: Point[], toX: (x: number) => number, toY: (z: number) => number) {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(toX(points[0]![0]), toY(points[0]![1]));
  for (let i = 1; i < points.length; i++) ctx.lineTo(toX(points[i]![0]), toY(points[i]![1]));
  ctx.stroke();
}

// The athletics painters run in local metres so markings stay registered on a non-square map.
function ringPath(ring: Point[]) {
  const path = new Path2D();
  path.moveTo(...ring[0]!);
  for (const point of ring.slice(1)) path.lineTo(...point);
  path.closePath();
  return path;
}

// Both mapped pitches have four corners and run roughly north–south. Map their
// sidelines to a local rectangle, independent of OSM winding and starting node.
function alignPitch(ctx: CanvasRenderingContext2D, ring: Point[], width: number, length: number) {
  const corners = [...ring].sort((a, b) => a[1] - b[1]);
  const [nw, ne] = corners.slice(0, 2).sort((a, b) => a[0] - b[0]) as [Point, Point];
  const [sw, se] = corners.slice(2).sort((a, b) => a[0] - b[0]) as [Point, Point];
  // Average opposing edges to fit small surveying deviations in the quadrilateral.
  const acrossX = (ne[0] - nw[0] + se[0] - sw[0]) / (2 * width);
  const acrossZ = (ne[1] - nw[1] + se[1] - sw[1]) / (2 * width);
  const alongX = (sw[0] - nw[0] + se[0] - ne[0]) / (2 * length);
  const alongZ = (sw[1] - nw[1] + se[1] - ne[1]) / (2 * length);
  ctx.transform(acrossX, acrossZ, alongX, alongZ,
    (nw[0] + ne[0] + sw[0] + se[0]) / 4, (nw[1] + ne[1] + sw[1] + se[1]) / 4);
}

const maroon = '#881c1c';
const chalk = '#fff8e8';

function paintFootball(ctx: CanvasRenderingContext2D, ring: Point[]) {
  const width = 160 / 3; // regulation field width in yards
  ctx.save();
  alignPitch(ctx, ring, width, 120);
  ctx.fillStyle = maroon;
  ctx.fillRect(-width / 2, -60, width, 120);
  for (let y = -50; y < 50; y += 5) {
    ctx.fillStyle = y % 10 === 0 ? '#48833f' : '#549045';
    ctx.fillRect(-width / 2, y, width, 5);
  }
  ctx.fillStyle = chalk;
  for (let y = -50; y <= 50; y += 5) ctx.fillRect(-width / 2, y - 0.4, width, 0.8);
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = chalk;
  ctx.strokeRect(-width / 2, -60, width, 120);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 7px Georgia, serif';
  ctx.fillText('UMASS', 0, 55);
  ctx.save();
  ctx.rotate(Math.PI);
  ctx.fillText('MINUTEMEN', 0, 55);
  ctx.restore();
  ctx.font = 'bold 3px Arial, sans-serif';
  for (let yard = -40; yard <= 40; yard += 10) {
    const label = String(50 - Math.abs(yard));
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 19, yard);
      ctx.rotate(side * -Math.PI / 2);
      ctx.fillText(label, 0, -1.7);
      ctx.restore();
    }
  }
  ctx.font = 'italic bold 14px Georgia, serif';
  ctx.strokeText('UM', 0, 0);
  ctx.fillStyle = maroon;
  ctx.fillText('UM', 0, 0);
  ctx.restore();
}

function paintTrack(ctx: CanvasRenderingContext2D, polygon: Polygon) {
  const surface = ringPath(polygon[0]!);
  const infield = ringPath(polygon[1]!);
  ctx.save();
  ctx.clip(surface);
  ctx.fillStyle = '#a65139';
  ctx.fill(surface);
  // Concentric strokes follow the surveyed inner curb. Each narrower stroke
  // leaves one 1.22 m lane and its outside stripe visible.
  for (let lane = 8; lane >= 1; lane--) {
    ctx.strokeStyle = chalk;
    ctx.lineWidth = 2 * lane * 1.22;
    ctx.stroke(infield);
    ctx.strokeStyle = '#a65139';
    ctx.lineWidth -= 0.55;
    ctx.stroke(infield);
  }
  ctx.fillStyle = '#62824b';
  ctx.fill(infield);
  ctx.lineWidth = 0.32;
  ctx.strokeStyle = chalk;
  ctx.stroke(infield);
  ctx.restore();
}

function paintGarber(ctx: CanvasRenderingContext2D, ring: Point[]) {
  ctx.save();
  alignPitch(ctx, ring, 56, 110);
  ctx.fillStyle = maroon;
  ctx.fillRect(-31, -58, 62, 116);
  ctx.fillStyle = '#4b7a43';
  ctx.fillRect(-28, -55, 56, 110);
  ctx.strokeStyle = chalk;
  ctx.lineWidth = 0.65;
  ctx.strokeRect(-28, -55, 56, 110);
  ctx.fillStyle = chalk;
  ctx.fillRect(-28, -0.325, 56, 0.65);
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.arc(0, 0, 9.15, 0, 2*Math.PI);
  ctx.stroke();
  for (const end of [-1, 1]) {
    ctx.save();
    ctx.scale(1, end);
    ctx.strokeStyle = '#f1d453';
    // Field hockey uses two quarter circles joined across the goal mouth.
    ctx.beginPath();
    ctx.arc(-1.83,45.72,14.63,Math.PI,1.5*Math.PI);
    ctx.lineTo(1.83,31.09);
    ctx.arc(1.83,45.72,14.63,1.5*Math.PI,2*Math.PI);
    ctx.stroke();
    ctx.strokeRect(-27.43, -0.1, 54.86, 45.82);
    ctx.strokeStyle = chalk;
    ctx.beginPath();
    ctx.moveTo(-28,22.86); ctx.lineTo(28,22.86);
    for (const x of [-18.29,18.29]) {
      ctx.moveTo(x,22.86); ctx.lineTo(x,55);
    }
    ctx.moveTo(-28,9.15); ctx.lineTo(-18.29,9.15);
    ctx.moveTo(18.29,9.15); ctx.lineTo(28,9.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0,37,2.75,0,Math.PI*2);
    ctx.moveTo(-0.92,37); ctx.lineTo(0.92,37);
    ctx.stroke();
    // Women's scoring fan and eight-metre arc face midfield.
    ctx.beginPath();
    ctx.arc(0,37,12,Math.PI,2*Math.PI);
    ctx.moveTo(-7.6,37);
    ctx.lineTo(-5.66,31.34);
    ctx.arc(0,37,8,1.25*Math.PI,1.75*Math.PI);
    ctx.lineTo(7.6,37);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function paintBaseball(ctx: CanvasRenderingContext2D, ring: Point[]) {
  const fence = ringPath(ring);
  ctx.save();
  ctx.fillStyle = '#55834a';
  ctx.fill(fence);
  ctx.clip(fence);
  // Lorden's southernmost corner is behind home. Its two adjoining fence
  // segments give the bearings to the left- and right-field foul poles.
  const backstop = ring.reduce((a, b) => a[1] > b[1] ? a : b);
  const i = ring.indexOf(backstop);
  const poles = [ring[(i + 1) % ring.length]!, ring[(i + ring.length - 1) % ring.length]!];
  const [left, right] = poles.sort((a, b) => a[0] - b[0]) as [Point, Point];
  const heading = Math.atan2(right[1] - backstop[1], right[0] - backstop[0]);
  ctx.translate(...backstop);
  ctx.rotate(heading);
  ctx.translate(5, -5); // home plate inside the backstop
  const base = 27.43;
  ctx.fillStyle = '#ba8459';
  ctx.beginPath();
  ctx.moveTo(-2, 2);
  ctx.lineTo(-2, -base * 1.48);
  ctx.quadraticCurveTo(base * 1.57, -base * 1.57, base * 1.48, 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5c8149';
  ctx.fillRect(2, -base + 2, base - 4, base - 4);
  ctx.fillStyle = '#ba8459';
  ctx.beginPath();
  ctx.arc(13, -13, 2.75, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = chalk;
  const firstBaseLine = Math.hypot(right[0] - backstop[0], right[1] - backstop[1]);
  const thirdBaseLine = Math.hypot(left[0] - backstop[0], left[1] - backstop[1]);
  ctx.fillRect(0, -0.2, firstBaseLine, 0.4);
  ctx.fillRect(-0.2, -thirdBaseLine, 0.4, thirdBaseLine);
  for (const [x, y] of [[0, 0], [base, 0], [base, -base], [0, -base]] as Point[])
    ctx.fillRect(x - 0.65, y - 0.65, 1.3, 1.3);
  ctx.restore();
}

function canvasTexture(canvas: HTMLCanvasElement, anisotropy: number) {
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/** Four small detail tiles keep yard lines and 1.22 m lanes legible at ground level. */
export function createAthleticsAtlas(fields: AthleticFields, anisotropy: number) {
  if (typeof document === 'undefined') return undefined;
  const tile = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = tile * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  const names = ['mcguirk', 'track', 'garber', 'lorden'] as const;
  const regions = names.map((name, i) => {
    const polygon = fields[name];
    if (!polygon) return new Vector4();
    const ring = polygon[0]!;
    const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
    // Leave a transparent gutter around aprons and lines for mipmap filtering.
    const west = Math.min(...xs) - 8, north = Math.min(...zs) - 8;
    const width = Math.max(...xs) + 8 - west, depth = Math.max(...zs) + 8 - north;
    ctx.setTransform(tile / width, 0, 0, tile / depth,
      (i % 2) * tile - west * tile / width, Math.floor(i / 2) * tile - north * tile / depth);
    ctx.lineJoin = 'round';
    switch (name) {
      case 'mcguirk': paintFootball(ctx, ring); break;
      case 'track': if (polygon[1]) paintTrack(ctx, polygon); break;
      case 'garber': paintGarber(ctx, ring); break;
      case 'lorden': paintBaseball(ctx, ring); break;
    }
    return new Vector4(west, north, 1 / width, 1 / depth);
  });
  return { texture: canvasTexture(canvas, anisotropy), regions };
}

/** Paved surrounds of the campus core, painted `width / 2` metres out from each outline. */
export const PLAZAS: Record<string, { fill: string; border: string; width: number }> = {
  'du-bois': { fill: '#b58d78', border: '#c4b8a6', width: 22 },
  'student-union': { fill: '#b8947d', border: '#c7bca9', width: 18 },
  'campus-center': { fill: '#beb5a4', border: '#b38973', width: 18 },
  'fine-arts-center': { fill: '#c6beb0', border: '#a8a092', width: 20 },
  'old-chapel': { fill: '#b5ad9c', border: '#9c9383', width: 12 },
  'goodell-hall': { fill: '#b5ad9c', border: '#9c9383', width: 12 },
  'mullins-center': { fill: '#b6afa3', border: '#8b8884', width: 26 },
  'haigis-mall': { fill: '#bfb7a5', border: '#a57c64', width: 8 },
};

/**
 * Paint a stylized land-cover layer (woodland mulch, parking aprons, campus plazas,
 * and Downtown Amherst concrete sidewalks) from baked OSM polygons.
 * Returns `undefined` in headless Node test environments without a 2D canvas.
 */
export function createLandCoverTexture(
  data: Pick<TerrainData, 'campus' | 'buildings' | 'roadsPaths' | 'zones'>,
  size = 2048,
  anisotropy = 4,
): CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  const meta = data.campus.metadata;
  const worldW = Math.max(1, meta.stepX * (meta.width - 1));
  const worldD = Math.max(1, meta.stepZ * (meta.height - 1));
  const pxPerM = size / Math.max(worldW, worldD);
  const toX = (x: number) => ((x - meta.xMin) / worldW) * size;
  const toY = (z: number) => ((z - meta.zMin) / worldD) * size;

  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Woodland floor: warm leaf litter under mapped groves.
  ctx.fillStyle = 'rgba(116, 86, 48, 0.54)';
  for (const zone of data.zones.zones) {
    if (zone.kind !== 'woodland') continue;
    tracePolygon(ctx, zone.polygon, toX, toY);
    ctx.fill('evenodd');
  }

  ctx.fillStyle = '#85827b';
  for (const i of data.zones.parkingLotIndices ?? []) {
    const lot = data.zones.treeClearings?.[i];
    if (!lot) continue;
    tracePolygon(ctx, lot, toX, toY);
    ctx.fill('evenodd');
  }

  // 3. Soft parking & service lot aprons + Mullins parking field.
  ctx.strokeStyle = 'rgba(112, 110, 106, 0.68)';
  ctx.lineWidth = Math.max(3, 14 * pxPerM);
  for (const road of data.roadsPaths.roads) {
    if (road.kind !== 'service') continue;
    strokePolyline(ctx, road.points, toX, toY);
  }

  // 4. Campus pedestrian corridors & brick/concrete core plazas.
  ctx.strokeStyle = '#bcb3a2';
  ctx.lineWidth = Math.max(2, 11 * pxPerM);
  for (const road of data.roadsPaths.roads) {
    if (road.kind !== 'pedestrian') continue;
    strokePolyline(ctx, road.points, toX, toY);
  }

  for (const place of data.zones.discoveryZones ?? []) {
    const style = PLAZAS[place.id];
    if (!style) continue;
    tracePolygon(ctx, place.polygon, toX, toY);
    ctx.strokeStyle = style.border;
    ctx.lineWidth = Math.max(2, (style.width + 4) * pxPerM);
    ctx.stroke();
    ctx.strokeStyle = style.fill;
    ctx.lineWidth = Math.max(2, style.width * pxPerM);
    ctx.stroke();
    if (place.id !== 'haigis-mall') {
      ctx.fillStyle = style.fill;
      ctx.fill('evenodd');
    }
  }

  // Courtyard pavers around Southwest towers & dining commons.
  ctx.strokeStyle = '#baa894';
  ctx.lineWidth = Math.max(2, 10 * pxPerM);
  for (const b of data.buildings) {
    if (b.archetype === 'southwest_tower' || b.archetype === 'southwest_lowrise' || b.archetype === 'downtown_storefront') {
      tracePolygon(ctx, b.polygon, toX, toY);
      ctx.stroke();
      ctx.fillStyle = b.archetype === 'downtown_storefront' ? '#b8b0a1' : '#b79e88';
      ctx.fill('evenodd');
    }
  }

  // 5. Downtown Amherst continuous concrete sidewalks & granite curb edge along N. Pleasant St.
  const downtown = data.zones.discoveryZones?.find(z => z.id === 'downtown-strip');
  if (downtown) {
    tracePolygon(ctx, downtown.polygon, toX, toY);
    ctx.strokeStyle = '#9e9587';
    ctx.lineWidth = Math.max(4, 24 * pxPerM);
    ctx.stroke();
    ctx.fillStyle = '#bab2a3';
    ctx.fill('evenodd');
  }
  for (const place of data.zones.discoveryZones ?? []) {
    if (place.kind !== 'venue') continue;
    tracePolygon(ctx, place.polygon, toX, toY);
    ctx.strokeStyle = '#9e9587';
    ctx.lineWidth = Math.max(4, 24 * pxPerM);
    ctx.stroke();
    ctx.fillStyle = '#bab2a3';
    ctx.fill('evenodd');
  }

  // 6. Double-yellow centerlines on major avenues & white zebra crosswalk bars at Downtown / Campus Pond crossings.
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#d8a836';
  ctx.lineWidth = Math.max(1, 0.36 * pxPerM);
  for (const road of data.roadsPaths.roads) {
    if (!road.name || !MARKED_AVENUES.has(road.name) || !/^(primary|secondary|tertiary)/.test(road.kind)) continue;
    strokePolyline(ctx, road.points, toX, toY);
  }
  ctx.fillStyle = '#ede7d8';
  for (const site of findRoadCrossings(data.roadsPaths.roads)) {
    const nx = -site.dirZ, nz = site.dirX;
    const halfSpan = Math.max(2.0, site.width * 0.42);
    for (let lat = -halfSpan + 0.5; lat <= halfSpan - 0.45; lat += 0.95) {
      const cx = site.x + nx * lat, cz = site.z + nz * lat;
      ctx.beginPath();
      ctx.moveTo(toX(cx - site.dirX * 1.25 - nx * 0.22), toY(cz - site.dirZ * 1.25 - nz * 0.22));
      ctx.lineTo(toX(cx + site.dirX * 1.25 - nx * 0.22), toY(cz + site.dirZ * 1.25 - nz * 0.22));
      ctx.lineTo(toX(cx + site.dirX * 1.25 + nx * 0.22), toY(cz + site.dirZ * 1.25 + nz * 0.22));
      ctx.lineTo(toX(cx - site.dirX * 1.25 + nx * 0.22), toY(cz - site.dirZ * 1.25 + nz * 0.22));
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // Carve out Campus Pond & islands so plazas never paint across pond basin silt.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  for (const pondPoly of data.roadsPaths.pond) {
    tracePolygon(ctx, pondPoly, toX, toY);
    ctx.fill('evenodd');
  }
  ctx.restore();

  // Subtle painted stone/paving breakup over opaque paved pixels only (zero flat plastic fill).
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  let seed = 4242;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 6500; i++) {
    ctx.fillStyle = nextRand() > 0.5 ? 'rgba(255, 248, 232, 0.08)' : 'rgba(48, 42, 34, 0.08)';
    const rx = nextRand() * size;
    const ry = nextRand() * size;
    const rw = 2 + nextRand() * 6;
    ctx.fillRect(rx, ry, rw, rw);
  }
  ctx.restore();

  return canvasTexture(canvas, anisotropy);
}
