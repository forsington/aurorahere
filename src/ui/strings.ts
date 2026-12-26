import { FAIR, byEye, fills, type Answer, type Gap } from '../core/outlook.ts';
import { brief, type Word } from './nights.ts';

export interface Said { headline: string; detail: string }
/** What a sentence needs besides the answer itself. */
export interface Telling {
  time(t: number): string; // the clock at the place, to the quarter, as the reader writes it
  hour(t: number): number; // the hour of that, 0 to 23
  night(i: number): string; // by its day: Friday night
  word(i: number): Word; // is it tonight, this morning, or that
  past: boolean; // a night that is over
  south: boolean; // of the equator, where the lights have another name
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
  toSky: string;
  toGlobe: string;
  eye: string;
  camera: string;
  sight: string;
  eyeTip: string;
  cameraTip: string;
  info: string;
  more(head: string): string;
  close: string;
  now: string;
  forecast: string;
  noForecast: string;
  tonight: string;
  evening: string;
  morning: string;
  dawn: string; // the same, where there is little room
  near(name: string): string;
  compass: string[]; // N NE E SE S SW W NW
  fists(degrees: number): string;
  /** A step on a fixed scale of words. The number behind it has not been tested, so it is not shown. */
  chance(c: number): string;
  ifClear: string;
  cameraOnly: string;
  faintly: string;
  waiting: Said;
  old(list: string[], fromKp: boolean): string;
  oldNames: { map: string; kp: string; cloud: string };
  since(date: string, time: string): string;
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
  /** The way to a past night, under an answer that has nothing to show. */
  storm(date: string, south: boolean): string;
  darkFrom(date: string): string;
  daylight: Said;
  noGrid: string;
  oldGrid(date: string, time: string): string;
  noKp: string;
  oldKp(date: string, time: string): string;
  noCloud: string;
  oldCloud(date: string, time: string): string;
  drawnShort: string;
  tours(country: string, cc: string, south: boolean): string;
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
const words = (c: number, w: [string, string, string, string]) => (c >= 0.6 ? w[0] : c >= FAIR ? w[1] : c >= 0.05 ? w[2] : w[3]);
const capital = (x: string) => x[0].toUpperCase() + x.slice(1);
const small = (x: string) => x[0].toLowerCase() + x.slice(1);
const join = (...x: (string | false)[]) => x.filter(Boolean).join(' ');

/** What the lights are called on each side of the equator. English texts say aurora where they can. */
export const lightsOf = (south: boolean) => (south ? { en: 'southern lights', sv: 'sydsken' } : { en: 'northern lights', sv: 'norrsken' });

/** For places on the polar side of the oval. */
const INSIDE = {
  en: 'This place lies inside the auroral oval. Aurora can show here on any dark, clear night, also when it is quiet nearer the equator, but Kp and NOAA’s map say little about when.',
  sv: (sken: string) => `Platsen ligger innanför ${sken}sovalen. ${capital(sken)} kan synas här vilken mörk, klar natt som helst, även när det är lugnt närmare ekvatorn, men Kp och NOAA:s karta säger lite om när.`,
};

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
  toSky: 'Show your sky',
  toGlobe: 'Show the globe',
  eye: 'Eye',
  camera: 'Camera',
  sight: 'Seen by',
  eyeTip: 'As a dark-adapted eye would see it',
  cameraTip: 'As a phone or camera on a few seconds of exposure would see it',
  info: 'Read about the data',
  more: (head) => `Read about ${small(head)}`,
  close: 'Close',
  now: 'Now',
  forecast: 'forecast',
  noForecast: 'no forecast',
  tonight: 'Tonight',
  evening: 'Tonight',
  morning: 'This morning',
  dawn: 'Morning',
  near: (n) => `Near ${n}`,
  compass: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  fists: (d) => (d === 5 ? 'Half a fist, 5°' : `${whole(d)} ${d === 10 ? 'fist' : 'fists'}, ${d}°`),
  chance: (c) => words(c, ['good chance', 'fair chance', 'slim chance', 'hardly any chance']),
  ifClear: 'if clear',
  cameraOnly: 'camera only',
  faintly: 'may show faintly',
  waiting: { headline: 'Waiting for NOAA.', detail: '' },
  old: (list, kp) => `Some of this is old: ${list.join(', ')}.${kp ? ' This is drawn from the Kp forecast.' : ''}`,
  oldNames: { map: 'NOAA’s map', kp: 'the Kp forecast', cloud: 'the cloud forecast' },
  since: (d, t) => `from ${d}, ${t}`,
  cloud: 'cloud',
  viewLimit: 'Can be seen from here',
  mapTime: (d, t) => `NOAA’s map for ${d}, ${t}`,
  modelTime: (d, t) => `From NOAA’s Kp forecast for ${d}, ${t}`,
  replayTime: (d, t) => `NOAA’s map from ${d}, ${t}`,
  fromMap: 'NOAA’s map',
  fromKp: 'modelled from the measured Kp',
  down: { headline: 'NOAA is not answering.', detail: 'Without its data there is nothing to go on.' },
  stale: (d, t) => ({ headline: 'NOAA’s data is out of date.', detail: `The newest is from ${d}, ${t}, too old to say anything about now.` }),
  replays: 'Show past nights',
  backToLive: 'Back to tonight',
  replayName: (d, kp) => `${d}, Kp ${kp}`,
  storm: (d) => `See the aurora of ${d} from here`,
  darkFrom: (d) => `Dark enough again from about ${d}.`,
  daylight: { headline: 'It was day here at the time.', detail: '' },
  noGrid: 'NOAA’s live map is not answering, so this is drawn from the Kp forecast.',
  oldGrid: (d, t) => `NOAA’s newest map is from ${d}, ${t}, so this is drawn from the Kp forecast.`,
  noKp: 'NOAA’s Kp forecast is not answering, so there is only the map for the next few hours.',
  oldKp: (d, t) => `NOAA’s Kp forecast has not been updated since ${d}, ${t}.`,
  noCloud: 'No cloud forecast right now.',
  oldCloud: (d, t) => `The cloud forecast is from ${d}, ${t}.`,
  drawnShort: 'The shapes are drawn. How bright and where comes from NOAA.',
  tours: (c) => `Guided aurora trips in ${c} (paid link)`,
  answer(a, tell) {
    const { time, night, word, past } = tell, morning = word(a.night) === 'morning', byDay = word(a.night) === 'day';
    const dir = EN_DIR[compassPoint(a.az)];
    const range = `${time(a.from)} to ${time(a.to)}`, single = brief(a.from, a.to);
    const later = a.better !== null && `${word(a.better) === 'tonight' ? 'Tonight' : night(a.better)} looks better${a.betterClear ? '' : ', if it is clear'}.`;
    const el = five(a.el), top = five(a.top), full = fills(a);
    // Under the polar night it can be dark enough at an hour that nobody calls tonight.
    const day = (t: number) => (tell.hour(t) >= 12 && tell.hour(t) < 16 ? ' in the afternoon' : '');
    if (past) {
      const clear = 'Cloud is left out here.';
      if (a.outcome === 'light') return { headline: 'It did not get dark enough here.', detail: '' };
      if (a.outcome === 'inside') return { headline: 'Hard to say for this place.', detail: `${INSIDE.en} ${clear}` };
      if (a.outcome === 'none' || a.outcome === 'unknown') return { headline: 'It did not show here.', detail: a.drowned ? 'The sky was too light.' : a.weak ? 'The aurora was too weak.' : 'The aurora stayed too far away.' };
      const hours = single ? `around ${time(a.at)}` : range;
      if (a.outcome === 'faint') return { headline: `It may have shown faintly, ${hours}.`, detail: `${full ? 'It reached overhead.' : `About ${el} degrees up in the ${dir}.`} ${clear}` };
      if (a.outcome === 'camera') return { headline: `Probably too faint for the eye, ${hours}.`, detail: `A camera might have caught a glow ${full ? 'overhead' : `in the ${dir}`}. ${clear}` };
      return {
        headline: a.outcome === 'overhead' ? `It reached overhead, ${hours}.` : `It was brightest in the ${dir}, ${hours}.`,
        detail: join(!full && (top > el ? `About ${el} degrees up. Fainter light reached ${top} degrees.` : `About ${el} degrees up.`), clear),
      };
    }
    if (a.rest) {
      const next = en.answer({ ...a, rest: null }, tell);
      // Cloud over both nights is said once.
      if (a.rest === 'cloud' && a.hidden) return { headline: `Cloud will probably hide it ${word(0) === 'morning' ? 'this morning' : 'for the rest of the night'} and ${byDay ? `on ${night(a.night)}` : 'tonight'}.`, detail: next.detail };
      return { headline: a.rest === 'cloud' ? `Cloud will probably hide it ${word(0) === 'morning' ? 'this morning' : 'for the rest of the night'}.` : `Nothing more for the eye ${word(0) === 'morning' ? 'this morning' : 'tonight'}.`, detail: join(next.headline, next.detail) };
    }
    // Every headline says which night it is about.
    const when = byDay ? `on ${night(a.night)}` : morning ? 'this morning' : a.late ? 'for the rest of the night' : 'tonight';
    const span = a.now ? (single ? 'now' : `now, until ${time(a.to)}`) : `${a.late && when.startsWith('for') ? 'later tonight' : when}, ${single ? `around ${time(a.at)}` : range}`;
    if (a.outcome === 'unknown') return { headline: `No forecast ${when.startsWith('on') || when.startsWith('for') ? when : `for ${when}`}.`, detail: 'NOAA’s Kp forecast does not reach that far.' };
    if (a.outcome === 'light') return { headline: `It does not get dark enough here ${when}.`, detail: join(later) };
    if (a.outcome === 'none') return a.weak && !a.drowned
      ? { headline: `Too weak to see ${when}.`, detail: join('The aurora is near, but there is hardly any light in it.', later) }
      : { headline: `Not from here ${when}.`, detail: join(a.drowned ? 'The sky stays too light for it.' : 'The aurora stays too far away.', later) };
    const height = a.el >= 60 ? 'It should stand high overhead.' : full ? 'It should reach overhead.'
      : a.top > a.el * 1.8 && a.top >= 25 ? `Brightest about ${el} degrees up in the ${dir}, reaching ${top} degrees.`
        : `${el < 20 ? 'Low, about' : 'About'} ${el} degrees up in the ${dir}.`;
    const behind = `Behind the cloud it should ${a.el >= 60 ? 'stand high overhead' : full ? 'reach overhead'
      : a.top > a.el * 1.8 && a.top >= 25 ? `be brightest about ${el} degrees up in the ${dir}, reaching ${top} degrees` : `stand about ${el} degrees up in the ${dir}`}.`;
    const gap = (g: Gap) => {
      const alone = brief(g.from, g.to), hours = alone ? (g.now ? 'now' : `around ${time(g.at)}`) : g.now ? `now, until ${time(g.to)}` : `between ${time(g.from)} and ${time(g.to)}`;
      const odds = `${capital(en.chance(g.chance))} of seeing it`;
      return g.clear ? `A clear spell ${hours}. ${odds} then.` : `${odds} ${hours}, if the cloud thins.`;
    };
    if (a.hidden) {
      return {
        headline: `Cloud will probably hide it ${when}.`,
        detail: join(a.outcome === 'inside' ? INSIDE.en : a.outcome === 'faint' ? 'It would be faint even in a clear sky.' : a.outcome === 'camera' ? 'It would probably be too faint for the eye even in a clear sky.' : behind,
          !!a.gap && gap(a.gap), a.spell !== null && byEye(a) && `A clear spell around ${time(a.spell)}, when it will be faint.`, later),
      };
    }
    const sky = a.cloud === null && 'if the sky stays clear';
    if (a.outcome === 'inside') return { headline: `Hard to say ${when}.`, detail: join(INSIDE.en, a.cloud === 'some' && 'Cloud may hide it.') };
    const odds = `${capital(en.chance(a.chance))} of seeing it${sky ? `, ${sky}` : ''}.`;
    if (a.outcome === 'faint' || a.doubt) {
      return {
        headline: a.doubt === 'moon' ? `Moonlight will probably wash it out ${when}.` : when.startsWith('for') ? 'It may still show faintly tonight.' : `It may show faintly ${when}.`,
        detail: join(odds, `Best ${a.now && a.at - a.from < 1800000 ? 'now' : `around ${time(a.at)}${day(a.at)}`}, ${a.el >= 60 ? 'high overhead' : full ? 'when it should reach overhead' : `about ${el} degrees up in the ${dir}`}.`, a.cloud === 'some' && 'Cloud may hide it.', a.moon && a.doubt !== 'moon' && 'Moonlight makes it harder.', later),
      };
    }
    if (a.outcome === 'camera') {
      return {
        headline: `Probably too faint for the eye ${when}.`,
        detail: join(`A camera may catch a glow${full ? ' overhead' : `${a.el < 25 ? ' low' : ''} in the ${dir}`} ${a.now ? 'now' : `around ${time(a.at)}${day(a.at)}`}${sky ? `, ${sky}` : ''}.`, a.cloud === 'some' && 'Cloud may hide it.', later),
      };
    }
    return {
      headline: a.outcome === 'overhead' ? `Look up ${span}.` : `Look ${dir} ${span}.`,
      detail: join(height, odds,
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
  noLocation: 'Webbläsaren delade inte din plats. Sök, eller klicka på jordklotet.',
  noPlace: 'Hittar ingen plats med det namnet.',
  noPlaces: 'Det gick inte att hämta listan över platser.',
  sky: 'Din himmel',
  globe: 'Jordklotet',
  toSky: 'Visa din himmel',
  toGlobe: 'Visa jordklotet',
  eye: 'Öga',
  camera: 'Kamera',
  sight: 'Sett med',
  eyeTip: 'Som ett mörkervant öga ser det',
  cameraTip: 'Som en telefon eller kamera med några sekunders exponering ser det',
  info: 'Läs om källorna',
  more: (head) => `Läs om ${small(head)}`,
  close: 'Stäng',
  now: 'Nu',
  forecast: 'prognos',
  noForecast: 'prognos saknas',
  tonight: 'I natt',
  evening: 'I kväll och i natt',
  morning: 'Nu på morgonen',
  dawn: 'Morgon',
  near: (n) => `Nära ${n}`,
  compass: ['N', 'NO', 'O', 'SO', 'S', 'SV', 'V', 'NV'],
  fists: (d) => (d === 5 ? 'En halv knytnäve, 5°' : `${whole(d)} ${d < 20 ? 'knytnäve' : 'knytnävar'}, ${d}°`),
  chance: (c) => words(c, ['god chans', 'viss chans', 'liten chans', 'knappt någon chans']),
  ifClear: 'om det är klart',
  cameraOnly: 'bara med kamera',
  faintly: 'kan synas svagt',
  waiting: { headline: 'Väntar på NOAA.', detail: '' },
  old: (list, kp) => `En del av underlaget är gammalt: ${list.join(', ')}.${kp ? ' Bilden bygger på Kp-prognosen.' : ''}`,
  oldNames: { map: 'NOAA:s karta', kp: 'Kp-prognosen', cloud: 'molnprognosen' },
  since: (d, t) => `från ${d} kl. ${t}`,
  cloud: 'moln',
  viewLimit: 'Kan ses härifrån',
  mapTime: (d, t) => `NOAA:s karta för ${d} kl. ${t}`,
  modelTime: (d, t) => `Enligt NOAA:s Kp-prognos för ${d} kl. ${t}`,
  replayTime: (d, t) => `NOAA:s karta från ${d} kl. ${t}`,
  fromMap: 'NOAA:s karta',
  fromKp: 'beräknat från uppmätt Kp',
  down: { headline: 'NOAA svarar inte.', detail: 'Utan deras data går det inte att säga något.' },
  stale: (d, t) => ({ headline: 'NOAA:s uppgifter är inaktuella.', detail: `De senaste är från ${d} kl. ${t}, för gamla för att säga något om läget nu.` }),
  replays: 'Visa tidigare nätter',
  backToLive: 'Tillbaka till nu',
  replayName: (d, kp) => `${d}, Kp ${kp}`,
  storm: (d, south) => `Se ${lightsOf(south).sv}et den ${d} härifrån`,
  darkFrom: (d) => `Mörkt nog igen från omkring ${d}.`,
  daylight: { headline: 'Då var det dag här.', detail: '' },
  noGrid: 'NOAA:s karta går inte att hämta, så bilden bygger på Kp-prognosen.',
  oldGrid: (d, t) => `NOAA:s senaste karta är från ${d} kl. ${t}, så bilden bygger på Kp-prognosen.`,
  noKp: 'NOAA:s Kp-prognos går inte att hämta, så det finns bara kartan för de närmaste timmarna.',
  oldKp: (d, t) => `NOAA:s Kp-prognos har inte uppdaterats sedan ${d} kl. ${t}.`,
  noCloud: 'Ingen molnprognos just nu.',
  oldCloud: (d, t) => `Molnprognosen är från ${d} kl. ${t}.`,
  drawnShort: 'Formerna är ritade. Ljusstyrkan och platsen kommer från NOAA.',
  tours: (c, cc, south) => `Guidade ${lightsOf(south).sv}sturer ${cc === 'IS' || cc === 'GL' ? 'på' : 'i'} ${c} (annonslänk)`,
  answer(a, tell) {
    const { time, night, word, past } = tell, morning = word(a.night) === 'morning', byDay = word(a.night) === 'day';
    const sken = lightsOf(tell.south).sv;
    const late = (t: number) => tell.hour(t) >= 12, day = (t: number) => (late(t) && tell.hour(t) < 16 ? ' på eftermiddagen' : '');
    const dir = SV_DIR[compassPoint(a.az)], single = brief(a.from, a.to);
    const range = `mellan ${time(a.from)} och ${time(a.to)}`;
    const later = a.better !== null && `${word(a.better) === 'tonight' ? 'I kväll' : night(a.better)} ser bättre ut${a.betterClear ? '' : ', om det är klart'}.`;
    const el = five(a.el), top = five(a.top), full = fills(a);
    if (past) {
      const clear = 'Molnen är inte med här.';
      if (a.outcome === 'light') return { headline: 'Det blev inte tillräckligt mörkt här.', detail: '' };
      if (a.outcome === 'inside') return { headline: 'Svårt att säga för den här platsen.', detail: `${INSIDE.sv(sken)} ${clear}` };
      if (a.outcome === 'none' || a.outcome === 'unknown') return { headline: 'Det syntes inte härifrån.', detail: a.drowned ? 'Himlen var för ljus.' : a.weak ? `${capital(sken)}et var för svagt.` : `${capital(sken)}et höll sig för långt bort.` };
      const hours = single ? `omkring ${time(a.at)}` : range;
      if (a.outcome === 'faint') return { headline: `Det kan ha synts svagt ${hours}.`, detail: `${full ? 'Det stod rakt över dig.' : `Omkring ${el} grader upp i ${dir}.`} ${clear}` };
      if (a.outcome === 'camera') return { headline: `Troligen för svagt för ögat ${hours}.`, detail: `En kamera kunde kanske ha fångat ett sken ${full ? 'rakt ovanför' : `i ${dir}`}. ${clear}` };
      return {
        headline: a.outcome === 'overhead' ? `Det stod rakt över dig ${hours}.` : `Det var starkast i ${dir} ${hours}.`,
        detail: join(!full && (top > el ? `Omkring ${el} grader upp. Svagare ljus nådde upp till ${top} grader.` : `Omkring ${el} grader upp.`), clear),
      };
    }
    if (a.rest) {
      const next = sv.answer({ ...a, rest: null }, tell);
      if (a.rest === 'cloud' && a.hidden) return { headline: `Moln döljer det troligen ${word(0) === 'morning' ? 'nu på morgonen' : 'under resten av natten'} och ${byDay ? `på ${small(night(a.night))}` : 'i kväll'}.`, detail: next.detail };
      return { headline: a.rest === 'cloud' ? `Moln döljer det troligen ${word(0) === 'morning' ? 'nu på morgonen' : 'under resten av natten'}.` : `Inget mer för ögat ${word(0) === 'morning' ? 'nu på morgonen' : 'i natt'}.`, detail: join(next.headline, next.detail) };
    }
    // Every headline says which night it is about. Swedish evenings are not nights: a window is named by when it falls.
    const shows = byEye(a) || a.outcome === 'camera' || a.outcome === 'faint';
    const when = byDay ? `på ${small(night(a.night))}` : morning ? 'nu på morgonen' : a.late ? 'under resten av natten'
      : shows && late(a.from) ? (late(Math.max(a.to, a.gap?.to ?? 0, a.spell ?? 0)) ? 'i kväll' : 'i kväll och i natt') : 'i natt';
    const span = a.now ? (single ? 'nu' : `nu, fram till ${time(a.to)}`)
      : `${byDay || morning ? when : late(a.from) ? 'i kväll' : a.late ? 'senare i natt' : 'i natt'}, ${single ? `omkring ${time(a.at)}` : range}`;
    if (a.outcome === 'unknown') return { headline: byDay ? `Ingen prognos för ${small(night(a.night))}.` : morning ? 'Ingen prognos för morgonen.' : a.late ? 'Ingen prognos för resten av natten.' : 'Ingen prognos för i natt.', detail: 'NOAA:s Kp-prognos räcker inte så långt.' };
    if (a.outcome === 'light') return { headline: `Det blir inte tillräckligt mörkt här ${when}.`, detail: join(later) };
    if (a.outcome === 'none') return a.weak && !a.drowned
      ? { headline: `För svagt för att synas ${when}.`, detail: join(`${capital(sken)}et är nära, men det är knappt något ljus i det.`, later) }
      : { headline: `Inte härifrån ${when}.`, detail: join(a.drowned ? 'Himlen är för ljus.' : `${capital(sken)}et håller sig för långt bort.`, later) };
    const height = a.el >= 60 ? 'Det bör stå högt över dig.' : full ? 'Det bör stå rakt över dig.'
      : a.top > a.el * 1.8 && a.top >= 25 ? `Det är starkast omkring ${el} grader upp i ${dir} och når upp till ${top} grader.`
        : `${el < 20 ? 'Lågt, omkring' : 'Omkring'} ${el} grader upp i ${dir}.`;
    const behind = `Bakom molnen ${a.el >= 60 ? 'bör det stå högt över dig' : full ? 'bör det stå rakt över dig'
      : a.top > a.el * 1.8 && a.top >= 25 ? `är det starkast omkring ${el} grader upp i ${dir} och når upp till ${top} grader` : `bör det stå omkring ${el} grader upp i ${dir}`}.`;
    const gap = (g: Gap) => {
      const alone = brief(g.from, g.to), hours = alone ? (g.now ? 'nu' : `omkring ${time(g.at)}`) : g.now ? `nu, fram till ${time(g.to)}` : `mellan ${time(g.from)} och ${time(g.to)}`;
      const odds = `${capital(sv.chance(g.chance))} att få se det`;
      return g.clear ? `${g.now ? 'Det är klart en stund' : 'Det klarnar en stund'} ${hours}. ${odds} då.` : `${odds} ${hours}, om molnen tunnas ut.`;
    };
    if (a.hidden) {
      return {
        headline: `Moln döljer det troligen ${when}.`,
        detail: join(a.outcome === 'inside' ? INSIDE.sv(sken) : a.outcome === 'faint' ? 'Det vore svagt även med klar himmel.' : a.outcome === 'camera' ? 'Det vore troligen för svagt för ögat även med klar himmel.' : behind,
          !!a.gap && gap(a.gap), a.spell !== null && byEye(a) && `Det klarnar en stund omkring ${time(a.spell)}, men då är ${sken}et svagt.`, later),
      };
    }
    const sky = a.cloud === null && 'om det är klart';
    if (a.outcome === 'inside') return { headline: `Svårt att säga ${when}.`, detail: join(INSIDE.sv(sken), a.cloud === 'some' && 'Moln kan dölja det.') };
    const odds = `${capital(sv.chance(a.chance))} att få se det${sky ? `, ${sky}` : ''}.`;
    if (a.outcome === 'faint' || a.doubt) {
      return {
        headline: a.doubt === 'moon' ? `Månljuset dränker det troligen ${when}.` : when.startsWith('under') ? 'Det kan fortfarande synas svagt i natt.' : `Det kan synas svagt ${when}.`,
        detail: join(odds, `Bäst ${a.now && a.at - a.from < 1800000 ? 'nu' : `omkring ${time(a.at)}${day(a.at)}`}, ${a.el >= 60 ? 'högt över dig' : full ? 'då det bör stå rakt över dig' : `omkring ${el} grader upp i ${dir}`}.`, a.cloud === 'some' && 'Moln kan dölja det.', a.moon && a.doubt !== 'moon' && 'Månljuset gör det svårare.', later),
      };
    }
    if (a.outcome === 'camera') {
      return {
        headline: `Troligen för svagt för ögat ${when}.`,
        detail: join(`En kamera kan kanske fånga ett sken${full ? ' rakt ovanför' : `${a.el < 25 ? ' lågt' : ''} i ${dir}`} ${a.now ? 'just nu' : `omkring ${time(a.at)}${day(a.at)}`}${sky ? `, ${sky}` : ''}.`, a.cloud === 'some' && 'Moln kan dölja det.', later),
      };
    }
    return {
      headline: a.outcome === 'overhead' ? `Titta uppåt ${span}.` : `Titta mot ${dir} ${span}.`,
      detail: join(height, odds,
        a.missed ? 'De starkaste timmarna döljs troligen av moln.' : a.cloud === 'some' && 'Moln kan dölja det.',
        a.moon && 'Månljuset dränker de svaga delarna.', later),
    };
  },
};

export const pick = (lang: string | null): Strings => (lang?.toLowerCase().startsWith('sv') ? sv : en);
