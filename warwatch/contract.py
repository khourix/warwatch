"""Data contract v1: the JSON files the new app reads, written next to the page every run. Standard library only.

    data/v1/brief.json                 first paint: headline, levels, the feed of the last 30 days (about 45 KB), and the data's health
                                       for the top bar ("health", added November 2026: {statuses, sources: [{source, why}],
                                       everyMinutes, lateAfterMinutes}, or null when it could not be built)
    data/v1/theatres/<id>.json         one theatre in full
    data/v1/signals/index.json         every signal, with a 40-point spark line
    data/v1/signals/series/<id>.json   one signal's full history, loaded on demand
    data/v1/signals/buildup.json       every theatre's five group histories over the last 60 days, for the Signals page (about 25 KB)
    data/v1/map/live.json              aircraft, ships, fires, bases, warnings, places; each chokepoint says whether the dark-ship
                                       and loitering data cover it ("gfw", added November 2026)
    data/v1/bases/<id>.json            one base in full, with its radar history and image chips
    data/v1/record.json                the forward record, the model's gates, siren tempo, data health, and what the tripwires and
                                       readings did before the newest past events ("past", added November 2026; null when it could
                                       not be built, so the run still writes every file)
    data/v1/events.json                the labelled event list

Every file carries {"schema": "warwatch/v1", "kind": ..., "generated": ...}. Positions are [lon, lat], as in GeoJSON.
The files are built from the page data (dashboard.build_data), so the old page and the new app always show the same run.
SHAPES below is the contract; validate() checks a file against it and the tests run it on every file.
"""
import datetime as dt
import json
import os
import re

import config as C
import geo
import share
from tells import SHORT as _TELL_SHORT

SCHEMA = "warwatch/v1"
GROUPS = {"logistics": "Logistics", "financial": "Markets", "behavioral": "People", "information": "News", "geospatial": "Physical"}

# kind -> {key: type}; a key ending in [] is a list whose items must carry the keys in ITEMS[kind + "." + key]
NUM = (int, float)
OPT_NUM = (int, float, type(None))
SHAPES = {
    "brief": {"generated": str, "headline": str, "counts": dict, "global": dict, "regions[]": list, "theatres[]": list, "feed[]": list, "model": dict,
              "health": (dict, type(None)), "replay": (dict, type(None))},
    "theatre": {"id": str, "name": str, "region": str, "level": str, "score": OPT_NUM, "signals": dict, "tells[]": list, "groups": dict, "official[]": list,
                "history[]": list, "items[]": list, "events[]": list, "center": (list, type(None)), "countries": list},
    "signals": {"generated": str, "groups": dict, "signals[]": list},
    "series": {"id": str, "points": list, "zHistory": list},
    "buildup": {"dates": list, "theatres[]": list},
    "map": {"theatres": dict, "aircraft[]": list, "ships[]": list, "fires[]": list, "bases[]": list, "warnings[]": list, "cities[]": list,
            "chokepoints[]": list},
    "base": {"id": str, "name": str, "state": str, "ll": list, "radar": list, "why": str, "images": dict, "parts[]": list},
    "record": {"forward": (list, type(None)), "model": (dict, type(None)), "tempo": dict, "health": dict, "past[]": (list, type(None))},
    "events": {"through": str, "events[]": list},
    "status": {"theatre": str, "name": str, "level": str, "buildup": str, "reading": OPT_NUM, "lit": list, "url": str},
}
ITEMS = {
    "brief.regions": {"id": str, "name": str, "theatres": list, "level": str},
    "brief.theatres": {"id": str, "name": str, "region": str, "level": str, "tellsOn": int, "tellsTotal": int, "strong": int, "context": (str, type(None)),
                       "groups": dict, "levels": list, "wires": list, "tellsLit": list},
    "brief.feed": {"date": str, "kind": str, "theatre": str, "title": str, "detail": str, "to": dict},
    "theatre.tells": {"id": str, "name": str, "on": bool, "says": str},
    "theatre.official": {"name": str, "id": str, "date": str, "value": str},
    "theatre.history": list,
    "theatre.items": {"date": str, "kind": str, "text": str},
    "theatre.events": {"date": str, "kind": str, "text": str},
    "signals.signals": {"id": str, "label": str, "group": str, "theatre": str, "z": OPT_NUM, "status": str, "spark": list},
    "buildup.theatres": {"id": str, "name": str, "groups": dict},
    "map.aircraft": {"ll": list, "call": str, "class": str},
    "map.ships": {"ll": list, "name": str},
    "map.fires": {"ll": list, "mw": NUM, "date": str, "class": str},
    "map.bases": {"id": str, "name": str, "state": str, "ll": list},
    "map.warnings": {"ll": list, "text": str},
    "base.parts": {"part": str, "state": str, "history": list, "images": dict},
    "map.cities": {"ll": list, "name": str, "theatre": str},
    "map.chokepoints": {"ll": list, "name": str, "gfw": bool},
    "events.events": {"date": str, "theatre": str, "kind": str, "text": str},
    "record.past": {"date": str, "theatre": str, "site": str, "kind": str, "text": str, "tripwires": dict, "window": int, "groups": dict},
}
# kind.key -> {key: type} for an object (not a list) that must carry these keys when it is there
FIELDS = {
    "brief.replay": {"heatFrom": str, "tripwires": dict},
    "brief.health": {"statuses": dict, "sources": list, "everyMinutes": int, "lateAfterMinutes": int},
    "record.health": {"errors": list, "statuses": dict},
}


def validate(obj):
    """-> list of problems; empty when the file matches its kind's shape."""
    out = []
    if obj.get("schema") != SCHEMA:
        return [f"schema is {obj.get('schema')!r}, not {SCHEMA!r}"]
    kind = obj.get("kind")
    if kind not in SHAPES:
        return [f"unknown kind {kind!r}"]
    for key, typ in SHAPES[kind].items():
        name = key[:-2] if key.endswith("[]") else key
        if name not in obj:
            out.append(f"{kind}: missing {name}")
            continue
        if not isinstance(obj[name], typ):
            out.append(f"{kind}.{name}: {type(obj[name]).__name__}, expected {typ}")
            continue
        sub = FIELDS.get(f"{kind}.{name}")
        if sub and isinstance(obj[name], dict):
            for k, t in sub.items():
                if not isinstance(obj[name].get(k), t):
                    out.append(f"{kind}.{name}.{k}: {type(obj[name].get(k)).__name__}, expected {t}")
            if name == "health" and isinstance(obj[name].get("sources"), list):
                for i, x in enumerate(obj[name]["sources"]):
                    if not (isinstance(x, dict) and isinstance(x.get("source"), str) and isinstance(x.get("why"), str)):
                        out.append(f"{kind}.health.sources[{i}]: expected {{source, why}} strings")
        item = ITEMS.get(f"{kind}.{name}")
        if key.endswith("[]") and item and obj[name] is not None:
            for i, x in enumerate(obj[name]):
                if isinstance(item, type):
                    if not isinstance(x, item):
                        out.append(f"{kind}.{name}[{i}]: {type(x).__name__}, expected {item.__name__}")
                    continue
                for k, t in item.items():
                    if k not in x:
                        out.append(f"{kind}.{name}[{i}]: missing {k}")
                    elif not isinstance(x[k], t):
                        out.append(f"{kind}.{name}[{i}].{k}: {type(x[k]).__name__}, expected {t}")
                if len(out) > 20:
                    return out
    for k in ("ll", "center"):   # positions are [lon, lat]
        v = obj.get(k)
        if isinstance(v, list) and len(v) == 2 and not (-180 <= v[0] <= 180 and -90 <= v[1] <= 90):
            out.append(f"{kind}.{k}: {v} is not [lon, lat]")
    return out


