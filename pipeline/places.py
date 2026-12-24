# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy"]
# ///
"""GeoNames: the search index, and city lights for the globe."""
import json
import math
import zipfile

import numpy as np

from common import OUT, POLE_LAT, POLE_LON, fetch


def rows(name: str):
    z = zipfile.ZipFile(fetch(f"https://download.geonames.org/export/dump/{name}.zip", f"{name}.zip"))
    for line in z.read(f"{name}.txt").decode("utf8").splitlines():
        c = line.split("\t")
        yield {
            "id": c[0], "name": c[1], "ascii": c[2], "lat": float(c[4]), "lon": float(c[5]),
            "code": c[7], "cc": c[8], "pop": int(c[14] or 0), "tz": c[17],
        }


def mag_lat(lat: float, lon: float) -> float:
    a, b = math.radians(lat), math.radians(POLE_LAT)
    return math.degrees(math.asin(
        math.sin(a) * math.sin(b) + math.cos(a) * math.cos(b) * math.cos(math.radians(lon - POLE_LON))))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    keep = {}
    for r in rows("cities5000"):
        if abs(r["lat"]) >= 40 or abs(mag_lat(r["lat"], r["lon"])) >= 43:
            keep[r["id"]] = r
    for r in rows("cities500"):  # small places matter where the aurora is
        if abs(mag_lat(r["lat"], r["lon"])) >= 58:
            keep[r["id"]] = r
    # Sections of a town ("PPLX") only repeat the town.
    places = sorted((r for r in keep.values() if r["code"] != "PPLX"), key=lambda r: -r["pop"])
    zones = sorted({r["tz"] for r in places})
    zi = {z: i for i, z in enumerate(zones)}
    ccs = sorted({r["cc"] for r in places})
    ci = {c: i for i, c in enumerate(ccs)}
    data = {
        "zones": zones,
        "countries": ccs,
        # name, plain-letter name if different, country, zone, lat, lon (1/100 degree)
        "places": [[r["name"], r["ascii"] if r["ascii"] != r["name"] else 0, ci[r["cc"]], zi[r["tz"]],
                    round(r["lat"] * 100), round(r["lon"] * 100)] for r in places],
    }
    p = OUT / "places.json"
    p.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(places)} places, {p.stat().st_size / 1e6:.2f} MB")

    lights = sorted((r for r in rows("cities15000") if r["pop"] >= 60000 and r["code"] != "PPLX"), key=lambda r: -r["pop"])
    a = np.array([[round(r["lat"] * 100), round(r["lon"] * 100), round(math.log10(r["pop"]) * 100)] for r in lights], dtype="<i2")
    (OUT / "lights.bin").write_bytes(a.tobytes())
    print(f"{len(a)} city lights, {a.nbytes / 1000:.0f} kB")


if __name__ == "__main__":
    main()
