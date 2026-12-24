// The aurora itself, drawn in two passes that run on the graphics card.
//
// 1. The map: how much light falls above each point of the ground, as NOAA's
//    value times a pattern of folded sheets and rays whose mean is 1.
// 2. The march: each line of sight is followed through the layer, 88 to 330 km
//    up. Every point on the way is carried down its magnetic field line to the
//    map, so rays lean as they do in the sky and meet at the magnetic zenith.
//
// Where the light is, how bright and how high come from NOAA's model and the
// height profile. The pattern only shares it out: see README, "Known flaws".
import { EARTH_KM, MAG_AXES } from '../core/geo.ts';
import { EXTINCTION, KR_PER_FLUX } from '../core/sky.ts';
import { CAMERA, f } from './common.ts';

const v3 = (a: readonly number[]) => `vec3(${a.map(f).join(', ')})`;

export const MAP_SIZE = 1024;

/** The window of the map: finer in the middle, where the layer is close. */
const WINDOW = `
const vec3 M = ${v3(MAG_AXES.m)};
const vec3 MX = ${v3(MAG_AXES.x)};
const vec3 MY = ${v3(MAG_AXES.y)};
const float R = ${f(EARTH_KM)};
uniform mat3 uWindow[2]; // north and south, columns: east, north, centre
uniform vec2 uReach;     // km at the edge, km over which it is fine
`;

const NOISE = `
vec3 hash(vec3 p) {
  uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = q.x ^ q.y ^ q.z;
  return vec3(n * uvec3(1597334673u, 3812015801u, 2798796415u)) / 4294967295.0;
}
// Three smooth random values, each from 0 to 1 with mean one half.
vec3 noise(vec3 p) {
  vec3 i = floor(p), t = p - i;
  t = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), t.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), t.x), t.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), t.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), t.x), t.y), t.z);
}
`;

export const mapFrag = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
${WINDOW}
uniform sampler2D uField;
uniform float uTime;       // seconds
uniform float uActive;     // 0 on a quiet night, 1 in a storm, from the power in the map
uniform int uSide;         // 0 north, 1 south
uniform float uStructure;  // 0 is the plain average
out vec4 light;            // green, green times height, the model's own value, green times foot
${NOISE}
float value(vec3 p) {
  // Smooth (cubic B-spline) reading of the one-degree grid in four taps.
  vec2 uv = vec2(degrees(atan(p.y, p.x)), degrees(asin(clamp(p.z, -1.0, 1.0))) + 90.0);
  vec2 i = floor(uv), t = uv - i;
  vec2 w0 = (1.0 - t) * (1.0 - t) * (1.0 - t) / 6.0;
  vec2 w1 = (4.0 - 6.0 * t * t + 3.0 * t * t * t) / 6.0;
  vec2 w3 = t * t * t / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 size = vec2(360.0, 181.0);
  vec2 a = (i - 0.5 + w1 / g0) / size, b = (i + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * texture(uField, a).r + g1.x * texture(uField, vec2(b.x, a.y)).r)
       + g1.y * (g0.x * texture(uField, vec2(a.x, b.y)).r + g1.x * texture(uField, b).r);
}
float flux(float v) { return v > 12.0 ? (v - 10.0) / 8.0 : 0.25 * pow(v / 12.0, 3.0); }

// Parallel sheets. around: km along the oval, z: km across it. Mean 1.
float sheets(vec3 q, float apart, float wide, float seed) {
  float x = q.z / apart, sum = 0.0;
  float first = floor(x) - 1.0;
  for (float k = first; k < first + 4.0; k += 1.0) {
    vec3 n = noise(vec3(q.xy / 420.0 + 19.7 * k, seed + k * 7.3));
    float off = (x - k - 0.5 - 0.9 * (n.x - 0.5)) * apart;
    // Sharp towards the equator, softer behind, as arcs often are.
    float w = off < 0.0 ? wide * 0.8 : wide * 1.2;
    float core = exp(-0.5 * off * off / (w * w));
    float halo = exp(-0.5 * off * off / (w * w * 16.0));
    float bright = n.y * n.y * n.y * 6.2;
    sum += bright * (0.66 * core + 0.085 * halo);
  }
  return sum * apart / (wide * 2.5066);
}