def _head(kind, generated, **body):
    return dict({"schema": SCHEMA, "kind": kind, "generated": generated}, **body)


def _r(x, n=3):
    return None if x is None else round(x, n)


class _LL:
    """Page pixels (the region-wide Mercator in geo.region_map) -> [lon, lat]."""

    def __init__(self, m):
        self.p = geo.Proj(geo.REGION, m["w"], m["h"]) if m else None

    def __call__(self, xy):
        if not self.p or not xy:
            return None
        lon, lat = self.p.lonlat(*xy)
        return [round(lon, 3), round(lat, 3)]


def _box_center(t):
    if t not in C.BOXES:
        return None
    la0, la1, lo0, lo1 = C.BOXES[t]
    return [round((lo0 + lo1) / 2, 3), round((la0 + la1) / 2, 3)]


def _view(t):
    v = C.THEATRES.get(t, {}).get("view")
    return [[v[0], v[2]], [v[1], v[3]]] if v else None


def _region_of(data):
    return {k: r for r in data.get("regions") or [] for k in r["kids"]}


def _scored(series, t):
    return [s for s in series if s["t"] == t and s.get("z") is not None and s["st"] == "ok"]


def _groups(data, t, top=0):
    th = data["theatres"][t]
    out = {}
    for d, name in GROUPS.items():
        v = th["doms"].get(d) or {}
        g = {"z": v.get("z"), "fast": bool(v.get("fast"))}
        if top:
            best = sorted([s for s in _scored(data["series"], t) if s["d"] == d], key=lambda s: -abs(s["z"]))[:top]
            g.update(history=v.get("h") or [], top=[{"id": s["id"], "label": s["l"], "z": s["z"]} for s in best])
        out[name] = g
    return out


LINES = ("watch", "elevated", "critical")


def lines(v):
    """Where the Watch, Elevated and Critical lines sit on the 0 to 100 reading (engine.logistic_score of each threshold): Watch at
    50 and Critical at 90 by construction, Elevated in between, per theatre. None when the theatre has no reading (no thresholds).
    They come from the unrounded thresholds the score and the level use (the engine's "lines", the page data's "ln"), rounded only
    here, to 2 places; data from before that falls back to the thresholds as stored (rounded to 3 places).
    Added November 2026, optional: an app without it draws Watch at 50 and Critical at 90 and no Elevated line."""
    ln = v.get("ln")
    if ln and len(ln) == 3:
        return {k: round(x, 2) for k, x in zip(LINES, ln)}
    th = v.get("th")
    if not th or len(th) != 3:
        return None
    import engine
    return {k: round(engine.logistic_score(z, th), 2) for k, z in zip(LINES, th)}


def _ctx(t):
    """-> (context line, month checked) for a theatre, or (None, None)."""
    v = (C.CONTEXT.get(t) or (None, None)) if hasattr(C, "CONTEXT") else (None, None)
    return v[0], v[1]


def now_tier(t):
    """Added November 2026: the theatre's "Now" answer, set by hand with its context line (config.CONTEXT): "war", "strikes",
    "tension", or None when nothing is set. It says what is already happening; the level says whether signals are building."""
    v = C.CONTEXT.get(t) if hasattr(C, "CONTEXT") else None
    tier = v[2] if v and len(v) > 2 else None
    return tier if tier in getattr(C, "NOW_TIERS", ()) else None


TREND_DAYS = 30


def trend(data, t):
    """Added November 2026: the theatre's 0 to 100 reading for each of the last TREND_DAYS days, rebuilt from the group histories
    the build-up strips carry (dashboard.dom_strips: each day as engine.theatre_composite builds today, from every signal's own
    score history) with today's group weights and today's lines. [[day, reading or None]] oldest first. Display only: it gives the
    board its direction; no level, chance or record reads it. A day with fewer than two groups reading is None, as it is live."""
    import dashboard
    import engine
    v = data["theatres"][t]
    th = v.get("th")
    if not th or len(th) != 3:
        return []
    doms = v.get("doms") or {}
    end = dt.date.fromisoformat(data["strip_end"]) if data.get("strip_end") else dashboard._day(data["generated"])
    hist = {d: list((doms.get(d) or {}).get("h") or []) for d in C.DOMAINS}
    n = max((len(h) for h in hist.values()), default=0)
    if not n:
        return []
    out = []
    for k in range(max(0, n - TREND_DAYS), n):
        day = (end - dt.timedelta(days=n - 1 - k)).isoformat()
        vals, ws = [], []
        for d in C.DOMAINS:
            h = hist[d]
            j = k - (n - len(h))
            z = h[j] if 0 <= j < len(h) else None
            w = (doms.get(d) or {}).get("w")
            if z is not None and w:
                vals.append(z)
                ws.append(w)
        if len(vals) < 2:
            out.append([day, None])
            continue
        zc = (engine.mpi(vals, ws)[2] - 100) / 10
        out.append([day, round(engine.logistic_score(zc, th), 1)])
    return out


def change7(tr):
    """The reading's change over 7 days from a trend ([[day, reading]]): the latest reading minus the one 7 days before it, to one
    decimal, or None when either is missing."""
    by = {d: x for d, x in tr}
    if not tr or tr[-1][1] is None:
        return None
    last = dt.date.fromisoformat(tr[-1][0])
    prev = by.get((last - dt.timedelta(days=7)).isoformat())
    return None if prev is None else round(tr[-1][1] - prev, 1)


def shares(data, t):
    """Added November 2026: each group's share of the reading, in percent, from the engine's contributions (weight times the group's
    reading over the total weight of the groups that read). Only groups that push the reading up count; None when nothing does."""
    doms = data["theatres"][t].get("doms") or {}
    c = {GROUPS[d]: max(0.0, (doms.get(d) or {}).get("c") or 0.0) for d in GROUPS}
    tot = sum(c.values())
    return {k: round(100 * x / tot, 1) for k, x in c.items()} if tot > 0 else None


def _pts(data, sid):
    s = next((x for x in data["series"] if x["id"] == sid), None)
    return s, [(p[0], p[1]) for p in (s.get("pts") if s else None) or [] if isinstance(p[1], (int, float))]


