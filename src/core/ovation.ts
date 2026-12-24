// NOAA's OVATION grid: one value for each whole degree, from 0 to 100.
import { clamp } from './geo.ts';

/** Anything that can say how strong the aurora is above a point on the ground. */
export interface Field {
  /** NOAA's scale, 0 to 100, over a latitude and longitude in degrees. */
  at(lat: number, lon: number): number;
}

export const LONS = 360, LATS = 181;

export class Grid implements Field {
  readonly cells: Uint8Array;
  /** The time the grid is for, and the time of the solar wind it was made from. */
  readonly validAt: number;
  readonly madeFrom: number;
  constructor(cells: Uint8Array, validAt: number, madeFrom: number) {
    this.cells = cells;
    this.validAt = validAt;
    this.madeFrom = madeFrom;
  }
  at(lat: number, lon: number): number {
    const x = ((lon % 360) + 360) % 360, y = clamp(lat + 90, 0, 180);
    const x0 = Math.floor(x), y0 = Math.min(179, Math.floor(y)), fx = x - x0, fy = y - y0;
    const a = x0 % 360, b = (x0 + 1) % 360, c = this.cells;
    const lo = c[y0 * LONS + a] * (1 - fx) + c[y0 * LONS + b] * fx;
    const hi = c[(y0 + 1) * LONS + a] * (1 - fx) + c[(y0 + 1) * LONS + b] * fx;
    return lo * (1 - fy) + hi * fy;
  }
}

const time = (s: unknown): number => {
  const t = Date.parse(String(s));
  if (Number.isNaN(t)) throw new Error('OVATION file has no readable time');
  return t;
};

export function parseOvation(json: unknown): Grid {
  const d = json as Record<string, unknown>;
  const list = d?.coordinates;
  if (!Array.isArray(list) || list.length < LONS * LATS) throw new Error('OVATION file is not a full grid');
  const cells = new Uint8Array(LONS * LATS);
  let seen = 0;
  for (const c of list as number[][]) {
    const [lon, lat, v] = c;
    const i = (lat + 90) * LONS + (((lon % 360) + 360) % 360);
    if (!Number.isInteger(i) || i < 0 || i >= cells.length || !Number.isFinite(v)) throw new Error('OVATION cell out of range');
    cells[i] = clamp(Math.round(v), 0, 100);
    seen++;
  }
  if (seen < cells.length) throw new Error('OVATION file has gaps');
  // The files also carry a false band along the equator, up to 16 in a storm: it
  // is where the two hemispheres are joined. No aurora is modelled there.
  cells.fill(0, (90 - 25) * LONS, (90 + 25 + 1) * LONS);
  // The files carry stray values in the row at each pole itself. They are far
  // from any oval, so take the row beside it.
  for (const [row, from] of [[0, 1], [180, 179]]) {
    cells.copyWithin(row * LONS, from * LONS, (from + 1) * LONS);
  }
  return new Grid(cells, time(d['Forecast Time']), time(d['Observation Time']));
}

/**
 * Energy flux in mW per square metre from NOAA's value. NOAA builds the value as
 * 10 + 8 x flux (Case et al. 2016), so 10 is where it fades to nothing. The files
 * run smoothly on down to 0, so the last part here tapers instead of stopping.
 */
export const flux = (value: number) => (value > 12 ? (value - 10) / 8 : 0.25 * (value / 12) ** 3);

/** Total power over one hemisphere in gigawatts, to compare with NOAA's own figure. */
export function hemisphericPower(g: Grid, north: boolean): number {
  const cell = (Math.PI / 180) ** 2 * 6371000 ** 2;
  let watts = 0;
  for (let lat = 30; lat < 90; lat++) {
    for (let lon = 0; lon < 360; lon++) {
      const v = g.cells[((north ? lat : -lat) + 90) * LONS + lon];
      if (v > 10) watts += ((v - 10) / 8) * 1e-3 * cell * Math.cos((lat * Math.PI) / 180);
    }
  }
  return watts / 1e9;
}
