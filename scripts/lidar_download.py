"""Download the six 2024 USGS LPC tiles selected by the campus TNM query."""
import concurrent.futures
import json
import os
from pathlib import Path
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

USER_AGENT = "UMassSimulator/0.1 (offline campus world data bake)"
TILES = {f"18TYM{x}{y}" for x in (702, 703) for y in (693, 695, 696)}
PROJECT = "MA_Western_B24"


def fetch_tile(item, cache):
    url = item["downloadURL"]
    name = Path(urlsplit(url).path).name
    dest = cache / name
    tmp = dest.with_suffix(".part")
    size = item["sizeInBytes"]
    if dest.is_file() and dest.stat().st_size == size:
        return dest
    for attempt in range(10):
        pos = tmp.stat().st_size if tmp.exists() else 0
        if pos == size:
            os.replace(tmp, dest)
            return dest
        if pos > size:
            tmp.unlink()
            pos = 0
        try:
            request = Request(url, headers={"User-Agent": USER_AGENT, "Range": f"bytes={pos}-"})
            with urlopen(request, timeout=90) as response:
                if response.status == 206 and response.headers.get("Content-Range") != f"bytes {pos}-{size-1}/{size}":
                    raise ValueError("Unexpected byte range from USGS")
                with tmp.open("ab" if response.status == 206 else "wb") as stream:
                    while chunk := response.read(1024 * 1024):
                        stream.write(chunk)
            if tmp.stat().st_size != size:
                raise OSError("Incomplete transfer")
            os.replace(tmp, dest)
            print(f"Cached {name}", flush=True)
            return dest
        except OSError as error:
            if attempt == 9 or (isinstance(error, HTTPError) and error.code not in (408, 429, 500, 502, 503, 504)):
                raise
            delay = min(120, 5 * (attempt + 1))
            if isinstance(error, HTTPError):
                retry_after = error.headers.get("Retry-After", "")
                if retry_after.isdigit():
                    delay = max(delay, int(retry_after))
            print(f"{name}: {error}, retry in {delay}s", flush=True)
            time.sleep(delay)


def download_tiles(cache, bbox):
    cache.mkdir(parents=True, exist_ok=True)
    catalog = cache / "tnm.json"
    if not catalog.exists():
        url = "https://tnmaccess.nationalmap.gov/api/v1/products?" + urlencode({
            "datasets": "Lidar Point Cloud (LPC)", "bbox": bbox, "max": 100})
        with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=60) as response:
            data = response.read()
        json.loads(data)
        catalog.with_suffix(".tmp").write_bytes(data)
        catalog.with_suffix(".tmp").replace(catalog)
    items = [i for i in json.loads(catalog.read_bytes())["items"]
             if i["title"].startswith(f"USGS Lidar Point Cloud {PROJECT} ")]
    if len(items) != len(TILES) or {i["title"].split()[-1] for i in items} != TILES:
        raise ValueError("Expected the six MA_Western_B24 LPC tiles over campus")
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        # Consume finished tiles in a stable order while the others download.
        yield from pool.map(lambda item: fetch_tile(item, cache), sorted(items, key=lambda i: i["title"]))


if __name__ == "__main__":
    list(download_tiles(Path(sys.argv[1]), sys.argv[2]))
