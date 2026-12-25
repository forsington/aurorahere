# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "pillow"]
# ///
"""Pack past nights for the replay: NOAA's grids as grey PNGs, with Kp beside.

  uv run pipeline/replay.py
  uv run pipeline/replay.py 2026-12-24     add the night that begins on this date,
                                           from what pipeline/record.mjs has saved

The storm of 20 January 2026 is NOAA's own file as the Wayback Machine saved it.
There is one grid from that night.
"""
import datetime as dt
import gzip
import json
import sys

import numpy as np
from PIL import Image

from common import OUT, RAW, ROOT, fetch

UTC = dt.timezone.utc
STORMS = [("2026-01-20", "20260120162821")]


def ms(s: str) -> int:
    return round(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(UTC).timestamp() * 1000)


def read(raw: bytes):
    d = json.loads(gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw)
    a = np.zeros((181, 360), np.uint8)
    c = np.array(d["coordinates"])
    a[c[:, 1] + 90, c[:, 0] % 360] = np.clip(c[:, 2], 0, 100)
    a[0], a[180] = a[1], a[179]
    a[65:116] = 0  # a false band along the equator, see src/core/ovation.ts
    return ms(d["Forecast Time"]), ms(d["Observation Time"]), a


def gfz_kp(t0: int, t1: int):
    out = []
    for line in fetch("https://kp.gfz.de/app/files/Kp_ap_since_1932.txt", "Kp_ap_since_1932.txt").read_text().splitlines():
        if line[:4] >= "2020" and line[0] != "#":
            c = line.split()
            t = ms(f"{c[0]}-{c[1]}-{c[2]}T{int(float(c[3])):02d}:00:00Z")
            if t0 - 2 * 86400000 <= t <= t1 + 2 * 86400000 and float(c[7]) >= 0:
                out.append([t, float(c[7])])
    return out


def pack(name: str, frames, kp, source: str):
    folder = OUT / "replay"
    folder.mkdir(parents=True, exist_ok=True)
    tall = np.concatenate([f[2] for f in frames])
    img = Image.fromarray(np.round(tall * 2.5).astype(np.uint8), "L")
    img.save(folder / f"{name}.png", optimize=True)
    meta = {"source": source, "frames": [[f[0], f[1]] for f in frames], "kp": kp}
    (folder / f"{name}.json").write_text(json.dumps(meta, separators=(",", ":")))
    t0, t1 = frames[0][0], frames[-1][0]
    top = max(k for t, k in kp if t0 - 6 * 3600000 < t <= max(t1, t0 + 12 * 3600000))  # the whole night
    print(f"{name}: {len(frames)} grids, Kp {top}, {(folder / f'{name}.png').stat().st_size / 1000:.0f} kB")
    return {"id": name, "date": dt.datetime.fromtimestamp(t0 / 1000, UTC).strftime("%Y-%m-%d"), "kp": round(top, 1), "frames": len(frames), "at": t0}


def main() -> None:
    src = "services.swpc.noaa.gov/json/ovation_aurora_latest.json"
    index = []
    for name, stamp in STORMS:
        storm = read(fetch(f"https://web.archive.org/web/{stamp}id_/https://{src}", f"wayback/{stamp}.json").read_bytes())
        index.append(pack(name, [storm], gfz_kp(storm[0], storm[0]), f"Map: NOAA SWPC, by way of web.archive.org capture {stamp}. Kp: GFZ Helmholtz Centre for Geosciences, CC BY 4.0, https://doi.org/10.1029/2020SW002641"))
    grids = sorted((ROOT / "fixtures" / "recorded").glob("*/ovation_aurora_latest.json.gz"))
    for name in sys.argv[1:]:
        # Half-hour steps from early afternoon to the next morning, in European time.
        start, every = f"{name}T13:00:00Z", 0.5
        end = f"{dt.date.fromisoformat(name) + dt.timedelta(days=1)}T09:00:00Z"
        frames: list = []
        for p in grids:
            f = read(p.read_bytes())
            if ms(start) <= f[0] <= ms(end) and (not frames or f[0] - frames[-1][0] >= every * 3600000 - 240000):
                frames.append(f)
        if len(frames) < 3:
            sys.exit(f"only {len(frames)} grids recorded for {name}")
        last = [p for p in sorted((ROOT / "fixtures" / "recorded").glob("*/noaa-planetary-k-index-forecast.json.gz"))][-1]
        kp = [[ms(r["time_tag"] + "Z"), r["kp"]] for r in json.loads(gzip.decompress(last.read_bytes())) if r["observed"] != "predicted"]
        index.append(pack(name, frames, kp, "NOAA SWPC, recorded live by pipeline/record.mjs"))
    (OUT / "replay" / "index.json").write_text(json.dumps(index))


if __name__ == "__main__":
    main()
