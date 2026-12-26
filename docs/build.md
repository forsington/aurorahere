# Build

| | |
| --- | --- |
| `npm test` | type check and unit tests, on recorded NOAA files |
| `npm run build` | the site in `dist/`, with 450 pages: 380 places in English, 67 of them in Swedish too, two lists and the front page. Places whose text would be the same as another's are left out |
| `npm run smoke` | after a build: opens it on recorded data, checks every link and takes pictures (needs Edge or Chrome). Other ways to run it are in [docs/checks.md](checks.md) |
| `uv run pipeline/land.py` and others | rebuild the data, or record a night: [docs/data.md](data.md) |

`src/config.ts` holds the site address (`siteUrl`), a support link (`supportUrl`) and links for guided trips by country (`tours`). Nothing is shown for an empty one. It also holds `structure`, which draws the folds and rays, and the addresses that the cloud forecast (`weatherUrl`) and NOAA's files (`noaaUrl`) are fetched from. Both addresses must stay filled in. `NEEDS.md` lists what a full version would take.

## Hosting

Set `siteUrl` in `src/config.ts` first, folder included, such as `https://example.github.io/aurorahere`. It gives search engines the right address for each page and adds a sitemap. Until it is set, a shared link has its title and text everywhere, but no picture on services that need the picture's full address. Search engines only look for `robots.txt` at the root of a domain, so in a folder the sitemap has to be handed to them by hand.

Any static host works: build, and serve `dist/`. All links are relative, so it can sit at the root of a domain or in a folder.

For GitHub Pages, after pushing:

1. In the repository's Settings, under Pages, set Source to "GitHub Actions".
2. Under Actions, choose Pages and press "Run workflow".

Nothing is published until you do that, and a later push does not publish by itself.

GitHub's terms do not allow Pages for a site that is mainly a shop or a paid service. Donation links are allowed.

The cloud forecast comes from MET Norway, straight from each visitor's browser, so MET Norway stores the visitor's IP address together with the place. [Their terms](https://api.met.no/doc/TermsOfService) must be accepted by a person before the service is used, so read them first. A site with little traffic may use the forecast without a proxy, though they recommend one there too. A busier one must have a caching proxy of its own, which is not included. The details are in [DATA-LICENSES.md](../DATA-LICENSES.md#the-cloud-forecast-on-a-public-site).
