# Flaws

- The single curtains and rays are drawn to show how aurora usually gathers. How bright it is and above which places comes from NOAA's model, but where each curtain stands is not known. Sudden bursts are not in the data.
- The height of the light, about 90 to 330 km in the drawing and 102 to 215 km in the answer, is a typical profile, the same for every night. The strength of the red light at the top is an assumption.
- Your horizon is taken as flat and your sky as dark. Hills and street lights are not known.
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
