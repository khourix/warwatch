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

Feeds whose past can be fetched later (FIRMS, GDELT, ACLED, UCDP, the adsb.lol archive) are not copied here.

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
