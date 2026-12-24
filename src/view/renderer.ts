import { DEG, EARTH_KM, MAG_AXES, RAD, cross, dot, mix, norm, scale, smooth, vec, type V3 } from '../core/geo.ts';
import type { View } from './camera.ts';
import { MAP_SIZE, evenFrag, mapFrag, marchFrag } from './aurora.ts';
import { flatFrag, fullVert, groundVert, pointFrag, skyFrag, starVert } from './shaders.ts';

export interface Scene {
  view: View;
  ground: number; // 0 in space, 1 on the ground
  sun: V3;
  moon: V3;
  sunFromMoon: V3;
  stars: V3[]; // rows of the star matrix
  sunAlt: number;
  moonGlow: number;
  skyGlow: number;
  cloud: number;
  eye: number;
  moonNorth: V3;
  shows: number; // 0 to 1: is the whole of it enough for the eye
  spill: number; // kR of aurora that lights the ground
  time: number; // seconds, for the slow movement of the sheets
  text: number[]; // two boxes that stars keep out of: left, top, right, bottom in CSS pixels
  structure: number; // 1 draws sheets and rays, 0 the plain average
}

export interface Assets { stars: Float32Array; coast: Int16Array; lights: Int16Array; land: ImageBitmap | HTMLImageElement }

