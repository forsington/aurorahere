// Opens the built site on recorded data at a fixed time, checks what it says and
// saves pictures to shots/. Needs Edge or Chrome installed.
//   npm run build && npm run smoke
//   npm run smoke -- /aurorahere/     the same, served from under a folder
//   npm run smoke -- firefox          or webkit, where Playwright has them
//   npm run smoke -- only=average     only the visits whose names begin so
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as engines from 'playwright-core';
import { azEl, frameAt } from '../src/core/geo.ts';
import { parseOvation } from '../src/core/ovation.ts';
import { glow } from '../src/core/sky.ts';
import { unproject } from '../src/view/camera.ts';

const fixture = (n) => gunzipSync(readFileSync(new URL(`../fixtures/${n}.gz`, import.meta.url))).toString();
const words = process.argv.slice(2), engine = words.find((w) => w === 'firefox' || w === 'webkit') ?? 'chromium';
const under = `/${(words.find((w) => w.startsWith('/')) ?? '').replace(/^\/|\/$/g, '')}/`.replace('//', '/');
const dist = new URL('../dist/', import.meta.url), missing = [];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

/** The file in dist/ that a plain static host would answer with, or null for a 404. */
function lookup(path) {
  if (!path.startsWith(under)) return null;
  let file = new URL('./' + decodeURIComponent(path.slice(under.length)), dist);
  if (!file.href.startsWith(dist.href)) return null;
  if (file.href.endsWith('/')) file = new URL('index.html', file);
  return existsSync(file) && statSync(file).isFile() ? file : null;
}
const server = createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname, file = lookup(path);
  if (!file) { if (path !== '/favicon.ico') missing.push(path); r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[extname(file.pathname)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const home = `http://127.0.0.1:${server.address().port}${under.replace(/\/$/, '')}`;
const args = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const { chromium } = engines;
const browser = engine !== 'chromium' ? await engines[engine].launch() : await chromium.launch({ channel: 'msedge', args }).catch(() => chromium.launch({ channel: 'chrome', args }));
const phoneKind = engine === 'firefox' ? {} : { isMobile: true }; // Firefox has no such mode
mkdirSync('shots', { recursive: true });
let bad = 0;
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };

const only = words.find((w) => w.startsWith('only='))?.slice(5);
/** One visit with NOAA and MET Norway answered from fixtures. */
async function visit(name, { path = '/', grid, kp, time, phone = false, width, act, expect, then, before, noaa = 'up', cloud = 'met-umea.json', zone, locale = 'en-GB' }) {
  if (only && !name.startsWith(only)) return;
  const context = await browser.newContext({ locale, ...(phone ? { viewport: { width: width ?? 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, ...phoneKind } : { viewport: { width: 1440, height: 900 }, ...(zone && { timezoneId: zone }) }) });
  const page = Object.assign(await context.newPage(), { noaa, cloud, asked: 0 }), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(time));
  const send = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
  await page.route('https://services.swpc.noaa.gov/**', async (r) => {
    if (page.noaa === 'down') return r.abort();
    if (page.noaa === 'slow') await new Promise((ok) => setTimeout(ok, 5000));
    const u = r.request().url();
    if (u.includes('ovation')) return send(r, grid);
    if (u.includes('forecast')) return send(r, kp);
    if (u.includes('speed')) return send(r, '[{"proton_speed":565,"time_tag":""}]');
    return send(r, '[{"bt":12,"bz_gsm":-4,"time_tag":""}]');
  });
  await page.route('https://api.met.no/**', (r) => (page.asked++, page.cloud ? send(r, page.cloud[0] === '{' ? page.cloud : fixture(page.cloud)) : r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } })));
  await page.goto(home + path);
  if (before) await before(page);
  await page.waitForTimeout(6500);
  if (act) { await act(page); await page.waitForTimeout(3400); }
  const shot = await page.screenshot({ path: `shots/smoke-${name}.png` });
  const said = `${await page.textContent('#headline')} ${await page.textContent('#detail')}`.trim();
  // The scene must hold light, not an empty canvas: look at the middle of the picture.
  const lit = await page.evaluate(async (png) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const c = document.createElement('canvas'), w = (c.width = 200), h = (c.height = 100), g = c.getContext('2d');
    g.drawImage(img, img.width * 0.2, img.height * 0.35, img.width * 0.6, img.height * 0.3, 0, 0, w, h);
    return new Set(g.getImageData(0, 0, w, h).data).size;
  }, shot.toString('base64'));
  const quiet = errors.filter((e) => !((cloud === null || page.cloud === null) && e.includes('503')) && !(noaa === 'down' && /ERR_FAILED|NetworkError|due to access control|Failed to load|status of 0|CORS/.test(e)));
  check(quiet.length === 0 && lit > 8, `${name}: draws without errors (${lit} tones) ${quiet.join(' | ')}`);
  if (expect) check(expect.test(said), `${name}: "${said}"`);
  if (then) await then(page);
  await context.close();
}

/**
 * The sheets and rays must only share out the model's light. Reads the light
 * back from the graphics card with and without them, over all of the sky more
 * than 8 degrees up, and compares: the plain sky with the reference in
 * src/core/sky.ts, the whole sky, and the sky blurred over 20 degrees.
 */
