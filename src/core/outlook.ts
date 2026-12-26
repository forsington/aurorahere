// The next three nights at one place, and the one plain answer for tonight.
import { azEl, clamp, frameAt, smooth, type Frame } from './geo.ts';
import { lights, moonFrom } from './ephemeris.ts';
import { LIMITS, cloudAt, kpAt, type CloudStep, type KpStep } from './feeds.ts';
import type { Field, Grid } from './ovation.ts';
import { Blend, KpOval, insideOval, nearOval } from './oval.ts';
import { ELEVATIONS, cameraNeeds, eyeNeeds, moonglow, skyglow, survey, type Look } from './sky.ts';

export const MIN = 60000, HOUR = 60 * MIN;
export const STEP = 15 * MIN;

/** How far NOAA's grid can be trusted past its own time before the Kp oval takes over. */
export function liveShare(t: number, validAt: number): number {
  return 1 - smooth(1 * HOUR, LIMITS.map, Math.abs(t - validAt));
}

export interface Inputs {
  lat: number;
  lon: number;
  now: number;
  live: (Field & { validAt: number }) | null;
  kp: KpStep[];
  clouds: CloudStep[];
  /** In a replay: the recorded grids, in order of time. Between them they stand alone, and outside them the nearest is told like a live one. */
  frames?: Grid[];
  /** One past night, told with the Kp that was measured. */
  past?: boolean;
  /** How many nights to look at: three if not said. */
  count?: number;
}

/** The recorded grid at a time, eased between the two nearest. */
function recorded(frames: Grid[], t: number): Field {
  let i = 0;
  while (i < frames.length - 1 && frames[i + 1].validAt <= t) i++;
  const a = frames[i], b = frames[i + 1];
  if (!b || t <= a.validAt) return a;
  return new Blend(a, b, (t - a.validAt) / (b.validAt - a.validAt));
}

/** No map and no forecast for that time: draw nothing. */
const NOTHING: Field = { at: () => 0 };
type Maps = Pick<Inputs, 'live' | 'kp' | 'frames'>;
/** The map to go by at a moment, and the time it is for. */
function mapAt(inp: Maps, t: number): { map: Field; validAt: number } | null {
  const g = inp.frames;
  if (!g?.length) return inp.live && { map: inp.live, validAt: inp.live.validAt };
  const validAt = clamp(t, g[0].validAt, g[g.length - 1].validAt);
  return { map: recorded(g, validAt), validAt };
}
/** How much of a moment is told by the map: all of it, or partly or wholly by Kp. */
export const mapShare = (inp: Maps, t: number) => { const m = mapAt(inp, t); return m ? liveShare(t, m.validAt) : 0; };

/** Is there a map or a forecast for this moment? */
export const covers = (inp: Maps, t: number) => mapShare(inp, t) > 0 || !kpAt(inp.kp, t).beyond;

export function fieldAt(inp: Maps, t: number): Field {
  const map = mapAt(inp, t)?.map, share = mapShare(inp, t), { kp, beyond } = kpAt(inp.kp, t);
  if (map && (share >= 1 || (beyond && share > 0))) return map;
  if (beyond) return NOTHING;
  const oval = new KpOval(kp, lights(t).sun);
  return map && share > 0 ? new Blend(oval, map, share) : oval;
}

/**
 * What a moment offers under a clear sky. 'faint': below what the eye needs, but
 * near enough that the forecast may be off by as much. 'inside': on the polar side
 * of the oval, where neither Kp nor the map says much.
 */
