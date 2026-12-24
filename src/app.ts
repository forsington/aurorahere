import '@fontsource-variable/schibsted-grotesk';
import './style.css';
import { config } from './config.ts';
import { base, loadAssets, loadLive, loadReplay, loadReplays, metNorway, type Live, type Replay, type ReplayInfo } from './data.ts';
import { azEl, clamp, frameAt, norm, add, scale, type V3 } from './core/geo.ts';
import { lights, moonFrom, starMatrix } from './core/ephemeris.ts';
import { cloudAt, type CloudStep } from './core/feeds.ts';
import { Grid, type Field } from './core/ovation.ts';
import { HOUR, MIN, fieldAt, nextDark, type Answer, type Night } from './core/outlook.ts';
import { moonglow, skyglow } from './core/sky.ts';
import { groundAt, view, type Pose, type View } from './view/camera.ts';
import { Renderer } from './view/renderer.ts';
import { drawMarks } from './ui/overlay.ts';
import { Strip } from './ui/strip.ts';
import { find, loadPlaces, nearest, type Place } from './ui/search.ts';
import { infoHtml } from './ui/info.ts';
import { outOfTen, pick } from './ui/strings.ts';
import type { Ask, Reply } from './worker.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
// The address changes when a place is chosen; a relative icon link would then point elsewhere.
const icon = document.querySelector<HTMLLinkElement>('link[rel=icon]');
if (icon) icon.href = icon.href;
const s = pick(params.get('lang') ?? document.documentElement.dataset.lang ?? navigator.language);
document.documentElement.lang = s.code;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- state

const state = {
  place: null as Place | null,
  sky: false, // which view is wanted
  u: 0, // where the camera is on its path
  t: Date.now(),
  follow: true, // the shown time is now
  live: null as Live | null,
  clouds: [] as CloudStep[],
  cloudsFailed: false,
  replay: null as (Replay & { grids: Grid[] }) | null,
  nights: [] as Night[],
  told: false,
  answer: null as Answer | null,
  limit: [] as [number, number][][],
  eye: 1,
  pose: { lat: 66, lon: 10, far: 2.6, az: 0, pitch: 0, reach: 60 } as Pose,
  touched: false,
  structure: config.structure,
};
/** Is there anything to work from? */
const known = () => !!state.replay || !!state.live?.grid || !!state.live?.kp.length;
const clock = () => (state.replay ? state.replay.grids[0].validAt : Date.now());

// ---------- words

const zone = () => state.place?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
const fmt = (o: Intl.DateTimeFormatOptions) => {
  try { return new Intl.DateTimeFormat(s.locale, { timeZone: zone(), ...o }); } catch { return new Intl.DateTimeFormat(s.locale, { timeZone: 'UTC', ...o }); }
};
const hm = (t: number) => fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(Math.round(t / MIN) * MIN);
const roundTime = (t: number) => hm(Math.round(t / (15 * MIN)) * 15 * MIN);
const longDate = (t: number) => fmt({ day: 'numeric', month: 'long', year: 'numeric' }).format(t);
const cap = (x: string) => x[0].toUpperCase() + x.slice(1);
/** Is the first night on the strip nearly over? */
const morning = () => {
  const n = state.nights[0];
  const hour = Number(hm(clock()).slice(0, 2));
  return !!n && !state.replay && hour >= 4 && hour < 12 && n.end - clock() < 8 * HOUR && n.start <= clock() + 30 * MIN;
};
function nightName(i: number): string {
  const n = state.nights[i];
  if (!n) return '';
  if (state.replay) return longDate(n.start);
  if (i === 0 && morning()) return s.morning;
  if (i === (morning() ? 1 : 0)) return s.tonight;
  // A night is named after its evening.
  const evening = n.start + Math.min(6 * HOUR, (n.end - n.start) / 3);
  const day = fmt({ weekday: 'long' }).format(evening);
  return s.code === 'sv' ? `${cap(day)} kväll` : `${day} night`;
}

