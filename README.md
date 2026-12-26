![The sky over Kiruna at 19:30 on 24 December 2026, drawn from the maps NOAA published that evening](docs/kiruna.jpg)

# Aurora Here

See how tonight's aurora should look from where you stand, and whether cloud, moonlight or twilight will hide it.

```
npm install && npm run dev
```

Then open http://localhost:5313. It speaks English and Swedish (`?lang=sv`).

![Falling from orbit through the aurora to the sky over Stockholm in the storm of 20 January 2026](docs/flight.webp)

## How it works

NOAA publishes a live map of the aurora. Most sites show that map. This one puts you under it.

For every direction in your sky, the drawing follows the line of sight through the glowing layer, about 90 to 330 km up, goes down the magnetic field line from each point, and reads NOAA's value where it lands. Adding it all together, with the air in between, gives the brightness of that part of the sky.

The answer is worked out more simply, in `src/core/sky.ts`. There the light lies in seven thin shells from 102 to 215 km, and NOAA's value is read straight below each point, without the field line. The headline, the chance, the height and direction in the sentence, and the numbers on the place pages come from this. It is also the reference that the drawing is checked against below.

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
| Light of the whole sky with sheets and rays, against the model alone, in three skies | 96 to 106% | `npm run smoke` |
| The same, blurred over 20 degrees, in 90 of 100 directions | 0.88 to 1.23 times the model | `npm run smoke` |
| Equator-side edge of the fitted oval at Kp 3, 5, 7 and 9, in magnetic latitude | 59.5, 56.6, 53.1 and 49.0 degrees. NOAA's rule of thumb says 60, 56, 52 and 48 | `uv run pipeline/fit_oval.py` |

The checks that came out worse:

- Over 10 degrees instead of 20, the drawn curtains are as far off the model as 0.69 to 1.59 times. That is what gathering light into curtains does. Measured once, before the last changes to the drawing.
- The plain sky in the browser is within 4, 12 and 6% of the reference calculation in 95 of 100 directions. The test first allowed 10%. It now allows 15, because of Edinburgh.
- The light of the whole sky was also added up at ten other places and nights, in a review outside this repository. Its script is not here, so these figures cannot be repeated from the repository. Eight came out at 95 to 108% of the model, Berlin in the storm at 88% and Fairbanks on a quiet night, when there is next to no light, at 130%.
- At Kp 1 the fitted oval ends at 61.8 degrees, where NOAA says 64. In every group of Kp the fitted value is below NOAA's mean, by 8 to 16%.
- On eleven of NOAA's maps from the morning of 24 December 2026, the northern aurora held 13 to 99 GW. The Kp model gave 21 to 52 GW for the same hours. Kp is a three-hour figure and misses single bursts and lulls.
- A reviewer's timing in Edge found one frame of 131 to 204 ms in every run. The project's own runs did not show it: the longest was 38 ms.

## When it says "look"

