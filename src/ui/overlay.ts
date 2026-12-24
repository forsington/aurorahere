// Thin marks over the sky and the globe: compass points, fists, star figures.
import { frameAt, lookDir, vec, dot, type V3, azEl } from '../core/geo.ts';
import { project, projectGround, type View } from '../view/camera.ts';
import { five, type Strings } from './strings.ts';

// Figures people know, as right ascension and declination of their stars.
const FIGURES: { en: string; sv: string; path: [number, number][]; label: number }[] = [
  { en: 'Plough', sv: 'Karlavagnen', label: 3, path: [[206.89, 49.31], [200.98, 54.93], [193.51, 55.96], [183.86, 57.03], [178.46, 53.69], [165.46, 56.38], [165.93, 61.75], [183.86, 57.03]] },
  { en: 'Cassiopeia', sv: 'Cassiopeja', label: 2, path: [[2.29, 59.15], [10.13, 56.54], [14.18, 60.72], [21.45, 60.24], [28.6, 63.67]] },
  { en: 'Orion', sv: 'Orion', label: 3, path: [[88.79, 7.41], [85.19, -1.94], [84.05, -1.2], [83, -0.3], [81.28, 6.35], [88.79, 7.41]] },
  { en: 'Northern Cross', sv: 'Norra korset', label: 1, path: [[310.36, 45.28], [305.56, 40.26], [299.08, 35.08], [292.68, 27.96]] },
  { en: 'Southern Cross', sv: 'Södra korset', label: 0, path: [[187.79, -57.11], [186.65, -63.1]] },
  { en: '', sv: '', label: 0, path: [[191.93, -59.69], [183.79, -58.75]] },
];
const POLARIS: [number, number] = [37.95, 89.26];

export interface Marks {
  view: View;
  ground: number;
  w: number;
  h: number;
  home: { lat: number; lon: number } | null;
  best: { az: number; el: number } | null; // the brightest part, where a fist can reach it
  stars: V3[];
  starLight: number; // 0 when the sky is too bright for figures
  limit: [number, number][][];
  avoid: DOMRect[]; // text over the sky; star figures stay out from under it
  floor: number; // marks stop here, above the strip
  s: Strings;
}