function say() {
  const a = state.answer, on = !!state.place;
  document.body.classList.toggle('start', !on && !state.replay);
  document.body.classList.toggle('nights', on && state.nights.length > 0 && state.nights[0].slots.length > 1);
  const said = on && a ? s.answer(a, roundTime, nightName, a.night === 0 && morning()) : on && state.live && !known() ? { ...s.down } : on && state.told ? { ...s.daylight } : { headline: '', detail: '' };
  if (a?.outcome === 'light' && on) {
    const d = nextDark(state.place!.lat, state.place!.lon, state.t);
    if (d) said.detail = s.darkFrom(fmt({ day: 'numeric', month: 'long' }).format(d));
  } else if (on && a && !state.replay) {
    const gaps = [!state.live?.kp.length && s.noKp, state.cloudsFailed && s.noCloud].filter(Boolean);
    said.detail = [said.detail, ...gaps].filter(Boolean).join(' ');
  }
  $('headline').textContent = said.headline;
  $('detail').textContent = said.detail;
  const flip = $('flip');
  flip.hidden = !on;
  flip.title = state.sky ? s.globe : s.sky;
  flip.setAttribute('aria-label', flip.title);
  flip.innerHTML = state.sky
    ? '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M3 10h14M10 3c4.6 4.4 4.6 9.600 0 14M10 3c-4.600 4.400-4.600 9.600 0 14"/></svg>'
    : '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.500 14.500h15M4.500 14.500a5.500 5.500 0 0 1 11 0M10 5V3M4.700 7 3.400 5.700M15.300 7l1.300-1.300"/></svg>';
  $('sight').hidden = !(on && state.sky);
  const link = on ? config.tours[state.place!.cc] : '';
  $<HTMLAnchorElement>('tour').hidden = !link;
  if (link) { $<HTMLAnchorElement>('tour').href = link; $('tour').textContent = s.tours(state.place!.name); }
  const grid = state.replay?.grids[0] ?? state.live?.grid;
  const stamp = document.body.classList.contains('nights') || !grid ? ''
    : state.replay ? s.replayTime(longDate(state.t), hm(state.t)) : s.mapTime(hm(grid.validAt));
  $('stamp').textContent = stamp;
  if (document.activeElement !== input) input.value = state.place?.name ?? '';
}

// ---------- worker

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let asked = { outlook: 0, limit: 0 }, serial = 0, jump = false;
function ask(kind: Ask['kind'], now: number) {
  const inp = inputs();
  const plain = (x: Grid) => ({ cells: x.cells, validAt: x.validAt, madeFrom: x.madeFrom });
  const msg: Ask = {
    id: ++serial, kind, now,
    live: inp.live ? plain(inp.live) : null,
    frames: (inp.frames ?? []).map(plain),
    kp: inp.kp,
    past: !!state.replay && !inp.frames,
    clouds: state.replay ? [] : state.clouds,
    lat: state.place?.lat ?? 0, lon: state.place?.lon ?? 0,
  };
  asked[kind] = msg.id;
  worker.postMessage(msg);
}
worker.onmessage = (e: MessageEvent<Reply>) => {
  const r = e.data;
  if (r.id !== asked[r.kind]) return;
  if (r.kind === 'limit') {
    state.limit = r.runs;
    renderer?.setLimit(r.runs);
  } else {
    state.nights = r.nights;
    state.told = true;
    state.answer = r.answer;
    if (jump && r.answer) {
      jump = false;
      state.follow = r.answer.now && !state.replay;
      // A past night opens at the moment of its real map, if that was in the dark.
      const real = state.replay && r.nights[0]?.slots.some((x) => Math.abs(x.t - clock()) < 8 * MIN && x.sun < -8 && x.look.margin >= 1);
      state.t = state.follow || real ? clock() : r.answer.at;
      aim(r.answer);
      if (!state.sky || state.u === 0) lift(true);
      changed();
    }
    say();
  }
  wake();
};