const average = (name, lat, lon, grid) => async (page) => {
  const read = (structure) => page.evaluate(async (on) => {
    const { app } = window, wait = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    app.setTime(Date.now()); // the moment of the recorded map
    Object.assign(app.state, { structure: on });
    Object.assign(app.state.pose, { reach: 90, pitch: 45 });
    app.wake();
    await wait();
    const { w, h, kR } = app.renderer.read();
    // Every eighth point each way is compared. Sending the others too took nearly a gigabyte more.
    const some = [];
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) some.push(kR[y * w + x]);
    return { w, h, some, view: app.view() };
  }, structure);
  const plain = await read(false), full = await read(true), { w, h, view } = plain, f = frameAt(lat, lon), sky = [];
  let i = 0;
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8, i++) {
    const d = unproject(view, ((x + 0.5) * 1440) / w, 900 - ((y + 0.5) * 900) / h), a = azEl(f, d);
    if (a.el > 8) sky.push({ d, a, plain: plain.some[i], full: full.some[i] });
  }
  const field = parseOvation(JSON.parse(grid)), off = [], blurred = [];
  sky.forEach((p, i) => { if (i % 41 === 0) { const g = glow(field, f, p.a.az, p.a.el); if (g > 1) off.push(Math.abs(p.plain / g - 1)); } });
  const total = sky.reduce((a, p) => a + p.full, 0) / sky.reduce((a, p) => a + p.plain, 0);
  const wide = (20 * Math.PI) / 180;
  for (let i = 0; i < sky.length; i += 67) {
    let a = 0, b = 0;
    for (const p of sky) {
      const c = p.d[0] * sky[i].d[0] + p.d[1] * sky[i].d[1] + p.d[2] * sky[i].d[2];
      if (c < 0.5) continue;
      const k = Math.exp((c - 1) / wide ** 2);
      a += k * p.plain;
      b += k * p.full;
    }
    blurred.push(b / a);
  }
  const at = (list, q) => list.sort((x, y) => x - y)[Math.floor(q * (list.length - 1))];
  const lo = at(blurred, 0.05), hi = at(blurred, 0.95), worst = at(off, 0.95);
  check(worst < 0.15, `${name}: plain sky within ${(worst * 100).toFixed(0)}% of the reference (95 in 100 directions)`);
  check(Math.abs(total - 1) < 0.1, `${name}: with sheets and rays the whole sky holds ${(total * 100).toFixed(0)}% of the model's light`);
  check(lo > 0.7 && hi < 1.35, `${name}: blurred over 20 degrees it is ${lo.toFixed(2)} to ${hi.toFixed(2)} of the model (90 in 100 directions)`);
};

const steady = (from, k) => JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ time_tag: new Date(Date.parse(from) + (i - 8) * 10800000).toISOString().slice(0, 19), kp: k, observed: i < 9 ? 'observed' : 'predicted', noaa_scale: null })));
const quiet = { grid: fixture('noaa/ovation-quiet.json'), kp: steady('2021-09-11T21:00:00Z', 0.7), time: '2021-09-11T22:40:00Z', cloud: null };
const active = { grid: fixture('noaa/ovation-active.json'), kp: fixture('noaa/kp-forecast.json'), time: '2026-12-24T05:16:00Z' };
const storm = { grid: fixture('noaa/ovation-storm.json'), kp: steady('2026-01-20T15:00:00Z', 7.3), time: '2026-01-20T16:30:00Z', cloud: null };

// The stamp of a file keeps the minute the file states; the forecast is told to the quarter.
const stated = new Date(JSON.parse(active.grid)['Forecast Time']).toISOString().slice(11, 16);
await visit('globe-active', { ...active, then: async (p) => {
  const stamp = await p.textContent('#stamp');
  const local = await p.evaluate((t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), JSON.parse(active.grid)['Forecast Time']);
  check(stamp.endsWith(`, ${local}`), `globe-active: "${stamp}", the file says ${stated} UTC`);
} });
await visit('globe-storm-phone', { ...storm, phone: true });
await visit('sky-quiet-london', { ...quiet, path: '/?at=51.51,-0.13&name=London', expect: /^(Not from here|Probably too faint for the eye) tonight/ });
await visit('sky-active-umea', { ...active, path: '/?at=63.83,20.26', expect: /^Cloud will probably hide it/ });
await visit('sky-storm-stockholm', { ...storm, path: '/?at=59.33,18.07&name=Stockholm', expect: /^Look (north|up) .*chance of seeing it, if the sky stays clear/ , then: async (p) => {
  await p.click('#drawn');
  await p.waitForTimeout(800);
  check(await p.evaluate(() => { const b = document.querySelector('#curtains').getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight; }), 'sky-storm-stockholm: the label about the shapes opens the panel at that sentence');
} });
await visit('average-umea', { ...storm, path: '/?at=63.83,20.26&probe', then: average('average-umea', 63.83, 20.26, storm.grid) });
await visit('average-edinburgh', { ...storm, path: '/?at=55.95,-3.19&probe', then: average('average-edinburgh', 55.95, -3.19, storm.grid) });
await visit('average-tromso', { ...active, path: '/?at=69.65,18.96&probe', then: average('average-tromso', 69.65, 18.96, active.grid) });
await visit('bad-link', { ...active, path: '/?replay=1&at=x,&lang=q' });
await visit('sky-storm-phone', { ...storm, path: '/?at=59.33,18.07&name=Stockholm&lang=sv', phone: true, expect: /^Titta/ });
await visit('camera', { ...storm, path: '/?at=55.95,-3.19&name=Edinburgh', act: (p) => p.click('#camera') });
await visit('globe-pin', { ...storm, path: '/?at=64.15,-21.94', act: (p) => p.click('#flip') });
await visit('replay', { ...active, path: '/?at=63.83,20.26&name=Ume%C3%A5&replay=2026-01-20', expect: /^It reached overhead, 16:45 to \d\d:\d\d\. Cloud is left out here\.$/ });
await visit('sky-high-phone', { ...storm, path: '/?at=63.83,20.26', phone: true });
await visit('place-page', { ...active, path: '/sv/platser/kiruna/', act: (p) => p.click('#about') });
// From the list of places to a page, and on to another place: the address stays under the folder.
await visit('list-to-place', { ...active, path: '/places/', act: async (p) => {
  await p.click('a[href="tromso/"]');
  await p.waitForTimeout(4000);
  check(p.url() === `${home}/places/tromso/`, `list-to-place: ${new URL(p.url()).pathname}`);
  await p.fill('#place', 'umea');
  await p.waitForTimeout(800);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1000);
  check(p.url().startsWith(`${home}/?at=63.83`), `list-to-place: then ${new URL(p.url()).pathname}`);
  await p.reload();
  await p.waitForTimeout(5000);
} });


