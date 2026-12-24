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
| The same, blurred over 20 degrees, in 90 of 100 directions | 0.88 to 1.23 times the model | `npm run smoke` |
| Equator-side edge of the fitted oval at Kp 3, 5, 7 and 9, in magnetic latitude | 59.5, 56.6, 53.1 and 49.0 degrees. NOAA's rule of thumb says 60, 56, 52 and 48 | `uv run pipeline/fit_oval.py` |

The checks that came out worse:

- Over 10 degrees instead of 20, the drawn curtains are as far off the model as 0.69 to 1.59 times. That is what gathering light into curtains does. Measured once, before the last changes to the drawing.
- The plain sky in the browser is within 4, 13 and 6% of the reference calculation in 95 of 100 directions. The test first allowed 10%. It now allows 15, because of Edinburgh.
- The light of the whole sky was also added up at ten other places and nights, with a reviewer's script. Eight came out at 95 to 108% of the model, Berlin in the storm at 88% and Fairbanks on a quiet night, when there is next to no light, at 130%.
- At Kp 1 the fitted oval ends at 61.8 degrees, where NOAA says 64. In every group of Kp the fitted value is below NOAA's mean, by 8 to 16%.
- On eleven of NOAA's maps from the morning of 24 December 2026, the northern aurora held 13 to 99 GW. The Kp model gave 21 to 52 GW for the same hours. Kp is a three-hour figure and misses single bursts and lulls.
- A reviewer's timing in Edge found one frame of 140 to 164 ms in every run. The project's own runs did not show it: the longest was 30 ms.

## When it says "look"

The first version said "look" at far too low a Kp in the middle latitudes: 1.5 in Stockholm, 3 in Hobart. The second was too strict in the far north, where it called ordinary nights in Tromsø too faint. One number for the whole sky cannot do both. High up, sheets are seen one by one against dark sky, so a faint average is enough. Low down they run together into an even glow in the haze, and it takes about 15 times more. The three numbers behind this (`EYE_HIGH`, `EYE_LOW` and `EYE_FALL` in `src/core/sky.ts`) are set after NOAA's rule for how far away aurora can be seen.

The Kp from which each place first gets an answer, on a dark night without a Moon (`TABLE=1 node --test tests/calibration.test.ts`):

| Place | A camera may catch it | Look, by eye | NOAA's view line | Off by | SpaceWeatherLive |
| --- | --- | --- | --- | --- | --- |
| Kilpisjärvi | 0 | 0.5 | 0 | +0.5 | not listed |
| Tromsø | 0 | 1 | 0 | +1 | 0 |
| Kiruna | 0 | 0.25 | 0 | +0.25 | not listed |
| Rovaniemi | 0 | 0.75 | 0 | +0.75 | not listed |
| Reykjavik | 0 | 0.75 | 0 | +0.75 | 0 |
| Yellowknife | 0 | 1.25 | 0 | +1.25 | not listed |
| Churchill | 0 | 0.5 | 0 | +0.5 | not listed |
| Fairbanks | 0 | 0.25 | 0 | +0.25 | 1 |
| Umeå | 0 | 2.5 | 2.5 | 0 | 2 |
| Anchorage | 0 | 2.75 | 3 | -0.25 | 2 |
| Stockholm | 1.25 | 5.5 | 6.5 | -1 | 4 |
| Oslo | 0.75 | 5 | 6.25 | -1.25 | 4 |
| Helsinki | 0.75 | 5 | 6 | -1 | 4 |
| Göteborg | 2 | 6 | 6.75 | -0.75 | 5 |
| Edinburgh | 2.75 | 6.5 | 7 | -0.5 | 5 |
| Copenhagen | 3.5 | 6.75 | 7.25 | -0.5 | not listed |
| Hamburg | 4.5 | 7.5 | 7.75 | -0.25 | 6 |
| London | 5.5 | 8.25 | 8.25 | 0 | 7 |
| Winnipeg | 0.75 | 5 | 6.25 | -1.25 | 2 |
| Calgary | 1 | 5.25 | 6.5 | -1.25 | 3 |
| Minneapolis | 3.75 | 7 | 7.5 | -0.5 | 4 |
| Seattle | 3.75 | 7 | 7.5 | -0.5 | 5 |
| Chicago | 5.25 | 8 | 8.25 | -0.25 | 5 |
| Invercargill | 3 | 6.5 | 7 | -0.5 | 4 |
| Hobart | 3 | 6.5 | 7.25 | -0.75 | 4 |
| Queenstown | 3.75 | 7 | 7.25 | -0.25 | not listed |

