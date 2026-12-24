// Reading the other live files: Kp, solar wind and cloud.
export interface KpStep { t: number; kp: number; forecast: boolean } // t is the start of three hours
export interface CloudStep { t: number; cover: number } // cover from 0 to 1
export interface Wind { t: number; speed: number | null; bt: number | null; bz: number | null }

const HOUR = 3600000;
const utc = (s: string) => Date.parse(/Z$/.test(s) ? s : s + 'Z');

export function parseKp(json: unknown): KpStep[] {
  if (!Array.isArray(json)) throw new Error('Kp file is not a list');
  const out = (json as { time_tag: string; kp: number; observed: string }[])
    .map((r) => ({ t: utc(r.time_tag), kp: Number(r.kp), forecast: r.observed !== 'observed' }))
    .filter((r) => Number.isFinite(r.t) && Number.isFinite(r.kp))
    .sort((a, b) => a.t - b.t);
  if (!out.length) throw new Error('Kp file is empty');
  return out;
}

/** Kp at a time, eased between the middles of its three-hour steps. Beyond: the file says nothing about that time. */
export function kpAt(steps: KpStep[], t: number): { kp: number; beyond: boolean } {
  const mid = (i: number) => steps[i].t + 1.5 * HOUR;
  const last = steps.length - 1;
  if (last < 0) return { kp: 2, beyond: true };
  if (t >= mid(last)) return { kp: steps[last].kp, beyond: t > steps[last].t + 3 * HOUR };
  if (t <= mid(0)) return { kp: steps[0].kp, beyond: t < steps[0].t };
  let i = 0;
  while (mid(i + 1) < t) i++;
  const f = (t - mid(i)) / (mid(i + 1) - mid(i));
  return { kp: steps[i].kp * (1 - f) + steps[i + 1].kp * f, beyond: false };
}

export function parseMetNorway(json: unknown): CloudStep[] {
  const series = (json as { properties?: { timeseries?: unknown } })?.properties?.timeseries;
  if (!Array.isArray(series)) throw new Error('Forecast has no time series');
  return (series as { time: string; data: { instant: { details: { cloud_area_fraction?: number } } } }[])
    .filter((s) => Number.isFinite(s.data?.instant?.details?.cloud_area_fraction))
    .map((s) => ({ t: Date.parse(s.time), cover: s.data.instant.details.cloud_area_fraction! / 100 }));
}

/** Cloud cover at a time, or null outside the forecast. */
export function cloudAt(steps: CloudStep[], t: number): number | null {
  if (!steps.length || t < steps[0].t - HOUR || t > steps[steps.length - 1].t) return null;
  let i = 0;
  while (i < steps.length - 2 && steps[i + 1].t < t) i++;
  const a = steps[i], b = steps[i + 1] ?? a;
  const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
  return a.cover * (1 - f) + b.cover * f;
}

/** How old each source may be before the page says so. */
export const LIMITS = { map: 2 * HOUR, kp: 12 * HOUR, cloud: 6 * HOUR };
/** The end of the last measured step in the Kp file, which says how fresh the file is. */
export function kpMeasuredTo(steps: KpStep[]): number | null {
  let last: number | null = null;
  for (const s of steps) if (!s.forecast) last = s.t + 3 * HOUR;
  return last;
}
