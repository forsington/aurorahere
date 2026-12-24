// Vectors on a spherical Earth of radius 1. x points to 0N 0E, z to the north pole.
export type V3 = [number, number, number];
export const RAD = Math.PI / 180;
export const DEG = 180 / Math.PI;
export const EARTH_KM = 6371;

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const norm = (a: V3): V3 => scale(a, 1 / Math.hypot(...a));

export function vec(lat: number, lon: number): V3 {
  const c = Math.cos(lat * RAD);
  return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)];
}
export const latOf = (v: V3) => Math.asin(clamp(v[2], -1, 1)) * DEG;
export const lonOf = (v: V3) => Math.atan2(v[1], v[0]) * DEG;

export interface Frame { up: V3; east: V3; north: V3 }
export function frameAt(lat: number, lon: number): Frame {
  const up = vec(lat, lon);
  const east: V3 = [-Math.sin(lon * RAD), Math.cos(lon * RAD), 0];
  return { up, east, north: cross(up, east) };
}
/** Direction of a compass bearing (0 north, 90 east) and a height above the horizon. */
export function lookDir(f: Frame, az: number, el: number): V3 {
  const c = Math.cos(el * RAD);
  return add(add(scale(f.north, c * Math.cos(az * RAD)), f.east, c * Math.sin(az * RAD)), f.up, Math.sin(el * RAD));
}
export function azEl(f: Frame, d: V3): { az: number; el: number } {
  return {
    az: (Math.atan2(dot(d, f.east), dot(d, f.north)) * DEG + 360) % 360,
    el: Math.asin(clamp(dot(d, f.up), -1, 1)) * DEG,
  };
}

/** Distance along a ray from the ground to a shell `km` up, in Earth radii. */
export function shellDistance(sinEl: number, km: number): number {
  const h = km / EARTH_KM;
  return Math.sqrt(sinEl * sinEl + h * (2 + h)) - sinEl;
}
/** How far away on the ground, in degrees of arc, a layer `km` up is when seen at `el`. */
export function groundArc(el: number, km: number): number {
  const s = Math.sin(el * RAD), c = Math.cos(el * RAD);
  const t = shellDistance(s, km);
  return Math.atan2(t * c, 1 + t * s) * DEG;
}
/** Height above the horizon of a layer `km` up, over a point `distKm` away. */
export function elevationOf(distKm: number, km: number): number {
  const a = distKm / EARTH_KM, r = 1 + km / EARTH_KM;
  return Math.atan2(r * Math.cos(a) - 1, r * Math.sin(a)) * DEG;
}

// Centred dipole, IGRF-14 for 2025.0: the pole of the geomagnetic field as a whole.
export const MAG_POLE = { lat: 80.79, lon: -72.76 };
const M: V3 = vec(MAG_POLE.lat, MAG_POLE.lon);
const MX: V3 = norm(cross(cross(M, [0, 0, 1]), M)); // towards the geographic pole
const MY: V3 = cross(M, MX);
/** Unit vectors of the dipole: its axis, and two across it. */
export const MAG_AXES = { m: M, x: MX, y: MY };
export function magnetic(v: V3): { lat: number; lon: number } {
  return { lat: latOf([0, 0, dot(v, M)]), lon: Math.atan2(dot(v, MY), dot(v, MX)) * DEG };
}
export const magneticLat = (lat: number, lon: number) => magnetic(vec(lat, lon)).lat;
