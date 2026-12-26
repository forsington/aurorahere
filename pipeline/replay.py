# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "pillow"]
# ///
"""Pack past nights for the replay: NOAA's grids as grey PNGs, with Kp beside.

  uv run pipeline/replay.py                every night: the storm below, and each folder in fixtures/nights/
  uv run pipeline/replay.py 2026-12-24     first copy the maps of the night that begins on this
                                           date to fixtures/nights/, from what pipeline/record.mjs saved

The storm of 20 January 2026 is NOAA's own file as the Wayback Machine saved it.
There is one grid from that night.
"""
import datetime as dt
import gzip
import json
import shutil
import sys

import numpy as np
from PIL import Image

from common import OUT, RAW, ROOT, fetch

UTC = dt.timezone.utc
NIGHTS = ROOT / "fixtures" / "nights"
HOLE = 40 * 60000  # the recorder saves a map every quarter of an hour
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


def keep(name: str) -> None:
    """Copy one night's files out of the recorder's folder: a map every half hour, from the longest stretch without a hole."""
    saved, start = ROOT / "fixtures" / "recorded", ms(f"{name}T14:00:00Z")
    runs: list = [[]]
    for p in sorted(saved.glob("*/ovation_aurora_latest.json.gz")):
        t = read(p.read_bytes())[0]
        if not start <= t <= start + 19 * 3600000 or (runs[-1] and t <= runs[-1][-1][0]):
            continue
        if runs[-1] and t - runs[-1][-1][0] > HOLE:
            runs.append([])
        runs[-1].append((t, p))
    best: list = []
    for t, p in max(runs, key=len):
        if not best or t - best[-1][0] >= 26 * 60000:
            best.append((t, p))
    if len(best) < 3:
        sys.exit(f"only {len(best)} grids recorded for {name}")
    folder = NIGHTS / name
    folder.mkdir(parents=True, exist_ok=True)
    for t, p in best:
        shutil.copyfile(p, folder / f"ovation-{p.parent.name}.json.gz")
    shutil.copyfile(sorted(saved.glob("*/noaa-planetary-k-index-forecast.json.gz"))[-1], folder / "kp.json.gz")


def main() -> None:
    src = "services.swpc.noaa.gov/json/ovation_aurora_latest.json"
    index = []
    for name, stamp in STORMS:
        storm = read(fetch(f"https://web.archive.org/web/{stamp}id_/https://{src}", f"wayback/{stamp}.json").read_bytes())
        index.append(pack(name, [storm], gfz_kp(storm[0], storm[0]), f"Map: NOAA SWPC, by way of web.archive.org capture {stamp}. Kp: GFZ Helmholtz Centre for Geosciences, CC BY 4.0, https://doi.org/10.1029/2020SW002641"))
    for name in sys.argv[1:]:
        keep(name)
    for folder in sorted(p for p in NIGHTS.glob("*") if p.is_dir()):
        frames = sorted((read(p.read_bytes()) for p in folder.glob("ovation-*.json.gz")), key=lambda f: f[0])
        if any(b[0] - a[0] > HOLE for a, b in zip(frames, frames[1:])):
            sys.exit(f"{folder.name}: there is a hole between the maps")
        rows = json.loads(gzip.decompress((folder / "kp.json.gz").read_bytes()))
        kp = [[ms(r["time_tag"] + "Z"), r["kp"]] for r in rows if r["observed"] == "observed"]
        kp = [[t, k] for t, k in kp if frames[0][0] - 2 * 86400000 <= t <= frames[-1][0] + 2 * 86400000]
        index.append(pack(folder.name, frames, kp, "Maps and Kp: NOAA SWPC, recorded live by pipeline/record.mjs"))
    (OUT / "replay" / "index.json").write_text(json.dumps(index))


if __name__ == "__main__":
    main()