// Data that is old or missing must never pass for tonight's.
const at = (time) => ({ ...active, time });
await visit('noaa-down-globe', { ...active, noaa: 'down', expect: /^NOAA is not answering/ });
await visit('noaa-down-place', { ...active, noaa: 'down', path: '/?at=69.65,18.96', expect: /^NOAA is not answering/ });
await visit('map-6-hours-old', { ...at('2026-12-24T11:30:00Z'), path: '/?at=69.65,18.96&name=Troms%C3%B8', expect: new RegExp(`Some of this is old: NOAA’s map from 24 December 2026, ${String(Number(stated.slice(0, 2)) + 1).padStart(2, '0')}${stated.slice(2)}, the cloud forecast from 24 December 2026, 06:00`) });
await visit('map-6-hours-old-globe', { ...at('2026-12-24T11:30:00Z'), then: async (p) => {
  const stamp = await p.textContent('#stamp');
  check(/^From NOAA’s Kp forecast for 24 December 2026, /.test(stamp), `map-6-hours-old-globe: "${stamp}"`);
} });
await visit('all-a-month-old', { ...at('2027-01-25T20:00:00Z'), path: '/?at=69.65,18.96', expect: /^NOAA’s data is out of date.*from 24 December 2026/, then: async (p) => {
  check(!(await p.evaluate(() => document.body.classList.contains('nights'))), 'all-a-month-old: no strip is drawn');
  await p.click('#about');
  const text = await p.textContent('#infotext .age');
  check(!/-\d/.test(text) && /ended \d+ \w+ 202\d/.test(text), `all-a-month-old: the panel gives dates, not negative ages: "${text.replace(/\s+/g, ' ')}"`);
} });
await visit('all-a-month-old-globe', { ...at('2027-01-25T20:00:00Z'), expect: /^NOAA’s data is out of date/, then: async (p) => check((await p.textContent('#stamp')) === '', 'all-a-month-old-globe: no moment is claimed') });

// A tab left open for a day asks for cloud again and moves on to the present.
await visit('left-open', { ...active, path: '/?at=69.65,18.96&probe', act: async (p) => {
  const before = p.asked;
  await p.evaluate(() => { app.setTime(app.state.t + 3 * 3600000); });
  await p.clock.setFixedTime(new Date('2026-12-25T05:30:00Z'));
  await p.evaluate(() => sessionStorage.clear());
  await p.evaluate(() => app.refresh());
  await p.waitForTimeout(800);
  const late = await p.evaluate(() => Date.now() - app.state.t);
  check(p.asked > before, `left-open: cloud asked for ${p.asked - before} more time`);
  check(Math.abs(late) < 60000, 'left-open: a day later the shown time is now');
} });
await visit('cloud-comes-back', { ...active, cloud: null, path: '/?at=69.65,18.96&probe', act: async (p) => {
  check(/if the sky stays clear/.test(await p.textContent('#detail')), 'cloud-comes-back: says so while there is none');
  p.cloud = 'met-umea.json';
  await p.evaluate(() => app.refresh());
}, then: async (p) => check(!/if the sky stays clear/.test(await p.textContent('#detail')), 'cloud-comes-back: and uses it once there is') });

