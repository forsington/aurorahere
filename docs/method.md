# Method

The sky is drawn from NOAA's live map of the aurora.

For every direction in your sky, the line of sight is followed through the glowing layer, about 90 to 330 km up. From each point on it the magnetic field line leads down to a value on NOAA's map. Added together, with the air in between, these values give the brightness of that part of the sky.

NOAA's value is an average over about a hundred kilometres, and real aurora gathers in folded sheets and rays. So the light is shared out as one plain arc on a quiet night, rayed arcs when it is active and many folds in a storm. The sheets run along magnetic latitude and the rays along the field, which is why they meet above you when it is overhead. This is meant to move light about. A switch in the info panel shows the plain average.

The Sun, the Moon and its phase, and the cloud forecast all count towards whether you can see it. The eye and the camera are shown apart, because a faint aurora looks grey to the eye and green to a phone.

The nights ahead are drawn from NOAA's Kp forecast. The oval for a given Kp comes from a model fitted to 135 of NOAA's maps, kept by the Internet Archive since 2020.

The answer in words, with its height and direction, and the numbers on the place pages come from a simpler calculation of the same light. The drawing is checked against it. The rules for it, and for the past nights, are in [docs/how-it-answers.md](how-it-answers.md).

## Limits

The headline says "look" when the glow is as bright as 1 kR over 40% of the sky and the chance is fair or good. 1 kR is class I on the usual scale, which the [WMO](https://cloudatlas.wmo.int/en/polar-aurora-brightness.html) calls "barely visible". The 40% is there because NOAA's value is an average over about a hundred kilometres, and an average that covers little sky is often dark there at the moment you look. The air has already taken its share of the light, so nothing more is asked near the horizon.

The 40% has no source of its own. It is chosen so that the model agrees with NOAA's line for how far away aurora can be seen. It can be too strict. A bright arc low in the north, as in Stockholm at Kp 5, could well be seen from a dark place with a free horizon, where the headline is "It may show faintly tonight."

The chance is given in words: good, fair, slim or hardly any. When it is slim or there is hardly any, the headline names what stands in the way.

How these limits compare with NOAA's own rule at 26 places, with SpaceWeatherLive's list and with the Finnish Meteorological Institute's counts is in [docs/calibration.md](calibration.md). At all 26 places the Kp of the first "look" is within 1.7 of NOAA's view line, and the worst miss is in Umeå. The weakest point is the count of nights on the place pages: in the far north it comes out up to 49 points higher than the Finnish Meteorological Institute's.

Places well inside the oval, such as Longyearbyen, Ilulissat and Inuvik, get no limit, because Kp says little there.

On a night with nothing to see, a line under the answer leads to the storm of 20 January 2026 over the same place, if it could have been seen there by eye. The clock button lists that storm and the night of 24 December 2026, recorded live from NOAA. Where NOAA's maps are missing, a past night is modelled from the measured Kp, and that light is greyish on the timeline.
