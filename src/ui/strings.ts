import type { Answer } from '../core/outlook.ts';

export interface Said { headline: string; detail: string }
export interface Strings {
  code: 'en' | 'sv';
  locale: string;
  where: string;
  locate: string;
  noLocation: string;
  sky: string;
  globe: string;
  eye: string;
  camera: string;
  eyeTip: string;
  cameraTip: string;
  info: string;
  close: string;
  now: string;
  live: string;
  forecast: string;
  tonight: string;
  morning: string;
  near(name: string): string;
  compass: string[]; // N NE E SE S SW W NW
  fists(degrees: number): string;
  chance(n: number): string;
  cloud: string;
  viewLimit: string;
  mapTime(time: string): string;
  replayTime(date: string, time: string): string;
  fromMap: string;
  fromKp: string;
  down: Said;
  replays: string;
  backToLive: string;
  replayName(date: string, kp: number): string;
  darkFrom(date: string): string;
  daylight: Said;
  noGrid: string;
  noKp: string;
  noCloud: string;
  working: string;
  support: string;
  tours(place: string): string;
  answer(a: Answer, time: (t: number) => string, night: (i: number) => string, morning: boolean): Said;
}

const EN_DIR = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const SV_DIR = ['norr', 'nordost', 'öster', 'sydost', 'söder', 'sydväst', 'väster', 'nordväst'];
const compassPoint = (az: number) => Math.round((((az % 360) + 360) % 360) / 45) % 8;
/** Degrees people can use: whole fives, and "under 5" is still about 5. */
export const five = (x: number) => Math.max(5, Math.round(x / 5) * 5);
/** 15 degrees is 1½ fists. */
const whole = (d: number) => `${Math.floor(d / 10)}${d % 10 ? '½' : ''}`;
export const outOfTen = (c: number) => Math.min(9, Math.max(c > 0.02 ? 1 : 0, Math.round(c * 10)));

export const en: Strings = {
  code: 'en',
  locale: 'en-GB',
  where: 'Where are you?',
  locate: 'Use my location',
  noLocation: 'Your browser did not share a location. Search, or click the globe.',
  sky: 'Your sky',
  globe: 'The globe',
  eye: 'Eye',
  camera: 'Camera',
  eyeTip: 'As a dark-adapted eye would see it: faint aurora looks grey',
  cameraTip: 'As a phone or camera on a few seconds of exposure would see it',
  info: 'About the data',
  close: 'Close',
  now: 'Now',
  live: 'live',
  forecast: 'forecast',
  tonight: 'Tonight',
  morning: 'This morning',
  near: (n) => `Near ${n}`,
  compass: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  fists: (d) => (d === 5 ? 'Half a fist, 5°' : `${whole(d)} ${d === 10 ? 'fist' : 'fists'}, ${d}°`),
  chance: (n) => (n >= 9 ? '9 in 10' : n <= 0 ? 'no chance' : `${n} in 10`),
  cloud: 'cloud',
  viewLimit: 'Can be seen from here',
  mapTime: (t) => `The aurora at ${t}`,
  replayTime: (d, t) => `NOAA’s map from ${d}, ${t}`,
  fromMap: 'NOAA’s map',
  fromKp: 'modelled from the measured Kp',
  down: { headline: 'NOAA is not answering.', detail: 'Without its data there is nothing to go on. This page keeps trying.' },
  replays: 'Past nights',
  backToLive: 'Back to tonight',
  replayName: (d, kp) => `${d}, Kp ${kp}`,
  darkFrom: (d) => `Dark enough again from about ${d}.`,
  daylight: { headline: 'It was day here at the time.', detail: '' },
  noGrid: 'NOAA’s live map is not answering, so this is drawn from the Kp forecast.',
  noKp: 'NOAA’s forecast is not answering. The nights ahead assume an ordinary Kp of 2.',
  noCloud: 'No cloud forecast right now.',
  working: 'Reading the sky',
  support: 'Support this site',
  tours: (p) => `Guided aurora trips near ${p}`,
  answer(a, time, night, morning) {
    const when = morning ? 'this morning' : 'tonight';
    const dir = EN_DIR[compassPoint(a.az)];
    const span = a.to <= a.from ? 'now' : a.now ? `now, until ${time(a.to)}` : `${time(a.from)} to ${time(a.to)}`;
    const detail: string[] = [];
    const later = a.better !== null ? `${night(a.better)} looks better.` : '';
    if (a.outcome === 'light') return { headline: `It does not get dark enough here ${when}.`, detail: later };
    if (a.outcome === 'none' || (a.outcome !== 'camera' && a.chance < 0.05 && a.cloud !== 'most')) {
      return { headline: `Not from here ${when}.`, detail: ['The aurora stays too far away.', later].filter(Boolean).join(' ') };
    }
    const height = a.outcome === 'overhead'
      ? 'It should reach overhead.'
      : a.top > a.el * 1.8 && a.top >= 25
        ? `Brightest about ${five(a.el)} degrees up in the ${dir}, reaching ${a.top >= 85 ? 'overhead' : five(a.top)}.`
        : `Low, about ${five(a.el)} degrees up in the ${dir}.`;
    if (a.cloud === 'most') {
      detail.push(a.outcome === 'camera' ? 'It would be faint even in a clear sky.' : `Behind the cloud: ${height[0].toLowerCase()}${height.slice(1)}`);
      if (later) detail.push(later);
      return { headline: `Cloud will probably hide it ${when}.`, detail: detail.join(' ') };
    }
    if (a.outcome === 'camera') {
      detail.push(`Point it ${dir}, ${a.now ? 'now' : `around ${time(a.at)}`}. Too faint for the eye.`);
    } else {
      detail.push(height);
      detail.push(`About ${outOfTen(a.chance)} in 10.`);
    }
    if (a.cloud === 'some') detail.push('Cloud may hide it.');
    if (a.moon) detail.push('Moonlight will wash out the faint parts.');
    if (later) detail.push(later);
    const headline = a.outcome === 'camera' ? `Only a camera will catch it ${when}.`
      : a.outcome === 'overhead' ? `Look up ${span}.`
        : `Look ${dir} ${span}.`;
    return { headline, detail: detail.join(' ') };
  },
};

