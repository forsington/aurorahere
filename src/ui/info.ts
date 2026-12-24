// The one panel of explanation: what is measured, modelled and forecast.
import { config } from '../config.ts';
import { base } from '../data.ts';
import { FITTED_GRIDS } from '../core/oval-fit.ts';

export interface Age { name: string; from: number; to: number; at: number }
export interface Facts {
  sv: boolean;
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
}

const HOUR = 3600000;
const a = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

export function infoHtml(f: Facts): string {
  const L = (en: string, sv: string) => (f.sv ? sv : en);
  const lo = f.now - 12 * HOUR, hi = f.now + 72 * HOUR;
  const at = (t: number) => Math.min(100, Math.max(0, ((t - lo) / (hi - lo)) * 100));
  const ago = (t: number) => {
    const m = Math.round((f.now - t) / 60000);
    if (m < 90) return L(`${Math.max(0, m)} min old`, `${Math.max(0, m)} min gammal`);
    return L(`${Math.round(m / 60)} h old`, `${Math.round(m / 60)} h gammal`);
  };
  const row = (name: string, from: number, to: number, text: string) =>
    `<span>${name}</span><i class="span"><b style="left:${at(from)}%;width:${Math.max(1, at(to) - at(from))}%"></b><b style="left:${at(f.now)}%;width:1.5px;height:12px;top:-5px;border-radius:0;background:var(--ink)"></b></i><span>${text}</span>`;
  const rows = [
    f.made !== null && f.valid !== null ? row(L('Live map', 'Kartan'), f.made, f.valid, ago(f.made)) : '',
    f.kpTo !== null ? row(L('Kp forecast', 'Kp-prognos'), f.now, f.kpTo, L(`${Math.round((f.kpTo - f.now) / HOUR)} h ahead`, `${Math.round((f.kpTo - f.now) / HOUR)} h framåt`)) : '',
    f.cloudTo !== null ? row(L('Cloud', 'Moln'), Math.max(lo, f.cloudFrom!), f.cloudTo, L(`${Math.round((f.cloudTo - f.now) / HOUR / 24)} days ahead`, `${Math.round((f.cloudTo - f.now) / HOUR / 24)} dygn framåt`)) : '',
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
<p>${L('The solar wind, by satellites 1.5 million km towards the Sun.', 'Solvinden, av satelliter 1,5 miljoner km mot solen.')} ${wind}</p>
<h3>${L('Modelled', 'Beräknat')}</h3>
<p>${L(
    'NOAA’s OVATION model turns the solar wind into a map of the aurora 30 to 90 minutes ahead. How bright the aurora is, and above which places, comes from there. The light is set at the heights aurora usually has, 100 to 330 km, and followed through the air to where you stand: that gives how high it looks. The single curtains and rays are drawn to show how that light usually gathers. Where each one stands is not known.',
    'NOAA:s modell OVATION gör om solvinden till en karta över norrskenet 30 till 90 minuter framåt. Hur ljust norrskenet är, och över vilka platser, kommer därifrån. Ljuset läggs på de höjder norrsken brukar ha, 100 till 330 km, och följs genom luften till där du står: det ger hur högt det syns. De enskilda draperierna och strålarna är ritade för att visa hur ljuset brukar samlas. Var de står vet ingen.')}</p>
<p><button type="button" id="average" class="switch" role="switch" aria-checked="${!f.structure}"><i></i>${L('Show the plain average', 'Visa bara medelvärdet')}</button></p>
<p>${L(
    'Your horizon is taken as flat and your site as dark. Street light hides faint aurora. “Can be seen” means at least 1 kilorayleigh, about as bright as the Milky Way, or more where moonlight or twilight competes. The line this gives usually lies a few degrees of latitude further from the pole than NOAA’s own view line, which a study of sightings found too cautious (Case and others, 2016).',
    'Horisonten räknas som platt och platsen som mörk. Gatljus döljer svagt norrsken. ”Kan ses” betyder minst 1 kilorayleigh, ungefär som Vintergatan, eller mer när månljus eller skymning konkurrerar. Gränsen hamnar oftast några breddgrader längre från polen än NOAA:s egen, som en studie av observationer fann för försiktig (Case med flera, 2016).')}</p>
<h3>${L('Forecast', 'Prognos')}</h3>
<p>${L(
    `Beyond three hours there is only NOAA’s Kp forecast. The oval for each Kp comes from a fit to ${FITTED_GRIDS} of NOAA’s own past maps, in approximate magnetic coordinates (a centred dipole). The chance allows for Kp being off by about one step, which is an assumption, and for cloud. Kp forecasts for the third night are often wrong.`,
    `Efter tre timmar finns bara NOAA:s Kp-prognos. Ovalen för varje Kp kommer från en anpassning till ${FITTED_GRIDS} av NOAA:s egna tidigare kartor, i ungefärliga magnetiska koordinater (en centrerad dipol). Chansen räknar med att Kp kan slå fel med ungefär ett steg, vilket är ett antagande, och med molnen. Prognosen för tredje natten är ofta fel.`)}</p>
<p>${L('Cloud is a forecast of how much of the sky is covered, not where, so it is drawn as an even veil. The Sun, the Moon and the stars are computed. The Moon is drawn at twice its size so its phase shows, and the Milky Way as a plain band.',
    'Moln är en prognos för hur stor del av himlen som täcks, inte var, så de ritas som en jämn slöja. Solen, månen och stjärnorna är beräknade. Månen ritas dubbelt så stor för att fasen ska synas, och Vintergatan som ett enkelt band.')}</p>
<p>${L('A fist held out at arm’s length is about 10 degrees high.', 'En knytnäve på rak arm är ungefär 10 grader hög.')}</p>
<h3>${L('Sources', 'Källor')}</h3>
<ul>
<li>${L('Aurora, solar wind and Kp', 'Norrsken, solvind och Kp')}: ${a('https://www.spaceweather.gov/products/aurora-30-minute-forecast', 'NOAA Space Weather Prediction Center')}</li>
<li>${L('Cloud', 'Moln')}: ${a('https://api.met.no/', 'MET Norway')}, ${a('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}</li>
<li>${L('Past Kp', 'Tidigare Kp')}: ${a('https://kp.gfz.de/', 'GFZ Helmholtz Centre')}, CC BY 4.0</li>
<li>${L('Places', 'Orter')}: ${a('https://www.geonames.org/', 'GeoNames')}, CC BY 4.0</li>
<li>${L('Coastlines', 'Kustlinjer')}: ${a('https://www.naturalearthdata.com/', 'Natural Earth')}</li>
<li>${L('Stars', 'Stjärnor')}: ${a('https://www.wikidata.org/', 'Wikidata')}, CC0</li>
<li>${L('The storm of 20 January 2026: NOAA’s file, kept by the', 'Stormen den 20 januari 2026: NOAA:s fil, sparad av')} ${a('https://web.archive.org/', 'Internet Archive')}</li>
</ul>
${import.meta.env.PROD ? `<p>${L(`<a href="${base}places/">Aurora by place</a>`, `<a href="${base}sv/platser/">Norrsken ort för ort</a>`)}</p>\n` : ''}<p>${L('This site is not made or endorsed by NOAA or MET Norway. Your place stays in this browser. Its position, rounded to about a kilometre, goes to MET Norway to fetch the cloud forecast.',
    'Sidan är inte gjord eller godkänd av NOAA eller MET Norway. Din plats stannar i webbläsaren. Positionen, avrundad till ungefär en kilometer, skickas till MET Norway för att hämta molnprognosen.')}</p>
${config.supportUrl ? `<p>${a(config.supportUrl, L('Support this site', 'Stöd sidan'))}</p>` : ''}`;
}