export type Outcome = 'unknown' | 'light' | 'none' | 'inside' | 'camera' | 'faint' | 'low' | 'high' | 'overhead';
/** From this chance on, "too faint" would claim more than the model knows. */
export const MAYBE = 0.15;
/** From this chance on the page says "look". Below it the headline tells what stands in the way. */
export const FAIR = 0.3;
export interface Slot {
  t: number;
  sun: number; // altitude, degrees
  moon: number;
  lit: number;
  cloud: number | null;
  kp: number;
  live: number; // share of the live grid in this slot
  look: Look;
  sky: number; // background, kR
  column: Float32Array; // brightness at each of ELEVATIONS, kR
  outcome: Outcome; // under a clear sky
  near: boolean; // the place lies under the oval or beside it
  chance: number; // the model's own estimate of seeing it by eye, cloud included. Never shown as a number
}
export interface Night { start: number; end: number; slots: Slot[] }
export interface Window { from: number; to: number; best: Slot }

/** Kp forecasts miss by about one step either way. */
const SPREAD: [number, number][] = [[-1.5, 0.12], [-0.75, 0.24], [0, 0.28], [0.75, 0.24], [1.5, 0.12]];
/** Chance that something `margin` times brighter than needed is seen: even at 1, nearly sure at 2.5. */
const seen = (margin: number) => (margin <= 0 ? 0 : 1 / (1 + margin ** -3.5));

/** What cloud leaves of the chance. */
export const through = (cloud: number | null) => 1 - (cloud ?? 0) * 0.97;

/** The display fills the sky: its brightest part stands 60 degrees up or more, or straight up there is at least a third of the brightest light. */
export const fills = (look: Pick<Look, 'el' | 'top'>) => look.el >= 60 || look.top >= 85;

export function outcomeOf(look: Look, sky: number, sun: number): Outcome {
  if (sun > -6) return 'light';
  if (look.margin < 1) return look.kR >= cameraNeeds(sky) ? 'camera' : 'none';
  if (fills(look)) return 'overhead';
  return look.el >= 20 || look.top >= 35 ? 'high' : 'low';
}

export function slotAt(inp: Inputs, f: Frame, t: number): Slot {
  const l = lights(t), sun = azEl(f, l.sun).el, moon = azEl(f, moonFrom(l, f.up)).el;
  const sky = skyglow(sun, moon, l.phase);
  const kp = kpAt(inp.kp, t).kp, known = covers(inp, t);
  let live = mapShare(inp, t);
  if (live > 0 && kpAt(inp.kp, t).beyond) live = 1; // only the map speaks for this time
  const column = new Float32Array(ELEVATIONS.length);
  const look = survey(fieldAt(inp, t), f, sky, column);
  const cloud = cloudAt(inp.clouds, t);
  let outcome = !known && sun < -6 ? 'unknown' : outcomeOf(look, sky, sun);
  let chance = 0;
  if (known && sun < -6) {
    if (live < 1) {
      for (const [shift, weight] of SPREAD) {
        const near = shift === 0 && live === 0 ? look : survey(new KpOval(kp + shift, l.sun), f, sky);
        chance += weight * seen(near.margin);
      }
    }
    chance = chance * (1 - live) + seen(look.margin) * live;
    if (outcome === 'camera' || outcome === 'none') outcome = chance >= MAYBE ? 'faint' : insideOval(inp.lat, inp.lon) ? 'inside' : outcome;
    chance *= through(cloud);
  }
  return { t, sun, moon, lit: l.lit, cloud, kp, live, look, sky, column, outcome, near: nearOval(inp.lat, inp.lon), chance };
}

const sunAltitude = (f: Frame, t: number) => azEl(f, lights(t).sun).el;

/** The first coming day whose midnight is dark enough for aurora, in the light season. */
export function nextDark(lat: number, lon: number, now: number): number | null {
  const f = frameAt(lat, lon);
  const day = 24 * HOUR, midnight = Math.floor(now / day) * day - (lon / 15) * HOUR;
  for (let d = 1; d < 200; d++) {
    const t = midnight + d * day;
    if (Math.min(sunAltitude(f, t), sunAltitude(f, t - HOUR / 2), sunAltitude(f, t + HOUR / 2)) < -9) return t;
  }
  return null;
}

