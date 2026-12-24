// The next three nights at one place, and the one plain answer for tonight.
import { azEl, clamp, frameAt, smooth, type Frame } from './geo.ts';
import { lights, moonFrom } from './ephemeris.ts';
import { cloudAt, kpAt, type CloudStep, type KpStep } from './feeds.ts';
import type { Field, Grid } from './ovation.ts';
import { Blend, KpOval } from './oval.ts';
import { ELEVATIONS, cameraNeeds, glow, moonglow, skyglow, survey, type Look } from './sky.ts';

export const MIN = 60000, HOUR = 60 * MIN;
export const STEP = 15 * MIN;

/** How far NOAA's grid can be trusted past its own time before the Kp oval takes over. */
export function liveShare(t: number, validAt: number): number {
  return 1 - smooth(1 * HOUR, 3 * HOUR, Math.abs(t - validAt));
}

export interface Inputs {
  lat: number;
  lon: number;
  now: number;
  live: (Field & { validAt: number }) | null;
  kp: KpStep[];
  clouds: CloudStep[];
  /** In a replay: the recorded grids, in order of time. They replace live and Kp. */
  frames?: Grid[];
  /** One past night, told with the Kp that was measured. */
  past?: boolean;
}

/** The recorded grid at a time, eased between the two nearest. */
function recorded(frames: Grid[], t: number): Field {
  let i = 0;
  while (i < frames.length - 1 && frames[i + 1].validAt <= t) i++;
  const a = frames[i], b = frames[i + 1];
  if (!b || t <= a.validAt) return a;
  return new Blend(a, b, (t - a.validAt) / (b.validAt - a.validAt));
}

export function fieldAt(inp: Pick<Inputs, 'live' | 'kp' | 'frames'>, t: number, kpShift = 0): Field {
  if (inp.frames?.length) return recorded(inp.frames, t);
  const share = inp.live ? liveShare(t, inp.live.validAt) : 0;
  if (inp.live && share >= 1) return inp.live;
  const oval = new KpOval(kpAt(inp.kp, t).kp + kpShift, lights(t).sun);
  return inp.live && share > 0 ? new Blend(oval, inp.live, share) : oval;
}

export type Outcome = 'light' | 'none' | 'camera' | 'low' | 'high' | 'overhead';
export interface Slot {
  t: number;
  sun: number; // altitude, degrees
  moon: number;
  lit: number;
  cloud: number | null;
  kp: number;
  beyond: boolean; // past the end of NOAA's Kp forecast
  live: number; // share of the live grid in this slot
  look: Look;
  sky: number; // background, kR
  column: Float32Array; // brightness at each of ELEVATIONS, kR
  outcome: Outcome; // under a clear sky
  chance: number; // of seeing it by eye, cloud included
}
export interface Night { start: number; end: number; slots: Slot[] }
export interface Window { from: number; to: number; best: Slot }

/** Kp forecasts miss by about one step either way. */
const SPREAD: [number, number][] = [[-1.5, 0.12], [-0.75, 0.24], [0, 0.28], [0.75, 0.24], [1.5, 0.12]];
/** Chance that something `margin` times brighter than needed is seen: even at 1, sure at 4. */
const seen = (margin: number) => (margin <= 0 ? 0 : 1 / (1 + margin ** -2.4));

export function outcomeOf(look: Look, sky: number, sun: number, zenith: number): Outcome {
  if (sun > -6) return 'light';
  if (look.margin < 1) return look.kR >= cameraNeeds(sky) ? 'camera' : 'none';
  if (look.el >= 60 || (zenith >= look.kR / look.margin && zenith >= look.kR * 0.3)) return 'overhead';
  return look.el >= 20 || look.top >= 35 ? 'high' : 'low';
}

export function slotAt(inp: Inputs, f: Frame, t: number): Slot {
  const l = lights(t), sun = azEl(f, l.sun).el, moon = azEl(f, moonFrom(l, f.up)).el;
  const sky = skyglow(sun, moon, l.phase);
  const { kp, beyond } = kpAt(inp.kp, t);
  const live = inp.frames?.length ? 1 : inp.live ? liveShare(t, inp.live.validAt) : 0;
  const column = new Float32Array(ELEVATIONS.length);
  const look = survey(fieldAt(inp, t), f, sky, column);
  const cloud = cloudAt(inp.clouds, t);
  const outcome = outcomeOf(look, sky, sun, column[column.length - 1]);
  let chance = 0;
  if (sun < -6) {
    if (live < 1) {
      for (const [shift, weight] of SPREAD) {
        const near = shift === 0 && live === 0 ? look : survey(new KpOval(kp + shift, l.sun), f, sky);
        chance += weight * seen(near.margin);
      }
    }
    chance = chance * (1 - live) + seen(look.margin) * live;
    chance *= 1 - (cloud ?? 0) * 0.97;
  }
  return { t, sun, moon, lit: l.lit, cloud, kp, beyond, live, look, sky, column, outcome, chance };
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
    if (start >= b) { out.push({ start: a + 10 * HOUR, end: a + 14 * HOUR }); continue; } // midnight sun
    if (end <= now + 20 * MIN) continue;
    out.push({ start, end });
  }
  return out;
}

