// Which places get a page of their own, and what the model says about each.
import { readFileSync } from 'node:fs';
import { azEl, frameAt, magneticLat } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { byEye, outcomeOf } from '../src/core/outlook.ts';
import { KpOval } from '../src/core/oval.ts';
import { DARK, survey } from '../src/core/sky.ts';

export const HOUR = 3600000, DAY = 24 * HOUR;
export interface P { name: string; other: string; cc: string; region: string; lat: number; lon: number; tz: string }

const file = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8')) as {
  countries: string[]; regions: string[]; zones: string[]; places: [string, string | 0, number, number, number, number, number?][];
};
const all: P[] = file.places.map(([name, other, c, z, lat, lon, r]) => ({
  name, other: other || name, cc: file.countries[c], region: r === undefined ? '' : file.regions[r], lat: lat / 100, lon: lon / 100, tz: file.zones[z],
}));

/** How many of the largest places to take in each country, and how near the pole they must be. */
const TAKE: Record<string, [number, number]> = {
  NO: [45, 58], SE: [45, 55], FI: [40, 56], IS: [15, 60], GL: [10, 60], FO: [3, 58], DK: [8, 53], EE: [6, 54], LV: [4, 53], LT: [3, 52],
  GB: [30, 55], IE: [8, 53], CA: [45, 55], US: [40, 53], RU: [20, 56], NZ: [10, -46], AU: [5, -50], AR: [1, -40], CL: [1, -40], NL: [3, 51], DE: [6, 52], PL: [4, 51],
};
/** Places people travel to for the aurora, however small. The build stops if one of them cannot be found. */
const EXTRA: Record<string, string[]> = {
  SE: ['Abisko', 'Björkliden', 'Riksgränsen', 'Kiruna', 'Jukkasjärvi', 'Jokkmokk', 'Gällivare', 'Arvidsjaur', 'Pajala'],
  FI: ['Rovaniemi', 'Saariselkä', 'Inari', 'Ivalo', 'Levi', 'Kilpisjärvi', 'Äkäslompolo', 'Utsjoki', 'Muonio', 'Kemi'],
  NO: ['Tromsø', 'Alta', 'Svolvær', 'Honningsvåg', 'Narvik', 'Bodø', 'Kirkenes', 'Reine', 'Henningsvær', 'Lyngseidet', 'Kautokeino'],
  SJ: ['Longyearbyen'], IS: ['Reykjavík', 'Vík í Mýrdal', 'Akureyri', 'Höfn'], GL: ['Ilulissat', 'Kangerlussuaq'],
  CA: ['Yellowknife', 'Whitehorse', 'Churchill', 'Dawson City', 'Inuvik', 'Banff', 'Jasper'], US: ['Fairbanks', 'Anchorage', 'North Pole', 'Talkeetna'],
  GB: ['Lerwick', 'Stornoway', 'Kirkwall', 'Portree'], AU: ['Hobart', 'Launceston'], NZ: ['Invercargill', 'Queenstown', 'Dunedin', 'Lake Tekapo', 'Oban, Stewart Island'],
};

const km = (a: P, b: P) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111.2;
const own = (s: string) => s.toLowerCase().replace(/ø/g, 'o').replace(/[æ]/g, 'ae').replace(/ð/g, 'd').replace(/þ/g, 'th').replace(/ß/g, 'ss').replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Every chosen place by its address. Suburbs are left out: their page would repeat the town's. */
export function choose(): Map<string, P> {
  const out: P[] = [], missing: string[] = [];
  for (const [cc, names] of Object.entries(EXTRA)) for (const n of names) {
    const p = all.find((q) => q.cc === cc && q.name === n);
    if (p) out.push(p); else missing.push(`${n} (${cc})`);
  }
  if (missing.length) throw new Error(`No such place in places.json: ${missing.join(', ')}`);
  const count: Record<string, number> = {};
  for (const p of all) {
    const rule = TAKE[p.cc];
    if (!rule || (count[p.cc] ?? 0) >= rule[0] || out.includes(p)) continue;
    const m = magneticLat(p.lat, p.lon);
    if (rule[1] > 0 ? m < rule[1] : m > rule[1]) continue;
    if (out.some((q) => km(p, q) < 20)) continue;
    count[p.cc] = (count[p.cc] ?? 0) + 1;
    out.push(p);
  }
  const map = new Map<string, P>();
  for (const p of out) {
    let s = own(p.name) || own(p.other);
    if (map.has(s)) s += `-${own(p.region || p.cc)}`;
    if (!s || map.has(s)) throw new Error(`Two pages would share the address "${s}"`);
    map.set(s, p);
  }
  return map;
}

export interface Seen { hour: number; kp: number; top: number; az: number; el: number }
/** The night the pages are worked out for: the equinox, dark, without a Moon. */
export const NIGHT = Date.parse('2027-03-20T00:00:00Z');
/** On a dark, moonless night at the best hour: what each Kp from 0 to 9 brings, in halves. */
export function levels(p: P): { first: Seen | null; above: number | null; five: Seen | null } {
  const f = frameAt(p.lat, p.lon), night = NIGHT, hours: number[] = [];
  for (let h = 0; h < 24; h++) if (azEl(f, lights(night + h * HOUR).sun).el < -12) hours.push(night + h * HOUR);
  const best = (kp: number) => {
    let out: (Seen & { margin: number; over: boolean }) | null = null;
    for (const t of hours) {
      const l = survey(new KpOval(kp, lights(t).sun), f, DARK), o = outcomeOf(l, DARK, -30);
      if (byEye({ outcome: o }) && (!out || l.margin > out.margin)) out = { hour: (t - night) / HOUR, kp, top: l.top, az: l.az, el: l.el, margin: l.margin, over: o === 'overhead' };
    }
    return out;
  };
  let first: Seen | null = null, above: number | null = null;
  for (let kp = 0; kp <= 9 && above === null; kp += 0.5) {
    const b = best(kp);
    if (b) first ??= b;
    if (b?.over) above = kp;
  }
  return { first, above, five: best(5) };
}
