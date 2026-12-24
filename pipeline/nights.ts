// On how many nights Kp reached what each place needs, from GFZ's record of Kp
// since 1932, and the same model beside how often aurora is seen in Finland.
//   node pipeline/nights.ts       writes pipeline/nights.json, prints a comparison
// The record comes with pipeline/archive.py.
import { readFileSync, writeFileSync } from 'node:fs';
import { azEl, frameAt, type Frame } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { KpOval } from '../src/core/oval.ts';
import { skyglow, survey } from '../src/core/sky.ts';
import { DAY, HOUR, choose, levels, type P } from './choose.ts';

export const FROM = 1996, TO = 2025;
const start = Date.UTC(FROM, 0, 1), days = Math.round((Date.UTC(TO + 1, 0, 1) - start) / DAY);
const kp = new Float32Array((days + 2) * 8).fill(-1);
for (const line of readFileSync(new URL('raw/Kp_ap_since_1932.txt', import.meta.url), 'utf8').split('\n')) {
  if (!line || line[0] === '#') continue;
  const c = line.trim().split(/\s+/).map(Number), i = Math.round((Date.UTC(c[0], c[1] - 1, c[2], c[3]) - start) / (3 * HOUR));
  if (i >= 0 && i < kp.length) kp[i] = c[7];
}

/** The Kp at which the eye first sees it at one moment, or 10 if none is enough. */
function needAt(f: Frame, t: number): number {
  const sun = lights(t).sun, sky = skyglow(azEl(f, sun).el, -90, 180);
  const enough = (k: number) => survey(new KpOval(k, sun), f, sky).margin >= 1;
  if (!enough(9)) return 10;
  let lo = 0, hi = 9;
  for (let i = 0; i < 5; i++) { const mid = (lo + hi) / 2; if (enough(mid)) hi = mid; else lo = mid; }
  return hi;
}

/**
 * Share of dark, moonless nights with an hour in which Kp was high enough for
 * that hour: the oval stands furthest from the pole near magnetic midnight, so
 * a high Kp in the early evening may not do. Over all years, and in the best
 * and the worst of them.
 */
export function share(p: Pick<P, 'lat' | 'lon'>) {
  const f = frameAt(p.lat, p.lon), dark: { h: number; need: number }[][] = [];
  // Which hours are dark, and what each needs, is the same each year. Every ninth day is enough.
  for (let d = 0; d < 366; d += 9) {
    const hours: { h: number; need: number }[] = [];
    for (let i = -11; i < 12; i++) {
      const h = i - p.lon / 15, t = Date.UTC(2024, 0, 1) + d * DAY + h * HOUR;
      if (azEl(f, lights(t).sun).el < -10) hours.push({ h, need: needAt(f, t) });
    }
    dark.push(hours);
  }
  const years = Array.from({ length: TO - FROM + 1 }, () => [0, 0]);
  for (let d = 0; d < days; d++) {
    const t = start + d * DAY, date = new Date(t), y = date.getUTCFullYear();
    const hours = dark[Math.min(dark.length - 1, Math.round((Date.UTC(2024, date.getUTCMonth(), date.getUTCDate()) - Date.UTC(2024, 0, 1)) / DAY / 9))];
    let any = false, seen = false;
    for (const { h, need } of hours) {
      const k = kp[Math.floor((t + h * HOUR - start) / (3 * HOUR))] ?? -1;
      if (k >= 0) any = true;
      if (k >= need) seen = true;
    }
    if (any) years[y - FROM][0]++;
    if (seen) years[y - FROM][1]++;
  }
  const rate = years.map(([n, k]) => (100 * k) / Math.max(1, n)), hi = Math.max(...rate), lo = Math.min(...rate);
  const sum = years.reduce((a, [n, k]) => [a[0] + n, a[1] + k], [0, 0]);
  return { all: (100 * sum[1]) / sum[0], high: [FROM + rate.indexOf(hi), hi], low: [FROM + rate.indexOf(lo), lo] };
}

const round = (x: number) => Math.round(x * 10) / 10;
const out: Record<string, unknown> = {};
for (const [slug, p] of choose()) {
  const l = levels(p);
  const s = l.first && share(p);
  out[slug] = { ...l, nights: s && { all: round(s.all), high: [s.high[0], round(s.high[1])], low: [s.low[0], round(s.low[1])] } };
}
writeFileSync(new URL('nights.json', import.meta.url), JSON.stringify({ from: FROM, to: TO, places: out }, (_, v) => (typeof v === 'number' ? round(v) : v)).replace(/\},"/g, '},\n"') + '\n');
console.log(`${Object.keys(out).length} places`);
// Finnish Meteorological Institute, "Auroras in Finland": how often on dark, cloudless nights.
console.log('| Place | Seen, by FMI | By eye from Kp | Nights with enough, by this model |\n| --- | --- | --- | --- |');
for (const [name, lat, lon, fmi] of [['Kilpisjärvi', 69.05, 20.8, '75%'], ['Levi', 67.81, 24.8, '50%'], ['Saariselkä', 68.42, 27.41, '50%'], ['Kuusamo', 65.97, 29.19, '25%'], ['Oulu', 65.01, 25.47, '25%'], ['Helsinki', 60.17, 24.94, 'once a month, 3%'], ['Turku', 60.45, 22.27, 'once a month, 3%']] as const) {
  const p = { name, lat, lon } as P, k = levels(p).first!.kp;
  console.log(`| ${name} | ${fmi} | ${k} | ${share(p).all.toFixed(0)}% |`);
}
