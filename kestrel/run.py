#!/usr/bin/env python3
"""Fetch every catalogue series, score, render. Standard library only.

    python3 tools/kestrel/run.py --out site/index.html
    python3 tools/kestrel/run.py --demo buildup --out site/index.html
    python3 tools/kestrel/run.py --only us_boots_awards,brent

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
import backoff  # noqa: E402
import catalog  # noqa: E402
import contract  # noqa: E402
import config as C  # noqa: E402
import countrydata  # noqa: E402
import dashboard  # noqa: E402
import engine  # noqa: E402
import extras  # noqa: E402
import geo  # noqa: E402
import livelane  # noqa: E402
import model  # noqa: E402
import scoring  # noqa: E402
import share  # noqa: E402
import sources as S  # noqa: E402
import stats  # noqa: E402
import store  # noqa: E402
import tells  # noqa: E402


def _fetch(s, rec):
    every = s.get("every")
    if every and not os.environ.get("KESTREL_FORCE"):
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
RETRY_BUDGET_S = 4 * 60  # seconds the build's retry pass may take, its first wait included; series left over use their last good copy
SERIES_LIMIT_S = 180    # one series' fetch, all its requests together; past it the series fails like any other (S.bounded)
HOST_BUDGET_S = 8 * 60  # seconds one host may take this run, slow answers and failures alike; its later series use their last copy
FIRST_BUDGET_S = 40 * 60  # seconds for the first pass; past it, series that call out use their last copy, so the page still deploys
BUDGET_LOG = "budget.csv"   # history/budget.csv: each budget a run ran out of, read by tools/phase4-gate.py
BUDGET_COLS = ["at", "job", "budget", "what", "seconds", "series"]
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


def log_budgets(rows, now, root=None):
    """Append the budgets this run ran out of to history/budget.csv: (job, budget, what, seconds, series ids)."""
    if not rows:
        return
    p = os.path.join(root or store.ROOT, BUDGET_LOG)
    new = not os.path.exists(p)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "a", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        if new:
            w.writerow(BUDGET_COLS)
        for r in rows:
            w.writerow([now.strftime("%Y-%m-%dT%H:%M:%SZ")] + list(r))


def budget_rows(job, over_why, spent, slow, retry_skipped, elapsed):
    """The budgets a run ran out of, one row each: a host past HOST_BUDGET_S (with the series it left unfetched), the first
    pass past FIRST_BUDGET_S, a series past SERIES_LIMIT_S, and retries left because FETCH_BUDGET or RETRY_BUDGET_S was spent."""
    rows = []
    for h, secs in sorted(spent.items()):
        if secs > HOST_BUDGET_S and job == "build":
            ids = sorted(i for i, (why, host) in over_why.items() if host == h and "this run" in why)
            rows.append((job, f"host {HOST_BUDGET_S // 60} min", h, round(secs), " ".join(ids)))
    first = sorted(i for i, (why, _) in over_why.items() if "first pass" in why)
    if first:
        rows.append((job, f"first pass {FIRST_BUDGET_S // 60} min", "", round(elapsed), " ".join(first)))
    for sid, host in slow:      # (id, host) of the series that ran past SERIES_LIMIT_S in the first pass
        rows.append((job, f"series {SERIES_LIMIT_S} s", host or sid, SERIES_LIMIT_S, sid))
    for name, ids in sorted((retry_skipped or {}).items()):     # {budget: ids left out of the retry pass}
        rows.append((job, name, "", round(elapsed), " ".join(sorted(ids))))
    return rows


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
    A source that answers slowly does not fail, so that guard never trips: IODA took two to three minutes a series from
    16:48 UTC on 13 December 2026 and no build deployed for a day. So each host also has HOST_BUDGET_S for the run, and the
    first pass FIRST_BUDGET_S; a series past either goes straight to its last good copy and is not retried. The news and
    slow jobs (KESTREL_LIVE) fetch the slow sources on purpose and have no such budget.
    A source that failed in the builds before this one is asked once, without a retry, and from its second failed build is left
    alone for one to three hours (backoff.py); the retry pass has RETRY_BUDGET_S. Both only in the build, never in a partial run.
    Series that make no network call (catalog.LOCAL, and the ones read from the country record, catalog._offline) are never
    skipped and never count toward a source being down."""
    out, failed = [], []
    t0 = time.monotonic()
    fails = {}      # source url -> failures in a row this run
    now = dt.datetime.now(dt.timezone.utc)
    live = bool(os.environ.get("KESTREL_LIVE"))     # the news and slow jobs: cached series are really fetched
    gated = lambda s: bool(s.get("url")) and not (s.get("local") or s.get("offline"))
    down = {}       # source -> [hours down, series ids], for the ones down longer than LONG_DOWN_H
    spent = {}      # host -> seconds its series have taken this run
    over = set()    # ids not fetched because their host's budget or the first pass's was spent; never retried
    over_why = {}   # id -> (why, host), for history/budget.csv
    retry_skipped = {}  # budget -> ids the retry pass left out
    led = None if live or only else backoff.start(now)
    left = set()    # ids left alone this run, because their source has been failing build after build

    def tracked(s):     # a series filled from a cache makes no call of its own, so it is always read
        return led is not None and gated(s) and not s.get("cached")

    def timed(s, rec):
        h, t = _host(s["url"]) if gated(s) else None, time.monotonic()
        try:
            S.bounded(lambda: _fetch(s, rec), SERIES_LIMIT_S)
        except S.TooLong as e:   # counts toward the source being down, so its other series are skipped
            raise RuntimeError(str(e)) from None
        finally:
            if h:
                spent[h] = spent.get(h, 0) + time.monotonic() - t

    def budget_gone(s):     # the build only: the news and slow jobs fetch the slow sources on purpose, on their own clocks
        if live or not gated(s):
            return ""
        if time.monotonic() - t0 > FIRST_BUDGET_S:
            return f"not fetched: the first pass took over {FIRST_BUDGET_S // 60} minutes"
        if spent.get(_host(s["url"]), 0) > HOST_BUDGET_S:
            return f"not fetched: {_host(s['url'])} took over {HOST_BUDGET_S // 60} minutes this run"
        return ""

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
        elif tracked(s) and led.wait(s["id"]):
            rec.update(status="error", error=led.wait(s["id"])[:200])
            failed.append((s, rec))
            left.add(s["id"])
        elif gated(s) and fails.get(src, 0) >= DOWN_AFTER:
            rec.update(status="error", error=f"not fetched: {src} failed {DOWN_AFTER} times in a row this run")
            failed.append((s, rec))
        elif budget_gone(s):
            rec.update(status="error", error=budget_gone(s))
            failed.append((s, rec))
            over.add(s["id"])
            over_why[s["id"]] = (rec["error"], _host(s["url"]))
        else:
            try:
                timed(s, rec)
                fetched(s)
                if tracked(s):
                    led.ok(s["id"])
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
    again = {s["id"] for s, _ in failed if tracked(s) and led.failing(s["id"])}    # failed in the last build too: no second try
    retry = [(s, rec) for s, rec in failed if s["id"] not in over | again and not (gated(s) and fails.get(s["url"], 0) >= DOWN_AFTER)]
    slow = [(s["id"], _host(s.get("url") or "")) for s, rec in failed if "took longer than" in (rec.get("error") or "")]
    print(f"collect: {len(failed)} failed ({len(left)} left alone, {len(again - left)} down since an earlier build), {len(retry)} to retry, "
          f"{time.monotonic() - t0:.0f}s spent", flush=True)
    if retry and not os.environ.get("KESTREL_NO_RETRY"):
        extras.forget_failures()
        t1 = time.monotonic()
        time.sleep(60)
        for s, rec in retry:
            spent_on = (f"fetch {FETCH_BUDGET // 60} min" if time.monotonic() - t0 > FETCH_BUDGET
                        else f"retry {RETRY_BUDGET_S // 60} min" if not live and time.monotonic() - t1 > RETRY_BUDGET_S else "")
            if spent_on:
                print(f"retry skipped ({spent_on} spent) {s['id']}", flush=True)
                retry_skipped.setdefault(spent_on, []).append(s["id"])
                continue
            if not live and gated(s) and spent.get(_host(s["url"]), 0) > HOST_BUDGET_S:
                print(f"retry skipped ({_host(s['url'])} budget spent) {s['id']}", flush=True)
                continue
            try:
                timed(s, rec)
                rec.update(status="ok", error="")
                fetched(s)
                print(f"retry ok      {s['id']:28} n={len(rec['points'])}", flush=True)
            except Exception as e:
                rec["error"] = str(e)[:200]
                time.sleep(20)
    if led is not None:
        for s, rec in failed:       # only what was asked and failed counts; a series left alone or out of time keeps its count
            if tracked(s) and rec["status"] == "error" and s["id"] not in over | left:
                led.failed(s["id"], rec["error"])
            elif tracked(s) and rec["status"] != "error":
                led.ok(s["id"])
        try:
            led.save()
        except Exception as e:
            print("failing list:", str(e)[:120], flush=True)
    try:     # never let the ledger break a build
        log_budgets(budget_rows("live" if live else "build", over_why, spent, slow, retry_skipped, time.monotonic() - t0), now)
    except Exception as e:
        print("budget log:", str(e)[:120], flush=True)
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


