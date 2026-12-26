"""How busy the pizza places by the Pentagon are, against their usual for the same hour.

Google Maps shows how busy a place is now next to how busy it usually is at that hour, and has no official way to read it.
Until December 2026 Kestrel took an index made from it by PizzINT, whose readings stopped on 13 October 2026 and whose site
then closed. SerpApi is a documented service that answers with the same two numbers; its free plan is 250 lookups a month. So:
  - four places are read twice an evening, Washington time (SLOTS), by the first build that starts inside the slot. No other
    build asks anything: this series cannot be faster on the free plan;
  - a reading is 100 x (how busy the places are now) / (how busy they usually are at this hour): 100 is a usual evening. It
    needs MIN_PLACES places that show both numbers. With fewer there is no reading, never a zero;
  - every lookup that was answered is counted (history/cache/pizza_reads.csv), and past MONTH_CAP in 31 days nothing is asked.
Only the reading is kept: not the places' own numbers, and never the key. A place's id is looked up once and kept, which
Google allows (history/cache/pizza_places.csv).

Untested (catalog.NOT_TESTED): on the page and in the forward record, outside the score.
"""
import datetime as dt
import os
import urllib.parse

import config as C
import sources as S
import store

API = "https://serpapi.com/search.json"
KEY = "SERPAPI_KEY"
READS, IDS = "pizza_reads", "pizza_places"
# (name, what its title must hold, street address): the independent places the public trackers read. The chains sell too little
# at one shop for Google to show a live number.
PLACES = (("Extreme Pizza", "extreme", "1419 S Fern St"),
          ("District Pizza Palace", "district", "2325 S Eads St"),
          ("We, The Pizza", "we, the pizza", "2100 Crystal Dr"),
          ("Nighthawk Brewery & Pizza", "nighthawk", "1201 S Joyce St"))
SLOTS = (("early", 19 * 60), ("late", 21 * 60))      # minutes after midnight in Washington; most of the places close at 22:00
SLOT_MIN = 85           # a slot is open this long, so two or three half-hourly builds can take it
MIN_PLACES = 2
MIN_USUAL = 20          # the places' usual numbers together (each 0-100); below it one table of guests would double the reading
MONTH_CAP = 248         # four places twice a day for 31 days; the free plan is 250
LOOKUP_AGAIN_DAYS = 7   # a place Google did not name is looked up again after this many days


def washington(now):
    """now (UTC) on Washington's clock."""
    try:
        from zoneinfo import ZoneInfo
        return now.astimezone(ZoneInfo("America/New_York"))
    except Exception:       # no time-zone database: winter time, an hour off in summer
        return now.astimezone(dt.timezone(dt.timedelta(hours=-5)))


def slot_open(now):
    """-> (Washington date, slot name) when a reading is due at this time of day, else None."""
    w = washington(now)
    at = w.hour * 60 + w.minute
    return next(((w.date().isoformat(), name) for name, start in SLOTS if start <= at < start + SLOT_MIN), None)


def parse_busy(payload):
    """SerpApi's answer for one place -> (busy now, usual at this hour), each 0-100, or None when Google shows no live number
    (closed, or too few phones). The live number stands on the hour marked as the current one."""
    days = ((payload.get("place_results") or {}).get("popular_times") or {}).get("graph_results") or {}
    for hours in days.values():
        for h in hours or []:
            if h.get("current") and h.get("live_busyness_score") is not None and h.get("busyness_score"):
                return float(h["live_busyness_score"]), float(h["busyness_score"])
    return None


def parse_place(payload, word, street):
    """SerpApi's answer to a search -> the place's id, or "" unless both its name and its street number and name match."""
    one = payload.get("place_results")
    for r in [one] if one else payload.get("local_results") or []:
        if word in (r.get("title") or "").lower() and street.lower()[:9] in (r.get("address") or "").lower() and r.get("place_id"):
            return r["place_id"]
    return ""


def reading(got):
    """[(now, usual) or None] -> 100 x now / usual over the places that show both, or None when there are too few."""
    got = [g for g in got if g]
    usual = sum(u for _, u in got)
    return 100 * sum(n for n, _ in got) / usual if len(got) >= MIN_PLACES and usual >= MIN_USUAL else None


