import '@fontsource-variable/schibsted-grotesk';
import './style.css';
import { config } from './config.ts';
import { base, loadAssets, loadLive, loadReplay, loadReplays, metNorway, type Live, type Replay, type ReplayInfo } from './data.ts';
import { azEl, clamp, frameAt, norm, add, scale, type V3 } from './core/geo.ts';
import { lights, moonFrom, starMatrix } from './core/ephemeris.ts';
import { LIMITS, cloudAt, kpMeasuredTo, type CloudStep } from './core/feeds.ts';
import { Grid, type Field } from './core/ovation.ts';
import { HIDES, HOUR, MIN, byEye, covers, fieldAt, liveShare, mapShare, nextDark, nothingToSee, pastNight, type Answer, type Night } from './core/outlook.ts';
import { moonglow, showing, skyglow } from './core/sky.ts';
import { groundAt, projectGround, view, type Pose, type View } from './view/camera.ts';
import { Renderer } from './view/renderer.ts';
import { drawMarks } from './ui/overlay.ts';
import { Strip } from './ui/strip.ts';
import { find, isCalled, loadPlaces, nearest, type Place } from './ui/search.ts';
import { infoHtml } from './ui/info.ts';
import { evening, localeOf, minute, quarter, word, type Clock } from './ui/nights.ts';
import { pick, type Said } from './ui/strings.ts';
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
  waiting: false, // nothing has come from NOAA for a while
  notice: '', // something to say once, such as a refused location
  answer: null as Answer | null,
  storm: null as { place: Place; id: string; at: number; seen: boolean } | null, // the past night on offer, if it could be seen from here
  limit: [] as [number, number][][],
  eye: 1,
  pose: { lat: 66, lon: 10, far: 2.6, az: 0, pitch: 0, reach: 60 } as Pose,
  touched: false,
  structure: config.structure,
};
/** Is there anything that speaks for the present? */
const known = () => !!state.replay || (!!state.live && covers({ live: state.live.grid, kp: state.live.kp }, Date.now()));
const clock = () => (state.replay ? state.replay.grids[0].validAt : Date.now());

// ---------- words