export function drawMarks(g: CanvasRenderingContext2D, m: Marks) {
  const { view: v, s } = m, near = Math.max(0, (m.ground - 0.75) / 0.25);
  g.clearRect(0, 0, m.w, m.h);
  g.lineJoin = 'round';
  const font = (px: number, wt = 400) => { g.font = `${wt} ${px}px "Schibsted Grotesk Variable", sans-serif`; };

  if (near > 0 && m.home) {
    const f = frameAt(m.home.lat, m.home.lon);
    // Star figures, faint, only where they are above the horizon.
    const turn = (ra: number, dec: number): V3 => { const d = vec(dec, ra); return m.stars.map((r) => dot(r, d)) as V3; };
    const lum = m.starLight * near;
    const under = (x: number, y: number) => m.avoid.some((r) => r.width && x > r.left - 90 && x < r.right + 10 && y > r.top - 10 && y < r.bottom + 14);
    if (lum > 0.05) {
      g.strokeStyle = `rgba(190,205,225,${0.17 * lum})`;
      g.lineWidth = 1;
      font(12);
      g.textAlign = 'left';
      for (const fig of FIGURES) {
        const pts = fig.path.map(([ra, dec]) => { const d = turn(ra, dec); return { p: project(v, d), el: azEl(f, d).el }; });
        if (pts.some((q) => q.el < 4 || !q.p || under(q.p.x, q.p.y))) continue;
        g.beginPath();
        pts.forEach((q, i) => (i ? g.lineTo(q.p!.x, q.p!.y) : g.moveTo(q.p!.x, q.p!.y)));
        g.stroke();
        g.fillStyle = `rgba(190,205,225,${0.42 * lum})`;
        g.fillText(fig[s.code], pts[fig.label].p!.x + 9, pts[fig.label].p!.y - 7);
      }
      const pole = turn(...POLARIS), at = project(v, pole);
      if (at && azEl(f, pole).el > 4 && !under(at.x, at.y)) {
        g.fillStyle = `rgba(190,205,225,${0.42 * lum})`;
        g.fillText(s.code === 'sv' ? 'Polstjärnan' : 'Polaris', at.x + 8, at.y + 4);
      }
    }
    // Compass points on the horizon.
    g.textAlign = 'center';
    for (let i = 0; i < 24; i++) {
      const p = project(v, lookDir(f, i * 15, 0));
      if (!p || p.x < -40 || p.x > m.w + 40 || p.y + 26 > m.floor) continue;
      const big = i % 3 === 0;
      g.fillStyle = `rgba(225,232,240,${(big ? 0.85 : 0.3) * near})`;
      g.fillRect(p.x - 0.5, p.y + 1, 1, big ? 7 : 4);
      if (big && !m.avoid.some((r) => r.width && p.x > r.left - 14 && p.x < r.right + 14 && p.y + 28 > r.top && p.y < r.bottom + 4)) {
        font(i % 6 ? 13 : 16, i % 6 ? 400 : 600);
        g.fillText(s.compass[i / 3], p.x, p.y + (i % 6 ? 23 : 25));
      }
    }
    if (m.best) measure(g, m, near, font);
  }

  const map = 1 - Math.min(1, m.ground / 0.35);
  if (map > 0) {
    if (m.home) {
      const p = projectGround(v, m.home.lat, m.home.lon);
      if (p) {
        const a = map * Math.min(1, p.facing * 5);
        g.lineWidth = 1.5;
        g.strokeStyle = `rgba(255,255,255,${a})`;
        g.beginPath();
        g.arc(p.x, p.y, 6, 0, 7);
        g.stroke();
        g.fillStyle = `rgba(255,255,255,${a})`;
        g.beginPath();
        g.arc(p.x, p.y, 1.8, 0, 7);
        g.fill();
      }
    }
    limitLabel(g, m, map, font);
  }
}

/** A name for the view limit, set where the line faces us best. */
function limitLabel(g: CanvasRenderingContext2D, m: Marks, map: number, font: (px: number) => void) {
  let best: { x: number; y: number; facing: number; angle: number } | null = null;
  const pin = m.home && projectGround(m.view, m.home.lat, m.home.lon);
  for (const run of m.limit) {
    for (let i = 3; i < run.length - 3; i += 2) {
      const p = projectGround(m.view, ...run[i]), a = projectGround(m.view, ...run[i - 2]), b = projectGround(m.view, ...run[i + 2]);
      if (!p || !a || !b || p.x < 90 || p.x > m.w - 90 || p.y < 28 || p.y > m.floor - 40) continue;
      if (m.avoid.some((r) => r.width && p.x > r.left - 80 && p.x < r.right + 80 && p.y > r.top - 28 && p.y < r.bottom + 28)) continue;
      if (pin && Math.hypot(p.x - pin.x, p.y - pin.y) < 90) continue;
      let angle = Math.atan2(b.y - a.y, b.x - a.x);
      if (Math.abs(angle) > Math.PI / 2) angle += Math.PI;
      const score = p.facing - Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) * 0.8;
      if (!best || score > best.facing) best = { x: p.x, y: p.y, facing: score, angle };
    }
  }
  if (!best || best.facing < 0.1) return;
  g.save();
  g.translate(best.x, best.y);
  g.rotate(best.angle);
  font(12);
  g.textAlign = 'center';
  g.fillStyle = `rgba(235,240,248,${0.78 * map})`;
  g.fillText(m.s.viewLimit, 0, 16);
  g.restore();
}

/**
 * A fist at arm's length standing on the horizon, ten degrees high at its true
 * size on this sky, and a mark at the height the sentence names.
 */
