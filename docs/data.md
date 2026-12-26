# Rebuilding the data

The site is built from files that are already in the repository. These commands make them again, or record new ones.

| | |
| --- | --- |
| `node pipeline/record.mjs 24` | record NOAA's live files for 24 hours |
| `uv run pipeline/stars.py` | rebuild one dataset. Also `land.py`, `places.py`. `archive.py` and then `fit_oval.py` rebuild the oval model |
| `uv run pipeline/replay.py` | rebuild every past night in `public/data/replay/`: the storm of 20 January from the Internet Archive and GFZ, and each night in `fixtures/nights/` from the files there. With a date, `replay.py 2026-12-24`, it first copies that night out of `fixtures/recorded/`: a map every half hour, from the longest stretch without a hole |
| `node pipeline/nights.ts` | nights in a hundred for the place pages, from GFZ's Kp record. Takes about five minutes. The Kp record is in `fixtures/`. `pipeline/choose.ts` picks the places |
