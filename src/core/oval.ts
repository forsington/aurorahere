// The oval for a given Kp, used where NOAA forecasts Kp but no grid.
// The shape and the numbers come from pipeline/fit_oval.py.
import { RAD, magnetic, vec, type V3 } from './geo.ts';
import type { Field } from './ovation.ts';
import { OVAL as P } from './oval-fit.ts';

export class KpOval implements Field {
  private sunLon: number;
  private k: number;
  private we: number;
  private wp: number;
  private a: number;
  constructor(kp: number, sun: V3) {
    const k = Math.max(0, Math.min(9, kp));
    this.k = k;
    this.sunLon = magnetic(sun).lon;
    this.we = P.e0 + P.eK * k;
    this.wp = P.p0 + P.pK * k;
    this.a = P.a0 + P.aK * k + P.aKK * k * k;
  }
  at(lat: number, lon: number): number {
    return this.atVec(vec(lat, lon));
  }
  atVec(v: V3): number {
    const m = magnetic(v), ml = Math.abs(m.lat), k = this.k;
    if (ml < 30) return 0;
    const phi = (m.lon - this.sunLon + 180) * RAD, l = m.lon * RAD;
    const cp = Math.cos(phi), sp = Math.sin(phi);
    const c1 = Math.cos(l), s1 = Math.sin(l), c2 = c1 * c1 - s1 * s1, s2 = 2 * c1 * s1;
    const local = m.lat > 0
      ? P.n1c * c1 + P.n1s * s1 + P.n2c * c2 + P.n2s * s2
      : P.s1c * c1 + P.s1s * s1 + P.s2c * c2 + P.s2s * s2;
    const d = ml - (P.c0 + P.cK * k + (P.cCos + P.cCosK * k) * cp + P.cSin * sp + local);
    const w = d < 0 ? this.we : this.wp;
    const e = this.a + P.aCos * cp + P.aSin * sp - 0.5 * (d / w) ** 2;
    return Math.min(100, Math.exp(e));
  }
}

/** Degrees from the middle of the fitted oval at magnetic midnight on a quiet night, towards the pole. */
export function depth(lat: number, lon: number): number {
  const m = magnetic(vec(lat, lon)), l = m.lon * RAD, c = Math.cos(l), s = Math.sin(l), c2 = c * c - s * s, s2 = 2 * c * s;
  const local = m.lat > 0
    ? P.n1c * c + P.n1s * s + P.n2c * c2 + P.n2s * s2
    : P.s1c * c + P.s1s * s + P.s2c * c2 + P.s2s * s2;
  return Math.abs(m.lat) - (P.c0 + P.cCos + local);
}
/**
 * Does a place lie so far on the polar side of the oval that Kp says little about
 * it? The fit has nothing to say there: aurora inside the oval follows the
 * magnetic field of the solar wind more than Kp.
 */
export const insideOval = (lat: number, lon: number) => depth(lat, lon) > 3.5;
/** Under the oval or beside it, so that a night without aurora is a weak one and not a distant one. */
export const nearOval = (lat: number, lon: number) => depth(lat, lon) > -5;

/** Fade from one field to another. */
export class Blend implements Field {
  private a: Field;
  private b: Field;
  private t: number;
  constructor(a: Field, b: Field, t: number) {
    this.a = a;
    this.b = b;
    this.t = t;
  }
  at(lat: number, lon: number): number {
    return this.a.at(lat, lon) * (1 - this.t) + this.b.at(lat, lon) * this.t;
  }
}
