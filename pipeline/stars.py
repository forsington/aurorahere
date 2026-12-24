# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy"]
# ///
"""Bright stars from Wikidata, which is CC0.

The Yale Bright Star Catalogue is often called public domain, but HEASARC, one
of its hosts, says it cannot clear commercial use and that Yale may hold the
copyright. Hipparcos and Gaia are non-commercial. Wikidata states CC0 plainly.
"""
import csv
import math
import re
import statistics
import urllib.parse
from collections import defaultdict

import numpy as np

from common import OUT, fetch

LIMIT = 4.6
QUERY = """
PREFIX p: <http://www.wikidata.org/prop/>
PREFIX ps: <http://www.wikidata.org/prop/statement/>
PREFIX pq: <http://www.wikidata.org/prop/qualifier/>
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?s ?name ?ra ?dec ?mag ?band ?bmag ?galaxy WHERE {
  ?s p:P1215 ?m . ?m ps:P1215 ?mag . FILTER(?mag < 5.0)
  OPTIONAL { ?m pq:P1227 ?band }
  ?s wdt:P6257 ?ra ; wdt:P6258 ?dec .
  OPTIONAL { ?s rdfs:label ?name . FILTER(LANG(?name)="en") }
  OPTIONAL { ?s p:P1215 ?b . ?b ps:P1215 ?bmag ; pq:P1227 wd:Q6746395 }
  OPTIONAL { ?s wdt:P31 ?galaxy . VALUES ?galaxy { wd:Q318 wd:Q11276 wd:Q22247 wd:Q168845 wd:Q11387 wd:Q3937 wd:Q42372 wd:Q1931185 wd:Q204194 wd:Q83373 } }
}
"""
V = "Q4892529"
NOT_STARS = re.compile(r"^(SN|Nova|Venus|Blaze Star|Collinder|Jupiter|Mars|Saturn|Mercury|Moon|Sun|Uranus)\b|Galaxy|Cloud|Nebula|Cluster|NGC|Messier|Pleiades|Hyades|constellation|Supernova|Kepler's", re.I)


WRONG_BAND = {"Q66477379", "Q66476621"}  # faint stars with a mislabelled magnitude


def main() -> None:
    path = fetch("https://qlever.dev/api/wikidata?" + urllib.parse.urlencode({"query": QUERY, "action": "csv_export"}), "stars.csv")
    vs, bs, info, drop = defaultdict(set), defaultdict(set), {}, set()
    for r in csv.DictReader(path.open()):
        q = r["s"].rsplit("/", 1)[1]
        if r["galaxy"]:
            drop.add(q)
        if r["band"].endswith("/" + V):
            vs[q].add(float(r["mag"]))
        if r["bmag"]:
            bs[q].add(float(r["bmag"]))
        info[q] = (r["name"], float(r["ra"]), float(r["dec"]))
    stars = []
    for q, mags in vs.items():
        if q in drop or q in WRONG_BAND or NOT_STARS.search(info[q][0]):
            continue
        v = statistics.median(mags)
        bv = statistics.median(bs[q]) - v if bs[q] else 0.6
        if v <= LIMIT:
            stars.append([v, *info[q][1:], min(2.0, max(-0.3, bv)), info[q][0], q])
    stars.sort(key=lambda s: s[0])
    # A double star is often in Wikidata both as the pair and as its parts: keep
    # the brightest entry within 2 arcminutes.
    kept: list = []
    for s in stars:
        for k in kept:
            if abs(s[2] - k[2]) < 0.034 and abs((s[1] - k[1] + 180) % 360 - 180) * math.cos(math.radians(s[2])) < 0.034:
                break
        else:
            kept.append(s)
    a = np.array([[s[1], s[2], s[0], s[3]] for s in kept], dtype="<f4")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "stars.bin").write_bytes(a.tobytes())
    print(f"{len(kept)} stars to magnitude {LIMIT}, {a.nbytes / 1000:.0f} kB")
    print("brightest:", ", ".join(f"{s[4] or s[5]} {s[0]:.2f}" for s in kept[:120]))
    for lim in (1.5, 2.5, 3.5, 4.5):
        print("to magnitude", lim, sum(s[0] <= lim for s in kept))


if __name__ == "__main__":
    main()
