import { config } from './config.ts';
import { parseKp, parseMetNorway, type CloudStep, type KpStep } from './core/feeds.ts';
import { Grid, LATS, LONS, parseOvation } from './core/ovation.ts';
import type { Assets } from './view/renderer.ts';

/** The site's own root. Pages for single places sit two or three folders down. */
export const base = new URL(document.documentElement.dataset.root ?? './', location.href).href;

async function get(url: string): Promise<Response> {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r;
}

export async function loadAssets(): Promise<Assets> {
  const buf = async (n: string) => (await get(`${base}data/${n}`)).arrayBuffer();
  const image = new Image();
  image.src = `${base}data/land.png`;
  const [stars, coast, lights] = await Promise.all([buf('stars.bin'), buf('coast.bin'), buf('lights.bin'), image.decode()]);
  return { stars: new Float32Array(stars), coast: new Int16Array(coast), lights: new Int16Array(lights), land: image };
}

export interface Live { grid: Grid | null; kp: KpStep[]; speed: number | null; bz: number | null; at: number }

export async function loadLive(): Promise<Live> {
  const json = (p: string) => get(config.noaaUrl + p).then((r) => r.json());
  const [grid, kp, speed, mag] = await Promise.allSettled([
    json('json/ovation_aurora_latest.json').then(parseOvation),
    json('products/noaa-planetary-k-index-forecast.json').then(parseKp),
    json('products/summary/solar-wind-speed.json'),
    json('products/summary/solar-wind-mag-field.json'),
  ]);
  const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === 'fulfilled' ? r.value : null);
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    grid: ok(grid),
    kp: ok(kp) ?? [],
    speed: num((ok(speed) as { proton_speed?: number }[] | null)?.[0]?.proton_speed),
    bz: num((ok(mag) as { bz_gsm?: number }[] | null)?.[0]?.bz_gsm),
    at: Date.now(),
  };
}

/** Where cloud cover comes from. Swap this object to change the provider. */
export interface Weather { name: string; clouds(lat: number, lon: number): Promise<CloudStep[]> }

export const metNorway: Weather = {
  name: 'MET Norway',
  async clouds(lat, lon) {
    // Two decimals: about a kilometre, kind to their cache, and vague about the person.
    const q = `?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, key = 'cloud' + q;
    try {
      const old = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { at: number; steps: CloudStep[] } | null;
      if (old && Date.now() - old.at < 30 * 60000) return old.steps;
    } catch { /* storage may be closed */ }
    const steps = parseMetNorway(await (await get(config.weatherUrl + q)).json());
    try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), steps })); } catch { /* same */ }
    return steps;
  },
};

export interface Replay {
  id: string;
  frames: { t: number; made: number; cells: Uint8Array }[];
  kp: KpStep[];
}
/** `at` is the time of the first map. */
export interface ReplayInfo { id: string; date: string; kp: number; frames: number; at: number }

export const loadReplays = async (): Promise<ReplayInfo[]> => (await get(`${base}data/replay/index.json`)).json();

/** Recorded grids are stored one below the other in a grey PNG. */
export async function loadReplay(id: string): Promise<Replay> {
  const meta = await (await get(`${base}data/replay/${id}.json`)).json() as { frames: [number, number][]; kp: [number, number][] };
  const image = new Image();
  image.src = `${base}data/replay/${id}.png`;
  await image.decode();
  const c = document.createElement('canvas');
  c.width = LONS;
  c.height = LATS;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const frames = meta.frames.map(([t, made], i) => {
    g.drawImage(image, 0, -i * LATS);
    const px = g.getImageData(0, 0, LONS, LATS).data, cells = new Uint8Array(LONS * LATS);
    for (let k = 0; k < cells.length; k++) cells[k] = Math.round(px[k * 4] / 2.5);
    return { t, made, cells };
  });
  return { id, frames, kp: meta.kp.map(([t, kp]) => ({ t, kp, forecast: false })) };
}
