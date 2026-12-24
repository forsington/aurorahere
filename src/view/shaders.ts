import { DARK, EXTINCTION, EYE, EYE_LIGHT } from '../core/sky.ts';
import { CAMERA, f } from './common.ts';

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
uniform sampler2D uAurora; // kR: green, red
uniform sampler2D uLand;
uniform vec3 uSun;
uniform vec3 uMoon;       // direction from the camera
uniform vec3 uMoonNorth;
uniform vec3 uSunFrom;    // unit vector from the Moon to the Sun
uniform float uMoonRadius;
uniform mat3 uStars;
uniform float uSunAlt;    // degrees, at the place
uniform float uMoonGlow;  // kR
uniform float uSkyGlow;   // kR
uniform float uShows;     // is the whole of it enough for the eye
uniform float uCloud;     // 0 to 1
uniform float uEye;       // 1 as the eye sees it, 0 as a camera does
uniform float uGround;    // 0 in space, 1 standing on the ground
uniform float uExposure;  // of the camera
uniform float uSpill;     // kR of aurora that lights the ground
uniform float uPack;
out vec4 colour;

const float PI = 3.14159265;

vec3 hash3(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return vec3(n * uvec3(1597334673u, 3812015801u, 2798796415u)) / 4294967295.0;
}
float noise2(vec2 p) {
  vec2 i = floor(p), t = p - i;
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(hash3(i).x, hash3(i + vec2(1, 0)).x, t.x), mix(hash3(i + vec2(0, 1)).x, hash3(i + vec2(1, 1)).x, t.x), t.y);
}

// The green line at 557.7 nm and the red one at 630 nm, pulled into what a screen can show.
const vec3 GREEN = vec3(0.30, 1.0, 0.50), RED = vec3(1.0, 0.16, 0.26);

vec3 aurora(vec2 kR, float el) {
  // A long exposure shows both colours.
  float g = 1.0 - exp(-pow(kR.x * uExposure, 0.92)), r = 1.0 - exp(-pow(kR.y * uExposure * 1.5, 0.92));
  vec3 photo = 1.0 - (1.0 - GREEN * g) * (1.0 - RED * r * 0.8);
  photo += vec3(0.55, 0.0, 0.40) * smoothstep(0.80, 1.0, g) * 0.85;
  // A dark-adapted eye sees faint glow as grey, green only when it is strong,
  // and hardly ever red.
  // The need is that of eyeNeeds() in core/sky.ts. Where the sky as a whole falls
  // short of the rule there, the picture is held back too, so that it says the same.
  float need = ${f(EYE)} + ${f(EYE_LIGHT)} * max(0.0, uSkyGlow - ${f(DARK)});
  float x = kR.x / need;
  float seen = kR.x * smoothstep(-0.2, 2.2, x) * mix(1.0, 0.3 + 0.7 * uShows, uGround);
  float e = 1.0 - exp(-pow(seen * 0.0364, 0.70));
  vec3 tint = mix(vec3(0.72, 0.86, 0.80), GREEN, smoothstep(3.0, 45.0, kR.x) * 0.66);
  vec3 eye = tint * e * 0.90 + vec3(0.27, 0.0, 0.19) * smoothstep(0.80, 1.0, e);
  eye += RED * 0.14 * (1.0 - exp(-max(0.0, kR.y - 3.0) * 0.05));
  return mix(photo, eye, uEye * uGround);
}

vec3 firmament(vec3 d, float el) {
  // The sky's own light: night, twilight towards the Sun, moonlight.
  vec3 c = vec3(0.010, 0.014, 0.025) + vec3(0.014, 0.016, 0.018) * exp(-max(el, 0.0) / 11.0);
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
  c += vec3(0.020, 0.028, 0.044) * m + vec3(0.10, 0.108, 0.115) * m * exp(-away * 9.0) + vec3(0.30, 0.31, 0.31) * m * exp(-away * 48.0);
  // The Milky Way, as a plain band about the galactic equator, brighter towards the centre.
  vec3 q = transpose(uStars) * d;
  float lat = asin(clamp(dot(q, vec3(-0.8676, -0.1981, 0.4560)), -1.0, 1.0));
  float centre = dot(q, vec3(-0.0549, -0.8734, -0.4838));
  float band = exp(-abs(lat) * 6.5) * (0.55 + 0.45 * centre) * smoothstep(0.0, 14.0, el);
  c += vec3(0.060, 0.062, 0.070) * band * smoothstep(3.2, 0.9, uSkyGlow);
  return c;
}