def _usual(pts, skip=7, days=365):
    """The usual level of a daily series: the median and the 10th and 90th percentiles of the year before its last `skip` points."""
    if len(pts) < skip + 20:
        return None
    end = dt.date.fromisoformat(pts[-1][0][:10])
    old = sorted(v for d, v in pts[:-skip] if (end - dt.date.fromisoformat(d[:10])).days <= days)
    if len(old) < 20:
        return None
    q = lambda f: old[min(len(old) - 1, int(f * len(old)))]
    return {"median": round(q(.5), 2), "low": round(q(.1), 2), "high": round(q(.9), 2), "days": len(old)}


def _recent(pts, days=7):
    if not pts:
        return None
    end = dt.date.fromisoformat(pts[-1][0][:10])
    v = [x for d, x in pts if (end - dt.date.fromisoformat(d[:10])).days < days]
    return sum(v) / len(v) if v else None


def _fmt(x):
    return f"{x:.0f}" if abs(x) >= 10 else f"{x:.1f}".rstrip("0").rstrip(".")


def question(data, t):
    """Added November 2026: the question a theatre's page opens with (config.QUESTIONS) and a one-line answer from the first of its
    series that has data. "flow": the last 7 days' mean against the year's usual median; "count": the latest 7-day count. The
    words follow fixed cut-offs, so the same numbers always read the same way. None when no series answers."""
    q = getattr(C, "QUESTIONS", {}).get(t)
    if not q:
        return None
    text, ids, how = q
    for sid in ids:
        s, pts = _pts(data, sid)
        if not s or len(pts) < 8:
            continue
        u = _usual(pts)
        src = {"series": sid, "label": s["l"], "url": s.get("url", ""), "last": pts[-1][0]}
        if how == "flow":
            r = _recent(pts)
            if r is None or not u or u["median"] <= 0:
                continue
            k = r / u["median"]
            word = "Barely." if k < .25 else "Partly." if k < .75 else "Yes, much as usual." if k < 1.25 else "Yes, busier than usual."
            say = f"About {_fmt(r)} a day over the last week, {round(100 * k)}% of the usual {_fmt(u['median'])}."
            return dict(src, q=text, word=word, say=say, value=round(r, 2), usual=u)
        last = pts[-1][1]
        word = "No." if last == 0 else "Yes."
        say = (f"{_fmt(last)} in the last 7 days" + (f", against a usual {_fmt(u['median'])}." if u else ".")) if last else \
              ("None in the last 7 days" + (f", against a usual {_fmt(u['median'])}." if u else "."))
        return dict(src, q=text, word=word, say=say, value=last, usual=u)
    return None


# The Situation panel's context numbers: series id prefix -> (source, licence or terms). Shown on the theatre's Overview with their
# usual level and their source. None of them is in the reading: most are new families (catalog.NOT_TESTED), the rest are actions.
SITUATION = (
    ("hormuz_", "hormuz.now", "CC BY 4.0"),
    ("portwatch_", "IMF PortWatch", "IMF terms of use"),
    ("geoconf_", "GeoConfirmed", "Terms being confirmed"),
    ("aisday_sanctioned_", "OFAC SDN list and AIS", "OFAC: US government work, public domain"),
    ("flights_sanc_", "OFAC SDN list and adsb.lol", "OFAC: public domain; adsb.lol: ODbL"),
    ("tzeva_", "Tzeva Adom", "Public alerts"),
    ("uaair_", "alerts.in.ua", "Public alerts"),
    ("state_", "US State Department", "US government work, public domain"),
    ("ca_", "Government of Canada", "Open Government Licence, Canada"),
)
SITUATION_SKIP = ("state_dep_", "state_main_", "state_od_")


def situation(data, t):
    """Added November 2026: [{id, label, short, value, last, change7, usual, source, licence, url, untested}] for the theatre's context
    numbers (SITUATION), in that order. A series with no points yet is left out, so a card appears with its first data."""
    out = []
    for pre, src, lic in SITUATION:
        for s in data["series"]:
            if s["t"] != t or not s["id"].startswith(pre) or s["id"].startswith(SITUATION_SKIP):
                continue
            _, pts = _pts(data, s["id"])
            if not pts:
                continue
            by = dict(pts)
            last_d = dt.date.fromisoformat(pts[-1][0][:10]) if len(pts[-1][0]) >= 10 else None
            prev = by.get((last_d - dt.timedelta(days=7)).isoformat()) if last_d else None
            out.append({"id": s["id"], "label": s["l"], "short": re.sub(r"\s*\([^)]*\)\s*$", "", s["l"]), "value": round(pts[-1][1], 2), "last": pts[-1][0],
                        "change7": None if prev is None else round(pts[-1][1] - prev, 2), "usual": _usual(pts),
                        "source": src, "licence": lic, "url": s.get("url", ""), "untested": bool(s.get("ut"))})
    return out


FEED_DAYS = 30    # the strip under the map shows 30 days; the bell, the last 7


def _num(m):
    return f"{round(float(m.group()), 1):g}"


def _fire_items(data, since):
    """Unusual fires, one item per theatre and day: the live map for the days it covers, the 21-day cluster cache
    (history/cache/fire_anoms.csv, read with the imagery review) for the days before."""
    import firecls
    import store
    fires = (data.get("map") or {}).get("fires") or []
    first = min((f["d"] for f in fires if f.get("d")), default="9999")
    by = {}
    for f in fires:
        if f.get("c") in firecls.ANOMALY and f.get("d", "") >= since:
            by.setdefault((f.get("th", ""), f["d"]), []).append((f.get("p") or 0, f.get("site", "")))
    rev = firecls.load_review()
    for r in store.cache_rows(firecls.ANOMS):
        if len(r) != 9 or r[0] == "cid":
            continue
        day, c, rv = r[4][:10], r[8], rev.get(r[0]) or {}
        if not since <= day < first or c not in firecls.ANOMALY:
            continue
        v, lc = rv.get("verdict"), rv.get("lc")
        if (v == "scar" and lc == "cropland") or (lc == "water" and v in ("none", "unclear")) or (v == "none" and c == "anom" and int(r[7]) - 10 < firecls.ANOM_AT):
            continue     # the satellite image explained it (burnt field, flare on water) or took it below the anomaly bar
        by.setdefault((r[1], day), []).append((float(r[6] or 0), ""))
    out = []
    for (t, d), L in by.items():
        mw, site = max(L)
        site = site or next((x for _, x in L if x), "")
        title = (("Heat " + (f"near {site}" if site else "with no usual source")) if len(L) == 1
                 else f"{len(L)} unusual fires" + (f", one near {site}" if site else ""))
        out.append({"date": d, "kind": "fire", "theatre": t, "title": title, "detail": f"Strongest {round(mw)} MW, NASA VIIRS",
                    "to": {"view": "theatre", "id": t, "tab": "ground"}})
    return out


