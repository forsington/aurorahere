#!/usr/bin/env node
// Saves the live NOAA files every 15 minutes, gzipped, for tests and the replay.
//   node pipeline/record.mjs [hours]
// Each round goes to fixtures/recorded/<UTC time>/. The minute-by-minute solar
// wind files hold a full day each, so they are saved once every 12 hours.
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'recorded');
const base = 'https://services.swpc.noaa.gov/';
const every = 15 * 60 * 1000;
const end = Date.now() + Number(process.argv[2] ?? 72) * 3600 * 1000;
const small = [
  'json/ovation_aurora_latest.json',
  'products/noaa-planetary-k-index-forecast.json',
  'products/summary/solar-wind-speed.json',
  'products/summary/solar-wind-mag-field.json',
  'text/aurora-nowcast-hemi-power.txt',
];
const daily = ['json/rtsw/rtsw_mag_1m.json', 'json/rtsw/rtsw_wind_1m.json'];
let round = 0;

async function tick() {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '') + 'Z';
  const dir = join(out, stamp);
  mkdirSync(dir, { recursive: true });
  const urls = round % 48 === 0 ? [...small, ...daily] : small;
  let ok = 0;
  for (const u of urls) {
    try {
      const r = await fetch(base + u, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const body = Buffer.from(await r.arrayBuffer());
      if (u.endsWith('.json')) JSON.parse(body.toString());
      writeFileSync(join(dir, u.split('/').pop() + '.gz'), gzipSync(body, { level: 9 }));
      ok++;
    } catch (e) {
      appendFileSync(join(out, 'errors.log'), `${stamp} ${u} ${e.message}\n`);
    }
  }
  console.log(stamp, ok + '/' + urls.length);
  round++;
}
while (Date.now() < end) {
  const next = Date.now() + every;
  await tick();
  await new Promise((r) => setTimeout(r, Math.max(0, next - Date.now())));
}
