import type { Answer } from '../core/outlook.ts';

export interface Said { headline: string; detail: string }
/** What a sentence needs besides the answer itself. */
export interface Telling {
  time(t: number): string; // HH:MM at the place
  night(i: number): string;
  morning: boolean; // the night in question is nearly over
  past: boolean; // a night that is over
}
export interface Strings {
  code: 'en' | 'sv';
  locale: string;
  where: string;
  locate: string;
  noLocation: string;
  noPlace: string;
  noPlaces: string;
  sky: string;
  globe: string;
  eye: string;
  camera: string;
  sight: string;
  eyeTip: string;
  cameraTip: string;
  info: string;
  close: string;
  now: string;
  forecast: string;
  noForecast: string;
  tonight: string;
  evening: string;
  morning: string;
  near(name: string): string;
  compass: string[]; // N NE E SE S SW W NW
  fists(degrees: number): string;
  /** A step on a fixed scale of words. The number behind it has not been tested, so it is not shown. */
  chance(c: number): string;
  ifClear: string;
  cameraOnly: string;
  cloud: string;
  viewLimit: string;
  mapTime(date: string, time: string): string;
  modelTime(date: string, time: string): string;
  replayTime(date: string, time: string): string;
  fromMap: string;
  fromKp: string;
  down: Said;
  stale(date: string, time: string): Said;
  replays: string;
  backToLive: string;
  replayName(date: string, kp: string): string;
  darkFrom(date: string): string;
  daylight: Said;
  noGrid: string;
  oldGrid(date: string, time: string): string;
  noKp: string;
  oldKp(date: string, time: string): string;
  noCloud: string;
  oldCloud(date: string, time: string): string;
  drawnShort: string;
  tours(country: string, cc: string): string;
  answer(a: Answer, tell: Telling): Said;
}

const EN_DIR = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const SV_DIR = ['norr', 'nordost', 'öster', 'sydost', 'söder', 'sydväst', 'väster', 'nordväst'];
const compassPoint = (az: number) => Math.round((((az % 360) + 360) % 360) / 45) % 8;
/** Degrees people can use: whole fives, and "under 5" is still about 5. */
export const five = (x: number) => Math.max(5, Math.round(x / 5) * 5);
/** 15 degrees is 1½ fists. */
const whole = (d: number) => `${Math.floor(d / 10)}${d % 10 ? '½' : ''}`;
/** Where one word for the chance ends and the next begins. */
const words = (c: number, w: [string, string, string, string]) => (c >= 0.6 ? w[0] : c >= 0.3 ? w[1] : c >= 0.05 ? w[2] : w[3]);
const capital = (x: string) => x[0].toUpperCase() + x.slice(1);
const small = (x: string) => x[0].toLowerCase() + x.slice(1);
const join = (...x: (string | false)[]) => x.filter(Boolean).join(' ');