/** Nights as sunset to sunrise. In polar night, noon to noon. */
export function nights(lat: number, lon: number, now: number, count = 3): { start: number; end: number }[] {
  const f = frameAt(lat, lon);
  // Solar noon nearest before now, to a few minutes.
  let noon = now;
  for (let k = 0, top = -99; k < 144; k++) {
    const t = now - k * 10 * MIN, a = sunAltitude(f, t);
    if (a > top) { top = a; noon = t; }
  }
  const out = [];
  for (let d = 0; out.length < count && d < count + 2; d++) {
    const a = noon + d * 24 * HOUR, b = a + 24 * HOUR;
    let start = a, end = b;
    while (start < b && sunAltitude(f, start) > -1) start += 5 * MIN;
    while (end > start && sunAltitude(f, end) > -1) end -= 5 * MIN;
    if (start >= b) { start = a + 10 * HOUR; end = a + 14 * HOUR; } // midnight sun
    if (end <= now + HOUR) continue; // too little left to show
    out.push({ start, end });
  }
  return out;
}

/** The night at a place that a past map belongs to: in Alaska it can have begun the day before. */
export const pastNight = (lat: number, lon: number, at: number) => nights(lat, lon, at, 1)[0];

export function outlook(inp: Inputs): Night[] {
  const f = frameAt(inp.lat, inp.lon);
  let spans = nights(inp.lat, inp.lon, inp.now, inp.count);
  if (inp.frames?.length) {
    const first = inp.frames[0].validAt, last = inp.frames[inp.frames.length - 1].validAt;
    // The whole night, if the maps reach into it. Where it was day all through them there is nothing to tell.
    spans = spans.slice(0, 1).filter((s) => Math.min(s.end, last) - Math.max(s.start, first) >= 2 * STEP);
    if (first === last) spans = [{ start: first, end: first }];
  } else if (inp.past) spans = spans.slice(0, 1);
  else if (spans[0].start < inp.now - HOUR) spans[0].start = inp.now - HOUR; // the past needs little room
  return spans.map(({ start, end }) => {
    const slots: Slot[] = [];
    if (end === start) return { start, end, slots: [slotAt(inp, f, start)] };
    const n = Math.max(1, Math.round((end - start) / STEP));
    for (let i = 0; i <= n; i++) slots.push(slotAt(inp, f, start + ((end - start) * i) / n));
    return { start, end, slots };
  });
}

/** More cloud than this hides the aurora. */
export const HIDES = 0.75;
/** And up to this much the sky may be called clear. */
const THIN = 0.5;
export const byEye = (s: Pick<Slot, 'outcome'>) => s.outcome === 'low' || s.outcome === 'high' || s.outcome === 'overhead';
const open = (s: Slot) => (s.cloud ?? 0) <= HIDES;
const ahead = (night: Night, now: number) => night.slots.filter((x) => x.t >= now - STEP / 2 && x.sun < -6);

/** The best stretch still ahead in which the eye can see it between the clouds. */
export function bestWindow(night: Night, now: number): Window | null {
  return stretch(ahead(night, now), now, (x) => byEye(x) && open(x), (x) => x.chance, 0.7);
}
function stretch(s: Slot[], now: number, fits: (x: Slot) => boolean, worth: (x: Slot) => number, keep: number): Window | null {
  let best: Slot | null = null;
  for (const x of s) if (fits(x) && (!best || worth(x) > worth(best))) best = x;
  if (!best) return null;
  const enough = worth(best) * keep, ok = (x: Slot | undefined) => !!x && fits(x) && worth(x) >= enough;
  let i = s.indexOf(best), j = i;
  // Neighbours in time only: twilight can leave a hole in the list.
  const next = (a: Slot, b: Slot) => b.t - a.t < 2 * STEP;
  while (ok(s[i - 1]) && next(s[i - 1], s[i])) i--;
  while (ok(s[j + 1]) && next(s[j], s[j + 1])) j++;
  return { from: Math.max(now, s[i].t), to: Math.max(now, s[j].t), best };
}

