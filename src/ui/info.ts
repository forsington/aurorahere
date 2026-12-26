// The one panel of explanation: what is measured, modelled and forecast.
import { config } from '../config.ts';
import { base } from '../data.ts';
import { FITTED_GRIDS } from '../core/oval-fit.ts';
import { lightsOf } from './strings.ts';

export interface Age { name: string; from: number; to: number; at: number }
export interface Facts {
  sv: boolean;
  south: boolean; // the place lies south of the equator
  now: number;
  made: number | null; // when the solar wind behind the grid was measured
  valid: number | null;
  kpTo: number | null;
  cloudFrom: number | null;
  cloudTo: number | null;
  speed: number | null;
  bz: number | null;
  replay: boolean;
  notes: string[];
  structure: boolean;
  date(t: number): string;
}

const HOUR = 3600000;
const a = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

const CC_BY = a('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0');

export function infoHtml(f: Facts): string {
  const L = (en: string, sv: string) => (f.sv ? sv : en), sken = lightsOf(f.south).sv;
  const lo = f.now - 12 * HOUR, hi = f.now + 72 * HOUR;
  const at = (t: number) => Math.min(100, Math.max(0, ((t - lo) / (hi - lo)) * 100));
  /** Hours up to two days, then days. */
  const long = (h: number) => (h < 1.5 ? L(`${Math.max(0, Math.round(h * 60))} min`, `${Math.max(0, Math.round(h * 60))} min`)
    : h < 48 ? `${Math.round(h)} h` : L(`${Math.round(h / 24)} days`, `${Math.round(h / 24)} dygn`));
  const ago = (t: number) => { const h = Math.max(0, (f.now - t) / HOUR); return h > 48 ? f.date(t) : L(`${long(h)} old`, `${long(h)} ${h < 48 ? 'gammal' : ''}`); };
  const left = (t: number) => (t > f.now ? L(`${long((t - f.now) / HOUR)} ahead`, `${long((t - f.now) / HOUR)} framåt`) : L(`ended ${f.date(t)}`, `slutade ${f.date(t)}`));
  const row = (name: string, from: number, to: number, text: string) =>
    `<span>${name}</span><i class="span"><b style="left:${at(from)}%;width:${Math.max(1, at(to) - at(from))}%"></b><b style="left:${at(f.now)}%;width:1.5px;height:12px;top:-5px;border-radius:0;background:var(--ink)"></b></i><span>${text}</span>`;
  const rows = [
    f.made !== null && f.valid !== null ? row(L('Live map', 'Kartan'), f.made, f.valid, ago(f.made)) : '',
    f.kpTo !== null ? row(L('Kp forecast', 'Kp-prognos'), Math.min(f.now, f.kpTo), f.kpTo, left(f.kpTo)) : '',
    f.cloudTo !== null ? row(L('Cloud', 'Moln'), Math.max(lo, f.cloudFrom!), f.cloudTo, left(f.cloudTo)) : '',
  ].join('');
  const wind = f.speed !== null && f.bz !== null
    ? L(`Right now it blows at ${Math.round(f.speed)} km/s and its magnetic field points ${f.bz < 0 ? 'south, which lets energy in' : 'north, which keeps energy out'}.`,
      `Just nu blåser den i ${Math.round(f.speed)} km/s och dess magnetfält pekar ${f.bz < 0 ? 'söderut, vilket släpper in energi' : 'norrut, vilket stänger ute energi'}.`)
    : '';
  return `
<h2>${L('What you are looking at', 'Det här tittar du på')}</h2>
${f.notes.map((n) => `<p>${n}</p>`).join('')}
${rows && !f.replay ? `<div class="age">${rows}</div>` : ''}
<h3>${L('Measured', 'Uppmätt')}</h3>
<p>${L('The solar wind, measured by satellites 1.5 million km from the Earth, towards the Sun.', 'Solvinden, mätt av satelliter 1,5 miljoner km från jorden, i riktning mot solen.')} ${wind}</p>
<h3>${L('Modelled', 'Beräknat')}</h3>
<p>${L(
    'NOAA’s OVATION model turns the solar wind into a map of the aurora 30 to 90 minutes ahead. How bright the aurora is, and above which places, comes from there. In the picture the light lies at the heights aurora usually has, about 90 to 330 km, and follows the Earth’s magnetic field down to the map. The answer, with its height and direction, is worked out more simply: from seven thin layers between 102 and 215 km, each read straight above the map. Both count the air between you and the light.',
    `NOAA:s modell OVATION gör om solvinden till en karta över ${sken}et 30 till 90 minuter framåt. Hur starkt ${sken}et lyser, och över vilka platser, kommer därifrån. I bilden ligger ljuset på de höjder ${sken} brukar ha, ungefär 90 till 330 km, och följer jordens magnetfält ner till kartan. Svaret, med höjd och riktning, räknas ut enklare: från sju tunna skikt mellan 102 och 215 km, som vart och ett läses av rakt ovanför kartan. Båda räknar med luften mellan dig och ljuset.`)}</p>
<p id="curtains">${L('The curtains and rays are drawn, to show how the light usually gathers. How bright the sky is and where comes from NOAA. Where each curtain stands is not known.', 'Draperierna och strålarna är ritade, för att visa hur ljuset brukar samlas. Hur starkt himlen lyser, och var, kommer från NOAA. Var varje draperi står är inte känt.')}</p>
<p><button type="button" id="average" class="switch" role="switch" aria-checked="${!f.structure}"><i></i>${L('Show the plain average', 'Visa bara medelvärdet')}</button></p>
<h3>${L('How far to trust it', 'Hur säkert det är')}</h3>
<p>${L(
    'The chance has not been tested against sightings. It is the model’s own estimate: good, fair, slim or hardly any. “Look” means a fair or good chance, and that the light reaches the faintest the eye can see over at least 40% of the sky. The 40% is not physics: it is fitted to NOAA’s own line for how far away aurora can be seen.',
    `Chansen är inte prövad mot observationer. Den är modellens egen uppskattning: god, viss, liten eller knappt någon. ”Titta” betyder att chansen är viss eller god, och att ljuset når det svagaste ögat kan se över minst 40 % av himlen. De 40 procenten är inte fysik: de är anpassade till NOAA:s egen linje för hur långt bort ${sken} kan ses.`)}</p>
<p>${L(
    'It errs both ways. Between 57 and 63 degrees north in Sweden, Norway and Finland, and at about two in three places in Canada, it says “look” at a lower Kp than NOAA’s line, by up to about one and three quarter steps. In the United States, Denmark and the far north it more often takes a higher Kp. In the far north, and low over a free horizon further south, it can miss faint aurora that people do see. In northern Finland it promises too many nights: 90 in a hundred in Levi, where the Finnish Meteorological Institute says about 50.',
    'Den slår fel åt båda hållen. Mellan 57 och 63 grader nord i Sverige, Norge och Finland, och på ungefär två av tre orter i Kanada, säger den ”titta” vid ett lägre Kp än NOAA:s linje, med upp till ungefär ett och trekvarts steg. I USA, i Danmark och längst i norr krävs oftare ett högre Kp. Längst i norr, och lågt över en fri horisont längre söderut, kan den missa svagt ljus som folk faktiskt ser. I norra Finland lovar den för många nätter: 90 av hundra i Levi, där Meteorologiska institutet i Finland säger ungefär 50.')}</p>
<p>${L(
    'Your horizon is taken as flat and your site as dark: street light hides faint aurora. Inside the auroral oval, as in Svalbard, neither Kp nor the map says much, and the page says so.',
    `Horisonten räknas som platt och platsen som mörk: gatljus döljer svagt ${sken}. Innanför ovalen, som på Svalbard, säger varken Kp eller kartan särskilt mycket, och då står det så.`)}</p>
<h3>${L('Forecast', 'Prognos')}</h3>
<p>${L(
    `From one hour ahead NOAA’s map gives way to its Kp forecast, and beyond two hours there is only that. The oval for each Kp comes from a fit to ${FITTED_GRIDS} of NOAA’s own past maps, in approximate magnetic coordinates (a centred dipole). The chance allows for Kp being off by about one step, which is an assumption, and for cloud. Kp forecasts for the third night are often wrong.`,
    `Efter en timme tar NOAA:s Kp-prognos gradvis över från kartan, och efter två timmar finns bara den. Ovalen för varje Kp kommer från en anpassning till ${FITTED_GRIDS} av NOAA:s egna tidigare kartor, i ungefärliga magnetiska koordinater (en centrerad dipol). Chansen räknar med moln och med att Kp kan slå fel med ungefär ett steg, vilket är ett antagande. Prognosen för den tredje natten är ofta fel.`)}</p>
<p>${L('Cloud is a forecast of how much of the sky is covered, not where, so it is drawn as an even veil. The Sun, the Moon and the stars are computed. The Moon is drawn at twice its size so its phase shows, and the Milky Way as a plain band.',
    'Moln är en prognos för hur stor del av himlen som täcks, inte vilken del, så de ritas som en jämn slöja. Solen, månen och stjärnorna är beräknade. Månen ritas dubbelt så stor för att fasen ska synas, och Vintergatan som ett enkelt band.')}</p>
<p>${L('A fist held out at arm’s length is about 10 degrees high.', 'En knytnäve på rak arm är ungefär 10 grader hög.')}</p>
<h3>${L('Sources', 'Källor')}</h3>
<ul>
<li>${L('Aurora, solar wind and Kp', `${sken[0].toUpperCase()}${sken.slice(1)}, solvind och Kp`)}: ${a('https://www.spaceweather.gov/products/aurora-30-minute-forecast', 'NOAA Space Weather Prediction Center')}</li>
<li>${L('Cloud', 'Moln')}: ${a('https://api.met.no/', 'MET Norway')}, ${CC_BY}</li>
<li>${L('Earth’s magnetic field', 'Jordens magnetfält')}: ${a('https://doi.org/10.5281/zenodo.14012302', 'IGRF-14')}, IAGA, ${CC_BY}. ${L('Simplified here to a centred dipole.', 'Här förenklat till en centrerad dipol.')}</li>
<li>${L('Past Kp', 'Tidigare Kp')}: ${a('https://kp.gfz.de/', 'GFZ Helmholtz Centre for Geosciences')}, ${CC_BY}. ${L('Changed here: worked into an oval for each Kp and counts of nights.', 'Ändrat här: omräknat till en oval för varje Kp och till antal nätter.')} Matzka, J., Stolle, C., Yamazaki, Y., Bronkalla, O. and Morschhauser, A., 2021. The geomagnetic Kp index and derived indices of geomagnetic activity. Space Weather, ${a('https://doi.org/10.1029/2020SW002641', 'https://doi.org/10.1029/2020SW002641')}</li>
<li>${L('Places and city lights', 'Orter och stadsljus')}: ${a('https://www.geonames.org/', 'GeoNames')}, ${CC_BY}. ${L('Changed here: a selection, with rounded positions and three names of our own.', 'Ändrat här: ett urval, med avrundade lägen och tre egna namn.')}</li>
<li>${L('Coastlines', 'Kustlinjer')}: ${a('https://www.naturalearthdata.com/', 'Natural Earth')}</li>
<li>${L('Stars', 'Stjärnor')}: ${a('https://www.wikidata.org/', 'Wikidata')}, CC0</li>
<li>${L('The storm of 20 January 2026 (the 19th or 21st where the night began on that local date): NOAA’s file, kept by the', 'Stormen den 20 januari 2026 (den 19 eller 21 där natten började på det lokala datumet): NOAA:s fil, sparad av')} ${a('https://web.archive.org/', 'Internet Archive')}</li>
<li>${L('The night of 24 December 2026 (the 23rd where the night began on that local date): NOAA’s maps, one every half hour, and Kp, saved by this project', 'Natten den 24 december 2026 (den 23 där natten började på det lokala datumet): NOAA:s kartor, en varje halvtimme, och Kp, sparade av det här projektet')}</li>
</ul>
${import.meta.env.PROD ? `<p>${L(`<a href="${base}places/">Aurora by place</a>`, `<a href="${base}sv/platser/">Ort för ort</a>`)}</p>\n` : ''}<p>${L('This site is not made or endorsed by NOAA or MET Norway. Your position, rounded to about a kilometre, is sent to MET Norway to fetch the cloud forecast. MET Norway stores it with your IP address. Otherwise the place is kept only in this browser and in the page’s address.',
    'Sidan är inte gjord eller godkänd av NOAA eller MET Norway. Din position, avrundad till ungefär en kilometer, skickas till MET Norway för att hämta molnprognosen. MET Norway sparar den tillsammans med din IP-adress. I övrigt finns platsen bara i din webbläsare och i sidans adress.')}</p>
${config.supportUrl ? `<p><a href="${config.supportUrl}" target="_blank" rel="noopener">${L('Support this site', 'Stöd sidan')}</a></p>` : ''}`;
}