def _ask(params):
    key = os.environ.get(KEY, "")
    try:
        out = S.get(API + "?" + urllib.parse.urlencode({"engine": "google_maps", "hl": "en", "gl": "us", **params, "api_key": key}),
                    retries=2, wait=3, timeout=40)
    except Exception as e:
        raise RuntimeError(str(e).replace(key, "***") if key else str(e)) from None
    why = str(out.get("error") or "") if isinstance(out, dict) else "an answer that could not be read"
    if "returned any results" in why:       # Google knows no such place: an answer, not a failure
        return {}
    if why:
        raise RuntimeError(f"SerpApi: {why[:120]}".replace(key or "\0", "***"))
    return out


def used(rows, now, days=31):
    """Lookups answered in the last `days` days. rows: [UTC time, Washington date, slot, lookups, places with both numbers,
    reading, "read" | "none" (every place answered, too few of them live) | "failed" (asked again while the slot is open)]."""
    cut = (now - dt.timedelta(days=days)).strftime("%Y-%m-%dT%H:%M")
    return sum(int(r[3]) for r in rows if r[0] >= cut)


def refresh(now=None):
    """Read the places if a slot is open and not taken yet. Raises when there is no reading because something failed; the next
    build in the slot asks again. What was answered is written down first, so the count of lookups stays right."""
    now = now or dt.datetime.now(dt.timezone.utc)
    slot, rows = slot_open(now), store.cache_rows(READS)
    if not slot or any(tuple(r[1:3]) == slot and r[6] != "failed" for r in rows):
        return
    left = MONTH_CAP - used(rows, now)
    if left <= 0:
        raise RuntimeError(f"not asked: {MONTH_CAP} lookups used in 31 days, the free plan's limit")
    ids = {r[0]: (r[1], r[2]) for r in store.cache_rows(IDS)}      # name -> (id, day it was looked up)
    old = (now - dt.timedelta(days=LOOKUP_AGAIN_DAYS)).date().isoformat()
    got, asked, wrong = [], 0, []
    for name, word, street in PLACES:
        if len(wrong) > 1:      # the service is down: no point in waiting for it twice more
            break
        try:
            pid, day = ids.get(name, ("", ""))
            if not pid and day <= old and asked < left:
                pid = parse_place(_ask({"type": "search", "q": f"{name}, {street}, Arlington, VA"}), word, street)
                asked += 1
                ids[name] = (pid, now.date().isoformat())
            if pid and asked < left:
                got.append(parse_busy(_ask({"type": "place", "place_id": pid})))
                asked += 1
        except Exception as e:
            wrong.append(str(e))
    v = reading(got)
    if asked:
        store.cache_rows_save(IDS, [[k, *x] for k, x in sorted(ids.items())])
        store.cache_rows_save(READS, rows + [[now.strftime("%Y-%m-%dT%H:%M"), *slot, asked, sum(1 for g in got if g),
                                              "" if v is None else f"{v:.1f}", "read" if v is not None else "failed" if wrong else "none"]])
    if v is None and wrong:
        raise RuntimeError(wrong[0][:200])
    found = sum(1 for pid, _ in ids.values() if pid)
    if found < MIN_PLACES:
        raise RuntimeError(f"only {found} of the {len(PLACES)} places were found on Google Maps")


def daily(rows=None):
    """One value per Washington evening: the mean of its readings. -> [(date, value)]"""
    by = {}
    for r in store.cache_rows(READS) if rows is None else rows:
        if r[5]:
            by.setdefault(r[1], []).append(float(r[5]))
    return sorted((d, sum(v) / len(v)) for d, v in by.items())


_LAST = {}      # what went wrong this run, for the page's list of sources in trouble


def series():
    """The daily series. A failed evening does not hide the evenings before it: they are shown until they are too old
    (run.data_age), and the failure is listed by newest()."""
    _LAST.clear()
    try:
        refresh()
    except Exception as e:
        _LAST["why"] = str(e)
        print("pizza:", str(e)[:160], flush=True)
    pts = daily()
    if not pts:
        raise C.Pending(f"first reading pending (read in the evening, Washington time). {_LAST.get('why', '')}".strip())
    return pts


def newest():
    """The newest evening for the panel, or the reason when this run could not read one that was due."""
    if _LAST:
        raise RuntimeError(_LAST["why"])
    pts = daily()
    return {"d": pts[-1][0], "v": round(pts[-1][1], 1)} if pts else None