export interface Gap { from: number; to: number; at: number; now: boolean; chance: number; clear: boolean }
export interface Answer {
  /** What the night offers. With `hidden`, what it would offer without the cloud. */
  outcome: Outcome;
  hidden: boolean; // cloud covers all of it, or leaves only a slim chance
  /** While hidden: the middle of a clear spell in which only a camera could catch it. */
  spell: number | null;
  /** While hidden: the hours that still give a slim chance. */
  gap: Gap | null;
  /** The chance is slim for another reason than cloud. */
  doubt: 'faint' | 'moon' | null;
  /** Cloud covers the brightest hours, and what is left is much weaker. */
  missed: boolean;
  /** Bright enough, but the sky is too light for it. */
  drowned: boolean;
  now: boolean; // the window is open already
  from: number;
  to: number;
  az: number;
  el: number;
  top: number;
  chance: number;
  cloud: 'clear' | 'some' | null; // over the window. Null: no cloud forecast
  moon: boolean; // moonlight takes a real part of it
  at: number; // the moment the sky view should show
  night: number;
  better: number | null; // a later night that looks clearly better
  betterClear: boolean; // and there is a cloud forecast for it
  /** The answer is about the next night, because this is all that is left of the one going on. */
  rest: 'nothing' | 'cloud' | null;
  /** The night going on is past its middle, so the answer is about what is left of it. */
  late: boolean;
  /** Nothing to see because the aurora is weak, not because it is far away. */
  weak: boolean;
}

