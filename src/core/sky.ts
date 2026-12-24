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
 * The faintest average glow that shows to the eye, by height and by how bright
 * the sky is. NOAA's value is a mean over about a hundred kilometres and three
 * hours of Kp, while the light gathers in sheets many times brighter. High up
 * the sheets are seen one by one with dark sky between them, so a mean of 0.8 kR
 * is enough. Low down they stand behind each other and run together into one even
 * glow, seen through haze, town light and trees: there it takes about 13.
 * The three numbers are set so that the first Kp lies near NOAA's view line both
 * under the oval and far from it: tests/calibration.test.ts holds them there.
 * The last part, for moonlight and twilight, is an assumption.
 */
export const EYE_HIGH = 0.8, EYE_LOW = 12, EYE_FALL = 40, EYE_LIGHT = 0.12;
export const eyeNeeds = (sky: number, el = 90) =>
  EYE_HIGH + EYE_LOW * Math.exp(-((Math.max(0, el) / EYE_FALL) ** 2)) + EYE_LIGHT * Math.max(0, sky - DARK);
/** The faintest that may be worth a long exposure: about as bright as a dark sky. */
export const cameraNeeds = (sky: number) => Math.max(1, 0.12 * sky);

export interface Look {
  az: number; // bearing of the brightest part
  el: number; // its height
  top: number; // how high the part you can see reaches
  kR: number;
  margin: number; // brightness over what the eye needs at that height, best over the sky
}
const AZ_STEP = 12;
export const ELEVATIONS = [2, 4, 6, 8, 11, 15, 20, 26, 33, 41, 50, 60, 70, 80, 90];

/** Look all round the sky once and report the best of it. */
export function survey(field: Field, f: Frame, sky: number, column?: Float32Array): Look {
  const best = { az: 0, el: 0, top: 0, kR: 0, margin: 0 };
  let sx = 0, sy = 0;
  const rows: { el: number; az: number; kR: number; margin: number }[] = [];
  ELEVATIONS.forEach((el, i) => {
    let most = 0, at = 0;
    const step = el === 90 ? 360 : AZ_STEP;
    for (let az = 0; az < 360; az += step) {
      const k = glow(field, f, az, el);
      if (k > most) { most = k; at = az; }
      if (el < 60) { sx += k * k * Math.cos(az * RAD); sy += k * k * Math.sin(az * RAD); }
    }
    if (column) column[i] = most;
    const margin = most / eyeNeeds(sky, el);
    rows.push({ el, az: at, kR: most, margin });
    best.margin = Math.max(best.margin, margin);
  });
  // The brightest part, of what can be seen if anything can.
  for (const r of rows) if (r.kR > best.kR && (best.margin < 1 || r.margin >= 1)) { best.kR = r.kR; best.el = r.el; best.az = r.az; }
  for (const r of rows) if (best.margin >= 1 ? r.margin >= 1 : r.kR >= best.kR * 0.5) best.top = r.el;
  // The brightest cell alone jumps about: use the balance point of the light.
  if (best.el < 60) best.az = (Math.atan2(sy, sx) * DEG + 360) % 360;
  return best;
}

/** NOAA's view line for a longitude: how far towards the equator it can be seen. */
export function noaaViewLine(field: Field, lon: number, north: boolean): number | null {
  let max = 0, at = 0;
  for (let a = 45; a < 85; a++) {
    const v = field.at(north ? a : -a, lon);
    if (v > max) { max = v; at = a; }
  }
  if (max < 5) return null;
  const lat = at - (max / 20 + 3); // Case et al. 2016, equation 2
  return north ? lat : -lat;
}
/**
 * The same limit from the geometry here: how far away the eye can see it, in the
 * moonlight there now. Null where the limit lies in daylight or twilight, so the
 * line ends there instead of bending in towards the pole.
 */
export function viewLimit(field: Field, lon: number, north: boolean, sun: V3, moon?: { up(f: Frame): number; phase: number }): number | null {
  const s = north ? 1 : -1, poleward = north ? 0 : 180;
  let start = 0, max = 0;
  for (let a = 40; a < 88; a++) {
    const v = field.at(s * a, lon);
    if (v > max) { max = v; start = a; }
  }
  if (flux(max) * KR_PER_FLUX < EYE_HIGH * 0.5) return null;
  let last: number | null = null;
  for (let a = start; a > 25; a -= 0.5) {
    const f = frameAt(s * a, lon), sky = moon ? skyglow(-90, moon.up(f), moon.phase) : DARK;
    let seen = false;
    for (const el of [8, 13, 20, 30, 45, 60, 90]) {
      for (const off of el === 90 ? [0] : [-40, 0, 40]) {
        if (glow(field, f, poleward + off, el) >= eyeNeeds(sky, el)) { seen = true; break; }
      }
      if (seen) break;
    }
    if (seen) last = s * a;
    else if (last !== null) break;
  }
  return last !== null && azEl(frameAt(last, lon), sun).el > -10 ? null : last;
}
