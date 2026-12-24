import { SHELLS, KR_PER_FLUX, EXTINCTION } from '../core/sky.ts';
import { EARTH_KM } from '../core/geo.ts';

const f = (x: number) => (Number.isInteger(x) ? x + '.0' : String(x));

/** Stereographic view: straight horizon, no stretching at the edges. Shared by every pass. */
const CAMERA = `
uniform vec2 uSize;      // pixels
uniform vec2 uCentre;    // pixel that looks straight ahead, from the bottom left
uniform float uScale;    // pixels for each unit of tan(angle / 2)
uniform mat3 uView;      // columns: right, up, forward
uniform vec3 uUp;        // from the Earth's centre to the camera, unit length
uniform float uAlt;      // height of the camera above the ground, Earth radii
`;
const PROJECT = `
vec4 place(vec3 d) {
  vec3 c = vec3(dot(d, uView[0]), dot(d, uView[1]), dot(d, uView[2]));
  if (c.z < -0.75) return vec4(2.0, 2.0, 2.0, 1.0);
  vec2 px = uCentre + c.xy / (1.0 + c.z) * uScale;
  return vec4(px / uSize * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const fullVert = `#version 300 es
layout(location = 0) in vec2 aCorner;
void main() { gl_Position = vec4(aCorner, 0.0, 1.0); }`;

export const skyFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
${CAMERA}
uniform sampler2D uField;
uniform sampler2D uLand;
uniform vec3 uSun;
uniform vec3 uMoon;       // direction from the camera
uniform vec3 uSunFrom;    // unit vector from the Moon to the Sun
uniform float uMoonRadius;
uniform float uSunAlt;    // degrees, at the place
uniform float uMoonGlow;  // kR
uniform float uSkyGlow;   // kR
uniform float uCloud;     // 0 to 1
uniform float uEye;       // 1 as the eye sees it, 0 as a camera does
uniform float uGround;    // 0 in space, 1 standing on the ground
out vec4 colour;

const float PI = 3.14159265;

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

float shell(vec3 d, float b, float hs, float tGround) {
  float r0 = 1.0 + uAlt, c = (uAlt - hs) * (2.0 + uAlt + hs);
  float q = r0 * r0 * b * b - c;
  if (q <= 0.0) return 0.0;
  float s = sqrt(q), sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float t = -r0 * b + (i == 0 ? s : -s);
    if (t <= 0.0 || t > tGround) continue;
    vec3 p = (uUp * r0 + d * t) / (1.0 + hs);
    float v = value(p);
    if (v < 0.3) continue;
    float slant = abs(dot(p, d));
    sum += flux(v) / max(slant, 0.12);
  }
  return sum;
}
float airmass(float el) { el = max(el, 0.0); return 1.0 / (sin(radians(el)) + 0.50572 * pow(el + 6.07995, -1.6364)); }
float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// Green of the 557.7 nm line, pulled into what a screen can show.
const vec3 LINE = vec3(0.36, 1.0, 0.56);

vec3 aurora(float kR) {
  // In space, and on a long exposure, the line shows its colour. A dark-adapted
  // eye sees faint glow as grey, and green only when it is strong.
  float cam = 1.0 - exp(-pow(kR * 0.078, 0.82));
  vec3 photo = LINE * cam + vec3(1.0) * smoothstep(0.75, 1.0, cam) * 0.22;
  float need = max(1.0, 0.3 * uSkyGlow);
  float x = kR / need;
  float seen = kR * x / (x + 0.6);
  float e = min(0.7, 0.14 * log2(1.0 + seen * 0.45)) * smoothstep(0.1, 1.2, x);
  vec3 tint = mix(vec3(0.74, 0.86, 0.82), LINE, smoothstep(3.0, 26.0, kR) * 0.8);
  return mix(photo, tint * e, uEye * uGround);
}

vec3 firmament(vec3 d, float el) {
  // The sky's own light: night, twilight towards the Sun, moonlight.
  vec3 c = vec3(0.012, 0.016, 0.026) + vec3(0.010, 0.012, 0.014) * exp(-max(el, 0.0) / 14.0);
  vec3 flatSun = normalize(uSun - uUp * dot(uSun, uUp) + 1e-5);
  float side = dot(flatSun, d) * 0.5 + 0.5; // even at the zenith, where no side is nearer
  float day = smoothstep(-7.0, 6.0, uSunAlt);
  float dusk = smoothstep(-17.0, -5.0, uSunAlt) * (1.0 - smoothstep(-2.0, 9.0, uSunAlt));
  float low = exp(-max(el, 0.0) / mix(7.0, 16.0, smoothstep(-15.0, -3.0, uSunAlt)));
  c += vec3(0.05, 0.13, 0.24) * smoothstep(-13.0, -3.0, uSunAlt) * (0.35 + 0.65 * side) * 0.55;
  c += mix(vec3(0.30, 0.20, 0.13), vec3(0.52, 0.29, 0.13), low) * low * dusk * pow(side, 3.0);
  c += vec3(0.20, 0.36, 0.55) * day;
  float m = uMoonGlow / 12.0;
  float away = acos(clamp(dot(d, uMoon), -1.0, 1.0));
  c += vec3(0.020, 0.027, 0.040) * m + vec3(0.085, 0.092, 0.10) * m * exp(-away * 7.0);
  return c;
}

vec4 moon(vec3 d) {
  float cosine = dot(d, uMoon);
  if (cosine < 0.9) return vec4(0.0);
  vec3 x = normalize(cross(uMoon, uUp)), y = cross(uMoon, x);
  vec2 p = vec2(dot(d, x), dot(d, y)) / uMoonRadius;
  float r = length(p), px = 1.2 / (uScale * 0.5 * uMoonRadius);
  if (r > 1.0 + px) return vec4(0.0);
  vec3 n = x * p.x + y * p.y - uMoon * sqrt(max(0.0, 1.0 - r * r));
  float lit = smoothstep(-0.03, 0.10, dot(n, uSunFrom));
  return vec4(mix(vec3(0.045, 0.05, 0.06), vec3(0.93, 0.92, 0.88), lit), 1.0 - smoothstep(1.0 - px, 1.0 + px, r));
}

void main() {
  vec2 q = (gl_FragCoord.xy - uCentre) / uScale;
  float qq = dot(q, q);
  vec3 c = vec3(2.0 * q, 1.0 - qq) / (1.0 + qq);
  vec3 d = normalize(uView * c);

  float r0 = 1.0 + uAlt, b = dot(uUp, d);
  float disc = r0 * r0 * b * b - uAlt * (2.0 + uAlt);
  float tGround = 1e9;
  if (b < 0.0 && disc > 0.0) tGround = -r0 * b - sqrt(disc);
  // On the ground the curve of the Earth is below what 32 bits resolve: use the flat horizon.
  if (uGround > 0.999) tGround = b < 0.0 ? 1e-6 : 1e9;
  float el = degrees(asin(clamp(b, -1.0, 1.0)));

  vec3 col = vec3(0.0);
  if (tGround < 1e8) {
    vec3 p = normalize(uUp * r0 + d * tGround);
    vec2 uv = vec2(atan(p.y, p.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(p.z, -1.0, 1.0)) / PI);
    float land = textureLod(uLand, uv, 0.0).r;
    float s = dot(p, uSun);
    float day = smoothstep(-0.16, 0.34, s);
    float facing = -dot(p, d);
    vec3 night = mix(vec3(0.011, 0.017, 0.027), vec3(0.046, 0.053, 0.063), land);
    vec3 light = mix(vec3(0.080, 0.125, 0.170), vec3(0.215, 0.245, 0.265), land);
    col = mix(night, light, day) * (0.55 + 0.45 * smoothstep(0.0, 0.7, facing));
    // The thin air at the edge, lit where the Sun reaches.
    col += vec3(0.10, 0.17, 0.25) * pow(1.0 - clamp(facing, 0.0, 1.0), 4.0) * smoothstep(-0.2, 0.3, s);
    vec3 dirt = vec3(0.017, 0.019, 0.023) + vec3(0.05, 0.055, 0.06) * smoothstep(-9.0, 4.0, uSunAlt);
    col = mix(col, dirt * (1.0 + 0.5 * exp(el / 5.0)), smoothstep(0.55, 1.0, uGround));
  } else {
        vec3 space = vec3(0.006, 0.008, 0.013);
    // Air glowing past the edge of the globe, on the day side.
    float closest = r0 * sqrt(max(0.0, 1.0 - b * b)) - 1.0;
    if (b < 0.0 && closest > 0.0) {
      vec3 p = normalize(uUp * r0 - d * r0 * b);
      space += vec3(0.16, 0.27, 0.40) * exp(-closest * 95.0) * (0.14 + 0.86 * smoothstep(-0.2, 0.35, dot(p, uSun))) * (1.0 - uGround);
    }
    col = mix(space, firmament(d, el), smoothstep(0.35, 1.0, uGround));
  }

  float inAir = exp(-uAlt * ${f(EARTH_KM)} / 9.0);
  float through = mix(1.0, pow(10.0, -0.4 * ${f(EXTINCTION)} * airmass(el)), inAir);
  float sum = 0.0;
${SHELLS.map(([km, w]) => `  sum += ${f(w)} * shell(d, b, ${f(+(km / EARTH_KM).toFixed(7))}, tGround);`).join('\n')}
  float kR = sum * ${f(KR_PER_FLUX)} * through;
  vec3 glow = aurora(kR);
  // Strong twilight drowns it.
  glow *= mix(1.0, 1.0 - smoothstep(20.0, 3000.0, uSkyGlow), uGround);
  col = col + glow * (1.0 - col);

  if (uGround > 0.5 && el > -0.3) {
    vec4 m = moon(d);
    col = mix(col, m.rgb, m.a * smoothstep(0.8, 1.0, uGround));
    // Cloud is known only as a share of the whole sky, so it is an even veil.
    float veil = uCloud * smoothstep(0.75, 1.0, uGround);
    vec3 grey = vec3(0.055, 0.060, 0.068) + vec3(0.30, 0.33, 0.36) * smoothstep(-7.0, 6.0, uSunAlt) + vec3(0.03) * uMoonGlow / 12.0;
    col = mix(col, grey, veil * 0.42);
  }
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  colour = vec4(col, 1.0);
}`;