/** One answer for a whole night, so that it never contradicts what the strip shows. */
export function answer(all: Night[], now: number): Answer | null {
  if (!all.length) return null;
  const windows = all.map((n) => bestWindow(n, now)), chance = (k: number) => windows[k]?.best.chance ?? 0;
  const left = ahead(all[0], now), going = all[0].start <= now && left.length > 0;
  const deepest = all[0].slots.reduce((a, x) => (x.sun < a.sun ? x : a), all[0].slots[0]);
  const late = going && deepest.t <= now + STEP && all[0].end - now < 8 * HOUR;
  // When nothing is left of this night and the next one has something, tell of both.
  const hope = left.some((x) => (byEye(x) || x.outcome === 'faint') && open(x));
  // In the long dawn of polar night nothing dark is left of this night, and it is not the season that is light.
  const done = !left.length && all[0].start <= now && !!all[1] && Math.min(...all[1].slots.map((x) => x.sun)) < -9;
  const i = done || (all[1] && all[0].end - now < 5 * HOUR && !hope && windows[1]) ? 1 : 0;
  const rest = i === 0 || !left.length ? null : left.some((x) => byEye(x) || x.outcome === 'faint') ? 'cloud' : 'nothing';
  const dark = ahead(all[i], now), known = dark.filter((x) => x.outcome !== 'unknown');
  let better: number | null = null;
  windows.forEach((_, k) => { if (k > i && chance(k) >= FAIR && chance(k) > 1.6 * chance(i) && (better === null || chance(k) > 1.25 * chance(better))) better = k; });
  const mid = (all[i].start + all[i].end) / 2;
  const plain: Answer = {
    outcome: 'light', hidden: false, spell: null, gap: null, doubt: null, missed: false, drowned: false, now: false, from: mid, to: mid,
    az: 0, el: 0, top: 0, chance: 0, cloud: null, moon: false, at: mid, night: i, better,
    betterClear: better !== null && windows[better]!.best.cloud !== null, rest, late: late && i === 0, weak: false,
  };
  if (!dark.length) return plain;
  if (!known.length) return { ...plain, outcome: 'unknown', at: Math.max(now, dark[0].t) };
  const kR = (x: Slot) => x.look.kR, margin = (x: Slot) => x.look.margin;
  const tell = (w: Window, more: Partial<Answer> = {}): Answer => {
    const inside = dark.filter((x) => x.t >= w.from - STEP && x.t <= w.to), b = w.best;
    const mean = (pick: (x: Slot) => number) => inside.reduce((a, x) => a + pick(x), 0) / Math.max(1, inside.length);
    return {
      ...plain, outcome: b.outcome, now: w.from <= now + STEP, from: w.from, to: w.to,
      az: b.look.az, el: b.look.el, top: b.look.top, chance: b.chance, at: b.t,
      cloud: inside.some((x) => x.cloud === null) ? null : mean((x) => x.cloud!) > 0.3 ? 'some' : 'clear',
      moon: mean((x) => moonglow(x.moon, phaseOf(x.lit))) > 2.5,
      ...more,
    };
  };
  const seen = windows[i];
  const peak = known.filter(byEye).reduce<Slot | null>((a, x) => (!a || margin(x) > margin(a) ? x : a), null);
  const missed = !!seen && !!peak && !open(peak) && margin(peak) > 1.8 * margin(seen.best);
  // "Look" is for a fair chance or a good one. A slim one is told by what makes it slim.
  const slim = (x: Slot) => x.chance < FAIR, grey = (x: Slot) => (x.cloud ?? 0) > THIN;
  const doubt = (x: Slot) => (slim(x) && x.chance * moonless(x) >= FAIR ? 'moon' : 'faint');
  if (seen && !slim(seen.best)) return tell(seen, { missed });
  if (seen && !missed && !grey(seen.best)) return tell(seen, { doubt: doubt(seen.best) });
  const spell = stretch(known, now, (x) => (x.outcome === 'camera' || x.outcome === 'faint') && !grey(x), kR, 0.5);
  if (peak) {
    // Bright enough at some hour, but behind cloud then, or too likely to be.
    const w = stretch(known, now, byEye, margin, 0.7)!;
    const gap = seen && { from: seen.from, to: seen.to, at: seen.best.t, now: seen.from <= now + STEP, chance: seen.best.chance, clear: !grey(seen.best) };
    return tell(w, { hidden: true, gap, spell: gap ? null : spell && (spell.from + spell.to) / 2, chance: 0 });
  }
  // Below the limit of the eye: first where it may show after all, then where a camera may.
  for (const kind of ['faint', 'inside', 'camera'] as const) {
    const clear = stretch(known, now, (x) => x.outcome === kind && open(x), kind === 'faint' ? (x) => x.chance : kR, 0.6);
    if (clear && !(kind === 'faint' && slim(clear.best) && grey(clear.best))) return tell(clear, { doubt: kind === 'faint' ? doubt(clear.best) : null });
    const behind = stretch(known, now, (x) => x.outcome === kind, kR, 0.6);
    if (behind) return tell(behind, { hidden: true, chance: 0 });
  }
  const top = known.reduce((a, x) => (kR(x) > kR(a) ? x : a));
  // Under the oval, or with its brightest part well above the horizon: it is weak, not far away.
  return { ...plain, outcome: 'none', at: top.t, from: top.t, to: top.t, drowned: kR(top) >= 1, weak: top.near || top.look.el >= 10 };
}
/** How many times larger the chance would be without the Moon. */
function moonless(x: Slot): number {
  const dark = (x.look.margin * eyeNeeds(x.sky)) / eyeNeeds(x.sky - moonglow(x.moon, phaseOf(x.lit)));
  return seen(dark) / Math.max(1e-6, seen(x.look.margin));
}
/**
 * The night has nothing to look at: cloud or moonlight hides it, it is too weak
 * or too far off for the eye, or it stays too light. "It may show faintly" and
 * "hard to say" are not that.
 */
export const nothingToSee = (a: Pick<Answer, 'outcome' | 'hidden' | 'doubt'>) =>
  a.hidden || a.doubt === 'moon' || a.outcome === 'camera' || a.outcome === 'none' || a.outcome === 'light';
const phaseOf = (lit: number) => (Math.acos(clamp(2 * lit - 1, -1, 1)) * 180) / Math.PI;
