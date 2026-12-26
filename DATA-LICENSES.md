# Data licences

The code is MIT. The data below keeps its own terms. All of it allows commercial use. Checked at the sources on 24 December 2026, and the credits asked for once more on 25 December.

| Data | Used for | Licence | Asks for |
| --- | --- | --- | --- |
| [NOAA Space Weather Prediction Center](https://services.swpc.noaa.gov/): OVATION grid, solar wind, Kp and Kp forecast | Live, in the browser. Copies in `fixtures/noaa/`, `fixtures/nights/` (17 maps and the Kp file of 24 December 2026, saved by `pipeline/record.mjs`, unchanged) and `public/data/replay/` (packed as pictures). One more file in `fixtures/noaa/`, the hemispheric power that NOAA states (`hemi-power.txt.gz`), is only for the tests | Public domain ([notice](https://www.weather.gov/disclaimer)) | Do not claim it as your own, imply that NOAA endorses you, or present changed data as official |
| [MET Norway Locationforecast 2.0](https://api.met.no/) | Live cloud forecast. One copy in `fixtures/` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with [terms of service](https://api.met.no/doc/TermsOfService) | Credit to "MET Norway, as the source of data", and a link if possible. A caching proxy when there is real traffic. Do not look like Yr, NRK or MET Norway |
| [GFZ Kp index](https://kp.gfz.de/) (Matzka and others, 2021, [doi:10.5880/Kp.0001](https://doi.org/10.5880/Kp.0001)) | Fitting the oval model, the storm replay, and the nights in a hundred on the place pages (record 1996 to 2025, packed in `fixtures/`, otherwise unchanged) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Credit, and in the header of the data file: "PLEASE CITE: Matzka, J., Stolle, C., Yamazaki, Y., Bronkalla, O. and Morschhauser, A., 2021. The geomagnetic Kp index and derived indices of geomagnetic activity. Space Weather, https://doi.org/10.1029/2020SW002641" |
| [GeoNames](https://www.geonames.org/) | `public/data/places.json`, `lights.bin`: a selection, with positions rounded to a hundredth of a degree. City files, six country files for small places, and region names. Göteborg, Saariselkä and "Oban, Stewart Island" are named in `pipeline/places.py`, not by GeoNames | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Credit |
| [IGRF-14](https://doi.org/10.5281/zenodo.14012302), IAGA | The magnetic pole, from its first three coefficients | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Credit. The record asks to be cited as "International Association of Geomagnetism and Aeronomy. (2024). IGRF-14. Zenodo. https://doi.org/10.5281/zenodo.14012302", and with it "Beggan et al. International geomagnetic reference field: the fourteenth generation. Earth Planets Space 78, 127 (2026)" |
| [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) | `coast.bin`, `land.png` | Public domain | Nothing |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | `stars.bin` | CC0 | Nothing |
| [Internet Archive](https://web.archive.org/) | Where NOAA's old files were found | NOAA's files stay public domain | Nothing |
| [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) | Reference values for the tests | Public, no restriction stated | Nothing |
| [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) | The typeface | SIL Open Font License 1.1 | Keep the licence with the font. It is in `public/assets/schibsted-grotesk-LICENSE.txt`, copied from the font package, and the build puts it beside the font files in `dist/assets/` |

The [Finnish Meteorological Institute](https://en.ilmatieteenlaitos.fi/auroras-in-finland) and [SpaceWeatherLive](https://www.spaceweatherlive.com/en/help/the-kp-index.html) are only compared with, in `docs/calibration.md`, the README and `tests/calibration.test.ts`. A few single figures are quoted, with credit. No file of theirs is included.

`public/icon.svg` was drawn for this project and is MIT, like the code. `public/og.jpg`, `docs/flight.webp` and `docs/kiruna.jpg` are pictures of this page, so what they show comes from the data and the typeface above.

## The cloud forecast on a public site

The cloud forecast comes from MET Norway, straight from each visitor's browser. [Their terms](https://api.met.no/doc/TermsOfService) must be "read, understood and accepted by a human in authority" before the service is used, so read them yourself first. They accept direct requests from a site with little traffic, but recommend a proxy there too, because MET Norway stores each visitor's IP address together with the place. Their FAQ allows commercial use and moderate traffic without one. A busier site must send all requests through a caching proxy of its own, whose address goes in `weatherUrl`, and stay under 20 requests a second in total. They want credit, which the info panel gives. No proxy is included. Without one the cloud forecast works until MET Norway slows the site down. After that the page says there is no cloud forecast, and the rest works as before.

## What was left out, and why

- **Yale Bright Star Catalogue.** It is often called public domain. [HEASARC](https://heasarc.gsfc.nasa.gov/W3Browse/catalog/bsc5p.html), which hosts it, says it cannot clear commercial use and that Yale may still hold the copyright.
- **Gaia.** [CC BY-NC 3.0 IGO](https://www.cosmos.esa.int/web/gaia-users/license), so not for commercial use.
- **Open-Meteo.** Its [free tier](https://open-meteo.com/en/terms) counts any site with advertising or subscriptions as commercial and forbids it. MET Norway has no such rule, so it is the default. The provider is one small object in `src/data.ts`.
