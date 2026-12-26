# Checks

What was measured, and how it came out. How the limit for "look" was tested is in [calibration.md](calibration.md).

The Sun and Moon agree with JPL's to within 0.02 degrees. The edge of the oval lies within about a degree of NOAA's rule of thumb at Kp 3 to 9, but at Kp 1 it reaches about two degrees too far towards the equator. The light in the fitted oval is 8 to 16% below the mean of NOAA's maps. Kp is a three-hour figure and misses single bursts and lulls.

| Check | Result | From |
| --- | --- | --- |
| Sun and Moon against JPL Horizons, 4 places at 4 times | within 0.006 and 0.017 degrees | `npm test` |
| Power of the northern aurora, added up from the grid, against the figure NOAA states | 79.8 and 79 GW | `npm test` |
| Light of the whole sky with sheets and rays, against the model alone, in three skies | 96 to 106% | `npm run smoke` |
| The same, blurred over 20 degrees, in 90 of 100 directions | 0.88 to 1.23 times the model | `npm run smoke` |
| Equator-side edge of the fitted oval at Kp 3, 5, 7 and 9, in magnetic latitude | 59.5, 56.6, 53.1 and 49.0 degrees. NOAA's rule of thumb says 60, 56, 52 and 48 | `uv run pipeline/fit_oval.py` |

The checks that came out worse:

- Over 10 degrees instead of 20, the drawn curtains are as far off the model as 0.69 to 1.59 times. That is what gathering light into curtains does. Measured once, before the last changes to the drawing.
- The plain sky in the browser is within 4, 12 and 6% of the reference calculation in 95 of 100 directions. The test first allowed 10%. It now allows 15, because of Edinburgh.
- The light of the whole sky was also added up at ten other places and nights, in a review outside this repository. Its script is not here, so these figures cannot be repeated from the repository. Eight came out at 95 to 108% of the model, Berlin in the storm at 88% and Fairbanks on a quiet night, when there is next to no light, at 130%.
- At Kp 1 the fitted oval ends at 61.8 degrees, where NOAA says 64. In every group of Kp the fitted value is below NOAA's mean, by 8 to 16%.
- On eleven of NOAA's maps from the morning of 24 December 2026, the northern aurora held 13 to 99 GW. The Kp model gave 21 to 52 GW for the same hours. Kp is a three-hour figure and misses single bursts and lulls.
- A reviewer's timing in Edge found one frame of 131 to 204 ms in every run. The project's own runs did not show it. The longest was 38 ms.

## The smoke run

`npm run smoke` opens the built site on recorded data. `npm run smoke -- /aurorahere/` does the same with the site under a folder, and `npm run smoke -- firefox` or `webkit` in Playwright's browsers.

## The star file

`pipeline/stars.py` has not been run in its final form against Wikidata's live service, which was in an outage. The star file comes from an earlier, shorter query.
