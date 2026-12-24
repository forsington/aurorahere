// How bright the aurora is in each direction of one person's sky, and whether
// that is enough to see against twilight, moonlight and cloud.
//
// Brightness is in kilorayleigh (kR). One kR of the green line is about as
// bright as a dark, moonless sky, which makes it a handy unit for both.
import { DEG, EARTH_KM, RAD, azEl, clamp, frameAt, lookDir, shellDistance, type Frame, type V3 } from './geo.ts';
import { flux, type Field } from './ovation.ts';

/** The glowing layer, as thin shells: height in km and share of the light. */
export const SHELLS: readonly [number, number][] = [
  [102, 0.13], [110, 0.24], [120, 0.22], [134, 0.17], [152, 0.12], [178, 0.08], [215, 0.04],
];
/** Green light for each mW per square metre of electrons, straight up. */
export const KR_PER_FLUX = 1.7;
/** Light lost for each thickness of air, in magnitudes, at a clear site. */
export const EXTINCTION = 0.2;

/** Thicknesses of air along a line of sight (Kasten and Young 1989). */
export const airmass = (el: number) =>
  1 / (Math.sin(Math.max(0, el) * RAD) + 0.50572 * (Math.max(0, el) + 6.07995) ** -1.6364);
export const transmission = (el: number) => 10 ** (-0.4 * EXTINCTION * airmass(el));

/** Brightness in kR towards one compass bearing and height, after the air. */
export function glow(field: Field, f: Frame, az: number, el: number): number {
  const d = lookDir(f, az, el), s = Math.sin(el * RAD);
  let sum = 0;
  for (const [km, share] of SHELLS) {
    const t = shellDistance(s, km), r = 1 + km / EARTH_KM;
    const x = f.up[0] + d[0] * t, y = f.up[1] + d[1] * t, z = f.up[2] + d[2] * t;
    const v = field.at(Math.asin(clamp(z / r, -1, 1)) * DEG, Math.atan2(y, x) * DEG);
    if (v < 0.5) continue;
    // A thin shell seen at a slant is longer along the line of sight.
    const slant = Math.sqrt(1 - ((1 - s * s) / (r * r)));
    sum += (share * flux(v)) / slant;
  }
  return sum * KR_PER_FLUX * transmission(el);
}

/** Lux on the ground from a clear twilight sky, by the Sun's altitude. */
const TWILIGHT: [number, number][] = [
  [-18, 6.5e-4], [-15, 2.3e-3], [-12, 8.1e-3], [-9, 0.15], [-6, 3.4], [-3, 60], [0, 730], [5, 5000], [20, 30000], [90, 100000],
];
const KR_PER_LUX = 1 / Math.PI / 1.93e-4;
export const DARK = 0.9; // a moonless night sky far from towns, in kR

export function skyglow(sunAlt: number, moonAlt: number, moonPhase: number): number {
  let twilight = 0;
  if (sunAlt > -18) {
    const i = Math.max(1, TWILIGHT.findIndex(([a]) => a >= sunAlt));
    const [a0, l0] = TWILIGHT[i - 1], [a1, l1] = TWILIGHT[i];
    const lux = Math.exp(Math.log(l0) + ((Math.log(l1) - Math.log(l0)) * (sunAlt - a0)) / (a1 - a0));
    // The sky away from the Sun has roughly a third of the average.
    twilight = Math.max(0, lux - 6.5e-4) * KR_PER_LUX * 0.3;
  }
  return DARK + twilight + moonglow(moonAlt, moonPhase);
}
/** Moonlight in the sky, in kR. A high full Moon makes about 12. */
export function moonglow(alt: number, phase: number): number {
  if (alt <= -1) return 0;
  const law = 10 ** (-0.4 * (0.026 * phase + 4e-9 * phase ** 4)); // Krisciunas and Schaefer 1991
  return 12 * law * 10 ** (-0.4 * 0.17 * (airmass(alt) - 1)) * clamp((alt + 1) / 2, 0, 1);
}

/**
 * When the eye sees it. Two conditions in one: the glow must be as bright as
 * class I on the usual scale, 1 kR, "barely visible" (WMO), and it must be that
 * bright over a good part of the sky. NOAA's value is a mean over about a hundred
 * kilometres and three hours of Kp, while the light gathers in sheets, so a mean
 * that covers little sky is often dark there at the moment one looks. The air has
 * taken its part already in glow(), and nothing more is asked near the horizon.
 * The 1 kR comes from that scale. The part of the sky has no source of its own:
 * it is set so that the first Kp lies near NOAA's view line both under the oval
 * and far from it, and tests/calibration.test.ts holds it there. What moonlight
 * and twilight add is an assumption.
 */
export const EYE = 1, EYE_SKY = 0.4, EYE_LIGHT = 0.12;
export const eyeNeeds = (sky: number) => EYE + EYE_LIGHT * Math.max(0, sky - DARK);
/** For the pictures: 0 where the whole sky is far below what the eye needs, 1 where it can be seen. */
export const showing = (margin: number) => { const t = clamp((margin - 0.1) / 0.9, 0, 1); return t * t * (3 - 2 * t); };
/** The faintest that may be worth a long exposure: about as bright as a dark sky. */
export const cameraNeeds = (sky: number) => Math.max(1, 0.12 * sky);

