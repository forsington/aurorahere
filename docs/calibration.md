# How the answer was calibrated

The rule for when the page says "look" is in the [README](../README.md#when-it-says-look). This page holds what it was tested against.

## The 40%

The light must be as bright as 1 kR over 40% of the sky.

The 40% has no source of its own. It is the number that makes this model agree with NOAA's line both under the oval and far from it. An arc of 9 kR low in the north, as in Stockholm at Kp 5, could well be seen from a dark place with a free horizon. This page then says "it may show faintly", because NOAA's line says no.

## Against NOAA's view line

The Kp from which each place first gets an answer, on a dark night without a Moon (`TABLE=1 node --test tests/calibration.test.ts`):

| Place | A camera may catch it | Look, by eye | NOAA's view line | Off by | SpaceWeatherLive |
| --- | --- | --- | --- | --- | --- |
| Kilpisjärvi | 0.0 | 0.4 | 0.0 | +0.4 | not listed |
| Tromsø | 0.0 | 0.6 | 0.0 | +0.6 | 0 |
| Kiruna | 0.0 | 0.2 | 0.0 | +0.2 | not listed |
| Rovaniemi | 0.0 | 0.6 | 0.0 | +0.6 | not listed |
| Reykjavik | 0.0 | 0.7 | 0.0 | +0.7 | 0 |
| Yellowknife | 0.0 | 1.0 | 0.0 | +1.0 | not listed |
| Churchill | 0.0 | 0.3 | 0.0 | +0.3 | not listed |
| Fairbanks | 0.0 | 0.2 | 0.0 | +0.2 | 1 |
| Umeå | 0.0 | 2.4 | 0.7 | +1.7 | 2 |
| Anchorage | 0.0 | 2.4 | 2.9 | -0.5 | 2 |
| Stockholm | 1.1 | 5.2 | 6.5 | -1.3 | 4 |
| Oslo | 0.7 | 4.8 | 6.1 | -1.4 | 4 |
| Helsinki | 0.8 | 4.8 | 6.2 | -1.3 | 4 |
| Göteborg | 2.0 | 6.0 | 6.6 | -0.6 | 5 |
| Edinburgh | 2.8 | 6.6 | 6.8 | -0.2 | 5 |
| Copenhagen | 3.3 | 7.1 | 7.0 | +0.1 | not listed |
| Hamburg | 4.4 | 8.2 | 7.6 | +0.6 | 6 |
| London | 5.3 | 8.8 | 8.1 | +0.8 | 7 |
| Winnipeg | 0.7 | 4.7 | 6.2 | -1.5 | 2 |
| Calgary | 1.0 | 4.9 | 6.5 | -1.6 | 3 |
| Minneapolis | 3.6 | 7.3 | 7.1 | +0.1 | 4 |
| Seattle | 3.7 | 7.4 | 7.2 | +0.2 | 5 |
| Chicago | 5.2 | 8.7 | 8.0 | +0.7 | 5 |
| Invercargill | 3.0 | 6.7 | 6.9 | -0.2 | 4 |
| Hobart | 2.9 | 6.7 | 6.9 | -0.3 | 4 |
| Queenstown | 3.7 | 7.4 | 7.3 | +0.2 | not listed |

"Off by" is taken before rounding, in steps of 0.05, so it can differ by 0.1 from what the two rounded columns beside it give.

NOAA's view line is equation 2 of [Case and others, 2016](https://doi.org/10.1002/2015SW001320), laid on the same fitted oval, with its peak looked for every tenth of a degree. The worst miss is 1.7, in Umeå, where NOAA's rule is unsteady: with whole degrees it says 2.5, with half degrees 0. The test fails at 1.85 either way, and that bound rests on the unsteady 0.7 in Umeå. The aim was 1.5, and that cannot be had with room to spare: Winnipeg at Kp 4.7 has more light at every height than Umeå at Kp 2, yet NOAA's rule starts at 6.2 in the one and 0.7 in the other. With this oval and NOAA's rule taken in tenths of a degree, any rule that goes by brightness misses one of them by about 1.45 or more. With whole degrees that argument falls.

The same command counts the places chosen for pages, outside the oval. Between 57 and 63 degrees north, all 94 in Sweden, Norway and Finland get their "look" at a lower Kp than NOAA's line. So do 35 of 51 in Canada, by up to 1.75. In the United States 13 of 44 come lower and 24 higher, in Denmark 2 of 8 lower and 5 higher, and from 63 degrees north in the Nordic three 2 of 56 lower and 54 higher.

[SpaceWeatherLive's list](https://www.spaceweatherlive.com/en/help/the-kp-index.html) gives the Kp for a reasonable chance with a clear view to the horizon. It is more generous than this page nearly everywhere, by up to 3.7 in Chicago, and does not say how it was made.

## Against sightings in Finland

The [Finnish Meteorological Institute](https://en.ilmatieteenlaitos.fi/auroras-in-finland) says on how many dark, clear nights aurora is seen. Beside it, how often Kp was high enough by this model from 1996 to 2025 (`node pipeline/nights.ts finland`):

| Place | Nights seen, by FMI | By eye from Kp | Nights with an hour of enough Kp | Dark hours with enough Kp |
| --- | --- | --- | --- | --- |
| Kilpisjärvi | 75% | 0.5 | 89% | 44% |
| Levi | 50% | 0.5 | 90% | 44% |
| Saariselkä | 50% | 0.5 | 92% | 45% |
| Kuusamo | 25% | 1 | 74% | 32% |
| Oulu | 25% | 2 | 59% | 23% |
| Helsinki | once a month, 3% | 5 | 4% | 1% |
| Turku | once a month, 3% | 5 | 6% | 2% |

This is the weakest point. The nights come out up to 49 points too many, most of all in Kuusamo. The test fails at 55. One hour of enough Kp does not make a night when people see it. The pages of these places give both numbers, except for Kuusamo, which has no page, and the pages of other places in the north say that the count runs high.
