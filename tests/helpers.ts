import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
export const text = (name: string) => gunzipSync(readFileSync(new URL(`../fixtures/${name}.gz`, import.meta.url))).toString();
export const json = (name: string): unknown => JSON.parse(text(name));
