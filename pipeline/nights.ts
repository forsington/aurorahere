// On how many nights Kp reached what each place needs, from GFZ's record of Kp,
// and the same model beside how often aurora is seen in Finland.
//   node pipeline/nights.ts       writes pipeline/nights.json, prints a comparison
//   node pipeline/nights.ts finland       only prints
// The Kp record is in fixtures/. It is packed again if pipeline/archive.py has
// fetched the full one from GFZ.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { insideOval } from '../src/core/oval.ts';
import { HOUR, choose, levels, type P } from './choose.ts';
import { DAYS, FILE, FMI, FROM, START, TO, share, thirds } from './record.ts';

const raw = new URL('raw/Kp_ap_since_1932.txt', import.meta.url);
if (existsSync(raw)) {
  const out = Array<string>(DAYS * 8).fill('.');
  for (const line of readFileSync(raw, 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue;
    const c = line.trim().split(/\s+/).map(Number), i = Math.round((Date.UTC(c[0], c[1] - 1, c[2], c[3]) - START) / (3 * HOUR));
    if (i >= 0 && i < out.length && c[7] >= 0) out[i] = String.fromCharCode(97 + Math.round(c[7] * 3));
  }
  writeFileSync(FILE, gzipSync(out.join('').replace(/.{240}/g, '$&\n'), { level: 9 }));
}

const kp = thirds();
/** To a tenth, for the levels. The nights keep every figure, because the pages round them. */
const tenths = <T>(x: T): T => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)));
if (process.argv[2] !== 'finland') {
  const out: Record<string, unknown> = {};
  for (const [slug, p] of choose()) {
    const inside = insideOval(p.lat, p.lon), l = levels(p);
    out[slug] = { ...tenths(l), inside, nights: l.first && !inside ? share(kp, p.lat, p.lon) : null };
  }
  writeFileSync(new URL('nights.json', import.meta.url), JSON.stringify({ from: FROM, to: TO, places: out }).replace(/\},"/g, '},\n"') + '\n');
  console.log(`${Object.keys(out).length} places`);
}
console.log('| Place | Nights seen, by FMI | By eye from Kp | Nights with an hour of enough Kp | Dark hours with enough Kp |\n| --- | --- | --- | --- | --- |');
for (const [name, lat, lon, fmi] of FMI) {
  const s = share(kp, lat, lon);
  console.log(`| ${name} | ${fmi < 5 ? 'once a month, 3%' : `${fmi}%`} | ${levels({ name, lat, lon } as P).first!.kp} | ${s.all.toFixed(0)}% | ${s.hours.toFixed(0)}% |`);
}
