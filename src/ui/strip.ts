// The nights ahead: time runs across, height above the horizon runs up. The
// glow is the brightness at each height, the line is the Moon. Cloud has a lane
// of its own above, taller and more solid the more of the sky it covers.
import { clamp, smooth } from '../core/geo.ts';
import type { Answer, Night, Slot } from '../core/outlook.ts';
import { ELEVATIONS, eyeNeeds, showing } from '../core/sky.ts';

export interface StripModel {
  nights: Night[];
  past: boolean; // a replay: hours told by Kp and not by a map lose their colour
  answer: Answer | null;
  names: string[]; // one for each night
  short: string[]; // for where the name does not fit
  tags: string[]; // "live", "forecast"
  t: number;
  now: number | null;
  label: string; // beside the playhead
  hour(t: number): { hour: number; text: string };
}
interface Box { x: number; w: number; night: Night }
const GAP = 14, FOOT = 20;
/** Room for the cloud lane, and where the plot starts. Without a cloud forecast there is no lane. */
let LANE = 15, TOP = 44 + LANE;

export class Strip {
  readonly canvas: HTMLCanvasElement;
  private boxes: Box[] = [];
  private art: HTMLCanvasElement[] = [];
  private artFor: Night[] | null = null;
  onScrub: (t: number) => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    let held = false;
    const at = (e: PointerEvent) => {
      const t = this.timeAt(e.clientX - canvas.getBoundingClientRect().left);
      if (t !== null) this.onScrub(t);
    };
    canvas.addEventListener('pointerdown', (e) => { held = true; canvas.setPointerCapture(e.pointerId); at(e); });
    canvas.addEventListener('pointermove', (e) => { if (held) at(e); });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { held = false; });
  }

  private timeAt(x: number): number | null {
    let best: Box | null = null, gap = 1e9;
    for (const b of this.boxes) {
      const d = x < b.x ? b.x - x : x > b.x + b.w ? x - b.x - b.w : 0;
      if (d < gap) { gap = d; best = b; }
    }
    if (!best) return null;
    return best.night.start + clamp((x - best.x) / best.w, 0, 1) * (best.night.end - best.night.start);
  }

  draw(m: StripModel) {
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight, dpr = Math.min(3, devicePixelRatio || 1);
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (this.artFor !== m.nights) {
      this.art = m.nights.map((n) => paint(n, m.past));
      this.artFor = m.nights;
    }
    // Tonight gets the most room.
    const small = w < 600, weight = m.nights.map((n, i) => (n.end - n.start) * (i === 0 ? (small ? 2.2 : 1.35) : 1));
    const sum = weight.reduce((a, b) => a + b, 0), room = w - GAP * (m.nights.length - 1);
    let x = 0;
    this.boxes = m.nights.map((night, i) => {
      const b = { x, w: (room * weight[i]) / sum, night };
      x += b.w + GAP;
      return b;
    });
    LANE = m.nights.some((n) => n.slots.some((q) => q.cloud !== null)) ? 15 : 0;
    TOP = 44 + LANE;
    const plotH = h - TOP - FOOT, base = TOP + plotH;
    const font = (px: number, wt = 400) => { g.font = `${wt} ${px}px "Schibsted Grotesk Variable", sans-serif`; };
    this.boxes.forEach((b, i) => {
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.save();
      g.beginPath();
      g.roundRect(b.x, TOP, b.w, plotH, 3);
      g.clip();
      g.drawImage(this.art[i], b.x, TOP, b.w, plotH);
      this.moon(g, b, plotH);
      g.restore();
      this.cloud(g, b, plotH);

      g.textBaseline = 'alphabetic';
      g.textAlign = 'left';
      font(13, 500);
      g.fillStyle = 'rgba(235,240,245,.92)';
      let name = m.names[i];
      if (g.measureText(name).width > b.w + GAP - 6) name = m.short[i];
      const nw = g.measureText(name).width;
      if (nw <= b.w + GAP - 6) g.fillText(name, b.x, 14);
      font(13);
      if (b.w > nw + g.measureText(m.tags[i]).width + 12) {
        g.fillStyle = 'rgba(200,210,220,.62)';
        g.fillText(m.tags[i], b.x + nw + 7, 14);
      }
      // Hours, three apart, or six where there is no room.
      font(12);
      g.textAlign = 'center';
      const wide = b.w / ((b.night.end - b.night.start) / 3600000);
      const each = wide > 13 && 3 * wide > g.measureText(m.hour(b.night.start).text).width + 14 ? 3 : 6;
      const first = Math.ceil(b.night.start / 3600000) * 3600000;
      let clear = -1e9;
      for (let t = first; t <= b.night.end; t += 3600000) {
        const o = m.hour(t);
        if (o.hour % each) continue;
        const px = b.x + ((t - b.night.start) / (b.night.end - b.night.start)) * b.w;
        if (px < b.x + 7 || px > b.x + b.w - 7 || px - clear < 24) continue;
        clear = px;
        g.fillStyle = 'rgba(200,210,220,.62)';
        g.fillText(o.text, px, base + 15);
      }
    });

    const place = (t: number) => {
      const b = this.boxes.find((q) => t >= q.night.start - 60000 && t <= q.night.end + 60000);
      return b ? { b, x: b.x + clamp((t - b.night.start) / (b.night.end - b.night.start), 0, 1) * b.w } : null;
    };
    const a = m.answer;
    if (a && a.outcome !== 'light' && a.outcome !== 'none' && a.outcome !== 'inside' && a.to > a.from) {
      const p = place(a.from), q = place(a.to);
      if (p && q && p.b === q.b) {
        g.strokeStyle = 'rgba(240,245,250,.85)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(p.x, TOP - LANE - 2);
        g.lineTo(p.x, TOP - LANE - 6);
        g.lineTo(q.x, TOP - LANE - 6);
        g.lineTo(q.x, TOP - LANE - 2);
        g.stroke();
      }
    }
    const p = place(m.t);
    if (p) {
      g.fillStyle = 'rgba(255,255,255,.95)';
      g.fillRect(p.x - 0.75, TOP - LANE - 6, 1.5, plotH + LANE + 6);
      font(13, 500);
      const half = g.measureText(m.label).width / 2;
      g.textAlign = 'center';
      g.fillText(m.label, clamp(p.x, half, w - half), TOP - LANE - 12);
    }
  }

  private xy(b: Box, s: Slot, plotH: number, v: number): [number, number] {
    return [b.x + ((s.t - b.night.start) / (b.night.end - b.night.start)) * b.w, TOP + plotH * (1 - v)];
  }
  private cloud(g: CanvasRenderingContext2D, b: Box, plotH: number) {
    const s = b.night.slots.filter((q) => q.cloud !== null);
    if (s.length < 2) return;
    const x0 = this.xy(b, s[0], plotH, 0)[0], x1 = this.xy(b, s[s.length - 1], plotH, 0)[0], base = TOP - 3;
    const cover = (x: number) => {
      const i = clamp(((x - x0) / Math.max(1, x1 - x0)) * (s.length - 1), 0, s.length - 1), k = Math.min(s.length - 2, Math.floor(i));
      return s[k].cloud! * (1 - i + k) + s[k + 1].cloud! * (i - k);
    };
    const ink = g.createLinearGradient(x0, 0, x1, 0);
    s.forEach((q, i) => ink.addColorStop(i / (s.length - 1), `rgba(208,215,224,${0.92 * smooth(0.08, 0.95, q.cloud!)})`));
    g.save();
    g.beginPath();
    g.rect(x0, base - LANE + 2, x1 - x0, LANE - 2);
    g.clip();
    // Heaped tops on a flat base, so that it looks like what it is.
    g.fillStyle = ink;
    g.beginPath();
    for (let x = x0 + 3, n = 0; x < x1 + 6; x += 8, n++) {
      const c = cover(x);
      if (c < 0.06) continue;
      const r = (2.5 + 7.5 * c) * (0.78 + 0.22 * Math.sin(n * 2.4 + n * n * 0.31));
      g.moveTo(x + r, base - r * 0.35);
      g.ellipse(x, base - r * 0.35, r, r, 0, 0, 7);
    }
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.fillRect(x0 - 12, base, x1 - x0 + 24, 20);
    g.restore();
  }
  private moon(g: CanvasRenderingContext2D, b: Box, plotH: number) {
    g.strokeStyle = 'rgba(246,240,220,.55)';
    g.lineWidth = 1;
    let up = false, high: Slot | null = null;
    for (const q of b.night.slots) if (q.moon >= 0 && (!high || q.moon > high.moon)) high = q;
    // The disc stands at its highest. A night that holds only the start or the end of its path gets no line either.
    const first = b.night.slots[0], final = b.night.slots[b.night.slots.length - 1];
    if (!high || high.moon < 3 || high === first || high === final) return;
    g.beginPath();
    for (const q of b.night.slots) {
      if (q.moon < 0) { up = false; continue; }
      const p = this.xy(b, q, plotH, q.moon / 90);
      if (up) g.lineTo(...p); else g.moveTo(...p);
      up = true;
    }
    g.stroke();
    const [x, y] = this.xy(b, high, plotH, high.moon / 90), r = 5;
    const next = b.night.slots.at(-1)!.lit > b.night.slots[0].lit ? 1 : -1; // waxing: lit on the right
    g.fillStyle = 'rgb(52,57,65)';
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.fillStyle = 'rgb(246,240,220)';
    g.beginPath();
    g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, next < 0);
    const k = 1 - 2 * high.lit; // 1 new, -1 full
    g.ellipse(x, y, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === (next > 0));
    g.fill();
  }
}

