import type { HEIGHT_FORMAT } from './height-codec';
// Positions are local metres east (+x) and south (+z) of the configured origin.
export type Point = [x: number, z: number];
/** Open rings. The first is the exterior and the rest are courtyard/island holes. */
export type Polygon = Point[][];

export interface HeightmapMetadata {
  bounds: { north: number; south: number; east: number; west: number };
  origin: { lat: number; lon: number };
  width: number;
  height: number;
  xMin: number;
  zMin: number;
  stepX: number;
  stepZ: number;
  baseElevationM: number;
  /** Raw floats as baked, or the packed form builds serve (`height-codec.ts`). */
  format: 'float32-le-north-to-south' | typeof HEIGHT_FORMAT;
  source: string;
  lidar?: {
    project: string;
    sourceGeoTiff: string;
    nativeResolutionM: number;
    verticalDatum: string;
    acquiredFrom: string;
    acquiredThrough: string;
    imageServerRasterId: number;
  };
}

export type Archetype = 'southwest_tower' | 'southwest_lowrise' | 'northeast_brick'
  | 'central_ohill_dorm' | 'chc_modern' | 'sylvan_concrete'
  | 'academic_brutalist' | 'downtown_storefront' | 'generic_campus';

export type RoofStyle = 'flat' | 'pitched_slate' | 'metal';

export interface BuildingFootprint {
  id: string;
  name?: string;
  polygon: Polygon;
  height: number;
  heightSource?: 'usgs-lidar-p90' | 'osm-or-archetype';
  preLidarHeight?: number;
  archetype: Archetype;
  /** Upper outline stays in polygon. Only these pieces occupy the ground. */
  structure?: {
    kind: 'solar' | 'bus' | 'dugout' | 'pavilion' | 'bridge' | 'canopy' | 'passage';
    solids: Polygon[];
  };
  facadeRow?: number;
  roofStyle?: RoofStyle;
  use?: string;
  roof?: string;
  material?: string;
}

export interface RoadsPathsData {
  roads: { id: string; kind: string; name?: string; surface?: string; points: Point[] }[];
  pond: Polygon[];
}

export interface ZoneDef {
  id: string;
  name: string;
  kind: 'residential' | 'woodland' | 'downtown';
  polygon: Polygon;
}

export interface DiscoveryZone {
  id: string;
  name: string;
  kind: 'residential' | 'landmark' | 'dining' | 'downtown' | 'venue';
  additionalPolygons?: Polygon[];
  travelPoint?: Point;
  polygon: Polygon;
}

export interface LandmarkAnchor {
  id: string;
  name: string;
  x: number;
  z: number;
  rotY: number;
  sourceId: string;
  footprintIds: string[];
}

/** A reserved hero outline. Height is the OSM or archetype estimate used by the stand-in. */
export interface LandmarkFootprint {
  id: string;
  polygon: Polygon;
  height: number;
}

export type AthleticFields = Partial<Record<'mcguirk' | 'track' | 'garber' | 'lorden', Polygon>>;

export interface ZonesData {
  parkingLotIndices?: number[];
  parkedCars?: [number, number, number][];
  athleticFields?: AthleticFields;
  discoveryZones: DiscoveryZone[];
  mappedTrees?: Point[];
  treeClearings?: Polygon[];
  zones: ZoneDef[];
  landmarks: LandmarkAnchor[];
  landmarkFootprints: LandmarkFootprint[];
}
