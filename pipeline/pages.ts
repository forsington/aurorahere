// After `vite build`: one page for each of a few hundred places, so that a search
// for "aurora in Tromsø tonight" can find one. The text on them is worked out by
// the same code as the site. Nothing here is committed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { config } from '../src/config.ts';
import { azEl, frameAt, magneticLat } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { KpOval } from '../src/core/oval.ts';
import { DARK, survey } from '../src/core/sky.ts';

const root = new URL('../', import.meta.url), dist = new URL('dist/', root);
const HOUR = 3600000, DAY = 24 * HOUR;
interface P { name: string; ascii: string; cc: string; lat: number; lon: number }

const file = JSON.parse(readFileSync(new URL('public/data/places.json', root), 'utf8')) as { countries: string[]; places: [string, string | 0, number, number, number, number][] };
const all: P[] = file.places.map(([name, ascii, c, , lat, lon]) => ({ name, ascii: ascii || name, cc: file.countries[c], lat: lat / 100, lon: lon / 100 }));

/** How many of the largest places to take in each country, and how near the pole they must be. */
const TAKE: Record<string, [number, number]> = {
  NO: [45, 58], SE: [45, 55], FI: [40, 56], IS: [15, 60], GL: [10, 60], FO: [3, 58], DK: [8, 53], EE: [6, 54], LV: [4, 53], LT: [3, 52],
  GB: [30, 55], IE: [8, 53], CA: [45, 55], US: [40, 53], RU: [20, 56], NZ: [10, -46], AU: [5, -50], AR: [1, -40], CL: [1, -40], NL: [3, 51], DE: [6, 52], PL: [4, 51],
};
const EXTRA = ['Abisko', 'Kiruna', 'Jukkasjärvi', 'Björkliden', 'Riksgränsen', 'Rovaniemi', 'Saariselkä', 'Inari', 'Ivalo', 'Levi', 'Alta', 'Svolvær', 'Honningsvåg', 'Longyearbyen', 'Yellowknife', 'Whitehorse', 'Churchill', 'Fairbanks', 'Lerwick', 'Stornoway', 'Kirkwall', 'Portree', 'Vík', 'Hobart', 'Invercargill', 'Queenstown', 'Lake Tekapo', 'Stewart Island'];

const chosen = new Map<string, P>();
const slug = (p: P) => p.ascii.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const keep = (p: P) => { const s = slug(p); if (s && !chosen.has(s)) chosen.set(s, p); };
const count: Record<string, number> = {};
for (const p of all) {
  const rule = TAKE[p.cc];
  if (!rule) continue;
  const m = magneticLat(p.lat, p.lon);
  if (rule[1] > 0 ? m < rule[1] : m > rule[1]) continue;
  count[p.cc] = (count[p.cc] ?? 0) + 1;
  if (count[p.cc] <= rule[0]) keep(p);
}
for (const n of EXTRA) { const p = all.find((q) => q.name === n && TAKE[q.cc]); if (p) keep(p); }

