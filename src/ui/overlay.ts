// Thin marks over the sky and the globe: compass points, fists, star figures.
import { frameAt, lookDir, vec, dot, type V3, azEl } from '../core/geo.ts';
import { project, projectGround, type View } from '../view/camera.ts';
import type { Strings } from './strings.ts';

// Figures people know, as right ascension and declination of their stars.
const FIGURES: { en: string; sv: string; path: [number, number][]; label: number }[] = [
  { en: 'Plough', sv: 'Karlavagnen', label: 3, path: [[206.89, 49.31], [200.98, 54.93], [193.51, 55.96], [183.86, 57.03], [178.46, 53.69], [165.46, 56.38], [165.93, 61.75], [183.86, 57.03]] },
  { en: 'Cassiopeia', sv: 'Cassiopeja', label: 2, path: [[2.29, 59.15], [10.13, 56.54], [14.18, 60.72], [21.45, 60.24], [28.6, 63.67]] },
  { en: 'Orion', sv: 'Orion', label: 3, path: [[88.79, 7.41], [85.19, -1.94], [84.05, -1.2], [83, -0.3], [81.28, 6.35], [88.79, 7.41]] },
  { en: 'Northern Cross', sv: 'Norra korset', label: 1, path: [[310.36, 45.28], [305.56, 40.26], [299.08, 35.08], [292.68, 27.96]] },
  { en: 'Southern Cross', sv: 'Södra korset', label: 0, path: [[187.79, -57.11], [186.65, -63.1]] },
];
const POLARIS: [number, number] = [37.95, 89.26];

export interface Marks {
  view: View;
  ground: number;
  w: number;
  h: number;
  home: { lat: number; lon: number } | null;
  best: { az: number; top: number } | null;
  stars: V3[];
  starLight: number; // 0 when the sky is too bright for figures
  limit: [number, number][][];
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
    if (lum > 0.05) {
      g.strokeStyle = `rgba(190,205,225,${0.17 * lum})`;
      g.lineWidth = 1;
      font(12);
      g.textAlign = 'left';
      for (const fig of FIGURES) {
        const pts = fig.path.map(([ra, dec]) => { const d = turn(ra, dec); return { p: project(v, d), el: azEl(f, d).el }; });
        if (pts.some((q) => q.el < 4 || !q.p)) continue;
        g.beginPath();
        pts.forEach((q, i) => (i ? g.lineTo(q.p!.x, q.p!.y) : g.moveTo(q.p!.x, q.p!.y)));
        g.stroke();
        g.fillStyle = `rgba(190,205,225,${0.42 * lum})`;
        g.fillText(fig[s.code], pts[fig.label].p!.x + 9, pts[fig.label].p!.y - 7);
      }
      const pole = turn(...POLARIS), at = project(v, pole);
      if (at && azEl(f, pole).el > 4) {
        g.fillStyle = `rgba(190,205,225,${0.42 * lum})`;
        g.fillText(s.code === 'sv' ? 'Polstjärnan' : 'Polaris', at.x + 8, at.y + 4);
      }
    }
    // Compass points on the horizon.
    g.textAlign = 'center';
    for (let i = 0; i < 24; i++) {
      const p = project(v, lookDir(f, i * 15, 0));
      if (!p || p.x < -40 || p.x > m.w + 40) continue;
      const big = i % 3 === 0;
      g.fillStyle = `rgba(225,232,240,${(big ? 0.85 : 0.3) * near})`;
      g.fillRect(p.x - 0.5, p.y + 1, 1, big ? 7 : 4);
      if (big) {
        font(i % 6 ? 13 : 16, i % 6 ? 400 : 600);
        g.fillText(s.compass[i / 3], p.x, p.y + (i % 6 ? 23 : 25));
      }
    }
    if (m.best) fists(g, m, near, font);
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
  for (const run of m.limit) {
    for (let i = 3; i < run.length - 3; i += 2) {
      const p = projectGround(m.view, ...run[i]), a = projectGround(m.view, ...run[i - 2]), b = projectGround(m.view, ...run[i + 2]);
      if (!p || !a || !b || p.x < 90 || p.x > m.w - 90 || p.y < 120 || p.y > m.h - 60) continue;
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
 * Fists at arm's length, stacked from the horizon to the top of the glow. Each
 * is ten degrees high, drawn at its true size on this sky.
 */
function fists(g: CanvasRenderingContext2D, m: Marks, near: number, font: (px: number, wt?: number) => void) {
  const f = frameAt(m.home!.lat, m.home!.lon), n = Math.max(1, Math.min(9, Math.round(m.best!.top / 10)));
  let side = 1;
  // Beside the brightest part, on whichever side has more room.
  const mid = project(m.view, lookDir(f, m.best!.az, 0));
  if (mid && mid.x > m.w * 0.62) side = -1;
  const az = m.best!.az + side * 17;
  g.strokeStyle = `rgba(232,238,246,${0.55 * near})`;
  g.lineWidth = 1.2;
  let last: { x: number; y: number } | null = null;
  for (let i = 0; i < n; i++) {
    const a = project(m.view, lookDir(f, az, i * 10)), b = project(m.view, lookDir(f, az, i * 10 + 10));
    if (!a || !b) return;
    const size = Math.hypot(b.x - a.x, b.y - a.y);
    g.save();
    g.translate(a.x, a.y);
    g.rotate(Math.atan2(b.x - a.x, a.y - b.y));
    fist(g, size, side);
    g.restore();
    last = b;
  }
  if (!last) return;
  font(13, 500);
  g.textAlign = 'center';
  g.fillStyle = `rgba(232,238,246,${0.85 * near})`;
  g.fillText(m.s.fists(n), last.x, last.y - 8);
}
/** The back of a closed hand seen end on: four knuckles and a thumb. `h` is its height. */
function fist(g: CanvasRenderingContext2D, h: number, side: number) {
  g.scale(side, 1);
  const y = (k: number) => -h * k, x = (k: number) => h * k;
  g.beginPath();
  // Four fingers, one above the other, their ends rounded.
  for (let i = 0; i < 4; i++) {
    const lo = 0.02 + i * 0.24, hi = lo + 0.24, out = [0.36, 0.42, 0.44, 0.40][i];
    g.moveTo(x(-0.30), y(lo));
    g.lineTo(x(out - 0.10), y(lo));
    g.bezierCurveTo(x(out + 0.03), y(lo), x(out + 0.03), y(hi), x(out - 0.10), y(hi));
    if (i === 3) g.lineTo(x(-0.30), y(hi));
  }
  // The heel of the hand, and the thumb laid across.
  g.moveTo(x(-0.30), y(0.02));
  g.bezierCurveTo(x(-0.46), y(0.2), x(-0.46), y(0.8), x(-0.30), y(0.98));
  g.moveTo(x(-0.34), y(0.80));
  g.bezierCurveTo(x(-0.12), y(0.78), x(0.02), y(0.66), x(0.10), y(0.50));
  g.bezierCurveTo(x(0.14), y(0.40), x(0.02), y(0.34), x(-0.05), y(0.44));
  g.bezierCurveTo(x(-0.12), y(0.54), x(-0.22), y(0.56), x(-0.30), y(0.55));
  g.stroke();
}