def country_ingest(topo):
    """Brings the country record up to date from the lake's newest files and UKMTO's incidents (countrysignals.py)."""
    import countrysignals
    import countries as K
    import lake
    rows = K.load()
    rings = countrydata.shapes(topo, rows)
    print("country signals:", countrysignals.update(lake._manifests(), os.environ.get("GITHUB_REPOSITORY", "khourix/kestrel"),
                                                    rows, rings), "lake files read")
    print("country signals: UKMTO,", countrysignals.ukmto_record(countrysignals.ukmto_incidents(),
                                                                  countrysignals.shore_locator(rows, rings),
                                                                  dt.datetime.now(dt.timezone.utc).date()), "days")


def from_members(series, demo, topo):
    """K9: each of the 17 theatres reads its core members' summed signals (theatrefrommembers.py), before scoring, so the
    composite and its level come from them. -> (member parts by theatre or None, whether the country record was brought up to
    date). Never breaks the build: on a failure the theatres read their boxes, as before."""
    import theatrefrommembers as TFM
    if not TFM.on():
        return None, False
    ingested = False
    try:
        if demo:
            import countryreading
            record, today = countryreading.demo(), dt.date.fromisoformat(countryreading.DEMO_DAY)
        else:
            import countrysignals
            import theatremodel
            try:
                country_ingest(topo)
                ingested = True
            except Exception as e:
                print("country signals skipped before scoring:", str(e)[:200])
            today = dt.datetime.now(dt.timezone.utc).date()
            record = countrysignals.load(now=dt.datetime.combine(today, dt.time(12), dt.timezone.utc), days=theatremodel.READ_DAYS)
        summed, parts = TFM.build(record, today)
        n = TFM.apply(series, summed)
        print(f"theatres from members: {sum(len(v) for v in summed.values())} summed series, {n} box series replaced")
        return parts, ingested
    except Exception as e:
        print("theatres from members skipped:", str(e)[:200])
        return None, ingested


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
    topo = geo.load()
    member_parts, ingested = from_members(series, bool(a.demo), topo)
    res = evaluate(series)
    res["member_parts"] = member_parts
    if member_parts:   # K9 scope note b: the level each theatre would read on its box alone, beside today's, in audit.json
        try:
            box = engine.evaluate([dict(s, scored=s.get("scored", True) or bool(s.get("replaced_by"))) for s in series if s.get("basis") != "summed"])
            res["box_levels"] = {t: {"box": v.get("level"), "box_score": v.get("score"), "sums": res["theatres"][t].get("level"),
                                     "sums_score": res["theatres"][t].get("score")} for t, v in box["theatres"].items() if t in member_parts}
            moved = {t: (v["box"], v["sums"]) for t, v in res["box_levels"].items() if v["box"] != v["sums"]}
            print("theatre levels, box against members' sums:", moved or "none moved")
        except Exception as e:
            print("box levels skipped:", str(e)[:200])
    ex = demo.extras(a.demo) if a.demo else extras.collect()
    over = ex.pop("budget", [])
    if not a.demo:
        ex.setdefault("errors", []).extend(collect.long_down)
        ex["errors"].extend(livelane.read())      # the live lane's health and its last whole day, filed and never scored
        try:     # map layers that ran out of their budgets, in the same ledger as the series
            log_budgets([("build",) + tuple(r) for r in over], dt.datetime.now(dt.timezone.utc))
        except Exception as e:
            print("budget log:", str(e)[:120], flush=True)
    model_ran = False if a.demo else run_model(res, ex)
    early = {}
    try:   # every theatre's level from its countries' escalation chances (theatrelife.roll_theatres; ROLLUP.md)
        import countrymodel
        import theatrelife as TL
        if TL.level_source() == "chance":
            early = demo.chances() if a.demo else countrymodel.chances(today=dt.datetime.now(dt.timezone.utc).date())
            esc = {i: v["p_esc"] for i, v in early.items() if v.get("p_esc") is not None}
            if esc:
                res["regions"], res["global"] = TL.roll_theatres(res, esc)
                print("theatre levels from countries:", {t: v["level"] or "by country" for t, v in res["theatres"].items() if v.get("level_from")})
    except Exception as e:
        print("theatre levels from countries skipped:", str(e)[:200])
    if C.THEATRE_WARNING:
        try:   # every theatre's early warning sets its level (warning.py, docs/WARNING.md); without it the level above stays
            import theatres as TH
            import warning
            cores, day = {t: m["core"] for t, m in TH.load()["theatres"].items()}, dt.datetime.now(dt.timezone.utc).date()
            missing = []
            ws = demo.warnings(cores, day) if a.demo else warning.read_all(cores, day, errors=missing)
            if missing:
                ex.setdefault("errors", []).extend(missing)
                print("early warning, a sign missing:", "; ".join(missing))
            if not a.demo and not missing:   # a day is logged once, from a run that read both signs
                print("early warning record: appended", warning.append(ws, day.isoformat(), warning.version()), "rows")
            res["warnings"] = warning.since(ws, day.isoformat()) if not a.demo else ws
            if ws:
                res["regions"], res["global"] = warning.apply(res, ws)
                print("early warnings:", {t: (w["state"], w["p"], w["by"]) for t, w in ws.items() if w["state"] != "steady"})
        except Exception as e:
            print("early warning skipped:", str(e)[:200])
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
    data = dashboard.build_data(res, now, bool(a.demo), ex, topo)
    if member_parts:   # K9: each core member's share of its theatre's reading (theatrefrommembers.shares, section 5.5)
        try:
            import theatrefrommembers as TFM
            wts = engine.load_weights()["weights"]
            data["member_shares"] = {t: TFM.shares(pp, [s for s in res["series"] if s["theatre"] == t and s.get("basis") == "summed"],
                                                   wts.get(t)) for t, pp in member_parts.items()}
        except Exception as e:
            print("member shares skipped:", str(e)[:200])
    # the page itself is the app, written at every address by pages.py after the web build (audit S3: the old page is gone)
    with open(os.path.join(os.path.dirname(os.path.abspath(a.out)), "feed.xml"), "w", encoding="utf-8") as f:   # This week, for feed readers
        f.write(dashboard.feed_xml(data))
    # data/v1/countries.json and country/<id>.json, from the lake's newest files (countrydata.py). They must never break the build.
    # First, so the brief's feed can carry the official alerts (data["alert_feed"]); without them the feed is as before.
    signals, per = None, {}
    if not a.demo:   # per-country daily signals from the lake's whole-world files (countrysignals.py); never break the build
        try:
            import countrysignals
            if not ingested:   # the record was not brought up to date before scoring (K9 off, or that step failed)
                country_ingest(topo)
            import countryreading
            signals = countrysignals.load(days=countryreading.RECORD_DAYS) + (countrysignals.monthly(),)
        except Exception as e:
            print("country signals skipped:", str(e)[:200])
        per = {}
        try:   # phase 5a: every country's 30-day chance to its own forward record, in shadow (countrymodel.py); never shown
            import countrymodel
            print("country model shadow record: appended", countrymodel.shadow(keep=per, per=early or None), "rows")
        except Exception as e:
            print("country model skipped:", str(e)[:200])
        try:   # phase 5b: every theatre's chance built from its countries, beside today's numbers, in shadow (theatremodel.py)
            import theatremodel
            print("theatre routes shadow record: appended", theatremodel.shadow(per=per or None), "rows")
        except Exception as e:
            print("theatre routes skipped:", str(e)[:200])
    readings = None
    try:   # every country's reading against its own usual, in shadow until the country gate passes (countryreading.py)
        import countryreading
        t0 = time.time()
        if a.demo:
            readings = countryreading.read_all(countryreading.demo(), today=countryreading.DEMO_DAY)
        elif signals:
            day = dt.datetime.now(dt.timezone.utc).date().isoformat()
            readings = countryreading.read_all(signals[:2], today=day)
            print("country reading record: appended", countryreading.append_forward(readings, day), "rows")
        if readings:
            print(f"country readings: {sum(1 for r in readings.values() if r['reading']['score'] is not None)} of {len(readings)} "
                  f"countries read in {time.time() - t0:.0f} s")
    except Exception as e:
        print("country readings skipped:", str(e)[:200])
    try:
        prow = None
        try:   # tripwires at their own place (TRIPWIRES_BY_PLACE_PLAN.md): each theatre's roll-up beside today's rows, not shown
            import placeseries
            import theatres as TH
            pts = {s["id"]: [(d[:10], v) for d, v in s.get("points") or []] for s in res["series"]}
            get = placeseries.lookup(record=signals[:2] if signals else None, store_get=lambda k: pts.get(k, []),
                                     sites=None if a.demo else placeseries._site_series())
            places = tells.place_ids()
            prow = tells.evaluate_places(get, places)
            tm, bases = TH.load(), contract._bases()
            import countries as _K
            names = {**{r["iso3"].lower(): r["name"] for r in _K.load()}, **{b["id"]: b["name"] for b in bases}}
            data["tells_places"] = {t: tells.rollup(t, prow, [c.lower() for c in m["core"]], m.get("lanes", []),
                                                    [b["id"] for b in bases if t in (b.get("theatres") or [])], names)
                                    for t, m in tm["theatres"].items()}
            print(f"tripwires by place: {sum(1 for v in prow.values() for r in v if r['on'])} on at {len(prow)} places")
            import theatrefrommembers as TFM
            if TFM.on():   # K9: the theatre's tripwires are the roll-up, everywhere the page reads them
                print("tripwires rolled up:", tells.apply_rollup(data["theatres"], data["tells_places"]), "theatre rows")
            if not a.demo:
                print("tripwires by place record: appended", tells.forward_place_append(prow), "rows")
        except Exception as e:
            print("tripwires by place skipped:", str(e)[:200])
        acled_rec = None
        if not a.demo:
            try:
                import countryacled
                acled_rec = countryacled.read()
            except Exception as e:
                print("country Now: ACLED record skipped:", str(e)[:200])
        try:   # attacks a month for the pages' charts: before the country pages, which carry their own
            import countryacled
            import warning
            data["attack_months"] = countryacled.demo_months(data["generated"][:10]) if a.demo else \
                countryacled.monthly(acled_rec, data["generated"][:10], warning.counted_to())
        except Exception as e:
            print("attacks a month skipped:", str(e)[:200])
        print("country pages:", countrydata.write(os.path.dirname(os.path.abspath(a.out)), demo=bool(a.demo), topo=topo, into=data,
                                                  signals=signals, readings=readings, acled_rec=acled_rec, tripwires=prow,
                                                  chances=early if a.demo else per), "files")
        try:   # sea lanes as places (lanes.py): after the country pages, whose rows give each shore its level and Now
            import lanes
            print("lane pages:", lanes.write(os.path.dirname(os.path.abspath(a.out)), data, res["series"], demo=bool(a.demo),
                                             tripwire_rows=prow), "files")
        except Exception as e:
            print("lane pages skipped:", str(e)[:200])
    except Exception as e:
        print("country pages skipped:", str(e)[:200])
    try:   # the attacks on ships in the official UKMTO list, for the questions and What changed (contract.question, attack_items)
        import lanes
        data["ship_attacks"] = lanes.demo_attacks(data["generated"][:10]) if a.demo else \
            lanes.attacks(store.cache_rows("ukmto_inc"), data["generated"][:10], contract.FEED_DAYS)
    except Exception as e:
        print("ship attacks skipped:", str(e)[:200])
    try:   # the last 90 days' reports with their own words, for ships.json (contract.ships)
        import lanes
        import shipreports
        today = data["generated"][:10]
        data["ship_reports"] = shipreports.demo(today) if a.demo else shipreports.recent(today)
        data["ships_checked"] = today if a.demo else lanes.ukmto_day()
    except Exception as e:
        print("ship reports skipped:", str(e)[:200])
    # What changed for places (KESTREL_SPEC.md 5.9): contract.changes writes the day that closed to history/places/ and reads the
    # last 7 days; the demo makes its own and writes nothing
    data["place_history"] = not a.demo
    try:   # data/v1/: the JSON the new app reads (contract.py). Like the card, it must never break the build.
        print("data contract:", contract.write(os.path.dirname(os.path.abspath(a.out)), data), "files")
    except Exception as e:
        print("data contract skipped:", str(e)[:200])

    try:   # the link-preview cards; the workflow screenshots them into og.jpg and og/<theatre>.jpg. They must never break the build.
        print("share cards:", share.write_cards(os.path.dirname(os.path.abspath(a.out)), data, topo))
    except Exception as e:
        print("share card skipped:", str(e)[:200])
    summ = {"generated": now, "demo": a.demo, "weights_version": res["weights_version"], "global": res["global"],
            "theatres": {t: {k: v[k] for k in ("level", "score", "zc", "index", "imbalance", "worst", "confidence", "conf_label", "firing", "scorable", "basis")} | ({"level_from": v["level_from"]} if v.get("level_from") else {})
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
                   **({"theatre_basis": res["box_levels"]} if res.get("box_levels") else {}),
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