export const en: Strings = {
  code: 'en',
  locale: 'en-GB',
  where: 'Where are you?',
  locate: 'Use my location',
  noLocation: 'Your browser did not share a location. Search, or click the globe.',
  noPlace: 'No place found by that name.',
  noPlaces: 'The list of places could not be loaded.',
  sky: 'Your sky',
  globe: 'The globe',
  eye: 'Eye',
  camera: 'Camera',
  sight: 'Seen by',
  eyeTip: 'As a dark-adapted eye would see it: faint aurora looks grey',
  cameraTip: 'As a phone or camera on a few seconds of exposure would see it',
  info: 'About the data',
  close: 'Close',
  now: 'Now',
  forecast: 'forecast',
  noForecast: 'no forecast',
  tonight: 'Tonight',
  evening: 'Tonight',
  morning: 'This morning',
  near: (n) => `Near ${n}`,
  compass: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  fists: (d) => (d === 5 ? 'Half a fist, 5°' : `${whole(d)} ${d === 10 ? 'fist' : 'fists'}, ${d}°`),
  chance: (c) => words(c, ['good chance', 'fair chance', 'slim chance', 'hardly any chance']),
  ifClear: 'if clear',
  cameraOnly: 'camera only',
  cloud: 'cloud',
  viewLimit: 'Can be seen from here',
  mapTime: (d, t) => `NOAA’s map for ${d}, ${t}`,
  modelTime: (d, t) => `From NOAA’s Kp forecast for ${d}, ${t}`,
  replayTime: (d, t) => `NOAA’s map from ${d}, ${t}`,
  fromMap: 'NOAA’s map',
  fromKp: 'modelled from the measured Kp',
  down: { headline: 'NOAA is not answering.', detail: 'Without its data there is nothing to go on. This page keeps trying.' },
  stale: (d, t) => ({ headline: 'NOAA’s data is out of date.', detail: `The newest is from ${d}, ${t}, too old to say anything about now. This page keeps trying.` }),
  replays: 'Past nights',
  backToLive: 'Back to tonight',
  replayName: (d, kp) => `${d}, Kp ${kp}`,
  darkFrom: (d) => `Dark enough again from about ${d}.`,
  daylight: { headline: 'It was day here at the time.', detail: '' },
  noGrid: 'NOAA’s live map is not answering, so this is drawn from the Kp forecast.',
  oldGrid: (d, t) => `NOAA’s newest map is from ${d}, ${t}, so this is drawn from the Kp forecast.`,
  noKp: 'NOAA’s Kp forecast is not answering, so there is only the map for the next few hours.',
  oldKp: (d, t) => `NOAA’s Kp forecast has not been updated since ${d}, ${t}.`,
  noCloud: 'No cloud forecast right now.',
  oldCloud: (d, t) => `The cloud forecast is from ${d}, ${t}.`,
  drawnShort: 'Drawn curtains',
  tours: (c) => `Guided aurora trips in ${c} (paid link)`,
  answer(a, { time, night, morning, past }) {
    const when = morning ? 'this morning' : 'tonight', dir = EN_DIR[compassPoint(a.az)];
    const range = `${time(a.from)} to ${time(a.to)}`, single = a.to - a.from < 60000;
    const later = a.better !== null && `${night(a.better)} looks better.`;
    const el = five(a.el), top = five(a.top);
    if (past) {
      const clear = 'Cloud is left out here.';
      if (a.outcome === 'light') return { headline: 'It did not get dark enough here.', detail: '' };
      if (a.outcome === 'none' || a.outcome === 'unknown') return { headline: 'It did not reach here.', detail: a.drowned ? 'The sky was too light.' : 'The aurora stayed too far away.' };
      const hours = single ? `at ${time(a.at)}` : range;
      if (a.outcome === 'camera') return { headline: `Too faint for the eye, ${hours}.`, detail: `A camera might have caught a glow in the ${dir}. ${clear}` };
      return {
        headline: a.outcome === 'overhead' ? `It reached overhead, ${hours}.` : `It stood in the ${dir}, ${hours}.`,
        detail: join(a.outcome !== 'overhead' && (top > el ? `Brightest about ${el} degrees up, reaching ${a.top >= 85 ? 'overhead' : `${top} degrees`}.` : `About ${el} degrees up.`), clear),
      };
    }
    const span = single ? (a.now ? 'now' : `around ${time(a.at)}`) : a.now ? `now, until ${time(a.to)}` : range;
    if (a.outcome === 'unknown') return { headline: `No forecast for ${when}.`, detail: 'NOAA’s Kp forecast does not reach that far.' };
    if (a.outcome === 'light') return { headline: `It does not get dark enough here ${when}.`, detail: join(later) };
    if (a.outcome === 'none') return { headline: `Not from here ${when}.`, detail: join(a.drowned ? 'The sky stays too light for it.' : 'The aurora stays too far away.', later) };
    const height = a.outcome === 'overhead' ? 'It should reach overhead.'
      : a.top > a.el * 1.8 && a.top >= 25 ? `Brightest about ${el} degrees up in the ${dir}, reaching ${a.top >= 85 ? 'overhead' : `${top} degrees`}.`
        : `${el < 20 ? 'Low, about' : 'About'} ${el} degrees up in the ${dir}.`;
    if (a.hidden) {
      return {
        headline: `Cloud will probably hide it ${when}.`,
        detail: join(a.outcome === 'camera' ? 'It would be too faint for the eye even in a clear sky.' : `Behind the cloud: ${small(height)}`,
          a.spell !== null && a.outcome !== 'camera' && `A clear spell around ${time(a.spell)}, when it will be faint.`, later),
      };
    }
    const sky = a.cloud === null && 'if the sky stays clear';
    if (a.outcome === 'camera') {
      return {
        headline: `Too faint for the eye ${when}.`,
        detail: join(`A camera may catch a glow${a.el < 25 ? ' low' : ''} in the ${dir} ${a.now ? 'now' : `around ${time(a.at)}`}${sky ? `, ${sky}` : ''}.`, a.cloud === 'some' && 'Cloud may hide it.', later),
      };
    }
    return {
      headline: a.outcome === 'overhead' ? `Look up ${span}.` : `Look ${dir} ${span}.`,
      detail: join(height, `${capital(en.chance(a.chance))} of seeing it${sky ? `, ${sky}` : ''}.`,
        a.missed ? 'Cloud will probably hide the brightest hours.' : a.cloud === 'some' && 'Cloud may hide it.',
        a.moon && 'Moonlight will wash out the faint parts.', later),
    };
  },
};