interface Facts { mag: number; first: number | null; above: number | null; at3: { top: number } | null; at5: { top: number } | null; light: [number, number] | null; south: boolean }
function facts(p: P): Facts {
  const f = frameAt(p.lat, p.lon), night = Date.parse('2027-03-20T00:00:00Z');
  const best = (kp: number) => {
    let top = 0, margin = 0;
    for (let h = 0; h < 24; h += 1.5) {
      const sun = lights(night + h * HOUR).sun;
      if (azEl(f, sun).el > -12) continue;
      const l = survey(new KpOval(kp, sun), f, DARK);
      if (l.margin > margin) { margin = l.margin; top = l.top; }
    }
    return { top, margin };
  };
  let first: number | null = null, above: number | null = null;
  for (let kp = 0; kp <= 9; kp++) {
    const b = best(kp);
    if (first === null && b.margin >= 1) first = kp;
    if (above === null && b.margin >= 1 && b.top >= 80) above = kp;
  }
  const three = best(3), five = best(5);
  // Days when the Sun never sinks 9 degrees, so only the strongest aurora could show.
  const bright: number[] = [];
  for (let d = 0; d < 365; d++) {
    const t = Date.parse('2027-01-01T00:00:00Z') + d * DAY - (p.lon / 15) * HOUR;
    let low = 90;
    for (let h = -1; h <= 1; h++) low = Math.min(low, azEl(f, lights(t + h * HOUR).sun).el);
    if (low > -9) bright.push(d);
  }
  // In the south the light season runs over the new year.
  let light: [number, number] | null = null;
  if (bright.length && bright.length < 365) {
    let gap = 0, from = bright[0], to = bright[bright.length - 1];
    bright.forEach((d, i) => { const n = i ? d - bright[i - 1] : 0; if (n > gap && n > 1) { gap = n; from = d; to = bright[i - 1]; } });
    light = [from, to];
  }
  return { mag: magneticLat(p.lat, p.lon), first, above, at3: three.margin >= 1 ? three : null, at5: five.margin >= 1 ? five : null, light, south: p.lat < 0 };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const date = (d: number, loc: string) => new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(Date.UTC(2027, 0, 1) + d * DAY);

function words(p: P, x: Facts, sv: boolean) {
  const n = esc(p.name), way = sv ? (x.south ? 'söder' : 'norr') : x.south ? 'south' : 'north', out: string[] = [];
  const high = (top: number) => (top >= 80 ? (sv ? 'rakt över dig' : 'overhead') : sv ? `omkring ${Math.max(5, Math.round(top / 5) * 5)} grader upp` : `about ${Math.max(5, Math.round(top / 5) * 5)} degrees up`);
  if (sv) {
    out.push(x.first === null ? `Från ${n} syns norrsken bara i de allra starkaste stormarna.`
      : `Från ${n} kan norrsken synas ${x.first <= 1 ? 'många mörka, klara nätter' : `en mörk, klar natt från omkring Kp ${x.first}`}${x.first > 3 ? `, lågt i ${way}` : ''}.${x.above !== null ? ` Från omkring Kp ${x.above} når det rakt över dig.` : ''}`);
    if (x.at3 && (x.above ?? 9) > 3) out.push(`En vanlig aktiv natt, Kp 3, når det ${high(x.at3.top)}.`);
    if (x.at5 && (x.above ?? 9) > 5) out.push(`En liten storm, Kp 5, når det ${high(x.at5.top)}.`);
    if (x.light) out.push(`Mellan ungefär ${date(x.light[0], 'sv-SE')} och ${date(x.light[1], 'sv-SE')} blir himlen för ljus.`);
    out.push(`Platsen ligger på ungefär ${Math.abs(x.mag).toFixed(0)} graders magnetisk bredd, som avgör mer än den vanliga breddgraden.`);
    return { title: `Norrsken i ${p.name} i natt: vart du ska titta och hur högt`, desc: `Var norrskenet syns från ${p.name} i natt: riktning, höjd, chans, moln och månljus, timme för timme.`, head: `Norrsken i ${n}`, out };
  }
  const which = x.south ? 'southern lights' : 'northern lights';
  out.push(x.first === null ? `From ${n} the ${which} show only in the very strongest storms.`
    : `From ${n} the ${which} can be seen on ${x.first <= 1 ? 'many dark, clear nights' : `a dark, clear night from about Kp ${x.first}`}${x.first > 3 ? `, low in the ${way}` : ''}.${x.above !== null ? ` From about Kp ${x.above} they reach overhead.` : ''}`);
  if (x.at3 && (x.above ?? 9) > 3) out.push(`On an ordinary active night, Kp 3, they reach ${high(x.at3.top)}.`);
  if (x.at5 && (x.above ?? 9) > 5) out.push(`In a minor storm, Kp 5, they reach ${high(x.at5.top)}.`);
  if (x.light) out.push(`From about ${date(x.light[0], 'en-GB')} to ${date(x.light[1], 'en-GB')} the sky stays too light.`);
  out.push(`The place lies at about ${Math.abs(x.mag).toFixed(0)} degrees of magnetic latitude, which matters more than the ordinary kind.`);
  return { title: `Aurora in ${p.name} tonight: where to look and how high`, desc: `Where the ${which} will be in the sky over ${p.name} tonight: direction, height, chance, cloud and moonlight, hour by hour.`, head: `The aurora from ${n}`, out };
}

const shell = readFileSync(new URL('index.html', dist), 'utf8');
const site = config.siteUrl.replace(/\/$/, '');
const urls: string[] = ['/'];
const names = { en: new Intl.DisplayNames(['en'], { type: 'region' }), sv: new Intl.DisplayNames(['sv'], { type: 'region' }) };
const index: Record<'en' | 'sv', Map<string, string[]>> = { en: new Map(), sv: new Map() };

function page(path: string, up: string, lang: 'en' | 'sv', title: string, desc: string, facts: string, data: string, other: string | null) {
  const alt = site && other ? `<link rel="alternate" hreflang="${lang === 'en' ? 'sv' : 'en'}" href="${site}${other}">` : '';
  const canon = site ? `<link rel="canonical" href="${site}${path}">${alt}<meta property="og:url" content="${site}${path}"><meta property="og:image" content="${site}/og.jpg">` : '';
  const html = shell
    .replace('<html lang="en">', `<html lang="${lang}" data-root="${up}" data-lang="${lang}"${data}>`)
    .replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace('<!--head-->', `${canon}<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">`)
    .replace('<!--facts-->', facts)
    .replace(/(src|href)="\.\//g, `$1="${up}`);
  const dir = new URL('.' + path, dist);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('index.html', dir), html);
  urls.push(path);
}

for (const [s, p] of chosen) {
  const x = facts(p), swedish = p.cc === 'SE' || ['Tromsø', 'Alta', 'Rovaniemi', 'Reykjavík', 'Narvik', 'Bodø', 'Svolvær', 'Inari'].includes(p.name);
  for (const lang of swedish ? (['en', 'sv'] as const) : (['en'] as const)) {
    const w = words(p, x, lang === 'sv'), path = lang === 'sv' ? `/sv/platser/${s}/` : `/places/${s}/`;
    page(path, lang === 'sv' ? '../../../' : '../../', lang, w.title, w.desc,
      `<h2>${w.head}</h2>${w.out.map((t) => `<p>${t}</p>`).join('')}`,
      ` data-at="${p.lat},${p.lon}" data-name="${esc(p.name)}"`,
      swedish ? (lang === 'sv' ? `/places/${s}/` : `/sv/platser/${s}/`) : null);
    const c = names[lang].of(p.cc)!, m = index[lang];
    m.set(c, [...(m.get(c) ?? []), `<a href="${s}/">${esc(p.name)}</a>`]);
  }
}
// A plain list of the places, so that every page is linked from somewhere.
for (const [lang, path, title] of [['en', 'places/', 'Aurora tonight, by place'], ['sv', 'sv/platser/', 'Norrsken i natt, ort för ort']] as const) {
  const body = [...index[lang]].sort((a, b) => a[0].localeCompare(b[0], lang)).map(([c, l]) => `<h2>${c}</h2><p>${l.join(', ')}</p>`).join('');
  writeFileSync(new URL(path + 'index.html', dist), `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="${lang === 'sv' ? '../../' : '../'}icon.svg"><title>${title}</title><style>body{margin:0 auto;padding:32px 20px 60px;max-width:46rem;background:#07090d;color:#d6dfe8;font:17px/1.7 system-ui,sans-serif}h1{color:#eef2f6;font-size:30px;line-height:1.2}h2{font-size:17px;color:#eef2f6;margin:28px 0 0}p{margin:4px 0}a{color:inherit;text-decoration-color:#56616c;text-underline-offset:3px}</style><p><a href="${lang === 'sv' ? '../../' : '../'}${lang === 'sv' ? '?lang=sv' : ''}">Aurora Here</a></p><h1>${title}</h1>${body}`);
  urls.push('/' + path);
}
if (site) {
  writeFileSync(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${site}${u}</loc></url>`).join('')}</urlset>`);
  writeFileSync(new URL('robots.txt', dist), `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
}
// The front page keeps its place for facts empty.
writeFileSync(new URL('index.html', dist), shell.replace('<!--facts-->', '').replace('<!--head-->', site ? `<link rel="canonical" href="${site}/"><meta property="og:image" content="${site}/og.jpg">` : ''));
console.log(`${urls.length} pages for ${chosen.size} places${site ? ', with a sitemap' : ' (no sitemap: siteUrl is empty)'}`);