/** Turn to the brightest part, and take in as much height as it needs. */
function aim(a: Answer) {
  const south = state.place!.lat < 0;
  const seen = a.outcome !== 'none' && a.outcome !== 'light';
  state.pose.az = seen ? a.az : south ? 180 : 0;
  state.pose.pitch = 0;
  state.pose.reach = innerWidth < 640 ? (a.top >= 60 && seen ? 90 : 72) : a.top >= 60 && seen ? 90 : a.top >= 30 && seen ? 72 : 58;
}

// ---------- choosing a place

const input = $<HTMLInputElement>('place'), list = $('found');
let options: Place[] = [], chosen = -1;
input.placeholder = s.where;
input.setAttribute('aria-label', s.where);

async function go(p: Place, quiet = false) {
  state.place = p;
  state.clouds = [];
  state.cloudsFailed = false;
  state.nights = [];
  state.told = false;
  state.answer = null;
  jump = true;
  input.value = p.name;
  closeList();
  input.blur();
  if (!quiet) remember(p);
  say();
  if (known()) ask('outlook', clock());
  // The camera swings over the place while the weather loads.
  try {
    const c = await metNorway.clouds(p.lat, p.lon);
    if (state.place !== p) return;
    state.clouds = c;
  } catch { if (state.place === p) state.cloudsFailed = true; }
  if (known()) ask('outlook', clock());
}
function remember(p: Place) {
  const q = new URLSearchParams(location.search);
  q.set('at', `${p.lat},${p.lon}`);
  q.set('name', p.name);
  // A page in one language stays in it once the address changes.
  const lang = document.documentElement.dataset.lang;
  if (lang && !q.has('lang')) q.set('lang', lang);
  history.replaceState(null, '', `${base}?${q.toString().replace(/%2C/g, ',')}`);
  try { localStorage.setItem('place', JSON.stringify(p)); } catch { /* storage may be closed */ }
}
async function goPoint(lat: number, lon: number, name?: string | null, quiet = false) {
  lat = Math.round(lat * 100) / 100;
  lon = Math.round(lon * 100) / 100;
  let p: Place = { name: name || label(lat, lon), cc: '', lat, lon, tz: seaZone(lon) };
  try {
    const n = await nearest(lat, lon);
    if (n.km < 400) p = { ...p, cc: n.place.cc, tz: n.place.tz };
    if (!name && n.km < 60) p.name = n.km < 8 ? n.place.name : s.near(n.place.name);
  } catch { /* the coordinates will do */ }
  await go(p, quiet);
}
const label = (lat: number, lon: number) => {
  const v = (x: number) => Math.abs(x).toFixed(1).replace('.', s.code === 'sv' ? ',' : '.') + '°';
  return `${v(lat)} ${lat < 0 ? s.compass[4] : s.compass[0]}, ${v(lon)} ${lon < 0 ? s.compass[6] : s.compass[2]}`;
};
const seaZone = (lon: number) => { const h = Math.round(lon / 15); return h ? `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}` : 'Etc/GMT'; };

