// The verdict must be neither more generous nor stricter than what is known about sightings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { frameAt, azEl } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { KpOval, insideOval } from '../src/core/oval.ts';
import { DARK, ELEVATIONS, glow, noaaViewLine, skyglow, survey } from '../src/core/sky.ts';
import { HOUR, answer, byEye, outcomeOf, outlook } from '../src/core/outlook.ts';
import { FMI, share, thirds, type Rule } from '../pipeline/record.ts';
import { choose } from '../pipeline/choose.ts';
import { REFERENCES } from './places.ts';

/** How far from NOAA's view line the first "look" may lie, in Kp. The worst miss is 1.7. */
const BOUND = 1.85;

/**
 * The lowest Kp at which each rule first says yes on a dark, moonless night, to
 * 0.05. NOAA's rule looks for the peak of the oval along the longitude in steps
 * of a tenth of a degree. In whole degrees it is luck whether it finds a weak one.
 */
export function firstKp(lat: number, lon: number) {
  const f = frameAt(lat, lon), suns = Array.from({ length: 24 }, (_, h) => lights(Date.UTC(2027, 2, 20, h)).sun).filter((s) => azEl(f, s).el <= -12);
  const any = (says: (o: KpOval) => boolean) => (step: number) => suns.some((s) => says(new KpOval(step * 0.05, s)));
  const look = (o: KpOval) => outcomeOf(survey(o, f, DARK), DARK, -30);
  /** All three rise with Kp, but NOAA's only nearly: that one is walked through step by step. */
  const from = (yes: (step: number) => boolean) => { let lo = -1, hi = 181; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (yes(m)) hi = m; else lo = m; } return hi * 0.05; };
  let noaa = 0;
  while (noaa < 181 && !any((o) => { const l = noaaViewLine(o, lon, lat > 0); return l !== null && Math.abs(l) <= Math.abs(lat); })(noaa)) noaa++;
  return { eye: from(any((o) => byEye({ outcome: look(o) }))), camera: from(any((o) => look(o) !== 'none')), noaa: noaa * 0.05 };
}

test('the first "look" lies near NOAA\'s view line, above and below, at every reference place', () => {
  for (const [name, lat, lon, city] of REFERENCES) {
    const k = firstKp(lat, lon), off = k.eye - k.noaa, r = (x: number) => x.toFixed(1);
    if (process.env.TABLE) console.log(`| ${name} | ${r(k.camera)} | ${r(k.eye)} | ${r(k.noaa)} | ${off > 0.05 ? '+' : ''}${r(off).replace('-0.0', '0.0')} | ${city ?? 'not listed'} |`);
    assert.ok(Math.abs(off) <= BOUND, `${name}: by eye from Kp ${r(k.eye)}, NOAA's rule from ${r(k.noaa)}`);
    assert.ok(!insideOval(lat, lon), `${name} is a place the model speaks for`);
  }
  if (!process.env.TABLE) return;
  // How often the page is the more generous one, for docs/calibration.md and the info panel.
  const places = [...choose().values()].filter((p) => !insideOval(p.lat, p.lon) && ['SE', 'NO', 'FI', 'DK', 'CA', 'US'].includes(p.cc))
    .map((p) => { const k = firstKp(p.lat, p.lon); return { ...p, off: Math.round((k.eye - k.noaa) * 20) / 20 }; });
  const nordic = (from: number, to: number) => places.filter((p) => ['SE', 'NO', 'FI'].includes(p.cc) && p.lat >= from && p.lat < to), land = (cc: string) => places.filter((p) => p.cc === cc);
  for (const [name, list] of [['Sweden, Norway and Finland from 57 to 63 degrees', nordic(57, 63)], ['the same from 63 degrees', nordic(63, 90)], ['Denmark', land('DK')], ['Canada', land('CA')], ['United States', land('US')]] as const) {
    const off = list.map((p) => p.off);
    console.log(`${name}: ${off.length} places, ${off.filter((x) => x < -0.05).length} lower, ${off.filter((x) => x > 0.05).length} higher, from ${Math.min(...off).toFixed(2)} to ${Math.max(...off).toFixed(2)}`);
  }
});

test('no rule that goes by brightness could come much nearer to NOAA\'s', () => {
  // Winnipeg at Kp 4.7 has at least the light of Umeå at Kp 2 at every height, so what shows in Umeå shows there too.
  // NOAA's rule says 0.65 and 6.2. The two misses then add up to about 2.9, and the larger is about 1.45 at best.
  const sky = (lat: number, lon: number, kp: number) => Array.from({ length: 24 }, (_, h) => lights(Date.UTC(2027, 2, 20, h)).sun)
    .filter((s) => azEl(frameAt(lat, lon), s).el <= -12)
    .map((s) => { const o = new KpOval(kp, s); return ELEVATIONS.map((el) => Array.from({ length: 30 }, (_, i) => glow(o, frameAt(lat, lon), i * 12, el)).sort((a, b) => b - a)); });
  const winnipeg = sky(49.9, -97.1, 4.7);
  for (const u of sky(63.83, 20.26, 2)) assert.ok(winnipeg.some((w) => u.every((row, i) => row.every((k, j) => k < 0.3 || w[i][j] >= k))));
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
    // Two bounds, stated in docs/calibration.md: the nights are up to 49 points off, always on the generous side,
    // and what is seen lies between the share of dark hours and the share of nights, or within 10 points of that.
    assert.ok(Math.abs(s.all - seen) < 55, `${name}: ${s.all.toFixed(0)}% of nights, seen on ${seen}%`);
    assert.ok(seen > s.hours - 10 && seen < s.all + 10, `${name}: ${s.hours.toFixed(0)}% of hours, ${s.all.toFixed(0)}% of nights, seen on ${seen}%`);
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
