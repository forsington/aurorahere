import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudAt, kpAt, parseKp, parseMetNorway, type CloudStep, type KpStep } from '../src/core/feeds.ts';
import { lights } from '../src/core/ephemeris.ts';
import { HOUR, answer, bestWindow, byEye, nextDark, nights, outcomeOf, outlook, slotAt, through, type Inputs, type Night } from '../src/core/outlook.ts';
import { KpOval } from '../src/core/oval.ts';
import { Grid, parseOvation } from '../src/core/ovation.ts';
import { frameAt } from '../src/core/geo.ts';
import { glow } from '../src/core/sky.ts';
import { word, evening, type Clock } from '../src/ui/nights.ts';
import { en, sv, type Telling } from '../src/ui/strings.ts';
import { REFERENCES } from './places.ts';
import { json } from './helpers.ts';

const T = Date.parse('2026-12-24T17:00:00Z');
const steady = (kp: number): KpStep[] => Array.from({ length: 40 }, (_, i) => ({ t: T - 24 * HOUR + i * 3 * HOUR, kp, forecast: i > 8 }));
const at = (lat: number, lon: number, kp: number, more: Partial<Inputs> = {}): Inputs => ({ lat, lon, now: T, live: null, kp: steady(kp), clouds: [], ...more });
const ctx: Telling = { time: (t) => new Date(t).toISOString().slice(11, 16), night: () => 'Friday night', word: (i) => (i ? 'day' : 'tonight'), past: false };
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
const day = (s: string) => Date.parse(s);
const MOMENTS: [string, number, number][] = [
  // When it is asked, Kp for the night going on, Kp for the next.
  ['an evening under a full Moon', day('2026-12-24T17:00:00Z'), 0], ['an evening without a Moon', day('2027-01-07T17:00:00Z'), 0],
  ['the small hours, the next night stronger', day('2027-03-20T00:15:00Z'), 3], ['the small hours, the next night weaker', day('2027-03-08T01:30:00Z'), -3],
  ['an hour before dawn', day('2027-01-07T05:00:00Z'), 2],
];