function closeList() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); chosen = -1; }
function showList() {
  const names = new Intl.DisplayNames([s.locale], { type: 'region' });
  list.replaceChildren(...options.map((p, i) => {
    const li = document.createElement('li'), where = document.createElement('span');
    li.id = `option${i}`;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === chosen));
    where.textContent = names.of(p.cc) ?? p.cc;
    li.append(p.name, where);
    li.addEventListener('pointerdown', (e) => { e.preventDefault(); void go(p); });
    return li;
  }));
  list.hidden = !options.length;
  input.setAttribute('aria-expanded', String(!!options.length));
  input.setAttribute('aria-activedescendant', chosen >= 0 ? `option${chosen}` : '');
}
input.addEventListener('focus', () => { input.select(); void loadPlaces().catch(() => {}); });
input.addEventListener('input', async () => {
  const text = input.value, got = await find(text).catch(() => []);
  if (text !== input.value) return;
  options = got;
  chosen = got.length ? 0 : -1;
  showList();
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (options.length) { chosen = (chosen + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length; showList(); }
  } else if (e.key === 'Escape') { closeList(); input.blur(); }
});
input.addEventListener('blur', () => { closeList(); input.value = state.place?.name ?? ''; });
$('search').addEventListener('submit', async (e) => {
  e.preventDefault();
  const p = options[Math.max(0, chosen)] ?? (await find(input.value).catch(() => []))[0];
  if (p) void go(p);
});
$('locate').title = s.locate;
$('locate').setAttribute('aria-label', s.locate);
$('locate').addEventListener('click', () => {
  const b = $('locate'), fail = () => { b.classList.remove('busy'); if (!state.place) $('detail').textContent = s.noLocation; };
  if (!navigator.geolocation) return fail();
  b.classList.add('busy');
  navigator.geolocation.getCurrentPosition((p) => { b.classList.remove('busy'); void goPoint(p.coords.latitude, p.coords.longitude); }, fail, { timeout: 15000, maximumAge: 600000 });
});

// ---------- the scene

const canvas = $<HTMLCanvasElement>('scene'), marks = $<HTMLCanvasElement>('marks');
let renderer: Renderer | null = null;
let now2: View | null = null; // the view last drawn
let size = { w: 1, h: 1 };
const cells = new Float32Array(360 * 181);
let cellsFor = NaN, shownEye = 1;

/** A past night with one grid is told like a live one: that grid, then the measured Kp. */
const inputs = () => {
  const r = state.replay, many = !!r && r.grids.length > 1;
  return {
    live: r ? (many ? null : r.grids[0]) : state.live?.grid ?? null,
    kp: r ? r.kp : state.live?.kp ?? [],
    frames: many ? r!.grids : undefined,
  };
};
function fillCells() {
  if (!known()) { renderer!.setField(cells.fill(0)); return; }
  const f: Field = fieldAt(inputs(), state.t);
  if (f instanceof Grid) for (let i = 0; i < cells.length; i++) cells[i] = f.cells[i];
  else {
    for (let y = 0; y < 181; y++) {
      const lat = y - 90;
      if (Math.abs(lat) < 32) { cells.fill(0, y * 360, y * 360 + 360); continue; }
      for (let x = 0; x < 360; x++) cells[y * 360 + x] = f.at(lat, x);
    }
  }
  renderer!.setField(cells);
}
let limitTimer = 0;
/** The shown time or the data has changed. */
function changed() {
  cellsFor = NaN;
  clearTimeout(limitTimer);
  limitTimer = window.setTimeout(() => { if (known()) ask('limit', state.t); }, 120);
  wake();
}

let flight: { from: number; to: number; at: number; ms: number } | null = null;
function lift(toSky: boolean) {
  if (toSky && !state.place) return;
  state.sky = toSky;
  if (!toSky && state.place) { state.pose.lat = clamp(state.place.lat + (state.place.lat < 0 ? -1 : 1) * 4, -88, 88); state.pose.lon = state.place.lon; state.pose.far = 2.4; }
  const to = toSky ? 1 : 0;
  flight = { from: state.u, to, at: performance.now(), ms: calm ? 1 : 2600 * Math.abs(to - state.u) + 1 };
  spin = null;
  say();
  wake();
}

let awake = false;
const wake = () => { if (!awake) { awake = true; requestAnimationFrame(tick); } };
let spin: { x: number; y: number } | null = null; // inertia after a drag
let last = 0;
let drift = calm ? 0 : 1;

let age = 40; // seconds of movement
let late = 0, frames = 0;
/** Draw the aurora more coarsely on machines that cannot keep up. */
function pace(dt: number) {
  frames++;
  if (dt > 21) late++;
  if (frames < 45) return;
  if (late > 14 && renderer!.detail > 0.35) renderer!.detail *= 0.75;
  frames = late = 0;
}

