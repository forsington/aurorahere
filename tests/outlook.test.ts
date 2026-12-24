import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudAt, kpAt, parseKp, parseMetNorway, type CloudStep, type KpStep } from '../src/core/feeds.ts';
import { lights } from '../src/core/ephemeris.ts';
import { HIDES, HOUR, answer, bestWindow, byEye, nextDark, nights, outcomeOf, outlook, through, type Inputs, type Night } from '../src/core/outlook.ts';
import { KpOval } from '../src/core/oval.ts';
import { Grid, parseOvation } from '../src/core/ovation.ts';
import { en, sv, type Telling } from '../src/ui/strings.ts';
import { json } from './helpers.ts';

const T = Date.parse('2026-12-24T17:00:00Z');
const steady = (kp: number): KpStep[] => Array.from({ length: 40 }, (_, i) => ({ t: T - 24 * HOUR + i * 3 * HOUR, kp, forecast: i > 8 }));
const at = (lat: number, lon: number, kp: number, more: Partial<Inputs> = {}): Inputs => ({ lat, lon, now: T, live: null, kp: steady(kp), clouds: [], ...more });
const ctx: Telling = { time: (t) => new Date(t).toISOString().slice(11, 16), night: () => 'Friday night', morning: false, past: false };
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
  assert.equal(outcomeOf(look, 0.9, -30, 0), 'low');
  assert.equal(outcomeOf({ ...look, top: 45 }, 0.9, -30, 0), 'high');
  assert.equal(outcomeOf({ ...look, el: 70, top: 90 }, 0.9, -30, 5), 'overhead');
  assert.equal(outcomeOf({ ...look, kR: 1.5, margin: 0.5 }, 0.9, -30, 0), 'camera');
  assert.equal(outcomeOf({ ...look, kR: 0.05, margin: 0.05 }, 0.9, -30, 0), 'none');
  assert.equal(outcomeOf(look, 0.9, -3, 0), 'light');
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
      const a = answer(overcast(plain, cloudy([gap - 1, gap + 1])), T)!, text = en.answer(a, ctx);
      assert.ok(byEye(a), `${lat}, gap at ${gap}: ${text.headline}`);
      assert.doesNotMatch(text.headline, /Too faint|Not from/);
      if (a.spell !== null) { spells++; assert.match(text.detail, /A clear spell around \d\d:\d\d, when it will be faint/); }
    }
  }
  assert.ok(spells > 3, `${spells} nights with a faint clear spell`);
});

test('the sentence never contradicts the strip', () => {
  const patterns = [[], cloudy(null), cloudy(null, 0.5), cloudy(null, 0), ...[1, 4, 7, 10, 13].map((h) => cloudy([h, h + 2])), cloudy([5, 5]), cloudy([0, 6]), cloudy([9, 20])];
  let cases = 0;
  for (const lat of [-46, 52, 56, 60, 64, 67, 70, 78]) for (const kp of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    const plain = outlook(at(lat, lat < 0 ? 168 : 19, kp, { past: true }));
    for (const clouds of patterns) {
    const all = overcast(plain, clouds), a = answer(all, T)!, slots = all[a.night].slots.filter((x) => x.t >= T && x.sun < -6);
    const what = `lat ${lat}, Kp ${kp}, pattern ${patterns.indexOf(clouds)}: ${en.answer(a, ctx).headline}`;
    const good = slots.filter((x) => byEye(x) && (x.cloud ?? 0) <= HIDES), bright = slots.some(byEye);
    cases++;
    if (good.length) assert.ok(byEye(a) && !a.hidden, `${what}, though ${good.length} slots are bright and clear`);
    else if (bright) assert.ok(byEye(a) && a.hidden, `${what}, though it is bright behind the cloud`);
    else assert.ok(!byEye(a), `${what}, though nothing is bright`);
    // And every moment it points to is one the strip shows as bright and clear.
    if (byEye(a) && !a.hidden) for (const x of slots) if (x.t >= a.from && x.t <= a.to) assert.ok(good.includes(x), `${what}, at ${ctx.time(x.t)}`);
    if (a.hidden && byEye(a)) assert.ok(!good.length);
    }
  }
  assert.equal(cases, 960);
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
    for (const outcome of ['unknown', 'light', 'none', 'camera', 'low', 'high', 'overhead'] as const) for (const cloud of ['clear', 'some', null] as const) for (const flag of [true, false]) {
      const a = { outcome, hidden: flag, spell: flag ? 3 : null, missed: flag, drowned: flag, now: !flag, from: 1, to: flag ? 2 : 9e6, az: 340, el: 12, top: 40, chance: 0.6, cloud, moon: true, at: 1, night: 0, better: flag ? 1 : null };
      for (const morning of [true, false]) for (const past of [true, false]) {
        const { headline, detail } = s.answer(a, { ...ctx, morning, past }), all = `${headline} ${detail}`;
        assert.ok(headline.endsWith('.') && !/undefined|NaN|false|null|  /.test(all), all);
      }
    }
  }
});