def feed(data):
    """What happened on each of the last FEED_DAYS days, newest first: timing tells fired, US and UK travel steps, CrisisWatch
    ratings and strike waves (data["hist"], built from the hash-chained records), base changes on satellite radar (every pass
    replayed), unusual fires (one item per theatre and day) and CrisisWatch alerts."""
    day = data["generated"][:10]
    since = (dt.date.fromisoformat(day) - dt.timedelta(days=FEED_DAYS - 1)).isoformat()
    out, seen = [], set()

    def add(item):
        key = (item["date"][:10], item["theatre"], item["kind"], item["title"])
        if item["date"][:10] >= since and key not in seen:
            seen.add(key)
            out.append(item)
    for t, v in data["theatres"].items():
        for x in v.get("tells") or []:
            if x.get("on") and x.get("date"):
                rec = x.get("rec") or {}
                detail = (f"Tripwire. Fired before {rec['caught']} of {rec['events']} past events" if rec.get("events")
                          else "Tripwire. New, no history to test yet")
                add({"date": x["date"], "kind": "tell", "theatre": t, "title": x["n"], "detail": detail, "to": {"view": "theatre", "id": t}})
    for t, h in (data.get("hist") or {}).items():
        if t not in data["theatres"] or t == "global":
            continue
        for i in h.get("items") or []:
            d, k, text = i[0] + ("-01" if len(i[0]) == 7 else ""), i[1], i[2]
            to = {"view": "theatre", "id": t}
            if k == "tell":
                add({"date": d, "kind": "tell", "theatre": t, "title": text, "detail": "Tripwire", "to": to})
            elif k == "wave":
                add({"date": d, "kind": "tell", "theatre": t, "title": "Strike wave", "detail": text.split(": ", 1)[-1].capitalize(), "to": to})
            elif k == "advisory":
                head, _, rest = text.partition(": ")
                add({"date": d, "kind": "official", "theatre": t, "title": head, "detail": re.sub(r"\d+\.\d+", _num, rest).capitalize() + ". US State Department", "to": to})
            elif k == "advice":
                add({"date": d, "kind": "official", "theatre": t, "title": text, "detail": "UK Foreign Office", "to": to})
            elif k == "rating" and d[:7] >= since[:7]:
                add({"date": d, "kind": "official", "theatre": t, "title": text, "detail": "Crisis Group, monthly", "to": to})
    m = data.get("map") or {}
    # basewatch's own words (STATE_WHY): radar counts bright objects; whether they are aircraft, ships or vehicles is a guess
    words = {"out": "far fewer bright objects than usual", "in": "far more bright objects than usual", "changed": "one pass differed"}
    for b in m.get("bases") or []:
        name = b["n"].split(",")[0]
        to = {"view": "base", "id": b["id"]}
        last = b.get("last") or ""
        if b.get("st") in words:
            add({"date": last, "kind": "base", "theatre": b.get("th", ""), "title": f"{name}: {words[b['st']]}",
                 "detail": "Satellite radar, one pass" if b["st"] == "changed" else "Satellite radar, two passes", "to": to})
        for d, st in b.get("ev") or []:
            near = last and b.get("st") in words and abs((dt.date.fromisoformat(d) - dt.date.fromisoformat(last[:10])).days) <= 1
            if st in words and not near:
                add({"date": d, "kind": "base", "theatre": b.get("th", ""), "title": f"{name}: {words[st]}",
                     "detail": "Satellite radar, one pass" if st == "changed" else "Satellite radar, two passes", "to": to})
    for f in _fire_items(data, since):
        add(f)
    for t, v in data["theatres"].items():
        for o in v.get("official") or []:
            if o["n"].startswith("CrisisWatch") and re.search(r"alert|deteriorated", o["v"]):
                d = o["d"] + ("-01" if len(o["d"]) == 7 else "")
                if not any(x["theatre"] == t and x["title"].startswith("CrisisWatch") and x["date"][:7] == d[:7] for x in out):
                    add({"date": d, "kind": "official", "theatre": t, "title": f"CrisisWatch: {o['v']}", "detail": "Crisis Group, monthly", "to": {"view": "theatre", "id": t}})
    for t in data["theatres"]:
        if t == "global":
            continue
        for item in _safe("level changes", level_items, data, t) or []:
            add(item)
    for f in out:
        f["tier"] = tier(f)
    return sorted(out, key=lambda f: f["date"], reverse=True)


RANK = {"Normal": 0, "Watch": 1, "Elevated": 2, "Critical": 3}
WORD = {"Normal": "Steady"}


def level_items(data, t):
    """Added November 2026: a feed item for each day the build-up level changed, from the levels kept for the last FEED_DAYS days
    (day_levels: each day's first run, only days the model was off). A gap in the kept days is not read as a change."""
    out, prev = [], None
    for d, lv in day_levels(data, t):
        if prev and lv != prev[1] and lv in RANK and prev[1] in RANK and \
                (dt.date.fromisoformat(d) - dt.date.fromisoformat(prev[0])).days == 1:
            up = RANK[lv] > RANK[prev[1]]
            out.append({"date": d, "kind": "level", "theatre": t, "title": f"Build-up {'rose' if up else 'fell'} to {WORD.get(lv, lv)}",
                        "detail": f"From {WORD.get(prev[1], prev[1])}, at the day's first run", "to": {"view": "theatre", "id": t}})
        prev = (d, lv)
    return out


def tier(f):
    """Added November 2026: "key" for the few changes worth a notification (a tripwire or strike wave, a build-up level change, a
    base that differed on two radar passes, a government raising its advice or ordering departures, a CrisisWatch alert), "routine"
    for the rest (heat, a single pass, advice rewritten, monthly ratings). The bell counts key items only."""
    k, title, detail = f["kind"], f["title"], f.get("detail", "")
    if k in ("tell", "level"):
        return "key"
    if k == "base":
        return "key" if "two passes" in detail else "routine"
    if k == "official":
        if title.startswith("US travel advisories raised"):
            return "key"
        if title.startswith("US ordered or authorised departures"):
            n = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", title)]
            return "key" if len(n) >= 2 and n[1] > n[0] else "routine"
        if title.startswith("CrisisWatch") and re.search(r"alert", title, re.I):
            return "key"
    return "routine"


def _replay_since(data):
    return (dt.date.fromisoformat(data["generated"][:10]) - dt.timedelta(days=FEED_DAYS - 1)).isoformat()


def _iso_day(x):
    """A whole ISO date string, or None."""
    try:
        return dt.date.fromisoformat(x).isoformat() if isinstance(x, str) and len(x) == 10 else None
    except ValueError:
        return None


def day_levels(data, t):
    """Added November 2026, for replaying the last FEED_DAYS days on Watch: [[day, level]] oldest first, the level the page showed at
    each day's first run (dashboard.hist_json "levels", from the hash-chained forward record). Only days the model was off are
    there, so a missing day is one whose level was not kept, never a quiet one. A malformed row is left out, not the list."""
    since, out = _replay_since(data), []
    for r in ((data.get("hist") or {}).get(t) or {}).get("levels") or []:
        d = _iso_day(r[0]) if isinstance(r, (list, tuple)) and len(r) == 2 else None
        if not d or not isinstance(r[1], str) or not r[1]:
            print(f"::warning title=Replay levels::skipped a level row that is not [day, level]: {str(r)[:120]}", flush=True)
            continue
        if d >= since:
            out.append([d, r[1]])
    return sorted(out)


