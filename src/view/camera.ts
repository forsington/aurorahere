// One camera for both views. In space it looks down at the globe. On the ground
// it looks at the horizon. Moving between them is a single path.
import { DEG, RAD, add, clamp, cross, dot, frameAt, lonOf, latOf, mix, norm, scale, smooth, vec, type V3 } from '../core/geo.ts';

export interface View {
  up: V3; // unit vector to the camera
  alt: number; // Earth radii above the ground
  right: V3;
  top: V3;
  fwd: V3;
  scale: number; // pixels for each unit of tan(angle / 2)
  cx: number; // pixel looked straight at, from the top left
  cy: number;
}

export interface Pose {
  lat: number; // under the camera in space
  lon: number;
  far: number; // height in Earth radii in space
  az: number; // looking bearing on the ground
  pitch: number; // degrees above the horizon
  reach: number; // height in degrees at the top edge of the ground view
}

export interface Frame2D { w: number; h: number; horizon: number; globeX: number; globeY: number; globeR: number }

/** u goes from 0 in space to 1 on the ground. */
export function view(p: Pose, home: { lat: number; lon: number } | null, u: number, f: Frame2D): View {
  const from = vec(p.lat, p.lon);
  const goal = home ? vec(home.lat, home.lon) : from;
  const move = smooth(0, 0.62, u);
  const up = slerp(from, goal, move);
  // Height falls evenly on a log scale, so the ground rushes up at the end.
  const lo = 2e-5;
  const alt = u >= 1 ? lo : Math.exp(mix(Math.log(p.far), Math.log(lo), smooth(0, 1, u) ** 1.15));
  const fr = frameAt(latOf(up), lonOf(up));
  const turn = smooth(0.3, 1, u);
  const head = shortest(0, p.az) * smooth(0.1, 0.85, u);
  const pitch = mix(-90, p.pitch, turn);
  const flat = add(scale(fr.north, Math.cos(head * RAD)), fr.east, Math.sin(head * RAD));
  const fwd = norm(add(scale(flat, Math.cos(pitch * RAD)), fr.up, Math.sin(pitch * RAD)));
  const top = norm(add(scale(flat, -Math.sin(pitch * RAD)), fr.up, Math.cos(pitch * RAD)));
  const right = cross(fwd, top);
  // In space the globe's edge should sit at globeR pixels.
  const edge = Math.asin(1 / (1 + p.far));
  const space = f.globeR / Math.tan(edge / 2);
  const ground = f.horizon / Math.tan((clamp(p.reach, 25, 92) / 2) * RAD);
  return {
    up, alt, right, top, fwd,
    scale: Math.exp(mix(Math.log(space), Math.log(ground), turn)),
    cx: mix(f.globeX, f.w / 2, turn),
    cy: mix(f.globeY, f.horizon, turn),
  };
}
const shortest = (a: number, b: number) => ((((b - a) % 360) + 540) % 360) - 180;

function slerp(a: V3, b: V3, t: number): V3 {
  const w = Math.acos(clamp(dot(a, b), -1, 1));
  if (w < 1e-5) return t > 0.5 ? b : a;
  return add(scale(a, Math.sin((1 - t) * w) / Math.sin(w)), b, Math.sin(t * w) / Math.sin(w));
}

/** Screen position of a direction, or null when it is behind. */
export function project(v: View, d: V3): { x: number; y: number } | null {
  const z = dot(d, v.fwd);
  if (z < -0.7) return null;
  return { x: v.cx + (dot(d, v.right) / (1 + z)) * v.scale, y: v.cy - (dot(d, v.top) / (1 + z)) * v.scale };
}
/** Direction under a pixel. */
export function unproject(v: View, x: number, y: number): V3 {
  const qx = (x - v.cx) / v.scale, qy = (v.cy - y) / v.scale, q = qx * qx + qy * qy;
  return norm(add(add(scale(v.right, 2 * qx), v.top, 2 * qy), v.fwd, 1 - q));
}
/** The point of the ground under a pixel. */
export function groundAt(v: View, x: number, y: number): { lat: number; lon: number } | null {
  const d = unproject(v, x, y), r0 = 1 + v.alt, b = dot(v.up, d) * r0;
  const q = b * b - v.alt * (2 + v.alt);
  if (b >= 0 || q <= 0) return null;
  const p = norm(add(scale(v.up, r0), d, -b - Math.sqrt(q)));
  return { lat: latOf(p), lon: lonOf(p) };
}
/** Screen position of a point on the ground, or null when the globe hides it. */
export function projectGround(v: View, lat: number, lon: number): { x: number; y: number; facing: number } | null {
  const p = vec(lat, lon), ray = norm(add(p, v.up, -(1 + v.alt)));
  const facing = -dot(p, ray);
  if (facing <= 0) return null;
  const s = project(v, ray);
  return s && { ...s, facing };
}
export const degreesAcross = (v: View, px: number) => 2 * Math.atan(px / v.scale / 2) * 2 * DEG * 0.5;
