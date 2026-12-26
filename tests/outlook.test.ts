import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { cloudAt, kpAt, parseKp, parseMetNorway, type CloudStep, type KpStep } from '../src/core/feeds.ts';
import { lights } from '../src/core/ephemeris.ts';
import { HOUR, answer, bestWindow, byEye, liveShare, mapShare, nextDark, nights, nothingToSee, pastNight, outcomeOf, outlook, slotAt, through, type Inputs, type Night } from '../src/core/outlook.ts';
import { KpOval } from '../src/core/oval.ts';
import { Grid, parseOvation } from '../src/core/ovation.ts';
import { frameAt } from '../src/core/geo.ts';
import { glow } from '../src/core/sky.ts';
import { brief, evening, localeOf, minute, quarter, word, type Clock } from '../src/ui/nights.ts';
import { en, lightsOf, sv, type Telling } from '../src/ui/strings.ts';
import { REFERENCES } from './places.ts';
import { json } from './helpers.ts';

const T = Date.parse('2026-12-24T17:00:00Z');
const steady = (kp: number): KpStep[] => Array.from({ length: 40 }, (_, i) => ({ t: T - 24 * HOUR + i * 3 * HOUR, kp, forecast: i > 8 }));
const at = (lat: number, lon: number, kp: number, more: Partial<Inputs> = {}): Inputs => ({ lat, lon, now: T, live: null, kp: steady(kp), clouds: [], ...more });
const ctx: Telling = { time: (t) => new Date(quarter(t)).toISOString().slice(11, 16), hour: (t) => new Date(quarter(t)).getUTCHours(), night: () => 'Friday night', word: (i) => (i ? 'day' : 'tonight'), past: false, south: false };
const tell = (inp: Inputs) => answer(outlook(inp), inp.now)!;

test('Kp and cloud files are read', () => {
  const kp = parseKp(json('noaa/kp-forecast.json'));
  assert.ok(kp.length > 60 && kp.some((k) => k.forecast) && kp.some((k) => !k.forecast));
  assert.throws(() => parseKp({}));
  const steps = parseMetNorway(json('met-umea.json'));
  assert.ok(steps.length > 60 && steps.every((s) => s.cover >= 0 && s.cover <= 1));
  assert.throws(() => parseMetNorway({}));
});

test('values between forecast steps are eased, and outside them admitted as unknown', () => {
  const k: KpStep[] = [{ t: 0, kp: 2, forecast: true }, { t: 3 * HOUR, kp: 4, forecast: true }];
  assert.equal(kpAt(k, 3 * HOUR).kp, 3);
  assert.equal(kpAt(k, 7 * HOUR).beyond, true);
  const c = [{ t: 0, cover: 0 }, { t: 6 * HOUR, cover: 1 }];
  assert.equal(cloudAt(c, 3 * HOUR), 0.5);
  assert.equal(cloudAt(c, 7 * HOUR), null);
  assert.equal(cloudAt([], 0), null);
});

test('the fitted oval moves towards the equator and brightens with Kp', () => {
  const sun = lights(T).sun;
  const edge = (kp: number) => { const o = new KpOval(kp, sun); for (let a = 40; a < 80; a += 0.25) if (o.at(a, 105) >= 10) return a; return 90; };
  for (let k = 1; k < 9; k++) assert.ok(edge(k + 1) < edge(k), `Kp ${k}`);
  assert.ok(new KpOval(8, sun).at(65, 105) > new KpOval(2, sun).at(65, 105));
  assert.equal(new KpOval(9, sun).at(0, 0), 0);
});

test('outcomes', () => {
  const look = { az: 0, el: 10, top: 15, kR: 5, margin: 5 };
  assert.equal(outcomeOf(look, 0.9, -30), 'low');
  assert.equal(outcomeOf({ ...look, top: 45 }, 0.9, -30), 'high');
  assert.equal(outcomeOf({ ...look, el: 70, top: 90 }, 0.9, -30), 'overhead');
  assert.equal(outcomeOf({ ...look, top: 90 }, 0.9, -30), 'overhead');
  assert.equal(outcomeOf({ ...look, kR: 1.5, margin: 0.5 }, 0.9, -30), 'camera');
  assert.equal(outcomeOf({ ...look, kR: 0.05, margin: 0.05 }, 0.9, -30), 'none');
  assert.equal(outcomeOf(look, 0.9, -3), 'light');
});

test('ordinary nights: Tromsø sees it, Umeå looks north, Rome does not', () => {
  const tromso = tell(at(69.65, 18.96, 4)), umea = tell(at(63.83, 20.26, 4)), rome = tell(at(41.9, 12.5, 4));
  assert.ok(byEye(tromso) && tromso.chance > 0.5, `Tromsø ${tromso.chance}`);
  assert.ok(umea.chance > 0.5 && (umea.az < 25 || umea.az > 335), JSON.stringify(umea));
  assert.equal(rome.outcome, 'none');
  assert.ok(tell(at(63.83, 20.26, 1)).chance < umea.chance);
});