// The place shows at once, and a choice made while NOAA is slow stands.
await visit('slow-noaa', { ...active, noaa: 'slow', path: '/?at=59.33,18.07&name=Stockholm', before: async (p) => {
  await p.waitForFunction(() => document.querySelector('#place').value === 'Stockholm', null, { timeout: 3000 });
  await p.fill('#place', 'kiruna');
  await p.waitForSelector('#found li[role=option]');
  await p.keyboard.press('Enter');
}, then: async (p) => check((await p.inputValue('#place')) === 'Kiruna', `slow-noaa: the later choice stands: ${await p.inputValue('#place')}`) });
await visit('back', { ...active, path: '/?at=59.33,18.07&name=Stockholm', act: async (p) => {
  await p.fill('#place', 'kiruna');
  await p.waitForSelector('#found li[role=option]');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(600);
  await p.goBack();
}, then: async (p) => check((await p.inputValue('#place')) === 'Stockholm', 'back: the back button returns to the place before') });
await visit('made-up-name', { ...active, path: '/?at=0,0&name=Troms%C3%B8', then: async (p) => check(!/Troms/.test(await p.inputValue('#place')), `made-up-name: a link cannot move Tromsø: "${await p.inputValue('#place')}"`) });
await visit('no-such-place', { ...active, act: async (p) => { await p.fill('#place', 'qqqxyz'); }, then: async (p) => check((await p.textContent('#found')) === 'No place found by that name.', 'no-such-place: says so') });

// While NOAA is slow the page says that it is waiting.
await visit('waiting', { ...active, noaa: 'slow', path: '/?at=69.65,18.96', before: async (p) => {
  await p.waitForFunction(() => document.querySelector('#headline').textContent === 'Waiting for NOAA.', null, { timeout: 4000 }).catch(() => {});
  check((await p.textContent('#headline')) === 'Waiting for NOAA.', 'waiting: says so');
}, expect: /^(?!Waiting)/ });
// An American reader gets American dates and a clock of twelve hours, and a Swedish page keeps its own.
await visit('clock-us', { ...active, locale: 'en-US', path: '/?at=63.83,20.26&name=Ume%C3%A5&replay=2026-12-24', expect: /^It reached |^It was brightest /, then: async (p) => {
  const all = `${await p.textContent('#headline')} ${await p.getAttribute('#strip', 'aria-valuetext')}`;
  check(/\d:\d\d\s[AP]M to \d+:\d\d\s[AP]M/.test(all) && /December 24, 2026/.test(all) && !/\b(1[3-9]|2\d):\d\d/.test(all), `clock-us: "${all}"`);
} });
await visit('clock-us-sv', { ...active, locale: 'en-US', path: '/?at=63.83,20.26&name=Ume%C3%A5&replay=2026-12-24&lang=sv', expect: /mellan \d\d:\d\d och \d\d:\d\d/ });
// An ordinary night under the oval, and the small hours with a better night ahead.
const kpThen = (from, now, next) => JSON.stringify(JSON.parse(steady(from, now)).map((x, i) => ({ ...x, kp: i < 11 ? now : next })));
await visit('ordinary-tromso', { ...at('2027-01-07T18:00:00Z'), cloud: null, kp: steady('2027-01-07T15:00:00Z', 2), path: '/?at=69.65,18.96&name=Troms%C3%B8', expect: /^Look up .*chance of seeing it, if the sky stays clear/ });
for (const [lang, expect] of [['en', /^Nothing more for the eye tonight\. Look (up|\w+) on Saturday night, \d\d:\d\d to \d\d:\d\d\./], ['sv', /^Inget mer för ögat i natt\. Titta (uppåt|mot \w+) på lördag kväll, mellan \d\d:\d\d och \d\d:\d\d\./]]) {
  await visit(`small-hours-${lang}`, { ...at('2027-03-20T00:15:00Z'), cloud: null, kp: kpThen('2027-03-20T00:00:00Z', 0.33, 5), path: `/?at=63.83,20.26&name=Ume%C3%A5&lang=${lang}`, expect });
}
await visit('longyearbyen', { ...at('2027-01-07T18:00:00Z'), cloud: null, kp: steady('2027-01-07T15:00:00Z', 3), path: '/?at=78.22,15.65', expect: /^Hard to say tonight\. This place lies inside the auroral oval/ });

// A minor storm in the south: the light is low in the north, and the sentence says so.
await visit('minor-storm-oslo', { ...at('2027-01-07T21:30:00Z'), cloud: null, kp: steady('2027-01-07T21:00:00Z', 5), path: '/?at=59.91,10.75&name=Oslo', expect: /^Look north now, until \d\d:\d\d\. Brightest about 10 degrees up in the north, reaching \d\d degrees\./ });
// In the morning the coming night is tonight.
for (const [lang, expect] of [['en', /^Nothing more for the eye this morning\. Look up tonight, /], ['sv', /^Inget mer för ögat nu på morgonen\. Titta uppåt i kväll, /]]) {
  await visit(`morning-${lang}`, { ...at('2027-01-07T06:45:00Z'), cloud: null, kp: steady('2027-01-07T06:00:00Z', 3), path: `/?at=69.65,18.96&name=Troms%C3%B8&lang=${lang}`, expect });
}