export function outlook(inp: Inputs): Night[] {
  const f = frameAt(inp.lat, inp.lon);
  let spans = nights(inp.lat, inp.lon, inp.now);
  if (inp.frames?.length) {
    const first = inp.frames[0].validAt, last = inp.frames[inp.frames.length - 1].validAt;
    spans = spans
      .map((s) => ({ start: Math.max(s.start, first), end: Math.min(s.end, last) }))
      .filter((s) => s.end - s.start >= 2 * STEP || first === last)
      .slice(0, first === last ? 1 : 3);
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

/** The best stretch of a night that is still ahead. */
export function bestWindow(night: Night, now: number): Window | null {
  const s = night.slots.filter((x) => x.t >= now - STEP);
  let best: Slot | null = null;
  for (const x of s) if (x.sun < -6 && (!best || x.chance > best.chance)) best = x;
  if (!best) return null;
  const enough = best.chance * 0.7;
  let i = s.indexOf(best), j = i;
  while (i > 0 && s[i - 1].chance >= enough) i--;
  while (j < s.length - 1 && s[j + 1].chance >= enough) j++;
  // The slot in the middle of the window stands for it better than a spike at one end.
  return { from: Math.max(now, s[i].t), to: s[j].t, best };
}

export interface Answer {
  outcome: Outcome;
  now: boolean; // the window is open already
  from: number;
  to: number;
  allNight: boolean;
  az: number;
  el: number;
  top: number;
  chance: number;
  cloud: 'clear' | 'some' | 'most' | null;
  moon: boolean; // moonlight takes a real part of it
  forecast: boolean;
  at: number; // the moment the sky view should show
  night: number;
  better: number | null; // a later night that looks clearly better
}

export function answer(all: Night[], now: number): Answer | null {
  if (!all.length) return null;
  const windows = all.map((n) => bestWindow(n, now));
  let i = 0;
  // Near dawn with little left, the coming night is the useful one.
  if (all[0].end - now < 5 * HOUR && (windows[0]?.best.chance ?? 0) < 0.15 && windows[1]) i = 1;
  const w = windows[i];
  if (!w) {
    const mid = (all[i].start + all[i].end) / 2;
    return { outcome: 'light' as const, now: false, from: mid, to: mid, allNight: false, az: 0, el: 0, top: 0, chance: 0, cloud: null, moon: false, forecast: true, at: mid, night: i, better: null };
  }
  const inside = all[i].slots.filter((s) => s.t >= w.from - STEP && s.t <= w.to);
  const mean = (pick: (s: Slot) => number) => inside.reduce((a, s) => a + pick(s), 0) / Math.max(1, inside.length);
  const covers = inside.filter((s) => s.cloud !== null);
  const cover = covers.length ? covers.reduce((a, s) => a + s.cloud!, 0) / covers.length : null;
  const b = w.best;
  const dark = all[i].slots.filter((s) => s.sun < -6 && s.t >= now - STEP);
  let better: number | null = null;
  windows.forEach((x, k) => {
    if (k > i && x && x.best.chance > 0.2 && x.best.chance > 1.6 * b.chance && (better === null || x.best.chance > windows[better]!.best.chance)) better = k;
  });
  return {
    outcome: b.outcome,
    now: w.from <= now + STEP,
    from: w.from,
    to: w.to,
    allNight: dark.length > 6 && inside.length >= dark.length * 0.85,
    az: b.look.az,
    el: b.look.el,
    top: b.look.top,
    chance: b.chance,
    cloud: cover === null ? null : cover > 0.75 ? 'most' : cover > 0.3 ? 'some' : 'clear',
    moon: mean((s) => moonglow(s.moon, phaseOf(s.lit))) > 2.5,
    forecast: b.live < 0.5,
    at: b.t,
    night: i,
    better,
  };
}
const phaseOf = (lit: number) => (Math.acos(clamp(2 * lit - 1, -1, 1)) * 180) / Math.PI;
export { glow };