function tick(time: number) {
  awake = false;
  if (!renderer) return;
  const dt = Math.min(50, time - (last || time));
  last = time;
  let more = false;
  if (flight) {
    const k = clamp((time - flight.at) / flight.ms, 0, 1);
    state.u = flight.from + (flight.to - flight.from) * (k * k * (3 - 2 * k));
    if (k >= 1) flight = null;
    more = true;
  }
  if (spin) {
    turn(spin.x * dt, spin.y * dt);
    const f = Math.exp(-dt / 260);
    spin.x *= f;
    spin.y *= f;
    if (Math.hypot(spin.x, spin.y) < 0.01) spin = null;
    more = true;
  }
  // Until someone takes hold, the globe turns slowly, as if seen from an orbit.
  if (!state.touched && !state.place && drift) { state.pose.lon -= dt * 0.0016; more = true; }
  if (Math.abs(shownEye - state.eye) > 0.002) { shownEye += (state.eye - shownEye) * (1 - Math.exp(-dt / 110)); more = true; } else shownEye = state.eye;
  // The sheets move slowly for as long as there is any light to move.
  if (!calm && known() && state.structure && renderer.power > 1) { age += dt / 1000; more = true; }
  if (state.sky && !flight) pace(dt);
  paint();
  if (more) wake(); else last = 0;
}

function paint() {
  const { w, h } = size, r = renderer!;
  if (cellsFor !== state.t) { fillCells(); cellsFor = state.t; }
  const strip = document.body.classList.contains('nights') ? $('strip').clientHeight + 18 : 0;
  const phone = w < 640, start = !state.place;
  const frame = {
    w, h,
    horizon: h - Math.max(strip + 48, h * 0.16),
    globeX: w / 2 + (phone ? 0 : Math.min(160, w * 0.09)),
    globeY: phone ? (h - strip) * 0.56 : (h - strip) * 0.5 + (strip ? 14 : 0),
    globeR: 0,
  };
  frame.globeR = (Math.min(phone ? w * 0.94 : w * 0.8, (h - strip) * (start ? 0.88 : 0.86)) / 2) * (2.6 / state.pose.far) ** 1.2;
  const v = (now2 = view(state.pose, state.place, state.u, frame));
  const l = lights(state.t), home = state.place;
  let sunAlt = -40, moonAlt = -40, moonDir = l.moon, cloud = 0;
  if (home) {
    const f = frameAt(home.lat, home.lon);
    moonDir = moonFrom(l, f.up);
    sunAlt = azEl(f, l.sun).el;
    moonAlt = azEl(f, moonDir).el;
    cloud = state.replay ? 0 : cloudAt(state.clouds, state.t) ?? 0;
  }
  const glowMoon = moonglow(moonAlt, l.phase), glowSky = skyglow(sunAlt, moonAlt, l.phase);
  const ground = state.u, slot = nearestSlot();
  const stars = starMatrix(state.t);
  r.draw({
    view: v, ground, sun: l.sun, moon: moonDir,
    sunFromMoon: norm(add(scale(l.sun, 149597870), l.moon, -l.moonKm)),
    stars, sunAlt, moonGlow: glowMoon, skyGlow: glowSky, cloud, eye: shownEye,
    moonNorth: stars.map((row) => row[1] * -0.39778 + row[2] * 0.91748) as V3,
    spill: slot ? slot.look.kR * (1 - cloud * 0.5) : 0,
    time: age, structure: state.structure ? 1 : 0,
  });
  const g = marks.getContext('2d')!;
  const dpr = marks.width / w;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawMarks(g, {
    view: v, ground, w, h, home, stars, limit: state.limit, s, floor: h - strip,
    avoid: ['place', 'headline', 'detail', 'tools'].map((id) => $(id).getBoundingClientRect()),
    starLight: clamp(1.3 - Math.log2(glowSky / 0.9) / 7, 0, 1) * (1 - cloud * 0.8),
    best: slot && slot.outcome !== 'none' && slot.outcome !== 'light' && slot.outcome !== 'overhead' && slot.look.el < 60 ? { az: slot.look.az, el: slot.look.el } : null,
  });
  if (strip) {
    strips.draw({
      nights: state.nights, answer: state.answer, t: state.t, now: clock(),
      names: state.nights.map((_, i) => nightName(i)),
      tags: state.nights.map((n) => (state.replay ? (state.replay.grids.length > 1 || Math.abs(state.t - state.replay.grids[0].validAt) < 2 * HOUR ? s.fromMap : s.fromKp) : n.slots.some((x) => x.live > 0.5) ? s.live : s.forecast)),
      label: state.follow && !state.replay ? s.now : `${hm(state.t)}${slot && slot.sun < -6 && !state.replay ? `, ${(slot.cloud ?? 0) > 0.8 && slot.look.margin >= 1 ? s.cloud : s.chance(outOfTen(slot.chance))}` : ''}`,
      hour: (t) => { const [a, b] = hm(t).split(':'); return { hour: b === '00' ? Number(a) : -1, text: a }; },
    });
  }
}
function nearestSlot() {
  for (const n of state.nights) {
    if (state.t < n.start - 60000 || state.t > n.end + 60000) continue;
    let best = n.slots[0];
    for (const x of n.slots) if (Math.abs(x.t - state.t) < Math.abs(best.t - state.t)) best = x;
    return best;
  }
  return null;
}