// The lights are named after the hemisphere, in the sentence and in the panel.
for (const [name, where, path, wrong, right] of [['hobart', -42.88, '147.33', /norrsken|northern lights/i, /sydsken/i], ['kiruna', 67.86, '20.23', /sydsken|southern lights/i, /norrsken/i]]) for (const lang of ['sv', 'en']) {
  await visit(`${name}-${lang}`, { ...at('2027-01-07T14:00:00Z'), cloud: null, kp: steady('2027-01-07T12:00:00Z', 1), path: `/?at=${where},${path}&lang=${lang}`, then: async (p) => {
    await p.click('#about');
    const text = await p.evaluate(() => document.title + document.body.innerText + document.body.innerHTML);
    check(!wrong.test(text) && (lang === 'en' || right.test(text)), `${name}-${lang}: ${(await p.textContent('#detail')).slice(0, 90)}`);
  } });
}

// In midwinter in the far north the coming night begins before noon, and is tonight all the same.
for (const [lang, expect] of [['en', /^Look up tonight, \d\d:\d\d to \d\d:\d\d\./], ['sv', /^Titta uppåt i kväll, mellan \d\d:\d\d och \d\d:\d\d\./]]) {
  await visit(`noon-${lang}`, { ...at('2026-12-27T10:15:00Z'), cloud: null, kp: steady('2026-12-27T09:00:00Z', 3.67), path: `/?at=69.73,30.05&name=Kirkenes&lang=${lang}`, expect });
}

// When tonight has nothing to show, a past night is offered under the answer, if that one could be seen from here.
const cover = (from, percent) => JSON.stringify({ properties: { timeseries: Array.from({ length: 90 }, (_, i) => ({ time: new Date(Date.parse(from) + (i - 3) * 3600000).toISOString().slice(0, 19) + 'Z', data: { instant: { details: { cloud_area_fraction: percent } } } })) } });
const tonight = (time, kp, percent) => ({ ...at(time), kp: steady(time.slice(0, 11) + '18:00:00Z', kp), cloud: cover(time.slice(0, 13) + ':00:00Z', percent) });
const OFFERS = [
  // Name, place, night, answer, the line in English and in Swedish or null for none.
  ['cloudy-umea', '63.83,20.26', tonight('2026-12-27T19:00:00Z', 4, 97), /^(Cloud will|Moln döljer)/, 'See the aurora of 20 January 2026 from here', 'Se norrskenet den 20 januari 2026 härifrån'],
  ['faint-stockholm', '59.33,18.07', tonight('2026-12-27T19:00:00Z', 2.67, 0), /^(Probably too faint|Troligen för svagt)/, 'See the aurora of 20 January 2026 from here', 'Se norrskenet den 20 januari 2026 härifrån'],
  ['daylight-umea', '63.83,20.26', tonight('2026-06-21T19:00:00Z', 4, 0), /^(It does not get dark|Det blir inte)/, 'See the aurora of 20 January 2026 from here', 'Se norrskenet den 20 januari 2026 härifrån'],
  ['good-umea', '63.83,20.26', tonight('2026-12-27T19:00:00Z', 5, 0), /^(Look|Titta)/, null, null],
  ['cloudy-rome', '41.9,12.5', tonight('2026-12-27T19:00:00Z', 4, 97), /^(Not from|Inte här)/, null, null],
  ['cloudy-invercargill', '-46.41,168.35', tonight('2026-12-27T11:00:00Z', 4, 97), /./, null, null], // that night was faint there
  ['cloudy-hobart', '-42.88,147.33', tonight('2026-12-27T12:00:00Z', 4, 97), /./, 'See the aurora of 20 January 2026 from here', 'Se sydskenet den 20 januari 2026 härifrån'],
  // The night over Alaska was that of the 19th there, as the strip says too.
  ['cloudy-fairbanks', '64.84,-147.72', tonight('2026-12-28T06:00:00Z', 4, 97), /^(Cloud will|Moln döljer)/, 'See the aurora of 19 January 2026 from here', 'Se norrskenet den 19 januari 2026 härifrån'],
];
OFFERS.push(['cloudy-dawson', '64.06,-139.43', tonight('2026-12-28T05:00:00Z', 4, 97), /^(Cloud will|Moln döljer)/, 'See the aurora of 19 January 2026 from here', 'Se norrskenet den 19 januari 2026 härifrån']);
const PAGES = { en: '/places/umea/?', sv: '/sv/platser/umea/?' };
/** During a replay the way back stands where the offer does. */
const BACK = { en: 'Back to tonight', sv: 'Tillbaka till nu' };
const wayBack = async (p, lang) => (await p.isVisible('#storm')) && (await p.textContent('#storm')) === BACK[lang] && !(await p.getAttribute('#storm', 'href')).includes('replay');
const focused = (p) => p.evaluate(() => document.activeElement?.id);
/** What the clock's menu and the strip call the past night. The strip is a picture, so its spoken name is read. */
const menuSays = async (p) => { await p.click('#past'); const t = await p.locator('#nights button').first().textContent(); await p.click('#past'); return t; };
const stripSays = (p) => p.getAttribute('#strip', 'aria-valuetext');
OFFERS.push(['page-umea', null, OFFERS[0][2], OFFERS[0][3], OFFERS[0][4], OFFERS[0][5]]); // the page of a place carries it too
for (const [name, where, night, expect, en, sv] of OFFERS) for (const [lang, line] of [['en', en], ['sv', sv]]) {
  await visit(`offer-${name}-${lang}`, { ...night, path: where ? `/?at=${where}&lang=${lang}` : PAGES[lang], expect, then: async (p) => {
    const link = p.locator('#storm'), seen = await link.isVisible(), text = seen ? await link.textContent() : null;
    check(text === line, `offer-${name}-${lang}: ${text ? `"${text}"` : 'nothing is offered'}`);
    const date = (line ?? (name === 'cloudy-invercargill' ? '21 January 2026, 21 januari 2026' : '20 January 2026, 20 januari 2026')).match(lang === 'en' ? /\d+ January 2026/ : /\d+ januari 2026/)[0], entry = await menuSays(p);
    check(entry.startsWith(`${date}, Kp 7`), `offer-${name}-${lang}: the clock names that night "${entry}"`);
    if (!seen) return;
    const href = await link.getAttribute('href');
    await link.focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
    check((await focused(p)) === 'storm', `offer-${name}-${lang}: the focus is on the way back`);
    const told = async (q) => [await q.textContent('#headline'), await q.textContent('#detail')].join(' '), here = await told(p);
    check(/^(It reached|It was brightest|Det stod|Det var starkast).*(Cloud is left out here|Molnen är inte med här)/.test(here) && (await wayBack(p, lang)), `offer-${name}-${lang}: opens the past night: "${here}"`);
    check((await stripSays(p)).startsWith(date) && (await menuSays(p)) === entry, `offer-${name}-${lang}: the strip says "${await stripSays(p)}"`);
    // The same night, for the same place, as behind the clock.
    await p.click('#past');
    await p.locator('#nights button').last().click();
    await p.waitForTimeout(1500);
    check((await link.textContent()) === line && await link.isVisible() && expect.test(await p.textContent('#headline')), `offer-${name}-${lang}: and back to tonight`);
    await p.click('#past');
    await p.locator('#nights button').first().click();
    await p.waitForTimeout(1500);
    check((await told(p)) === here, `offer-${name}-${lang}: the clock opens the same`);
    await link.focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
    check((await link.textContent()) === line && expect.test(await p.textContent('#headline')) && (await focused(p)) === 'past', `offer-${name}-${lang}: the way back leads to tonight, the focus to the clock`);
    await p.goto(new URL(href, p.url()).href);
    await p.waitForTimeout(3000);
    check((await told(p)) === here && (await wayBack(p, lang)), `offer-${name}-${lang}: and so does the address of the link`);
  } });
}

