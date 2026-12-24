"""Fetch every day of NOAA's aurora grid that the Wayback Machine holds.

NOAA keeps only the latest grid. The archive has captures from days spread
since 2020. fit_oval.py used 135 of them, which is enough to fit how the oval grows with Kp.
"""
import gzip
import json

from common import RAW, fetch

SRC = "services.swpc.noaa.gov/json/ovation_aurora_latest.json"


def main() -> None:
    cdx = fetch(
        f"https://web.archive.org/cdx/search/cdx?url={SRC}&output=txt&filter=statuscode:200&collapse=timestamp:8",
        "wayback/captures.txt",
    ).read_text()
    stamps = [line.split()[1] for line in cdx.splitlines() if line.strip()]
    good = 0
    for s in stamps:
        try:
            p = fetch(f"https://web.archive.org/web/{s}id_/https://{SRC}", f"wayback/{s}.json", pause=1.5)
            raw = p.read_bytes()
            if raw[:2] == b"\x1f\x8b":
                raw = gzip.decompress(raw)
                p.write_bytes(raw)
            json.loads(raw)
            good += 1
        except Exception as e:  # noqa: BLE001
            print("skipped", s, e)
    print(f"{good} of {len(stamps)} captures in {RAW / 'wayback'}")
    fetch("https://kp.gfz.de/app/files/Kp_ap_since_1932.txt", "Kp_ap_since_1932.txt")


if __name__ == "__main__":
    main()
