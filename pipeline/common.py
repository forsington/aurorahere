"""Shared helpers: cached downloads, and the magnetic dipole."""
import math
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "pipeline" / "raw"
OUT = ROOT / "public" / "data"

# Centred dipole from the IGRF-14 coefficients for 2025.0 (nT).
G10, G11, H11 = -29350.0, -1410.3, 4545.5
POLE_LAT = 90 - math.degrees(math.atan2(math.hypot(G11, H11), -G10))
POLE_LON = math.degrees(math.atan2(-H11, -G11))


def fetch(url: str, name: str, pause: float = 0.0, accept: str = "*/*") -> Path:
    """Download once into pipeline/raw and reuse the copy after that."""
    path = RAW / name
    if path.exists() and path.stat().st_size:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "python-data-pipeline/1.0", "Accept": accept})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                body = r.read()
            path.write_bytes(body)
            time.sleep(pause)
            return path
        except urllib.error.HTTPError as e:
            if attempt == 3 or e.code != 429:
                raise
            wait = int(e.headers.get("Retry-After") or 900) + 10
            print("asked to wait", wait, "s for", name, flush=True)
            time.sleep(wait)
        except Exception as e:  # noqa: BLE001
            if attempt == 3:
                raise
            print("retry", name, e)
            time.sleep(8 * (attempt + 1))
    raise RuntimeError("unreachable")