/** Drag by pixels: turn the globe, or look round the sky. */
function turn(dx: number, dy: number) {
  const p = state.pose;
  if (state.u > 0.5) {
    const deg = 180 / Math.PI / (now2!.scale * 0.5) * 0.5;
    p.az = (p.az - dx * deg * 2 + 360) % 360;
    p.pitch = clamp(p.pitch + dy * deg * 2, 0, 75);
  } else {
    const deg = (p.far / 2.6) * 0.24;
    p.lat = clamp(p.lat + dy * deg, -88, 88);
    p.lon -= (dx * deg) / Math.max(0.35, Math.cos((p.lat * Math.PI) / 180));
  }
}
function zoom(k: number) {
  const p = state.pose;
  if (flight) return;
  if (state.u > 0.5) {
    p.reach = clamp(p.reach * k, 24, 92);
    if (p.reach >= 92 && k > 1.02) { p.reach = 88; lift(false); }
  } else p.far = clamp(p.far * k, 0.9, 4.2);
  wake();
}

const held = new Map<number, { x: number; y: number }>();
let moved = 0, pinch = 0, trail: { x: number; y: number; t: number }[] = [];
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  held.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (held.size === 1) moved = 0;
  spin = null;
  trail = [];
  state.touched = true;
  $('nights').hidden = true;
});
canvas.addEventListener('pointermove', (e) => {
  const p = held.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  moved += Math.abs(dx) + Math.abs(dy);
  if (held.size === 2) {
    const [a, b] = [...held.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoom(pinch / d);
    pinch = d;
  } else if (!flight) {
    turn(dx, dy);
    trail.push({ x: dx, y: dy, t: e.timeStamp });
    trail = trail.filter((q) => e.timeStamp - q.t < 90);
  }
  wake();
});
const drop = (e: PointerEvent) => {
  if (!held.delete(e.pointerId)) return;
  pinch = 0;
  if (e.type === 'pointerup' && held.size === 0 && moved < 7 && !flight) return tap(e.clientX, e.clientY);
  if (held.size === 0 && trail.length > 1 && !calm) {
    const span = Math.max(16, e.timeStamp - trail[0].t);
    spin = { x: trail.reduce((a, q) => a + q.x, 0) / span, y: trail.reduce((a, q) => a + q.y, 0) / span };
    wake();
  }
};
canvas.addEventListener('pointerup', drop);
canvas.addEventListener('pointercancel', drop);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); state.touched = true; zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.0032)); }, { passive: false });
function tap(x: number, y: number) {
  if (document.activeElement === input) return input.blur();
  if (state.u > 0.5 || !now2) return;
  const p = groundAt(now2, x, y);
  if (p) void goPoint(p.lat, p.lon);
}

