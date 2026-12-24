import { base } from '../data.ts';

// Place names from GeoNames, loaded when the field is first used.
export interface Place { name: string; cc: string; lat: number; lon: number; tz: string }
interface File { zones: string[]; countries: string[]; places: [string, string | 0, number, number, number, number][] }

let data: Promise<{ file: File; keys: string[] }> | null = null;
export const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ð/g, 'd').replace(/þ/g, 'th').replace(/ł/g, 'l').replace(/ß/g, 'ss');

export function loadPlaces(): Promise<{ file: File; keys: string[] }> {
  data ??= fetch(`${base}data/places.json`)
    .then((r) => { if (!r.ok) throw new Error('places ' + r.status); return r.json() as Promise<File>; })
    .then((file) => ({ file, keys: file.places.map((p) => fold(p[0]) + (p[1] ? '|' + fold(p[1]) : '')) }));
  data.catch(() => { data = null; });
  return data;
}
const toPlace = (f: File, i: number): Place => {
  const [name, , c, z, lat, lon] = f.places[i];
  return { name, cc: f.countries[c], tz: f.zones[z], lat: lat / 100, lon: lon / 100 };
};

/** Largest places first: those that start with the words, then those that contain them. */
export async function find(text: string, max = 7): Promise<Place[]> {
  const q = fold(text.trim());
  if (!q) return [];
  const { file, keys } = await loadPlaces(), a: number[] = [], b: number[] = [];
  for (let i = 0; i < keys.length && a.length < max; i++) {
    if (keys[i].startsWith(q) || keys[i].includes('|' + q)) a.push(i);
    else if (b.length < max && keys[i].includes(' ' + q)) b.push(i);
  }
  return [...a, ...b].slice(0, max).map((i) => toPlace(file, i));
}

/** The nearest named place, and how far away it is in km. */
export async function nearest(lat: number, lon: number): Promise<{ place: Place; km: number }> {
  const { file } = await loadPlaces(), r = Math.PI / 180, c = Math.cos(lat * r);
  let best = 0, low = Infinity;
  file.places.forEach((p, i) => {
    const y = p[4] / 100 - lat, x = ((((p[5] / 100 - lon) % 360) + 540) % 360 - 180) * c, d = x * x + y * y;
    if (d < low) { low = d; best = i; }
  });
  return { place: toPlace(file, best), km: Math.sqrt(low) * 111.2 };
}
