// After `vite build`: one page for each of a few hundred places, so that a search
// for "aurora in Tromsø tonight" can find one. The text on them is worked out by
// the same code as the site, and from pipeline/nights.json. Nothing here is committed.
// The tests give a folder and a site address of their own: node pipeline/pages.ts <folder> <address>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { config } from '../src/config.ts';
import { azEl, frameAt, magneticLat } from '../src/core/geo.ts';
import { lights } from '../src/core/ephemeris.ts';
import { KpOval, nearOval } from '../src/core/oval.ts';
import { fills } from '../src/core/outlook.ts';
import { SUBSTANTIAL, glow } from '../src/core/sky.ts';
import { DAY, HOUR, NIGHT, choose, type P, type Seen } from './choose.ts';
import { card, siteOf } from './card.ts';
import { FMI, thirds } from './record.ts';
import { lightsOf } from '../src/ui/strings.ts';

const [folder, address] = process.argv.slice(2);
const site = address === undefined ? siteOf(config.siteUrl) : siteOf(address, 'the address given to pipeline/pages.ts');
const root = new URL('../', import.meta.url), dist = folder ? pathToFileURL(folder.replace(/\/*$/, '/')) : new URL('dist/', root);
const chosen = choose();
interface Row { first: Seen | null; above: number | null; five: Seen | null; inside: boolean; nights: { all: number; high: [number, number]; low: [number, number] } | null }
const record = JSON.parse(readFileSync(new URL('nights.json', import.meta.url), 'utf8')) as { from: number; to: number; places: Record<string, Row> };
const unknown = [...chosen.keys()].filter((s) => !record.places[s]);
if (unknown.length) throw new Error(`Run node pipeline/nights.ts again: nothing in nights.json for ${unknown.join(', ')}`);

/** Hours of the night of a date with the Sun more than 10 degrees down. */
function darkHours(p: P, d: number): number {
  const f = frameAt(p.lat, p.lon), noon = Date.UTC(2027, 0, 1) + d * DAY + (12 - p.lon / 15) * HOUR;
  let n = 0;
  for (let q = 0; q < 96; q++) if (azEl(f, lights(noon + (q * HOUR) / 4).sun).el < -10) n++;
  return n / 4;
}
/** First and last day of the season in which no night gets that dark. */
function lightSeason(p: P): [number, number] | null {
  const bright: number[] = [];
  for (let d = 0; d < 365; d++) if (darkHours(p, d) === 0) bright.push(d);
  if (!bright.length) return null;
  // In the south the light season runs over the new year.
  let gap = 0, from = bright[0], to = bright[bright.length - 1];
  bright.forEach((d, i) => { const n = i ? d - bright[i - 1] : 0; if (n > gap && n > 1) { gap = n; from = d; to = bright[i - 1]; } });
  return [from, to];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const date = (d: number, loc: string) => new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(Date.UTC(2027, 0, 1) + d * DAY);

const names = { en: new Intl.DisplayNames(['en'], { type: 'region' }), sv: new Intl.DisplayNames(['sv'], { type: 'region' }) };
const WAY = {
  en: ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'],
  sv: ['norr', 'nordnordost', 'nordost', 'ostnordost', 'öster', 'ostsydost', 'sydost', 'sydsydost', 'söder', 'sydsydväst', 'sydväst', 'västsydväst', 'väster', 'västnordväst', 'nordväst', 'nordnordväst'],
};
/** Swedish says "på" an island and "i" a town, even a town whose name ends in -ö. */
const TOWN = /^(Malmö|Växjö|Umeå|Luleå)$/, island = (n: string) => /(ö|ön|holmen)$/.test(n) && !TOWN.test(n);
const JUNE = 171, MARCH = 78, DECEMBER = 354;

function words(p: P, x: Row, sv: boolean) {
  // Göteborg has an English name of its own; the rest are called the same in both.
  const called = !sv && p.other === 'Gothenburg' ? p.other : p.name, land = names[sv ? 'sv' : 'en'].of(p.cc)!;
  const n = esc(called), full = `${called}, ${p.region || land}`, south = p.lat < 0, out: string[] = [], { en: which, sv: sken } = lightsOf(south), Sken = sken[0].toUpperCase() + sken.slice(1);
  const num = (v: number) => v.toLocaleString(sv ? 'sv-SE' : 'en-GB'), fives = (v: number) => Math.max(5, Math.round(v / 5) * 5);
  const way = (az: number) => WAY[sv ? 'sv' : 'en'][Math.round(az / 22.5) % 16];
  const { first, above, five, nights, inside } = x, mag = Math.abs(magneticLat(p.lat, p.lon)).toFixed(1), light = lightSeason(p);
  const half = (h: number) => Math.round(h * 2) / 2, winter = half(darkHours(p, south ? JUNE : DECEMBER)), equinox = half(darkHours(p, MARCH));
  const range: [string, string] = [String(record.from), String(record.to)], season = light && ([date(light[0], sv ? 'sv-SE' : 'en-GB'), date(light[1], sv ? 'sv-SE' : 'en-GB')] as const);
  const allDay = winter >= 23.5;
  // The model counts hours of enough Kp, and that is more than people see. Say by how much where someone has counted.
  const fmi = p.cc === 'FI' ? FMI.find(([name]) => name === p.name) : undefined, few = fmi && fmi[3] < 5;
  const gap = fmi && nights
    ? sv
      ? `Det är modellens räkning. Meteorologiska institutet i Finland anger att ${sken} syns här ${few ? 'ungefär en mörk, klar natt i månaden, alltså 3 av hundra' : `under ungefär ${fmi[3]} av hundra mörka, klara nätter`}${nights.all > fmi[3] * 1.3 ? ', alltså färre' : ''}.`
      : `That is the model's count. The Finnish Meteorological Institute says aurora is seen here on ${few ? 'about one dark, clear night a month, or 3 in a hundred' : `about ${fmi[3]} in a hundred dark, clear nights`}${nights.all > fmi[3] * 1.3 ? ', which is fewer' : ''}.`
    : nearOval(p.lat, p.lon)
      ? sv
        ? `En timme med så högt Kp ger inte alltid ${sken}. I finska Lappland syns det enligt Meteorologiska institutet i Finland under ungefär hälften till tre fjärdedelar av de mörka, klara nätterna, och där räknar modellen till ungefär nio av tio.`
        : 'An hour of such a Kp does not always bring aurora. In Finnish Lapland the Finnish Meteorological Institute has it on about half to three quarters of dark, clear nights, where this model counts about nine in ten.'
      : sv ? `Moln och månljus är inte medräknade, så ${sken} syns under färre nätter än så.` : 'Cloud and moonlight are not counted, so aurora shows on fewer nights than that.';
  if (sv) {
    const at = `${island(p.name) ? 'på' : 'i'} ${n}`;
    if (inside) out.push(`${n} ligger innanför ${sken}sovalen. Där säger Kp lite om vad som syns, så här står ingen gräns. ${Sken} kan synas vilken mörk, klar natt som helst, även när det är lugnt närmare ekvatorn, ofta i ${south ? 'norr' : 'söder'}.`);
    else if (!first) out.push(`Så långt från polen räcker inte ens Kp 9 för att ${sken}et ska synas för ögat från ${n}, enligt den här modellen. En kamera kan fånga ett svagt sken lågt i ${south ? 'söder' : 'norr'}.`);
    else {
      out.push(first.kp <= 1 ? `Från ${n} kan ${sken}et vara starkt nog för ögat redan från Kp ${num(first.kp)}, enligt den här modellen.` : `Från ${n} blir ${sken}et starkt nog för ögat vid ungefär Kp ${num(first.kp)}, enligt den här modellen.`);
      if (above !== null && above <= first.kp) out.push(first.el >= 60 ? 'Då står det högt upp på himlen.' : 'Då står det rakt över dig.');
      else out.push(`Då är det starkast omkring ${fives(first.el)} grader upp i ${way(first.az)}.${above !== null ? ` Från ungefär Kp ${num(above)} står det rakt över dig.` : ' Rakt över dig står det inte ens vid Kp 9.'}`);
      if (nights) out.push(`Åren ${range[0]} till ${range[1]} var Kp högt nog för ögat, ungefär ${num(first.kp)} eller mer, i minst en timme under ${share(nights.all, true)} mörka nätter. Bästa året var ${nights.high[0]}, med ${share(nights.high[1], false)} ${Math.round(nights.high[1]) <= 1 ? 'sådan natt' : 'sådana nätter'} av hundra, och det sämsta ${nights.low[0]}, med ${share(nights.low[1], false)}. ${gap}`);
      if (five && first.kp < 5 && !fills(five)) out.push(`I en mindre geomagnetisk storm, Kp 5, är det starkast omkring ${fives(five.el)} grader upp i ${way(five.az)}${five.top > five.el + 10 ? ` och når upp till ${fives(five.top)} grader` : ''}.`);
    }
    out.push(`${allDay ? `Vid midvinter är det mörkt nog dygnet runt, och vid vårdagjämningen ungefär ${num(equinox)} timmar per natt.` : `Mörkt nog är det ungefär ${num(winter)} timmar per natt vid midvinter och ${num(equinox)} vid vårdagjämningen.`} ${season ? `Mellan ungefär ${season[0]} och ${season[1]} är himlen för ljus.` : 'Även mitt i sommaren blir det mörkt nog en stund.'}`);
    out.push(`${n} ligger på magnetisk latitud ${num(Number(mag))} grader. För ${sken} spelar den större roll än den vanliga latituden.`);
    return { title: `${Sken} ${island(p.name) ? 'på' : 'i'} ${p.name} i natt: vart du ska titta och hur högt`, desc: desc(out), head: `${Sken} ${at}`, short: called, out };
  }
  if (inside) out.push(`${n} lies inside the auroral oval. Kp says little about what shows there, so this page gives no limit. The ${which} can show on any dark, clear night, also when it is quiet nearer the equator, often in the ${south ? 'north' : 'south'}.`);
  else if (!first) out.push(`This far from the pole not even Kp 9 makes the ${which} bright enough for the eye from ${n}, by this model. A camera may catch a faint glow low in the ${south ? 'south' : 'north'}.`);
  else {
    out.push(first.kp <= 1 ? `From ${n} the ${which} can be bright enough for the eye from as low as Kp ${num(first.kp)}, by this model.` : `From ${n} the ${which} become bright enough for the eye at about Kp ${num(first.kp)}, by this model.`);
    if (above !== null && above <= first.kp) out.push(first.el >= 60 ? 'They then stand high in the sky.' : 'They then reach overhead.');
    else out.push(`They are then brightest about ${fives(first.el)} degrees up in the ${way(first.az)}.${above !== null ? ` From about Kp ${num(above)} they reach overhead.` : ' Not even Kp 9 brings them overhead.'}`);
    if (nights) out.push(`From ${range[0]} to ${range[1]} Kp was high enough for the eye, about ${num(first.kp)} or more, for at least an hour on ${share(nights.all, true)} dark nights. The best year was ${nights.high[0]}, with ${share(nights.high[1], false)} such ${Math.round(nights.high[1]) <= 1 ? 'night' : 'nights'} in a hundred, and the worst ${nights.low[0]}, with ${share(nights.low[1], false)}. ${gap}`);
    if (five && first.kp < 5 && !fills(five)) out.push(`In a minor geomagnetic storm, Kp 5, they are brightest about ${fives(five.el)} degrees up in the ${way(five.az)}${five.top > five.el + 10 ? `, reaching ${fives(five.top)} degrees` : ''}.`);
  }
  out.push(`${allDay ? `At midwinter it is dark enough all day and night, and at the ${south ? 'autumn' : 'spring'} equinox for about ${num(equinox)} hours a night.` : `It is dark enough for about ${num(winter)} hours a night at midwinter and ${num(equinox)} at the ${south ? 'autumn' : 'spring'} equinox.`} ${season ? `From about ${season[0]} to ${season[1]} the sky stays too light.` : 'Even at midsummer it gets dark enough for a while.'}`);
  out.push(`${n} lies at ${mag} degrees of magnetic latitude, which matters more than the ordinary kind.`);
  return { title: `Aurora in ${full} tonight: where to look and how high`, desc: desc(out), head: `The aurora from ${esc(full)}`, short: called, out };

  function share(v: number, whole: boolean): string {
    if (v < 1) return whole ? (sv ? 'färre än en av hundra' : 'fewer than one in a hundred') : v < 0.05 ? (sv ? 'inga' : 'none') : sv ? 'färre än en' : 'fewer than one';
    return whole ? (sv ? `ungefär ${Math.round(v)} av hundra` : `about ${Math.round(v)} in a hundred`) : String(Math.round(v));
  }
}
/** The first sentences that fit what a search engine shows. */
function desc(out: string[]): string {
  let d = '';
  for (const t of out.join(' ').split(/(?<=\.) (?=[A-ZÅÄÖ])/)) { if (d && d.length + t.length > 155) break; d += (d ? ' ' : '') + t; }
  return d.replace(/&amp;/g, '&');
}

/** Does what the page says of a Kp hold in the model's sky? Looked up again here, finer than survey() does it. */
function check(p: P, s: Seen | null, over: boolean | null) {
  if (!s) return;
  const f = frameAt(p.lat, p.lon), oval = new KpOval(s.kp, lights(NIGHT + s.hour * HOUR).sun);
  let max = 0, el = 0, az = 0;
  for (let e = 2; e < 90; e += 2) for (let a = 0; a < 360; a += 5) { const k = glow(oval, f, a, e); if (k > max) { max = k; el = e; az = a; } }
  const up = glow(oval, f, 0, 90), there = glow(oval, f, s.az, s.el), turn = Math.abs(((s.az - az + 540) % 360) - 180);
  if (up > max) { max = up; el = 90; }
  if (there < 0.8 * max || Math.abs(s.el - el) > 8 || (el < 60 && turn > 35 && there < 0.9 * max)) throw new Error(`${p.name}, Kp ${s.kp}: the page says ${s.el} degrees up at ${s.az}, the model is brightest ${el} up at ${az}`);
  if (over !== null && over !== (up >= max * SUBSTANTIAL || s.el >= 60) && Math.abs(up / max - SUBSTANTIAL) > 0.03) throw new Error(`${p.name}, Kp ${s.kp}: overhead is ${over ? '' : 'not '}said, and holds ${(up / max).toFixed(2)} of the brightest`);
}
/** The share of days in the record on which Kp reached this, in per cent. */
const record3 = thirds(), reached = new Map<number, number>();
function days(kp: number): number {
  let n = reached.get(kp);
  if (n === undefined) {
    let hit = 0;
    for (let d = 0; d < record3.length; d += 8) if (record3.subarray(d, d + 8).some((x) => x >= kp * 3)) hit++;
    reached.set(kp, (n = (800 * hit) / record3.length));
  }
  return n;
}
/** The sentence with the nights must name the Kp they were counted for, and that Kp must be common enough for them. */
function checkCount(p: P, x: Row, text: string) {
  if (!x.nights || !x.first) return;
  const said = /(?:for the eye, about|för ögat, ungefär) ([\d.,]+) (?:or more|eller mer)/.exec(text)?.[1], kp = Number(said?.replace(',', '.'));
  if (!said || kp !== x.first.kp) throw new Error(`${p.name}: the nights are for Kp ${x.first.kp}, and the page says ${said ?? 'none'}`);
  // An hour needs half a step less at some times of the year, and a night takes in parts of two days.
  if (x.nights.all > 1.5 * days(kp - 0.5) + 0.5) throw new Error(`${p.name}: ${x.nights.all} nights in a hundred, but Kp ${kp} came on ${days(kp).toFixed(1)} days in a hundred`);
}
const shell = readFileSync(new URL('index.html', dist), 'utf8');
const urls: string[] = ['/'];
const index: Record<'en' | 'sv', Map<string, string[]>> = { en: new Map(), sv: new Map() };

/** Each page names itself and its twin in the other language. */
const alternates = (path: string, lang: 'en' | 'sv', other: string) => (site
  ? `<link rel="alternate" hreflang="${lang}" href="${site}${path}"><link rel="alternate" hreflang="${lang === 'en' ? 'sv' : 'en'}" href="${site}${other}">` : '');

function page(path: string, up: string, lang: 'en' | 'sv', title: string, desc: string, facts: string, data: string, head: string, other: string | null, south: boolean) {
  const alt = other ? alternates(path, lang, other) : '';
  const html = shell
    .replace('<html lang="en">', `<html lang="${lang}" data-root="${up}" data-lang="${lang}"${data}>`)
    .replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace('<!--head-->', card({ site, path, up, lang, title: esc(title), desc: esc(desc), alternates: alt }))
    .replace('<!--facts-->', facts)
    .replace(/(<h1 [^>]*>)[^<]*/, `$1${head}`)
    .replace(/(src|href)="\.\//g, `$1="${up}`);
  // The lights have another name on the other side of the equator.
  const wrong = Object.values(lightsOf(!south)).find((w) => html.toLowerCase().includes(w));
  if (wrong) throw new Error(`${path} says ${wrong}`);
  const dir = new URL('.' + path, dist);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('index.html', dir), html);
  urls.push(path);
}

// A Swedish page for every place in Sweden, and for those abroad that Swedes travel to.
const VISITED = ['Tromsø', 'Alta', 'Narvik', 'Bodø', 'Svolvær', 'Kirkenes', 'Rovaniemi', 'Inari', 'Levi', 'Saariselkä', 'Kilpisjärvi', 'Reykjavík', 'Akureyri', 'Longyearbyen'];
const texts = new Set<string>();
let same = 0;
for (const [s, p] of chosen) {
  const x = record.places[s];
  if (!x.inside) { check(p, x.first, x.first && x.above !== null && x.above <= x.first.kp); check(p, x.five, x.five && fills(x.five)); }
  const swedish = p.cc === 'SE' || VISITED.includes(p.name);
  const slug = { sv: s, en: s === 'goteborg' ? 'gothenburg' : s }, path = { sv: `/sv/platser/${slug.sv}/`, en: `/places/${slug.en}/` };
  for (const lang of swedish ? (['en', 'sv'] as const) : (['en'] as const)) {
    const w = words(p, x, lang === 'sv');
    checkCount(p, x, w.out.join(' '));
    if (lang === 'en') {
      // Two places a little apart can come out the same to the last figure: the larger one keeps the page.
      const text = w.out.join(' ').split(esc(w.short)).join('');
      if (texts.has(text)) { same++; break; }
      texts.add(text);
    }
    page(path[lang], lang === 'sv' ? '../../../' : '../../', lang, w.title, w.desc,
      `<h2>${w.head}</h2>${w.out.map((t) => `<p>${t}</p>`).join('')}`,
      ` data-at="${p.lat},${p.lon}" data-name="${esc(w.short)}"`, w.head, swedish ? path[lang === 'sv' ? 'en' : 'sv'] : null, p.lat < 0);
    const c = names[lang].of(p.cc)!, m = index[lang];
    m.set(c, [...(m.get(c) ?? []), `<a href="${slug[lang]}/">${esc(w.short)}</a>${p.region ? ` (${esc(p.region)})` : ''}`]);
  }
}
// A plain list of the places, so that every page is linked from somewhere.
const LISTS = {
  en: { path: '/places/', up: '../', title: 'Aurora tonight, by place', desc: 'Pages for places where aurora can be seen: which Kp each one needs, where to look, and tonight’s outlook.', home: '', other: 'På svenska', places: 'Places', changed: 'Changed here: a selection, with some names of our own.' },
  sv: { path: '/sv/platser/', up: '../../', title: 'Norrsken i natt, ort för ort', desc: 'Sidor för orter där norrsken kan synas: vilket Kp som krävs, vart du ska titta och hur det ser ut i natt.', home: '?lang=sv', other: 'In English', places: 'Orter', changed: 'Ändrat här: ett urval, med några egna namn.' },
};
for (const lang of ['en', 'sv'] as const) {
  const l = LISTS[lang], twin = LISTS[lang === 'en' ? 'sv' : 'en'];
  const body = [...index[lang]].sort((a, b) => a[0].localeCompare(b[0], lang)).map(([c, v]) => `<h2>${c}</h2><p>${v.join(', ')}</p>`).join('');
  writeFileSync(new URL('.' + l.path + 'index.html', dist), `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="${l.up}icon.svg"><title>${l.title}</title><meta name="description" content="${l.desc}">${card({ site, path: l.path, up: l.up, lang, title: l.title, desc: l.desc, alternates: alternates(l.path, lang, twin.path) })}<style>body{margin:0 auto;padding:32px 20px 60px;max-width:46rem;background:#07090d;color:#d6dfe8;font:17px/1.7 system-ui,sans-serif}h1{color:#eef2f6;font-size:30px;line-height:1.2}h2{font-size:17px;color:#eef2f6;margin:28px 0 0}p{margin:4px 0}a{color:inherit;text-decoration-color:#56616c;text-underline-offset:3px}nav{display:flex;gap:20px}</style><nav><a href="${l.up}${l.home}">Aurora Here</a><a href="${l.up}${twin.path.slice(1)}" hreflang="${lang === 'en' ? 'sv' : 'en'}">${l.other}</a></nav><h1>${l.title}</h1>${body}<p style="margin-top:40px">${l.places}: <a href="https://www.geonames.org/">GeoNames</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. ${l.changed}</p>`);
  urls.push(l.path);
}
if (site) {
  writeFileSync(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${site}${u}</loc></url>`).join('')}</urlset>`);
  writeFileSync(new URL('robots.txt', dist), `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
}
// The front page keeps its place for facts empty.
const front = (re: RegExp) => re.exec(shell)![1];
writeFileSync(new URL('index.html', dist), shell.replace('<!--facts-->', '')
  .replace('<!--head-->', card({ site, path: '/', up: '', lang: 'en', title: front(/<title>(.*?)<\/title>/), desc: front(/<meta name="description" content="([^"]*)/) })));
console.log(`${urls.length} pages for ${chosen.size - same} places, ${same} left out as the same as another${site ? ', with a sitemap' : ' (no sitemap: siteUrl is empty)'}`);