// ---------- controls

const strips = new Strip($<HTMLCanvasElement>('strip'));
function setTime(t: number) {
  const now = clock();
  state.follow = !state.replay && Math.abs(t - now) < 8 * MIN;
  state.t = state.follow ? now : t;
  say();
  changed();
}
strips.onScrub = setTime;
$('strip').addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -15, ArrowRight: 15, PageUp: -60, PageDown: 60 }[e.key];
  if (d) {
    e.preventDefault();
    const all = state.nights;
    let t = state.t + d * MIN;
    const k = all.findIndex((n) => state.t <= n.end + MIN);
    if (k >= 0 && t > all[k].end) t = all[k + 1] ? Math.max(t, all[k + 1].start) : all[k].end;
    if (k >= 0 && t < all[k].start) t = all[k - 1] ? all[k - 1].end : all[k].start;
    setTime(t);
  } else if (e.key === 'Home') setTime(clock());
});
$('strip').setAttribute('aria-label', s.forecast);

$('eye').textContent = s.eye;
$('eye').title = s.eyeTip;
$('camera').textContent = s.camera;
$('camera').title = s.cameraTip;
function sight(eye: number) {
  state.eye = eye;
  $('eye').setAttribute('aria-checked', String(eye === 1));
  $('camera').setAttribute('aria-checked', String(eye === 0));
  wake();
}
$('eye').addEventListener('click', () => sight(1));
$('camera').addEventListener('click', () => sight(0));
$('flip').addEventListener('click', () => lift(!state.sky));

const info = $<HTMLDialogElement>('info');
$('about').title = s.info;
$('about').setAttribute('aria-label', s.info);
$('shut').setAttribute('aria-label', s.close);
$('about').addEventListener('click', () => {
  const L = state.live, g = L?.grid;
  const notes = !known() ? [s.down.detail] : [L && !g ? s.noGrid : '', L && !L.kp.length ? s.noKp : '', state.cloudsFailed ? s.noCloud : ''].filter(Boolean);
  $('infotext').innerHTML = infoHtml({
    sv: s.code === 'sv', now: Date.now(), made: g?.madeFrom ?? null, valid: g?.validAt ?? null,
    kpTo: L?.kp.length ? L.kp[L.kp.length - 1].t + 3 * HOUR : null,
    cloudFrom: state.clouds[0]?.t ?? null, cloudTo: state.clouds[state.clouds.length - 1]?.t ?? null,
    speed: L?.speed ?? null, bz: L?.bz ?? null, replay: !!state.replay, notes, structure: state.structure,
  });
  $('average').addEventListener('click', () => {
    state.structure = !state.structure;
    $('average').setAttribute('aria-checked', String(!state.structure));
    wake();
  });
  info.showModal();
});
$('shut').addEventListener('click', () => info.close());
info.addEventListener('click', (e) => { if (e.target === info) info.close(); });

