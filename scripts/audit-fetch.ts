import { access, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BuildingFootprint, HeightmapMetadata, Point, RoadsPathsData, ZonesData } from '../src/world/geodata';
import { DEBUG_VIEWS } from '../src/engine/debug-views';
import { buildLandmark, createSite, LANDMARK_MODULES } from '../src/world/landmarks';
import { createTerrainSampler } from '../src/world/terrain-sampler';
import { writeAtomic, world } from './files';
import { project, toLonLat } from './geography';
import { AUDIT_TARGETS, type AuditTargetSpec } from './audit-targets';
import {
  type AuditManifest,
  type AuditManifestEntry,
  captureKey,
  computeHeadingDeg,
  computePitchDeg,
  loadEnvLocal,
  MANIFEST_PATH,
  matchesAuditFilter,
  parseAuditFlags,
  REFS_DIR,
  round2,
  streetViewHorizontalFovDeg,
} from './audit-shared';

interface StreetViewMetadata {
  status: string;
  pano_id?: string;
  location?: { lat: number; lng: number };
  date?: string;
  error_message?: string;
}

function ringCentroid(ring: Point[]): Point {
  if (!ring.length) return [0, 0];
  let area = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, z0] = ring[j]!;
    const [x1, z1] = ring[i]!;
    const cross = x0 * z1 - x1 * z0;
    area += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  if (Math.abs(area) < 1e-6) {
    const sx = ring.reduce((s, p) => s + p[0], 0);
    const sz = ring.reduce((s, p) => s + p[1], 0);
    return [sx / ring.length, sz / ring.length];
  }
  return [cx / (3 * area), cz / (3 * area)];
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).pathname}`);
  return (await res.json()) as T;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading Street View image`);
  return new Uint8Array(await res.arrayBuffer());
}

