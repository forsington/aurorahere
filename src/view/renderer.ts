import { vec, type V3, RAD } from '../core/geo.ts';
import type { View } from './camera.ts';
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
}

export interface Assets { stars: Float32Array; coast: Int16Array; lights: Int16Array; land: ImageBitmap | HTMLImageElement }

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

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This browser has no WebGL2.');
    this.gl = gl;
    this.sky = this.program(fullVert, skyFrag);
    this.star = this.program(starVert, pointFrag);
    this.line = this.program(groundVert, flatFrag);
    this.dot = this.program(groundVert, pointFrag);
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
  }

  /** Runs of [lat, lon] points. */
  setLimit(runs: [number, number][][]) {
    const gl = this.gl, data: number[] = [];
    this.counts.limit = [];
    for (const r of runs) {
      this.counts.limit.push([data.length / 4, r.length]);
      for (const [lat, lon] of r) data.push(...vec(lat, lon), 1);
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

  private use(prog: Prog, s: Scene, box: { x: number; y: number; w: number; h: number }) {
    const gl = this.gl, { u } = prog, v = s.view, d = this.dpr;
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
    if (u.uCloud) gl.uniform1f(u.uCloud, s.cloud);
  }

  draw(s: Scene) {
    const gl = this.gl, c = gl.canvas as HTMLCanvasElement, d = this.dpr;
    const box = { x: 0, y: 0, w: c.width / d, h: c.height / d };
    gl.viewport(0, 0, c.width, c.height);
    this.use(this.sky, s, box);
    const u = this.sky.u;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.land);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.uField, 0);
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
    const m = s.stars; // rows to columns
    gl.uniformMatrix3fv(this.star.u.uStars, false, [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]]);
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
