import test from 'node:test';
import assert from 'node:assert/strict';
import { EARTH_KM, RAD, azEl, elevationOf, frameAt, groundArc, magneticLat } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { flux, hemisphericPower, parseOvation, type Field } from '../src/core/ovation.ts';
import { DARK, SHELLS, cameraNeeds, eyeNeeds, glow, noaaViewLine, skyglow, survey, transmission, viewLimit } from '../src/core/sky.ts';
import { json, text } from './helpers.ts';

const near = (a: number, b: number, d: number, what = '') => assert.ok(Math.abs(a - b) <= d, `${what} ${a} is not within ${d} of ${b}`);

test('a layer 110 km up over a point 500 km away stands about 10 degrees high', () => {
  near(elevationOf(500, 110), 10.2, 0.4);
  // And back again: looking up at that height meets the layer over that point.
  near((groundArc(elevationOf(500, 110), 110) * RAD) * EARTH_KM, 500, 0.5);
  near(elevationOf(1e-6, 110), 90, 1e-3);
  assert.ok(elevationOf(1300, 110) < 0, 'below the horizon at 1,300 km');
});

test('the shells share out all of the light', () => {
  near(SHELLS.reduce((a, [, w]) => a + w, 0), 1, 1e-9);
});

test('a glow over one point is seen in that direction and at that height', () => {
  // A small patch 5 degrees of latitude (556 km) north of the observer.
  const patch: Field = { at: (lat, lon) => (Math.hypot(lat - 65, (lon - 20) * Math.cos(65 * RAD)) < 0.8 ? 80 : 0) };
  const f = frameAt(60, 20);
  let best = { az: 0, el: 0, v: 0 };
  for (let az = 0; az < 360; az += 5) for (let el = 1; el < 60; el++) {
    const v = glow(patch, f, az, el) / transmission(el);
    if (v > best.v) best = { az, el, v };
  }
  assert.ok(best.az <= 5 || best.az >= 355, `bearing ${best.az}`);
  near(best.el, elevationOf(5 * 111.2, 120), 3, 'height');
});

test('an even sky is brighter low down, then fades into the horizon', () => {
  const even: Field = { at: () => 50 }, f = frameAt(65, 20);
  const at = (el: number) => glow(even, f, 0, el);
  assert.ok(at(15) > at(45) && at(45) > at(90));
  assert.ok(at(1) < at(10));
  near(at(90), flux(50) * 1.7 * transmission(90), 0.01);
});

test('twilight and moonlight raise what the eye needs', () => {
  assert.equal(skyglow(-30, -20, 90), DARK);
  assert.ok(skyglow(-12, -20, 90) > DARK * 2);
  assert.ok(skyglow(-6, -20, 90) > 500);
  assert.ok(skyglow(-30, 50, 0) > 10 && skyglow(-30, 50, 0) < 14);
  assert.ok(skyglow(-30, 50, 90) < 2.5, 'a half Moon gives about a tenth of a full one');
  assert.ok(eyeNeeds(DARK, 10) > 4 * eyeNeeds(DARK, 60), 'low down it takes far more');
  assert.ok(eyeNeeds(skyglow(-30, 50, 0)) > 2 * eyeNeeds(DARK));
});

test('OVATION files are read into a grid, and bad ones are refused', () => {
  const g = parseOvation(json('noaa/ovation-storm.json'));
  assert.equal(new Date(g.validAt).toISOString(), '2026-01-20T16:52:00.000Z');
  assert.equal(new Date(g.madeFrom).toISOString(), '2026-01-20T16:21:00.000Z');
  assert.equal(Math.max(...g.cells), 100);
  const raw = json('noaa/ovation-storm.json') as { coordinates: number[][] };
  const [lon, lat, v] = raw.coordinates.find((c) => c[1] === 65 && c[0] === 20)!;
  assert.equal(g.at(lat, lon), v);
  near(g.at(65, 359.5), (g.at(65, 359) + g.at(65, 0)) / 2, 1e-9, 'across the date line');
  assert.equal(Math.max(...Array.from({ length: 360 }, (_, x) => g.at(0, x))), 0, 'the false band at the equator is gone');
  assert.throws(() => parseOvation({ coordinates: [] }));
  assert.throws(() => parseOvation({ ...raw, coordinates: raw.coordinates.slice(5) }));
  assert.throws(() => parseOvation({ coordinates: raw.coordinates }), /time/);
  assert.throws(() => parseOvation(null));
});

test('the energy in the grid adds up to the power NOAA states', () => {
  const g = parseOvation(json('noaa/ovation-active.json'));
  const line = text('noaa/hemi-power.txt').split('\n').find((l) => l.includes('2026-12-24_05:55'))!;
  const stated = Number(line.trim().split(/\s+/)[2]), ours = hemisphericPower(g, true);
  console.log(`# northern power: ${ours.toFixed(1)} GW from the grid, ${stated} GW stated`);
  near(ours, stated, stated * 0.05);
});

test('the view limit on the globe keeps close to NOAA’s view line, and stops where it is day', () => {
  const t = Date.parse('2026-12-24T17:00:00Z'), sun = lights(t).sun;
  for (const name of ['active', 'storm']) {
    const g = parseOvation(json(`noaa/ovation-${name}.json`)), d: number[] = [];
    for (let lon = 0; lon < 360; lon += 10) {
      const a = viewLimit(g, lon, true, sun), b = noaaViewLine(g, lon, true);
      if (a !== null) assert.ok(azEl(frameAt(a, lon), sun).el < -6, `${lon} is dark`);
      if (a !== null && b !== null) d.push(b - a);
    }
    d.sort((x, y) => x - y);
    console.log(`# ${name}: our limit is ${d[d.length >> 1].toFixed(1)} degrees further out than NOAA's (middle of ${d.length} longitudes)`);
    assert.ok(d[d.length >> 1] > -3 && d[d.length >> 1] < 3);
  }
});

test('in the storm the aurora is a low glow for a camera in Berlin and all over the sky in Umeå', () => {
  const g = parseOvation(json('noaa/ovation-storm.json'));
  const umea = survey(g, frameAt(63.83, 20.26), DARK), berlin = survey(g, frameAt(52.52, 13.4), DARK);
  assert.equal(umea.top, 90);
  assert.ok(berlin.kR > cameraNeeds(DARK) && berlin.margin < 1 && berlin.top < 50, JSON.stringify(berlin));
  assert.ok(berlin.az < 25 || berlin.az > 335);
  assert.ok(survey(g, frameAt(-45.87, 170.5), DARK).az > 90, 'south of the equator it is towards the south');
  assert.equal(survey(g, frameAt(0, 20), DARK).kR, 0);
});

test('magnetic latitude of known places', () => {
  near(magneticLat(69.65, 18.96), 67, 1.2, 'Tromsø');
  near(magneticLat(-45.87, 170.5), -51, 3, 'Dunedin');
});
