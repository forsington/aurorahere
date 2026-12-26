<h1 align="center">Aurora Here</h1>

<p align="center"><img src="docs/kiruna.jpg" alt="The sky over Kiruna at 19:30 on 24 December 2026, drawn from the maps NOAA published that evening" width="840"></p>

<p align="center">
See how tonight's aurora should look from where you stand.
<br><a href="https://aurora.f0.rs/"><b>aurora.f0.rs</b></a>
</p>

The sky is drawn from NOAA's live map of the aurora. For every direction in your sky, the line of sight is followed through the glowing layer, about 90 to 330 km up. The Sun, the Moon and its phase, and the cloud forecast all count towards whether you can see it. The eye and the camera are shown apart, because a faint aurora looks grey to the eye and green to a phone. The nights ahead are drawn from NOAA's Kp forecast.

The single curtains and rays are drawn to show how aurora usually gathers. How bright it is and above which places comes from NOAA's model, but where each curtain stands is not known.

<p align="center"><img src="docs/flight.webp" alt="Falling from orbit through the aurora to the sky over Stockholm in the storm of 20 January 2026" width="640"></p>

### Run it locally

```sh
npm install && npm run dev   # then open http://localhost:5313
```

Tested with [Node.js](https://nodejs.org/) 24. For Swedish, open http://localhost:5313/?lang=sv. `npm test` runs the type check and the unit tests, on recorded NOAA files.

### Documentation

- [Method](docs/method.md): how the sky is drawn, and when the headline says "look"
- [How it answers](docs/how-it-answers.md): the rules for the answer in words, and for the past nights
- [Calibration](docs/calibration.md): the limits against NOAA's view line and sightings in Finland
- [Checks](docs/checks.md): what was measured, and how it came out
- [Flaws](docs/flaws.md): what is assumed, simplified or untested
- [Build and hosting](docs/build.md): the commands, the settings and MET Norway's terms
- [Rebuilding the data](docs/data.md)
- [Data licences](DATA-LICENSES.md): each source, its terms and what was left out
- [What a full version would take](NEEDS.md)

### Credits

Aurora, solar wind and Kp: NOAA Space Weather Prediction Center. Cloud: MET Norway, CC BY 4.0. Past Kp: GFZ Helmholtz Centre for Geosciences, CC BY 4.0. Places: GeoNames, CC BY 4.0. Coastlines: Natural Earth. Stars: Wikidata. Magnetic pole: IGRF-14, IAGA, CC BY 4.0. Compared with: Finnish Meteorological Institute, SpaceWeatherLive. Details in [DATA-LICENSES.md](DATA-LICENSES.md). Not made or endorsed by any of them.

Built unattended by AI agents (Claude) in December 2026.

### Licence

- The code: [MIT](LICENSE)
- The data: each source keeps its own terms, and all of it allows commercial use. See [DATA-LICENSES.md](DATA-LICENSES.md).
