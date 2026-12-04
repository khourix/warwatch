#!/usr/bin/env python3
"""Fetch every catalogue series, score, render. Standard library only.

    python3 tools/warwatch/run.py --out site/index.html
    python3 tools/warwatch/run.py --demo buildup --out site/index.html
    python3 tools/warwatch/run.py --only us_boots_awards,brent

A failed or key-less series is shown as such; it never turns into a calm score.
"""
import argparse
import csv
import datetime as dt
import json
import os
import shutil
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import activity  # noqa: E402
import catalog  # noqa: E402
import contract  # noqa: E402
import config as C  # noqa: E402
import dashboard  # noqa: E402
import engine  # noqa: E402
import extras  # noqa: E402
import geo  # noqa: E402
import model  # noqa: E402
import scoring  # noqa: E402
import share  # noqa: E402
import stats  # noqa: E402
import store  # noqa: E402
import tells  # noqa: E402


def _fetch(s, rec):
    every = s.get("every")
    if every and not os.environ.get("WARWATCH_FORCE"):
        age = store.cache_age_hours(s["id"])
        old = store.cache_load(s["id"]) if age is not None and age < every else []
        if old:   # fetched recently enough: the source does not change faster than this
            rec["points"] = old[:-s["drop"]] if s["drop"] else old
            return
    pts = s["fetch"]()
    if not pts:
        raise RuntimeError("source returned no data")
    store.cache_save(s["id"], pts, stamp=bool(s.get("every")))
    rec["points"] = pts[:-s["drop"]] if s["drop"] else pts


DOWN_AFTER = 3          # a source whose series fail this many times in a row is skipped for the rest of the run
FETCH_BUDGET = 30 * 60  # seconds; once collecting has taken this long, failed series go straight to their last good copy
# Old data only counts toward a score while it is young: a frozen 30-day count from a feed that had been down for two weeks
# (NGA, October to November 2026) was scored as if it were today's. Age is the hours since the series was last fetched from
# its source (store.ok_stamp, written by this build or by the job that fills its cache), up to these limits:
MAX_STALE_H = {"daily": 72, "monthly": 35 * 24}
# With no fetch on record (a series filled by a job that does not stamp, a repo archive, or the first run after stamps began),
# the newest data point is the clock, and it trails the fetch by the source's own lag, so the limits are wider:
POINT_STALE_H = {"daily": 7 * 24, "monthly": 92 * 24}     # monthly trade and contract data run up to three months late
LOCAL_STALE_H = 4 * 24      # the adsb.lol daily archives run one or two days behind
LONG_DOWN_H = 7 * 24        # a source down this long is flagged on the health page and as a build warning


def stale_limit(s):
    """Hours a series' data may be scored for after its last fetch: its kind's limit, or three refresh intervals if longer."""
    return max(MAX_STALE_H.get(s["kind"], 72), 3 * (s.get("every") or 0))


def data_age(s, pts, now):
    """(hours, limit, what the hours count from) for a series whose newest data is pts. A series read from a cache is held to
    both clocks, because the job that fills it can succeed while its source has stopped (a fetch that keeps the old cache on
    an error still stamps): whichever is further past its limit is returned."""
    seen = None if s.get("local") else store.ok_last(s["id"])
    stamp = (store.hours_since(seen, now), stale_limit(s), f"last fetched {seen}") if seen else None
    if stamp and not s.get("cached"):
        return stamp
    limit = LOCAL_STALE_H if s.get("local") else max(stale_limit(s), POINT_STALE_H.get(s["kind"], 7 * 24))
    point = ((store.hours_since(pts[-1][0], now) if pts else None), limit, f"newest data {pts[-1][0] if pts else 'none'}")
    if not stamp or point[0] is None:
        return stamp or point
    return max(stamp, point, key=lambda c: (c[0] or 0) / c[1])


def _host(url):
    return url.split("/")[2] if url.count("/") >= 2 else url