export const starVert = `#version 300 es
${CAMERA}
layout(location = 0) in vec3 aDir;
layout(location = 1) in vec2 aMagTint;
uniform mat3 uStars;
uniform float uSkyGlow;
uniform float uCloud;
uniform float uGround;
uniform float uDpr;
out vec4 vColour;
${PROJECT}
void main() {
  vec3 d = uStars * aDir;
  float r0 = 1.0 + uAlt, b = dot(uUp, d);
  gl_Position = place(d);
  bool hidden = b < 0.0 && r0 * r0 * b * b - uAlt * (2.0 + uAlt) > 0.0;
  if (hidden) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float el = degrees(asin(clamp(b, -1.0, 1.0)));
  float air = 1.0 / (sin(radians(max(el, 0.0))) + 0.50572 * pow(max(el, 0.0) + 6.07995, -1.6364));
  // The faintest star the eye can hold against this much skylight.
  float limit = 6.2 - 1.25 * log2(max(uSkyGlow, 0.9) / 0.9) * 0.6;
  float mag = aMagTint.x + mix(0.0, 0.2 * air, uGround);
  float light = pow(10.0, -0.4 * (mag - 1.2));
  float fade = mix(0.8, clamp((limit - mag) * 0.7, 0.0, 1.0) * (1.0 - 0.65 * uCloud), uGround);
  float size = clamp(1.5 + 0.9 * sqrt(light), 1.5, 3.6);
  gl_PointSize = size * uDpr;
  float a = clamp(0.30 + 0.70 * pow(light, 0.5), 0.0, 1.0) * fade;
  float warm = clamp(aMagTint.y, -0.2, 1.6);
  vec3 tint = mix(vec3(0.80, 0.88, 1.0), vec3(1.0, 0.84, 0.68), clamp(warm / 1.5 + 0.1, 0.0, 1.0));
  vColour = vec4(tint, a);
}`;
export const pointFrag = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 colour;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  colour = vec4(vColour.rgb, vColour.a * (1.0 - smoothstep(0.45, 1.0, r)));
}`;

/** Points and lines that lie on the ground: coast, towns, the view limit. */
export const groundVert = `#version 300 es
${CAMERA}
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aSize;
uniform vec3 uSun;
uniform vec4 uInk;
uniform float uKind;     // 0 coast, 1 towns, 2 view limit
uniform float uDpr;
out vec4 vColour;
${PROJECT}
void main() {
  vec3 eye = uUp * (1.0 + uAlt);
  vec3 ray = normalize(aPos - eye);
  gl_Position = place(ray);
  float facing = -dot(aPos, ray);
  float day = smoothstep(-0.12, 0.2, dot(aPos, uSun));
  float a = uInk.a * smoothstep(0.0, 0.22, facing);
  if (uKind == 0.0) a *= mix(0.62, 1.0, day);
  if (uKind == 1.0) {
    a *= (1.0 - day) * aSize;
    gl_PointSize = (0.9 + 1.1 * aSize) * uDpr;
  }
  if (facing <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vColour = vec4(uInk.rgb, a);
}`;
export const flatFrag = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 colour;
void main() { colour = vColour; }`;
