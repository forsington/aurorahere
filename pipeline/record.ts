// GFZ's record of Kp, and on how many dark nights it was high enough.
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { azEl, frameAt, type Frame } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { KpOval } from '../src/core/oval.ts';
import { skyglow, survey } from '../src/core/sky.ts';

const HOUR = 3600000, DAY = 24 * HOUR;
export const FROM = 1996, TO = 2025;
export const START = Date.UTC(FROM, 0, 1), DAYS = Math.round((Date.UTC(TO + 1, 0, 1) - START) / DAY);
/** Kp in thirds, one letter for each three hours: "a" is 0, "b" is 1/3, "." is missing. Packed by pipeline/nights.ts. */
export const FILE = new URL('../fixtures/gfz-kp-1996-2025.txt.gz', import.meta.url);
export function thirds(): Int8Array {
  const text = gunzipSync(readFileSync(FILE)).toString().replace(/\n/g, '');
  return Int8Array.from(text, (c) => (c === '.' ? -1 : c.charCodeAt(0) - 97));
}

/** Is it enough at this moment? The rule of the page, or another one in a test. */
export type Rule = (f: Frame, t: number, kp: number) => boolean;
export const byThisModel: Rule = (f, t, kp) => {
  const sun = lights(t).sun;
  return survey(new KpOval(kp, sun), f, skyglow(azEl(f, sun).el, -90, 180)).margin >= 1;
};
/** The lowest step of Kp, in thirds, that is enough at one moment, or 99. Kp comes in thirds, so nothing between them counts. */
export function needAt(f: Frame, t: number, rule: Rule): number {
  if (!rule(f, t, 9)) return 99;
  let lo = -1, hi = 27;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rule(f, t, mid / 3)) hi = mid; else lo = mid; }
  return hi;
}

export interface Share { all: number; hours: number; high: [number, number]; low: [number, number] }
/**
 * Share of dark, moonless nights with an hour in which Kp was high enough for
 * that hour: the oval stands furthest from the pole near magnetic midnight, so
 * a high Kp in the early evening may not do. Over all years, and in the best
 * and the worst of them. `hours` is the share of all dark hours.
 */
export function share(kp: Int8Array, lat: number, lon: number, rule: Rule = byThisModel): Share {
  const f = frameAt(lat, lon), dark: { h: number; need: number }[][] = [];
  // Which hours are dark, and what each needs, is the same each year. Every ninth day is enough.
  for (let d = 0; d < 366; d += 9) {
    const hours: { h: number; need: number }[] = [];
    for (let i = -11; i < 12; i++) {
      const h = i - lon / 15, t = Date.UTC(2024, 0, 1) + d * DAY + h * HOUR;
      if (azEl(f, lights(t).sun).el < -10) hours.push({ h, need: needAt(f, t, rule) });
    }
    dark.push(hours);
  }
  const years = Array.from({ length: TO - FROM + 1 }, () => [0, 0]);
  let hoursAll = 0, hoursEnough = 0;
  for (let d = 0; d < DAYS; d++) {
    const t = START + d * DAY, date = new Date(t), y = date.getUTCFullYear();
    const hours = dark[Math.min(dark.length - 1, Math.round((Date.UTC(2024, date.getUTCMonth(), date.getUTCDate()) - Date.UTC(2024, 0, 1)) / DAY / 9))];
    let any = false, seen = false;
    for (const { h, need } of hours) {
      const k = kp[Math.floor((t + h * HOUR - START) / (3 * HOUR))] ?? -1;
      if (k < 0) continue;
      any = true;
      hoursAll++;
      if (k >= need) { seen = true; hoursEnough++; }
    }
    if (any) years[y - FROM][0]++;
    if (seen) years[y - FROM][1]++;
  }
  const rate = years.map(([n, k]) => (100 * k) / Math.max(1, n)), hi = Math.max(...rate), lo = Math.min(...rate);
  const sum = years.reduce((a, [n, k]) => [a[0] + n, a[1] + k], [0, 0]);
  return { all: (100 * sum[1]) / sum[0], hours: (100 * hoursEnough) / hoursAll, high: [FROM + rate.indexOf(hi), hi], low: [FROM + rate.indexOf(lo), lo] };
}

/** Finnish Meteorological Institute, "Auroras in Finland": how often on dark, cloudless nights, in per cent. */
export const FMI: [string, number, number, number][] = [
  ['Kilpisjärvi', 69.05, 20.8, 75], ['Levi', 67.81, 24.8, 50], ['Saariselkä', 68.42, 27.41, 50], ['Kuusamo', 65.97, 29.19, 25],
  ['Oulu', 65.01, 25.47, 25], ['Helsinki', 60.17, 24.94, 3.3], ['Turku', 60.45, 22.27, 3.3],
];