/** From the ground, within about this many km the pattern gives back what the model says. */
const RADIUS = 75;
interface Box { x: number; y: number; w: number; h: number }
type Loc = Record<string, WebGLUniformLocation | null>;
interface Prog { p: WebGLProgram; u: Loc }

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private sky: Prog;
  private star: Prog;
  private line: Prog;
  private dot: Prog;
  private field: WebGLTexture;
  private land: WebGLTexture;
  private vao: Record<'screen' | 'stars' | 'coast' | 'lights' | 'limit', WebGLVertexArrayObject>;
  private counts = { stars: 0, coast: 0, lights: 0, limit: [] as [number, number][] };
  private limitBuffer: WebGLBuffer;
  private dpr = 1;
  private map: Prog;
  private march: Prog;
  private even: Prog;
  private maps: { tex: WebGLTexture; to: WebGLFramebuffer[] }[] = []; // raw and evened, one layer for each hemisphere
  private glow: WebGLTexture; // the march, smaller than the screen
  private glowTo: WebGLFramebuffer;
  private glowSize = { w: 0, h: 0 };
  private pack: boolean;
  /** Pixels of the march for each CSS pixel. Lowered when frames are late. */
  detail = 1;
  /** Total power in the map now shown, both hemispheres' stronger one, in GW. */
  power = 0;
  private active = 0;
  private mapFor = '';
  private fieldAge = 0;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This browser has no WebGL2.');
    this.gl = gl;
    this.sky = this.program(fullVert, skyFrag);
    this.star = this.program(starVert, pointFrag);
    this.line = this.program(groundVert, flatFrag);
    this.dot = this.program(groundVert, pointFrag);
    this.map = this.program(fullVert, mapFrag);
    this.even = this.program(fullVert, evenFrag);
    this.march = this.program(fullVert, marchFrag);
    // Half floats keep faint and bright light apart. Where they cannot be drawn to, 8 bits must do.
    this.pack = !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float');
    const v = () => gl.createVertexArray()!;
    this.vao = { screen: v(), stars: v(), coast: v(), lights: v(), limit: v() };
    // One triangle that covers the screen.
    gl.bindVertexArray(this.vao.screen);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.limitBuffer = gl.createBuffer()!;
    this.field = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 360, 181, 0, gl.RED, gl.FLOAT, new Float32Array(360 * 181));
    this.filter(gl.REPEAT);
    this.land = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.land);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
    this.filter(gl.REPEAT);
    const fine = gl.getExtension('EXT_texture_filter_anisotropic');
    for (let k = 0; k < 2; k++) {
      const tex = gl.createTexture()!, to: WebGLFramebuffer[] = [], kind = gl.TEXTURE_2D_ARRAY;
      gl.bindTexture(kind, tex);
      gl.texStorage3D(kind, Math.log2(MAP_SIZE) + 1, this.pack ? gl.RGBA8 : gl.RGBA16F, MAP_SIZE, MAP_SIZE, 2);
      for (const [q, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(kind, q, x);
      if (fine && k) gl.texParameterf(kind, fine.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(fine.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      for (let i = 0; i < 2; i++) {
        to.push(gl.createFramebuffer()!);
        gl.bindFramebuffer(gl.FRAMEBUFFER, to[i]);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, i);
      }
      this.maps.push({ tex, to });
    }
    this.glow = gl.createTexture()!;
    this.glowTo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
  }

  private filter(wrap: number) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private program(vs: string, fs: string): Prog {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as [number, string][]) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const u: Loc = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)!.name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  load(a: Assets) {
    const gl = this.gl;
    const buffer = (vao: WebGLVertexArrayObject, data: Float32Array, sizes: number[]) => {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const stride = sizes.reduce((x, y) => x + y, 0) * 4;
      let at = 0;
      sizes.forEach((s, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride, at);
        at += s * 4;
      });
    };
    const n = a.stars.length / 4, s = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) s.set([...vec(a.stars[i * 4 + 1], a.stars[i * 4]), a.stars[i * 4 + 2], a.stars[i * 4 + 3]], i * 5);
    buffer(this.vao.stars, s, [3, 2]);
    this.counts.stars = n;

    const m = a.coast.length / 2, c = new Float32Array(m * 4);
    for (let i = 0; i < m; i++) c.set([...vec(a.coast[i * 2 + 1] / 100, a.coast[i * 2] / 100), 1], i * 4);
    buffer(this.vao.coast, c, [3, 1]);
    this.counts.coast = m;

    const k = a.lights.length / 3, l = new Float32Array(k * 4);
    for (let i = 0; i < k; i++) {
      const size = (a.lights[i * 3 + 2] / 100 - 4.6) / 2.6; // log10 of people
      l.set([...vec(a.lights[i * 3] / 100, a.lights[i * 3 + 1] / 100), Math.min(1, Math.max(0.12, size))], i * 4);
    }
    buffer(this.vao.lights, l, [3, 1]);
    this.counts.lights = k;

    gl.bindTexture(gl.TEXTURE_2D, this.land);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, a.land);
    gl.bindVertexArray(null);
  }

  setField(cells: Float32Array) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 360, 181, gl.RED, gl.FLOAT, cells);
    this.fieldAge++;
    this.power = Math.max(powerOf(cells, true), powerOf(cells, false));
    // From a quiet night, around 20 GW, to a strong storm.
    this.active = smooth(18, 130, this.power);
  }

  /** Runs of [lat, lon] points. */
  setLimit(runs: [number, number][][]) {
    const gl = this.gl, data: number[] = [];
    this.counts.limit = [];
    for (const r of runs) {
      this.counts.limit.push([data.length / 4, r.length]);
      // It fades out where the sky gets too light, unless it runs all the way round.
      const loop = Math.abs(Math.abs(r[0][1] - r[r.length - 1][1]) - 360) < 1e-6 && Math.abs(r[0][0] - r[r.length - 1][0]) < 1;
      r.forEach(([lat, lon], i) => data.push(...vec(lat, lon), loop ? 1 : smooth(0, 9, Math.min(i, r.length - 1 - i))));
    }
    gl.bindVertexArray(this.vao.limit);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.limitBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);
  }

  resize(w: number, h: number, dpr: number) {
    const c = this.gl.canvas as HTMLCanvasElement;
    this.dpr = dpr;
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  }

  private use(prog: Prog, s: Scene, box: Box, d = this.dpr) {
    const gl = this.gl, { u } = prog, v = s.view;
    gl.useProgram(prog.p);
    gl.uniform2f(u.uSize, box.w * d, box.h * d);
    gl.uniform2f(u.uCentre, v.cx * d, (box.h - v.cy) * d);
    gl.uniform1f(u.uScale, v.scale * d);
    gl.uniformMatrix3fv(u.uView, false, [...v.right, ...v.top, ...v.fwd]);
    gl.uniform3fv(u.uUp, v.up);
    gl.uniform1f(u.uAlt, v.alt);
    if (u.uSun) gl.uniform3fv(u.uSun, s.sun);
    if (u.uDpr) gl.uniform1f(u.uDpr, d);
    if (u.uGround) gl.uniform1f(u.uGround, s.ground);
    if (u.uSkyGlow) gl.uniform1f(u.uSkyGlow, s.skyGlow);
    if (u.uShows) gl.uniform1f(u.uShows, s.shows);
    if (u.uCloud) gl.uniform1f(u.uCloud, s.cloud);
  }

  /** Where the map lies: the whole polar cap from space, the sky above the place from the ground. */
  private window(prog: Prog, s: Scene) {
    const gl = this.gl, { u } = prog, up = s.view.up, near = smooth(0.12, 0.42, s.ground);
    const arc = Math.min(53, (Math.acos(1 / (1 + s.view.alt)) + Math.acos(1 / (1 + 330 / EARTH_KM))) * DEG);
    const reach = EARTH_KM * Math.sin(arc * RAD), fine = Math.exp(mix(Math.log(6000), Math.log(170), near));
    const all: number[] = [];
    for (const side of [1, -1]) {
      const pole = scale(MAG_AXES.m, side), mine = dot(up, pole) > 0;
      const c = mine ? norm([0, 1, 2].map((i) => mix(pole[i], up[i], near)) as V3) : pole;
      const x = norm(cross([0, 0, 1], c)), y = cross(c, x);
      all.push(...x, ...y, ...c);
    }
    if (u['uWindow[0]']) gl.uniformMatrix3fv(u['uWindow[0]'], false, all);
    gl.uniform2f(u.uReach, reach, fine);
  }

  /** Both passes of the aurora. The map is kept when nothing in it has changed. */
  private aurora(s: Scene, box: Box) {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao.screen);
    gl.activeTexture(gl.TEXTURE0);
    const key = [this.fieldAge, s.time, s.structure, s.view.up, s.view.alt, s.ground].join();
    if (key !== this.mapFor) {
      this.mapFor = key;
      gl.useProgram(this.map.p);
      this.window(this.map, s);
      gl.bindTexture(gl.TEXTURE_2D, this.field);
      gl.uniform1i(this.map.u.uField, 0);
      gl.uniform1f(this.map.u.uTime, s.time);
      gl.uniform1f(this.map.u.uActive, this.active);
      gl.uniform1f(this.map.u.uStructure, s.structure);
      gl.viewport(0, 0, MAP_SIZE, MAP_SIZE);
      // Only the ovals that can be in sight: within 45 degrees of a magnetic pole, over the horizon.
      const pole = Math.acos(dot(s.view.up, MAG_AXES.m)) * DEG, far = (Math.acos(1 / (1 + s.view.alt)) + Math.acos(1 / (1 + 330 / EARTH_KM))) * DEG + 45;
      const south = pole > 90, sides = [0, 1].filter((i) => (i === 1) === south || (s.ground <= 0.42 && (i ? 180 - pole : pole) < far));
      const fill = (prog: Prog, k: number) => {
        for (const side of sides) {
          gl.uniform1i(prog.u.uSide, side);
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.maps[k].to[side]);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.maps[k].tex);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      };
      fill(this.map, 0);
      gl.useProgram(this.even.p);
      this.window(this.even, s);
      gl.uniform1i(this.even.u.uMap, 0);
      gl.uniform1f(this.even.u.uRadius, mix(300, RADIUS, smooth(0.12, 0.42, s.ground)));
      fill(this.even, 1);
    }
    const w = Math.max(2, Math.round(box.w * this.detail)), h = Math.max(2, Math.round(box.h * this.detail));
    if (w !== this.glowSize.w || h !== this.glowSize.h) {
      this.glowSize = { w, h };
      gl.bindTexture(gl.TEXTURE_2D, this.glow);
      if (this.pack) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      this.filter(gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowTo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.glow, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowTo);
    gl.viewport(0, 0, w, h);
    this.use(this.march, s, box, w / box.w);
    this.window(this.march, s);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.maps[1].tex);
    gl.uniform1i(this.march.u.uMap, 0);
    gl.uniform1f(this.march.u.uPack, this.pack ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.BLEND);
  }

  /** The light last drawn, in kR of green for each pixel of the march, bottom row first. For tests. */
  read(): { w: number; h: number; kR: Float32Array } {
    const gl = this.gl, { w, h } = this.glowSize, all = new Float32Array(w * h * 4), kR = new Float32Array(w * h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.glowTo);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, all);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (let i = 0; i < kR.length; i++) kR[i] = all[i * 4];
    return { w, h, kR };
  }

  last: Scene | null = null;
  draw(s: Scene) {
    this.last = s;
    const gl = this.gl, c = gl.canvas as HTMLCanvasElement, d = this.dpr;
    const box = { x: 0, y: 0, w: c.width / d, h: c.height / d };
    this.aurora(s, box);
    gl.viewport(0, 0, c.width, c.height);
    this.use(this.sky, s, box);
    const u = this.sky.u;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.glow);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.land);
    gl.activeTexture(gl.TEXTURE0);
    const m = s.stars, turn = [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]]; // rows to columns
    gl.uniformMatrix3fv(u.uStars, false, turn);
    gl.uniform3fv(u.uMoonNorth, s.moonNorth);
    // A camera is set for the light it meets: shorter exposures in a storm.
    gl.uniform1f(u.uExposure, mix(0.17, 0.021, this.active));
    gl.uniform1f(u.uSpill, s.spill);
    gl.uniform1f(u.uPack, this.pack ? 1 : 0);
    gl.uniform1i(u.uAurora, 0);
    gl.uniform1i(u.uLand, 1);
    gl.uniform3fv(u.uMoon, s.moon);
    gl.uniform3fv(u.uSunFrom, s.sunFromMoon);
    // Drawn at twice its size, or its phase would be three pixels wide.
    gl.uniform1f(u.uMoonRadius, Math.max(0.52 * RAD, 11 / (s.view.scale * 0.5) * 0.5));
    gl.uniform1f(u.uSunAlt, s.sunAlt);
    gl.uniform1f(u.uMoonGlow, s.moonGlow);
    gl.uniform1f(u.uEye, s.eye);
    gl.bindVertexArray(this.vao.screen);
    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    if (!this.counts.stars) return;

    this.use(this.star, s, box);
    gl.uniformMatrix3fv(this.star.u.uStars, false, turn);
    gl.uniform1i(this.star.u.uAurora, 0);
    gl.uniform4fv(this.star.u['uText[0]'], s.text);
    gl.uniform1f(this.star.u.uPack, this.pack ? 1 : 0);
    gl.bindVertexArray(this.vao.stars);
    gl.drawArrays(gl.POINTS, 0, this.counts.stars);

    const map = 1 - Math.min(1, Math.max(0, (s.ground - 0.35) / 0.3));
    if (map > 0) {
      this.use(this.line, s, box);
      gl.uniform1f(this.line.u.uKind, 0);
      gl.uniform4f(this.line.u.uInk, 0.62, 0.70, 0.78, 0.42 * map);
      gl.bindVertexArray(this.vao.coast);
      gl.drawArrays(gl.LINES, 0, this.counts.coast);
      this.use(this.dot, s, box);
      gl.uniform1f(this.dot.u.uKind, 1);
      gl.uniform4f(this.dot.u.uInk, 1.0, 0.83, 0.62, 0.75 * map);
      gl.bindVertexArray(this.vao.lights);
      gl.drawArrays(gl.POINTS, 0, this.counts.lights);
      this.use(this.line, s, box);
      gl.uniform1f(this.line.u.uKind, 2);
      gl.uniform4f(this.line.u.uInk, 0.95, 0.97, 1.0, 0.62 * map);
      gl.bindVertexArray(this.vao.limit);
      for (const [at, n] of this.counts.limit) gl.drawArrays(gl.LINE_STRIP, at, n);
    }
    gl.bindVertexArray(null);
  }
}

/** Power over one hemisphere in GW, from cells on NOAA's scale. */
function powerOf(cells: Float32Array, north: boolean): number {
  const cell = RAD ** 2 * (EARTH_KM * 1000) ** 2;
  let watts = 0;
  for (let lat = 40; lat < 90; lat++) {
    let row = 0;
    const at = ((north ? lat : -lat) + 90) * 360;
    for (let x = 0; x < 360; x++) row += Math.max(0, cells[at + x] - 10);
    watts += (row / 8) * 1e-3 * cell * Math.cos(lat * RAD);
  }
  return watts / 1e9;
}