def day_wires(data, t):
    """Added November 2026, for replaying the last FEED_DAYS days on Watch: [[day, [tripwire ids]]] oldest first, the tripwires lit
    at each day's first run (dashboard.hist_json "lit", from the hash-chained forward tells record, the same way day_levels reads
    the level). A day the record has no rows for is missing, so the app says it was not kept; an empty list is a day with nothing
    lit. A malformed row is left out, not the list."""
    since, out = _replay_since(data), {}
    for r in ((data.get("hist") or {}).get(t) or {}).get("lit") or []:
        d = _iso_day(r[0]) if isinstance(r, (list, tuple)) and len(r) == 2 else None
        if not d or not isinstance(r[1], list):
            print(f"::warning title=Replay tripwires::skipped a row that is not [day, [ids]]: {str(r)[:120]}", flush=True)
            continue
        if d >= since:
            out[d] = [k for k in r[1] if isinstance(k, str) and k]
    return [[d, out[d]] for d in sorted(out)]


def replay_keep(data):
    """Added November 2026: what the replay on Watch needs beside the per-theatre rows. heatFrom: the first day the feed can hold
    unusual fires (the cluster cache keeps firecls.KEEP_DAYS days; the live map covers less), so a replayed day before it says heat
    was not kept, not that there was none. Every other lane reaches back the whole FEED_DAYS: official steps come from the 90-day
    history, base changes from about 60 radar passes. tripwires: id to name, for the lit ids in day_wires."""
    import firecls
    import tells
    day = dt.date.fromisoformat(data["generated"][:10])
    return {"heatFrom": (day - dt.timedelta(days=firecls.KEEP_DAYS)).isoformat(), "tripwires": {x["id"]: x["name"] for x in tells.TELLS}}


def brief(data):
    head, counts = share.summary(data)
    reg = _region_of(data)
    order = [t for t in data.get("order", data["theatres"]) if t in data["theatres"] and t != "global"]
    ths = []
    for t in order:
        v = data["theatres"][t]
        ctx, ctxd = _ctx(t)
        sc = _scored(data["series"], t)
        ths.append({"id": t, "name": v["name"], "region": reg[t]["id"] if t in reg else "", "level": v["level"], "score": v.get("score"),
                    "standingRisk": v.get("xu"), "tellsOn": sum(1 for x in v.get("tells") or [] if x.get("on")), "tellsTotal": len(v.get("tells") or []),
                    "tellsLit": [x["id"] for x in v.get("tells") or [] if x.get("on") and x.get("id")],
                    "strong": sum(1 for s in sc if abs(s["z"]) >= 3), "context": ctx, "contextChecked": ctxd,
                    "spillover": t in (data.get("spill") or {}), "parents": (data.get("spill") or {}).get(t, []), "center": _box_center(t),
                    "groups": {k: g["z"] for k, g in _groups(data, t).items()}, "lines": lines(v), "levels": _safe("levels", day_levels, data, t) or [],
                    "wires": _safe("wires", day_wires, data, t) or [], "now": now_tier(t)})
        tr = _safe("trend", trend, data, t) or []
        ths[-1].update(trend=[x[1] for x in tr], trendEnd=tr[-1][0] if tr else None, change7=change7(tr))
    mo = data.get("model") or {}
    g = data.get("global") or {}
    return _head("brief", data["generated"], demo=bool(data.get("demo")), eventsThrough=(data.get("events") or {}).get("through", ""),
                 headline=head, counts=dict(counts, strong=sum(x["strong"] for x in ths), basesWatched=len((data.get("map") or {}).get("bases") or [])), **{"global": {"level": g.get("level"), "score": g.get("score"), "lead": g.get("lead")}},
                 regions=[{"id": r["id"], "name": r["name"], "theatres": r["kids"], "level": r["level"], "lead": r.get("lead")} for r in data.get("regions") or []],
                 theatres=ths, feed=feed(data)[:400],
                 model={"version": mo.get("v"), "fitted": mo.get("fitted"), "active": bool(mo.get("active")), "gates": mo.get("gates")},
                 health=_safe("health", health, data), replay=_safe("replay", replay_keep, data))


def theatre(data, t):
    v = data["theatres"][t]
    reg = _region_of(data)
    ctx, ctxd = _ctx(t)
    ev = (data.get("events") or {}).get("list") or []
    hist = (data.get("hist") or {}).get(t) or {}
    sc = _scored(data["series"], t)
    return _head("theatre", data["generated"], id=t, name=v["name"], region=reg[t]["name"] if t in reg else "", level=v["level"], score=v.get("score"),
                 signals={"scored": len(sc), "total": sum(1 for s in data["series"] if s["t"] == t), "strong": sum(1 for s in sc if abs(s["z"]) >= 3)},
                 lines=lines(v), standingRisk=v.get("xu"), chance={"p": v.get("p"), "lo": v.get("plo"), "hi": v.get("phi"), "usual": v.get("pb"), "change": v.get("pd")},
                 confidence=v.get("confl"), context=ctx, contextChecked=ctxd, spillover=t in (data.get("spill") or {}),
                 parents=(data.get("spill") or {}).get(t, []), center=_box_center(t), view=_view(t), countries=C.THEATRES.get(t, {}).get("countries", []),
                 tells=[{"id": x.get("id", ""), "name": x["n"], "short": _TELL_SHORT.get(x.get("id", "")), "on": bool(x.get("on")), "date": x.get("date"), "says": x.get("says", ""),
                         "cases": x.get("cases", ""), "record": x.get("rec")} for x in v.get("tells") or []],
                 groups=_groups(data, t, top=4),
                 official=[{"name": o["n"], "id": o["id"], "date": o["d"], "value": o["v"]} for o in v.get("official") or []],
                 history=hist.get("risk") or [],
                 items=[{"date": i[0], "kind": i[1], "text": i[2], "signal": i[3] if len(i) > 3 else ""} for i in hist.get("items") or []],
                 aircraft48h=(data.get("adsb") or {}).get(t, {}),
                 events=[{"date": e[0], "kind": e[3], "text": e[4]} for e in ev if t in (e[1], e[2])][-60:],
                 activity=v.get("act"), now=now_tier(t), trend=_safe("trend", trend, data, t) or [], shares=_safe("shares", shares, data, t),
                 question=_safe("question", question, data, t), situation=_safe("situation", situation, data, t) or [])


def signals(data):
    out = []
    for s in data["series"]:
        pts = s.get("pts") or []
        out.append({"id": s["id"], "label": s["l"], "group": GROUPS.get(s["d"], s["d"]), "sub": s.get("s", ""), "theatre": s["t"], "z": s.get("z"),
                    "status": s["st"], "stale": s.get("stale", ""), "last": s.get("last", ""), "lagging": bool(s.get("lag")), "kind": s["kind"],
                    "why": s.get("why", ""), "url": s.get("url", ""), "event": s.get("tf"), "untested": bool(s.get("ut")),
                    "spark": [_r(p[1]) if isinstance(p[1], (int, float)) else None for p in pts[-40:]]})
    return _head("signals", data["generated"], groups={GROUPS[k]: C.GROUP_HELP.get(k, "") for k in GROUPS},
                 signals=out)


