# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "pillow"]
# ///
"""Natural Earth: coastlines as lines, land as a small mask."""
import json

import numpy as np
from PIL import Image, ImageDraw

from common import OUT, fetch

BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    coast = json.loads(fetch(BASE + "ne_50m_coastline.geojson", "ne_50m_coastline.geojson").read_text())
    segs, pts = [], 0
    for f in coast["features"]:
        g = f["geometry"]
        for line in [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]:
            kept = [line[0]]
            for p in line[1:-1]:
                if abs(p[0] - kept[-1][0]) * np.cos(np.radians(p[1])) + abs(p[1] - kept[-1][1]) > 0.12:
                    kept.append(p)
            kept.append(line[-1])
            if len(kept) < 3:
                continue
            for a, b in zip(kept, kept[1:]):
                segs.append([*a, *b])
            pts += len(kept)
    a = np.round(np.array(segs) * 100).astype("<i2")
    (OUT / "coast.bin").write_bytes(a.tobytes())
    print(f"{len(a)} coast segments, {a.nbytes / 1000:.0f} kB")

    land = json.loads(fetch(BASE + "ne_50m_land.geojson", "ne_50m_land.geojson").read_text())
    w, h, s = 2048, 1024, 3
    img = Image.new("L", (w * s, h * s), 0)
    d = ImageDraw.Draw(img)
    xy = lambda ring: [((x + 180) / 360 * w * s, (90 - y) / 180 * h * s) for x, y in ring]  # noqa: E731
    for f in land["features"]:
        g = f["geometry"]
        for poly in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
            d.polygon(xy(poly[0]), fill=255)
            for hole in poly[1:]:
                d.polygon(xy(hole), fill=0)
    img.resize((w, h), Image.LANCZOS).quantize(16).convert("L").save(OUT / "land.png", optimize=True)
    print(f"land mask {(OUT / 'land.png').stat().st_size / 1000:.0f} kB")


if __name__ == "__main__":
    main()
