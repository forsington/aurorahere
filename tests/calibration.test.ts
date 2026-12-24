// The verdict must not be more generous than what is known about sightings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { frameAt, azEl } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { KpOval } from '../src/core/oval.ts';
import { DARK, noaaViewLine, survey } from '../src/core/sky.ts';
import { byEye, outcomeOf } from '../src/core/outlook.ts';

// The last column is the Kp at which SpaceWeatherLive lists the city (fetched 24 December 2026):
// "a reasonable chance to see auroras" with a clear view to the horizon and a dark sky.
export const REFERENCES: [string, number, number, number | null][] = [
  ['Tromsø', 69.65, 18.96, 0], ['Fairbanks', 64.84, -147.72, 1], ['Umeå', 63.83, 20.26, 2], ['Anchorage', 61.22, -149.9, 2],
  ['Stockholm', 59.33, 18.07, 4], ['Oslo', 59.91, 10.75, 4], ['Helsinki', 60.17, 24.94, 4], ['Göteborg', 57.71, 11.97, 5],
  ['Edinburgh', 55.95, -3.2, 5], ['Copenhagen', 55.68, 12.57, null], ['Hamburg', 53.55, 10, 6], ['London', 51.51, -0.13, 7],
  ['Winnipeg', 49.9, -97.1, 2], ['Calgary', 51.05, -114.09, 3], ['Minneapolis', 44.98, -93.27, 4], ['Seattle', 47.6, -122.3, 5], ['Chicago', 41.88, -87.6, 5],
  ['Invercargill', -46.41, 168.35, 4], ['Hobart', -42.88, 147.33, 4], ['Queenstown', -45.03, 168.66, null],
];

/** The lowest Kp, in halves, at which each rule first says yes on a dark, moonless night. */
export function firstKp(lat: number, lon: number) {
  const f = frameAt(lat, lon);
  let eye: number | null = null, camera: number | null = null, noaa: number | null = null;
  for (let kp = 0; kp <= 9; kp += 0.5) {
    for (let h = 0; h < 24; h++) {
      const sun = lights(Date.UTC(2027, 2, 20, h)).sun, down = azEl(f, sun).el;
      if (down > -12) continue;
      const oval = new KpOval(kp, sun), column = new Float32Array(15), look = survey(oval, f, DARK, column);
      const o = outcomeOf(look, DARK, down, column[14]), line = noaaViewLine(oval, lon, lat > 0);
      if (o === 'camera' || byEye({ outcome: o })) camera ??= kp;
      if (byEye({ outcome: o })) eye ??= kp;
      if (line !== null && Math.abs(line) <= Math.abs(lat)) noaa ??= kp;
    }
  }
  return { eye, camera, noaa };
}

test('the first "look" comes no more than 1.5 Kp below NOAA\'s view line, at every reference place', () => {
  for (const [name, lat, lon, city] of REFERENCES) {
    const k = firstKp(lat, lon);
    if (process.env.TABLE) console.log(`| ${name} | ${k.camera} | ${k.eye} | ${k.noaa} | ${city ?? ''} |`);
    assert.ok(k.eye! >= k.noaa! - 1.5, `${name}: by eye from Kp ${k.eye}, NOAA's rule from ${k.noaa}`);
    if (city !== null) assert.ok(k.eye! >= city, `${name}: by eye from Kp ${k.eye}, listed at ${city}`);
    assert.ok(k.eye! <= k.noaa! + 2.5, `${name}: and it is not so strict that it never speaks`);
  }
});