def buildup(data):
    """The build-up wall on the Signals page: the dates of the last STRIP_DAYS days (oldest first) and, per theatre, the five
    group histories theatres/<id>.json carries in groups.<group>.history (dashboard.dom_strips, display only), each aligned to
    those dates: a history shorter than the dates is padded with null at the start, a day with no reading stays null.
    Added November 2026, optional: the app goes without the wall when this file is missing."""
    import dashboard
    end = dt.date.fromisoformat(data["strip_end"]) if data.get("strip_end") else dashboard._day(data["generated"])
    n = dashboard.STRIP_DAYS
    dates = [(end - dt.timedelta(days=n - 1 - k)).isoformat() for k in range(n)]
    reg = _region_of(data)
    order = [t for t in data.get("order", data["theatres"]) if t in data["theatres"] and t != "global"]
    rows = []
    for t in order:
        th = data["theatres"][t]
        groups = {}
        for d, name in GROUPS.items():
            h = list(((th.get("doms") or {}).get(d) or {}).get("h") or [])[-n:]
            groups[name] = [None] * (n - len(h)) + h
        rows.append({"id": t, "name": th["name"], "region": reg[t]["id"] if t in reg else "", "groups": groups})
    return _head("buildup", data["generated"], dates=dates, theatres=rows)


def series(data, s):
    return _head("series", data["generated"], id=s["id"], points=s.get("pts") or [], zHistory=s.get("zh") or [])


def live_map(data):
    m = data.get("map") or {}
    ll = _LL(m)
    keep = lambda x, *ks: {k: x.get(k) for k in ks if x.get(k) not in (None, "")}
    return _head(
        "map", data["generated"],
        theatres={t: {"center": _box_center(t), "view": _view(t), "countries": th.get("countries", [])} for t, th in C.THEATRES.items()},
        aircraft=[dict(ll=ll(a["xy"]), call=a.get("call", ""), **{"class": a.get("c", "")}, **keep(a, "t", "d", "r", "trk", "hex", "th", "o", "ct", "alt", "gs", "sq", "rt"),
                       emergency=bool(a.get("em"))) for a in m.get("mil") or []],
        squawks=[dict(ll=ll(a["xy"]), **keep(a, "sq", "mean", "why", "call", "hex", "t", "o", "ct", "alt", "trk", "th")) for a in m.get("sqk") or []],
        ships=[dict(ll=ll(s["xy"]), name=s.get("n", ""), **keep(s, "k", "loc", "g", "d", "tx", "u", "flag", "dest", "spd", "note", "th"),
                    **({"trail": [ll(p) for p in s["tr"]]} if s.get("tr") else {})) for s in m.get("ships") or []],
        # Added October 2026, optional (docs/FLIGHTS.md, docs/SHIPS.md): theatre airports, diversions and turnbacks (archive, a day
        # behind), dark-ship radar cells and loitering ships (Global Fishing Watch, about five days behind).
        airports=[{"ll": ll(a["xy"]), "icao": a["icao"], "name": a["n"], "theatre": a["th"], "date": a["d"], "departures": a["dep"], "usual": a["usual"],
                   "divertedAway": a["div_away"], "divertedIn": a["div_in"], "turnbacks": a["turnback"], "holds": a["hold"],
                   "bizjets": a["bizjet_dep"], "bizjetsOut": a["bizjet_out"]} for a in m.get("air") or []],
        diversions=[{"ll": ll(e["xy"]), "kind": e["k"], "call": e["call"], "type": e["type"], "from": e["from"], "planned": e["planned"],
                     "landed": e["landed"], "time": e["t"], "date": e["d"], "theatre": e["th"]} for e in m.get("div") or []],
        darkShips=[{"ll": ll(c["xy"]), "count": c["n"], "date": c["d"], "theatre": c["th"]} for c in m.get("dark") or []],
        loitering=[{"ll": ll(x["xy"]), "name": x["n"], "flag": x["flag"], "type": x["k"], "hours": x["h"], "start": x["d"], "theatre": x["th"]}
                   for x in m.get("loiter") or []],
        incidents=[dict(ll=ll(i["xy"]), **keep(i, "t", "d", "src", "u", "loc", "th", "tx")) for i in m.get("inc") or []],
        fires=[dict(ll=[f["ll"][1], f["ll"][0]], mw=f["p"], date=f["d"], time=f.get("ts", ""), **{"class": f.get("c", "")}, score=f.get("a", 0),
                    why=f.get("why", ""), site=f.get("site", ""), theatre=f.get("th", ""), night=f.get("dn") == "N", images=f.get("img")) for f in m.get("fires") or []],
        bases=[{"id": b["id"], "name": b["n"], "kind": b.get("k", ""), "side": b.get("side", ""), "theatres": b.get("ths", []), "state": b.get("st", ""),
                "z": b.get("z"), "last": b.get("last", ""), "ll": [b["ll"][1], b["ll"][0]], "why": b.get("why", ""), "radar": (b.get("pts") or [])[-30:],
                "thumb": (b.get("img") or {}).get("r") or (b.get("img") or {}).get("a") or "", "part": b.get("mp", ""),
                "bounds": b.get("bb")} for b in m.get("bases") or []],
        warnings=[{"ll": ll(w["xy"]), "id": w.get("id", ""), "text": w.get("tx", ""), "issued": w.get("iss", ""), "theatre": w.get("th", "")} for w in m.get("nga") or []],
        conflictZones=[{"ll": ll(z["xy"]), "name": z.get("n", ""), "updated": z.get("u", ""), "theatre": z.get("th", "")} for z in m.get("czib") or []],
        cities=[{"ll": ll(c["xy"]), "name": c["n"], "theatre": c["t"]} for c in m.get("cities") or []],
        # gfw: whether the strait lies inside one of Global Fishing Watch's waters boxes, the only places the dark-ship and
        # loitering data cover (added November 2026; an app reading data without it treats the strait as not covered)
        chokepoints=[{"ll": ll(c["xy"]), "name": c["n"], "theatre": c["t"], "id": c.get("k", ""), "gfw": gfw_covers(c.get("k", ""), ll(c["xy"]))}
                     for c in m.get("choke") or []],
        hubs=[{"ll": ll(h["xy"]), "theatre": h["t"], "radiusNm": h.get("nm")} for h in m.get("hubs") or []],
        seas=[{"ll": ll(s["xy"]), "name": s["n"]} for s in m.get("seas") or []])


def gfw_covers(key, lonlat):
    """True when a chokepoint (config.CHOKE_XY[key], else its [lon, lat]) lies inside a Global Fishing Watch waters box (gfw.BOX):
    only there does the map carry dark ships and loitering, so elsewhere a count of 0 means not covered, not calm."""
    import gfw
    lat, lon = C.CHOKE_XY[key][:2] if key in C.CHOKE_XY else (lonlat[1], lonlat[0])
    return any(la0 <= lat <= la1 and lo0 <= lon <= lo1 for la0, la1, lo0, lo1 in gfw.BOX.values())


