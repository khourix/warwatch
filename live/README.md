# The live lane

One Cloudflare Worker, awake all day, that reads the quick public feeds and passes them to the app as they change. The 30-minute
build is unchanged and stays the only thing that sets a level.

## Rules

- **It never moves a level.** Its daily numbers are filed as unscored series. Using one in a score needs its own study first.
- **Down is not quiet.** Each feed says live, late, down or off, with the time of its last good read. A feed that is down loses its
  part of the map; it never shows as an empty one.
- **Titles only.** A headline is its title, source and link. No article text is read or kept.
- **Heat is heat.** The satellites see something hot. They do not say what it is, and neither does the app.
- **It costs nothing.** It is built to stay inside Cloudflare's free plan (below).

## Files

| File                                                       | What it does                                                                                                   |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `src/feeds.ts`                                             | Every feed: where from, how often, which key                                                                   |
| `src/air.ts`, `alarms.ts`, `sea.ts`, `world.ts`, `news.ts` | Turn each source's answer into items, map parts and numbers                                                    |
| `src/book.ts`                                              | What is known: status, log, what counts as news, the day's record. No Cloudflare in it, so tests can run days  |
| `src/collector.ts`                                         | The object that is awake: a round every 15 seconds, two streams, the open apps                                 |
| `src/index.ts`                                             | The door: `/health`, `/live.json`, `/totals.json?day=`, `/ws`                                                  |
| `tables.py`                                                | Writes `src/tables.json` from Kestrel's own tables (boxes, words, aircraft, flares), so the two never disagree |
| `trial.py`                                                 | Reads `/health` and says whether a day passed                                                                  |

## Test

    npm ci
    npm test               # style, types, unit tests on real saved answers
    npm run test:worker    # the whole Worker in Cloudflare's runtime on this machine; every source is a stand-in

After a change to Kestrel's tables run `python3 live/tables.py`. `kestrel/tests/test_live.py` fails while it is behind.

## Deploy, switch on, switch off

`.github/workflows/live.yml` deploys it. It needs the Actions secrets `CLOUDFLARE_WORKERS_TOKEN` (made from Cloudflare's template
"Edit Cloudflare Workers") and `CLOUDFLARE_ACCOUNT_ID`. `CLOUDFLARE_API_TOKEN` is another key, for Cloudflare Radar.

`LANE` in `wrangler.jsonc`:

- `trial`: it reads everything and answers `/health` alone.
- `on`: the app may read it.
- `off`: it reads nothing.

A feed whose key is missing is `off`: it is not read, and the app does not speak of it. A new key reaches the lane with the next
deploy. `ADSBLOL_API_KEY` is free (<https://www.adsb.lol/request>); without it the lane has no aircraft and the app shows the build's.

The siren stream hangs up every two to three minutes. The lane calls it back in the next round, and the check every 15 seconds covers
the gap.

The trial passes when `python3 live/trial.py <address>` says so for one whole day: at least 99% of the rounds, inside the limits.

`/health` also names the parts of a feed that are not live (`not`), and how often a stream fell and how long it had stood (`falls`,
`lasted`).

## What it does not read, and why (tried from Cloudflare on 25 December 2026)

| Source                             | Answer from Cloudflare                                                                       |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| adsb.lol without a key             | 429 on every request: it allows 500 a day for each address, and Cloudflare's are shared      |
| adsb.lol near the 21 hubs, for GPS | One key's 1,000 a day are better spent on the aircraft. The build reads GPS every 30 minutes |
| adsb.fi                            | 403                                                                                          |
| OpenSky Network                    | None in 10 seconds. It says that it may block cloud companies                                |
| Google News searches               | 503 on all 17                                                                                |
| Launch Library (rocket launches)   | 429: it allows 15 an hour for each address, and Cloudflare's are shared                      |

## What the build does with it

With the repository variable `KESTREL_LIVE_URL` set to the lane's address, two things happen every 30 minutes. The app is built to
open the lane (`VITE_LIVE_URL`). And `kestrel/livelane.py` reads `/health` and says on Data health what is wrong with the lane, then
files each whole UTC day once in `kestrel/history/live_daily.csv`. Nothing that scores reads that file. Empty the variable and the
next build has neither.

## The free plan (read 24 December 2026)

| A day                                   | Allowed           | Used by design                                                              |
| --------------------------------------- | ----------------- | --------------------------------------------------------------------------- |
| Requests to the object, alarms included | 100,000           | 5,760 rounds, one for each visit, one for every 20 stream messages          |
| Time awake                              | 13,000 GB-seconds | 11,059: awake all day, whatever it does. A second such object would not fit |
| Rows written                            | 100,000           | about 20,000                                                                |

Past a limit Cloudflare refuses until midnight UTC; it does not charge. The ship stream asks for 50 named ships and not for whole
seas, because every message counts.