function measure(g: CanvasRenderingContext2D, m: Marks, near: number, font: (px: number, wt?: number) => void) {
  const f = frameAt(m.home!.lat, m.home!.lon), el = five(m.best!.el);
  // Beside the brightest part, on whichever side has more room.
  const mid = project(m.view, lookDir(f, m.best!.az, 0));
  font(14, 500);
  const label = g.measureText(m.s.fists(el)).width;
  const side = mid && mid.x + (m.w < 640 ? 95 : 130) + label > m.w - 8 ? -1 : 1, az = m.best!.az + side * (m.w < 640 ? 13 : 19);
  const foot = project(m.view, lookDir(f, az, 0)), up = project(m.view, lookDir(f, az, 10)), mark = project(m.view, lookDir(f, az, el));
  if (!foot || !up || !mark) return;
  const h = Math.hypot(up.x - foot.x, up.y - foot.y), out = side * h * 0.62;
  g.save();
  g.translate(foot.x, foot.y);
  g.rotate(Math.atan2(up.x - foot.x, foot.y - up.y));
  fist(g, h, side, near);
  g.restore();
  g.strokeStyle = `rgba(240,244,250,${0.8 * near})`;
  g.fillStyle = `rgba(240,244,250,${0.95 * near})`;
  g.lineWidth = 1.25;
  g.beginPath();
  const x = el > 10 ? mark.x + side * 13 : foot.x + out + side * 18, fits = side > 0 ? x + label < m.w - 6 : x - label > 6;
  if (el > 10) {
    g.moveTo(up.x, up.y - 4);
    for (let e = 11; e <= el; e++) { const p = project(m.view, lookDir(f, az, e)); if (p) g.lineTo(p.x, p.y); }
    g.moveTo(mark.x - 7, mark.y);
    g.lineTo(mark.x + 7, mark.y);
  } else if (fits) {
    g.moveTo(foot.x + out, mark.y);
    g.lineTo(foot.x + out + side * 12, mark.y);
  }
  g.stroke();
  // On a narrow screen the words go above the hand, whole.
  g.textAlign = fits ? (side > 0 ? 'left' : 'right') : 'center';
  if (fits) g.fillText(m.s.fists(el), x, mark.y + 5);
  else g.fillText(m.s.fists(el), Math.min(m.w - 6 - label / 2, Math.max(6 + label / 2, mark.x)), Math.min(mark.y, up.y) - 9);
}
/** A closed hand, fingers towards us and thumb across them, on a wrist. `h` is its height in pixels. */
function fist(g: CanvasRenderingContext2D, h: number, side: number, near: number) {
  g.scale(side * h, h);
  const ink = `rgba(214,223,232,${0.6 * near})`, skin = `rgba(24,29,37,${0.94 * near})`;
  g.lineWidth = Math.max(1, h * 0.016) / h;
  g.lineJoin = 'round';
  g.strokeStyle = ink;
  g.fillStyle = skin;
  // The hand and the wrist, which goes down behind the horizon.
  g.beginPath();
  g.moveTo(-0.30, 0);
  g.bezierCurveTo(-0.31, -0.16, -0.46, -0.24, -0.45, -0.46);
  g.lineTo(-0.44, -0.70);
  g.lineTo(0.43, -0.70);
  g.lineTo(0.44, -0.36);
  g.bezierCurveTo(0.44, -0.18, 0.29, -0.14, 0.28, 0);
  g.fill();
  g.stroke();
  // Four curled fingers.
  const tops = [0.90, 1.0, 0.98, 0.89];
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.roundRect(-0.45 + i * 0.222, -tops[i], 0.222, tops[i] - 0.40, [0.10, 0.10, 0.09, 0.09]);
    g.fill();
    g.stroke();
  }
  // The thumb lies across them.
  g.beginPath();
  g.moveTo(0.45, -0.34);
  g.bezierCurveTo(0.46, -0.52, 0.36, -0.60, 0.22, -0.59);
  g.lineTo(-0.10, -0.56);
  g.bezierCurveTo(-0.24, -0.54, -0.24, -0.37, -0.10, -0.36);
  g.lineTo(0.12, -0.36);
  g.bezierCurveTo(0.20, -0.35, 0.22, -0.28, 0.20, -0.20);
  g.fill();
  g.stroke();
}
