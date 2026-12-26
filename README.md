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

The answer in words, with its height and direction, and the numbers on the place pages come from a simpler calculation of the same light. The drawing is checked against it. The rules for it, and for the past nights, are in [docs/how-it-answers.md](docs/how-it-answers.md).

NOAA's value is an average over about a hundred kilometres, and real aurora gathers in folded sheets and rays. So the light is shared out that way: one plain arc on a quiet night, rayed arcs when it is active, many folds in a storm. The sheets run along magnetic latitude and the rays along the field, which is why they meet above you when it is overhead. This is meant only to move the light about, and a switch in the info panel shows the plain average instead.

The globe and the sky are the same scene: choosing a place moves the camera down through the layer to the ground.

Whether you can see it depends on what it competes with, so the Sun, the Moon and its phase, and the cloud forecast all count. The eye and the camera are shown apart, because a faint aurora looks grey to the eye and green to a phone.

For the nights ahead there is no map, only NOAA's Kp forecast. The oval for a given Kp comes from a model fitted to 135 of NOAA's own maps, kept by the Internet Archive since 2020.

The info button says what is measured, what is modelled and what is forecast.

## How well it holds up

The Sun and Moon agree with JPL's to within 0.02 degrees. The northern aurora, added up, comes within 1 GW of the 79 that NOAA states for the map tested. The edge of the oval lies within about a degree of NOAA's rule of thumb at Kp 3 to 9, but at Kp 1 it reaches about two degrees too far towards the equator. The light in the fitted oval is 8 to 16% below the mean of NOAA's maps. Kp is a three-hour figure and misses single bursts and lulls.

All checks, also those that came out worse, are in [docs/checks.md](docs/checks.md).

## When it says "look"

The rule has two parts. The glow must be as bright as 1 kR, class I on the usual scale, which the [WMO](https://cloudatlas.wmo.int/en/polar-aurora-brightness.html) calls "barely visible". And it must be that bright over 40% of the sky, because NOAA's value is an average over about a hundred kilometres, and an average that covers little sky is often dark there at the moment you look. The air has already taken its share of the light, so nothing more is asked near the horizon.

The 40% is our own number, chosen so that the model agrees with NOAA's line for how far away aurora can be seen. It can be too strict: a bright arc low in the north, as in Stockholm at Kp 5, could well be seen from a dark place with a free horizon, and the page then says only that it may show faintly.

The chance is given in words: good, fair, slim or hardly any. The headline says "look" only when it is fair or good. When it is slim or there is hardly any, the headline names what stands in the way.

How these limits compare with NOAA's own rule at 26 places, with SpaceWeatherLive's list and with the Finnish Meteorological Institute's counts is in [docs/calibration.md](docs/calibration.md). In short: at all 26 places the Kp from which the page first says "look" is within 1.7 of NOAA's view line, and the worst miss is in Umeå. The weakest point is the count of nights on the place pages: in the far north it comes out up to 49 points higher than the Finnish Meteorological Institute's, and those pages say so.

Places well inside the oval, such as Longyearbyen, Ilulissat and Inuvik, get no limit. Kp says little there, and the page says that instead of guessing.

On a night with nothing to see, a line under the answer leads to the storm of 20 January 2026 over the same place, if it could have been seen there by eye. The clock button lists that storm and the night of 24 December 2026, recorded by this project from NOAA's maps. Where NOAA's maps are missing, a past night is modelled from the measured Kp, and the timeline draws that light greyish.

## Commands

| | |
| --- | --- |
| `npm test` | type check and unit tests, on recorded NOAA files |
| `npm run build` | the site in `dist/`, with 450 pages: 380 places in English, 67 of them in Swedish too, two lists and the front page. Places whose text would be the same as another's are left out |
| `npm run smoke` | after a build: opens it on recorded data, checks every link and takes pictures (needs Edge or Chrome). Other ways to run it are in [docs/checks.md](docs/checks.md) |
| `uv run pipeline/land.py` and others | rebuild the data, or record a night: [docs/data.md](docs/data.md) |

`src/config.ts` holds the site address (`siteUrl`), a support link (`supportUrl`) and links for guided trips by country (`tours`). They are empty now, and nothing is shown for an empty one. It also holds `structure`, which draws the folds and rays, and the addresses that the cloud forecast (`weatherUrl`) and NOAA's files (`noaaUrl`) are fetched from. Both addresses must stay filled in. `NEEDS.md` lists what a full version would take.

## Putting it online

Set `siteUrl` in `src/config.ts` first, folder included, such as `https://example.github.io/aurorahere`. It gives search engines the right address for each page and adds a sitemap. Until it is set, links shared in chats and on social media have no picture. Search engines only look for `robots.txt` at the root of a domain, so in a folder the sitemap has to be handed to them by hand.

Any static host works: build, and serve `dist/`. All links are relative, so it can sit at the root of a domain or in a folder.

For GitHub Pages, after pushing:

1. In the repository's Settings, under Pages, set Source to "GitHub Actions".
2. Under Actions, choose Pages and press "Run workflow".

Nothing is published until you do that, and a later push does not publish by itself.

GitHub's terms do not allow Pages for a site that is mainly a shop or a paid service. Donation links are allowed.

The cloud forecast comes from MET Norway, straight from each visitor's browser, so MET Norway stores the visitor's IP address together with the place. [Their terms](https://api.met.no/doc/TermsOfService) must be accepted by a person before the service is used, so read them first. A site with little traffic may do as this one does, though they recommend a proxy there too. A busier one must have a caching proxy of its own, which is not included. The details are in [DATA-LICENSES.md](DATA-LICENSES.md#the-cloud-forecast-on-a-public-site).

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

## Credits

Aurora, solar wind and Kp: NOAA Space Weather Prediction Center. Cloud: MET Norway, CC BY 4.0. Past Kp: GFZ Helmholtz Centre for Geosciences, CC BY 4.0. Places: GeoNames, CC BY 4.0. Coastlines: Natural Earth. Stars: Wikidata. Magnetic pole: IGRF-14, IAGA, CC BY 4.0. Compared with: Finnish Meteorological Institute, SpaceWeatherLive. Details in [DATA-LICENSES.md](DATA-LICENSES.md). Not made or endorsed by any of them.

Built unattended by AI agents (Claude) in December 2026.

MIT licence for the code.
