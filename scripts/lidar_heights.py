# /// script
# requires-python = ">=3.12,<3.15"
# dependencies = [
#   "filelock==3.32.7", "laspy==2.7.0", "lazrs==0.8.2", "numpy==2.5.5", "pyproj==3.8.0",
#   "scipy==1.18.1", "shapely==2.2.0",
# ]
# ///
"""Offline USGS class-6 roof quantiles and class-5 crown peaks in game metres."""
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import argparse
import sys
from tempfile import NamedTemporaryFile

from filelock import FileLock
import laspy
import numpy as np
from pyproj import Transformer
from scipy.ndimage import maximum_filter, median_filter
import shapely
from shapely.geometry import LineString, Point, Polygon

from lidar_download import PROJECT, download_tiles


def read_json(path):
    return json.loads(path.read_bytes())


def write_json(path, data):
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as temp:
        try:
            json.dump(data, temp, allow_nan=False, separators=(",", ":"), ensure_ascii=False)
        except BaseException:
            Path(temp.name).unlink(missing_ok=True)
            raise
    output = Path(temp.name)
    output.chmod(0o644)
    output.replace(path)


def shape(rings):
    return Polygon(rings[0], rings[1:]).buffer(0)


class Campus:
    def __init__(self, world):
        meta = read_json(world / "heightmap.json")
        if meta.get("lidar", {}).get("project") != PROJECT or meta["format"] != "float32-le-north-to-south":
            raise ValueError("Run the MA_Western_B24 bare-earth DEM upgrade before enriching heights")
        self.ground = np.fromfile(world / "heightmap.bin", dtype="<f4").reshape(meta["height"], meta["width"])
        self.ground += meta["baseElevationM"]
        if not np.isfinite(self.ground).all():
            raise ValueError("Invalid campus DEM")
        self.west, self.north = meta["xMin"], meta["zMin"]
        self.dx, self.dz = meta["stepX"], meta["stepZ"]
        self.east = self.west + self.dx * (meta["width"] - 1)
        self.south = self.north + self.dz * (meta["height"] - 1)
        self.rows = math.ceil(self.south - self.north)
        self.cols = math.ceil(self.east - self.west)
        self.lat0, self.lon0 = meta["origin"]["lat"], meta["origin"]["lon"]
        self.lat_scale = (self.north - self.south) / (meta["bounds"]["south"] - meta["bounds"]["north"])
        self.lon_scale = (self.east - self.west) / (meta["bounds"]["east"] - meta["bounds"]["west"])

    def local(self, lon, lat):
        return (lon - self.lon0) * self.lon_scale, (self.lat0 - lat) * self.lat_scale

    def elevation(self, x, z):
        u, v = (x - self.west) / self.dx, (z - self.north) / self.dz
        i, j = u.astype(int), v.astype(int)
        u, v = u - i, v - j
        right = np.minimum(i + 1, self.ground.shape[1] - 1)
        below = np.minimum(j + 1, self.ground.shape[0] - 1)
        return ((1-v) * ((1-u)*self.ground[j, i] + u*self.ground[j, right])
                + v * ((1-u)*self.ground[below, i] + u*self.ground[below, right]))


def roof_cells(campus, buildings):
    # A 1 m cell centre at least 0.75 m inside a footprint puts the *entire*
    # cell inside it (half-diagonal 0.707 m), including along courtyard edges.
    owner = np.zeros((campus.rows, campus.cols), dtype=np.int32)
    interior_counts = np.zeros(len(buildings) + 1, dtype=np.int32)
    for index, building in enumerate(buildings, start=1):
        interior = shape(building["polygon"]).buffer(-0.75)
        if interior.is_empty:
            continue
        left, top, right, bottom = interior.bounds
        cols = np.arange(max(0, int(left - campus.west)), min(campus.cols, math.ceil(right - campus.west)))
        rows = np.arange(max(0, int(top - campus.north)), min(campus.rows, math.ceil(bottom - campus.north)))
        if not (rows.size and cols.size):
            continue
        inside = shapely.contains_xy(interior, campus.west + cols + 0.5, campus.north + rows[:, None] + 0.5)
        interior_counts[index] = np.count_nonzero(inside)
        region = owner[np.ix_(rows, cols)]
        # Pixels in overlapping OSM polygons are ambiguous.
        region[inside] = np.where(region[inside] == 0, index, -1)
        owner[np.ix_(rows, cols)] = region
    return owner, interior_counts


