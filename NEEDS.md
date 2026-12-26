# What the full version needs

**The full version:** it tells you when to go out. It watches the sky over your place all season and sends one message on the evening that is worth it. Its words for the chance ("slim", "fair", "good") have been tested against a winter of real sightings.

**What the prototype does instead:** it answers for tonight and the nights just ahead, while its page is open. It has no server and sends nothing. Its chance words have not been tested against sightings.

## What to get, in this order

| # | Need | Why | Cost or effort | Where I read it |
| --- | --- | --- | --- | --- |
| 1 | A web address | Messages and search engines need a fixed place to point to. Put it in `siteUrl` in `src/config.ts`. | A `github.io` address is free and will do. A name of your own, with VAT: .se SEK 361.25 a year, .com SEK 373.75. Both cost less the first year in an offer that ends on 31 December 2026. | [Loopia](https://www.loopia.se/domannamn/), read 25 December 2026 |
| 2 | Your yes to the weather service's terms | MET Norway's terms must be "read, understood and accepted by a human in authority". Commercial use is allowed. A busy site must "set up a caching proxy gateway": a relay of your own that keeps each answer for a while. | No price. Half an hour of reading. | [Terms](https://api.met.no/doc/TermsOfService) and [FAQ](https://api.met.no/doc/FAQ), read 25 December 2026 |
| 3 | A small server | To look at the sky when nobody has the page open, remember who wants a message, and be the relay in need 2. It will hold people's places and addresses, which are personal data: keep little, and say what you keep. | $5 a month at least. The free plan allows 10 milliseconds of computing per run, probably too little. About a week of building. My estimates, not tests. | [Cloudflare prices](https://developers.cloudflare.com/workers/platform/pricing/), read 25 December 2026 |
| 4 | A way to send the message | Web push is a notice sent through the browser. It needs no app. On an iPhone, people must add the page to their Home Screen before they can say yes, so offer e-mail too. | Push: I found no fee. E-mail: $0.10 per 1,000. A text message to Sweden: SEK 0.52 per part, without VAT. Some days of building, my estimate. | [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [Amazon SES](https://aws.amazon.com/ses/pricing/), [46elks](https://46elks.com/pricing/se-sek), read 25 December 2026 |
| 5 | Sightings from past years | To catch large errors before anyone gets a message. Aurorasaurus has public reports from 2014 to 2025. Its blog says it also asks for reports of seeing nothing. How many there are, I did not find. Kiruna's sky camera has a digital archive from 2001 on. Those are pictures, so someone must judge each night first. | Free. Both licences, CC0 and CC BY 4.0, allow commercial use. An older Kiruna page still says "non-commercial", so ask them which holds. About a week of work for Aurorasaurus alone, my estimate. | [Aurorasaurus data](https://zenodo.org/records/16783265) and [blog](https://blog.aurorasaurus.org/?p=2520), [Kiruna licence](https://www.irf.se/en/forskning/kago/license/), [older page](https://irf.se/en/forskning/kago/firmamentkamera/den-forsta-digitala-firmamentkameran-dasc-i-kiruna), read 25 December 2026 |
| 6 | A winter of answers from your own users | The real test. Save every forecast, and ask the next morning: did you look, and did you see it? Ask on some slim evenings too, or "slim" is never tested. | One dark season. About 70 answers for each word, spread over many nights, would place its share within about 12 points in a hundred, 95 times in 100. How many users that takes depends on how many answer. My estimate, not a test. | No source, my own reckoning |
| 7 | A partner that pays for trips | This is how it earns. `tours` in `src/config.ts` has empty slots for eight countries. | Free to join. Guide to Iceland pays 5% on Northern Lights tours, in Iceland only. Viator pays 8% on completed bookings. I did not check which aurora trips Viator sells, so seven slots have no partner yet. | [Guide to Iceland](https://guidetoiceland.is/affiliates) and [Viator](https://partnerresources.viator.com/), read 25 December 2026 |

One lead that did not hold was the Finnish Meteorological Institute's sky cameras. [Their rules](https://space.fmi.fi/MIRACLE/ASC/asc_rules_of_the_road_00.html) allow "teaching and non-commercial scientific research".

## What each one unlocks

1. Search engines get the right address for each page and a sitemap, and messages have somewhere to point.
2. Lets you go public with the cloud forecast in good conscience.
3. The page starts watching by itself. Once the relay's address is in `weatherUrl`, visitors' IP addresses no longer go to MET Norway with their place.
4. The message itself.
5. A first correction of the words.
6. The right to say "good chance" and show how often it was true.
7. Income, once there are readers. Guide to Iceland asks for "a real audience". Viator sets no minimum.

## Out of reach at any price

- **A sure promise.** Sudden bursts are not in the data, and the forecast for the nights ahead is coarse. A tested "good chance" will still fail on some evenings.
- **Where each curtain will stand.** NOAA's value is an average over about a hundred kilometres. The folds and rays will stay drawn, not known.
- **A guarantee from the weather service.** MET Norway says there are "no guarantees of delivery" and no contract to buy that would give one.
- **The nights nobody watched.** Old sightings exist where someone looked and wrote it down.
