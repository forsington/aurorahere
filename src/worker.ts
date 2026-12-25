import { Grid } from './core/ovation.ts';
import { HOUR, answer, fieldAt, outlook, type Answer, type Inputs, type Night } from './core/outlook.ts';
import { lights, moonFrom } from './core/ephemeris.ts';
import { azEl, type Frame } from './core/geo.ts';
import { viewLimit } from './core/sky.ts';
import type { CloudStep, KpStep } from './core/feeds.ts';

export interface Ask {
  id: number;
  kind: 'outlook' | 'limit' | 'storm'; // 'storm' is a past night, worked out while tonight is on show
  live: { cells: Uint8Array; validAt: number; madeFrom: number } | null;
  kp: KpStep[];
  frames: { cells: Uint8Array; validAt: number; madeFrom: number }[];
  past: boolean;
  lat: number;
  lon: number;
  now: number; // for 'limit', the moment shown
  clouds: CloudStep[];
}
export type Reply =
  | { id: number; kind: 'outlook' | 'storm'; nights: Night[]; answer: Answer | null }
  | { id: number; kind: 'limit'; runs: [number, number][][] };

self.onmessage = (e: MessageEvent<Ask>) => {
  const a = e.data;
  const grid = (g: { cells: Uint8Array; validAt: number; madeFrom: number }) => new Grid(g.cells, g.validAt, g.madeFrom);
  const live = a.live && grid(a.live);
  const inp: Inputs = { lat: a.lat, lon: a.lon, now: a.now, live, kp: a.kp, clouds: a.clouds, frames: a.frames.map(grid), past: a.past };
  let reply: Reply;
  if (a.kind !== 'limit') {
    const nights = outlook(inp);
    reply = { id: a.id, kind: a.kind, nights, answer: answer(nights, (a.past || a.frames.length) && nights.length ? nights[0].start - HOUR : a.now) };
  } else {
    const field = fieldAt(inp, a.now), l = lights(a.now), moon = { up: (f: Frame) => azEl(f, moonFrom(l, f.up)).el, phase: l.phase }, runs: [number, number][][] = [];
    for (const north of [true, false]) {
      const raw: (number | null)[] = [];
      for (let lon = 0; lon < 360; lon += 4) raw.push(viewLimit(field, lon, north, l.sun, moon));
      // One pass of smoothing hides the half-degree steps of the search.
      const n = raw.length;
      const even = raw.map((v, i) => {
        const p = raw[(i + n - 1) % n], q = raw[(i + 1) % n];
        return v === null || p === null || q === null ? v : (p + 2 * v + q) / 4;
      });
      let run: [number, number][] = [];
      const first = runs.length;
      for (let i = 0; i <= n; i++) {
        const v = even[i % n], prev = even[(i + n - 1) % n];
        if (v === null || (run.length && prev !== null && Math.abs(prev - v) > 7)) { if (run.length > 1) runs.push(run); run = []; }
        if (v !== null) run.push([v, i * 4]);
      }
      if (run.length > 1) runs.push(run);
      // The line may cross longitude 0, where the search began: join its two ends.
      const a = runs[first], b = runs[runs.length - 1];
      if (runs.length - first > 1 && a[0][1] === 0 && b[b.length - 1][1] === 360) { b.push(...a.slice(1).map(([lat, lon]): [number, number] => [lat, lon + 360])); runs.splice(first, 1); }
    }
    reply = { id: a.id, kind: 'limit', runs: runs.filter((r) => r.length > 4).map(curve) };
  }
  self.postMessage(reply);
};

/** Catmull-Rom between the points, so the line on the globe has no corners. */
function curve(p: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < 4; k++) {
      const t = k / 4, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