/** How much of its colour the modelled light of a past night loses. All of it would look like cloud. */
const GREY = 0.7;
/** The grey that is as bright as a colour. */
const asGrey = (c: number[]) => (0.2126 * c[0] ** 2.2 + 0.7152 * c[1] ** 2.2 + 0.0722 * c[2] ** 2.2) ** (1 / 2.2);

/** One pixel for each slot across and one for each degree up. */
function paint(n: Night, past: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = n.slots.length;
  c.height = 90;
  const g = c.getContext('2d')!, img = g.createImageData(c.width, 90);
  n.slots.forEach((s, x) => {
    const lightSky = skyColour(s.sun), modelled = past ? GREY * (1 - s.live) : 0;
    for (let y = 0; y < 90; y++) {
      const el = 90 - y;
      let i = 1;
      while (i < ELEVATIONS.length - 1 && ELEVATIONS[i] < el) i++;
      const f = clamp((el - ELEVATIONS[i - 1]) / (ELEVATIONS[i] - ELEVATIONS[i - 1]), 0, 1);
      const kR = s.column[i - 1] * (1 - f) + s.column[i] * f;
      // Hardly there below what the eye needs, and by brightness above it, so that a storm has a shape.
      const a = 0.95 * (1 - Math.exp(-((kR / 14) ** 0.85))) * smooth(0.15, 1.1, kR / eyeNeeds(s.sky)) * (0.3 + 0.7 * showing(s.look.margin));
      const k = (y * c.width + x) * 4;
      const light = [60 + 60 * a * a, 238, 130 + 40 * a], grey = asGrey(light);
      for (let j = 0; j < 3; j++) img.data[k + j] = lightSky[j] * (1 - a) + (light[j] * (1 - modelled) + grey * modelled) * a;
      img.data[k + 3] = 255;
    }
  });
  g.putImageData(img, 0, 0);
  return c;
}
function skyColour(sun: number): [number, number, number] {
  const stops: [number, number[]][] = [[-18, [13, 16, 23]], [-12, [18, 25, 38]], [-6, [36, 52, 78]], [0, [66, 88, 120]], [8, [96, 122, 152]]];
  if (sun <= -18) return stops[0][1] as [number, number, number];
  let i = 1;
  while (i < stops.length - 1 && stops[i][0] < sun) i++;
  const f = clamp((sun - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]), 0, 1);
  return stops[i][1].map((v, k) => stops[i - 1][1][k] * (1 - f) + v * f) as [number, number, number];
}
