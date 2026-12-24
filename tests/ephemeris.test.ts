import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEG, RAD, azEl, dot, frameAt, type V3 } from '../src/core/geo.ts';
import { lights, moonFrom, starMatrix } from '../src/core/ephemeris.ts';

interface Row { body: 'sun' | 'moon'; lat: number; lon: number; t: string; az: number; alt: number; lit: number }
const rows: Row[] = JSON.parse(readFileSync(new URL('../fixtures/horizons.json', import.meta.url), 'utf8'));

const dir = (az: number, el: number): V3 => [Math.cos(el * RAD) * Math.cos(az * RAD), Math.cos(el * RAD) * Math.sin(az * RAD), Math.sin(el * RAD)];

for (const body of ['sun', 'moon'] as const) {
  test(`${body} is where JPL Horizons puts it, from four places at four times`, () => {
    let worst = 0;
    for (const r of rows.filter((x) => x.body === body)) {
      const f = frameAt(r.lat, r.lon), l = lights(Date.parse(r.t));
      const got = azEl(f, body === 'sun' ? l.sun : moonFrom(l, f.up));
      const off = Math.acos(Math.min(1, dot(dir(got.az, got.el), dir(r.az, r.alt)))) * DEG;
      worst = Math.max(worst, off);
      if (body === 'moon') assert.ok(Math.abs(l.lit * 100 - r.lit) < 0.7, `lit ${l.lit * 100} against ${r.lit}`);
    }
    console.log(`# ${body}: largest error ${worst.toFixed(3)} degrees`);
    assert.ok(worst < (body === 'sun' ? 0.03 : 0.25), String(worst));
  });
}

test('Polaris stands within a degree of north, at the height of the latitude', () => {
  const [x, y, z] = [37.95456 * RAD, 89.26411 * RAD, 0];
  const p: V3 = [Math.cos(y) * Math.cos(x), Math.cos(y) * Math.sin(x), Math.sin(y) + z];
  const m = starMatrix(Date.parse('2026-12-24T21:00:00Z'));
  const a = azEl(frameAt(63.83, 20.26), m.map((r) => dot(r, p)) as V3);
  assert.ok(Math.abs(a.el - 63.83) < 0.8);
  assert.ok(Math.min(a.az, 360 - a.az) < 2);
});