float mare(vec3 n, float lon, float lat, float size) {
  vec3 c = vec3(cos(radians(lat)) * sin(radians(lon)), sin(radians(lat)), cos(radians(lat)) * cos(radians(lon)));
  return 1.0 - smoothstep(size * 0.25, size * 1.35, length(n - c));
}
vec4 moon(vec3 d) {
  if (dot(d, uMoon) < 0.9) return vec4(0.0);
  vec3 y = normalize(uMoonNorth - uMoon * dot(uMoonNorth, uMoon)), x = cross(uMoon, y);
  vec2 p = vec2(dot(d, x), dot(d, y)) / uMoonRadius;
  float r = length(p), px = 1.2 / (uScale * 0.5 * uMoonRadius);
  if (r > 1.0 + px) return vec4(0.0);
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 n = x * p.x + y * p.y - uMoon * z, face = vec3(p, z);
  // The large plains, by their places on the Moon.
  float dark = max(max(max(mare(face, -16.0, 34.0, 0.33), mare(face, 18.0, 27.0, 0.21)), max(mare(face, 31.0, 8.0, 0.25), mare(face, 59.0, 17.0, 0.13))),
    max(max(mare(face, 51.0, -6.0, 0.19), mare(face, 35.0, -15.0, 0.11)), max(max(mare(face, -17.0, -20.0, 0.20), mare(face, -38.0, -24.0, 0.13)), max(mare(face, -48.0, 12.0, 0.30), mare(face, -58.0, 34.0, 0.22)))));
  float lit = smoothstep(-0.02, 0.12, dot(n, uSunFrom));
  vec3 rock = vec3(0.98, 0.965, 0.92) * (1.0 - 0.27 * dark) * (0.90 + 0.10 * z);
  return vec4(mix(vec3(0.050, 0.055, 0.065), rock, lit), 1.0 - smoothstep(1.0 - px, 1.0 + px, r));
}

