#!/usr/bin/env python3
"""Dated snapshots of public feeds that keep no history of their own, stored under GitHub, so a later study can read what was
known on the day and not what the source says now (global monitoring plan, phase 0: collect before the build).

    python3 warwatch/lake.py collect due             # every group whose last slot has passed with no try since (lake.yml)
    python3 warwatch/lake.py collect fast            # disaster alerts, quakes, internet outages (slots every 3 hours, at :37)
    python3 warwatch/lake.py collect slow            # notices, travel advice, forecasts (slot daily at 06:07 UTC)
    python3 warwatch/lake.py collect daily           # yesterday's whole-world grids: fires, news events, jamming, blocking (12:17)
    python3 warwatch/lake.py collect all --dry-run   # fetch every source, report, store nothing (lake.yml on a pull request)
    python3 warwatch/lake.py status                  # one line per source, from lake/health.json
    python3 warwatch/lake.py check                   # fails when a source is down or stale (freshness.yml)

GitHub fires this repo's crons hours late or not at all, so lake.yml does not rely on them: the warwatch.yml chain, which runs
every 30 minutes, starts lake.yml, and `collect due` fetches only the groups whose slot has passed since their last try.

Each snapshot is compact JSON with sorted keys, gzipped, named <source>-<UTC stamp>.json.gz, and uploaded as an asset of the
GitHub release lake-<source>-<YYYY-MM>: a prerelease that is never marked latest. A stored file is never replaced. A snapshot
whose content matches the last one stored is not uploaded again. lake/manifest-<YYYY>.csv lists every stored file with its
release, rows, sizes and sha256, so the asset name and the hash prove which copy a study read.

lake/health.json keeps, per source, the last try, the last success, the last stored snapshot and a state:
ok, empty (answered with fewer rows than the source ever has), down (failed), nokey (its key is not set). A failed or empty
answer is never stored as a snapshot, so a dead feed is never read as a quiet world. Triage downstream runs on its own; this
file is how it knows which inputs it can trust.

Sources (every one free and public):
  gdacs      GDACS alerts, every hazard type: all levels for 7 days and Orange or Red for 90 days, alert levels as issued.
  usgs       USGS quakes of magnitude 4.5 and up in the last day, and the significant ones of the week, with the PAGER level.
  ioda       IODA internet outage events (country, region and network) in the last 48 hours.
  radar      Cloudflare Radar outage annotations and traffic anomalies in the last 7 days (needs CLOUDFLARE_API_TOKEN).
  who_don    WHO Disease Outbreak News, the newest 50, with each notice's last edit.
  travel_us  US State Department travel advisories, every country.
  travel_uk  UK FCDO travel advice, every country: alert status and the latest change note.
  travel_ca  Canada's travel advice, every country.
  travel_de  Germany's Federal Foreign Office travel warnings, every country.
  hdx_signals  OCHA's HDX Signals: automated alerts when food, conflict, displacement or price data turn sharply worse.
  views      VIEWS (Uppsala and PRIO) conflict fatality forecasts by country and month, the current run.
  ucdp_candidate  The newest monthly UCDP candidate release, as first published (needs UCDP_TOKEN).
  reliefweb  ReliefWeb's newest disasters and reports (needs an approved RELIEFWEB_APPNAME).
  firms_n20, firms_n21  Yesterday's VIIRS fire detections on NOAA-20 and NOAA-21, counted on a 0.25 degree world grid (needs
             FIRMS_MAP_KEY). Two satellites, never one: each is its own source with its own health.
  gdelt      Yesterday's GDELT 1.0 events counted by country, first-level region, CAMEO root code and quad class.
  gpsjam     The whole-world GPSJam file two days back: aircraft with good and bad navigation per H3 cell.
  ooni       Yesterday's OONI measurements by country and test.

Feeds that can be fetched later in full are kept here only as whole-world aggregates, so the global screen has the same
history everywhere; their raw rows stay with the source.
"""
import csv
import datetime as dt
import gzip
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import config as C  # noqa: E402
import sources as S  # noqa: E402