// Any past night has the way back, on a night that offers nothing, on a phone, and with no place chosen. After it, nothing stands there.
for (const [name, where, phone, width] of [['good', '?at=63.83,20.26&', false], ['phone', '?at=63.83,20.26&', true, 320], ['globe', '?', false]]) for (const lang of ['en', 'sv']) {
  await visit(`way-back-${name}-${lang}`, { ...tonight('2026-12-27T19:00:00Z', 5, 0), phone, width, path: `/${where}lang=${lang}`, then: async (p) => {
    const before = await p.isVisible('#storm');
    await p.click('#past');
    await p.locator('#nights button').first().click();
    await p.waitForTimeout(3000);
    const there = await wayBack(p, lang), box = await p.locator('#storm').boundingBox(), fits = box.x >= 0 && box.x + box.width <= p.viewportSize().width;
    await p.screenshot({ path: `shots/smoke-way-back-${name}-${lang}-replay.png` });
    await p.click('#storm');
    await p.waitForTimeout(3000);
    check(!before && there && fits && !(await p.isVisible('#storm')) && (await focused(p)) === 'past', `way-back-${name}-${lang}: there during the past night, gone after it`);
  } });
}

// Going back takes the past night out of the address and nothing else, so that a reload shows tonight. Opening one leaves the address alone.
for (const [way, lang, path] of [['link', 'sv', '/?at=63.83,20.26&name=Ume%C3%A5&lang=sv&replay=2026-01-20'], ['menu', 'en', '/?at=63.83,20.26&replay=2026-01-20&name=Ume%C3%A5&lang=en'], ['page', 'sv', '/sv/platser/umea/?replay=2026-01-20']]) {
  await visit(`address-${way}`, { ...OFFERS[0][2], path, then: async (p) => {
    const there = () => p.evaluate(() => [location.href, history.length]), [from, length] = await there(), opened = await wayBack(p, lang);
    if (way === 'menu') { await p.click('#past'); await p.locator('#nights button').last().click(); } else await p.click('#storm');
    await p.waitForTimeout(2500);
    const [to, after] = await there(), tonight = await p.textContent('#storm');
    check(opened && to === from.replace(/[?&]replay=2026-01-20/, '') && after === length && OFFERS[0].includes(tonight), `address-${way}: ${to.slice(home.length)} after going back`);
    await p.click('#storm');
    await p.waitForTimeout(1500);
    check((await wayBack(p, lang)) && (await there())[0] === to, `address-${way}: the offer leaves the address alone`);
    await p.reload();
    await p.waitForTimeout(5000);
    check((await p.textContent('#storm')) === tonight && OFFERS[0][3].test(await p.textContent('#headline')) && (await there())[0] === to, `address-${way}: a reload shows tonight`);
  } });
}

