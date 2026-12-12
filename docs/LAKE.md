# The lake: dated snapshots of feeds that keep no history

Some public feeds show only the present. GDACS revises an alert level, USGS updates a PAGER level, a
government rewrites its travel advice, and the earlier version is gone. A study that later asks "what was
known on that day" can only answer it if someone kept a copy on the day. `warwatch/lake.py` keeps that copy.

This is phase 0 of the global monitoring plan: collect first, so the history exists by the time the
detection and triage are built. Nothing on the page reads the lake yet.

## What is collected

| Source | What is kept | How often |
|---|---|---|
| `gdacs` | GDACS alerts for every hazard type: all levels for 7 days, Orange and Red for 90 days | every 3 hours |
| `usgs` | USGS quakes of magnitude 4.5 and up in the last day, and the week's significant ones, with PAGER level | every 3 hours |
| `ioda` | IODA internet outage events for countries, regions and networks, last 48 hours | every 3 hours |
| `radar` | Cloudflare Radar outage annotations and traffic anomalies, last 7 days | every 3 hours |
| `who_don` | WHO Disease Outbreak News, the newest 50 notices with their last edit | daily |
| `travel_us` | US State Department travel advisories, every country | daily |
| `travel_uk` | UK FCDO travel advice, every country: alert status and latest change note | daily |
| `travel_ca` | Canada's travel advice, every country | daily |
| `travel_de` | Germany's Federal Foreign Office travel warnings, every country | daily |
| `hdx_signals` | OCHA's HDX Signals: alerts when food, conflict, displacement or price data turn sharply worse | daily |
| `views` | VIEWS conflict fatality forecasts by country and month, the current run | daily, stored when it changes |
| `ucdp_candidate` | The newest monthly UCDP candidate release, as first published | daily, stored when it changes |
| `reliefweb` | ReliefWeb's newest disasters and reports (waits for an approved app name) | daily |
| `firms_n20`, `firms_n21` | Yesterday's VIIRS fire detections on NOAA-20 and NOAA-21, counted on a 0.25° world grid | daily |
| `gdelt` | Yesterday's GDELT events by country, first-level region, CAMEO root code and quad class | daily |
| `gpsjam` | The whole-world GPSJam file: aircraft with good and bad navigation per H3 cell | daily |
| `ooni` | Yesterday's OONI measurements by country and test | daily |

Feeds whose past can be fetched later in full (FIRMS, GDELT, GPSJam, OONI) are kept only as whole-world
aggregates, so the global screen has the same history everywhere. Their raw rows stay with the source.
ACLED rows are never copied: its licence forbids republishing them, and this lake is public.

Not collected yet, and why:

- Australia's Smartraveller levels: its export timed out at 180 seconds from GitHub's runners on 11 December.
  It may need the home runner in `warwatch-collect`.
- IPC food-security phases: the API needs a key. GloFAS flood forecasts: they need a Copernicus account.
  IDMC displacement: the API needs a client id.
- FAA NOTAMs worldwide: the build already makes the one bulk call a day the FAA allows; the snapshot will
  come from that call, not a second one.
- adsb.lol, OpenSky, Global Fishing Watch, Black Marble and AIS at world scale: each is gigabytes a day to
  process. They are kept for the build phase, when the world grid exists.
- WFP food prices, POLECAT, CrisisWatch, ECDC's weekly report and INFORM keep their history online, and
  election calendars look forward, so these are read when the screen needs them.

## When it runs

GitHub fires this repo's crons hours late or not at all: the daily jobs ran 13 to 17 hours late on 11 December,
and no lake cron fired in its first five slots. So the lake does not depend on them. The `warwatch.yml` chain,
which runs every 30 minutes, starts `lake.yml` at most every 25 minutes, and `lake.py collect due` fetches only
the groups whose slot has passed with no try since: fast every 3 hours from 00:37 UTC, slow daily from 06:07,
daily from 12:17. The crons stay as a fallback if the chain stops, and they collect only what is due too.

## Where it is stored

- Each snapshot is gzipped JSON, named `<source>-<UTC stamp>.json.gz`, and stored as an asset of the
  GitHub release `lake-<source>-<YYYY-MM>`. These releases are prereleases and never marked latest.
- A stored file is never replaced. A snapshot that matches the last stored one is not stored again.
- `lake/manifest-<YYYY>.csv` lists every stored file with its release, rows, sizes and sha256.
- `lake/health.json` holds each source's last try, last success, last stored file and state:
  `ok`, `empty`, `down` or `nokey`. A failed or empty answer is never stored, so a dead feed is
  never read as a quiet world. The `lake` job in `freshness.yml` fails when a source has failed
  three tries in a row or has had no success for several missed runs.

## Reading it

    gh release list --repo khourix/warwatch | grep lake-
    gh release download lake-usgs-2026-12 --repo khourix/warwatch --pattern 'usgs-202612*'
    python3 warwatch/lake.py status

Check a file's sha256 against the manifest before a study reads it.
