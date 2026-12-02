import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { Point, Polygon } from './geodata';
import type { TerrainData } from './load-terrain';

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

/**
 * Paint a stylized land-cover layer (woodland mulch, parking aprons, campus plazas,
 * McGuirk stadium turf, and Downtown Amherst concrete sidewalks) from baked OSM polygons.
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

  // 2. McGuirk Alumni Stadium turf & track between West/East stands (~[-750, 1185]).
  const stadiumStands = data.buildings.filter(b => b.name && /Stadium Stands/i.test(b.name));
  if (stadiumStands.length >= 2) {
    const cx = stadiumStands.reduce((s, b) => s + b.polygon[0]![0]![0], 0) / stadiumStands.length;
    const cz = stadiumStands.reduce((s, b) => s + b.polygon[0]![0]![1], 0) / stadiumStands.length;
    ctx.save();
    ctx.translate(toX(cx), toY(cz));
    ctx.scale(1, worldW / worldD);
    // Rust running track oval
    ctx.fillStyle = '#9c5642';
    ctx.beginPath();
    ctx.ellipse(0, 0, 46 * pxPerM, 74 * pxPerM, 0, 0, Math.PI * 2);
    ctx.fill();
    // Lush athletic field + subtle yard mowing stripes
    ctx.fillStyle = '#5c8c42';
    ctx.fillRect(-29 * pxPerM, -54 * pxPerM, 58 * pxPerM, 108 * pxPerM);
    ctx.fillStyle = '#689949';
    for (let y = -50; y < 50; y += 10) {
      ctx.fillRect(-29 * pxPerM, y * pxPerM, 58 * pxPerM, 5 * pxPerM);
    }
    ctx.strokeStyle = 'rgba(244, 235, 217, 0.72)';
    ctx.lineWidth = Math.max(1, 0.8 * pxPerM);
    ctx.strokeRect(-29 * pxPerM, -54 * pxPerM, 58 * pxPerM, 108 * pxPerM);
    ctx.restore();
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

  const plazaStyle: Record<string, { fill: string; border: string; width: number }> = {
    'du-bois': { fill: '#b58d78', border: '#c4b8a6', width: 22 },
    'student-union': { fill: '#b8947d', border: '#c7bca9', width: 18 },
    'campus-center': { fill: '#beb5a4', border: '#b38973', width: 18 },
    'fine-arts-center': { fill: '#c6beb0', border: '#a8a092', width: 20 },
    'old-chapel': { fill: '#b5ad9c', border: '#9c9383', width: 12 },
    'goodell-hall': { fill: '#b5ad9c', border: '#9c9383', width: 12 },
    'mullins-center': { fill: '#b6afa3', border: '#8b8884', width: 26 },
    'haigis-mall': { fill: '#bfb7a5', border: '#a57c64', width: 8 },
  };
  for (const place of data.zones.discoveryZones ?? []) {
    const style = plazaStyle[place.id];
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

  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}
