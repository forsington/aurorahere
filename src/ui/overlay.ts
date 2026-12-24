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
  floor: number; // marks stop here, above the strip
  words: { right: number; bottom: number }; // the scale keeps clear of them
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
      if (!p || p.x < -40 || p.x > m.w + 40 || p.y + 26 > m.floor) continue;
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
  const pin = m.home && projectGround(m.view, m.home.lat, m.home.lon);
  for (const run of m.limit) {
    for (let i = 3; i < run.length - 3; i += 2) {
      const p = projectGround(m.view, ...run[i]), a = projectGround(m.view, ...run[i - 2]), b = projectGround(m.view, ...run[i + 2]);
      if (!p || !a || !b || p.x < 90 || p.x > m.w - 90 || p.y < 120 || p.y > m.floor - 40) continue;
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
 * One fist at arm's length standing on the horizon, ten degrees high at its true
 * size on this sky, and a scale in fists from there up to the top of the glow.
 */
function fists(g: CanvasRenderingContext2D, m: Marks, near: number, font: (px: number, wt?: number) => void) {
  const f = frameAt(m.home!.lat, m.home!.lon), top = Math.max(10, Math.min(90, Math.round(m.best!.top / 5) * 5));
  // Beside the brightest part, on whichever side has more room.
  const mid = project(m.view, lookDir(f, m.best!.az, 0));
  const side = mid && mid.x > m.w * 0.62 ? -1 : 1, az = m.best!.az + side * 19;
  const foot = project(m.view, lookDir(f, az, 0)), up = project(m.view, lookDir(f, az, 10));
  if (!foot || !up) return;
  g.save();
  g.translate(foot.x, foot.y);
  g.rotate(Math.atan2(up.x - foot.x, foot.y - up.y));
  fist(g, Math.hypot(up.x - foot.x, up.y - foot.y), side, near);
  g.restore();
  g.strokeStyle = `rgba(232,238,246,${0.5 * near})`;
  g.lineWidth = 1;
  let end = up, whole = true;
  const free = (p: { x: number; y: number }) => p.y > (p.x < m.words.right + 24 ? m.words.bottom + 16 : 12);
  g.beginPath();
  if (top > 10) g.moveTo(up.x, up.y - 4);
  for (let el = 12; el <= top; el += 1) {
    const p = project(m.view, lookDir(f, az, el));
    if (!p || !free(p)) { whole = false; break; }
    g.lineTo(p.x, p.y);
    end = p;
  }
  for (let el = 20; el <= top; el += 10) {
    const a = project(m.view, lookDir(f, az, el)), b = project(m.view, lookDir(f, az, el - 1));
    if (!a || !b || !free(a)) break;
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, nx = ((b.y - a.y) / d) * 5, ny = ((a.x - b.x) / d) * 5;
    g.moveTo(a.x - nx, a.y - ny);
    g.lineTo(a.x + nx, a.y + ny);
  }
  g.stroke();
  font(13, 500);
  g.textAlign = 'center';
  g.fillStyle = `rgba(232,238,246,${0.9 * near})`;
  // Keep the words on the screen when the scale runs off the top.
  const text = m.s.fists(top), wide = g.measureText(text).width;
  if (whole && end.y > 30) {
    g.fillText(text, Math.min(m.w - wide / 2 - 8, Math.max(wide / 2 + 8, end.x)), end.y - 9);
  } else {
    const p = project(m.view, lookDir(f, az, 15));
    if (!p) return;
    const left = p.x + 10 + wide > m.w - 8;
    g.textAlign = left ? 'right' : 'left';
    g.fillText(text, p.x + (left ? -10 : 10), p.y);
  }
}
/** A closed hand held out with the thumb on top. `h` is its height in pixels. */
function fist(g: CanvasRenderingContext2D, h: number, side: number, near: number) {
  g.scale(side * h, -h);
  g.beginPath();
  g.moveTo(-0.34, 0.03);
  // Four finger ends down the far side.
  const ends = [0.24, 0.29, 0.31, 0.27];
  g.lineTo(0.12, 0.03);
  for (let i = 0; i < 4; i++) {
    const lo = 0.03 + i * 0.195, hi = lo + 0.195, x = ends[i];
    g.bezierCurveTo(x + 0.08, lo, x + 0.08, hi, i === 3 ? 0.16 : 0.15 + (ends[i + 1] - 0.24), hi);
  }
  // The thumb lies over the top.
  g.bezierCurveTo(0.26, 0.82, 0.25, 0.98, 0.11, 0.975);
  g.bezierCurveTo(-0.06, 0.97, -0.20, 0.95, -0.34, 0.86);
  g.bezierCurveTo(-0.43, 0.62, -0.43, 0.28, -0.34, 0.03);
  g.closePath();
  g.fillStyle = `rgba(9,12,17,${0.72 * near})`;
  g.fill();
  g.lineWidth = 1.3 / h;
  g.strokeStyle = `rgba(232,238,246,${0.75 * near})`;
  g.stroke();
  g.beginPath();
  for (let i = 1; i < 4; i++) {
    const y = 0.03 + i * 0.195;
    g.moveTo(0.15, y);
    g.lineTo(-0.02, y + 0.004);
  }
  g.moveTo(0.16, 0.81);
  g.bezierCurveTo(0.04, 0.815, -0.06, 0.79, -0.14, 0.73);
  g.strokeStyle = `rgba(232,238,246,${0.5 * near})`;
  g.stroke();
}