let replays: ReplayInfo[] = [];
const menu = $('nights');
$('past').title = s.replays;
$('past').setAttribute('aria-label', s.replays);
$('past').addEventListener('click', () => {
  menu.replaceChildren(...replays.map((r) => item(s.replayName(longDate(Date.parse(r.date + 'T18:00Z')), r.kp), () => void replay(r.id))),
    ...(state.replay ? [item(s.backToLive, () => void replay(null))] : []));
  menu.hidden = !menu.hidden;
  $('past').setAttribute('aria-expanded', String(!menu.hidden));
});
function item(text: string, act: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.role = 'menuitem';
  b.textContent = text;
  b.addEventListener('click', () => { menu.hidden = true; $('past').setAttribute('aria-expanded', 'false'); act(); });
  return b;
}
async function replay(id: string | null) {
  if (id) {
    const r = await loadReplay(id).catch(() => null);
    if (!r) return state.live ? undefined : void refresh();
    state.replay = { ...r, grids: r.frames.map((f) => new Grid(f.cells, f.t, f.made)) };
  } else state.replay = null;
  state.follow = !id;
  state.t = clock();
  state.nights = [];
  state.told = false;
  state.answer = null;
  say();
  changed();
  if (!id && !state.live) return void refresh();
  if (state.place) { jump = true; ask('outlook', clock()); }
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !info.open && document.activeElement !== input) { if (!menu.hidden) menu.hidden = true; else if (state.sky) lift(false); }
});

// ---------- start

function resize() {
  size = { w: innerWidth, h: innerHeight };
  const dpr = Math.min(devicePixelRatio || 1, 2), soft = size.w < 640 ? Math.min(dpr, 1.75) : dpr;
  renderer?.resize(size.w, size.h, soft);
  marks.width = Math.round(size.w * dpr);
  marks.height = Math.round(size.h * dpr);
  wake();
}
addEventListener('resize', resize);

async function refresh() {
  const got = await loadLive();
  // Keep the last good answer for anything that failed this time.
  const old = state.live;
  state.live = { ...got, grid: got.grid ?? old?.grid ?? null, kp: got.kp.length ? got.kp : old?.kp ?? [] };
  if (state.replay) return;
  if (state.follow) state.t = Date.now();
  if (state.place && known()) ask('outlook', clock());
  else if (state.place) lift(true);
  say();
  changed();
}

/** The day side faces away and midnight faces us, tilted so that the pole shows. */
function firstPose() {
  const sun = lights(state.t).sun, midnight = (Math.atan2(sun[1], sun[0]) * 180) / Math.PI + 180;
  state.pose.lon = midnight + 18;
  state.pose.lat = 63;
}

async function start() {
  sight(1);
  firstPose();
  say();
  try { renderer = new Renderer(canvas); } catch (e) {
    $('detail').textContent = (e as Error).message;
    return;
  }
  resize();
  let saved: Place | null = null;
  const number = (x: string) => (x.trim() ? Number(x) : NaN);
  const at = params.get('at')?.split(',').map(number) ?? document.documentElement.dataset.at?.split(',').map(Number);
  const name = params.get('name') ?? document.documentElement.dataset.name;
  if (!at) try { saved = JSON.parse(localStorage.getItem('place') ?? 'null'); } catch { /* ignore */ }
  void document.fonts.load('500 13px "Schibsted Grotesk Variable"').then(wake);
  const assets = loadAssets().then((a) => { renderer!.load(a); wake(); });
  const list2 = loadReplays().then((r) => { replays = r; }).catch(() => {});
  const wanted = params.get('replay');
  if (wanted) await list2;
  if (wanted && replays.some((r) => r.id === wanted)) await replay(wanted); else await refresh();
  await assets;
  if (at && at.length === 2 && Math.abs(at[0]) <= 90 && Math.abs(at[1]) <= 180) void goPoint(at[0], at[1], name, !params.has('at'));
  else if (saved && typeof saved.name === 'string' && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) void go(saved);
  setInterval(() => { if (!document.hidden) void refresh(); }, 5 * MIN);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (state.live?.at ?? 0) > 5 * MIN) void refresh(); });
}
void start();
// A handle for tests/smoke.mjs.
if (import.meta.env.DEV || params.has('probe')) Object.assign(window, { app: { state, wake, lift, setTime, sight, zoom, turn, get renderer() { return renderer; }, view: () => now2, field: () => fieldAt(inputs(), state.t) } });
