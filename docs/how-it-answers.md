# How it answers

The short version is in the [README](../README.md#how-it-works).

## The light

The answer is worked out more simply, in `src/core/sky.ts`. There the light lies in seven thin shells from 102 to 215 km, and NOAA's value is read straight below each point, without the field line. The headline, the chance, the height and direction in the sentence, and the numbers on the place pages come from this. It is also the reference that the drawing is checked against below.

That check, and the others, are in [checks.md](checks.md).

On the sheets and rays in the drawing: `npm run smoke` checks that this only moves the light about. The plain average is a switch in the info panel, and `structure` in `src/config.ts`.

## The chance

The chance is given in four words: good (from 0.6), fair (from 0.3), slim (from 0.05) and hardly any. The headline says "look" only when it is fair or good. When it is slim or there is hardly any, the headline names what stands in the way (cloud, moonlight or faint light) and the best hours follow in the text.

Below the limit the page still says "it may show faintly" while its own chance is 0.15 or more, because the Kp forecast can be off by as much.

## Height and direction

The sentence gives a height and a direction when the light is a band or a glow in one part of the sky, and they are those of its brightest part. The display fills the sky when that part stands 60 degrees up or more, or when the light straight up is at least a third as bright as it. The page then says overhead and gives no height. An even layer always looks brightest 10 to 15 degrees up, because that is where one looks through most of it.

## Past nights

When tonight has nothing to show (cloud or moonlight hides it, it is too faint or too far away, or it does not get dark), a line under the answer leads to the recorded storm of 20 January 2026 as it stood over the same place. It is left out where that storm could not have been seen by eye. While that night is on show, the same line reads "Back to tonight" and leads back. The page names the night by the local date on which it began there, so the same storm is called 19 January in Alaska and 21 January in New Zealand.

The clock button lists that storm and one more night, 24 December 2026 (Kp 5.7), which this project recorded itself: 17 of NOAA's maps, about half an hour apart, for 14:03 to 22:04 UTC. Between them the page eases from one map to the next. Up to an hour outside them it keeps the nearest map, then passes over to a model from the measured Kp within the second hour. The words beside the date on the timeline say which it is: "NOAA's map" or "modelled from the measured Kp". On the timeline of a past night, green light comes from NOAA's maps, and greyish light, just as bright, from the model.
