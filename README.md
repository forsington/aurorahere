![Falling from orbit through the aurora to the sky over Stockholm in the storm of 20 January 2026](docs/flight.webp)

# Aurora Here

Shows what tonight's aurora will look like from where you stand: which way to look, how high, how likely, and whether cloud, moonlight or twilight will hide it.

```
npm install && npm run dev
```

Then open http://localhost:5313. It speaks English and Swedish (`?lang=sv`).

## How it works

NOAA publishes a live map of the aurora. Most sites show that map. This one puts you under it.

For every direction in your sky, it follows the line of sight out to the glowing layer, 100 to 215 km up, finds the point on the ground beneath, and reads NOAA's value there. Adding the layers together, with the air in between, gives the brightness of that part of the sky. The globe and the sky are the same scene: choosing a place moves the camera down through the layer to the ground.

Whether you can see it depends on what it competes with, so the Sun, the Moon and its phase, and the cloud forecast all count. The eye and the camera are shown apart, because a faint aurora looks grey to the eye and green to a phone.

For the nights ahead there is no map, only NOAA's Kp forecast. The oval for a given Kp comes from a model fitted to 135 of NOAA's own maps, kept by the Internet Archive since 2020.

The info button says what is measured, what is modelled and what is forecast.

## How well it holds up

| Check | Result |
| --- | --- |
| Sun and Moon against JPL Horizons, 4 places at 4 times | within 0.006 and 0.017 degrees |
| Power of the northern aurora, added up from the grid, against the figure NOAA states | 79.8 and 79 GW |
| Equator-side edge of the fitted oval at Kp 3, 5, 7 and 9, in magnetic latitude | 59.5, 56.6, 53.1 and 49.0 degrees. NOAA's rule of thumb says 60, 56, 52 and 48 |
| How far away it can be seen, against NOAA's view line | 5.5 to 8.5 degrees of latitude further, on two active maps. A [study of sightings](https://doi.org/10.1002/2015SW001320) found NOAA's line too cautious, but this one may be too generous |
| Frame time on the globe, in flight and on the time strip | 16.7 ms at 2880 by 1800 (headless Edge on an Apple laptop) |

The first two are part of `npm test`.

## Commands

| | |
| --- | --- |
| `npm test` | type check and unit tests, on recorded NOAA files |
| `npm run build` | the site in `dist/`, with a page for each of 364 places |
| `npm run smoke` | after a build: opens it on recorded data and takes pictures (needs Edge or Chrome) |
| `node pipeline/record.mjs 24` | record NOAA's live files for 24 hours |
| `uv run pipeline/stars.py` | rebuild one dataset. Also `land.py`, `places.py`, `replay.py`. `archive.py` and then `fit_oval.py` rebuild the oval model |

It is a static site: `dist/` can be served from anywhere. `src/config.ts` holds the site address, a support link, links for guided trips by country, and the address of the weather proxy. While a value is empty, nothing is shown for it.

## Known flaws

- It draws the average glow of NOAA's model. Real aurora has rays, arcs and sudden bursts, and those are not in the data.
- It takes your horizon as flat and your sky as dark. Hills and street lights are not known.
- Cloud is one number for the whole sky.
- The chance assumes that a Kp forecast is off by about one step. That figure is an assumption, and the chance has not been tested against sightings.
- Magnetic latitude comes from a centred dipole with a correction from the fit. It can be a degree or two off.
- NOAA's grid stops at 100, so the very strongest storms look flatter than they are.
- The storm in the replay has one real map. The rest of that night is modelled from the Kp that was measured.
- MET Norway asks busy sites to use a caching proxy. None is included.

## Credits

Aurora, solar wind and Kp: NOAA Space Weather Prediction Center. Cloud: MET Norway, CC BY 4.0. Past Kp: GFZ Helmholtz Centre for Geosciences, CC BY 4.0. Places: GeoNames, CC BY 4.0. Coastlines: Natural Earth. Stars: Wikidata. Details in [DATA-LICENSES.md](DATA-LICENSES.md). Not made or endorsed by any of them.

AI agents (Claude) built this project unattended over a few days in December 2026.

MIT licence for the code.