def collect(only=None):
    """Fetch every series. A failed fetch is retried once at the end of the
    run (rate limits clear), then falls back to the last good copy, shown as
    stale. No copy and no data means the series is an error, never a guess.
    Data older than its limit (data_age) is still shown, but the series is an error and is kept out of the score: a stale
    copy, and equally a cache that the job filling it has stopped refreshing.

    A source that is down (NGA's feed answering 503, PortWatch timing out) fails slowly, once per series, and a dozen
    of those used to push the build past its 55-minute limit, so no page was published at all. Two guards keep the
    build inside it: after DOWN_AFTER failures in a row from one source (the series' url), its remaining series are
    not fetched this run; and the retry pass is skipped for a source that is down, and stops once FETCH_BUDGET is spent.
    Series that only read files in the repository (catalog.LOCAL) are never skipped and never count toward a source being down."""
    out, failed = [], []
    t0 = time.monotonic()
    fails = {}      # source url -> failures in a row this run
    now = dt.datetime.now(dt.timezone.utc)
    live = bool(os.environ.get("WARWATCH_LIVE"))     # the news and slow jobs: cached series are really fetched
    gated = lambda s: bool(s.get("url")) and not s.get("local")
    down = {}       # source -> [hours down, series ids], for the ones down longer than LONG_DOWN_H

    def fetched(s):
        if live or not s.get("cached"):
            store.ok_stamp(s["id"], now)

    def expire(s, rec, pts, why_old, show=None):
        """Too old to score: shown (show, or pts), counted as failed, kept out of the score. Returns True when it expired."""
        age, limit, basis = data_age(s, pts, now)
        if age is None or age <= limit:
            return False
        rec.update(status="error", stale=pts[-1][0] if pts else "", points=pts if show is None else show,
                   error=f"{why_old} {age / 24:.0f} days ({basis}); shown but not scored. {rec['error']}".strip()[:200])
        print(f"expired       {s['id']:28} n={len(pts)} {basis}, {age / 24:.1f} days", flush=True)
        if age > LONG_DOWN_H:
            d = down.setdefault(_host(s.get("url") or s["id"]), [0.0, []])
            d[0] = max(d[0], age)
            d[1].append(s["id"])
        return True

    for s in catalog.SERIES:
        if only and s["id"] not in only:
            continue
        rec = {k: v for k, v in s.items() if k != "fetch"}
        rec.update(points=[], score=None, status="ok", error="", stale="")
        src = s.get("url") or ""
        missing = [k for k in s["needs"] if not os.environ.get(k)]
        if missing:
            rec.update(status="awaiting_key", error="needs " + ", ".join(missing))
        elif gated(s) and fails.get(src, 0) >= DOWN_AFTER:
            rec.update(status="error", error=f"not fetched: {src} failed {DOWN_AFTER} times in a row this run")
            failed.append((s, rec))
        else:
            try:
                _fetch(s, rec)
                fetched(s)
                if gated(s):
                    fails[src] = 0
                if s.get("cached") and not live:     # read from a cache: as fresh as the job that fills it
                    expire(s, rec, rec["points"], "not refreshed for")
            except C.Pending as e:    # working, history still filling: shown as collecting, not as a failure
                rec.update(status="collecting", error=str(e)[:200])
            except Exception as e:
                rec.update(status="error", error=str(e)[:200])
                failed.append((s, rec))
                if gated(s):
                    fails[src] = fails.get(src, 0) + 1
        out.append(rec)
        print(f"{rec['status']:13} {s['id']:28} n={len(rec['points'])} {rec['error'][:80]}", flush=True)
    retry = [(s, rec) for s, rec in failed if not (gated(s) and fails.get(s["url"], 0) >= DOWN_AFTER)]
    print(f"collect: {len(failed)} failed, {len(retry)} to retry, {time.monotonic() - t0:.0f}s spent", flush=True)
    if retry and not os.environ.get("WARWATCH_NO_RETRY"):
        extras.forget_failures()
        time.sleep(60)
        for s, rec in retry:
            if time.monotonic() - t0 > FETCH_BUDGET:
                print(f"retry skipped (fetch budget spent) {s['id']}", flush=True)
                continue
            try:
                _fetch(s, rec)
                rec.update(status="ok", error="")
                fetched(s)
                print(f"retry ok      {s['id']:28} n={len(rec['points'])}", flush=True)
            except Exception as e:
                rec["error"] = str(e)[:200]
                time.sleep(20)
    for s, rec in failed:
        if rec["status"] != "error":
            continue
        old = store.cache_load(s["id"])
        if not old:
            continue
        pts = old[:-s["drop"]] if s["drop"] else old
        if not expire(s, rec, old, "down", show=pts):
            rec.update(status="ok", stale=old[-1][0], points=pts)
            print(f"stale         {s['id']:28} n={len(pts)} last good {old[-1][0]}", flush=True)
    collect.long_down = [f"{h}: no fresh data for {v[0] / 24:.0f} days. {len(v[1])} series ({', '.join(v[1][:4])}{'...' if len(v[1]) > 4 else ''}) "
                         "are shown from their last copy and kept out of the score" for h, v in sorted(down.items())]
    for msg in collect.long_down:
        print(f"::warning title=Source down::{msg}", flush=True)
    return out