// The pages of places where the map's time falls on another day than the night's.
for (const [slug, night, date] of [['fairbanks', tonight('2026-12-28T06:00:00Z', 4, 97), '19 January 2026'], ['hobart', tonight('2026-12-27T12:00:00Z', 4, 97), '20 January 2026']]) {
  await visit(`date-page-${slug}`, { ...night, path: `/places/${slug}/`, then: async (p) => {
    const line = await p.textContent('#storm'), entry = await menuSays(p);
    await p.click('#storm');
    await p.waitForTimeout(1500);
    const strip = await stripSays(p);
    check([line, entry, strip].every((x) => x.includes(date)), `date-page-${slug}: "${line}", "${entry}", "${strip}"`);
  } });
}
// With no place chosen it is the date of the map in UTC, wherever the reader is.
for (const [zone, lang, date] of [['America/Anchorage', 'en', '20 January 2026'], ['Pacific/Auckland', 'sv', '20 januari 2026']]) {
  await visit(`date-no-place-${lang}`, { ...active, zone, path: `/?lang=${lang}`, then: async (p) => {
    const entry = await menuSays(p);
    check(entry.startsWith(`${date}, Kp 7`), `date-no-place-${lang}: "${entry}" in ${zone}`);
  } });
}

// The other past night has a real map for every half hour, until 22:04 UTC. After that it is modelled, as the storm is.
const seek = (p, iso) => p.evaluate((t) => { window.written?.clear(); app.setTime(t); }, Date.parse(iso)).then(() => p.waitForTimeout(1500));
const cells = (p) => p.evaluate(() => { const g = app.state.replay.grids; return [g.length, g[0].validAt, g.at(-1).validAt]; });
for (const [lang, date, map, model, back] of [['en', '24 December 2026', 'NOAA’s map', 'modelled from the measured Kp', 'Back to tonight'], ['sv', '24 december 2026', 'NOAA:s karta', 'beräknat från uppmätt Kp', 'Tillbaka till nu']]) {
  await visit(`recorded-menu-${lang}`, { ...OFFERS[0][2], path: `/?at=67.86,20.23&name=Kiruna&lang=${lang}&probe`, before: (p) => p.evaluate(() => {
    // What is written on the strip's canvas.
    const write = CanvasRenderingContext2D.prototype.fillText;
    window.written = new Set();
    CanvasRenderingContext2D.prototype.fillText = function (text, ...at) { window.written.add(text); return write.call(this, text, ...at); };
  }), then: async (p) => {
    const tag = async () => { const all = await p.evaluate(() => [...window.written]); return [map, model].filter((x) => all.includes(x)).join(' and '); };
    const address = await p.evaluate(() => location.href), offered = await p.textContent('#storm'), said = await p.textContent('#headline');
    check(/januar[iy]/i.test(offered), `recorded-menu-${lang}: the offer is still the storm: "${offered}"`);
    await p.click('#past');
    const entries = await p.locator('#nights button').allTextContents();
    check(entries.length === 2 && entries[0].includes(date.replace('24', '20').replace('December', 'January').replace('december', 'januari')) && entries[1].startsWith(`${date}, Kp 5`), `recorded-menu-${lang}: ${entries.join(' | ')}`);
    await p.locator('#nights button').nth(1).click();
    await p.waitForTimeout(3500);
    const [n, first, last] = await cells(p), t = await p.evaluate(() => app.state.t);
    check(n === 17 && t >= first && t <= last && (await stripSays(p)).startsWith(date), `recorded-menu-${lang}: opens on a real map: "${await stripSays(p)}"`);
    check(/ overhead,| rakt över /.test(await p.textContent('#headline')), `recorded-menu-${lang}: "${await p.textContent('#headline')}"`);
    const tags = [];
    for (const at of ['2026-12-24T18:37:00Z', '2026-12-24T22:04:00Z', '2026-12-24T23:03:00Z', '2026-12-24T23:10:00Z', '2026-12-25T04:30:00Z']) { await seek(p, at); tags.push(await tag()); }
    check(tags.join() === [map, map, map, model, model].join(), `recorded-menu-${lang}: ${tags.join(', ')}`);
    check((await p.textContent('#storm')) === back && (await p.evaluate(() => location.href)) === address, `recorded-menu-${lang}: the way back is there and the address is as it was`);
    await p.click('#storm');
    await p.waitForTimeout(2500);
    check((await p.textContent('#storm')) === offered && (await p.textContent('#headline')) === said, `recorded-menu-${lang}: back to tonight`);
  } });
}
// On the strip the modelled light of a past night is greyish, the mapped light and the live nights' forecast green.
const colour = (p, iso) => p.evaluate((t) => {
  const c = document.querySelector('#strip'), n = app.state.nights, x = Math.round(((t - n[0].start) / (n[0].end - n[0].start)) * c.width);
  const d = c.getContext('2d').getImageData(x, 0, 1, c.height).data, rows = [];
  for (let y = Math.round(c.height * 0.45); y < c.height * 0.75; y++) rows.push([d[y * 4], d[y * 4 + 1], d[y * 4 + 2]]);
  const [r, g, b] = [0, 1, 2].map((k) => rows.map((q) => q[k]).sort((u, v) => u - v)[rows.length >> 1]); // the middle one, past the Moon's line
  return { green: (g - r) / g, g };
}, Date.parse(iso));
for (const [id, mapped, modelled] of [['2026-01-20', '2026-01-20T17:20:00Z', '2026-01-20T23:00:00Z'], ['2026-12-24', '2026-12-24T19:00:00Z', '2026-12-25T00:15:00Z']]) {
  await visit(`recorded-strip-${id}`, { ...OFFERS[0][2], path: `/?at=67.86,20.23&name=Kiruna&lang=en&probe&replay=${id}`, then: async (p) => {
    const a = await colour(p, mapped), b = await colour(p, modelled);
    check(a.green > 0.5 && b.green > 0.05 && b.green < 0.35 && b.g > 50, `recorded-strip-${id}: green ${a.green.toFixed(2)} from the map, ${b.green.toFixed(2)} from the model, which is lit (${b.g})`);
  } });
}
await visit('recorded-strip-live', { ...OFFERS[0][2], path: '/?at=67.86,20.23&name=Kiruna&lang=en&probe', then: async (p) => {
  const t = await p.evaluate(() => app.state.nights[0].slots.filter((x) => x.live === 0 && x.sun < -12).reduce((a, x) => (x.look.margin > a.look.margin ? x : a)).t), c = await colour(p, new Date(t).toISOString());
  check(c.green > 0.5, `recorded-strip-live: green ${c.green.toFixed(2)} in an hour told by Kp`);
} });
await visit('recorded-address', { ...OFFERS[0][2], path: '/?at=67.86,20.23&replay=2026-12-24&name=Kiruna&lang=en', then: async (p) => {
  check((await stripSays(p)).startsWith('24 December 2026') && (await p.textContent('#storm')) === 'Back to tonight', `recorded-address: "${await stripSays(p)}"`);
  await p.click('#storm');
  await p.waitForTimeout(2500);
  const left = await p.evaluate(() => location.search);
  await p.reload();
  await p.waitForTimeout(5000);
  check(left === '?at=67.86,20.23&name=Kiruna&lang=en' && (await p.textContent('#storm')) !== 'Back to tonight', `recorded-address: ${left} after going back, and tonight after a reload`);
} });
for (const [name, at, lang, says] of [['new-york', '40.71,-74.01', 'en', /^It was day here at the time\.$/], ['ushuaia', '-54.8,-68.3', 'sv', /^Då var det dag här\.$/], ['cape-town', '-33.9,18.4', 'en', /^It did not show here\.$/], ['fairbanks', '64.84,-147.72', 'en', /^It reached overhead/]]) {
  await visit(`recorded-from-${name}`, { ...OFFERS[0][2], path: `/?at=${at}&name=Here&lang=${lang}&replay=2026-12-24`, then: async (p) => {
    const told = await p.textContent('#headline'), entry = await p.click('#past').then(() => p.locator('#nights button').nth(1).textContent());
    check(says.test(told) && entry.startsWith(name === 'fairbanks' ? '23 ' : '24 '), `recorded-from-${name}: "${told}", "${await p.textContent('#detail')}", "${entry}"`);
  } });
}

