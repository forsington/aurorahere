# Data licences

The code is MIT. The data below keeps its own terms. All of it allows commercial use. Checked at the sources on 24 December 2026.

| Data | Used for | Licence | Asks for |
| --- | --- | --- | --- |
| [NOAA Space Weather Prediction Center](https://services.swpc.noaa.gov/): OVATION grid, solar wind, Kp and Kp forecast | Live, in the browser. Copies in `fixtures/` and `public/data/replay/` | Public domain ([notice](https://www.weather.gov/disclaimer)) | Do not claim it as your own, imply that NOAA endorses you, or present changed data as official |
| [MET Norway Locationforecast 2.0](https://api.met.no/) | Live cloud forecast. One copy in `fixtures/` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with [terms of service](https://api.met.no/doc/TermsOfService) | Credit. A caching proxy when there is real traffic. Do not look like Yr, NRK or MET Norway |
| [GFZ Kp index](https://kp.gfz.de/) (Matzka and others, 2021, [doi:10.5880/Kp.0001](https://doi.org/10.5880/Kp.0001)) | Fitting the oval model, and the storm replay | CC BY 4.0 | Credit |
| [GeoNames](https://www.geonames.org/) | `public/data/places.json`, `lights.bin` | CC BY 4.0 | Credit |
| [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) | `coast.bin`, `land.png` | Public domain | Nothing |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | `stars.bin` | CC0 | Nothing |
| [Internet Archive](https://web.archive.org/) | Where NOAA's old files were found | NOAA's files stay public domain | Nothing |
| [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) | Reference values for the tests | Public, no restriction stated | Nothing |
| [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) | The typeface | SIL Open Font License 1.1 | Keep the licence with the font |

## What was left out, and why

- **Yale Bright Star Catalogue.** It is often called public domain. [HEASARC](https://heasarc.gsfc.nasa.gov/W3Browse/catalog/bsc5p.html), which hosts it, says it cannot clear commercial use and that Yale may still hold the copyright.
- **Gaia.** [CC BY-NC 3.0 IGO](https://www.cosmos.esa.int/web/gaia-users/license), so not for commercial use.
- **Open-Meteo.** Its [free tier](https://open-meteo.com/en/terms) counts any site with advertising or subscriptions as commercial and forbids it. MET Norway has no such rule, so it is the default. The provider is one small object in `src/data.ts`.