def _pic(img, k):
    return {"src": img[k], "date": img.get(k + "d", "")} if img.get(k) else None


def base(data, b):
    """One base. images: the whole-site chips (radar and optical, latest and earlier pass), which cover bounds (west, south,
    east, north). parts: apron, harbour or ground, each
    with its own state, counts against the usual band, the last 30 passes [date, count, usual, low, high] and its marked radar chip."""
    img = b.get("img") or {}
    parts = [{"part": x["p"], "what": x.get("w", ""), "where": x.get("wh", ""), "state": x.get("st", ""), "z": x.get("z"), "dates": x.get("d", ""),
              "note": x.get("s", ""), "tested": bool(x.get("t")), "now": x.get("now"), "usual": x.get("u"), "low": x.get("lo"), "high": x.get("hi"),
              "history": x.get("h") or [],
              "marks": {"date": mk["d"], "before": mk["b"], "objects": mk["n"], "new": mk["new"], "gone": mk["gone"]} if (mk := x.get("mk")) else None,
              "images": {"marked": _pic(x.get("img") or {}, "m"), "before": _pic(x.get("img") or {}, "rb")}} for x in b.get("pr") or []]
    return _head("base", data["generated"], id=b["id"], name=b["n"], type=b.get("k", ""), side=b.get("side", ""), theatres=b.get("ths", []),
                 state=b.get("st", ""), z=b.get("z"), last=b.get("last", ""), previous=b.get("lo", ""), ll=[b["ll"][1], b["ll"][0]],
                 radar=b.get("pts") or [], why=b.get("why", ""), about=b.get("wy", ""), note=b.get("note", ""), mainPart=b.get("mp", ""), bounds=b.get("bb"),
                 images={"radar": _pic(img, "r"), "radarBefore": _pic(img, "rb"), "optical": _pic(img, "a"), "opticalBefore": _pic(img, "b")},
                 parts=parts)


def record(data, tell_record=None):
    return _head("record", data["generated"], forward=data.get("forward"), model=data.get("model"), tempo=data.get("tempo") or {},
                 health={"errors": data.get("errors") or [], "unavailable": data.get("unavailable") or [], "updates": data.get("updates") or [],
                         "statuses": _statuses(data["series"])},
                 past=_safe("past", past_events, data, tell_record))


PAST_EVENTS = 24     # the newest labelled events the Record page shows


def _days_before(day, start, win):
    """True when an episode that started on `start` began 1 to win days before `day`; a start that is not a date counts as none."""
    try:
        return 0 < (day - dt.date.fromisoformat(str(start)[:10])).days <= win
    except ValueError:
        return False


def past_events(data, tell_record=None):
    """The newest PAST_EVENTS labelled events (data["events"], newest first) and what the tripwires and the group readings did in the
    week before each. tripwires: the rules replayed on that theatre's history (tells.py, tells_record.json "per_theatre") whose
    replay covers the event's date ("watched") and which of them started an episode 1 to 7 days before it ("started"), the test
    the tripwire record counts as "caught". groups: each group's highest daily reading over the 7 days before, from the 60-day
    strips the theatre file carries (dashboard.dom_strips); null when the strips do not reach back that far (they are kept for 60
    days only), so older events show the tripwires alone.
    Added November 2026, optional: an app without it says the list is not in this data run."""
    import tells
    rec = tell_record if tell_record is not None else tells.load_record()
    per, win = (rec or {}).get("per_theatre") or {}, int((rec or {}).get("window") or tells.WINDOW)
    names = {t["id"]: t["name"] for t in tells.TELLS}
    import dashboard
    end = dt.date.fromisoformat(data["strip_end"]) if data.get("strip_end") else dashboard._day(data["generated"])
    out = []
    for e in reversed((data.get("events") or {}).get("list") or []):
        if len(out) >= PAST_EVENTS:
            break
        try:            # a row that is not a whole date (events.csv "2026-10") is left out, not the list
            day, th, site = dt.date.fromisoformat(str(e[0])[:10]), e[1], e[2] if len(e) > 2 else ""
        except (ValueError, TypeError, IndexError):
            print(f"::warning title=Past events::skipped an event row that is not dated: {str(e)[:120]}", flush=True)
            continue
        if th not in data["theatres"]:
            continue
        watched, started = [], []
        for tid, rows in per.items():
            r = (rows or {}).get(th)
            if not r or not r.get("first") or not r.get("last") or not (r["first"] <= day.isoformat() <= r["last"]):
                continue            # a tripwire whose replay has no span (no "first" or "last") does not watch the date
            watched.append(tid)
            if any(_days_before(day, s, win) for s in r.get("starts") or []):
                started.append(tid)
        doms = data["theatres"][th].get("doms") or {}
        groups = {}
        for d, name in GROUPS.items():
            h = list((doms.get(d) or {}).get("h") or [])
            vals = []
            for k in range(1, 8):           # the 7 days before the event, read back from the strip's last day
                i = len(h) - 1 - (end - (day - dt.timedelta(days=k))).days
                if 0 <= i < len(h) and h[i] is not None:
                    vals.append(h[i])
            groups[name] = round(max(vals), 2) if vals else None
        out.append({"date": day.isoformat(), "theatre": th, "site": site, "kind": e[3] if len(e) > 3 else "", "text": e[4] if len(e) > 4 else "",
                    "tripwires": {"watched": len(watched), "started": [{"id": t, "name": names.get(t, t)} for t in started]}, "window": win, "groups": groups})
    return out


# The top bar's data-health readout (added November 2026). The workflow's "next" job queues a run 30 minutes after one starts. The
# app calls the data late after 90 minutes, the line the live freshness check (.agents/skills/verify-warwatch, live-fresh) also
# uses: by then the two runs due after it (at 30 and 60 minutes) have not come through, and a third is due.
RUN_EVERY_MIN = 30
LATE_AFTER_MIN = 90

# names in data["errors"] that are one source: run.py names a source that has been down for days by its host, extras.py by its key
SAME_SOURCE = {"msi.nga.mil": "nga"}
_PAGE_TEXT = re.compile(r"\s*<(?:[!?]|/?[A-Za-z][\w:-]*(?:\s[^<>]*)?/?>)")   # markup: <!DOCTYPE, <?xml, <title>, </p>, <a href=x>
_ADDRESS = re.compile(r"\s*@\s*[a-z][a-z0-9+.-]*://\S*(?=\s*(?:\([^()]*\))?\s*$)", re.I)    # " @ http..." at the end, before any (note)


def _reason(why):
    """One source problem as a sentence: <urlopen error X> unwrapped to X, any markup a server sent back (an HTML or XML page, from
    its first tag) cut to the " @ address" or a closing note in brackets, the address at the end dropped (it can carry a key) but
    any other "@" kept, a capital first."""
    why = re.sub(r"<urlopen error (.*?)>", r"\1", why)
    m = _PAGE_TEXT.search(why)
    if m:
        rest = why[m.start():]
        at, note = re.search(r"\s@\s*[a-z][a-z0-9+.-]*://", rest, re.I), re.search(r"\s\([^()<>]*\)\s*$", rest)
        why = why[:m.start()] + (rest[at.start():] if at else note.group(0) if note else "")
    why = _ADDRESS.sub("", why)
    why = re.sub(r"\s+", " ", why).strip(" :;,-")
    if not why:
        return ""
    why = why[0].upper() + why[1:]
    return why if why[-1] in ".!?)" else why + "."


