// Sun and Moon, after Meeus, "Astronomical Algorithms", chapters 12, 22, 25, 47.
// Truncated to about 0.01 degrees for the Sun and 0.02 for the Moon.
import { DEG, RAD, add, dot, norm, scale, type Frame, type V3, azEl, EARTH_KM } from './geo.ts';

const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);

const julianDay = (ms: number) => ms / 86400000 + 2440587.5;
/** Centuries since 2000 in terrestrial time, which runs about 69 s ahead of UTC. */
const centuries = (ms: number) => (julianDay(ms + 69000) - 2451545) / 36525;

/** Greenwich sidereal angle in degrees. */
export function sidereal(ms: number): number {
  const d = julianDay(ms) - 2451545;
  return (((280.46061837 + 360.98564736629 * d + nutation(centuries(ms)) * 0.9175) % 360) + 360) % 360;
}
const nutation = (T: number) => -0.00478 * sin(125.04 - 1934.136 * T) - 0.00037 * sin(2 * (280.466 + 36000.77 * T));
const obliquity = (T: number) => 23.439291 - 0.0130042 * T + 0.00256 * cos(125.04 - 1934.136 * T);

/** Ecliptic longitude and latitude to a unit vector in the equator of date. */
function equatorial(lon: number, lat: number, eps: number): V3 {
  const x = cos(lat) * cos(lon), y = cos(lat) * sin(lon), z = sin(lat);
  return [x, y * cos(eps) - z * sin(eps), y * sin(eps) + z * cos(eps)];
}

export function sun(ms: number): V3 {
  const T = centuries(ms);
  const L = 280.46646 + 36000.76983 * T;
  const M = 357.52911 + 35999.05029 * T;
  const C = (1.914602 - 0.004817 * T) * sin(M) + 0.019993 * sin(2 * M) + 0.000289 * sin(3 * M);
  return equatorial(L + C - 0.00569 + nutation(T), 0, obliquity(T));
}

// D, M, M', F, then longitude (1e-6 degree) and distance (metres).
const LON = [
  [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
];
const LAT = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200],
];

/** The Moon from the Earth's centre: direction and distance in km. */
export function moon(ms: number): { dir: V3; km: number } {
  const T = centuries(ms);
  const L = 218.3164477 + 481267.88123421 * T;
  const D = 297.8501921 + 445267.1114034 * T;
  const M = 357.5291092 + 35999.0502909 * T;
  const Mp = 134.9633964 + 477198.8675055 * T;
  const F = 93.272095 + 483202.0175233 * T;
  const E = 1 - 0.002516 * T;
  let l = 0, b = 0, r = 0;
  for (const [d, m, p, f, sl, sr] of LON) {
    const a = d * D + m * M + p * Mp + f * F, e = m ? E : 1;
    l += e * sl * sin(a);
    r += e * sr * cos(a);
  }
  for (const [d, m, p, f, sb] of LAT) b += (m ? E : 1) * sb * sin(d * D + m * M + p * Mp + f * F);
  const A1 = 119.75 + 131.849 * T;
  l += 3958 * sin(A1) + 1962 * sin(L - F);
  b += -2235 * sin(L) + 382 * sin(313.45 + 481266.484 * T);
  return { dir: equatorial(L + l / 1e6 + nutation(T), b / 1e6, obliquity(T)), km: 385000.56 + r / 1000 };
}

/** Equator-of-date vector to the frame that turns with the Earth. */
export function toEarth(v: V3, ms: number): V3 {
  const g = sidereal(ms), c = cos(g), s = sin(g);
  return [v[0] * c + v[1] * s, -v[0] * s + v[1] * c, v[2]];
}

export interface Lights {
  sun: V3; // towards the Sun, Earth-fixed
  moon: V3; // towards the Moon from the Earth's centre, Earth-fixed
  moonKm: number;
  lit: number; // lit fraction of the Moon
  phase: number; // angle Sun, Moon, Earth in degrees: 0 full, 180 new
}
export function lights(ms: number): Lights {
  const s = sun(ms), m = moon(ms);
  // Sun, Moon, Earth angle with the Sun at 1 au.
  const toSun = norm(add(scale(s, 149597870), m.dir, -m.km));
  const phase = Math.acos(Math.max(-1, Math.min(1, -dot(toSun, m.dir)))) * DEG;
  return { sun: toEarth(s, ms), moon: toEarth(m.dir, ms), moonKm: m.km, lit: (1 + Math.cos(phase * RAD)) / 2, phase };
}

/** Direction to the Moon from a place on the ground: it is near enough for parallax. */
export const moonFrom = (l: Lights, up: V3): V3 => norm(add(scale(l.moon, l.moonKm / EARTH_KM), up, -1));
export const altitude = (f: Frame, d: V3) => azEl(f, d);

/** Rotation from J2000 star positions to the Earth-fixed frame, as rows. */
export function starMatrix(ms: number): V3[] {
  const T = centuries(ms);
  const z1 = 0.6406161 * T, z2 = 0.6406161 * T + 0.0003041 * T * T, th = 0.556753 * T;
  const rot = (v: V3): V3 => {
    const a: V3 = [v[0] * cos(z1) - v[1] * sin(z1), v[0] * sin(z1) + v[1] * cos(z1), v[2]];
    const b: V3 = [a[0] * cos(th) - a[2] * sin(th), a[1], a[0] * sin(th) + a[2] * cos(th)];
    return toEarth([b[0] * cos(z2) - b[1] * sin(z2), b[0] * sin(z2) + b[1] * cos(z2), b[2]], ms);
  };
  const c = [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
  return [0, 1, 2].map((i) => [c[0][i], c[1][i], c[2][i]]) as V3[];
}