const locale = localeOf(s, Intl.DateTimeFormat().resolvedOptions().locale);
const zone = () => state.place?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
const formats = new Map<string, Intl.DateTimeFormat>();
const fmt = (o: Intl.DateTimeFormatOptions) => {
  const all = { timeZone: zone(), ...o }, key = JSON.stringify(all);
  let f = formats.get(key);
  if (!f) {
    try { f = new Intl.DateTimeFormat(locale, all); } catch { f = new Intl.DateTimeFormat(locale, { ...all, timeZone: 'UTC' }); }
    formats.set(key, f);
  }
  return f;
};
const twelve = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hour12;
const hhmm = (t: number) => fmt(twelve ? { hour: 'numeric', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
const hm = (t: number) => hhmm(quarter(t));
/** The hour at the place, 0 to 23, whatever clock the reader uses. */
const hourAt = (t: number) => Number(fmt({ hour: '2-digit', hourCycle: 'h23' }).format(t).slice(0, 2));
const longDate = (t: number) => fmt({ day: 'numeric', month: 'long', year: 'numeric' }).format(t);
const cap = (x: string) => x[0].toUpperCase() + x.slice(1);
/**
 * A past night goes by the date on which it began at the place, wherever the page
 * names it. With no place chosen it goes by the date of its map in UTC.
 */
let began = { place: null as Place | null, at: 0, t: 0 };
function pastDate(at: number, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  const p = state.place;
  if (!p) return fmt({ ...o, timeZone: 'UTC' }).format(at);
  if (began.place !== p || began.at !== at) began = { place: p, at, t: pastNight(p.lat, p.lon, at).start };
  return fmt(o).format(began.t);
}
const place: Clock = (t) => ({ hour: hourAt(t), date: longDate(t) });
const nightWord = (i: number) => (state.nights[i] ? word(state.nights[i], clock(), place) : 'day');
/** A night by the day of its evening. */
function dayName(i: number): string {
  const n = state.nights[i];
  if (!n) return '';
  const day = fmt({ weekday: 'long' }).format(evening(n));
  return s.code === 'sv' ? `${cap(day)} kväll` : `${day} night`;
}
/** What stands over a night on the strip. */
function nightName(i: number): string {
  const n = state.nights[i], w = nightWord(i);
  if (!n) return '';
  if (state.replay) return pastDate(state.replay.grids[0].validAt);
  if (w === 'day') return dayName(i);
  if (w === 'morning') return s.morning;
  if (n.start > clock()) return s.evening;
  const h = place(clock()).hour;
  return h >= 12 && h < 22 ? s.evening : s.tonight;
}
function shortName(i: number): string {
  const n = state.nights[i], w = nightWord(i);
  if (state.replay) return pastDate(state.replay.grids[0].validAt, { day: 'numeric', month: 'short' });
  return w === 'morning' ? s.dawn : w === 'tonight' ? s.tonight : cap(fmt({ weekday: 'short' }).format(evening(n)));
}

/** The stamp of a file, and a moment that is forecast. */
const stamped = (t: number): [string, string] => [longDate(t), hhmm(minute(t))];
const foreseen = (t: number): [string, string] => [longDate(quarter(t)), hm(t)];
/** With no data that speaks for now: is NOAA silent, or is what it sends old? */
function down(): Said {
  const L = state.live, newest = Math.max(L?.grid?.validAt ?? 0, kpMeasuredTo(L?.kp ?? []) ?? 0);
  return newest ? s.stale(...stamped(newest)) : s.down;
}
/** What is missing or older than its limit, in the order it matters. Several old ones share a sentence. */
function gaps(): string[] {
  const L = state.live, now = Date.now(), out: string[] = [], old: [string, number, string][] = [];
  if (!L || state.replay) return out;
  const to = kpMeasuredTo(L.kp);
  if (!L.kp.length) out.push(s.noKp);
  else {
    if (!L.grid) out.push(s.noGrid);
    else if (Math.abs(now - L.grid.validAt) > LIMITS.map) old.push([s.oldNames.map, L.grid.validAt, s.oldGrid(...stamped(L.grid.validAt))]);
    if (to !== null && now - to > LIMITS.kp) old.push([s.oldNames.kp, to, s.oldKp(...stamped(to))]);
  }
  const cloud = state.clouds[0]?.t;
  if (state.place && state.cloudsFailed && cloud === undefined) out.push(s.noCloud);
  else if (cloud !== undefined && now - cloud > LIMITS.cloud) old.push([s.oldNames.cloud, cloud, s.oldCloud(...stamped(cloud))]);
  if (old.length === 1) out.push(old[0][2]);
  else if (old.length) out.push(s.old(old.map(([name, t]) => `${name} ${s.since(...stamped(t))}`), old[0][0] === s.oldNames.map));
  return out;
}

function say() {
  const a = state.answer, on = !!state.place;
  document.body.classList.toggle('start', !on && !state.replay);
  document.body.classList.toggle('nights', on && known() && state.nights.length > 0 && state.nights[0].slots.length > 1);
  let said: Said = { headline: '', detail: '' };
  if (state.waiting && !state.live && !state.replay) said = { ...s.waiting };
  else if (state.live && !known()) said = { ...down() };
  else if (on && a) {
    said = s.answer(a, { time: hm, hour: (t) => hourAt(quarter(t)), night: dayName, word: nightWord, past: !!state.replay, south: state.place!.lat < 0 });
    if (a.outcome === 'light' && !state.replay) {
      const d = nextDark(state.place!.lat, state.place!.lon, state.t);
      if (d) said.detail = s.darkFrom(fmt({ day: 'numeric', month: 'long' }).format(d));
    } else {
      // "If the sky stays clear" has said it already.
      const bound = a.cloud === null && (byEye(a) || a.outcome === 'camera' || a.outcome === 'faint');
      said.detail = [said.detail, ...gaps().filter((x) => !bound || x !== s.noCloud)].filter(Boolean).join(' ');
    }
  } else if (on && state.told) said = { ...s.daylight };
  else if (!on) said.detail = gaps().join(' ');
  if (state.notice) said.detail = [state.notice, said.detail].filter(Boolean).join(' ');
  if ($('headline').textContent !== said.headline) $('headline').textContent = said.headline;
  $('detail').textContent = said.detail;
  offer();
  $('more').hidden = !home.at || !on || `${state.place!.lat},${state.place!.lon}` !== home.at || !!state.replay;
  $('facts').hidden = $('more').hidden;
  const flip = $('flip');
  flip.hidden = !on;
  canvas.setAttribute('aria-label', state.sky ? s.sky : s.globe);
  flip.title = state.sky ? s.toGlobe : s.toSky;
  flip.setAttribute('aria-label', flip.title);
  flip.innerHTML = state.sky
    ? '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M3 10h14M10 3c4.6 4.4 4.6 9.600 0 14M10 3c-4.600 4.400-4.600 9.600 0 14"/></svg>'
    : '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.500 14.500h15M4.500 14.500a5.500 5.500 0 0 1 11 0M10 5V3M4.700 7 3.400 5.700M15.300 7l1.300-1.300"/></svg>';
  $('sight').hidden = !(on && state.sky);
  const link = on ? config.tours[state.place!.cc] : '';
  $<HTMLAnchorElement>('tour').hidden = !link;
  if (link) { $<HTMLAnchorElement>('tour').href = link; $('tour').textContent = s.tours(regions.of(state.place!.cc) ?? '', state.place!.cc, state.place!.lat < 0); }
  // The globe always says which moment it shows, with the date, and where that comes from.
  const L = state.live, t = state.t, nearest = (g: Grid[], at: number) => g.reduce((a, x) => (Math.abs(x.validAt - at) < Math.abs(a.validAt - at) ? x : a));
  const stamp = document.body.classList.contains('nights') || !known() ? ''
    : state.replay ? s.replayTime(...stamped(nearest(state.replay.grids, t).validAt))
      : L?.grid && liveShare(t, L.grid.validAt) > 0.5 ? s.mapTime(...stamped(L.grid.validAt)) : s.modelTime(...foreseen(t));
  $('stamp').textContent = stamp;
  sayTime();
  if (document.activeElement !== input) input.value = state.place?.name ?? '';
}

// ---------- worker

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let asked = { outlook: 0, limit: 0, storm: 0 }, serial = 0, jump = false;
function ask(kind: Ask['kind'], now: number) {
  const past = kind === 'storm' ? stormNight : state.replay, inp = inputs(past);
  const plain = (x: Grid) => ({ cells: x.cells, validAt: x.validAt, madeFrom: x.madeFrom });
  const msg: Ask = {
    id: ++serial, kind, now,
    live: inp.live ? plain(inp.live) : null,
    frames: (inp.frames ?? []).map(plain),
    kp: inp.kp,
    past: !!past && !inp.frames,
    clouds: past ? [] : state.clouds,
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
  } else if (r.kind === 'storm') {
    if (state.storm && r.answer && byEye(r.answer)) state.storm.seen = true;
    say();
  } else {
    state.nights = r.nights;
    state.told = true;
    state.answer = r.answer;
    if (jump && r.answer) {
      jump = false;
      state.follow = (r.answer.now || r.answer.rest !== null) && !state.replay;
      // A past night opens at the moment of its real map, if that was in the dark.
      // Of several maps, at the one that was brightest from here.
      const g = state.replay?.grids ?? [], seen = r.nights[0]?.slots.filter((x) => g.length && x.t > g[0].validAt - 8 * MIN && x.t < g[g.length - 1].validAt + 8 * MIN && x.sun < -8 && x.look.margin >= 1) ?? [];
      const best = seen.length ? seen.reduce((a, x) => (x.look.margin > a.look.margin ? x : a)).t : r.answer.at;
      state.t = state.follow || (seen.length && g.length === 1) ? clock() : best;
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

const regions = new Intl.DisplayNames([locale], { type: 'region' });

const input = $<HTMLInputElement>('place'), list = $('found');
let options: Place[] = [], chosen = -1;
input.placeholder = s.where;
input.setAttribute('aria-label', s.where);

/** Goes up each time a place is chosen, so that a slow answer to an earlier choice is dropped. */
let choice = 0;
async function go(p: Place | null, quiet = false) {
  choice++;
  state.place = p;
  state.notice = '';
  state.clouds = [];
  state.cloudsFailed = false;
  state.nights = [];
  state.told = false;
  state.answer = null;
  asked.outlook = 0;
  jump = !!p;
  if (!state.replay) { state.follow = true; state.t = Date.now(); }
  input.value = p?.name ?? '';
  closeList();
  input.blur();
  if (p && !quiet) remember(p);
  say();
  if (!p) { lift(false); state.pose.far = 2.6; return changed(); }
  if (known()) ask('outlook', clock());
  else if (state.live) lift(true);
  changed();
  // The camera swings over the place while the weather loads.
  await weather();
}
/** Fetch cloud, and again whenever the page looks for news. The last good forecast stays while the service is silent. */
async function weather() {
  const p = state.place;
  if (!p) return;
  try {
    const c = await metNorway.clouds(p.lat, p.lon);
    if (state.place !== p) return;
    state.cloudsFailed = false;
    if (c === state.clouds) return;
    state.clouds = c;
  } catch {
    if (state.place !== p) return;
    state.cloudsFailed = true;
  }
  if (known()) ask('outlook', clock()); else say();
}
function remember(p: Place) {
  const q = new URLSearchParams(location.search), before = location.href;
  q.set('at', `${p.lat},${p.lon}`);
  q.set('name', p.name);
  // A page in one language stays in it once the address changes.
  const lang = document.documentElement.dataset.lang;
  if (lang && !q.has('lang')) q.set('lang', lang);
  const next = `${base}?${q.toString().replace(/%2C/g, ',')}`;
  if (next !== before) history.pushState(null, '', next);
  try { localStorage.setItem('place', JSON.stringify(p)); } catch { /* storage may be closed */ }
}
async function goPoint(lat: number, lon: number, name?: string | null, quiet = false) {
  const mine = ++choice;
  lat = Math.round(lat * 100) / 100;
  lon = Math.round(lon * 100) / 100;
  let p: Place = { name: name || label(lat, lon), cc: '', lat, lon, tz: seaZone(lon) };
  try {
    const n = await nearest(lat, lon);
    if (n.km < 400) p = { ...p, cc: n.place.cc, tz: n.place.tz };
    if (!name && n.km < 60) p.name = n.km < 8 ? n.place.name : s.near(n.place.name);
  } catch { /* the coordinates will do */ }
  if (mine === choice) await go(p, quiet);
}
/** The place in the address, on this page or after going back to it. */
async function goAddress(): Promise<boolean> {
  const q = new URLSearchParams(location.search), root = document.documentElement.dataset, mine = ++choice;
  const at = (q.get('at') ?? root.at)?.split(',').map((x) => (x.trim() ? Number(x) : NaN));
  if (!at || at.length !== 2 || !(Math.abs(at[0]) <= 90) || !(Math.abs(at[1]) <= 180)) return false;
  // Anyone can write a link: a name counts only if the place list has it there.
  let name = q.has('at') ? q.get('name') : root.name;
  if (q.has('at') && name && !(await isCalled(name, at[0], at[1]).catch(() => false))) name = null;
  if (mine === choice) await goPoint(at[0], at[1], name, true);
  return true;
}
addEventListener('popstate', () => { void goAddress().then((found) => { if (!found) void go(null); }); });
const label = (lat: number, lon: number) => {
  const v = (x: number) => Math.abs(x).toFixed(1).replace('.', s.code === 'sv' ? ',' : '.') + '°';
  return `${v(lat)} ${lat < 0 ? s.compass[4] : s.compass[0]}, ${v(lon)} ${lon < 0 ? s.compass[6] : s.compass[2]}`;
};
const seaZone = (lon: number) => { const h = Math.round(lon / 15); return h ? `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}` : 'Etc/GMT'; };

function closeList() { list.hidden = true; options = []; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); chosen = -1; }
function showList() {
  list.replaceChildren(...options.map((p, i) => {
    const li = document.createElement('li'), where = document.createElement('span');
    li.id = `option${i}`;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === chosen));
    where.textContent = [p.region, regions.of(p.cc) ?? p.cc].filter(Boolean).join(', ');
    li.append(p.name, where);
    li.addEventListener('pointerdown', (e) => { e.preventDefault(); void go(p); });
    return li;
  }));
  list.hidden = !options.length;
  input.setAttribute('aria-expanded', String(!!options.length));
  if (chosen >= 0) input.setAttribute('aria-activedescendant', `option${chosen}`); else input.removeAttribute('aria-activedescendant');
}
/** One line in place of the list. */
function nothing(text: string) {
  const li = document.createElement('li');
  li.className = 'none';
  li.setAttribute('role', 'status');
  li.textContent = text;
  list.replaceChildren(li);
  list.hidden = false;
}
input.addEventListener('focus', () => { input.select(); void loadPlaces().catch(() => {}); });
input.addEventListener('input', async () => {
  const text = input.value;
  let none = s.noPlace;
  const got = await find(text).catch(() => { none = s.noPlaces; return []; });
  if (text !== input.value || document.activeElement !== input) return;
  options = got;
  chosen = got.length ? 0 : -1;
  showList();
  if (!got.length && text.trim()) nothing(none);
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
  const text = input.value;
  let none = s.noPlace;
  const p = options[Math.max(0, chosen)] ?? (await find(text).catch(() => { none = s.noPlaces; return []; }))[0];
  if (p) void go(p); else if (text.trim()) nothing(none);
});
$('locate').title = s.locate;
$('locate').setAttribute('aria-label', s.locate);
$('locate').addEventListener('click', () => {
  const b = $('locate'), mine = choice, fail = () => { b.classList.remove('busy'); if (mine === choice) { state.notice = s.noLocation; say(); } };
  if (!navigator.geolocation) return fail();
  b.classList.add('busy');
  navigator.geolocation.getCurrentPosition((p) => { b.classList.remove('busy'); if (mine === choice) void goPoint(p.coords.latitude, p.coords.longitude); }, fail, { timeout: 15000, maximumAge: 600000 });
});

// ---------- the scene

const canvas = $<HTMLCanvasElement>('scene'), marks = $<HTMLCanvasElement>('marks');
let renderer: Renderer | null = null;
let now2: View | null = null; // the view last drawn
let size = { w: 1, h: 1 };
const cells = new Float32Array(360 * 181);
let cellsFor = NaN, shownEye = 1;

/** A past night with one grid is told like a live one: that grid, then the measured Kp. */
const inputs = (r = state.replay) => {
  const many = !!r && r.grids.length > 1;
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

/** Is there aurora in the sky at the moment shown? */
function lit(): boolean {
  const slot = nearestSlot();
  return !!slot && slot.look.kR > 0.3 && slot.sky < 600;
}
/** Is there aurora in the picture that a person could see move? */
function moving(): boolean {
  if (!known() || info.open || document.hidden) return false;
  if (state.u <= 0.42) return renderer!.power > 1 && !!now2 && ovalInView(now2);
  return lit();
}
/** Is any lit part of either oval on this side of the globe? */
function ovalInView(v: View): boolean {
  for (let lat = -80; lat <= 80; lat += 4) {
    if (Math.abs(lat) < 48) continue;
    for (let lon = 0; lon < 360; lon += 12) if (cells[(lat + 90) * 360 + lon] > 5) { const p = projectGround(v, lat, lon); if (p && p.facing > 0.12) return true; }
  }
  return false;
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
  // The sheets move slowly, for as long as there is light in view to move.
  if (!calm && state.structure && moving()) { age += dt / 1000; more = true; }
  if (state.sky && !flight) pace(dt);
  paint();
  if (more) wake(); else last = 0;
}

function paint() {
  const { w, h } = size, r = renderer!;
  if (cellsFor !== state.t) { fillCells(); cellsFor = state.t; }
  const strip = document.body.classList.contains('nights') ? $('strip').clientHeight + 18 : 0;
  const near = nearestSlot();
  $('drawn').hidden = !(state.sky && state.u > 0.9 && state.structure && lit() && (near!.look.margin > 0.7 || (!state.eye && near!.look.kR > 1)));
  // In the smallest windows the words may need the room of that label. The panel says the same.
  const top = $('drawn').getBoundingClientRect().top, low = Math.max($('detail').getBoundingClientRect().bottom, $('storm').getBoundingClientRect().bottom);
  $('drawn').style.visibility = top && top < low ? 'hidden' : '';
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
    shows: shown(), spill: slot ? slot.look.kR * (1 - cloud * 0.5) : 0,
    text: ['say', 'tools', 'drawn'].flatMap((id) => { const b = id === 'drawn' ? $(id).getBoundingClientRect() : box(id); return [b.left - 4, b.top - 4, b.right + 4, b.bottom + 4]; }),
    time: age, structure: state.structure ? 1 : 0,
  });
  const g = marks.getContext('2d')!;
  const dpr = marks.width / w;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawMarks(g, {
    view: v, ground, w, h, home, stars, limit: state.limit, s, floor: h - strip,
    avoid: ['place', 'headline', 'detail', 'storm', 'tools', 'drawn'].map((id) => $(id).getBoundingClientRect()),
    starLight: clamp(1.3 - Math.log2(glowSky / 0.9) / 7, 0, 1) * (1 - cloud * 0.8),
    best: slot && slot.outcome !== 'none' && slot.outcome !== 'light' && slot.outcome !== 'inside' && slot.outcome !== 'overhead' && slot.look.el < 60 ? { az: slot.look.az, el: slot.look.el } : null,
  });
  if (strip) {
    strips.draw({
      nights: state.nights, past: !!state.replay, answer: state.answer, t: state.t, now: clock(),
      names: state.nights.map((_, i) => nightName(i)),
      short: state.nights.map((_, i) => shortName(i)),
      tags: state.nights.map((n) => (state.replay ? (mapShare(inputs(), state.t) >= 1 ? s.fromMap : s.fromKp)
        : n.slots.some((x) => x.outcome !== 'unknown' && x.sun < -6) ? s.forecast : s.noForecast)),
      label: playhead(slot),
      hour: (t) => ({ hour: hourAt(t + 60000) === hourAt(t - 60000) ? -1 : hourAt(t), text: twelve ? fmt({ hour: 'numeric' }).format(t) : hhmm(t).slice(0, 2) }),
    });
  }
}
/** Where the words are: as wide as the widest of them, not as wide as their column. */
function box(id: string) {
  const all = [...$(id).querySelectorAll('input, h2, p, a, button')].map((x) => x.getBoundingClientRect()).filter((r) => r.width);
  return { left: Math.min(...all.map((r) => r.left)), top: Math.min(...all.map((r) => r.top)), right: Math.max(...all.map((r) => r.right)), bottom: Math.max(...all.map((r) => r.bottom)) };
}
/** The time, and in a word what that moment offers. */
function playhead(slot: ReturnType<typeof nearestSlot>): string {
  if (state.follow && !state.replay) return s.now;
  const time = hm(state.t);
  if (!slot || state.replay || slot.sun >= -6 || slot.outcome === 'none' || slot.outcome === 'light' || slot.outcome === 'inside') return time;
  if (slot.outcome === 'unknown') return `${time}, ${s.noForecast}`;
  if ((slot.cloud ?? 0) > HIDES) return `${time}, ${s.cloud}`;
  if (!byEye(slot)) return `${time}, ${slot.outcome === 'faint' ? s.faintly : s.cameraOnly}`;
  return `${time}, ${s.chance(slot.chance)}${slot.cloud === null ? ` ${s.ifClear}` : ''}`;
}
/** How far the light in the sky is from what the eye needs: 0 far below, 1 when it can be seen. Eased between slots. */
function shown(): number {
  for (const { slots } of state.nights) {
    const i = slots.findIndex((x) => x.t >= state.t);
    if (i < 0 || (i === 0 && slots[0].t > state.t + 60000)) continue;
    const b = slots[i], a = slots[Math.max(0, i - 1)], f = b.t > a.t ? (state.t - a.t) / (b.t - a.t) : 1;
    return showing(a.look.margin * (1 - f) + b.look.margin * f);
  }
  return 1;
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
  if (!menu.hidden) showMenu(false);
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
/** The strip as a slider, for those who hear the page. */
function sayTime() {
  const all = state.nights, el = $('strip');
  if (!all.length) return;
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', String(Math.round((all[all.length - 1].end - all[0].start) / MIN)));
  el.setAttribute('aria-valuenow', String(Math.round((state.t - all[0].start) / MIN)));
  const i = all.findIndex((n) => state.t <= n.end + MIN);
  el.setAttribute('aria-valuetext', `${i >= 0 ? nightName(i) : ''} ${playhead(nearestSlot())}`.trim());
}

$('eye').textContent = s.eye;
$('eye').title = s.eyeTip;
$('camera').textContent = s.camera;
$('camera').title = s.cameraTip;
function sight(eye: number) {
  state.eye = eye;
  $('eye').setAttribute('aria-checked', String(eye === 1));
  $('camera').setAttribute('aria-checked', String(eye === 0));
  $('eye').tabIndex = eye === 1 ? 0 : -1;
  $('camera').tabIndex = eye === 0 ? 0 : -1;
  wake();
}
$('sight').setAttribute('aria-label', s.sight);
$('sight').addEventListener('keydown', (e) => {
  if (!e.key.startsWith('Arrow')) return;
  e.preventDefault();
  sight(1 - state.eye);
  $(state.eye ? 'eye' : 'camera').focus();
});
// The sky and the globe turn with the arrow keys too.
canvas.addEventListener('keydown', (e) => {
  const step = state.u > 0.5 ? 60 : 30, d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
  if (d) turn(d[0], d[1]); else if (e.key === '+' || e.key === '=') zoom(0.85); else if (e.key === '-') zoom(1.17); else return;
  e.preventDefault();
  state.touched = true;
  wake();
});
$('eye').addEventListener('click', () => sight(1));
$('camera').addEventListener('click', () => sight(0));
$('flip').addEventListener('click', () => lift(!state.sky));

const info = $<HTMLDialogElement>('info');
$('about').title = s.info;
$('about').setAttribute('aria-label', s.info);
$('shut').setAttribute('aria-label', s.close);
function openInfo(at?: string) {
  const L = state.live, g = L?.grid;
  $('infotext').innerHTML = infoHtml({
    sv: s.code === 'sv', south: (state.place?.lat ?? 0) < 0, now: Date.now(), made: g?.madeFrom ?? null, valid: g?.validAt ?? null,
    kpTo: L?.kp.length ? L.kp[L.kp.length - 1].t + 3 * HOUR : null,
    cloudFrom: state.clouds[0]?.t ?? null, cloudTo: state.clouds[state.clouds.length - 1]?.t ?? null,
    speed: L?.speed ?? null, bz: L?.bz ?? null, replay: !!state.replay, structure: state.structure,
    notes: known() ? gaps() : [Object.values(down()).join(' ')], date: (t) => stamped(t).join(', '),
  });
  $('average').addEventListener('click', () => {
    state.structure = !state.structure;
    $('average').setAttribute('aria-checked', String(!state.structure));
    wake();
  });
  info.showModal();
  info.scrollTop = 0;
  if (at) $(at).scrollIntoView({ block: 'center' });
}
$('about').addEventListener('click', () => openInfo());
// A page of its own for one place holds a text about it, first in the panel.
const home = document.documentElement.dataset;
$('more').textContent = s.more(document.querySelector('#facts h2')?.textContent ?? ' ');
$('more').addEventListener('click', () => openInfo());
$('drawn').textContent = s.drawnShort;
$('drawn').addEventListener('click', () => openInfo('curtains'));
info.addEventListener('close', wake);
$('shut').addEventListener('click', () => info.close());
info.addEventListener('click', (e) => { if (e.target === info) info.close(); });

let replays: ReplayInfo[] = [];
const menu = $('nights');
$('past').title = s.replays;
$('past').setAttribute('aria-label', s.replays);
$('past').addEventListener('click', () => {
  menu.replaceChildren(...replays.map((r) => item(s.replayName(pastDate(r.at), r.kp.toLocaleString(locale)), () => void replay(r.id))),
    ...(state.replay ? [item(s.backToLive, () => void replay(null))] : []));
  showMenu(!!menu.hidden);
  menu.querySelector('button')?.focus();
});
function showMenu(on: boolean) {
  const inside = menu.contains(document.activeElement);
  menu.hidden = !on;
  $('past').setAttribute('aria-expanded', String(on));
  if (!on && inside) $('past').focus();
}
menu.addEventListener('keydown', (e) => {
  const all = [...menu.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
});
function item(text: string, act: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.role = 'menuitem';
  b.textContent = text;
  b.addEventListener('click', () => { showMenu(false); act(); });
  return b;
}

// When tonight has nothing to show, the strongest past night is offered in words under the answer.
type Past = NonNullable<typeof state.replay>;
let stormNight: Past | null = null;
const open = async (id: string): Promise<Past | null> => {
  const r = await loadReplay(id).catch(() => null);
  return r && { ...r, grids: r.frames.map((f) => new Grid(f.cells, f.t, f.made)) };
};
/**
 * Shows the line, or first finds out whether that night could be seen from here.
 * While a past night is on show, the way back stands in its place.
 */
function offer() {
  const p = state.place, a = state.answer, link = $<HTMLAnchorElement>('storm');
  if (state.replay) {
    link.hidden = false;
    link.href = `${base}?${new URLSearchParams({ ...(p && { at: `${p.lat},${p.lon}`, name: p.name }), lang: s.code })}`;
    link.textContent = s.backToLive;
    return;
  }
  const wanted = !!p && !!a && known() && nothingToSee(a);
  if (wanted && state.storm?.place !== p && replays.length) void look(p);
  const st = state.storm, on = wanted && st?.place === p && st.seen;
  link.hidden = !on;
  if (!on) return;
  const q = new URLSearchParams({ at: `${p.lat},${p.lon}`, name: p.name, lang: s.code, replay: st.id });
  link.href = `${base}?${q}`;
  link.textContent = s.storm(pastDate(st.at), p.lat < 0);
}
async function look(p: Place) {
  const { id, at } = replays.reduce((x, r) => (r.kp > x.kp ? r : x));
  state.storm = { place: p, id, at, seen: false };
  if (stormNight?.id !== id) stormNight = await open(id);
  if (stormNight && state.place === p) ask('storm', stormNight.grids[0].validAt);
}
$('storm').addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a tab of its own
  e.preventDefault();
  // Opened, the link itself becomes the way back. Followed back, it may have nothing to offer and go away.
  if (!state.replay) return void replay(state.storm!.id);
  void replay(null);
  $('past').focus({ preventScroll: true });
});

/** Back to tonight: a past night named in the address goes out of it, or a reload would open it again. */
function forget() {
  const all = location.search.slice(1).split('&'), rest = all.filter((x) => x.split('=')[0] !== 'replay');
  if (rest.length < all.length) history.replaceState(history.state, '', `${location.pathname}${rest.length ? '?' + rest.join('&') : ''}${location.hash}`);
}

async function replay(id: string | null) {
  if (id) {
    const r = await open(id);
    if (!r) return state.live ? undefined : refresh();
    state.replay = r;
  } else { state.replay = null; forget(); }
  state.follow = !id;
  state.t = clock();
  state.nights = [];
  state.told = false;
  state.answer = null;
  say();
  changed();
  if (!id && !state.live) return refresh();
  if (state.place) { jump = true; if (known()) ask('outlook', clock()); }
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !info.open && document.activeElement !== input) { if (!menu.hidden) showMenu(false); else if (state.sky) lift(false); }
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

async function refresh(arrived?: () => void) {
  const got = await loadLive();
  arrived?.();
  // Keep the last good answer for anything that failed this time.
  const old = state.live;
  state.live = { ...got, grid: got.grid ?? old?.grid ?? null, kp: got.kp.length ? got.kp : old?.kp ?? [] };
  if (state.replay) return;
  // A tab left open for a day must not go on showing yesterday.
  if (state.t < Date.now() - HOUR) state.follow = true;
  if (state.follow) state.t = Date.now();
  if (!known()) { state.nights = []; state.answer = null; state.told = false; asked.outlook = 0; }
  if (state.place && known()) ask('outlook', clock());
  else if (state.place && !state.sky) lift(true);
  say();
  changed();
  await weather();
}

/** The day side faces away and midnight faces us, tilted so that the pole shows. */
function firstPose() {
  const sun = lights(state.t).sun, midnight = (Math.atan2(sun[1], sun[0]) * 180) / Math.PI + 180;
  state.pose.lon = midnight + 18;
  state.pose.lat = 63;
}

/** Say that the page is waiting, unless the answer comes at once. */
function wait() {
  const t = window.setTimeout(() => { state.waiting = true; say(); }, 900);
  return () => { clearTimeout(t); state.waiting = false; };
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
  const renders = renderer;
  void document.fonts.load('500 13px "Schibsted Grotesk Variable"').then(wake);
  void loadAssets().then((a) => { renders.load(a); wake(); }, () => {});
  const listed = loadReplays().then((r) => { replays = r; say(); }).catch(() => {});
  // The place first: its name shows at once, however slow the data is.
  let saved: Place | null = null;
  if (!params.has('at') && !document.documentElement.dataset.at) try { saved = JSON.parse(localStorage.getItem('place') ?? 'null'); } catch { /* ignore */ }
  if (saved && typeof saved.name === 'string' && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) void go(saved, true);
  else void goAddress();
  const wanted = params.get('replay');
  const done = wait();
  if (wanted) await listed;
  if (wanted && replays.some((r) => r.id === wanted)) await replay(wanted); else await refresh(done);
  done();
  setInterval(() => { if (!document.hidden) void refresh(); }, 5 * MIN);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (state.live?.at ?? 0) > 5 * MIN) void refresh(); });
}
void start();
// A handle for tests/smoke.mjs.
if (import.meta.env.DEV || params.has('probe')) Object.assign(window, { app: { state, wake, refresh, lift, setTime, sight, zoom, turn, get renderer() { return renderer; }, view: () => now2, field: () => fieldAt(inputs(), state.t) } });