ROOT = os.path.join(os.path.dirname(HERE), "lake")
HEAD = ["stored_at", "source", "release", "asset", "rows", "json_bytes", "gz_bytes", "sha256"]
# each group's slot: (minutes after midnight UTC of the first slot, hours between slots); `collect due` fetches a group once its
# latest slot has passed with no try since
SLOTS = {"fast": (37, 3), "slow": (6 * 60 + 7, 24), "daily": (12 * 60 + 17, 24)}
STALE_H = {"fast": 18, "slow": 54, "daily": 54}   # GitHub fires crons late and sometimes not at all, so allow missed runs
SECRET_ENV = ("CLOUDFLARE_API_TOKEN", "FIRMS_MAP_KEY", "UCDP_TOKEN", "RELIEFWEB_APPNAME", "GITHUB_TOKEN")
DOWN_AFTER = 3                       # consecutive failed tries before `check` fails


class NoKey(Exception):
    """The source needs a key that is not set. Reported, never counted as a failure."""


def scrub(text, extra=()):
    """An error message with every key value replaced, so health.json (public) never carries one."""
    text = str(text)
    for v in [os.environ.get(k, "") for k in SECRET_ENV] + list(extra):
        if v and len(v) >= 4:
            text = text.replace(v, "***")
    return text


def _key(name, given=None):
    v = given if given is not None else os.environ.get(name, "")
    if not v:
        raise NoKey(f"{name} is not set")
    return v


def fetch_bytes(url, retries=3, timeout=240, wait=10):
    """A binary download (S.get decodes text). The error names the host only."""
    err = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": C.USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            err = f"HTTP {e.code}"
            if e.code in (400, 401, 403, 404):
                break
        except Exception as e:
            err = str(e)[:160]
        time.sleep(wait * (i + 1))
    raise RuntimeError(f"{err} @ {urllib.parse.urlsplit(url).netloc}")


# ---- fetchers: each takes (get, now) and returns (payload, rows) ----------------------------------------------------------
GDACS = ("https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF"
         "&alertlevel={}&fromDate={}&toDate={}&pagesize=100&pagenumber={}")
GDACS_DROP = ("htmldescription", "icon", "iconoverall")   # the plain description and the alert fields say the same


def _gdacs_pages(get, levels, a, b, pages=10):
    out = []
    for n in range(1, pages + 1):
        try:
            p = get(GDACS.format(levels, a, b, n), retries=2)
        except Exception:
            if n == 1:
                raise
            break   # a page past the end is not always an empty list
        feats = (p or {}).get("features") or []
        for f in feats:
            props = f.get("properties") or {}
            for k in GDACS_DROP:
                props.pop(k, None)
        out += feats
        if len(feats) < 100:
            break
    return out


def fetch_gdacs(get, now):
    d = now.date()
    recent = _gdacs_pages(get, "Green;Orange;Red", d - dt.timedelta(days=7), d)
    major = _gdacs_pages(get, "Orange;Red", d - dt.timedelta(days=90), d)
    ids = {((f.get("properties") or {}).get("eventtype"), (f.get("properties") or {}).get("eventid")) for f in recent + major}
    return {"all_levels_7d": recent, "orange_red_90d": major}, len(ids)


USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/{}.geojson"


def fetch_usgs(get, now):
    out = {}
    for k in ("4.5_day", "significant_week"):
        p = get(USGS.format(k), retries=2)
        meta = dict(p.get("metadata") or {})
        meta.pop("generated", None)   # changes every minute; leaving it in would store every copy
        out[k] = {"metadata": meta, "features": p.get("features") or []}
    return out, len({f.get("id") for v in out.values() for f in v["features"]})


IODA = "https://api.ioda.inetintel.cc.gatech.edu/v2/outages/events?"
IODA_LIMIT = 5000


def fetch_ioda(get, now):
    t = int(now.timestamp())
    a = t - 2 * 86400
    p = get(IODA + urllib.parse.urlencode({"from": a, "until": t, "limit": IODA_LIMIT}), retries=2)
    if p.get("error"):
        raise RuntimeError(f"IODA error: {str(p['error'])[:120]}")
    events = p.get("data") or []
    return {"from": a, "until": t, "limit": IODA_LIMIT, "truncated": len(events) >= IODA_LIMIT, "events": events}, len(events)


RADAR = "https://api.cloudflare.com/client/v4/radar/"


def fetch_radar(get, now, token=None):
    token = token if token is not None else os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not token:
        raise NoKey("CLOUDFLARE_API_TOKEN is not set")
    hdr = {"Authorization": "Bearer " + token}
    q = urllib.parse.urlencode({"dateRange": "7d", "limit": 500, "format": "json"})
    out, rows = {}, 0
    for key, path in (("outages", "annotations/outages"), ("anomalies", "traffic_anomalies")):
        p = get(f"{RADAR}{path}?{q}", headers=hdr, retries=2)
        if p.get("success") is False:
            raise RuntimeError(f"Radar {path}: {str(p.get('errors'))[:120]}")
        res = p.get("result") or {}
        out[key] = res
        rows += sum(len(v) for v in res.values() if isinstance(v, list))
    return out, rows