test('a past night goes by the date on which it began at the place', () => {
  const map = JSON.parse(readFileSync(new URL('../public/data/replay/index.json', import.meta.url), 'utf8'))[0].at;
  assert.equal(new Date(map).toISOString(), '2026-01-20T16:52:00.000Z');
  const places: [string, number, number, string, number][] = [
    // The map's time is the morning of the 20th in the west of North America, and the small hours of the 21st in the far east.
    ['Fairbanks', 64.84, -147.72, 'America/Anchorage', 19], ['Nome', 64.5, -165.41, 'America/Nome', 19], ['Dawson', 64.06, -139.43, 'America/Dawson', 19], ['Inuvik', 68.36, -133.72, 'America/Inuvik', 19],
    // In Whitehorse that night was over when the map was made, so the next one is shown.
    ['Whitehorse', 60.72, -135.05, 'America/Whitehorse', 20], ['Vancouver', 49.25, -123.12, 'America/Vancouver', 20], ['Reykjavík', 64.15, -21.94, 'Atlantic/Reykjavik', 20], ['Umeå', 63.83, 20.26, 'Europe/Stockholm', 20], ['Longyearbyen', 78.22, 15.65, 'Arctic/Longyearbyen', 20],
    ['Yakutsk', 62.03, 129.73, 'Asia/Yakutsk', 20], ['Hobart', -42.88, 147.33, 'Australia/Hobart', 20], ['Invercargill', -46.41, 168.35, 'Pacific/Auckland', 21], ['Ushuaia', -54.8, -68.3, 'America/Argentina/Ushuaia', 20],
  ];
  for (const [name, lat, lon, timeZone, date] of places) {
    const n = pastNight(lat, lon, map);
    assert.equal(Number(new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric' }).format(n.start)), date, name);
    // The same night as the replay shows there.
    assert.equal(outlook({ lat, lon, now: map, live: null, kp: [{ t: map, kp: 7, forecast: false }], clouds: [], past: true })[0].start, n.start, name);
  }
});

test('south of the equator it is the southern oval, in the south', () => {
  const a = tell(at(-46.4, 168.35, 7, { now: Date.parse('2026-12-25T06:00:00Z') }));
  assert.ok(a.az > 135 && a.az < 225 && a.chance > 0.3, JSON.stringify(a));
});

test('the midnight sun hides it, and polar night has a night all the same', () => {
  const june = Date.parse('2026-06-21T12:00:00Z');
  assert.equal(tell(at(69.65, 18.96, 5, { now: june })).outcome, 'light');
  const back = new Date(nextDark(63.83, 20.26, june)!);
  assert.ok(back.getUTCMonth() === 7 && back.getUTCDate() < 10, `dark again in Umeå ${back.toISOString()}`);
  const polar = nights(78.2, 15.6, T);
  assert.equal(polar.length, 3);
  assert.ok(polar[0].end - polar[0].start > 23 * HOUR);
});

test('nights are in order, end at sunrise and do not overlap', () => {
  for (const [lat, lon] of [[63.8, 20.3], [-46, 168], [64.8, -147.7], [51.5, 0], [40, 180]]) {
    const n = nights(lat, lon, T);
    assert.equal(n.length, 3);
    n.forEach((x, i) => {
      assert.ok(x.end > x.start && x.end > T);
      if (i) assert.ok(x.start >= n[i - 1].end);
    });
  }
});

/** Cloud all through but for some hours, counted from T. */
const cloudy = (gap: [number, number] | null, cover = 0.97) => Array.from({ length: 90 }, (_, i) => ({ t: T - 5 * HOUR + i * HOUR, cover: gap && i - 5 >= gap[0] && i - 5 <= gap[1] ? 0 : cover }));

/** The same nights under another cloud forecast, without working out the aurora again. */
const overcast = (all: Night[], clouds: CloudStep[]) =>
  all.map((n) => ({ ...n, slots: n.slots.map((x) => { const cloud = cloudAt(clouds, x.t); return { ...x, cloud, chance: x.chance * through(cloud) }; }) }));

test('cloud lowers the chance and says so', () => {
  const clear = tell(at(69.65, 18.96, 5)), grey = tell(at(69.65, 18.96, 5, { clouds: cloudy(null, 1) }));
  assert.ok(grey.chance < 0.1 * clear.chance && grey.hidden && byEye(grey));
  const say = en.answer(grey, ctx);
  assert.equal(say.headline, 'Cloud will probably hide it tonight.');
  assert.match(say.detail, /^Behind the cloud/);
});

test('a clear gap between clouds becomes the window', () => {
  const n = outlook(at(69.65, 18.96, 5, { clouds: cloudy([4, 6]) }))[0], w = bestWindow(n, T)!;
  assert.ok(w.from >= T + 3 * HOUR && w.to <= T + 7 * HOUR, `${new Date(w.from)} to ${new Date(w.to)}`);
});

test('bright behind cloud with a late, faint gap is told as cloud, not as a faint night', () => {
  let spells = 0;
  for (const [lat, lon] of [[69.65, 18.96], [63.83, 20.26]]) {
    const plain = outlook(at(lat, lon, 4, { past: true }));
    for (let gap = 1; gap < 16; gap++) {
      // The dark hours only: a gap in the morning light is no gap.
      const a = answer(overcast(plain, cloudy([gap - 1, gap + 1])), T)!, text = en.answer(a, ctx);
      assert.ok(byEye(a), `${lat}, gap at ${gap}: ${text.headline}`);
      assert.doesNotMatch(text.headline, /[Tt]oo faint|[Tt]oo weak|Not from/);
      if (a.spell !== null) { spells++; assert.match(text.detail, /A clear spell around \d\d:\d\d, when it will be faint/); }
    }
  }
  assert.ok(spells > 3, `${spells} nights with a faint clear spell`);
});

// Judged here from the brightness, the Sun and the cloud alone, with the limits
// written out, so that a change of them in the code does not go unseen.
const canSee = (x: Night['slots'][number]) => x.sun < -6 && x.look.margin >= 1;
const isClear = (x: Night['slots'][number]) => (x.cloud ?? 0) <= 0.75;
/** What each kind of headline promises, and the words for the chance that may stand beside it. */
const VERBS: [RegExp, RegExp, string[]][] = [
  [/^Look /, /^Titta /, ['good', 'fair']],
  [/^It may (still )?show faintly/, /^Det kan (fortfarande )?synas svagt/, ['fair', 'slim']],
  [/^Moonlight will probably/, /^Månljuset dränker det troligen/, ['slim', 'hardly']],
  [/^Cloud will/, /^Moln döljer/, ['slim', 'hardly', '']],
  [/^(Probably too faint|Too weak|Not from here|Hard to say|No forecast|It does not get dark|Nothing more)/, /^(Troligen för svagt|För svagt|Inte härifrån|Svårt att säga|Ingen prognos|Det blir inte|Inget mer)/, ['']],
];
const WORDS: [RegExp, string][] = [[/(good chance|god chans)/i, 'good'], [/(fair chance|viss chans)/i, 'fair'], [/(slim chance|liten chans)/i, 'slim'], [/(hardly any chance|knappt någon chans)/i, 'hardly']];
/** Each headline in the text, also the one of the next night, against the word that follows it. */
function agrees(text: string, lang: 'en' | 'sv', real: number, what: string): string {
  const parts = text.split(/(?<=\.) /), verb = (p: string) => VERBS.find((v) => v[lang === 'en' ? 0 : 1].test(p));
  // "Cloud will probably hide the brightest hours" is a remark, not a headline.
  const heads = parts.map((p, i) => ({ i, v: /brightest hours/.test(p) ? undefined : verb(p) })).filter((x) => x.v);
  assert.equal(heads[0]?.i, 0, `${what}: no known verb`);
  let last = '';
  heads.forEach(({ i, v }, k) => {
    const own = parts.slice(i, heads[k + 1]?.i).join(' '), found = WORDS.filter(([r]) => r.test(own)).map(([, w]) => w);
    last = found[0] ?? '';
    assert.ok(found.length < 2 && v![2].includes(last), `${what}: "${parts[i]}" beside "${last}"`);
  });
  // And the word itself is that of the best hour the strip has.
  if (last) assert.equal(last, real >= 0.6 ? 'good' : real >= 0.3 ? 'fair' : real >= 0.05 ? 'slim' : 'hardly', what);
  return last;
}
const day = (s: string) => Date.parse(s);
const MOMENTS: [string, number, number][] = [
  // When it is asked, Kp for the night going on, Kp for the next.
  ['an evening under a full Moon', day('2026-12-24T17:00:00Z'), 0], ['an evening without a Moon', day('2027-01-07T17:00:00Z'), 0],
  ['the small hours, the next night stronger', day('2027-03-20T00:15:00Z'), 3], ['the small hours, the next night weaker', day('2027-03-08T01:30:00Z'), -3],
  ['an hour before dawn', day('2027-01-07T05:00:00Z'), 2],
];

test('the sentence never contradicts the strip, on any night, and says which night it means', () => {
  let cases = 0, nexts = 0;
  const beside: Record<string, number> = {}, offered = { yes: 0, no: 0 };
  const said = { en: new Set<string>(), sv: new Set<string>() };
  for (const [moment, now, step] of MOMENTS) for (const lat of [-46, 52, 56, 60, 64, 67, 70, 78]) for (const kp of [0, 1.5, 3, 5, 8]) {
    const lon = lat < 0 ? 168 : 19, asked = lat < 0 ? now - 10 * HOUR : now;
    const list = Array.from({ length: 24 }, (_, i) => ({ t: asked - 24 * HOUR + i * 3 * HOUR, kp: Math.max(0, Math.min(9, i < 11 ? kp : kp + step)), forecast: i > 8 }));
    const plain = outlook({ lat, lon, now: asked, live: null, kp: list, clouds: [], count: step ? 2 : 1 });
    const over = (gap: [number, number] | null, cover = 0.97) => cloudy(gap, cover).map((c) => ({ ...c, t: c.t - T + asked }));
    // Cloud all night but for a quarter of an hour, as over Tromsø on 24 December.
    const notch = (t: number, cover: number) => { const c = [-1, 0, 1, 2].map((k) => ({ t: t + (k * HOUR) / 4, cover: k === 0 || k === 1 ? cover : 0.97 })); return [{ t: asked - 5 * HOUR, cover: 0.97 }, ...c, { t: asked + 84 * HOUR, cover: 0.97 }]; };
    const patterns = [[], over(null), over(null, 0.5), over(null, 0), over([1, 2]), over([4, 6]), over([7, 9]), over([10, 12]), over([5, 5]), over([0, 6]), over([9, 20]), over(null, 0).slice(0, 9),
      ...[0.3, 0.4, 0.6, 0.7, 0.75].map((c) => over(null, c)), over([3, 4], 0.6), over([8, 8], 0.8), ...[2, 5, 8, 11].map((h) => notch(asked + h * HOUR, 0)), ...[2, 5, 8].map((h) => notch(asked + h * HOUR, 0.6)), notch(asked + 6 * HOUR, 0.7)];
    for (const [n, clouds] of patterns.entries()) {
      const all = overcast(plain, clouds), a = answer(all, asked)!, slots = all[a.night].slots.filter((x) => x.t >= asked - HOUR / 8 && x.sun < -6);
      const text = en.answer(a, ctx), what = `${moment}, lat ${lat}, Kp ${kp}, pattern ${n}: ${text.headline} ${text.detail}`;
      const good = slots.filter((x) => canSee(x) && isClear(x)), bright = slots.some(canSee);
      cases++;
      const top = Math.max(0, ...good.map((x) => x.chance));
      if (top >= 0.3) assert.ok(byEye(a) && !a.hidden && !a.doubt, `${what}, though ${good.length} slots are bright and clear`);
      else if (good.length) assert.ok(byEye(a) && (a.hidden ? a.gap : a.doubt), `${what}, though the best chance is ${top.toFixed(2)}`);
      else if (bright) assert.ok(byEye(a) && a.hidden, `${what}, though it is bright behind the cloud`);
      else assert.ok(!byEye(a), `${what}, though nothing is bright`);
      // And every moment it points to is one the strip shows as bright and clear.
      const told = a.hidden ? a.gap : a;
      if (byEye(a) && told) for (const x of slots) if (x.t >= told.from && x.t <= told.to) assert.ok(good.includes(x), `${what}, at ${ctx.time(x.t)}`);
      // "Too faint" and "not from here" are for when the page itself gives it little chance.
      if (/too faint|Too weak|Not from/i.test(text.headline)) assert.ok(slots.every((x) => x.chance < 0.15), `${what}, though the chance is up to ${Math.max(...slots.map((x) => x.chance)).toFixed(2)}`);
      if (/too far away/.test(text.detail)) assert.ok(Math.abs(lat) < 62, what);
      // The night going on comes first, and the next one is called by its name.
      if (a.night === 1) {
        nexts++;
        const left = all[0].slots.filter((x) => x.t >= asked - HOUR / 8 && x.sun < -6);
        assert.ok(!left.some((x) => canSee(x) && isClear(x)), `${what}, though something is left of this night`);
        if (left.length) assert.ok(a.rest === (left.some((x) => x.chance / through(x.cloud) >= 0.15) ? 'cloud' : 'nothing'), what);
        assert.match(`${text.headline} ${text.detail}`, /on Friday night/, what);
      }
      // The past night is offered beside a headline that has nothing to show, and beside no other.
      const alone = en.answer({ ...a, rest: null }, ctx).headline, bare = /^(Cloud will|Moonlight will|Probably too faint|Too weak|Not from here|It does not get dark)/.test(alone);
      assert.ok(bare || /^(Look|It may|Hard to say)/.test(alone), alone);
      assert.equal(nothingToSee(a), bare, `${what} | ${alone}`);
      offered[bare ? 'yes' : 'no']++;
      for (const s of [en, sv]) {
        const h = s.answer(a, { ...ctx, night: () => (s === en ? 'Friday night' : 'Fredag kväll') });
        assert.match(h.headline, s === en ? /tonight|\bnow\b|rest of the night|on Friday night|still show/ : /i natt|i kväll|\bnu\b|av natten|på fredag kväll/, `${what} | ${h.headline}`);
        const best = a.hidden ? (a.gap?.chance ?? 0) : a.chance, word = agrees(`${h.headline} ${h.detail}`, s.code, best, `${what} | ${h.headline} ${h.detail}`);
        if (a.outcome !== 'inside') assert.ok(Math.abs(best - Math.max(0, ...slots.filter((x) => isClear(x) && (byEye(a) ? canSee(x) : x.outcome === a.outcome)).map((x) => x.chance))) < 1e-9 || a.outcome === 'camera' || a.outcome === 'none' || a.hidden, what);
        beside[`${s.code} ${h.headline.split(' ').slice(0, 2).join(' ')}: ${word || 'no word'}`] = (beside[`${s.code} ${h.headline.split(' ').slice(0, 2).join(' ')}: ${word || 'no word'}`] ?? 0) + 1;
        for (const [, x, y] of `${h.headline} ${h.detail}`.matchAll(/(\d\d:\d\d) (?:to|and|och) (\d\d:\d\d)/g)) { const m = (z: string) => Number(z.slice(0, 2)) * 60 + Number(z.slice(3)); assert.ok((m(y) - m(x) + 1440) % 1440 >= 30, `${what} | ${h.headline} ${h.detail}`); }
        const bare = `${h.headline} ${h.detail}`.replace(/\d+:\d\d/g, '0').replace(/\d+/g, 'N');
        if (moment.includes('small') || moment.includes('dawn')) for (const morning of [false, true]) said[s.code].add(s.answer(a, { ...ctx, word: (i) => (morning ? (i ? 'tonight' : 'morning') : i ? 'day' : 'tonight'), night: () => (s === en ? 'Friday night' : 'Fredag kväll') }).headline.replace(/\d\d:\d\d/g, '00:00').replace(/(Look|mot) (north|south|norr|söder|\w+(?:east|west|ost|väst))\b/, '$1 $2'));
        assert.doesNotMatch(bare, /undefined|NaN/);
      }
    }
  }
  if (process.env.SAID) console.log(beside);
  if (process.env.SAID) console.log([...said.en].sort().join('\n') + '\n\n' + [...said.sv].sort().join('\n'));
  assert.equal(cases, MOMENTS.length * 8 * 5 * 27);
  assert.ok(offered.yes > 1000 && offered.no > 1000, JSON.stringify(offered));
  assert.ok(nexts > 50, `${nexts} answers about the next night`);
});

test('in the small hours the headline is about the night going on', () => {
  // The reviewer's case: Umeå at 01:15 on 20 March, Kp 2 now and 5 the next evening.
  const now = day('2027-03-20T00:15:00Z');
  const kp = Array.from({ length: 24 }, (_, i) => ({ t: now - 24 * HOUR + i * 3 * HOUR, kp: i < 11 ? 0.3 : 5, forecast: i > 8 }));
  const a = answer(outlook({ lat: 63.83, lon: 20.26, now, live: null, kp, clouds: [], count: 2 }), now)!;
  const night = (s: typeof en) => ({ ...ctx, night: () => (s === en ? 'Saturday night' : 'Lördag kväll') });
  assert.equal(a.night, 1);
  assert.equal(en.answer(a, night(en)).headline, 'Nothing more for the eye tonight.');
  assert.match(en.answer(a, night(en)).detail, /^Look (up|\w+) on Saturday night, \d\d:\d\d to \d\d:\d\d\./);
  assert.equal(sv.answer(a, night(sv)).headline, 'Inget mer för ögat i natt.');
  assert.match(sv.answer(a, night(sv)).detail, /^Titta (uppåt|mot \w+) på lördag kväll, mellan \d\d:\d\d och \d\d:\d\d\./);
});

/** What a night is called, from the clock and its deepest hour alone, in no way that src/ui/nights.ts does it. */
function called(n: Night, now: number, hourOf: (t: number) => number, dayOf: (t: number) => string): string {
  const deep = n.slots.reduce((a, x) => (x.sun < a.sun ? x : a)).t, hour = hourOf(now);
  if (deep <= now) return hour >= 4 && hour < 15 ? 'morning' : 'tonight';
  if (deep - now < (hour < 4 ? 8 : 24) * HOUR) return 'tonight';
  return dayOf(deep - 11 * HOUR).toLowerCase();
}
/** Each name of a night in a text, in order. */
const NAMES = {
  en: /this morning|for the morning|later tonight|tonight|rest of the night|(\w+) night(?= looks)|on (\w+) night/gi,
  sv: /på morgonen|för morgonen|i kväll och i natt|senare i natt|i natt|i kväll|resten av natten|på (\S+) kväll|(\S+) kväll(?= ser)/gi,
};
const named = (text: string, lang: 'en' | 'sv') => [...text.matchAll(NAMES[lang])].map((m) => (m[1] ?? m[2] ?? (/morn|morg/i.test(m[0]) ? 'morning' : 'tonight')).toLowerCase());

test('by the clock at the place: every night in the text goes by its right name', () => {
  const walks: [string, number, number, string, string, number, number][] = [
    ['Tromsø, January', 69.65, 18.96, 'Europe/Oslo', '2027-01-06T23:00:00Z', 2, 4], ['Umeå, March', 63.83, 20.26, 'Europe/Stockholm', '2027-03-19T23:00:00Z', 0.3, 5],
    ['Longyearbyen, no day', 78.22, 15.65, 'Europe/Oslo', '2027-01-06T23:00:00Z', 3, 3], ['Tromsø, no night', 69.65, 18.96, 'Europe/Oslo', '2027-06-20T22:00:00Z', 4, 4],
    ['Hobart, June', -42.88, 147.33, 'Australia/Hobart', '2027-06-09T14:00:00Z', 7, 8],
    // Midwinter, when the coming night begins before noon.
    ['Kirkenes, December', 69.73, 30.05, 'Europe/Oslo', '2026-12-26T23:00:00Z', 3.67, 3.67], ['Tromsø, December', 69.65, 18.96, 'Europe/Oslo', '2026-12-26T23:00:00Z', 3.67, 3.67],
    ['Longyearbyen, December', 78.22, 15.65, 'Europe/Oslo', '2026-12-26T23:00:00Z', 3.67, 3.67], ['Utqiagvik, December', 71.29, -156.79, 'America/Anchorage', '2026-12-27T09:00:00Z', 3.67, 3.67],
  ];
  let names = 0;
  for (const [place, lat, lon, zone, from, low, high] of walks) for (let q = 0; q < 96; q++) {
    if (q % 4 && (q < 40 || q > 51)) continue; // every quarter around noon, else every hour
    const now = day(from) + (q * HOUR) / 4;
    const kp = Array.from({ length: 40 }, (_, i) => ({ t: day(from) + (i - 9) * 3 * HOUR, kp: i < 13 ? low : high, forecast: i > 8 }));
    const plain = outlook({ lat, lon, now, live: null, kp, clouds: [], count: 2 });
    for (const all of [plain, overcast(plain, [{ t: now - 48 * HOUR, cover: 0.97 }, { t: now + 96 * HOUR, cover: 0.97 }])]) for (const s of [en, sv]) {
      const a = answer(all, now)!, f = (o: Intl.DateTimeFormatOptions, t: number) => new Intl.DateTimeFormat(s.locale, { timeZone: zone, ...o }).format(t);
      const hourOf = (t: number) => Number(f({ hour: '2-digit', hourCycle: 'h23' }, t).slice(0, 2)), dayOf = (t: number) => f({ weekday: 'long' }, t);
      const time = (t: number) => f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, quarter(t)), clock: Clock = (t) => ({ hour: hourOf(t), date: f({ day: 'numeric', month: 'long' }, t) });
      const { headline, detail } = s.answer(a, { time, hour: (t) => hourOf(quarter(t)), past: false, south: lat < 0, word: (i) => word(all[i], now, clock), night: (i) => { const d = dayOf(evening(all[i])); return s === en ? `${d} night` : `${d[0].toUpperCase()}${d.slice(1)} kväll`; } });
      const text = `${headline} ${detail}`, hour = hourOf(now), what = `${place} ${time(now)}: ${text}`;
      if (process.env.WALK) console.log(what);
      assert.doesNotMatch(text, /undefined/);
      for (const [x] of text.matchAll(/\d\d:\d\d/g)) assert.match(x, /:(00|15|30|45)$/, what);
      // The name of each night that the text speaks of, and no other. "Now, until" needs none.
      const nights = [...(a.rest ? [0] : []), a.night, ...(a.better !== null ? [a.better] : [])], right = nights.map((i) => called(all[i], now, hourOf, dayOf)), got = named(text, s.code);
      if (/ (now|nu)(,|\.| )/.test(headline.replace('nu på morgonen', '')) && got.length === right.length - 1) right.splice(a.rest ? 1 : 0, 1);
      assert.deepEqual(got, right, what);
      names += got.length;
      // By day in the dark season it speaks of the night to come, not of the dawn.
      if (hour >= 4 && !place.includes('no night')) assert.doesNotMatch(text, /not get dark|inte tillräckligt mörkt/, what);
      // This morning is before noon, and so is every hour told of it. Today goes by no weekday from four on.
      if (got.includes('morning')) assert.ok(hour >= 4 && hour < 12, what);
      const first = /^(?:Look|Titta)[^.]*(?:this morning|på morgonen)[^.]*/.exec(text)?.[0] ?? '';
      for (const [x] of first.matchAll(/\d\d:\d\d/g)) assert.ok(x < '12:00', what);
      if (hour >= 4) assert.ok(!text.toLowerCase().includes(dayOf(now).toLowerCase()), what);
    }
  }
  assert.ok(names > 1000, `${names}`);
});

test('the sentence points where the sky is brightest, from Kp 0 to 9 at every reference place', () => {
  const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  let told = 0;
  for (const [name, lat, lon] of REFERENCES) {
    const f = frameAt(lat, lon), noon = day('2027-03-08T12:00:00Z') - (lon / 15) * HOUR;
    for (let k = 0; k <= 9; k += 0.5) {
      const kp = Array.from({ length: 24 }, (_, i) => ({ t: noon + (i - 8) * 3 * HOUR, kp: k, forecast: true }));
      const inp: Inputs = { lat, lon, now: noon, live: null, kp, clouds: [] };
      const slots = Array.from({ length: 20 }, (_, i) => slotAt(inp, f, noon + (i + 2) * HOUR));
      const a = answer([{ start: noon + 2 * HOUR, end: noon + 21 * HOUR, slots }], noon)!, { headline, detail } = en.answer(a, ctx), text = `${headline} ${detail}`;
      if (!byEye(a) && a.outcome !== 'faint' && a.outcome !== 'camera') continue;
      told++;
      // The model's sky at that moment, looked through again here, finer than the page does it.
      const oval = new KpOval(k, lights(a.at).sun), sky = (az: number, el: number) => glow(oval, f, az, el);
      let max = sky(0, 90), el = 90, az = 0;
      for (let e = 3; e < 90; e += 3) for (let b = 0; b < 360; b += 10) { const g = sky(b, e); if (g > max) { max = g; el = e; az = b; } }
      const what = `${name}, Kp ${k}: "${text}", brightest ${el} degrees up at ${az}`;
      const height = Number(/(\d+) degrees up/.exec(text)?.[1] ?? NaN), way = /(?:in the|Look) ((?:north|south)?(?:east|west)?(?:north|south)?)\b/.exec(detail)?.[1] || /Look (north\w*|south\w*|east|west)/.exec(headline)?.[1];
      // Height within 10 degrees, direction within 45, or a spot that is as good as the brightest.
      const share = sky(0, 90) / max;
      // Where it fills the sky the brightest height is only where one looks through most of it.
      if (share > 0.37) assert.ok(!height && !/in the /.test(detail) && !/^Look (?!up)/.test(headline), what);
      if (height) assert.ok(Math.abs(height - el) <= 10 || sky(a.az, height) > 0.8 * max, what);
      if (way && el < 60) { const turn = Math.abs(((COMPASS.indexOf(way) * 45 - az + 540) % 360) - 180); assert.ok(turn <= 45 || sky(COMPASS.indexOf(way) * 45, el) > 0.8 * max, what); }
      const over = /Look up|overhead/.test(text);
      if (over) assert.ok(share >= 0.3 || el >= 60, `${what}, and overhead only ${share.toFixed(2)} of that`);
      if (byEye(a) && !over) assert.ok(share < 0.37 && el < 70, `${what}, and overhead ${share.toFixed(2)} of that`);
      if (process.env.MINOR && [5, 5.5].includes(k)) console.log(`${name}, Kp ${k}: ${text}`);
    }
  }
  assert.ok(told > 300, `${told}`);
});

test('times are told to the quarter, and less than half an hour as one time', () => {
  const m = (x: string) => day(`2026-12-24T${x}:00Z`);
  assert.equal(ctx.time(m('16:35')), '16:30');
  assert.equal(ctx.time(m('16:38')), '16:45');
  assert.equal(new Date(minute(m('17:52') + 20000)).toISOString().slice(11, 16), '17:52', 'the stamp of a file keeps its minute');
  assert.ok(brief(m('02:15'), m('02:30')) && brief(m('02:08'), m('02:37')) && !brief(m('02:15'), m('02:45')));
});

test('a quarter of an hour between clouds is told as cloud, with the time below', () => {
  // The coordinator's case: Tromsø on 24 December, cloud nearly all night.
  const gap = day('2026-12-25T01:15:00Z'), c = (t: number, cover: number) => ({ t, cover });
  const clouds = [c(T - 5 * HOUR, 0.97), c(gap - HOUR / 4, 0.97), c(gap, 0.6), c(gap + HOUR / 4, 0.97), c(T + 80 * HOUR, 0.97)];
  const a = tell(at(69.65, 18.96, 4, { clouds })), e = en.answer(a, ctx), v = sv.answer(a, ctx);
  assert.equal(e.headline, 'Cloud will probably hide it tonight.');
  assert.match(e.detail, /^Behind the cloud it should reach overhead\. Slim chance of seeing it around 01:15, if the cloud thins\./);
  assert.match(v.headline, /^Moln döljer det troligen i (kväll|kväll och i natt|natt)\.$/);
  assert.match(v.detail, /Liten chans att få se det omkring 01:15, om molnen tunnas ut\./);
});

test('no verdict without data for the time', () => {
  const kp = steady(5);
  // The forecast ended before tonight.
  const over = tell(at(69.65, 18.96, 5, { kp: kp.filter((k) => k.t < T - 6 * HOUR) }));
  assert.equal(over.outcome, 'unknown');
  assert.equal(over.chance, 0);
  assert.equal(en.answer(over, ctx).headline, 'No forecast for tonight.');
  assert.equal(tell(at(69.65, 18.96, 5, { kp: [] })).outcome, 'unknown');
  // A month-old map says nothing about now, however bright it was.
  const g = parseOvation(json('noaa/ovation-storm.json')), old = new Grid(g.cells, T - 30 * 24 * HOUR, T - 30 * 24 * HOUR);
  assert.equal(tell(at(59.33, 18.07, 5, { kp: [], live: old })).outcome, 'unknown');
  // A fresh one with no Kp forecast speaks for its own hours only.
  const fresh = new Grid(g.cells, T, T), o = outlook(at(59.33, 18.07, 5, { kp: [], live: fresh, now: T + HOUR / 2 }));
  assert.ok(o[0].slots.some((x) => byEye(x)) && o[0].slots.every((x) => x.t < T + 3 * HOUR || x.outcome === 'unknown' || x.sun > -6));
  // The third night can lie past the end.
  const part = outlook(at(69.65, 18.96, 5, { kp: kp.filter((k) => k.t < T + 24 * HOUR) }));
  assert.ok(part[2].slots.every((x) => x.outcome === 'unknown' || x.sun >= -6));
});

test('without a cloud forecast every chance is bound to a clear sky', () => {
  const a = tell(at(69.65, 18.96, 5)), grey = tell(at(69.65, 18.96, 5, { clouds: cloudy(null, 0) }));
  assert.match(en.answer(a, ctx).detail, /chance of seeing it, if the sky stays clear/);
  assert.match(sv.answer(a, ctx).detail, /chans att få se det, om det är klart/);
  assert.doesNotMatch(en.answer(grey, ctx).detail, /if the sky/);
  for (const s of [en, sv]) assert.doesNotMatch(Object.values(s.answer(a, ctx)).join(' '), /\d (in|av) 10|%/);
});

test('a recorded storm answers for the moment it was recorded', () => {
  const g = parseOvation(json('noaa/ovation-storm.json'));
  const inp: Inputs = { lat: 59.33, lon: 18.07, now: g.validAt, live: null, frames: [g], kp: steady(7), clouds: [] };
  const o = outlook(inp), a = answer(o, inp.now)!;
  assert.equal(o.length, 1);
  assert.equal(o[0].slots.length, 1);
  assert.ok(a.now && a.chance > 0.6 && a.top >= 33);
  assert.equal(en.answer(a, ctx).headline, 'Look north now.');
  assert.equal(sv.answer(a, ctx).headline, 'Titta mot norr nu.');
});

test('a recorded night uses its own maps, and the measured Kp outside them', () => {
  const g = parseOvation(json('noaa/ovation-storm.json')), quiet = parseOvation(json('noaa/ovation-quiet.json'));
  const frames = [0, 1, 2, 3, 4].map((h) => new Grid(h < 3 ? quiet.cells : g.cells, g.validAt + h * HOUR, g.madeFrom + h * HOUR));
  const inp: Inputs = { lat: 59.33, lon: 18.07, now: g.validAt, live: null, frames, kp: [-24, 24].map((h) => ({ t: g.validAt + h * HOUR, kp: 0, forecast: false })), clouds: [] };
  assert.equal(outlook({ ...inp, lat: -45.9, lon: -72 }).length, 0, 'daylight in Patagonia through all of it');
  const o = outlook(inp), a = answer(o, inp.now)!;
  assert.equal(o.length, 1);
  assert.ok(o[0].start < frames[0].validAt && o[0].end > frames[4].validAt + 4 * HOUR, 'the whole night, not only the maps');
  assert.ok(a.from >= frames[2].validAt && a.to < frames[4].validAt + 2 * HOUR, 'the bright part is the end of the maps');
  for (const x of o[0].slots) {
    const off = Math.max(frames[0].validAt - x.t, x.t - frames[4].validAt, 0);
    assert.equal(mapShare(inp, x.t), liveShare(x.t, x.t + off), 'as for a night with one map');
    if (off === 0) assert.equal(x.live, 1);
    if (off >= 2 * HOUR) { assert.equal(x.live, 0); assert.equal(x.outcome, x.sun > -6 ? 'light' : 'none'); }
  }
});

test('the night of 24 December 2026: every map is real, none is missing between them, and its files are the source', () => {
  const url = (p: string) => new URL(`../${p}`, import.meta.url);
  const night = JSON.parse(readFileSync(url('public/data/replay/2026-12-24.json'), 'utf8')) as { frames: [number, number][]; kp: [number, number][] };
  const kept = readdirSync(url('fixtures/nights/2026-12-24')).filter((x) => x.startsWith('ovation-')).sort();
  assert.deepEqual(night.frames, kept.map((x) => { const g = parseOvation(JSON.parse(gunzipSync(readFileSync(url(`fixtures/nights/2026-12-24/${x}`))).toString())); return [g.validAt, g.madeFrom]; }));
  for (let i = 1; i < night.frames.length; i++) assert.ok(night.frames[i][0] - night.frames[i - 1][0] <= 40 * 60000);
  assert.equal(new Date(night.frames[0][0]).toISOString(), '2026-12-24T14:03:00.000Z');
  assert.equal(new Date(night.frames.at(-1)![0]).toISOString(), '2026-12-24T22:04:00.000Z');
  const index = JSON.parse(readFileSync(url('public/data/replay/index.json'), 'utf8')) as { id: string; kp: number }[];
  assert.deepEqual(index.map((x) => x.id), ['2026-01-20', '2026-12-24'], 'the storm first');
  assert.ok(index[0].kp > index[1].kp, 'and the offer stays with it');

  const frames = kept.map((x) => parseOvation(JSON.parse(gunzipSync(readFileSync(url(`fixtures/nights/2026-12-24/${x}`))).toString())));
  const kp = night.kp.map(([t, k]) => ({ t, kp: k, forecast: false })), now = frames[0].validAt;
  // The date on which it began at the place, and whether the maps reach into that night at all.
  const places: [string, number, number, string, number, boolean][] = [
    ['Kiruna', 67.86, 20.23, 'Europe/Stockholm', 24, true], ['Stockholm', 59.33, 18.07, 'Europe/Stockholm', 24, true], ['Reykjavík', 64.15, -21.94, 'Atlantic/Reykjavik', 24, true],
    ['Fairbanks', 64.84, -147.72, 'America/Anchorage', 23, true], ['Yellowknife', 62.45, -114.4, 'America/Yellowknife', 23, true], ['Yakutsk', 62.03, 129.73, 'Asia/Yakutsk', 24, true], ['Invercargill', -46.41, 168.35, 'Pacific/Auckland', 24, true],
    ['Winnipeg', 49.9, -97.1, 'America/Winnipeg', 24, false], ['New York', 40.7, -74, 'America/New_York', 24, false], ['Ushuaia', -54.8, -68.3, 'America/Argentina/Ushuaia', 24, false],
  ];
  for (const [name, lat, lon, timeZone, date, dark] of places) {
    const n = pastNight(lat, lon, now), o = outlook({ lat, lon, now, live: null, frames, kp, clouds: [] });
    assert.equal(Number(new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric' }).format(n.start)), date, name);
    assert.equal(o.length, dark ? 1 : 0, name);
    if (dark) assert.equal(o[0].start, n.start, name);
  }
});

test('dates and clocks follow the reader, in the language of the page', () => {
  assert.equal(localeOf(en, 'en-US'), 'en-US');
  assert.equal(localeOf(sv, 'sv-FI'), 'sv-FI');
  for (const [page, reader] of [[en, 'sv-SE'], [en, 'de-DE'], [sv, 'en-US']] as const) assert.equal(localeOf(page, reader), page.locale);
});

test('the afternoon is told by the hour, whatever the clock looks like', () => {
  const o = outlook(at(69.65, 18.96, 4)), a = { ...answer(o, T)!, outcome: 'camera' as const, hidden: false, now: false, at: Date.parse('2026-12-24T14:00:00Z') };
  assert.match(en.answer(a, { ...ctx, time: () => '2:00 PM' }).detail, /around 2:00 PM in the afternoon/);
});

test('a step missing from the Kp list is bridged', () => {
  const step = (h: number, kp: number) => ({ t: h * HOUR, kp, forecast: false });
  assert.equal(kpAt([step(0, 3), step(6, 5)], 4.5 * HOUR).kp, 4);
});

test('both languages fill every string and leave nothing undefined', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(sv).sort());
  for (const s of [en, sv]) {
    for (const outcome of ['unknown', 'light', 'none', 'inside', 'camera', 'faint', 'low', 'high', 'overhead'] as const) for (const cloud of ['clear', 'some', null] as const) for (const flag of [true, false]) {
      const a = { outcome, hidden: flag, spell: flag ? 3 : null, gap: flag && cloud ? { from: 1, to: cloud === 'some' ? 2 : 9e6, at: 1, now: cloud === 'some', chance: 0.2, clear: cloud === 'some' } : null, doubt: !flag && cloud ? (cloud === 'some' ? 'moon' as const : 'faint' as const) : null, missed: flag, drowned: flag, now: !flag, from: 1, to: flag ? 2 : 9e6, az: 340, el: 12, top: 40, chance: 0.6, cloud, moon: true, at: 1, night: 0, better: flag ? 1 : null, betterClear: flag, rest: null, late: flag, weak: !flag };
      for (const south of [true, false]) for (const morning of [true, false]) for (const past of [true, false]) for (const rest of [null, 'cloud', 'nothing'] as const) {
        const { headline, detail } = s.answer({ ...a, rest, night: rest ? 1 : 0 }, { ...ctx, word: (i) => (morning ? (i ? 'tonight' : 'morning') : i ? 'day' : 'tonight'), past, south }), all = `${headline} ${detail}`;
        for (const wrong of Object.values(lightsOf(!south))) assert.ok(!`${all} ${s.tours('X', 'NZ', south)} ${s.storm('1 May', south)}`.toLowerCase().includes(wrong), all);
        assert.ok(headline.endsWith('.') && !/undefined|NaN|false|null|  /.test(all), all);
      }
    }
  }
});
