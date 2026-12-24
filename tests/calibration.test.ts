// The verdict must be neither more generous nor stricter than what is known about sightings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { frameAt, azEl } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { KpOval, insideOval } from '../src/core/oval.ts';
import { DARK, ELEVATIONS, noaaViewLine, skyglow, survey } from '../src/core/sky.ts';
import { HOUR, answer, byEye, outcomeOf, outlook } from '../src/core/outlook.ts';
import { FMI, share, thirds, type Rule } from '../pipeline/record.ts';

// The last column is the Kp at which SpaceWeatherLive lists the city (fetched 24 December 2026):
// "a reasonable chance to see auroras" with a clear view to the horizon and a dark sky.
export const REFERENCES: [string, number, number, number | null][] = [
  ['Kilpisjärvi', 69.05, 20.8, null], ['Tromsø', 69.65, 18.96, 0], ['Kiruna', 67.86, 20.22, null], ['Rovaniemi', 66.5, 25.73, null], ['Reykjavik', 64.15, -21.94, 0],
  ['Yellowknife', 62.45, -114.37, null], ['Churchill', 58.77, -94.17, null], ['Fairbanks', 64.84, -147.72, 1], ['Umeå', 63.83, 20.26, 2], ['Anchorage', 61.22, -149.9, 2],
  ['Stockholm', 59.33, 18.07, 4], ['Oslo', 59.91, 10.75, 4], ['Helsinki', 60.17, 24.94, 4], ['Göteborg', 57.71, 11.97, 5],
  ['Edinburgh', 55.95, -3.2, 5], ['Copenhagen', 55.68, 12.57, null], ['Hamburg', 53.55, 10, 6], ['London', 51.51, -0.13, 7],
  ['Winnipeg', 49.9, -97.1, 2], ['Calgary', 51.05, -114.09, 3], ['Minneapolis', 44.98, -93.27, 4], ['Seattle', 47.6, -122.3, 5], ['Chicago', 41.88, -87.6, 5],
  ['Invercargill', -46.41, 168.35, 4], ['Hobart', -42.88, 147.33, 4], ['Queenstown', -45.03, 168.66, null],
];

/** The lowest Kp, in quarters, at which each rule first says yes on a dark, moonless night. */
export function firstKp(lat: number, lon: number) {
  const f = frameAt(lat, lon);
  let eye: number | null = null, camera: number | null = null, noaa: number | null = null;
  for (let kp = 0; kp <= 9; kp += 0.25) {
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

test('the first "look" lies within 1.5 Kp of NOAA\'s view line, above and below, at every reference place', () => {
  let low = 0, high = 0;
  for (const [name, lat, lon, city] of REFERENCES) {
    const k = firstKp(lat, lon), off = (k.eye ?? 10) - k.noaa!;
    if (process.env.TABLE) console.log(`| ${name} | ${k.camera} | ${k.eye} | ${k.noaa} | ${off > 0 ? '+' : ''}${off} | ${city ?? 'not listed'} |`);
    assert.ok(Math.abs(off) <= 1.5, `${name}: by eye from Kp ${k.eye}, NOAA's rule from ${k.noaa}`);
    assert.ok(!insideOval(lat, lon), `${name} is a place the model speaks for`);
    low = Math.min(low, off);
    high = Math.max(high, off);
  }
  // Room between the worst miss and the bound, so that the test means something.
  assert.ok(low >= -1.25 && high <= 1.25, `off by ${low} to ${high}`);
});

test('inside the oval the model does not claim to know', () => {
  for (const [name, lat, lon] of [['Longyearbyen', 78.22, 15.65], ['Ilulissat', 69.22, -51.1], ['Resolute', 74.7, -94.83]] as const) assert.ok(insideOval(lat, lon), name);
  const now = Date.parse('2027-01-07T12:00:00Z'), kp = Array.from({ length: 16 }, (_, i) => ({ t: now + (i - 3) * 3 * HOUR, kp: 3, forecast: true }));
  const a = answer(outlook({ lat: 78.22, lon: 15.65, now, live: null, kp, clouds: [], count: 1 }), now)!;
  assert.equal(a.outcome, 'inside');
});

test('nights in northern and southern Finland, beside what is seen there', () => {
  const kp = thirds();
  for (const [name, lat, lon, seen] of FMI) {
    const s = share(kp, lat, lon);
    // Two bounds, stated in the README: the nights are up to 45 points off, always on the generous side,
    // and what is seen lies between the share of dark hours and the share of nights, or within 5 points of that.
    assert.ok(Math.abs(s.all - seen) < 50, `${name}: ${s.all.toFixed(0)}% of nights, seen on ${seen}%`);
    assert.ok(seen > s.hours - 5 && seen < s.all + 5, `${name}: ${s.hours.toFixed(0)}% of hours, ${s.all.toFixed(0)}% of nights, seen on ${seen}%`);
  }
});

test('nights in a hundred agree with a count made apart from this code', () => {
  // Eleven places, counted by a reviewer over every night of the same record with the limits this page had on
  // 24 December 2026: 1.8 kR high up and 15.5 more at the horizon. Best and worst year too.
  const before: Rule = (f, t, k) => {
    const sun = lights(t).sun, sky = skyglow(azEl(f, sun).el, -90, 180), column = new Float32Array(ELEVATIONS.length);
    survey(new KpOval(k, sun), f, sky, column);
    return column.some((kR, i) => kR >= 1.8 + 15.5 * Math.exp(-ELEVATIONS[i] / 14.5) + 0.2 * Math.max(0, sky - DARK));
  };
  const kp = thirds();
  for (const [name, lat, lon, all, best, worst] of [
    ['Umeå', 63.83, 20.26, 29, 62, 4], ['Fairbanks', 64.84, -147.72, 42, 73, 12], ['Yellowknife', 62.45, -114.37, 35, 68, 10], ['Tromsø', 69.65, 18.96, 45, 75, 13],
    ['Kiruna', 67.86, 20.22, 49, 76, 17], ['Reykjavik', 64.15, -21.94, 49, 82, 19], ['Stockholm', 59.33, 18.07, 5, 15, 0], ['Calgary', 51.05, -114.09, 4, 13, 0],
    ['Edinburgh', 55.95, -3.2, 1, 4, 0], ['Hobart', -42.88, 147.33, 1, 3, 0], ['Invercargill', -46.41, 168.35, 1, 3, 0],
  ] as const) {
    const s = share(kp, lat, lon, before);
    if (process.env.TABLE) console.log(name, s.all.toFixed(1), all, s.high[1].toFixed(1), best, s.low[1].toFixed(1), worst);
    assert.ok(Math.abs(s.all - all) < 1.5 && Math.abs(s.high[1] - best) < 3 && Math.abs(s.low[1] - worst) < 3, `${name}: ${s.all.toFixed(1)}, ${s.high[1].toFixed(1)}, ${s.low[1].toFixed(1)}, counted ${all}, ${best}, ${worst}`);
  }
});