def failing_sources(errors):
    """The run's source problems (data["errors"], each "source: what went wrong") as [{source, why}], one entry per source (two
    names for one source are merged, their reasons joined), each reason a plain sentence (_reason). Entries with no text are left
    out. A problem here is not always lost data: some sources fell back to another feed, and some are WarWatch's own caches."""
    out, at = [], {}
    for x in errors or []:
        if x is None:
            continue
        s = x if isinstance(x, str) else json.dumps(x)
        src, sep, why = s.partition(": ")
        if not sep:
            src, why = "", s
        src, why = SAME_SOURCE.get(src.strip(), src.strip()), _reason(why)
        if not why:
            continue
        if src and src in at:
            if why not in at[src]["why"]:
                at[src]["why"] += " " + why
            continue
        out.append({"source": src, "why": why})
        if src:
            at[src] = out[-1]
    return out


def health(data):
    """For the top bar: how many signals score, collect history or failed, the sources that reported a problem with the reason, and
    the run cadence the app judges the data's age by."""
    return {"statuses": _statuses(data["series"]), "sources": failing_sources(data.get("errors")), "everyMinutes": RUN_EVERY_MIN, "lateAfterMinutes": LATE_AFTER_MIN}


def _safe(name, fn, *args):
    """A part that is added on top of the run (health, past events): a failure there is logged and leaves it null, so the other
    files are still written."""
    try:
        return fn(*args)
    except Exception as e:      # noqa: BLE001, any failure here must not stop the run's files
        print(f"::error title=contract {name}::{type(e).__name__}: {e}"[:300], flush=True)
        return None


def _statuses(series):
    out = {}
    for s in series:
        out[s["st"]] = out.get(s["st"], 0) + 1
    return out


def events(data):
    ev = data.get("events") or {}
    return _head("events", data["generated"], through=ev.get("through", ""),
                 events=[{"date": e[0], "theatre": e[1], "site": e[2], "kind": e[3], "text": e[4], "flag": bool(e[5]) if len(e) > 5 else False}
                         for e in ev.get("list") or []])


SITE = "https://khourix.github.io/warwatch/"


def status(data, t):
    """Added November 2026: one theatre's state in a few fields, for anyone who wants WarWatch in their own page or bot
    (data/v1/status/<id>.json) and for the badge (status/<id>.svg). Build-up says Steady where the level is Normal."""
    v = data["theatres"][t]
    tr = _safe("trend", trend, data, t) or []
    ctx, _ = _ctx(t)
    return _head("status", data["generated"], theatre=t, name=v["name"], now=now_tier(t), context=ctx, level=v["level"],
                 buildup=WORD.get(v["level"], v["level"]), reading=v.get("score"), change7=change7(tr),
                 lit=[x["id"] for x in v.get("tells") or [] if x.get("on") and x.get("id")], url=f"{SITE}{t}/")


def _esc(x):
    return str(x).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def badge(st):
    """A flat SVG badge: "WarWatch" and "<theatre> · <build-up> <reading>". Ink only, like the board: no warning colour."""
    left = "WarWatch"
    name = st["name"].split(" (")[0]
    right = f"{name} · {st['buildup']}" + ("" if st.get("reading") is None else f" {int(round(st['reading']))}")
    w1, w2 = 8 + 7 * len(left), 10 + 6.4 * len(right)
    W = round(w1 + w2)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="20" role="img" aria-label="{_esc(left)}: {_esc(right)}">'
            f'<title>{_esc(left)}: {_esc(right)}</title><rect width="{W}" height="20" rx="3" fill="#111822"/>'
            f'<rect width="{round(w1)}" height="20" rx="3" fill="#e8ecf2"/><rect x="{round(w1) - 3}" width="3" height="20" fill="#e8ecf2"/>'
            f'<g font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="{round(w1 / 2)}" y="14" text-anchor="middle" fill="#080b11">{_esc(left)}</text>'
            f'<text x="{round(w1 + w2 / 2)}" y="14" text-anchor="middle" fill="#e8ecf2">{_esc(right)}</text></g></svg>')


def files(data):
    """-> {relative path: object} for the whole contract."""
    out = {"brief.json": brief(data), "signals/index.json": signals(data), "signals/buildup.json": buildup(data), "map/live.json": live_map(data),
           "record.json": record(data), "events.json": events(data)}
    for t in data["theatres"]:
        if t != "global":
            out[f"theatres/{t}.json"] = theatre(data, t)
            out[f"status/{t}.json"] = status(data, t)
    for s in data["series"]:
        if s.get("pts"):
            out[f"signals/series/{s['id']}.json"] = series(data, s)
    for b in (data.get("map") or {}).get("bases") or []:
        out[f"bases/{b['id']}.json"] = base(data, b)
    return out


def write(out_dir, data):
    """Writes data/v1/ under out_dir. Returns the number of JSON files written (each status file also gets its SVG badge)."""
    root = os.path.join(out_dir, "data", "v1")
    n = 0
    for rel, obj in files(data).items():
        p = os.path.join(root, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)
        n += 1
        if obj.get("kind") == "status":     # its badge beside it: data/v1/status/<id>.svg
            with open(p[:-5] + ".svg", "w", encoding="utf-8") as f:
                f.write(badge(obj))
    return n


def check_dir(v1):
    """-> list of problems across every JSON file under data/v1 (audit P2: the fast check the 30-minute run keeps, in place of the
    unit tests, which now run on every push, every pull request and once a day in tests.yml)."""
    out, n = [], 0
    for root, _, files in os.walk(v1):
        for fn in sorted(files):
            if not fn.endswith(".json"):
                continue
            p = os.path.join(root, fn)
            n += 1
            try:
                with open(p, encoding="utf-8") as f:
                    obj = json.load(f)
            except (OSError, ValueError) as e:
                out.append(f"{os.path.relpath(p, v1)}: does not parse ({e})")
                continue
            out += [f"{os.path.relpath(p, v1)}: {x}" for x in validate(obj)]
    if not n:
        out.append(f"no JSON files under {v1}")
    for need in ("brief.json", "record.json", "events.json", os.path.join("signals", "index.json"), os.path.join("map", "live.json")):
        if not os.path.isfile(os.path.join(v1, need)):
            out.append(f"{need}: missing")
    return out


if __name__ == "__main__":
    import sys
    where = sys.argv[1] if len(sys.argv) > 1 else os.path.join("site", "data", "v1")
    problems = check_dir(where)
    for p in problems[:50]:
        print("contract:", p)
    print(f"contract: {'FAIL, ' + str(len(problems)) + ' problems' if problems else 'every file matches warwatch/v1'} in {where}")
    sys.exit(1 if problems else 0)