class Measurements:
    def __init__(self, campus, buildings):
        self.campus = campus
        self.owner, self.interior_counts = roof_cells(campus, buildings)
        self.roof_hits = np.zeros_like(self.owner, dtype=bool)
        self.heights = defaultdict(list)
        dims = ((campus.rows + 1) // 2, (campus.cols + 1) // 2)
        self.canopy = np.zeros(dims, dtype=np.float32)
        self.canopy_support = np.zeros(dims, dtype=bool)
        self.coverage = np.zeros(((campus.rows + 49) // 50, (campus.cols + 49) // 50), dtype=bool)
        self.classes = Counter()
        self.ground_checks = []

    def add(self, x, z, elevation, classes):
        campus = self.campus
        inside = (x >= campus.west) & (x <= campus.east) & (z >= campus.north) & (z <= campus.south)
        x, z, elevation, classes = x[inside], z[inside], elevation[inside], classes[inside]
        col = (x - campus.west).astype(int)
        row = (z - campus.north).astype(int)
        self.coverage[row // 50, col // 50] = True
        labels, counts = np.unique(classes, return_counts=True)
        self.classes.update(dict(zip(labels.tolist(), counts.tolist())))
        # Class-2 points check the datum and resampling of the shipped ground grid.
        ground = np.flatnonzero(classes == 2)[::128]
        if ground.size:
            residual = elevation[ground] - campus.elevation(x[ground], z[ground])
            self.ground_checks.append(np.column_stack((x[ground], z[ground], residual)).astype(np.float32))
        selected = (classes == 5) | (classes == 6)
        if not selected.any():
            return
        row, col, classes = row[selected], col[selected], classes[selected]
        values = (elevation[selected] - campus.elevation(x[selected], z[selected])).astype(np.float32)
        veg = (classes == 5) & (values > 4) & (values <= 50)
        veg_rows, veg_cols = row[veg] // 2, col[veg] // 2
        np.maximum.at(self.canopy, (veg_rows, veg_cols), values[veg])
        self.canopy_support[veg_rows, veg_cols] = True
        ids = self.owner[row, col]
        roof = (classes == 6) & (ids > 0)
        if roof.any():
            self.roof_hits[row[roof], col[roof]] = True
            owners, heights = ids[roof], values[roof]
            order = np.argsort(owners)
            owners, heights = owners[order], heights[order]
            split = np.flatnonzero(np.diff(owners)) + 1
            for start, end in zip(np.r_[0, split], np.r_[split, len(owners)]):
                self.heights[owners[start]].append(heights[start:end].copy())

    def consume(self, path):
        dimensions = (laspy.DecompressionSelection.base().decompress_z()
                      .decompress_classification().decompress_flags())
        with laspy.open(path, decompression_selection=dimensions) as reader:
            crs = reader.header.parse_crs()
            if crs is None or not crs.is_compound:
                raise ValueError(f"{path.name} is missing its horizontal or vertical datum")
            horizontal, vertical = crs.sub_crs_list
            if horizontal.to_epsg() != 6347 or vertical.to_epsg() != 5703:
                raise ValueError(f"{path.name} needs NAD83(2011) / UTM 18N and NAVD88 metres")
            transform = Transformer.from_crs(horizontal, 4326, always_xy=True)
            for points in reader.chunk_iterator(500_000):
                # Withheld/noise and duplicated overlap flightlines cannot supply reliable crowns/roofs.
                classes = np.asarray(points.classification)
                use = (~np.asarray(points.withheld, dtype=bool) & ~np.asarray(points.overlap, dtype=bool)
                       & np.isin(classes, [2, 5, 6]))
                if not use.any():
                    continue
                lon, lat = transform.transform(np.asarray(points.x)[use], np.asarray(points.y)[use])
                x, z = self.campus.local(lon, lat)
                self.add(x, z, np.asarray(points.z)[use], classes[use])
        print(f"Processed {path.name}", flush=True)

    def assign_roofs(self, buildings):
        sampled = np.bincount(self.owner[self.roof_hits], minlength=len(buildings)+1)
        reasons = Counter()
        for i, building in enumerate(buildings, start=1):
            prior = building.pop("preLidarHeight", building["height"])
            building.update(height=prior, heightSource="osm-or-archetype")
            if sampled[i] < max(8, self.interior_counts[i] * 0.45):
                reasons["insufficient footprint coverage"] += 1
                continue
            values = np.concatenate(self.heights[i])
            p10, p50, p90 = np.percentile(values, [10, 50, 90])
            # Reject ground leakage, tall outliers with weak support and implausible absolute heights.
            if len(values) < 24 or p10 < 1.0 or not 2 <= p90 <= 100 or p90 - p50 > max(12, p50):
                reasons["inconsistent roof returns"] += 1
                continue
            building.update(height=round(float(p90), 1), heightSource="usgs-lidar-p90", preLidarHeight=prior)
            reasons["measured"] += 1
        return reasons


def obstacles(buildings, zones, roads, manifest):
    shapes = [shape(b["polygon"]).buffer(4.1) for b in buildings + zones["landmarkFootprints"]]
    shapes.extend(shape(rings).buffer(4.1) for rings in roads["pond"] + zones.get("treeClearings", []))
    shapes.extend(Point(x, z).buffer(7.1) for x, z in manifest["fires"])
    for way in roads["roads"]:
        width = manifest["roadWidths"][way["kind"]]
        shapes.append(LineString(way["points"]).buffer(width/2 + 2.1))
    return shapely.STRtree(shapes)


def crown_sites(measurements, exclusions):
    # A 3×3 median over two-metre high-vegetation cells removes isolated returns.
    # A local maximum approximates the crown centre; its supported height resists stray high hits.
    surface = median_filter(measurements.canopy, size=3, mode="constant")
    is_peak = ((surface > 4.05) & measurements.canopy_support
               & (surface == maximum_filter(surface, size=5, mode="constant")))
    r, c = np.nonzero(is_peak)
    campus = measurements.campus
    x = np.round(campus.west + 2*c + 1, 1)
    z = np.round(campus.north + 2*r + 1, 1)
    allowed = (x < campus.east) & (z < campus.south)
    blocked, _ = exclusions.query(shapely.points(x, z), predicate="intersects")
    allowed[blocked] = False
    candidates = np.flatnonzero(allowed)
    # Suppress multiple peaks within 9 m, checking adjacent spatial buckets.
    accepted = defaultdict(list)
    ranked = candidates[np.argsort(-surface[r[candidates], c[candidates]], kind="stable")]
    for i in ranked:
        cell = (int(x[i] // 9), int(z[i] // 9))
        if any((x[i]-x[j])**2 + (z[i]-z[j])**2 < 81
               for a in range(cell[0]-1, cell[0]+2) for b in range(cell[1]-1, cell[1]+2)
               for j in accepted.get((a, b), [])):
            continue
        accepted[cell].append(i)
    # Sample proportionally across the map using a fixed seed. Sorting after the
    # draw keeps neighbouring sites together on the wire and output deterministic.
    ids = sorted(i for members in accepted.values() for i in members)
    if len(ids) > 6000:
        ids = sorted(np.random.default_rng(1863).choice(ids, 6000, replace=False))
    return [[float(x[i]), float(z[i]), round(float(surface[r[i], c[i]]), 1)] for i in ids]


def check_ground(measurements, buildings):
    samples = np.concatenate(measurements.ground_checks)
    x, z, error = samples.T

    def summary(values):
        return {"samples": len(values), "medianM": round(float(np.median(values)), 2),
                "p95AbsoluteM": round(float(np.percentile(np.abs(values), 95)), 2)}

    checks = {"campus": summary(error)}
    for b in buildings:
        if b.get("name") not in {"Coolidge Hall", "Isenberg School of Management", "Grayson Hall"}:
            continue
        surroundings = shape(b["polygon"]).buffer(15)
        local = shapely.contains_xy(surroundings, x, z)
        if local.any():
            checks[b["name"]] = summary(error[local])
    if abs(checks["campus"]["medianM"]) > 0.5:
        raise ValueError(f"Class-2 ground disagrees with the DEM: {checks}")
    return checks


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("world", type=Path)
    args.add_argument("cache", type=Path)
    args.add_argument("bbox")
    options = args.parse_args()
    world, cache = options.world, options.cache
    with FileLock(str(cache / "enrich.lock")):
        enrich(world, cache, options.bbox)


def enrich(world, cache, bbox):
    campus = Campus(world)
    buildings = read_json(world / "buildings.json")
    roads, zones = (read_json(world / filename) for filename in ("roads-paths.json", "zones.json"))
    heroes = {f["id"] for f in zones["landmarkFootprints"]}
    if any(b["id"] in heroes for b in buildings):
        raise ValueError("A hero footprint is present in the background buildings bake")
    measurements = Measurements(campus, buildings)
    for path in download_tiles(cache, bbox):
        measurements.consume(path)
    if measurements.coverage.mean() < 0.98:
        raise ValueError("Incomplete LPC coverage across the campus bounds")
    ground_checks = check_ground(measurements, buildings)
    reasons = measurements.assign_roofs(buildings)
    trees = crown_sites(measurements, obstacles(buildings, zones, roads, read_json(cache / "exclusions.json")))
    if reasons["measured"] == 0 or not trees:
        raise ValueError(f"Insufficient classified lidar evidence: {reasons}, {len(trees)} crowns")
    source = f"USGS 3DEP {PROJECT} (2024), ASPRS class 5 high vegetation above the NAVD88 bare-earth DEM"
    write_json(world / "tree-canopy.json", {"source": source, "trees": trees})
    write_json(world / "buildings.json", buildings)
    print(f"Class-2 ground residuals (NAVD88 metres): {ground_checks}")
    print(f"Coverage {measurements.coverage.mean():.1%}; accepted returns by class {dict(measurements.classes)}")
    print(f"Roofs: {dict(reasons)}; tree crowns: {len(trees)}")


if __name__ == "__main__":
    if sys.argv[1:] == ["--test"]:
        import unittest
        unittest.main(module="test_lidar_heights", argv=[sys.argv[0]])
    else:
        main()