void main() {
  vec2 e = gl_FragCoord.xy / ${f(MAP_SIZE)} * 2.0 - 1.0;
  vec2 q = uReach.y * sinh(e * asinh(uReach.x / uReach.y)) / R;
  float rr = dot(q, q);
  if (rr > 0.98) { light = vec4(0.0); return; }
  vec3 p = (uSide == 0 ? uWindow[0] : uWindow[1]) * vec3(q, sqrt(1.0 - rr));
  float F = flux(value(p));
  if (F < 0.004) { light = vec4(0.0); return; }

  vec3 m = vec3(dot(p, MX), dot(p, MY), dot(p, M));
  vec2 around = m.xy / max(length(m.xy), 1e-4);
  // Kilometres: along the oval on a cylinder, so there is no seam, and across it.
  vec3 k = vec3(around * 2490.0, asin(clamp(m.z, -1.0, 1.0)) * R);
  vec2 along = vec2(-around.y, around.x);

  // Nothing thinner than this map can hold: from space the rays run together.
  vec2 cell = 2.0 / ${f(MAP_SIZE)} * asinh(uReach.x / uReach.y) * sqrt(q * q * R * R + uReach.y * uReach.y);
  float grain = max(cell.x, cell.y);

  float here = smoothstep(0.7, 6.0, F);     // how strong it is right here
  float g = uActive, t = uTime;
  // Folds, from the size of a country down to single curls.
  vec3 a = noise(k / 520.0 + vec3(0.0, 0.0, t * 0.0035)) - 0.5;
  vec3 b = noise(k / 150.0 + vec3(t * 0.009, 3.1, t * 0.006)) - 0.5;
  vec3 c = noise(k / 47.0 + vec3(5.2, t * 0.021, t * 0.017)) - 0.5;
  float A = mix(50.0, 190.0, g), B = mix(6.0, 105.0, g) * mix(0.5, 1.0, here), C = mix(0.0, 34.0, g) * here;
  vec3 w = k;
  w.z += a.x * A + b.x * B + c.x * C;
  w.xy += along * (a.y * A + b.y * B + c.y * C);

  float calm = sheets(k + vec3(0.0, 0.0, a.x * 60.0), 260.0, 27.0, 1.0);
  float arcs = sheets(w, 92.0, max(mix(5.5, 3.4, g), grain * 1.7), 11.0);
  float more = sheets(w * vec3(1.0, 1.0, 0.92) + vec3(0.0, 0.0, b.z * B * 0.8), 47.0, max(2.7, grain * 1.7), 23.0);

  // Rays: light bunched along the sheet, drifting along it.
  vec2 s = w.xy + along * t * mix(0.15, 0.9, g);
  float r1 = noise(vec3(s / 3.6, w.z / 60.0 + t * 0.05)).x;
  float r2 = noise(vec3(s / 13.0, w.z / 90.0 + t * 0.03)).y;
  float r3 = noise(vec3(s / 95.0, w.z / 160.0 - t * 0.012)).z;
  r1 = mix(r1, 0.5, smoothstep(1.2, 3.0, grain));
  r2 = mix(r2, 0.5, smoothstep(4.0, 9.0, grain));
  r3 = mix(r3, 0.5, 0.7 * smoothstep(3.0, 9.0, grain));
  float ray = (0.25 + 5.1 * r1 * r1 * r1) * (0.3 + 2.45 * r2 * r2) * (0.2 + 2.8 * r3 * r3);
  float rays = mix(1.0, ray, smoothstep(0.15, 0.85, here) * 0.92);

  float drawn = mix(calm, mix(arcs, 0.5 * (arcs + more), g) * rays, smoothstep(0.05, 0.6, here));
  // Some of the light is always spread out between the sheets.
  float S = mix(1.0, mix(0.22, 1.0, drawn), uStructure);
  // Strong rays reach higher.
  float tall = mix(0.4, clamp(-0.12 + 0.28 * r2 + 0.46 * r1 * r2 + 0.20 * r3, 0.0, 1.0), uStructure * here);
  // Where the lower edge lies: it differs from sheet to sheet and wanders along each of them.
  vec3 low = noise(vec3(k.xy / 210.0 + 41.0, w.z / 34.0)) - 0.5, hem = noise(vec3(s / 31.0 + 7.0, w.z / 60.0)) - 0.5;
  float torn = noise(vec3(s / 9.0 + 3.0, w.z / 40.0)).y - 0.5;
  float foot = clamp(0.5 + uStructure * (0.95 * low.x + 0.45 * hem.x + 0.22 * torn * smoothstep(9.0, 4.0, grain)), 0.0, 1.0);
  light = vec4(F * S, F * S * tall, F, F * S * foot);
}`;

/**
 * Between the two: the pattern has mean 1 over a country, not over a piece of
 * sky. Here it is scaled until the light within about 100 km is the model's.
 */
export const evenFrag = `#version 300 es
precision highp float;
uniform highp sampler2DArray uMap;
uniform int uSide;
uniform vec2 uReach;
uniform float uRadius;    // km
out vec4 light;           // green, green times height, red, green times foot
// How much to scale by, from one of the small copies, joined up with cubic
// weights. A ratio of means comes out low and a mean of ratios high, each by
// about a sixth; between them the total is kept.
float scaleAt(vec2 uv, int lod) {
  ivec2 last = textureSize(uMap, lod).xy - 1;
  vec2 x = uv * vec2(last + 1) - 0.5, i = floor(x), t = x - i;
  vec2 w[4];
  w[0] = (1.0 - t) * (1.0 - t) * (1.0 - t) / 6.0;
  w[1] = (4.0 - 6.0 * t * t + 3.0 * t * t * t) / 6.0;
  w[3] = t * t * t / 6.0;
  w[2] = 1.0 - w[0] - w[1] - w[3];
  float sum = 0.0, all = 0.0, model = 0.0, drawn = 0.0;
  for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) {
    vec4 c = texelFetch(uMap, ivec3(clamp(ivec2(i) + ivec2(a - 1, b - 1), ivec2(0), last), uSide), lod);
    if (c.b < 1e-4) continue;
    float k = w[a].x * w[b].y;
    sum += k * clamp(c.b / max(c.r, 1e-5), 0.15, 7.0);
    all += k;
    model += k * c.b;
    drawn += k * c.r;
  }
  return all > 0.0 ? sqrt(sum / all * clamp(model / max(drawn, 1e-5), 0.15, 7.0)) : 1.0;
}
void main() {
  vec2 uv = gl_FragCoord.xy / ${f(MAP_SIZE)};
  vec4 raw = texelFetch(uMap, ivec3(gl_FragCoord.xy, uSide), 0);
  float F = raw.b;
  if (F < 0.004) { light = vec4(0.0); return; }
  float whole = asinh(uReach.x / uReach.y);
  vec2 q = sinh((uv * 2.0 - 1.0) * whole) * uReach.y;
  vec2 cell = 2.0 / ${f(MAP_SIZE)} * whole * sqrt(q * q + uReach.y * uReach.y);
  float lod = clamp(log2(uRadius / sqrt(cell.x * cell.y)), 1.0, 6.9), low = floor(lod);
  float fix = mix(scaleAt(uv, int(low)), scaleAt(uv, int(low) + 1), lod - low);
  float S = raw.r / F * fix;
  light = vec4(raw.rg * fix, F * smoothstep(3.0, 11.0, F) * mix(1.0, S, 0.45), raw.a * fix);
}`;

export const STEPS = 44;

export const marchFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
${CAMERA}
${WINDOW}
uniform highp sampler2DArray uMap;
uniform float uGround;
uniform float uPack;     // 1 where only 8-bit targets are allowed
out vec4 glow;           // kR: green, red

vec2 toMap(vec3 p, bool south) {
  mat3 w = south ? uWindow[1] : uWindow[0];
  vec2 q = vec2(dot(p, w[0]), dot(p, w[1])) * R;
  return 0.5 + 0.5 * asinh(q / uReach.y) / asinh(uReach.x / uReach.y);
}
// Down the magnetic field line to 110 km.
vec3 foot(vec3 d, float t) {
  vec3 p = uUp * (1.0 + uAlt) + d * t;
  float r = length(p), h = (r - 1.0) * R;
  vec3 u = p / r;
  vec3 b = 3.0 * dot(M, u) * u - M;
  return normalize(u - b * ((h - 110.0) / R / dot(b, u)));
}
float airmass(float el) { el = max(el, 0.0); return 1.0 / (sin(radians(el)) + 0.50572 * pow(el + 6.07995, -1.6364)); }

const float LOW = 88.0 / R, HIGH = 330.0 / R;

void main() {
  vec2 q = (gl_FragCoord.xy - uCentre) / uScale;
  float qq = dot(q, q);
  vec3 d = normalize(uView * (vec3(2.0 * q, 1.0 - qq) / (1.0 + qq)));
  float r0 = 1.0 + uAlt, b = dot(uUp, d);
  glow = vec4(0.0);
  float grounded = smoothstep(0.55, 1.0, uGround);
  // A little below the horizon the light carries on, so that its edge stays clean when enlarged.
  if (uGround > 0.999 && b < 0.0) { if (b < -0.03) return; d = normalize(d - uUp * (b - 0.001)); b = 0.001; }

  float rb2 = r0 * r0 * b * b;
  bool hitsGround = b < 0.0 && rb2 - uAlt * (2.0 + uAlt) > 0.0;
  // Height of the lowest point ahead.
  float low = b >= 0.0 ? uAlt : r0 * sqrt(max(0.0, 1.0 - b * b)) - 1.0;
  float bottom = max(LOW, low);
  if (bottom >= HIGH) return;
  float near = min(HIGH, uAlt);
  bool down = b < 0.0 && uAlt > LOW, up = !hitsGround;
  if (!down && !up) return;

  float px = 2.0 / uScale;  // radians for each pixel
  float green = 0.0, red = 0.0, tOld = 0.0;
  vec2 mOld = vec2(0.0);
  for (int i = 0; i <= ${STEPS}; i++) {
    float x = float(i) / ${f(STEPS)}, h, side;
    if (down && up) { side = x < 0.5 ? -1.0 : 1.0; x = abs(x * 2.0 - 1.0); }
    else { side = up ? 1.0 : -1.0; if (down) x = 1.0 - x; }
    h = mix(bottom, side < 0.0 ? near : HIGH, x * x);
    float t = max(0.0, -r0 * b + side * sqrt(max(0.0, rb2 - (uAlt - h) * (2.0 + uAlt + h))));
    vec3 p = foot(d, t);
    bool south = dot(p, M) < 0.0;
    vec2 m = toMap(p, south);
    if (i > 0) {
      float tm = 0.5 * (t + tOld), dt = (t - tOld) * R;
      vec2 mid = 0.5 * (m + mOld), run = m - mOld;
      // The footprint of this step on the map: its run along the ground, and one pixel across.
      float whole = asinh(uReach.x / uReach.y);
      vec2 k = sinh((mid * 2.0 - 1.0) * whole) * uReach.y;
      vec2 each = 0.5 / (whole * sqrt(k * k + uReach.y * uReach.y)); // map for each km, across and up
      float pixel = tm * px * R;
      vec2 km = run / each;
      float len = length(km);
      vec2 dir = len > 1e-4 ? km / len : vec2(1.0, 0.0);
      // The filter averages the map along this step, so thin sheets are neither missed nor doubled.
      // Near the magnetic equator the field lies flat and has no foot below: there is no aurora there.
      vec4 L = abs(dot(normalize(uUp * r0 + d * tm), M)) < 0.45 || max(abs(mid.x - 0.5), abs(mid.y - 0.5)) > 0.498 || dot(p, south ? uWindow[1][2] : uWindow[0][2]) < 0.2 ? vec4(0.0) : textureGrad(uMap, vec3(mid, south ? 1.0 : 0.0), dir * max(len, pixel) * each, vec2(-dir.y, dir.x) * pixel * each);
      vec3 pm = uUp * r0 + d * tm;
      float H = (length(pm) - 1.0) * R;
      // The foot of a sheet lies between 88 and 108 km: aurora mostly ends near 100. The mean height of the light is that of SHELLS in core/sky.ts.
      float base = 88.0 + 20.0 * clamp(L.a / max(L.r, 1e-5), 0.0, 1.0);
      if (L.r > 1e-4 && H > base) {
        // Light by height: a soft lower edge, then a tail that is longer in tall rays. Its sum over height is 1.
        float tail = mix(14.0, 42.0, clamp(L.g / L.r, 0.0, 1.0)), rise = 8.0;
        float P = (1.0 - exp(-(H - base) / rise)) * exp(-(H - base) / tail) / (tail - 1.0 / (1.0 / tail + 1.0 / rise));
        green += L.r * P * dt;
      }
      float z = (H - 235.0) / 42.0;
      red += L.b * exp(-0.5 * z * z) / 105.3 * dt;
    }
    tOld = t;
    mOld = m;
  }
  float inAir = exp(-uAlt * R / 9.0);
  float el = degrees(asin(clamp(b, -1.0, 1.0)));
  float through = mix(1.0, pow(10.0, -0.4 * ${f(EXTINCTION)} * airmass(el)), inAir);
  vec2 kR = vec2(green, red * 0.24) * ${f(KR_PER_FLUX)} * through;
  glow = uPack > 0.5 ? vec4(sqrt(kR / 400.0), 0.0, 1.0) : vec4(kR, 0.0, 1.0);
}`;