WHO = ("https://www.who.int/api/news/diseaseoutbreaknews?$top=50&$orderby=PublicationDateAndTime%20desc"
       "&$select=Id,DonId,UrlName,Title,PublicationDateAndTime,LastModified,Summary")


def fetch_who(get, now):
    items = (get(WHO, retries=2) or {}).get("value") or []
    return {"notices": items}, len(items)


STATE = "https://cadataapi.state.gov/api/TravelAdvisories"


def fetch_travel_us(get, now):
    items = get(STATE, retries=2)
    if not isinstance(items, list):
        raise RuntimeError("State Department feed is not a list")
    return {"advisories": items}, len(items)


FCDO = "https://www.gov.uk/api/content/foreign-travel-advice"


def fetch_travel_uk(get, now, sleep=time.sleep):
    """The index lists every country without its alert status, so each country page is read (about 230, once a day)."""
    kids = ((get(FCDO, retries=2) or {}).get("links") or {}).get("children") or []
    out, failed = [], []
    for k in kids:
        bp = k.get("base_path") or ""
        if not bp.startswith("/foreign-travel-advice/"):
            continue
        try:
            p = get("https://www.gov.uk/api/content" + bp, retries=2, wait=3)
        except Exception:
            failed.append(bp)
            continue
        d = p.get("details") or {}
        out.append({"base_path": bp, "title": p.get("title"), "country": (k.get("details") or {}).get("country") or d.get("country"),
                    "alert_status": d.get("alert_status") or [], "change_description": d.get("change_description"),
                    "reviewed_at": d.get("reviewed_at"), "public_updated_at": p.get("public_updated_at"),
                    "updated_at": p.get("updated_at")})
        sleep(0.1)
    if kids and len(failed) * 10 > len(kids):
        raise RuntimeError(f"{len(failed)} of {len(kids)} FCDO country pages failed")
    return {"countries": out, "failed": failed}, len(out)


CANADA = "https://data.international.gc.ca/travel-voyage/index-alpha-eng.json"


def fetch_travel_ca(get, now):
    p = get(CANADA, retries=2) or {}
    meta = dict(p.get("metadata") or {})
    meta.pop("generated", None)
    data = p.get("data") or {}
    return {"metadata": meta, "data": data}, len(data)


GERMANY = "https://www.auswaertiges-amt.de/opendata/travelwarning"


def fetch_travel_de(get, now):
    resp = (get(GERMANY, retries=2) or {}).get("response") or {}
    rows = sum(1 for v in resp.values() if isinstance(v, dict) and v.get("countryCode"))
    return {"response": resp}, rows



# ---- second wave (11 December 2026): grids and forecasts kept whole-world, and feeds that need a key -------------------
FIRMS_API = "https://firms.modaps.eosdis.nasa.gov/api/area/csv/{key}/{source}/world/1/{day}"
FIRMS_CELL = 0.25
FIRMS_FIELDS = ["lat", "lon", "points", "high_confidence", "night", "frp_sum", "frp_max"]