async function main() {
  await loadEnvLocal();
  const flags = parseAuditFlags();
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Missing GOOGLE_MAPS_API_KEY in .env.local or environment. See .env.example for setup.',
    );
  }

  const targets = AUDIT_TARGETS.filter(t => matchesAuditFilter(t, flags));
  if (!targets.length) {
    throw new Error('No audit targets matched the provided --district / --only filters.');
  }

  // Load world geometry and terrain height sampler
  const [zonesRaw, buildingsRaw, heightMetaRaw, heightBytes, roadsPathsRaw] = await Promise.all([
    readFile(join(world, 'zones.json'), 'utf8'),
    readFile(join(world, 'buildings.json'), 'utf8'),
    readFile(join(world, 'heightmap.json'), 'utf8'),
    readFile(join(world, 'heightmap.bin')),
    readFile(join(world, 'roads-paths.json'), 'utf8'),
  ]);

  const zones = JSON.parse(zonesRaw) as ZonesData;
  const buildings = JSON.parse(buildingsRaw) as BuildingFootprint[];
  const heightMeta = JSON.parse(heightMetaRaw) as HeightmapMetadata;
  const samples = Float32Array.from({ length: heightBytes.length / 4 }, (_, i) =>
    heightBytes.readFloatLE(i * 4),
  );
  const { pond } = JSON.parse(roadsPathsRaw) as RoadsPathsData;
  const sampler = createTerrainSampler(samples, heightMeta, pond);
  const ground = sampler.getTerrainHeight;

  const buildingById = new Map(buildings.map(b => [b.id, b]));
  const landmarkFpById = new Map(zones.landmarkFootprints.map(f => [f.id, f]));
  const landmarkAnchorById = new Map(zones.landmarks.map(l => [l.id, l]));

  // Cache triangle counts for hero landmarks
  const triangleCache = new Map<string, number>();
  async function getLandmarkTriangles(landmarkId: string): Promise<number | undefined> {
    if (triangleCache.has(landmarkId)) return triangleCache.get(landmarkId);
    const loader = LANDMARK_MODULES[landmarkId];
    const anchor = landmarkAnchorById.get(landmarkId);
    if (!loader || !anchor) return undefined;
    const mod = await loader();
    const kit = buildLandmark(mod.default, createSite(zones, anchor, ground));
    triangleCache.set(landmarkId, kit.triangles);
    return kit.triangles;
  }

  function resolveGeometryInfo(spec: AuditTargetSpec) {
    const pts: Point[] = [];
    let maxH = 0;
    const archetypes = new Set<string>();
    for (const bid of spec.buildingIds) {
      const b = buildingById.get(bid);
      if (b) {
        if (b.polygon[0]?.length) pts.push(ringCentroid(b.polygon[0]));
        maxH = Math.max(maxH, b.height);
        archetypes.add(b.archetype);
      } else {
        const fp = landmarkFpById.get(bid);
        if (fp) {
          if (fp.polygon[0]?.length) pts.push(ringCentroid(fp.polygon[0]));
          maxH = Math.max(maxH, fp.height);
        }
      }
    }
    if (!pts.length && spec.landmarkId) {
      const anchor = landmarkAnchorById.get(spec.landmarkId);
      if (anchor) pts.push([anchor.x, anchor.z]);
    }
    const dv = spec.debugView ? DEBUG_VIEWS[spec.debugView] : undefined;
    const centroid: Point = pts.length
      ? [
          pts.reduce((s, p) => s + p[0], 0) / pts.length,
          pts.reduce((s, p) => s + p[1], 0) / pts.length,
        ]
      : dv
        ? [dv.look[0], dv.look[2]]
        : [0, 0];

    const tx = spec.targetXZ?.[0] ?? (dv ? dv.look[0] : centroid[0]);
    const tz = spec.targetXZ?.[1] ?? (dv ? dv.look[2] : centroid[1]);
    const cx = spec.desiredCamXZ?.[0] ?? (dv ? dv.position[0] : centroid[0] + 45);
    const cz = spec.desiredCamXZ?.[1] ?? (dv ? dv.position[2] : centroid[1] + 45);
    const fallbackCamH = spec.fallbackCamH ?? (dv ? dv.position[1] : 2.2);
    const heightM = round2(maxH || (dv ? Math.max(6, dv.look[1] * 2) : 10));
    const targetAbove =
      spec.targetAboveGround ?? (dv ? dv.look[1] : Math.max(2.5, Math.min(heightM * 0.45, 22)));
    const archetypeOrModule =
      spec.type === 'landmark' && spec.landmarkId
        ? spec.landmarkId
        : [...archetypes][0] ?? 'generic_campus';

    return { cx, cz, fallbackCamH, tx, tz, targetAbove, heightM, archetypeOrModule };
  }

  await mkdir(REFS_DIR, { recursive: true });
  const fovDeg = streetViewHorizontalFovDeg(58, 16 / 9);
  const newEntries = new Map<string, AuditManifestEntry>();

  let svCount = 0;
  let gameOnlyCount = 0;
  let downloadedCount = 0;

  for (const spec of targets) {
    const info = resolveGeometryInfo(spec);
    const triangles =
      spec.type === 'landmark' && spec.landmarkId
        ? await getLandmarkTriangles(spec.landmarkId)
        : undefined;

    const [desiredLng, desiredLat] = toLonLat(info.cx, info.cz);
    const metaUrl =
      `https://maps.googleapis.com/maps/api/streetview/metadata` +
      `?location=${desiredLat.toFixed(6)},${desiredLng.toFixed(6)}` +
      `&radius=75&source=outdoor&key=${encodeURIComponent(apiKey)}`;

    const meta = await fetchJson<StreetViewMetadata>(metaUrl);
    if (meta.status === 'REQUEST_DENIED' || meta.status === 'OVER_QUERY_LIMIT') {
      throw new Error(`Street View Metadata API error (${meta.status}): ${meta.error_message ?? ''}`);
    }

    if (meta.status === 'OK' && meta.location) {
      const panoLat = meta.location.lat;
      const panoLng = meta.location.lng;
      const [snapX, snapZ] = project(panoLng, panoLat);
      const camX = spec.gameCamXZ?.[0] ?? snapX;
      const camZ = spec.gameCamXZ?.[1] ?? snapZ;
      const camAbove = spec.gameCamXZ ? info.fallbackCamH : 2.2;
      const camY = ground(snapX, snapZ) + camAbove;
      const targetY = ground(info.tx, info.tz) + info.targetAbove;
      const headingDeg = round2(computeHeadingDeg(snapX, snapZ, info.tx, info.tz));
      const pitchDeg = round2(computePitchDeg(snapX, camY, snapZ, info.tx, targetY, info.tz));

      const imgParams = new URLSearchParams({
        size: '960x540',
        ...(meta.pano_id ? { pano: meta.pano_id } : { location: `${panoLat},${panoLng}` }),
        heading: headingDeg.toFixed(2),
        pitch: pitchDeg.toFixed(2),
        fov: String(fovDeg),
        source: 'outdoor',
      });
      const key = captureKey([imgParams.toString(), panoLat, panoLng, meta.date]);
      const filename = spec.id + '-' + key + '.jpg';
      const refRelPath = 'audit/refs/' + filename;
      const refAbsPath = join(REFS_DIR, filename);
      const alreadyCached = await fileExists(refAbsPath);
      if (!alreadyCached || flags.force) {
        imgParams.set('key', apiKey);
        const imgBytes = await fetchBytes(
          `https://maps.googleapis.com/maps/api/streetview?${imgParams.toString()}`,
        );
        await writeAtomic(refAbsPath, imgBytes);
        downloadedCount++;
      }

      svCount++;
      newEntries.set(spec.id, {
        id: spec.id,
        name: spec.name,
        district: spec.district,
        type: spec.type,
        buildingIds: spec.buildingIds,
        archetypeOrModule: info.archetypeOrModule,
        heightM: info.heightM,
        ...(triangles !== undefined ? { triangles } : {}),
        cam: [round2(camX), camAbove, round2(camZ)],
        look: [round2(info.tx), round2(info.targetAbove), round2(info.tz)],
        streetViewFile: refRelPath,
        panoLatLng: [Number(panoLat.toFixed(6)), Number(panoLng.toFixed(6))],
        headingDeg,
        pitchDeg,
        status: 'streetview',
      });
      console.log(
        `[SV] ${spec.id} (${spec.district}) -> pano (${panoLat.toFixed(5)}, ${panoLng.toFixed(5)}) hdg=${headingDeg}° pitch=${pitchDeg}°${alreadyCached && !flags.force ? ' [cached]' : ' [downloaded]'}`,
      );
    } else {
      const camY = ground(info.cx, info.cz) + info.fallbackCamH;
      const targetY = ground(info.tx, info.tz) + info.targetAbove;
      const headingDeg = round2(computeHeadingDeg(info.cx, info.cz, info.tx, info.tz));
      const pitchDeg = round2(computePitchDeg(info.cx, camY, info.cz, info.tx, targetY, info.tz));

      gameOnlyCount++;
      newEntries.set(spec.id, {
        id: spec.id,
        name: spec.name,
        district: spec.district,
        type: spec.type,
        buildingIds: spec.buildingIds,
        archetypeOrModule: info.archetypeOrModule,
        heightM: info.heightM,
        ...(triangles !== undefined ? { triangles } : {}),
        cam: [round2(info.cx), round2(info.fallbackCamH), round2(info.cz)],
        look: [round2(info.tx), round2(info.targetAbove), round2(info.tz)],
        headingDeg,
        pitchDeg,
        status: 'game-only',
      });
      console.log(`[GAME-ONLY] ${spec.id} (${spec.district}) — metadata status=${meta.status}`);
    }
  }

  // Merge with existing manifest if filtering, preserving AUDIT_TARGETS order
  const existingMap = new Map<string, AuditManifestEntry>();
  if (flags.only || flags.districts) {
    try {
      const prev = JSON.parse(await readFile(MANIFEST_PATH, 'utf8')) as AuditManifest;
      for (const e of prev.entries ?? []) existingMap.set(e.id, e);
    } catch {
      // No prior manifest
    }
  }
  const mergedEntries: AuditManifestEntry[] = [];
  for (const spec of AUDIT_TARGETS) {
    const updated = newEntries.get(spec.id);
    if (updated) mergedEntries.push(updated);
    else if (existingMap.has(spec.id)) mergedEntries.push(existingMap.get(spec.id)!);
  }

  const manifest: AuditManifest = {
    generatedAt: new Date().toISOString(),
    entries: mergedEntries,
  };
  await writeAtomic(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(
    `\nManifest written to audit/manifest.json (${mergedEntries.length} total entries; run: ${svCount} streetview [${downloadedCount} downloaded], ${gameOnlyCount} game-only).`,
  );
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
