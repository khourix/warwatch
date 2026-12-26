"""What the build asks the live lane (live/README.md), every 30 minutes: is it well, and what did the last whole days hold.

The lane never moves a level, and nothing here is scored. Each whole UTC day is filed once in history/live_daily.csv, so that a study
can later ask whether a number that moves within the hour says anything the daily series do not. That study writes its plan first.

  day, key, value, lo, hi, n
    lane.rounds, lane.gap   how many of the day's 5,760 rounds ran, and the longest silence in seconds
    feed.<id>               the share of the day that feed was live, 0 to 1. Read it before any number of that feed:
                            a day with no row for a count is a day with none only where the feed was live
    <key>                   a count's sum, or a reading's mean with its lowest and highest; n is how many reads it is made of

KESTREL_LIVE_URL is the lane's address. Without it nothing is asked and nothing is reported.
"""
import csv
import datetime as dt
import os
import re

import store

NAME = "live_daily.csv"
COLS = ["day", "key", "value", "lo", "hi", "n"]
BACK = 7            # whole days looked back for one that is not filed yet; the lane keeps 40
DOWN = "down"
KEY = re.compile(r"[\w.-]{1,60}")


def address():
    u = os.environ.get("KESTREL_LIVE_URL", "").strip().rstrip("/")
    return u if u.startswith("https://") else ""


def _get(url):
    import sources
    return sources.get(url, retries=2, wait=3, timeout=20)


def trouble(h):
    """The lane's own account of itself (GET /health) -> what is wrong with it, one line, or ""."""
    if h.get("lane") != "on":
        return f"switched to {h.get('lane') or 'nothing'}, so the app shows no live data"
    if not h.get("ok"):
        return f"stopped, last round {h.get('round') or 'unknown'}"
    bad = [f["id"] for f in h.get("feeds", []) if f.get("status") == DOWN]
    return f"{len(bad)} of {len(h['feeds'])} live feeds {'is' if len(bad) == 1 else 'are'} down: {', '.join(bad)}" if bad else ""


def _num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def rows_of(t):
    """One day's totals (GET /totals.json?day=) -> its rows. A value that is not a number is left out."""
    d = t["day"]
    out = [[d, "lane.rounds", t["rounds"], "", "", ""], [d, "lane.gap", t["gap"], "", "", ""]]
    out += [[d, f"feed.{f}", v, "", "", ""] for f, v in sorted(t["live"].items()) if KEY.fullmatch(f) and _num(v)]
    for k, x in sorted(t["nums"].items()):
        v = x.get("sum", x.get("mean"))
        if KEY.fullmatch(k) and _num(v):
            out.append([d, k, v] + [x[c] if _num(x.get(c)) else "" for c in ("lo", "hi", "n")])
    return out


def filed(path):
    if not os.path.exists(path):
        return set()
    with open(path, newline="", encoding="utf-8") as f:
        return {r[0] for r in csv.reader(f) if r}


def file_days(url, today, get=_get, root=None):
    """File each whole day of the last BACK that is not filed yet, oldest first. -> the days filed now."""
    path = os.path.join(root or store.ROOT, NAME)
    have, new = filed(path), []
    for back in range(BACK, 0, -1):
        d = (today - dt.timedelta(days=back)).isoformat()
        if d in have:
            continue
        try:
            t = get(f"{url}/totals.json?day={d}")
        except RuntimeError as e:
            if "404" in str(e):       # a day before the lane was switched on
                continue
            raise
        if t.get("day") != d or not t.get("rounds"):
            continue
        new.append(rows_of(t))
    if new:
        fresh = not os.path.exists(path)
        with open(path, "a", newline="", encoding="utf-8") as f:
            w = csv.writer(f, lineterminator="\n")
            if fresh:
                w.writerow(COLS)
            for rows in new:
                w.writerows(rows)
    return [rows[0][0] for rows in new]


def read(now=None, get=_get, root=None):
    """For the build: -> the problems to report, each "live lane: ...". Never raises, and never names the address."""
    url = address()
    if not url:
        return []
    now, out = now or dt.datetime.now(dt.timezone.utc), []
    try:
        why = trouble(get(url + "/health"))
        if why:
            out.append("live lane: " + why)
        days = file_days(url, now.date(), get, root)
        if days:
            print("live lane: filed", ", ".join(days), flush=True)
    except Exception as e:
        out.append("live lane: no usable answer, " + str(e).split(" @ ")[0].replace(url, "")[:80])
    return out