vec3 land(vec3 d, float el, vec3 above) {
  // Flat ground a person's height below, lit by whatever is in the sky.
  vec3 e = normalize(cross(vec3(0.0, 0.0, 1.0), uUp)), n = cross(uUp, e);
  float far = 1.7 / max(0.004, sin(radians(-el)));
  vec2 p = vec2(dot(d, e), dot(d, n)) * far;
  float rough = 0.0, keep = 1.0, size = 0.7;
  for (int i = 0; i < 4; i++) {
    float show = 1.0 - smoothstep(size * 6.0, size * 60.0, far);
    rough += (noise2(p / size) - 0.5) * show * keep;
    size *= 4.5;
  }
  vec3 dirt = vec3(0.030, 0.034, 0.041) + vec3(0.040, 0.046, 0.056) * uMoonGlow / 12.0 + vec3(0.10, 0.11, 0.12) * smoothstep(-9.0, 4.0, uSunAlt);
  dirt += mix(vec3(0.72, 0.86, 0.80), GREEN, 0.6) * min(0.085, uSpill * 0.0032);
  dirt *= 1.0 + 0.75 * rough;
  // Far ground fades into the air above the horizon, but stays darker than the sky.
  return mix(dirt, above * 0.7, 0.5 * exp(el / 1.5));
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

  vec2 kR = texture(uAurora, gl_FragCoord.xy / uSize).rg;
  if (uPack > 0.5) kR = kR * kR * 400.0;
  // Seen edge-on past the rim of the globe the layer is many times thicker, and the red at its top would be a rim of its own.
  kR = mix(vec2(kR.x / (1.0 + kR.x / 130.0), kR.y * 0.35), kR, smoothstep(0.1, 0.45, uGround));
  float drowned = mix(1.0, 1.0 - smoothstep(20.0, 3000.0, uSkyGlow), uGround);
  vec3 glow = aurora(kR, el) * drowned; // strong twilight drowns it

  vec3 col = vec3(0.0);
  float standing = smoothstep(0.55, 1.0, uGround);
  if (tGround < 1e8) {
    vec3 p = normalize(uUp * r0 + d * tGround);
    vec2 uv = vec2(atan(p.y, p.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(p.z, -1.0, 1.0)) / PI);
    float shore = textureLod(uLand, uv, 0.0).r;
    float s = dot(p, uSun);
    float day = smoothstep(-0.16, 0.34, s);
    float facing = -dot(p, d);
    vec3 night = mix(vec3(0.011, 0.017, 0.027), vec3(0.046, 0.053, 0.063), shore);
    vec3 light = mix(vec3(0.080, 0.125, 0.170), vec3(0.215, 0.245, 0.265), shore);
    col = mix(night, light, day) * (0.55 + 0.45 * smoothstep(0.0, 0.7, facing));
    // The thin air at the edge, lit where the Sun reaches.
    col += vec3(0.10, 0.17, 0.25) * pow(1.0 - clamp(facing, 0.0, 1.0), 4.0) * smoothstep(-0.2, 0.3, s);
    if (standing > 0.0) {
      vec3 level = normalize(d - uUp * b);
      col = mix(col, land(d, el, firmament(level, 0.0)), standing);
    }
    col = 1.0 - (1.0 - col) * (1.0 - glow * (1.0 - standing));
  } else {
    vec3 space = vec3(0.006, 0.008, 0.013);
    // Air glowing past the edge of the globe, on the day side.
    float closest = r0 * sqrt(max(0.0, 1.0 - b * b)) - 1.0;
    if (b < 0.0 && closest > 0.0) {
      vec3 p = normalize(uUp * r0 - d * r0 * b);
      space += vec3(0.16, 0.27, 0.40) * exp(-closest * 95.0) * (0.14 + 0.86 * smoothstep(-0.2, 0.35, dot(p, uSun))) * (1.0 - uGround);
    }
    col = mix(space, firmament(d, el), smoothstep(0.35, 1.0, uGround));
    col = 1.0 - (1.0 - col) * (1.0 - glow);
    if (uGround > 0.5) {
      // Cloud is known only as a share of the whole sky, so it is an even veil.
      float veil = uCloud * smoothstep(0.75, 1.0, uGround);
      vec3 grey = vec3(0.050, 0.055, 0.063) + vec3(0.30, 0.33, 0.36) * smoothstep(-7.0, 6.0, uSunAlt) + vec3(0.035) * uMoonGlow / 12.0;
      col = mix(col, grey, veil * 0.74);
      vec4 m = moon(d);
      col = mix(col, max(col, m.rgb), m.a * smoothstep(0.8, 1.0, uGround) * (1.0 - 0.72 * uCloud));
    }
  }
  // One step of noise on each side hides the steps between 8-bit tones.
  col += (hash3(gl_FragCoord.xy) - hash3(gl_FragCoord.xy + 4001.0)) / 255.0;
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
uniform highp sampler2D uAurora;
uniform float uPack;
uniform vec4 uText[3];   // boxes of words and buttons, in CSS pixels: left, top, right, bottom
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
  // The faintest star the eye can hold against the light of the sky there: 6.5 on
  // the darkest night, about 4 under a full Moon.
  vec2 kR = texture(uAurora, gl_Position.xy * 0.5 + 0.5).rg;
  if (uPack > 0.5) kR *= kR * 400.0;
  float limit = 6.6 - 0.62 * log2((max(uSkyGlow, 0.9) + kR.x * 0.7) / 0.9) - 2.6 * uCloud;
  float mag = aMagTint.x + mix(0.0, ${f(EXTINCTION)} * (air - 1.0), uGround);
  float light = pow(10.0, -0.4 * mag);
  float fade = mix(smoothstep(5.6, 4.2, mag) * 0.8, clamp((limit - mag) * 0.9, 0.0, 1.0) * (1.0 - 0.6 * uCloud), uGround);
  gl_PointSize = clamp(1.25 + 1.75 * pow(light, 0.30), 1.3, 4.2) * uDpr;
  float a = clamp(1.25 * pow(light, 0.20), 0.0, 1.0) * fade;
  // No specks in the middle of a word.
  vec2 at = vec2(gl_Position.x + 1.0, 1.0 - gl_Position.y) * 0.5 * uSize / uDpr;
  for (int i = 0; i < 3; i++) { vec2 o = max(uText[i].xy - at, at - uText[i].zw); a *= smoothstep(0.0, 14.0, max(o.x, o.y)); }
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
  } else a *= aSize;
  if (facing <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vColour = vec4(uInk.rgb, a);
}`;
export const flatFrag = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 colour;
void main() { colour = vColour; }`;
