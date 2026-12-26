// What a page tells search engines about its address, and other services about
// the card they draw when somebody posts a link to it.

/** The picture is public/og.jpg: Kiruna at 19:30 on 24 December 2026, taken from the page itself.
 * Its words and buttons are put aside, and the line beside the date says that the picture is drawn. */
const PICTURE = {
  en: 'Green aurora filling the sky over Kiruna on the evening of 24 December 2026, drawn by Aurora Here from NOAA’s maps.',
  sv: 'Grönt norrsken över hela himlen i Kiruna på kvällen den 24 december 2026, ritat av Aurora Here efter NOAA:s kartor.',
};

/** The site's address without a slash at its end, or nothing. Anything else than a whole address stops the build: online, nobody would notice. */
export function siteOf(url: string, where = 'siteUrl in src/config.ts'): string {
  if (!url || (/^https?:\/\/[^\s?#"<>/][^\s?#"<>]*$/i.test(url) && URL.canParse(url))) return url.replace(/\/+$/, '');
  console.error(`Correct ${where}: it is "${url}", and must be empty or a whole address such as https://example.org/aurora, starting with http:// or https:// and without spaces, ? or #.`);
  process.exit(1);
}

/** `path` starts and ends with a slash, `up` leads from the page to the root of the site, and the texts are ready for HTML. */
export function card(o: { site: string; path: string; up: string; lang: 'en' | 'sv'; title: string; desc: string; alternates?: string }): string {
  const own = (name: string, text: string) => `<meta property="og:${name}" content="${text}">`, { site } = o;
  // Without the site's address the picture's can only be relative. Some services follow that, others show no picture.
  return (site ? `<link rel="canonical" href="${site}${o.path}">${o.alternates ?? ''}${own('url', site + o.path)}` : '')
    + own('type', 'website') + own('title', o.title) + own('description', o.desc)
    + own('image', site ? `${site}/og.jpg` : `${o.up}og.jpg`) + own('image:width', '1200') + own('image:height', '630') + own('image:alt', PICTURE[o.lang])
    + '<meta name="twitter:card" content="summary_large_image">';
}
