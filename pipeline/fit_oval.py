# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "scipy"]
# ///
"""Fit a small oval model to NOAA's own archived grids, as a function of Kp.

Forecasts give Kp only, so the nights ahead need an oval for a given Kp. The
shape is a two-sided bell across magnetic latitude at each magnetic local time.
Its centre, widths and strength follow Kp. The centred dipole is a rough map of
the real field, so the centre also carries a small correction that depends on
magnetic longitude, separately for each hemisphere.
"""
import datetime as dt
import json
import math

import numpy as np
from scipy.optimize import least_squares

from common import POLE_LAT, POLE_LON, RAW, ROOT

RAD = np.pi / 180


def vec(lat, lon):
    return np.stack([np.cos(lat * RAD) * np.cos(lon * RAD), np.cos(lat * RAD) * np.sin(lon * RAD), np.sin(lat * RAD)], -1)


M = vec(np.array(POLE_LAT), np.array(POLE_LON))
MX = np.cross(np.cross(M, [0, 0, 1]), M)
MX /= np.linalg.norm(MX)
MY = np.cross(M, MX)


def mlon(v):
    return np.arctan2(v @ MY, v @ MX) / RAD


def sun_vec(t: dt.datetime):
    n = (t - dt.datetime(2000, 1, 1, 12, tzinfo=dt.timezone.utc)).total_seconds() / 86400
    g = math.radians((357.529 + 0.98560028 * n) % 360)
    q = 280.459 + 0.98564736 * n
    lam = math.radians(q + 1.915 * math.sin(g) + 0.02 * math.sin(2 * g))
    e = math.radians(23.436)
    ra = math.degrees(math.atan2(math.cos(e) * math.sin(lam), math.cos(lam)))
    return vec(np.array(math.degrees(math.asin(math.sin(e) * math.sin(lam)))), np.array(ra - (280.4606 + 360.9856474 * n)))


def kp_table():
    table = {}
    for line in (RAW / "Kp_ap_since_1932.txt").read_text().splitlines():
        if line.startswith("#"):
            continue
        c = line.split()
        if int(c[0]) >= 2020:
            table[(int(c[0]), int(c[1]), int(c[2]), int(float(c[3])))] = float(c[7])
    return table


def load():
    kp = kp_table()
    rng = np.random.default_rng(1)
    parts, kps = [], []
    for p in sorted((RAW / "wayback").glob("2*.json")):
        d = json.loads(p.read_text())
        t = dt.datetime.fromisoformat(d["Forecast Time"].replace("Z", "+00:00"))
        k = kp.get((t.year, t.month, t.day, t.hour // 3 * 3))
        c = np.array(d["coordinates"], float)
        if k is None or k < 0 or c[:, 2].max() < 5:
            continue
        v = vec(c[:, 1], c[:, 0])
        ml = np.arcsin(np.clip(v @ M, -1, 1)) / RAD
        lon = mlon(v)
        phi = lon - mlon(sun_vec(t)) + 180  # 0 at magnetic midnight
        use = (np.abs(ml) > 45) & (np.abs(ml) < 86) & (rng.random(len(c)) < 0.12 * np.cos(c[:, 1] * RAD) + 0.01)
        parts.append(np.stack([np.abs(ml), phi, lon, np.sign(ml), np.full(len(c), k), c[:, 2]], -1)[use])
        kps.append(k)
    print(len(kps), "grids, Kp", sorted(kps))
    return np.concatenate(parts), np.array(kps)


NAMES = ["c0", "cK", "cCos", "cSin", "cCosK", "n1c", "n1s", "n2c", "n2s", "s1c", "s1s", "s2c", "s2s",
         "e0", "eK", "p0", "pK", "a0", "aK", "aKK", "aCos", "aSin"]
START = [67, -1.0, -2.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2.5, 0.2, 3, 0.2, 2.3, 0.35, 0, 0.5, 0]
# The oval may only move towards the equator and widen as Kp rises.
LOW = [-np.inf if n not in ("cK", "eK", "pK") else {"cK": -2.5}.get(n, 0) for n in NAMES]
HIGH = [np.inf if n not in ("cK", "eK", "pK") else {"cK": 0}.get(n, 1) for n in NAMES]


def model(q, x):
    p = dict(zip(NAMES, q))
    ml, phi, lon, hemi, k = x[:, 0], x[:, 1] * RAD, x[:, 2] * RAD, x[:, 3], x[:, 4]
    c = p["c0"] + p["cK"] * k + (p["cCos"] + p["cCosK"] * k) * np.cos(phi) + p["cSin"] * np.sin(phi)
    h = [np.cos(lon), np.sin(lon), np.cos(2 * lon), np.sin(2 * lon)]
    c = c + np.where(hemi > 0, sum(p["n" + a] * b for a, b in zip(["1c", "1s", "2c", "2s"], h)),
                     sum(p["s" + a] * b for a, b in zip(["1c", "1s", "2c", "2s"], h)))
    d = ml - c
    w = np.where(d < 0, p["e0"] + p["eK"] * k, p["p0"] + p["pK"] * k)
    a = np.exp(p["a0"] + p["aK"] * k + p["aKK"] * k * k + p["aCos"] * np.cos(phi) + p["aSin"] * np.sin(phi))
    return np.minimum(100, a * np.exp(-0.5 * (d / w) ** 2))


def main() -> None:
    x, kps = load()
    # Even out the many quiet days and the few stormy ones.
    bins = np.clip(x[:, 4].astype(int), 0, 7)
    weight = 1 / np.sqrt(np.bincount(bins, minlength=8)[bins])
    weight /= weight.mean()
    y = np.sqrt(x[:, 5])
    res = least_squares(lambda q: weight * (np.sqrt(model(q, x)) - y), START, bounds=(LOW, HIGH), loss="soft_l1", f_scale=1.0)
    f = model(res.x, x)
    print("rms of sqrt value", float(np.sqrt(np.mean((np.sqrt(f) - y) ** 2))), "against", float(y.std()))
    for lo, hi in ((0, 2), (2, 4), (4, 6), (6, 10)):
        s = (x[:, 4] >= lo) & (x[:, 4] < hi)
        if s.any():
            print(f"Kp {lo} to {hi}: mean value fitted {f[s].mean():.3f}, NOAA {x[s, 5].mean():.3f}")
    # Where the fitted value falls to 10 at magnetic midnight, against NOAA's rule
    # of thumb for the equatorward edge: 66 degrees less 2 for each step of Kp.
    p = dict(zip(NAMES, res.x))
    for k in (1, 3, 5, 7, 9):
        a = min(400, math.exp(p["a0"] + p["aK"] * k + p["aKK"] * k * k + p["aCos"]))
        w = p["e0"] + p["eK"] * k
        c = p["c0"] + p["cK"] * k + p["cCos"] + p["cCosK"] * k
        edge = c - w * math.sqrt(max(0, 2 * math.log(a / 10)))
        print(f"Kp {k}: midnight centre {c:.1f}, peak {a:.0f}, edge {edge:.1f}, NOAA's rule {66 - 2 * k}")
    vals = {n: round(float(v), 4) for n, v in zip(NAMES, res.x)}
    print(vals)
    lines = [
        "// Written by pipeline/fit_oval.py. Do not edit by hand.",
        f"// Fitted to {len(kps)} of NOAA's archived grids, Kp {kps.min():.1f} to {kps.max():.1f}.",
        f"export const FITTED_GRIDS = {len(kps)};",
        "export const OVAL = {",
        *[f"  {n}: {v}," for n, v in vals.items()],
        "};",
    ]
    (ROOT / "src" / "core" / "oval-fit.ts").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