The rule has two parts. The glow must be as bright as 1 kR, class I on the usual scale, which the [WMO](https://cloudatlas.wmo.int/en/polar-aurora-brightness.html) calls "barely visible". And it must be that bright over 40% of the sky, because NOAA's value is an average over about a hundred kilometres, and an average that covers little sky is often dark there at the moment you look. The air has already taken its share of the light, so nothing more is asked near the horizon.

The 40% has no source of its own. It is the number that makes this model agree with NOAA's line both under the oval and far from it. An arc of 9 kR low in the north, as in Stockholm at Kp 5, could well be seen from a dark place with a free horizon. This page then says "it may show faintly", because NOAA's line says no.

The chance is given in four words: good (from 0.6), fair (from 0.3), slim (from 0.05) and hardly any. The headline says "look" only when it is fair or good. When it is slim or there is hardly any, the headline names what stands in the way (cloud, moonlight or faint light) and the best hours follow in the text.

When tonight has nothing to show (cloud or moonlight hides it, it is too faint or too far away, or it does not get dark), a line under the answer leads to the recorded storm of 20 January 2026 as it stood over the same place. It is left out where that storm could not have been seen by eye. While that night is on show, the same line reads "Back to tonight" and leads back. The page names the night by the local date on which it began there, so the same storm is called 19 January in Alaska and 21 January in New Zealand.

The clock button lists that storm and one more night, 24 December 2026 (Kp 5.7), which this project recorded itself: 17 of NOAA's maps, about half an hour apart, for 14:03 to 22:04 UTC. Between them the page eases from one map to the next. Up to an hour outside them it keeps the nearest map, then passes over to a model from the measured Kp within the second hour. The words beside the date on the timeline say which it is: "NOAA's map" or "modelled from the measured Kp". On the timeline of a past night, green light comes from NOAA's maps, and greyish light, just as bright, from the model.

The sentence gives a height and a direction when the light is a band or a glow in one part of the sky, and they are those of its brightest part. The display fills the sky when that part stands 60 degrees up or more, or when the light straight up is at least a third as bright as it. The page then says overhead and gives no height. An even layer always looks brightest 10 to 15 degrees up, because that is where one looks through most of it.

How these limits compare with NOAA's own rule at 26 places, with SpaceWeatherLive's list and with the Finnish Meteorological Institute's counts is in [docs/calibration.md](docs/calibration.md), with both tables. In short: at all 26 places the Kp from which the page first says "look" is within 1.7 of NOAA's view line (the test fails at 1.85), and the worst miss is in Umeå. The weakest point is the count of nights on the place pages: in the far north it comes out up to 49 points higher than the Finnish Meteorological Institute's, and those pages say so.

Below the limit the page still says "it may show faintly" while its own chance is 0.15 or more, because the Kp forecast can be off by as much.

Places well inside the oval, such as Longyearbyen, Ilulissat and Inuvik, get no limit. Kp says little there, and the page says that instead of guessing.

## Commands

| | |
| --- | --- |
| `npm test` | type check and unit tests, on recorded NOAA files |
| `npm run build` | the site in `dist/`, with 450 pages: 380 places in English, 67 of them in Swedish too, two lists and the front page. Places whose text would be the same as another's are left out |
| `npm run smoke` | after a build: opens it on recorded data, checks every link and takes pictures (needs Edge or Chrome). `npm run smoke -- /aurorahere/` does the same with the site under a folder, and `npm run smoke -- firefox` or `webkit` in Playwright's browsers |
| `node pipeline/record.mjs 24` | record NOAA's live files for 24 hours |
| `uv run pipeline/stars.py` | rebuild one dataset. Also `land.py`, `places.py`. `archive.py` and then `fit_oval.py` rebuild the oval model |
| `uv run pipeline/replay.py` | rebuild every past night in `public/data/replay/`: the storm of 20 January from the Internet Archive and GFZ, and each night in `fixtures/nights/` from the files there. With a date, `replay.py 2026-12-24`, it first copies that night out of `fixtures/recorded/`: a map every half hour, from the longest stretch without a hole |
| `node pipeline/nights.ts` | nights in a hundred for the place pages, from GFZ's Kp record. Takes about five minutes. The Kp record is in `fixtures/`. `pipeline/choose.ts` picks the places |

`src/config.ts` holds the site address (`siteUrl`), a support link (`supportUrl`) and links for guided trips by country (`tours`). They are empty now, and nothing is shown for an empty one. It also holds `structure`, which draws the folds and rays, and the addresses that the cloud forecast (`weatherUrl`) and NOAA's files (`noaaUrl`) are fetched from. Both addresses must stay filled in. `NEEDS.md` lists what a full version would take.

## Putting it online

Set `siteUrl` in `src/config.ts` first, folder included, such as `https://example.github.io/aurorahere`. It gives search engines the right address for each page and adds a sitemap. Until it is set, links shared in chats and on social media have no picture. Search engines only look for `robots.txt` at the root of a domain, so in a folder the sitemap has to be handed to them by hand.

Any static host works: build, and serve `dist/`. All links are relative, so it can sit at the root of a domain or in a folder.

For GitHub Pages, after pushing:

1. In the repository's Settings, under Pages, set Source to "GitHub Actions".
2. Under Actions, choose Pages and press "Run workflow".

Nothing is published until you do that, and a later push does not publish by itself.

GitHub's terms do not allow Pages for a site that is mainly a shop or a paid service. Donation links are allowed.

The cloud forecast comes from MET Norway, straight from each visitor's browser. [Their terms](https://api.met.no/doc/TermsOfService) must be "read, understood and accepted by a human in authority" before the service is used, so read them yourself first. They accept direct requests from a site with little traffic, but recommend a proxy there too, because MET Norway stores each visitor's IP address together with the place. Their FAQ allows commercial use and moderate traffic without one. A busier site must send all requests through a caching proxy of its own, whose address goes in `weatherUrl`, and stay under 20 requests a second in total. They want credit, which the info panel gives. No proxy is included. Without one the cloud forecast works until MET Norway slows the site down. After that the page says there is no cloud forecast, and the rest works as before.

## Known flaws

- The single curtains and rays are drawn to show how aurora usually gathers. How bright it is and above which places comes from NOAA's model, but where each curtain stands is not known. The page says so in the sky. Sudden bursts are not in the data.
- The height of the light, about 90 to 330 km in the drawing and 102 to 215 km in the answer, is a typical profile, not measured that night. The strength of the red light at the top is an assumption.
- It takes your horizon as flat and your sky as dark. Hills and street lights are not known.
- Cloud is one number for the whole sky.
- Near the horizon the lower edges of the curtains still gather into soft level bands in a strong storm.
- Honningsvåg and other places at the far edge of the oval get their first "look" at about Kp 1.5, where NOAA's rule says 0.
- The stars stop at magnitude 5.0, 1,574 of them (`uv run pipeline/stars.py`). A dark sky shows several times as many.
- The Milky Way is a plain band, and the Moon is drawn at twice its size.
- The chance assumes that a Kp forecast is off by about one step. That figure is an assumption, and the chance has not been tested against sightings. That is why it is given in words.
- How much moonlight raises the limit is an assumption too.
- Magnetic latitude comes from a centred dipole with a correction from the fit. It can be a degree or two off.
- NOAA's grid stops at 100, so the very strongest storms look flatter than they are.
- The storm of 20 January has one real map. The rest of that night is modelled from the Kp that was measured. The night of 24 December has real maps for eight hours, and the rest of it is modelled in the same way. In Alaska and Greenland the answer for that night rests mostly on the modelled hours.
- Text and controls keep their size on a 4K screen at normal density, and look small there.
- `pipeline/stars.py` has not been run in its final form against Wikidata's live service, which was in an outage. The star file comes from an earlier, shorter query.

## Credits

Aurora, solar wind and Kp: NOAA Space Weather Prediction Center. Cloud: MET Norway, CC BY 4.0. Past Kp: GFZ Helmholtz Centre for Geosciences, CC BY 4.0. Places: GeoNames, CC BY 4.0. Coastlines: Natural Earth. Stars: Wikidata. Magnetic pole: IGRF-14, IAGA, CC BY 4.0. Compared with: Finnish Meteorological Institute, SpaceWeatherLive. Details in [DATA-LICENSES.md](DATA-LICENSES.md). Not made or endorsed by any of them.

Built unattended by AI agents (Claude) in December 2026.

MIT licence for the code.