test('the sentence never contradicts the strip, on any night, and says which night it means', () => {
  let cases = 0, nexts = 0;
  const said = { en: new Set<string>(), sv: new Set<string>() };
  for (const [moment, now, step] of MOMENTS) for (const lat of [-46, 52, 56, 60, 64, 67, 70, 78]) for (const kp of [0, 1.5, 3, 5, 8]) {
    const lon = lat < 0 ? 168 : 19, asked = lat < 0 ? now - 10 * HOUR : now;
    const list = Array.from({ length: 24 }, (_, i) => ({ t: asked - 24 * HOUR + i * 3 * HOUR, kp: Math.max(0, Math.min(9, i < 11 ? kp : kp + step)), forecast: i > 8 }));
    const plain = outlook({ lat, lon, now: asked, live: null, kp: list, clouds: [], count: step ? 2 : 1 });
    const over = (gap: [number, number] | null, cover = 0.97) => cloudy(gap, cover).map((c) => ({ ...c, t: c.t - T + asked }));
    const patterns = [[], over(null), over(null, 0.5), over(null, 0), over([1, 2]), over([4, 6]), over([7, 9]), over([10, 12]), over([5, 5]), over([0, 6]), over([9, 20]), over(null, 0).slice(0, 9)];
    for (const [n, clouds] of patterns.entries()) {
      const all = overcast(plain, clouds), a = answer(all, asked)!, slots = all[a.night].slots.filter((x) => x.t >= asked - HOUR / 8 && x.sun < -6);
      const text = en.answer(a, ctx), what = `${moment}, lat ${lat}, Kp ${kp}, pattern ${n}: ${text.headline} ${text.detail}`;
      const good = slots.filter((x) => canSee(x) && isClear(x)), bright = slots.some(canSee);
      cases++;
      if (good.length) assert.ok(byEye(a) && !a.hidden, `${what}, though ${good.length} slots are bright and clear`);
      else if (bright) assert.ok(byEye(a) && a.hidden, `${what}, though it is bright behind the cloud`);
      else assert.ok(!byEye(a), `${what}, though nothing is bright`);
      // And every moment it points to is one the strip shows as bright and clear.
      if (byEye(a) && !a.hidden) for (const x of slots) if (x.t >= a.from && x.t <= a.to) assert.ok(good.includes(x), `${what}, at ${ctx.time(x.t)}`);
      // "Too faint" and "not from here" are for when the page itself gives it little chance.
      if (/too faint|Too weak|Not from/i.test(text.headline)) assert.ok(slots.every((x) => x.chance < 0.15), `${what}, though the chance is up to ${Math.max(...slots.map((x) => x.chance)).toFixed(2)}`);
      if (/too far away/.test(text.detail)) assert.ok(Math.abs(lat) < 62, what);
      // The night going on comes first, and the next one is called by its name.
      if (a.night === 1) {
        nexts++;
        const left = all[0].slots.filter((x) => x.t >= asked - HOUR / 8 && x.sun < -6);
        assert.ok(!left.some((x) => canSee(x) && isClear(x)), `${what}, though something is left of this night`);
        if (left.length) assert.ok(a.rest === (left.some((x) => x.chance / through(x.cloud) >= 0.15) ? 'cloud' : 'nothing'), what);
        assert.match(text.detail, /on Friday night/, what);
      }
      for (const s of [en, sv]) {
        const h = s.answer(a, { ...ctx, night: () => (s === en ? 'Friday night' : 'Fredag kväll') });
        assert.match(h.headline, s === en ? /tonight|\bnow\b|rest of the night|on Friday night|still show/ : /i natt|i kväll|\bnu\b|av natten|på fredag kväll/, `${what} | ${h.headline}`);
        const bare = `${h.headline} ${h.detail}`.replace(/\d+:\d\d/g, '0').replace(/\d+/g, 'N');
        if (moment.includes('small') || moment.includes('dawn')) for (const morning of [false, true]) said[s.code].add(s.answer(a, { ...ctx, word: (i) => (morning ? (i ? 'tonight' : 'morning') : i ? 'day' : 'tonight'), night: () => (s === en ? 'Friday night' : 'Fredag kväll') }).headline.replace(/\d\d:\d\d/g, '00:00').replace(/(Look|mot) (north|south|norr|söder|\w+(?:east|west|ost|väst))\b/, '$1 $2'));
        assert.doesNotMatch(bare, /undefined|NaN/);
      }
    }
  }
  if (process.env.SAID) console.log([...said.en].sort().join('\n') + '\n\n' + [...said.sv].sort().join('\n'));
  assert.equal(cases, MOMENTS.length * 8 * 5 * 12);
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

test('by the clock at the place: today never goes by the name of its day, and one night has one name', () => {
  const walks: [string, number, number, string, string, number, number][] = [
    ['Tromsø, January', 69.65, 18.96, 'Europe/Oslo', '2027-01-06T23:00:00Z', 2, 4], ['Umeå, March', 63.83, 20.26, 'Europe/Stockholm', '2027-03-19T23:00:00Z', 0.3, 5],
    ['Longyearbyen, no day', 78.22, 15.65, 'Europe/Oslo', '2027-01-06T23:00:00Z', 3, 3], ['Tromsø, no night', 69.65, 18.96, 'Europe/Oslo', '2027-06-20T22:00:00Z', 4, 4],
    ['Hobart, June', -42.88, 147.33, 'Australia/Hobart', '2027-06-09T14:00:00Z', 7, 8],
  ];
  for (const [place, lat, lon, zone, from, low, high] of walks) for (let q = 0; q < 48; q++) {
    const now = day(from) + (q * HOUR) / 2;
    const kp = Array.from({ length: 40 }, (_, i) => ({ t: day(from) + (i - 9) * 3 * HOUR, kp: i < 13 ? low : high, forecast: i > 8 }));
    const all = outlook({ lat, lon, now, live: null, kp, clouds: [], count: 2 }), a = answer(all, now)!;
    for (const s of [en, sv]) {
      const f = (o: Intl.DateTimeFormatOptions, t: number) => new Intl.DateTimeFormat(s.locale, { timeZone: zone, ...o }).format(t);
      const time = (t: number) => f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, t), clock: Clock = (t) => ({ hour: Number(time(t).slice(0, 2)), date: f({ day: 'numeric', month: 'long' }, t) });
      const { headline, detail } = s.answer(a, { time, past: false, word: (i) => word(all[i], now, clock), night: (i) => { const d = f({ weekday: 'long' }, evening(all[i])); return s === en ? `${d} night` : `${d[0].toUpperCase()}${d.slice(1)} kväll`; } });
      const text = `${headline} ${detail}`, hour = clock(now).hour, today = f({ weekday: 'long' }, now), what = `${place} ${time(now)}: ${text}`;
      if (process.env.WALK && q % 2 === 0) console.log(what);
      assert.doesNotMatch(text, /undefined/);
      if (hour >= 4) {
        assert.ok(!text.toLowerCase().includes(today.toLowerCase()), what);
        // What is over or nearly so is the morning, and what comes is tonight: not both in one word.
        if (hour < 11 && /^(Nothing more|Inget mer)/.test(headline)) assert.match(headline, /this morning|på morgonen/, what);
      } else if (/^(Nothing more|Inget mer)/.test(headline)) assert.match(detail, s === en ? /on \w+ night/ : /på \S+ kväll/, what);
      const named = (s === en ? / on (\S+) night/ : / på (\S+) kväll/).exec(text)?.[1];
      if (named) assert.equal(named.toLowerCase(), today.toLowerCase(), what); // the coming night, before four
      assert.ok(!(/(tonight|i natt)\.$/.test(headline) && /^(Look \w+ tonight|Titta [\wåäö ]+ i (kväll|natt))/.test(detail)), what);
    }
  }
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
      if (height) assert.ok(Math.abs(height - el) <= 10 || sky(a.az, height) > 0.8 * max, what);
      if (way && el < 60) { const turn = Math.abs(((COMPASS.indexOf(way) * 45 - az + 540) % 360) - 180); assert.ok(turn <= 45 || sky(COMPASS.indexOf(way) * 45, el) > 0.8 * max, what); }
      const over = /Look up|overhead/.test(text), share = sky(0, 90) / max;
      if (over) assert.ok(share >= 0.3 || el >= 60, `${what}, and overhead only ${share.toFixed(2)} of that`);
      if (byEye(a) && !over) assert.ok(share < 0.37 && el < 70, `${what}, and overhead ${share.toFixed(2)} of that`);
      if (process.env.MINOR && [5, 5.5].includes(k)) console.log(`${name}, Kp ${k}: ${text}`);
    }
  }
  assert.ok(told > 300, `${told}`);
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

test('a recorded night uses its own grids and only the hours they cover', () => {
  const g = parseOvation(json('noaa/ovation-storm.json')), quiet = parseOvation(json('noaa/ovation-quiet.json'));
  const frames = [0, 1, 2, 3, 4].map((h) => new Grid(h < 3 ? quiet.cells : g.cells, g.validAt + h * HOUR, g.madeFrom + h * HOUR));
  const inp: Inputs = { lat: 59.33, lon: 18.07, now: g.validAt, live: null, frames, kp: steady(0), clouds: [] };
  assert.equal(outlook({ ...inp, lat: -45.9, lon: -72 }).length, 0, 'daylight in Patagonia through all of it');
  const o = outlook(inp), a = answer(o, inp.now)!;
  assert.equal(o.length, 1);
  assert.equal(o[0].start, frames[0].validAt);
  assert.equal(o[0].end, frames[4].validAt);
  assert.ok(a.from >= frames[2].validAt && a.to === frames[4].validAt, 'the bright part is the end of it');
});

test('a step missing from the Kp list is bridged', () => {
  const step = (h: number, kp: number) => ({ t: h * HOUR, kp, forecast: false });
  assert.equal(kpAt([step(0, 3), step(6, 5)], 4.5 * HOUR).kp, 4);
});

test('both languages fill every string and leave nothing undefined', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(sv).sort());
  for (const s of [en, sv]) {
    for (const outcome of ['unknown', 'light', 'none', 'inside', 'camera', 'faint', 'low', 'high', 'overhead'] as const) for (const cloud of ['clear', 'some', null] as const) for (const flag of [true, false]) {
      const a = { outcome, hidden: flag, spell: flag ? 3 : null, missed: flag, drowned: flag, now: !flag, from: 1, to: flag ? 2 : 9e6, az: 340, el: 12, top: 40, chance: 0.6, cloud, moon: true, at: 1, night: 0, better: flag ? 1 : null, betterClear: flag, rest: null, late: flag, weak: !flag };
      for (const morning of [true, false]) for (const past of [true, false]) for (const rest of [null, 'cloud', 'nothing'] as const) {
        const { headline, detail } = s.answer({ ...a, rest, night: rest ? 1 : 0 }, { ...ctx, word: (i) => (morning ? (i ? 'tonight' : 'morning') : i ? 'day' : 'tonight'), past }), all = `${headline} ${detail}`;
        assert.ok(headline.endsWith('.') && !/undefined|NaN|false|null|  /.test(all), all);
      }
    }
  }
});
