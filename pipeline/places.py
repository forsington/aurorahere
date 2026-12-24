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


# Villages people travel to for the aurora, too small for the city files: GeoNames
# number, country, and a name to use in place of theirs with one more to search by.
SMALL = {
    "2727664": ("SE", None), "2722068": ("SE", None), "2682575": ("SE", None),  # Abisko, Björkliden, Riksgränsen
    "652793": ("FI", None), "7116868": ("FI", ("Saariselkä", 0)), "7117281": ("FI", None), "661643": ("FI", None), "633268": ("FI", None),
    "2625252": ("IS", None), "2729907": ("SJ", None), "3142127": ("NO", None), "3152959": ("NO", None), "778829": ("NO", None),
    "2188526": ("NZ", None), "2190349": ("NZ", ("Oban, Stewart Island", "Stewart Island")),
}
# The only place in Sweden that GeoNames lists under an English name.
RENAME = {"2711537": ("Göteborg", "Gothenburg")}
# Countries where a name alone is not enough: a Sydney lies in Nova Scotia, a Plymouth in Minnesota.
WITH_REGION = {"US", "CA"}


def rows(name: str, saved: str | None = None):
    z = zipfile.ZipFile(fetch(f"https://download.geonames.org/export/dump/{name}.zip", f"{saved or name}.zip"))
    for line in z.read(f"{name}.txt").decode("utf8").splitlines():
        c = line.split("\t")
        yield {
            "id": c[0], "name": c[1], "ascii": c[2], "lat": float(c[4]), "lon": float(c[5]),
            "code": c[7], "cc": c[8], "a1": c[10], "pop": int(c[14] or 0), "tz": c[17],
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
    for cc in sorted({cc for cc, _ in SMALL.values()}):
        found = {r["id"]: r for r in rows(cc, f"geo-{cc}") if r["id"] in SMALL}
        for i, (own, _) in SMALL.items():
            if own == cc:
                keep[i] = found[i]  # a KeyError here means GeoNames dropped the place
    for i, new in [*RENAME.items(), *((i, n) for i, (_, n) in SMALL.items() if n)]:
        keep[i]["name"], keep[i]["ascii"] = new[0], new[1] or new[0]
    admin = dict(line.split("\t")[:2] for line in fetch("https://download.geonames.org/export/dump/admin1CodesASCII.txt", "admin1.txt").read_text().splitlines())
    # Sections of a town ("PPLX") only repeat the town.
    places = sorted((r for r in keep.values() if r["code"] != "PPLX"), key=lambda r: -r["pop"])
    zones = sorted({r["tz"] for r in places})
    zi = {z: i for i, z in enumerate(zones)}
    ccs = sorted({r["cc"] for r in places})
    ci = {c: i for i, c in enumerate(ccs)}
    region = lambda r: admin.get(f"{r['cc']}.{r['a1']}", "") if r["cc"] in WITH_REGION else ""  # noqa: E731
    regions = sorted({region(r) for r in places} - {""})
    ri = {x: i for i, x in enumerate(regions)}
    data = {
        "regions": regions,
        "zones": zones,
        "countries": ccs,
        # name, a second name to search by if different, country, zone, lat, lon (1/100 degree), region where one is needed
        "places": [[r["name"], r["ascii"] if r["ascii"] != r["name"] else 0, ci[r["cc"]], zi[r["tz"]],
                    round(r["lat"] * 100), round(r["lon"] * 100), *([ri[region(r)]] if region(r) else [])] for r in places],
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