export interface Look {
  az: number; // bearing of the brightest part
  el: number; // its height
  top: number; // how high the light reaches while at least SUBSTANTIAL of the brightest
  kR: number; // the brightest part
  margin: number; // how many times brighter than the eye needs. From 1 it can be seen
}
/** Light is said to reach a height only if it has at least this share of the brightest there. */
export const SUBSTANTIAL = 1 / 3;
export const ELEVATIONS = [2, 4, 6, 8, 11, 15, 20, 26, 33, 41, 50, 60, 70, 80, 90];
/** The share of the sky that belongs to each of them. */
const BAND = ELEVATIONS.map((el, i) => {
  const edge = (a: number, b: number) => Math.sin(((a + b) / 2) * RAD);
  return (i === ELEVATIONS.length - 1 ? 1 : edge(el, ELEVATIONS[i + 1])) - (i ? edge(ELEVATIONS[i - 1], el) : 0);
});
/** The brightness that EYE_SKY of the sky reaches: cells of [kR, share of the sky]. */
function widely(cells: [number, number][]): number {
  cells.sort((a, b) => b[0] - a[0]);
  let area = 0;
  for (let i = 0; i < cells.length; i++) {
    const [k, w] = cells[i];
    if (area + w >= EYE_SKY) { const last = i ? cells[i - 1][0] : k; return last + ((k - last) * (EYE_SKY - area)) / w; }
    area += w;
  }
  return 0;
}
const AZ_STEP = 12;

/** Look all round the sky once and report what it holds. */
export function survey(field: Field, f: Frame, sky: number, column?: Float32Array): Look {
  const best = { az: 0, el: 0, top: 0, kR: 0, margin: 0 }, cells: [number, number][] = [], most: number[] = [];
  let bright: number[] = [];
  ELEVATIONS.forEach((el, i) => {
    const row: number[] = [], step = el === 90 ? 360 : AZ_STEP;
    for (let az = 0; az < 360; az += step) { const k = glow(field, f, az, el); row.push(k); cells.push([k, (BAND[i] * step) / 360]); }
    most.push(Math.max(...row));
    if (column) column[i] = most[i];
    if (most[i] > best.kR) { best.kR = most[i]; best.el = el; best.az = row.indexOf(most[i]) * step; bright = row; }
  });
  best.margin = widely(cells) / eyeNeeds(sky);
  if (best.kR > 0) ELEVATIONS.forEach((el, i) => { if (most[i] >= best.kR * SUBSTANTIAL) best.top = el; });
  // The brightest cell alone jumps about: use the balance of the light near it, at that height.
  if (best.el < 90) {
    let x = 0, y = 0;
    bright.forEach((k, j) => {
      const off = (j * AZ_STEP - best.az) * RAD;
      if (Math.cos(off) > 0.45) { x += k * k * Math.cos(off); y += k * k * Math.sin(off); }
    });
    if (x > 0) best.az = (best.az + Math.atan2(y, x) * DEG + 360) % 360;
  }
  return best;
}

/** NOAA's view line for a longitude: how far towards the equator it can be seen. */
export function noaaViewLine(field: Field, lon: number, north: boolean, step = 0.1): number | null {
  let max = 0, at = 0;
  for (let i = 0; i < 40 / step; i++) {
    const a = 45 + i * step, v = field.at(north ? a : -a, lon);
    if (v > max) { max = v; at = a; }
  }
  if (max < 5) return null;
  const lat = at - (max / 20 + 3); // Case et al. 2016, equation 2
  return north ? lat : -lat;
}
/**
 * The same limit by the rule here: how far away the eye can see it, in the
 * moonlight there now. Null where the limit lies in daylight or twilight, so the
 * line ends there instead of bending in towards the pole.
 */
export function viewLimit(field: Field, lon: number, north: boolean, sun: V3, moon?: { up(f: Frame): number; phase: number }): number | null {
  const s = north ? 1 : -1;
  let start = 0, max = 0;
  for (let a = 40; a < 88; a++) {
    const v = field.at(s * a, lon);
    if (v > max) { max = v; start = a; }
  }
  if (flux(max) * KR_PER_FLUX < EYE * 0.3) return null;
  const seen = (a: number) => {
    const f = frameAt(s * a, lon), cells: [number, number][] = [];
    ELEVATIONS.forEach((el, i) => { const step = el === 90 ? 360 : 24; for (let az = 0; az < 360; az += step) cells.push([glow(field, f, az, el), (BAND[i] * step) / 360]); });
    return widely(cells) >= eyeNeeds(moon ? skyglow(-90, moon.up(f), moon.phase) : DARK);
  };
  if (!seen(start)) return null;
  let near = start, far = Math.max(20, start - 25);
  while (near - far > 0.2) { const mid = (near + far) / 2; if (seen(mid)) near = mid; else far = mid; }
  return azEl(frameAt(s * near, lon), sun).el > -10 ? null : s * near;
}