// Nothing is drawn while nothing in view moves.
const idle = (name, options, still = true) => visit(name, { ...active, ...options, then: async (p) => {
  await p.waitForTimeout(1500);
  const n = await p.evaluate(async () => {
    const r = app.renderer, draw = r.draw;
    let count = 0;
    r.draw = function (s) { count++; return draw.call(this, s); };
    await new Promise((ok) => setTimeout(ok, 2000));
    delete r.draw;
    return count;
  });
  check(still ? n === 0 : n > 20, `${name}: ${n} frames in two seconds`);
} });
await idle('idle-equator', { path: '/?at=0,20&probe' });
await idle('idle-june-day', { ...at('2026-06-21T11:00:00Z'), grid: active.grid.replace(/2026-12-24T05:/g, '2026-06-21T11:'), kp: steady('2026-06-21T09:00:00Z', 4), path: '/?at=63.83,20.26&probe' });
await idle('idle-info-open', { path: '/?at=69.65,18.96&probe', act: (p) => p.click('#about') });
await idle('moving-tromso', { path: '/?at=69.65,18.96&probe' }, false);

await visit('small-phone', { ...storm, phone: true, width: 320, path: '/?at=55.95,-3.19&name=Edinburgh&lang=sv', expect: /^(Titta|Det kan synas svagt|Troligen för svagt)/ });

// Every link and file named in every page, in both languages, leads to a file.
let pages = 0, links = 0;
const dead = [];
for (const f of readdirSync(dist, { recursive: true })) {
  if (!f.endsWith('index.html')) continue;
  pages++;
  const at = `http://x${under}${f.replace(/index\.html$/, '')}`;
  for (const [, to] of readFileSync(new URL(f, dist), 'utf8').matchAll(/<(?:a|link|script|img)\b[^>]*?\s(?:href|src)="([^"]+)"/g)) {
    const u = new URL(to, at);
    if (u.host !== 'x') continue;
    links++;
    if (!lookup(u.pathname)) dead.push(`${f}: ${to}`);
  }
}
check(dead.length === 0, `${links} links in ${pages} pages lead to files under ${under} ${dead.slice(0, 3).join(' | ')}`);
check(missing.length === 0, `nothing asked for was missing ${missing.slice(0, 5).join(' ')}`);

await browser.close();
server.close();
process.exit(bad ? 1 : 0);