NOAA's view line is equation 2 of [Case and others, 2016](https://doi.org/10.1002/2015SW001320), laid on the same fitted oval. The test fails if any place is more than 1.5 Kp from it, above or below. The worst miss is 1.25, both ways. For the Finnish places below it fails at 50 points off. [SpaceWeatherLive's list](https://www.spaceweatherlive.com/en/help/the-kp-index.html) gives the Kp for a reasonable chance with a clear view to the horizon. It is more generous than this page nearly everywhere, and does not say how it was made. For Winnipeg, Calgary and Minneapolis the two differ by up to 3.

Below the limit the page still says "it may show faintly" while its own chance is 0.15 or more, because the Kp forecast can be off by as much.

The [Finnish Meteorological Institute](https://en.ilmatieteenlaitos.fi/auroras-in-finland) says on how many dark, clear nights aurora is seen. Beside it, how often Kp was high enough by this model from 1996 to 2025 (`node pipeline/nights.ts finland`):

| Place | Nights seen, by FMI | By eye from Kp | Nights with an hour of enough Kp | Dark hours with enough Kp |
| --- | --- | --- | --- | --- |
| Kilpisjärvi | 75% | 0.5 | 83% | 43% |
| Levi | 50% | 0.5 | 89% | 43% |
| Saariselkä | 50% | 0.5 | 91% | 45% |
| Kuusamo | 25% | 1.5 | 70% | 29% |
| Oulu | 25% | 2 | 53% | 21% |
| Helsinki | once a month, 3% | 5 | 4% | 1% |
| Turku | once a month, 3% | 5 | 4% | 1% |

This is the weakest point. The nights come out up to 45 points too many, most of all in Kuusamo, and in Kilpisjärvi 8. Matching these nights would mean leaving NOAA's rule by up to 2.5 Kp in the north, so the two sources cannot both be met with this oval. What is seen lies between the share of dark hours and the share of nights, except in Kuusamo, where it is 4 points under both. One hour of enough Kp does not make a night when people see it. The place pages say that aurora shows on fewer nights than the count.

Places well inside the oval, such as Longyearbyen, Ilulissat and Inuvik, get no limit. Kp says little there, and the page says that instead of guessing.

## Commands

| | |
| --- | --- |
| `npm test` | type check and unit tests, on recorded NOAA files |
| `npm run build` | the site in `dist/`, with 453 pages: 383 places in English, 67 of them in Swedish too, two lists and the front page. Places whose text would be the same as another's are left out |
| `npm run smoke` | after a build: opens it on recorded data, checks every link and takes pictures (needs Edge or Chrome). `npm run smoke -- /aurorahere/` does the same with the site under a folder, and `npm run smoke -- firefox` or `webkit` in Playwright's browsers |
| `node pipeline/record.mjs 24` | record NOAA's live files for 24 hours |
| `uv run pipeline/stars.py` | rebuild one dataset. Also `land.py`, `places.py`, `replay.py`. `archive.py` and then `fit_oval.py` rebuild the oval model |
| `node pipeline/nights.ts` | nights in a hundred for the place pages, from GFZ's Kp record. Takes about five minutes. The Kp record is in `fixtures/`. `pipeline/choose.ts` picks the places |

`src/config.ts` holds the site address, a support link, links for guided trips by country, and the address of the weather proxy. While a value is empty, nothing is shown for it.

## Putting it online

Set `siteUrl` in `src/config.ts` first, folder included, such as `https://example.github.io/aurorahere`. It gives search engines the right address for each page and adds a sitemap. Until it is set, links shared in chats and on social media have no picture. Search engines only look for `robots.txt` at the root of a domain, so in a folder the sitemap has to be handed to them by hand.

Any static host works: build, and serve `dist/`. All links are relative, so it can sit at the root of a domain or in a folder.

For GitHub Pages, after pushing:

1. In the repository's Settings, under Pages, set Source to "GitHub Actions".
2. Under Actions, choose Pages and press "Run workflow".

Nothing is published until you do that, and a later push does not publish by itself.

The cloud forecast comes from MET Norway, straight from each visitor's browser. [Their terms](https://api.met.no/doc/TermsOfService) must be "read, understood and accepted by a human in authority" before the service is used, so read them yourself first. They accept direct requests from a site with little traffic, but recommend a proxy there too, because MET Norway stores each visitor's IP address together with the place. Their FAQ allows commercial use and moderate traffic without one. A busier site must send all requests through a caching proxy of its own, whose address goes in `weatherUrl`, and stay under 20 requests a second in total. They want credit, which the info panel gives. No proxy is included. Without one the cloud forecast works until MET Norway slows the site down. After that the page says there is no cloud forecast, and the rest works as before.

## Known flaws

- The single curtains and rays are drawn to show how aurora usually gathers. How bright it is and above which places comes from NOAA's model, but where each curtain stands is not known. The page says so in the sky. Sudden bursts are not in the data.
- The height of the light, about 90 to 330 km, is a typical profile, not measured that night. The strength of the red light at the top is an assumption.
- It takes your horizon as flat and your sky as dark. Hills and street lights are not known.
- Cloud is one number for the whole sky.
- Near the horizon the lower edges of the curtains still gather into soft level bands in a strong storm.
- Honningsvåg and other places at the far edge of the oval get their first "look" at Kp 2, where NOAA's rule says 0.
- The stars stop at magnitude 5.0, 1,574 of them (`uv run pipeline/stars.py`). A dark sky shows several times as many.
- The Milky Way is a plain band, and the Moon is drawn at twice its size.
- The chance assumes that a Kp forecast is off by about one step. That figure is an assumption, and the chance has not been tested against sightings. That is why it is given in words.
- How much moonlight raises the limit is an assumption too.
- Magnetic latitude comes from a centred dipole with a correction from the fit. It can be a degree or two off.
- NOAA's grid stops at 100, so the very strongest storms look flatter than they are.
- The storm in the replay has one real map. The rest of that night is modelled from the Kp that was measured.
- Text and controls keep their size on a 4K screen at normal density, and look small there.
- `pipeline/stars.py` has not been run in its final form against Wikidata's live service, which was in an outage. The star file comes from an earlier, shorter query.

## Credits

Aurora, solar wind and Kp: NOAA Space Weather Prediction Center. Cloud: MET Norway, CC BY 4.0. Past Kp: GFZ Helmholtz Centre for Geosciences, CC BY 4.0. Places: GeoNames, CC BY 4.0. Coastlines: Natural Earth. Stars: Wikidata. Magnetic pole: IGRF-14, IAGA, CC BY 4.0. Compared with: Finnish Meteorological Institute, SpaceWeatherLive. Details in [DATA-LICENSES.md](DATA-LICENSES.md). Not made or endorsed by any of them.

Built unattended by AI agents (Claude) in December 2026.

MIT licence for the code.