export const sv: Strings = {
  code: 'sv',
  locale: 'sv-SE',
  where: 'Var är du?',
  locate: 'Använd min plats',
  noLocation: 'Webbläsaren delade ingen plats. Sök, eller klicka på jordklotet.',
  sky: 'Din himmel',
  globe: 'Jordklotet',
  eye: 'Öga',
  camera: 'Kamera',
  eyeTip: 'Som ett mörkervant öga ser det: svagt norrsken ser grått ut',
  cameraTip: 'Som en telefon eller kamera med några sekunders exponering ser det',
  info: 'Om uppgifterna',
  close: 'Stäng',
  now: 'Nu',
  live: 'just nu',
  forecast: 'prognos',
  tonight: 'I natt',
  morning: 'Denna morgon',
  near: (n) => `Nära ${n}`,
  compass: ['N', 'NO', 'O', 'SO', 'S', 'SV', 'V', 'NV'],
  fists: (d) => (d === 5 ? 'En halv knytnäve, 5°' : `${whole(d)} ${d === 10 ? 'knytnäve' : 'knytnävar'}, ${d}°`),
  chance: (n) => (n >= 9 ? '9 av 10' : n <= 0 ? 'ingen chans' : `${n} av 10`),
  cloud: 'moln',
  viewLimit: 'Kan ses härifrån',
  mapTime: (t) => `Norrskenet klockan ${t}`,
  replayTime: (d, t) => `NOAA:s karta från ${d}, ${t}`,
  fromMap: 'NOAA:s karta',
  fromKp: 'beräknat från uppmätt Kp',
  down: { headline: 'NOAA svarar inte.', detail: 'Utan deras data finns inget att gå på. Sidan fortsätter försöka.' },
  replays: 'Tidigare nätter',
  backToLive: 'Tillbaka till i natt',
  replayName: (d, kp) => `${d}, Kp ${String(kp).replace('.', ',')}`,
  darkFrom: (d) => `Mörkt nog igen från omkring ${d}.`,
  daylight: { headline: 'Det var dag här då.', detail: '' },
  noGrid: 'NOAA:s karta svarar inte, så bilden bygger på Kp-prognosen.',
  noKp: 'NOAA:s prognos svarar inte. Nätterna framåt räknar med ett vanligt Kp på 2.',
  noCloud: 'Ingen molnprognos just nu.',
  working: 'Läser himlen',
  support: 'Stöd sidan',
  tours: (p) => `Guidade norrskensturer nära ${p}`,
  answer(a, time, night, morning) {
    const when = morning ? 'nu på morgonen' : 'i natt';
    const dir = SV_DIR[compassPoint(a.az)];
    const span = a.to <= a.from ? 'nu' : a.now ? `nu, fram till ${time(a.to)}` : `mellan ${time(a.from)} och ${time(a.to)}`;
    const later = a.better !== null ? `${night(a.better)} ser bättre ut.` : '';
    const detail: string[] = [];
    if (a.outcome === 'light') return { headline: `Det blir inte tillräckligt mörkt här ${when}.`, detail: later };
    if (a.outcome === 'none' || (a.outcome !== 'camera' && a.chance < 0.05 && a.cloud !== 'most')) {
      return { headline: `Inte härifrån ${when}.`, detail: ['Norrskenet håller sig för långt bort.', later].filter(Boolean).join(' ') };
    }
    const height = a.outcome === 'overhead'
      ? 'Det bör nå rakt över dig.'
      : a.top > a.el * 1.8 && a.top >= 25
        ? `Starkast omkring ${five(a.el)} grader upp i ${dir}, och når ${a.top >= 85 ? 'rakt över dig' : five(a.top)}.`
        : `Lågt, omkring ${five(a.el)} grader upp i ${dir}.`;
    if (a.cloud === 'most') {
      detail.push(a.outcome === 'camera' ? 'Det vore svagt även med klar himmel.' : `Bakom molnen: ${height[0].toLowerCase()}${height.slice(1)}`);
      if (later) detail.push(later);
      return { headline: `Moln döljer det troligen ${when}.`, detail: detail.join(' ') };
    }
    if (a.outcome === 'camera') {
      detail.push(`Rikta den mot ${dir}, ${a.now ? 'nu' : `omkring ${time(a.at)}`}. För svagt för ögat.`);
    } else {
      detail.push(height);
      detail.push(`Ungefär ${outOfTen(a.chance)} av 10.`);
    }
    if (a.cloud === 'some') detail.push('Moln kan dölja det.');
    if (a.moon) detail.push('Månljuset tar de svaga delarna.');
    if (later) detail.push(later);
    const headline = a.outcome === 'camera' ? `Bara en kamera fångar det ${when}.`
      : a.outcome === 'overhead' ? `Titta uppåt ${span}.`
        : `Titta mot ${dir} ${span}.`;
    return { headline, detail: detail.join(' ') };
  },
};

export const pick = (lang: string | null): Strings => (lang?.toLowerCase().startsWith('sv') ? sv : en);