export const sv: Strings = {
  code: 'sv',
  locale: 'sv-SE',
  where: 'Var är du?',
  locate: 'Använd min plats',
  noLocation: 'Webbläsaren delade ingen plats. Sök, eller klicka på jordklotet.',
  noPlace: 'Hittar ingen plats med det namnet.',
  noPlaces: 'Det gick inte att hämta listan över platser.',
  sky: 'Din himmel',
  globe: 'Jordklotet',
  eye: 'Öga',
  camera: 'Kamera',
  sight: 'Sett med',
  eyeTip: 'Som ett mörkervant öga ser det: svagt norrsken ser grått ut',
  cameraTip: 'Som en telefon eller kamera med några sekunders exponering ser det',
  info: 'Om källorna',
  close: 'Stäng',
  now: 'Nu',
  forecast: 'prognos',
  noForecast: 'prognos saknas',
  tonight: 'I natt',
  evening: 'I kväll och i natt',
  morning: 'Nu på morgonen',
  near: (n) => `Nära ${n}`,
  compass: ['N', 'NO', 'O', 'SO', 'S', 'SV', 'V', 'NV'],
  fists: (d) => (d === 5 ? 'En halv knytnäve, 5°' : `${whole(d)} ${d === 10 ? 'knytnäve' : 'knytnävar'}, ${d}°`),
  chance: (c) => words(c, ['god chans', 'viss chans', 'liten chans', 'knappt någon chans']),
  ifClear: 'om det är klart',
  cameraOnly: 'bara med kamera',
  cloud: 'moln',
  viewLimit: 'Kan ses härifrån',
  mapTime: (d, t) => `NOAA:s karta för ${d} kl. ${t}`,
  modelTime: (d, t) => `Enligt NOAA:s Kp-prognos för ${d} kl. ${t}`,
  replayTime: (d, t) => `NOAA:s karta från ${d} kl. ${t}`,
  fromMap: 'NOAA:s karta',
  fromKp: 'beräknat från uppmätt Kp',
  down: { headline: 'NOAA svarar inte.', detail: 'Utan deras data går det inte att säga något. Sidan fortsätter att försöka.' },
  stale: (d, t) => ({ headline: 'NOAA:s uppgifter är inaktuella.', detail: `De senaste är från ${d} kl. ${t}, för gamla för att säga något om läget nu. Sidan fortsätter att försöka.` }),
  replays: 'Tidigare nätter',
  backToLive: 'Tillbaka till nu',
  replayName: (d, kp) => `${d}, Kp ${kp}`,
  darkFrom: (d) => `Mörkt nog igen från omkring ${d}.`,
  daylight: { headline: 'Det var dag här då.', detail: '' },
  noGrid: 'NOAA:s karta svarar inte, så bilden bygger på Kp-prognosen.',
  oldGrid: (d, t) => `NOAA:s senaste karta är från ${d} kl. ${t}, så bilden bygger på Kp-prognosen.`,
  noKp: 'NOAA:s Kp-prognos svarar inte, så det finns bara kartan för de närmaste timmarna.',
  oldKp: (d, t) => `NOAA:s Kp-prognos har inte uppdaterats sedan ${d} kl. ${t}.`,
  noCloud: 'Ingen molnprognos just nu.',
  oldCloud: (d, t) => `Molnprognosen är från ${d} kl. ${t}.`,
  drawnShort: 'Tecknade draperier',
  tours: (c, cc) => `Guidade norrskensturer ${cc === 'IS' || cc === 'GL' ? 'på' : 'i'} ${c} (annonslänk)`,
  answer(a, { time, night, morning, past }) {
    const hour = (t: number) => Number(time(t).slice(0, 2)), late = (t: number) => hour(t) >= 15;
    // Swedish evenings are not nights: a window is named by when it falls.
    const when = morning ? 'nu på morgonen' : a.outcome === 'low' || a.outcome === 'high' || a.outcome === 'overhead' || a.outcome === 'camera'
      ? late(a.from) ? (late(a.to) ? 'i kväll' : 'i kväll och i natt') : 'i natt' : 'i natt';
    const dir = SV_DIR[compassPoint(a.az)], single = a.to - a.from < 60000;
    const range = `mellan ${time(a.from)} och ${time(a.to)}`;
    const later = a.better !== null && `${night(a.better)} ser bättre ut.`;
    const el = five(a.el), top = five(a.top);
    if (past) {
      const clear = 'Molnen är inte medräknade här.';
      if (a.outcome === 'light') return { headline: 'Det blev inte tillräckligt mörkt här.', detail: '' };
      if (a.outcome === 'none' || a.outcome === 'unknown') return { headline: 'Det nådde inte hit.', detail: a.drowned ? 'Himlen var för ljus.' : 'Norrskenet höll sig för långt bort.' };
      const hours = single ? `klockan ${time(a.at)}` : range;
      if (a.outcome === 'camera') return { headline: `För svagt för ögat ${hours}.`, detail: `En kamera kunde kanske fånga ett sken i ${dir}. ${clear}` };
      return {
        headline: a.outcome === 'overhead' ? `Det stod rakt ovanför ${hours}.` : `Det stod i ${dir} ${hours}.`,
        detail: join(a.outcome !== 'overhead' && (top > el ? `Det var starkast omkring ${el} grader upp och ${a.top >= 85 ? 'sträckte sig ända upp rakt ovanför' : `nådde upp till ${top} grader`}.` : `Omkring ${el} grader upp.`), clear),
      };
    }
    const span = single ? (a.now ? 'nu' : `omkring ${time(a.at)}`) : a.now ? `nu, fram till ${time(a.to)}` : range;
    if (a.outcome === 'unknown') return { headline: morning ? 'Ingen prognos för morgonen.' : 'Ingen prognos för i natt.', detail: 'NOAA:s Kp-prognos räcker inte så långt.' };
    if (a.outcome === 'light') return { headline: `Det blir inte tillräckligt mörkt här ${when}.`, detail: join(later) };
    if (a.outcome === 'none') return { headline: `Inte härifrån ${when}.`, detail: join(a.drowned ? 'Himlen är för ljus.' : 'Norrskenet håller sig för långt bort.', later) };
    const height = a.outcome === 'overhead' ? 'Det bör stå rakt över dig.'
      : a.top > a.el * 1.8 && a.top >= 25 ? `Det är starkast omkring ${el} grader upp i ${dir} och ${a.top >= 85 ? 'sträcker sig ända upp rakt över dig' : `når upp till ${top} grader`}.`
        : `${el < 20 ? 'Lågt, omkring' : 'Omkring'} ${el} grader upp i ${dir}.`;
    if (a.hidden) {
      return {
        headline: `Moln döljer det troligen ${when}.`,
        detail: join(a.outcome === 'camera' ? 'Det vore för svagt för ögat även med klar himmel.' : `Bakom molnen: ${small(height)}`,
          a.spell !== null && a.outcome !== 'camera' && `Det klarnar en stund omkring ${time(a.spell)}, men då är norrskenet svagt.`, later),
      };
    }
    const sky = a.cloud === null && 'om det är klart';
    if (a.outcome === 'camera') {
      return {
        headline: `För svagt för ögat ${when}.`,
        detail: join(`En kamera kan kanske fånga ett sken${a.el < 25 ? ' lågt' : ''} i ${dir} ${a.now ? 'nu' : `omkring ${time(a.at)}`}${sky ? `, ${sky}` : ''}.`, a.cloud === 'some' && 'Moln kan dölja det.', later),
      };
    }
    return {
      headline: a.outcome === 'overhead' ? `Titta uppåt ${span}.` : `Titta mot ${dir} ${span}.`,
      detail: join(height, `${capital(sv.chance(a.chance))} att få se det${sky ? `, ${sky}` : ''}.`,
        a.missed ? 'De starkaste timmarna döljs troligen av moln.' : a.cloud === 'some' && 'Moln kan dölja det.',
        a.moon && 'Månljuset dränker de svaga delarna.', later),
    };
  },
};

export const pick = (lang: string | null): Strings => (lang?.toLowerCase().startsWith('sv') ? sv : en);
