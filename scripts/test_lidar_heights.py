"""Run with: uv run --script scripts/lidar_heights.py --test"""
from pathlib import Path
import tempfile
import unittest

import numpy as np
import shapely

from lidar_heights import Campus, Measurements, crown_sites, shape, write_json


class LidarHeightsTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        world = Path(temp.name)
        meta = dict(xMin=0, zMin=0, width=21, height=21, stepX=1, stepZ=1,
                    origin=dict(lon=0, lat=1), bounds=dict(west=0, east=1, north=1, south=0),
                    baseElevationM=40, format="float32-le-north-to-south", lidar=dict(project="MA_Western_B24"))
        write_json(world / "heightmap.json", meta)
        rows, cols = np.indices((21, 21))
        (rows + 2 * cols).astype("<f4").tofile(world / "heightmap.bin")
        self.campus = Campus(world)
        self.building = {"id": "way/test", "height": 7, "polygon": [
            [[1, 1], [19, 1], [19, 19], [1, 19]], [[7, 7], [13, 7], [13, 13], [7, 13]]]}
        self.data = Measurements(self.campus, [self.building])

    def test_ground_subtraction_quantile_and_courtyard(self):
        z, x = np.nonzero(self.data.owner == 1)
        x, z = x + 0.5, z + 0.5
        heights = np.linspace(5, 17, x.size)
        # Interleave vegetation and elevated points in the courtyard. Neither is a roof sample.
        x, z, h = (np.concatenate((v, [10.5, 4.5])) for v in (x, z, heights))
        classes = np.full(len(h), 6)
        classes[-1] = 5
        self.data.add(x, z, 40 + z + 2*x + h, classes)
        self.assertEqual(self.data.assign_roofs([self.building])["measured"], 1)
        self.assertEqual(self.building["height"], round(float(np.percentile(heights, 90)), 1))
        self.assertEqual(self.building["preLidarHeight"], 7)
        self.assertEqual(self.building["heightSource"], "usgs-lidar-p90")
        self.data.assign_roofs([self.building])
        self.assertEqual(self.building["preLidarHeight"], 7)
        empty = Measurements(self.campus, [self.building])
        empty.assign_roofs([self.building])
        self.assertEqual(self.building["height"], 7)
        self.assertEqual(self.building["heightSource"], "osm-or-archetype")

    def test_crowns_require_neighbour_support_and_respect_exclusions(self):
        self.data.canopy[3:6, 3:6] = 15
        self.data.canopy[0, 9] = 40
        self.data.canopy_support[:] = self.data.canopy > 0
        forest = crown_sites(self.data, shapely.STRtree([]))
        self.assertEqual(len(forest), 1)
        self.assertEqual(forest[0][2], 15)
        clearing = shape([[[0, 0], [20, 0], [20, 20], [0, 20]]])
        self.assertEqual(crown_sites(self.data, shapely.STRtree([clearing])), [])


if __name__ == "__main__":
    unittest.main()
