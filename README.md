![Falling from orbit through the aurora to the sky over Stockholm in the storm of 20 January 2026](docs/flight.webp)

# Aurora Here

Shows what tonight's aurora will look like from where you stand: which way to look, how high, how likely, and whether cloud, moonlight or twilight will hide it.

```
npm install && npm run dev
```

Then open http://localhost:5313. It speaks English and Swedish (`?lang=sv`).

## How it works

NOAA publishes a live map of the aurora. Most sites show that map. This one puts you under it.

For every direction in your sky, it follows the line of sight through the glowing layer, 100 to 330 km up, goes down the magnetic field line from each point, and reads NOAA's value where it lands. Adding it all together, with the air in between, gives the brightness of that part of the sky.

NOAA's value is an average over about a hundred kilometres, and real aurora gathers in folded sheets and rays. So the light is shared out that way: one plain arc on a quiet night, rayed arcs when it is active, many folds in a storm. The sheets run along magnetic latitude and the rays along the field, which is why they meet above you when it is overhead. `npm run smoke` checks that this only moves the light about. The plain average is a switch in the info panel, and `structure` in `src/config.ts`.

The globe and the sky are the same scene: choosing a place moves the camera down through the layer to the ground.

Whether you can see it depends on what it competes with, so the Sun, the Moon and its phase, and the cloud forecast all count. The eye and the camera are shown apart, because a faint aurora looks grey to the eye and green to a phone.

For the nights ahead there is no map, only NOAA's Kp forecast. The oval for a given Kp comes from a model fitted to 135 of NOAA's own maps, kept by the Internet Archive since 2020.

The info button says what is measured, what is modelled and what is forecast.

## How well it holds up

| Check | Result | From |
| --- | --- | --- |
| Sun and Moon against JPL Horizons, 4 places at 4 times | within 0.006 and 0.017 degrees | `npm test` |
| Power of the northern aurora, added up from the grid, against the figure NOAA states | 79.8 and 79 GW | `npm test` |
| Light of the whole sky with sheets and rays, against the model alone, in three skies | 96 to 105% | `npm run smoke` |
| The same, blurred over 20 degrees, in 90 of 100 directions | 0.89 to 1.23 times the model | `npm run smoke` |
| Equator-side edge of the fitted oval at Kp 3, 5, 7 and 9, in magnetic latitude | 59.5, 56.6, 53.1 and 49.0 degrees. NOAA's rule of thumb says 60, 56, 52 and 48 | `uv run pipeline/fit_oval.py` |

How far away the aurora can be seen comes out 5.5 to 8.5 degrees of latitude further than NOAA's view line, on two active maps (`npm test` prints both). A [study of sightings](https://doi.org/10.1002/2015SW001320) found NOAA's line too cautious, but this one may be too generous.

## Commands

| | |
| --- | --- |
| `npm test` | type check and unit tests, on recorded NOAA files |
| `npm run build` | the site in `dist/`, with 422 pages: 364 places in English, 55 of them in Swedish too, two lists and the front page (`find dist -name index.html` lists them) |
| `npm run smoke` | after a build: opens it on recorded data, checks every link and takes pictures (needs Edge or Chrome). `npm run smoke -- /aurorahere/` does the same with the site under a folder |
| `node pipeline/record.mjs 24` | record NOAA's live files for 24 hours |
| `uv run pipeline/stars.py` | rebuild one dataset. Also `land.py`, `places.py`, `replay.py`. `archive.py` and then `fit_oval.py` rebuild the oval model |

`src/config.ts` holds the site address, a support link, links for guided trips by country, and the address of the weather proxy. While a value is empty, nothing is shown for it.

## Putting it online

Set `siteUrl` in `src/config.ts` first, folder included, such as `https://example.github.io/aurorahere`. It gives search engines the right address for each page and adds a sitemap. Search engines only look for `robots.txt` at the root of a domain, so in a folder the sitemap has to be handed to them by hand.

Any static host works: build, and serve `dist/`. All links are relative, so it can sit at the root of a domain or in a folder.

For GitHub Pages, after pushing:

1. In the repository's Settings, under Pages, set Source to "GitHub Actions".
2. Under Actions, choose Pages and press "Run workflow".

Nothing is published until you do that, and a later push does not publish by itself.

The cloud forecast comes from MET Norway, straight from each visitor's browser. [Their terms](https://api.met.no/doc/TermsOfService) accept that from a site with little traffic. A busier one must send all requests through a caching proxy of its own, whose address goes in `weatherUrl`, and stay under 20 requests a second in total. They want credit, which the info panel gives. No proxy is included. Without one the cloud forecast works until MET Norway slows the site down. After that the page says there is no cloud forecast, and the rest works as before.

## Known flaws

- The single curtains and rays are drawn to show how aurora usually gathers. How bright it is and above which places comes from NOAA's model, but where each curtain stands is not known. Sudden bursts are not in the data.
- The height of the light, 100 to 330 km, is a typical profile, not measured that night. The strength of the red light at the top is an assumption.
- It takes your horizon as flat and your sky as dark. Hills and street lights are not known.
- Cloud is one number for the whole sky.
- The stars stop at magnitude 5.0, 1,574 of them (`uv run pipeline/stars.py`). A dark sky shows several times as many.
- The Milky Way is a plain band, and the Moon is drawn at twice its size.
- The chance assumes that a Kp forecast is off by about one step. That figure is an assumption, and the chance has not been tested against sightings.
- Magnetic latitude comes from a centred dipole with a correction from the fit. It can be a degree or two off.
- NOAA's grid stops at 100, so the very strongest storms look flatter than they are.
- The storm in the replay has one real map. The rest of that night is modelled from the Kp that was measured.

## Credits

Aurora, solar wind and Kp: NOAA Space Weather Prediction Center. Cloud: MET Norway, CC BY 4.0. Past Kp: GFZ Helmholtz Centre for Geosciences, CC BY 4.0. Places: GeoNames, CC BY 4.0. Coastlines: Natural Earth. Stars: Wikidata. Details in [DATA-LICENSES.md](DATA-LICENSES.md). Not made or endorsed by any of them.

Built unattended by AI agents (Claude) in December 2026.

MIT licence for the code.