def firms_grid(text, day, cell=FIRMS_CELL):
    """FIRMS CSV -> (rows of FIRMS_FIELDS per grid cell with any detection on `day`, points counted).
    The cell is named by its south-west corner. Confidence 'h' or 'high' counts as high."""
    rd = csv.DictReader(io.StringIO(text))
    if not rd.fieldnames or "latitude" not in rd.fieldnames:
        raise RuntimeError(f"FIRMS answer is not CSV: {text[:80]!r}")
    by, n = {}, 0
    for r in rd:
        if r.get("acq_date") != day:
            continue
        try:
            lat, lon, frp = float(r["latitude"]), float(r["longitude"]), float(r.get("frp") or 0)
        except (TypeError, ValueError):
            continue
        k = (round((lat // cell) * cell, 2), round((lon // cell) * cell, 2))
        a = by.setdefault(k, [0, 0, 0, 0.0, 0.0])
        a[0] += 1
        a[1] += str(r.get("confidence", "")).lower() in ("h", "high")
        a[2] += r.get("daynight") == "N"
        a[3] += frp
        a[4] = max(a[4], frp)
        n += 1
    return [[k[0], k[1], a[0], a[1], a[2], round(a[3], 1), round(a[4], 1)] for k, a in sorted(by.items())], n


def _firms(source):
    def fetch(get, now, key=None):
        key = _key("FIRMS_MAP_KEY", key)
        day = (now.date() - dt.timedelta(days=1)).isoformat()
        try:
            text = get(FIRMS_API.format(key=key, source=source, day=day), raw=True, retries=2, timeout=300)
        except Exception as e:   # S.get's message ends with the URL, and the key is in the path
            raise RuntimeError(f"FIRMS {source} {day}: {scrub(str(e).split(' @ ')[0], [key])}") from None
        rows, n = firms_grid(text, day)
        return {"day": day, "source": source, "cell_deg": FIRMS_CELL, "fields": FIRMS_FIELDS, "cells": rows}, n
    fetch.__name__ = f"fetch_firms_{source.lower()}"
    return fetch


GDELT = "http://data.gdeltproject.org/events/{}.export.CSV.zip"
GDELT_FIELDS = ["sqldate", "country_fips", "adm1", "root_code", "quad_class", "events", "articles", "goldstein_mean", "tone_mean"]


def gdelt_counts(text):
    """GDELT 1.0 daily events (58 tab-separated columns) -> rows of GDELT_FIELDS by event date, ActionGeo country and
    first-level region, CAMEO root code and quad class; and the events counted."""
    by, n, bad = {}, 0, 0
    for line in text.splitlines():
        f = line.split("\t")
        if len(f) != 58:
            bad += 1
            continue
        try:
            arts, gs, tone = int(f[33] or 0), float(f[30] or 0), float(f[34] or 0)
        except ValueError:
            bad += 1
            continue
        a = by.setdefault((f[1], f[51], f[52], f[28], f[29]), [0, 0, 0.0, 0.0])
        a[0] += 1
        a[1] += arts
        a[2] += gs
        a[3] += tone
        n += 1
    if bad > n:
        raise RuntimeError(f"GDELT file has {bad} malformed lines and {n} good ones")
    return [[*k, a[0], a[1], round(a[2] / a[0], 2), round(a[3] / a[0], 2)] for k, a in sorted(by.items())], n


def fetch_gdelt(get, now, fetch=None):
    """Yesterday's daily events file. GDELT posts it in the morning UTC, so before then (a pull request's dry run at night)
    yesterday's file is a 404 and the day before is read instead; the payload names the day it holds."""
    fetch = fetch or fetch_bytes
    day = now.date() - dt.timedelta(days=1)
    try:
        raw = fetch(GDELT.format(day.strftime("%Y%m%d")))
    except RuntimeError as e:
        if not str(e).startswith("HTTP 404"):
            raise
        day -= dt.timedelta(days=1)
        raw = fetch(GDELT.format(day.strftime("%Y%m%d")))
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        name = z.namelist()[0]
        text = z.read(name).decode("utf-8", "replace")
    rows, n = gdelt_counts(text)
    return {"day": day.isoformat(), "file": name, "fields": GDELT_FIELDS, "rows": rows}, n


GPSJAM = "https://gpsjam.org/data/{}-h3_4.csv"


def fetch_gpsjam(get, now):
    """The whole-world daily file (H3 cells of resolution 4: aircraft with good and with bad navigation). Two days back,
    as the build reads it, because yesterday's file is not always out."""
    day = (now.date() - dt.timedelta(days=2)).isoformat()
    raw = get(GPSJAM.format(day), raw=True, retries=2, timeout=120)
    lines = raw.strip().splitlines()
    if not lines or not lines[0].startswith("hex"):
        raise RuntimeError(f"GPSJam file has no header: {raw[:60]!r}")
    rows = []
    for line in lines[1:]:
        p = line.split(",")
        if len(p) >= 3:
            rows.append([p[0], int(p[1]), int(p[2])])
    return {"day": day, "fields": ["h3", "good", "bad"], "cells": rows}, len(rows)


OONI = "https://api.ooni.io/api/v1/aggregation?"


def fetch_ooni(get, now):
    """Yesterday's measurements by country and test: counts of ok, anomaly, confirmed blocking and failure."""
    a = now.date() - dt.timedelta(days=1)
    q = urllib.parse.urlencode({"since": a.isoformat(), "until": now.date().isoformat(), "axis_x": "probe_cc", "axis_y": "test_name"})
    rows = (get(OONI + q, retries=2, timeout=120) or {}).get("result") or []
    return {"day": a.isoformat(), "rows": rows}, len(rows)


HDX_SIGNALS = "https://data.humdata.org/api/3/action/package_show?id=hdx-signals"


def fetch_hdx_signals(get, now):
    """OCHA's automated alerts when food security, conflict, displacement or food-price data turn sharply worse."""
    pkg = (get(HDX_SIGNALS, retries=2) or {}).get("result") or {}
    res = [r for r in pkg.get("resources") or [] if str(r.get("format", "")).lower() == "csv"]
    if not res:
        raise RuntimeError("HDX Signals has no CSV resource")
    text = get(res[0]["url"], raw=True, retries=2, timeout=120)
    rows = list(csv.DictReader(io.StringIO(text)))
    return {"resource": res[0].get("name"), "last_modified": res[0].get("last_modified"), "rows": rows}, len(rows)


VIEWS_API = "https://api.viewsforecasting.org/"
VIEWS_RUN = re.compile(r"\b([a-z]+\d*)_(\d{4})_(\d{2})_t(\d+)\b")


def views_latest(text):
    """The newest fatalities run named anywhere in `text` (fatalities002_2026_11_t01 style), or None."""
    runs = [m for m in VIEWS_RUN.finditer(text or "") if m.group(1).startswith("fatalities")]
    if not runs:
        return None
    return max(runs, key=lambda m: (int(m.group(2)), int(m.group(3)), int(m.group(4)), m.group(1))).group(0)


def _text_or_error(url, timeout=60):
    """The body of a response, or of the HTTP error that answers it (the API lists its runs in a 422 body)."""
    req = urllib.request.Request(url, headers={"User-Agent": C.USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.read().decode("utf-8", "replace")


def fetch_views(get, now, body=None):
    """VIEWS (Uppsala and PRIO) state-based conflict fatality forecasts by country and month, from the newest run. There is
    no 'current' alias: the run is read from the API's index, or from the list of valid runs it gives for a wrong one."""
    body = body or _text_or_error
    run = views_latest(body(VIEWS_API)) or views_latest(body(VIEWS_API + "current/cm/sb"))
    if not run:
        raise RuntimeError("VIEWS lists no fatalities run")
    url, rows, meta = f"{VIEWS_API}{run}/cm/sb?pagesize=1000", [], {"run": run}
    for _ in range(60):
        p = get(url, retries=2, timeout=120) or {}
        rows += p.get("data") or []
        for k in ("start_date", "end_date", "row_count"):
            if k in p and k not in meta:
                meta[k] = p[k]
        url = p.get("next_page") or ""
        if not url:
            break
    return {"meta": meta, "rows": rows}, len(rows)


def fetch_ucdp_candidate(get, now, token=None):
    """The newest monthly candidate release of UCDP GED (organised violence with deaths, geocoded). Each candidate release
    carries its own slice of months and is revised in the next yearly release, so the first-published version is kept."""
    token = _key("UCDP_TOKEN", token)
    hdr = {"x-ucdp-access-token": token}
    yy = now.year % 100
    version = None
    for y in (yy, yy - 1):   # in January the new year's first candidate may not be out yet
        for n in range(14, 0, -1):
            try:
                p = get(f"{S.UCDP_API}{y}.0.{n}?pagesize=1&page=0", headers=hdr, retries=1, timeout=60)
            except Exception:
                continue
            if p.get("Result"):
                version = f"{y}.0.{n}"
                break
        if version:
            break
    if not version:
        raise RuntimeError("no UCDP candidate release answered")
    events, page = [], 0
    while page < 100:
        p = get(f"{S.UCDP_API}{version}?pagesize=1000&page={page}", headers=hdr, retries=2, timeout=90)
        events += p.get("Result") or []
        if not p.get("NextPageUrl"):
            break
        page += 1
    return {"version": version, "events": events}, len(events)


RELIEFWEB = "https://api.reliefweb.int/v2/{}?appname={}&preset=latest&profile=list&limit={}"


def fetch_reliefweb(get, now, appname=None):
    """ReliefWeb's newest disasters and reports. UNVERIFIED live: needs an approved app name (RELIEFWEB_APPNAME)."""
    appname = _key("RELIEFWEB_APPNAME", appname)
    out = {}
    for kind, limit in (("disasters", 200), ("reports", 500)):
        out[kind] = (get(RELIEFWEB.format(kind, urllib.parse.quote(appname), limit), retries=2) or {}).get("data") or []
    return out, sum(len(v) for v in out.values())


# name: (group, fetcher, fewest rows a working answer has)
SOURCES = {
    "gdacs": ("fast", fetch_gdacs, 1),
    "usgs": ("fast", fetch_usgs, 1),
    "ioda": ("fast", fetch_ioda, 1),
    "radar": ("fast", fetch_radar, 1),
    "who_don": ("slow", fetch_who, 10),
    "travel_us": ("slow", fetch_travel_us, 100),
    "travel_uk": ("slow", fetch_travel_uk, 150),
    "travel_ca": ("slow", fetch_travel_ca, 150),
    "travel_de": ("slow", fetch_travel_de, 150),
    "hdx_signals": ("slow", fetch_hdx_signals, 1),
    "views": ("slow", fetch_views, 1000),
    "ucdp_candidate": ("slow", fetch_ucdp_candidate, 100),
    "reliefweb": ("slow", fetch_reliefweb, 10),
    "firms_n20": ("daily", _firms("VIIRS_NOAA20_NRT"), 5000),
    "firms_n21": ("daily", _firms("VIIRS_NOAA21_NRT"), 5000),
    "gdelt": ("daily", fetch_gdelt, 20000),
    "gpsjam": ("daily", fetch_gpsjam, 1000),
    "ooni": ("daily", fetch_ooni, 100),
}


def select(which):
    """'fast', 'slow', 'daily', 'all' or a comma list of source names -> names, in SOURCES order."""
    if which == "all":
        return list(SOURCES)
    if which in ("fast", "slow", "daily"):
        return [k for k, v in SOURCES.items() if v[0] == which]
    names = [w.strip() for w in which.split(",") if w.strip()]
    bad = [n for n in names if n not in SOURCES]
    if bad or not names:
        raise SystemExit(f"unknown source {', '.join(bad) or which!r}; known: {', '.join(SOURCES)}")
    return names


# ---- snapshot, manifest, health --------------------------------------------------------------------------------------------
def snapshot(payload):
    """-> (json bytes, sha256 of them, gzip bytes). Same payload, same bytes: sorted keys, fixed separators, no gzip time."""
    body = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return body, hashlib.sha256(body).hexdigest(), gzip.compress(body, 9, mtime=0)


def stamp(now):
    return now.strftime("%Y-%m-%dT%H:%M:%SZ")


def release_tag(name, now):
    return f"lake-{name}-{now:%Y-%m}"


def asset_name(name, now):
    return f"{name}-{now:%Y%m%dT%H%M%SZ}.json.gz"


def _manifests():
    if not os.path.isdir(ROOT):
        return []
    return sorted(os.path.join(ROOT, f) for f in os.listdir(ROOT) if f.startswith("manifest-") and f.endswith(".csv"))


def last_sha(name):
    """sha256 of the newest stored snapshot of a source, or None."""
    for path in reversed(_manifests()):
        with open(path, newline="") as f:
            rows = [r for r in csv.DictReader(f) if r["source"] == name]
        if rows:
            return rows[-1]["sha256"]
    return None


def manifest_add(row, now):
    os.makedirs(ROOT, exist_ok=True)
    path = os.path.join(ROOT, f"manifest-{now:%Y}.csv")
    new = not os.path.exists(path)
    with open(path, "a", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        if new:
            w.writerow(HEAD)
        w.writerow([row[k] for k in HEAD])


def health_load():
    try:
        with open(os.path.join(ROOT, "health.json")) as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def health_save(h):
    os.makedirs(ROOT, exist_ok=True)
    tmp = os.path.join(ROOT, "health.json.tmp")
    with open(tmp, "w") as f:
        json.dump(h, f, indent=1, sort_keys=True)
        f.write("\n")
    os.replace(tmp, os.path.join(ROOT, "health.json"))


# ---- storage: GitHub release assets ----------------------------------------------------------------------------------------
class GitHubStore:
    """Uploads an asset to a release of this repo, making the release (a prerelease, never latest) on first use."""
    API = "https://api.github.com"
    UPLOADS = "https://uploads.github.com"

    def __init__(self, token, repo, opener=None):
        if not token:
            raise SystemExit("GITHUB_TOKEN is not set; use --dry-run to fetch without storing")
        self.token, self.repo = token, repo
        self.opener = opener or urllib.request.urlopen
        self.ids = {}

    def _call(self, method, url, body=None, ctype="application/json"):
        req = urllib.request.Request(url, data=body, method=method, headers={
            "Authorization": "Bearer " + self.token, "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28", "User-Agent": C.USER_AGENT, "Content-Type": ctype})
        try:
            with self.opener(req, timeout=120) as r:
                raw = r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise RuntimeError(f"GitHub {method} {url.split('?')[0].split('/repos/')[-1][:80]}: HTTP {e.code}") from None
        return json.loads(raw) if raw else {}

    def release_id(self, tag, source):
        if tag not in self.ids:
            rel = self._call("GET", f"{self.API}/repos/{self.repo}/releases/tags/{tag}")
            if rel is None:
                body = (f"Dated snapshots of the public feed `{source}`, stored by warwatch/lake.py. Each asset is gzipped JSON; "
                        f"lake/manifest-<year>.csv lists them with their sha256. The data stays under its source's own terms.")
                rel = self._call("POST", f"{self.API}/repos/{self.repo}/releases", json.dumps({
                    "tag_name": tag, "name": tag, "body": body, "prerelease": True, "make_latest": "false"}).encode())
            self.ids[tag] = rel["id"]
        return self.ids[tag]

    def put(self, tag, source, name, gz):
        rid = self.release_id(tag, source)
        q = urllib.parse.urlencode({"name": name})
        got = self._call("POST", f"{self.UPLOADS}/repos/{self.repo}/releases/{rid}/assets?{q}", gz, "application/gzip")
        if not got or got.get("size") != len(gz):
            raise RuntimeError(f"upload of {name} not confirmed")
        return got


# ---- collect ---------------------------------------------------------------------------------------------------------------
def collect(names, store=None, now=None, get=None, dry=False, log=print):
    """Fetches each source once; stores a new snapshot when its content changed. -> (health of the sources tried, exit code).
    Exit code 1 when every source tried failed, when a store failed, or, in a dry run, when any source failed or came back
    short. A source without its key is reported and skipped."""
    get = get or S.get
    health = {} if dry else health_load()
    tried, bad, store_bad = {}, 0, 0
    for name in names:
        group, fetch, min_rows = SOURCES[name]
        t = now or dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
        h = dict(health.get(name) or {})
        h.update(group=group, last_try=stamp(t))
        try:
            payload, rows = fetch(get, t)
        except NoKey as e:
            h.update(state="nokey", error=str(e))
            log(f"{name}: no key ({e})")
            tried[name] = health[name] = h
            continue
        except Exception as e:
            msg = scrub(e)
            h.update(state="down", error=msg[:240], fails=int(h.get("fails") or 0) + 1)
            log(f"{name}: DOWN {msg[:200]}")
            bad += 1
            tried[name] = health[name] = h
            continue
        if rows < min_rows:
            h.update(state="empty", rows=rows, error=f"{rows} rows, a working answer has at least {min_rows}",
                     fails=int(h.get("fails") or 0) + 1)
            log(f"{name}: EMPTY {rows} rows (fewest expected {min_rows})")
            bad += 1
            tried[name] = health[name] = h
            continue
        body, sha, gz = snapshot(payload)
        h.update(state="ok", error="", fails=0, rows=rows, last_ok=stamp(t), json_bytes=len(body), gz_bytes=len(gz))
        if dry:
            log(f"{name}: ok {rows} rows, {len(body)} bytes, {len(gz)} gzipped (dry run, not stored)")
        elif sha == last_sha(name):
            h["stored"] = "unchanged"
            log(f"{name}: ok {rows} rows, unchanged since {h.get('last_stored', 'the last copy')}")
        else:
            tag, asset = release_tag(name, t), asset_name(name, t)
            try:
                store.put(tag, name, asset, gz)
            except Exception as e:
                msg = scrub(e)
                h.update(state="down", error=f"store: {msg[:200]}", fails=int(h.get("fails") or 0) + 1)
                log(f"{name}: STORE FAILED {msg[:200]}")
                store_bad += 1
                tried[name] = health[name] = h
                continue
            manifest_add({"stored_at": stamp(t), "source": name, "release": tag, "asset": asset, "rows": rows,
                          "json_bytes": len(body), "gz_bytes": len(gz), "sha256": sha}, t)
            h.update(stored=asset, last_stored=stamp(t))
            log(f"{name}: ok {rows} rows, stored {tag}/{asset} ({len(gz)} bytes)")
        tried[name] = health[name] = h
    if not dry:
        health_save(health)
    live = [k for k, v in tried.items() if v["state"] != "nokey"]
    code = 1 if store_bad or (dry and bad) or (live and bad == len(live)) else 0
    return tried, code


# ---- status and check ------------------------------------------------------------------------------------------------------
def last_slot(group, now):
    """-> the latest slot of the group at or before now (fast: 00:37, 03:37 ... UTC; slow: 06:07; daily: 12:17)."""
    first, every = SLOTS[group]
    step = every * 60
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    mins = int((now - midnight).total_seconds() // 60)
    if mins >= first:
        return midnight + dt.timedelta(minutes=first + (mins - first) // step * step)
    return midnight - dt.timedelta(days=1) + dt.timedelta(minutes=first + (24 * 60 - 1 - first) // step * step)


def due_groups(health, now):
    """-> the groups whose latest slot has passed with no try of any of their sources since, in SLOTS order. A group never
    tried is due."""
    out = []
    for group in SLOTS:
        tries = [h.get("last_try") for k, h in health.items() if (h.get("group") or SOURCES.get(k, ("",))[0]) == group]
        tries = [dt.datetime.strptime(t, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc) for t in tries if t]
        if not tries or max(tries) < last_slot(group, now):
            out.append(group)
    return out


def _age_h(ts, now):
    if not ts:
        return None
    t = dt.datetime.strptime(ts, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
    return (now - t).total_seconds() / 3600


def problems(health, now):
    """-> list of (source, reason) for sources down DOWN_AFTER tries in a row or with no success inside their stale limit.
    A source without its key is not a problem; one never tried yet is not either."""
    out = []
    for name, h in sorted(health.items()):
        if h.get("state") == "nokey":
            continue
        if int(h.get("fails") or 0) >= DOWN_AFTER:
            out.append((name, f"{h.get('state')} {h['fails']} tries in a row: {h.get('error', '')[:120]}"))
            continue
        age = _age_h(h.get("last_ok"), now)
        limit = STALE_H.get(h.get("group"), STALE_H["slow"])
        if age is None:
            if (_age_h(h.get("last_try"), now) or 0) > limit:
                out.append((name, f"never succeeded since {h.get('last_try')}"))
        elif age > limit:
            out.append((name, f"last success {h['last_ok']}, {age:.0f} h ago (limit {limit} h)"))
    return out


def status_lines(health, now):
    lines = []
    for name in SOURCES:
        h = health.get(name)
        if not h:
            lines.append(f"{name:14} not collected yet")
            continue
        age = _age_h(h.get("last_ok"), now)
        when = f"{age:.0f} h ago" if age is not None else "never"
        lines.append(f"{name:14} {h.get('state', '?'):6} rows {h.get('rows', '-')!s:>6}  last ok {when:>9}  "
                     f"stored {h.get('stored', '-')}{'  ' + h['error'][:80] if h.get('error') else ''}")
    return lines


def main(argv):
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    if len(argv) >= 2 and argv[0] == "collect":
        dry = "--dry-run" in argv[2:]
        if argv[1] == "due":
            groups = due_groups(health_load(), now)
            if not groups:
                print("lake: no group is due")
                return 0
            print(f"lake: due now: {', '.join(groups)}")
            names = [k for k, v in SOURCES.items() if v[0] in groups]
        else:
            names = select(argv[1])
        store = None if dry else GitHubStore(os.environ.get("GITHUB_TOKEN", ""), os.environ.get("GITHUB_REPOSITORY", "khourix/warwatch"))
        tried, code = collect(names, store=store, dry=dry)
        summ = os.environ.get("GITHUB_STEP_SUMMARY")
        if summ:
            with open(summ, "a") as f:
                f.write("\n".join(["```"] + status_lines(tried, now) + ["```", ""]))
        return code
    if argv == ["status"]:
        print("\n".join(status_lines(health_load(), now)))
        return 0
    if argv == ["check"]:
        health = health_load()
        if not health:
            print("lake: no health file yet, nothing to check")
            return 0
        bad = problems(health, now)
        for name, why in bad:
            print(f"::error::lake source {name}: {why}")
        ok = len([k for k, v in health.items() if v.get("state") == "ok"])
        print(f"lake: {ok} of {len(health)} sources ok, {len(bad)} down or stale")
        return 1 if bad else 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