collect.long_down = []


def score(series):
    for s in series:
        if s["status"] != "ok":
            continue
        s["score"] = stats.score_series(s["points"], s["kind"], transform=s.get("transform"), scale=s.get("scale"))
        if s["score"] is None:
            s["status"] = "collecting"
    return series


def evaluate(series):
    series = score(series)
    res = engine.evaluate(series)
    res["series"] = series
    return res


def run_model(res, ex):
    """Applies the probability model and appends the forward records. Returns True when the model ran (res['model'] is set),
    so audit.json can show a model that failed while the page still built on the composite levels."""
    try:   # the probability model must never break the build; without it the page keeps the composite levels
        model.apply(res, markets=(ex or {}).get("markets"))
        print("forward record: appended", model.forward_append(res), "rows")
        try:   # hidden armed-force model, own record, never shown
            print("armed-force shadow record: appended", model.shadow(res), "rows")
        except Exception as e:
            print("shadow model skipped:", str(e)[:200])
        try:   # hidden model without the conflict-history terms (candidate S1), own record, never shown
            print("no-history shadow record: appended", model.shadow_nohist(res), "rows")
        except Exception as e:
            print("no-history model skipped:", str(e)[:200])
        try:   # hidden 7-day strike-wave model, own record, never shown
            print("strike-wave shadow record: appended", model.shadow_wave(res), "rows")
        except Exception as e:
            print("strike-wave model skipped:", str(e)[:200])
    except Exception as e:
        print("model skipped:", str(e)[:200])
    return bool(res.get("model"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", choices=["calm", "buildup"])
    ap.add_argument("--only", default="")
    ap.add_argument("--out", default="site/index.html", help="the site's index.html: the data goes in its folder, and pages.py writes the page there")
    ap.add_argument("--fetch-only", action="store_true", help="fetch and cache, do not render")
    a = ap.parse_args()
    if a.demo:
        import demo
        series = demo.scenario(a.demo)
    else:
        series = collect(set(filter(None, a.only.split(","))))
        if a.fetch_only:
            return
    res = evaluate(series)
    ex = demo.extras(a.demo) if a.demo else extras.collect()
    if not a.demo:
        ex.setdefault("errors", []).extend(collect.long_down)
    model_ran = False if a.demo else run_model(res, ex)
    try:   # the timing tells never set a level; like the model they must never break the build
        res["tells"] = tells.evaluate(res["series"])
        if not a.demo:
            print("timing tells record: appended", tells.forward_append(res["tells"]), "rows")
    except Exception as e:
        print("timing tells skipped:", str(e)[:200])
    try:   # Activity v1 (docs/ACTIVITY.md): experimental, shown beside the level, never sets it
        res["activity"] = activity.compute(res["series"], res.get("tells"))
        if not a.demo:
            print("activity record: appended", activity.forward_append(res["activity"]), "rows")
    except Exception as e:
        print("activity skipped:", str(e)[:200])
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    static = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")   # tab icons and the link-preview image, served next to the page
    for fn in os.listdir(static) if os.path.isdir(static) else []:
        shutil.copyfile(os.path.join(static, fn), os.path.join(os.path.dirname(os.path.abspath(a.out)), fn))
    topo = geo.load()
    data = dashboard.build_data(res, now, bool(a.demo), ex, topo)
    # the page itself is the app, written at every address by pages.py after the web build (audit S3: the old page is gone)
    with open(os.path.join(os.path.dirname(os.path.abspath(a.out)), "feed.xml"), "w", encoding="utf-8") as f:   # This week, for feed readers
        f.write(dashboard.feed_xml(data))
    try:   # data/v1/: the JSON the new app reads (contract.py). Like the card, it must never break the build.
        print("data contract:", contract.write(os.path.dirname(os.path.abspath(a.out)), data), "files")
    except Exception as e:
        print("data contract skipped:", str(e)[:200])
    try:   # the link-preview cards; the workflow screenshots them into og.jpg and og/<theatre>.jpg. They must never break the build.
        print("share cards:", share.write_cards(os.path.dirname(os.path.abspath(a.out)), data, topo))
    except Exception as e:
        print("share card skipped:", str(e)[:200])
    summ = {"generated": now, "demo": a.demo, "weights_version": res["weights_version"], "global": res["global"],
            "theatres": {t: {k: v[k] for k in ("level", "score", "zc", "index", "imbalance", "worst", "confidence", "conf_label", "firing", "scorable", "basis")}
                         for t, v in res["theatres"].items()},
            "series": {s["id"]: {"status": s["status"], "z": (s["score"] or {}).get("z"), "error": s["error"]}
                       for s in res["series"]}}
    if res.get("model"):
        mo = res["model"]
        summ["model"] = {"version": mo["version"], "active": mo["active"], "gates_pass": mo["gates"]["pass"], "any_theatre": round(mo["global"]["p_any"], 4),
                         "market_moving": round(mo["global"]["p_market_moving"], 4),
                         "theatres": {t: {"p": round(v["p"], 4), "lo": round(v["lo"], 4), "hi": round(v["hi"], 4), "level": v["level"], "why": v["contrib"],
                                          "history": v["history"], "aftermath": v["aftermath"]} for t, v in mo["theatres"].items()}}
    with open(os.path.splitext(a.out)[0] + ".json", "w") as f:
        json.dump(summ, f, indent=1)
    with open(os.path.join(os.path.dirname(os.path.abspath(a.out)), "audit.json"), "w") as f:
        json.dump({"generated": now, "weights_version": res["weights_version"], "model_ran": model_ran, "theatres": res["audit"],
                   "series": {s["id"]: {k: (s["score"] or {}).get(k) for k in ("z", "z_raw", "value", "label", "miss", "filled", "base_med", "base_sd", "base_n", "method")}
                              for s in res["series"] if s["score"]}}, f, separators=(",", ":"))
    print("--- scores (direction-adjusted z) ---")
    for s in sorted(res["series"], key=lambda s: -(abs(s["score"]["z"]) if s["score"] else -1)):
        z = "%+.1f" % scoring.directed(s["score"]["z"], s["direction"]) if s["score"] else s["status"]
        print(f"{z:>10}  {s['theatre']:12} {s['domain']:15} {s['id']}")
    for t, v in summ["theatres"].items():
        print(t, v["level"], v["score"], v["firing"], v["basis"], "scorable", v["scorable"], "conf", v["conf_label"])
    print("global", res["global"])


if __name__ == "__main__":
    main()
