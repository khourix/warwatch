#!/usr/bin/env python3
"""Run: python3 tools/kestrel/tests/test_kestrel.py"""
import datetime as dt
import json
import os
import re
import statistics
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["KESTREL_HISTORY"] = tempfile.mkdtemp()
import catalog  # noqa: E402
import config as C  # noqa: E402
import dashboard  # noqa: E402
import demo  # noqa: E402
import extras  # noqa: E402
import geo  # noqa: E402
import model  # noqa: E402
import run  # noqa: E402
import scoring  # noqa: E402
import sources as S  # noqa: E402
import stats  # noqa: E402
import tells  # noqa: E402
import store  # noqa: E402
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_satellite import *  # noqa: E402,F401,F403  fire classes and base watch (FIRECLASS_PLAN, BASEWATCH_PLAN)
from test_activity import *  # noqa: E402,F401,F403  Activity v1 (docs/ACTIVITY.md)
from test_coverage import *  # noqa: E402,F401,F403  civil flights and Global Fishing Watch ships (docs/FLIGHTS.md, docs/SHIPS.md)
from test_eventdesk import *  # noqa: E402,F401,F403  event desk and free LLM calls (docs/EVENTDESK_PLAN.md)
from test_openfeeds import *  # noqa: E402,F401,F403  open sources from the Argos Atlas review (openfeeds.py, sanctions.py)
from test_lake import *  # noqa: E402,F401,F403  dated snapshots of feeds that keep no history (lake.py, docs/LAKE.md)
from test_countries import *  # noqa: E402,F401,F403  the country table (countries.py, docs/COUNTRIES.md)
from test_theatres import *  # noqa: E402,F401,F403  theatres as countries and lanes, and event scope (theatres.py, docs/THEATRES.md)
from test_countryrotate import *  # noqa: E402,F401,F403  feeds read a country at a time (countryrotate.py, docs/PER_COUNTRY.md)
from test_sitecandidates import *  # noqa: E402,F401,F403  candidate sites for the watch list (sitecandidates.py, docs/SITES.md)
from test_countrymodel import *  # noqa: E402,F401,F403  country chances in shadow (escalation.py, countrymodel.py, docs/COUNTRY_MODEL_PLAN.md)
from test_theatremodel import *  # noqa: E402,F401,F403  theatre chances from their countries (theatresums.py, theatremodel.py, docs/THEATRE_ROUTES_PLAN.md)
from test_countryfamilies import *  # noqa: E402,F401,F403  one list of country families (countryfamilies.py, KESTREL_SPEC.md 6.1)
from test_lead import *  # noqa: E402,F401,F403  lead sentences (lead.py, KESTREL_SPEC.md 6.6 and 12.2)
from test_countryreading import *  # noqa: E402,F401,F403  a reading for every country (countryreading.py, COUNTRY_LINES_PLAN.md)
from test_countrynow import *  # noqa: E402,F401,F403  what is already happening, for every country (countrynow.py, COUNTRY_NOW_PLAN.md)
from test_tells_place import *  # noqa: E402,F401,F403  tripwires at their own place (tells.evaluate_places, TRIPWIRES_BY_PLACE_PLAN.md)
from test_lanes import *  # noqa: E402,F401,F403  sea lanes as places (lanes.py, KESTREL_SPEC.md 5.6 and 6.5)
from test_contract import *  # noqa: E402,F401,F403  the place files and their schemas (contract.py, kestrel/schema/, KESTREL_SPEC.md 5)
from test_country_dossier import *  # noqa: E402,F401,F403  the country dossier's tripwires, events and tab addresses (KESTREL_SPEC.md 8.3)
from test_placechanges import *  # noqa: E402,F401,F403  the daily place snapshot and What changed (placechanges.py, KESTREL_SPEC.md 5.9)
from test_theatrefrommembers import *  # noqa: E402,F401,F403  K9: theatres from their members' summed signals (theatrefrommembers.py)
from test_theatrelife import *  # noqa: E402,F401,F403  theatres that confirm, open and close by written rules (theatrelife.py, docs/ROLLUP_PLAN.md)
from test_countrylevels import *  # noqa: E402,F401,F403  levels by country, the chance before and a theatre's question (contract.py)
from test_warning import *  # noqa: E402,F401,F403  the theatres' early warning (warning.py, docs/WARNING.md)
from test_shipreports import *  # noqa: E402,F401,F403  UKMTO's reports on ships, each in its own sea (shipreports.py)
from test_feedgroups import *  # noqa: E402,F401,F403  one name for each item of What changed, one group for each event (feedgroups.py)
from test_shortnames import *  # noqa: E402,F401,F403  names that fit a row (shortnames.py)
from test_flights_map import *  # noqa: E402,F401,F403  the map's airports and flight days read in part (flights.py)
from test_trim import *  # noqa: E402,F401,F403  the shorter build: failing sources left alone, cards once per slot (backoff.py, drawcards.py)
from test_pizza import *  # noqa: E402,F401,F403  the pizza places by the Pentagon, twice an evening (pizza.py)
from test_live import *  # noqa: E402,F401,F403  the live lane's tables and the verdict on its trial (live/)

# shaped like the responses read from a GitHub runner on 2026-10-06
COMEXT = {"id": ["freq", "reporter", "partner", "product", "flow", "indicators", "time"],
          "size": [1, 3, 1, 1, 1, 1, 2],
          "dimension": {
              "freq": {"category": {"index": {"M": 0}}},
              "reporter": {"category": {"index": {"DE": 0, "FR": 1, "EU27_2020": 2}}},
              "partner": {"category": {"index": {"UA": 0}}},
              "product": {"category": {"index": {"8704": 0}}},
              "flow": {"category": {"index": {"2": 0}}},
              "indicators": {"category": {"index": {"VALUE_IN_EUROS": 0}}},
              "time": {"category": {"index": {"2026-05": 0, "2026-06": 1}}}},
          "value": {"0": 10, "1": 20, "2": 5, "4": 1000, "5": 2000}}


class TestStats(unittest.TestCase):
    def test_robust_z(self):
        base = [100, 102, 98, 101, 99, 100, 103, 97]
        self.assertGreater(stats.robust_z(160, base), 5)
        self.assertLess(abs(stats.robust_z(101, base)), 1)
        self.assertIsNone(stats.robust_z(5, [1, 2, 3]))

    def test_flat_history_change_is_maximal_not_divide_by_zero(self):
        self.assertEqual(stats.robust_z(3, [3] * 8), 0.0)
        self.assertEqual(stats.robust_z(4, [3] * 8), 6.0)
        self.assertEqual(stats.robust_z(2, [3] * 8), -6.0)

    def test_seasonal_bulge_is_not_an_anomaly(self):
        pts = demo.monthly(1, 0.0, end=(2026, 9))      # newest month is the September bulge
        self.assertLess(abs(stats.score_series(pts, "monthly")["z"]), 3)

    def test_spike_is_detected(self):
        self.assertGreater(stats.score_series(demo.monthly(1, 1.5), "monthly")["z"], 4)
        self.assertGreater(stats.score_series(demo.daily(1, 1.0), "daily")["z"], 4)

    def test_noise_floor_on_small_counts_and_shares(self):
        """One aircraft a week over an empty year, or a tenth of a percent over a near-flat share, read as maximal
        without a floor; with one they are small. A real surge still reaches the cap."""
        day = lambda i: (dt.date(2025, 1, 1) + dt.timedelta(days=i)).isoformat()
        empty = [(day(i), 0.0) for i in range(420)]
        one = empty[:-7] + [(day(413 + i), 1.0 if i == 0 else 0.0) for i in range(7)]
        self.assertEqual(stats.score_series(one, "daily")["z"], 5.0)
        r = stats.score_series(one, "daily", scale="count")
        self.assertLess(r["z"], 1)
        self.assertIn("noise floor", r["method"])
        surge = empty[:-7] + [(day(413 + i), 3.0) for i in range(7)]
        self.assertEqual(stats.score_series(surge, "daily", scale="count")["z"], 5.0)
        share = [(day(i), 0.036 + 0.01 * (i % 3)) for i in range(413)] + [(day(413 + i), 0.12) for i in range(7)]
        self.assertGreater(stats.score_series(share, "daily")["z"], 3)
        self.assertLess(stats.score_series(share, "daily", scale=("share", 1.0))["z"], 0.2)
        self.assertEqual(stats.noise_floor("window", 16), 4.0)
        self.assertEqual(stats.noise_floor(None, 16), 0.0)
        big = [(day(i), 1000.0 + (i * 37 % 101) * 3) for i in range(420)]
        self.assertEqual(stats.score_series(big, "daily", scale="count"), stats.score_series(big, "daily"))   # no effect at volume

    def test_noise_floor_on_a_level_that_hardly_ever_moves(self):
        """One network block of seven (Anguilla), or half a percent of Taiwan's, read as maximal over a year that never moved."""
        day = lambda i: (dt.date(2025, 1, 1) + dt.timedelta(days=i)).isoformat()
        z = lambda usual, now, scale: stats.score_series([(day(i), usual) for i in range(413)] + [(day(413 + i), now) for i in range(7)], "daily", scale=scale)["z"]
        self.assertEqual(z(7.0, 6.0, None), -5.0)
        self.assertEqual(z(7.0, 6.0, ("level", 0.01, 1.0)), -1.0)
        self.assertEqual(z(135726.0, 136370.0, None), 5.0)
        self.assertLess(z(135726.0, 136370.0, ("level", 0.01, 1.0)), 0.5)
        self.assertEqual(z(10000.0, 9000.0, ("level", 0.01, 1.0)), -5.0)   # a tenth of a country's network gone still reaches the cap
        self.assertAlmostEqual(stats.noise_floor(("level", 0.01, 0.0), 0.97), 0.0097)

    def test_every_daily_count_family_has_a_floor(self):
        for s in catalog.SERIES:
            if s["kind"] == "daily" and s["id"].startswith(("adsb_", "package_", "gpsjam_", "notam_", "nga_", "tzeva_")):
                self.assertIsNotNone(s["scale"], s["id"])
            if s["kind"] == "monthly":
                self.assertIsNone(s["scale"], s["id"])

    def test_short_series_unscored(self):
        self.assertIsNone(stats.score_series([("a", 1)] * 10, "monthly"))
        self.assertIsNone(stats.score_series([("a", 1)] * 30, "daily"))

    def test_year_baseline_leaves_out_the_latest_30_days(self):
        import datetime as dt
        d0 = dt.date(2025, 1, 1)
        def series(vals):
            return [((d0 + dt.timedelta(days=i)).isoformat(), v) for i, v in enumerate(vals)]
        noise = [10 + (i * 7 % 5) for i in range(500)]
        ramp = noise[:440] + [10 + (i * 7 % 5) + 1.5 * (i - 440) / 10 for i in range(440, 500)]   # a slow build-up over the last 60 days
        yr = stats.score_series(series(ramp), "daily")
        short = stats.score_series(series(ramp), "daily", base_days=90)
        self.assertIn("prior year", yr["method"])
        self.assertGreater(yr["z"], short["z"])    # the 90-day yardstick has absorbed the ramp; the year one has not
        thin = stats.score_series(series(noise[:150]), "daily")
        self.assertIn("90 days", thin["method"])   # not enough history for a year baseline: plain 90-day window

    def test_backtest_replays_market_series(self):
        import backtest
        self.assertIn("fetch_market", backtest.LONG)
        self.assertIn("fetch_market", backtest.LAG)

    def test_steps_and_events_are_scored_as_actions(self):
        day = lambda k: (dt.date(2026, 1, 1) + dt.timedelta(days=k)).isoformat()
        flat = [(day(k), 7.0) for k in range(300)]
        raised = flat + [(day(300 + k), 8.0) for k in range(40)]
        self.assertEqual(stats.score_series(flat, "daily", transform="step")["z"], 0.0)
        self.assertEqual(stats.score_series(raised[:305], "daily", transform="step")["z"], 3.0)   # one level up in the last 14 days
        self.assertEqual(stats.score_series(raised[:325], "daily", transform="step")["z"], 0.0)   # quiet again once the step is older
        self.assertEqual(stats.score_series(raised[:325], "daily")["z"], 5.0)                    # a level score would still read +5
        self.assertIsNone(stats.score_series([(day(0), 7.0), (day(100), 8.0)], "daily", transform="step"))   # no point to compare with
        self.assertEqual(stats.score_series([("2026-09", 0.0), ("2026-10", 2.0)], "monthly", transform="event")["z"], 5.0)
        self.assertEqual(stats.score_series([("2026-10", 1.0)], "monthly", transform="event")["z"], 2.5)
        self.assertEqual(stats.min_points("monthly", "event"), 1)
        cat = {s["id"]: s for s in catalog.SERIES}
        self.assertEqual(cat["state_iran"]["transform"], "step")
        self.assertEqual(cat["crisiswatch_iran"]["transform"], "event")
        self.assertNotIn("transform", cat["state_dep_iran"])

    def test_false_alarm_rate_on_pure_noise_is_low(self):
        for kind in ("monthly", "daily"):
            zs = [stats.score_series(demo.monthly(s, 0) if kind == "monthly" else demo.daily(s, 0), kind)["z"]
                  for s in range(300)]
            self.assertLess(sum(z >= 2.5 for z in zs) / 300, 0.05, kind)
            self.assertLess(statistics.pstdev(zs), 1.5, kind)


class TestParsers(unittest.TestCase):
    def test_usaspending_fiscal_to_calendar(self):
        p = {"results": [{"time_period": {"fiscal_year": "2026", "month": m}, "aggregated_amount": a}
                         for m, a in (("1", 5), ("4", 7), ("12", 9))]}
        self.assertEqual(S.parse_usaspending(p), [("2025-10", 5.0), ("2026-01", 7.0), ("2026-09", 9.0)])

    def test_comext_sums_members_and_skips_aggregates(self):
        self.assertEqual(S.parse_comext(COMEXT), [("2026-05", 15.0), ("2026-06", 20.0)])

    def test_jsonstat_decode_coords(self):
        cells = {(c["reporter"], c["time"]): v for c, v in S.decode_jsonstat(COMEXT)}
        self.assertEqual(cells[("FR", "2026-05")], 5)
        self.assertEqual(cells[("EU27_2020", "2026-06")], 2000)
        self.assertEqual(cells[("DE", "2026-06")], 20)

    def test_ted_query_and_count(self):
        q = S.ted_query("18830000", "2026-02")
        self.assertIn("publication-date>=20260201", q)
        self.assertIn("publication-date<=20260228", q)
        self.assertEqual(S.parse_ted_count({"totalNoticeCount": 687, "notices": [1]}), 687)

    def test_portwatch(self):
        p = {"features": [{"attributes": {"date": "2026-09-27", "n_total": 37}},
                          {"attributes": {"date": "2026-09-26", "n_total": 30}}]}
        self.assertEqual(S.parse_portwatch(p), [("2026-09-26", 30.0), ("2026-09-27", 37.0)])

    def test_portwatch_ports_sums_country_totals_one_country_per_query(self):
        calls = []

        def fake(url, **kw):
            calls.append(url)
            iso = "ARE" if "ARE" in url else "SAU"
            n = 3 if iso == "ARE" else 2
            return {"features": [{"attributes": {"date": "2026-10-22", "portcalls": n}}, {"attributes": {"date": "2026-10-23", "portcalls": n + 1}}]}
        saved = S.get
        S.get = fake
        try:
            got = S.fetch_portwatch_ports(("ARE", "SAU"), ("Jebel Ali",))
        finally:
            S.get = saved
        self.assertEqual(got, [("2026-10-22", 5.0), ("2026-10-23", 7.0)])
        self.assertEqual(len(calls), 2)
        self.assertTrue(all("Daily_Trade_Data_REG" in u for u in calls))

    def test_census_filters_named_partners(self):
        rows = [["CTY_CODE", "CTY_NAME", "ALL_VAL_MO", "time"], ["1", "UKRAINE", "5", "2026-06"],
                ["2", "FRANCE", "9", "2026-06"], ["3", "UKRAINE", "7", "2026-07"]]
        self.assertEqual(S.parse_census(rows, ["UKRAINE"]), [("2026-06", 5.0), ("2026-07", 7.0)])

    def test_ucdp_months_fill_zeros_across_the_dataset(self):
        ev = [{"latitude": 50, "longitude": 30, "date_start": "2026-01-03", "best": 4},
              {"latitude": 10, "longitude": 10, "date_start": "2026-03-09", "best": 2}]
        self.assertEqual(S.ucdp_months(ev, (44, 53, 22, 41)), [("2026-01", 4.0), ("2026-02", 0.0), ("2026-03", 0.0)])
        self.assertEqual(S.ucdp_months(ev, (20, 26, 118, 123)), [("2026-01", 0.0), ("2026-02", 0.0), ("2026-03", 0.0)])
        self.assertEqual(S.ucdp_months([], (20, 26, 118, 123)), [])

    def test_ucdp_sums_deaths_inside_box(self):
        ev = [{"latitude": 50, "longitude": 30, "date_start": "2026-03-04 00:00:00.000", "best": 3},
              {"latitude": 50.5, "longitude": 31, "date_start": "2026-03-20 00:00:00.000", "best": 2},
              {"latitude": 10, "longitude": 30, "date_start": "2026-03-21 00:00:00.000", "best": 9}]
        self.assertEqual(S.parse_ucdp(ev, (44, 53, 22, 41)), [("2026-03", 5.0)])

    def test_nms_counts_fresh_restrictions(self):
        def f(i, issued, text, code="QXXXX", typ="N"):
            return {"properties": {"coreNOTAMData": {"notam": {"id": i, "issued": issued, "text": text, "selectionCode": code, "type": typ}}}}
        items = [f("1", "2026-10-05T00:00:00Z", "AIRSPACE CLOSED DUE MILITARY ACTIVITY"), f("1", "2026-10-05T00:00:00Z", "AIRSPACE CLOSED"),
                 f("2", "2026-10-06T00:00:00Z", "RWY LGT U/S"), f("3", "2026-10-06T00:00:00Z", "x", code="QRTCA"),
                 f("4", "2026-08-01T00:00:00Z", "PROHIBITED AREA"), f("5", "2026-10-06T00:00:00Z", "PROHIBITED", typ="C")]
        self.assertEqual(S.parse_nms(items, dt.date(2026, 10, 8)), 2.0)

    def test_nms_select_matches_region_or_icao_prefix(self):
        def f(i, fir, loc):
            return {"properties": {"coreNOTAMData": {"notam": {"id": i, "affectedFir": fir, "location": loc}}}}
        items = [f("1", "UKXX", "UKBV"), f("2", "UKLV", "UKLL"), f("3", "KZLC", "UKOV"), f("4", "KZLC", "HLN"), f("5", "KZLC", "HLLL"), f("6", "EPWW", "EPWA")]
        got = lambda firs, prefix=None: sorted(x["properties"]["coreNOTAMData"]["notam"]["id"] for x in S.nms_select(items, firs, prefix))
        self.assertEqual(got(["UKLV"]), ["2"])
        self.assertEqual(got(["UKLV", "UKXX"], "UK"), ["1", "2", "3"])
        self.assertEqual(got(["HLLL"], "HL"), ["5"])    # Helena, Montana (HLN) is a US airport, not Libya

    def test_icao_codes_name_their_country(self):
        import countries
        import icao
        want = {"ukraine": "UA", "europe_east": None, "iran": None, "iraq": "IQ", "gulf": None, "yemen": "YE", "israel": None,
                "taiwan": "TW", "lebanon": "LB", "syria": "SY", "scs": None, "korea": None, "southasia": None, "libya": "LY",
                "sudan": "SD", "drc": "CD", "venezuela": "VE"}
        for th, firs in C.FIRS.items():
            if want.get(th):
                self.assertEqual({icao.country(f) for f in firs}, {want[th]}, th)
        self.assertEqual([icao.country(f) for f in C.FIRS["gulf"]], ["KW", "BH", "QA", "AE", "SA", "OM"])
        self.assertEqual([icao.country(f) for f in C.FIRS["korea"]], ["KR", "KP"])
        self.assertEqual([icao.country(f) for f in C.FIRS["europe_east"]], ["PL", "LV", "LT", "EE", "BY"])
        self.assertEqual([icao.country(c) for c in ("KZNY", "UUWV", "UMKK", "UTDD", "LYPG", "FMCZ", "FMMI", "NSTU", "PGSN", "ZKKP",
                                                    "VHHK", "uKbb", "HLN", "", None, "OI1X")],
                         ["US", "RU", "RU", "TJ", "ME", "YT", "MG", "AS", "MP", "KP", "HK", "UA", None, None, None, None])
        known = {r["iso2"] for r in countries.load()}
        self.assertEqual(sorted(set(icao.PREFIX.values()) - known), [])

    def test_nms_countries_places_each_notam_once_by_location_then_region(self):
        def f(i, issued, text, fir="", loc="", icao_loc="", code="QXXXX", typ="N"):
            return {"properties": {"coreNOTAMData": {"notam": {"id": i, "issued": issued, "text": text, "selectionCode": code,
                                                               "type": typ, "affectedFir": fir, "location": loc, "icaoLocation": icao_loc}}}}
        items = [f("1", "2026-10-05T00:00:00Z", "AIRSPACE CLOSED", fir="KZLC", loc="UKOV"),     # the location wins over the region
                 f("1", "2026-10-05T00:00:00Z", "AIRSPACE CLOSED", fir="KZLC", loc="UKOV"),     # the same notice twice: once
                 f("2", "2026-10-06T00:00:00Z", "RWY LGT U/S", loc="UKBB"),                    # in force, no warning
                 f("3", "2026-10-06T00:00:00Z", "x", code="QRTCA", fir="OIIX", loc="XYZ"),     # a place the prefix cannot name: its region
                 f("4", "2026-08-01T00:00:00Z", "PROHIBITED AREA", loc="OIIE"),                # a warning, but issued before the 30 days
                 f("5", "2026-10-06T00:00:00Z", "PROHIBITED", loc="OIIE", typ="C"),            # a cancellation: not counted
                 f("6", "2026-10-06T00:00:00Z", "TWY CLSD", loc="JFK", fir="KZNY", icao_loc="KJFK"),
                 f("7", "2026-10-06T00:00:00Z", "GNSS JAMMING", loc="HLN"),                     # Helena, Montana: no ICAO code, no country
                 f("8", "2026-10-06T00:00:00Z", "CRANE", loc="EGLL")]
        got = S.nms_countries(items, dt.date(2026, 10, 8))
        self.assertEqual(got["notams"], {"UA": 2.0, "IR": 2.0, "US": 1.0, "GB": 1.0})
        self.assertEqual(got["airspace_warn"], {"UA": 1.0, "IR": 1.0, "US": 1.0, "GB": 0.0})   # "CLSD" warns, as in parse_nms
        # the theatre count and the country count agree on the same notices
        self.assertEqual(S.parse_nms([items[0], items[2]], dt.date(2026, 10, 8)), got["airspace_warn"]["UA"])

    def test_nms_country_day_writes_a_day_once_and_never_an_empty_one(self):
        import tempfile
        import countrysignals as CS
        base = tempfile.mkdtemp()
        item = {"properties": {"coreNOTAMData": {"notam": {"id": "1", "issued": "2026-10-06T00:00:00Z", "text": "MISSILE FIRING",
                                                           "location": "OYSN", "type": "N"}}}}
        day = dt.date(2026, 10, 8)
        self.assertFalse(S.nms_country_day([{"properties": {}}], day, base))      # nothing placed: no day marked read
        self.assertEqual(CS.backfilled(base, "notam"), {})
        self.assertTrue(S.nms_country_day([item], day, base))
        self.assertFalse(S.nms_country_day([item, item], day, base))              # a second run the same day writes nothing
        with open(os.path.join(base, "backfill", "notam", "2026.csv")) as fh:
            self.assertEqual(fh.read(), "2026-10-08,YE,1,1\n2026-10-08,*\n")

    def test_sar_detector_counts_ships_not_land_or_big_blobs(self):
        try:
            import numpy as np
            import sar
            import scipy  # noqa: F401
        except ImportError:
            self.skipTest("numpy and scipy not installed")
        rng = np.random.default_rng(1)
        db = rng.normal(-20, 1.5, (400, 400))
        for y, x in ((50, 60), (200, 300), (350, 100)):
            db[y:y + 3, x:x + 2] += 14          # three ships
        db[120:150, 120:150] += 14              # a 900-pixel patch is not a ship
        land = np.zeros((400, 400), bool)
        land[:, :30] = True
        db[:, :30] = -5
        db[100:102, 32:34] += 14                # bright spot inside the coastal strip
        self.assertEqual(sar.detect(db, land)[0], 3)

    def test_sar_daily_value_needs_enough_sea_in_view(self):
        import sar
        import tempfile
        rows = [["a", "hormuz", "2026-10-01", "400", "5"], ["b", "hormuz", "2026-10-03", "3000", "6"], ["c", "hormuz", "2026-10-03", "1000", "2"]]
        with tempfile.TemporaryDirectory() as d:
            old = store.ROOT
            store.ROOT = d
            try:
                sar.rebuild(rows)
                self.assertEqual(store.cache_load("sar_hormuz"), [("2026-10-03", 20.0)])   # 8 ships in 4000 km2
            finally:
                store.ROOT = old

    def test_sam_counts_by_day(self):
        p = {"opportunitiesData": [{"postedDate": "2026-09-01"}, {"postedDate": "2026-09-20"}, {"postedDate": "2026-08-02"}]}
        self.assertEqual(S.parse_sam(p), {"2026-09-01": 1, "2026-09-20": 1, "2026-08-02": 1})
        self.assertEqual(S.parse_sam({}), {})

    def test_sam_fills_zero_days_through_yesterday(self):
        """A successful fetch with no tender since 3 Dec is a run of zero days, not a source that stopped (audit, 11 Dec 2026)."""
        from unittest import mock
        today = dt.date.today()
        posted = (today - dt.timedelta(days=8)).isoformat()
        page = {"totalRecords": 1, "opportunitiesData": [{"postedDate": posted}]}
        with mock.patch.object(S, "get", return_value=page):
            pts = S.fetch_sam(["8430"], "KEY", days=30)
        self.assertEqual(pts[0], (posted, 1.0))
        self.assertEqual(pts[-1], ((today - dt.timedelta(days=1)).isoformat(), 0.0))
        self.assertEqual(len(pts), 8)

    def test_fcdo_daily_counts_history_by_day(self):
        p = {"details": {"change_history": [{"public_timestamp": "2026-10-02T08:30:25Z"},
                                            {"public_timestamp": "2026-10-02T09:00:00Z"}]}}
        d = dict(S.fcdo_daily(p, days=5, today=dt.date(2026, 10, 5)))
        self.assertEqual(d["2026-10-02"], 2.0)
        self.assertEqual(d["2026-10-03"], 0.0)

    def test_state_levels(self):
        items = [{"Title": "Israel - Level 3: Reconsider Travel", "Category": ["IS"]},
                 {"Title": "Iran - Level 4: Do Not Travel", "Category": ["IR"]},
                 {"Title": "France - Level 2: x", "Category": ["FR"]}]
        self.assertEqual(S.state_levels(items, ["IS", "IR"]), 7.0)

    def test_state_levels_one_per_country_like_the_history(self):
        """The feed as it was on 10 Oct 2026: three items under IS and Saint Kitts and Nevis under KN. The live sum
        must read one level per country, as the archived pages do, or the series steps where live takes over."""
        items = [{"Title": "Israel - Level 3: Reconsider Travel - Level 3: Reconsider Travel", "Category": ["IS"]},
                 {"Title": "West Bank - Level 3: Reconsider Travel", "Category": ["IS"]},
                 {"Title": "Gaza - Level 4: Do Not Travel", "Category": ["IS"]},
                 {"Title": "Lebanon - Level 4: Do Not Travel", "Category": ["LE"]},
                 {"Title": "Jordan - Level 3: Reconsider Travel", "Category": ["JO"]},
                 {"Title": "Egypt - Level 2: Exercise Increased Caution", "Category": ["EG"]},
                 {"Title": "Saint Kitts and Nevis - Level 1: Exercise Normal Precautions", "Category": ["KN"]},
                 {"Title": "North Korea - Level 4: Do Not Travel", "Category": ["KN"]},
                 {"Title": "South Korea - Level 1: Exercise Normal Precautions", "Category": ["KS"]}]
        self.assertEqual(S.state_levels(items, C.STATE_ISO["israel"]), 12.0)
        self.assertEqual(S.state_levels(items, C.STATE_ISO["korea"]), 5.0)
        self.assertEqual(S.state_country_level(items, "IS", None), 4)     # no name to go by: the highest
        self.assertIsNone(S.state_country_level(items, "VE", "Venezuela"))
        self.assertEqual(set(C.STATE_NAME), {c for v in C.STATE_ISO.values() for c in v})

    def test_adsb_box_and_airlift(self):
        p = {"ac": [{"lat": 50, "lon": 30, "t": "C17"}, {"lat": 50, "lon": 31, "t": "H60"},
                    {"lat": 10, "lon": 0, "t": "C17"}, {"t": "C17"}]}
        self.assertEqual(S.adsb_counts(p, C.BOXES["ukraine"]), (2.0, 1.0))

    def test_incomplete_months_are_dropped_before_scoring(self):
        s = [x for x in catalog.SERIES if x["id"] == "us_boots_awards"][0]
        self.assertEqual(s["drop"], catalog.DOD)
        self.assertEqual([x for x in catalog.SERIES if x["id"] == "eu_kit_tenders"][0]["drop"], 1)
        self.assertEqual([x for x in catalog.SERIES if x["id"] == "news_ukraine"][0]["drop"], 0)

    def test_fred_and_gnews(self):
        self.assertEqual(S.parse_gnews_count("<rss><item>a</item><item>b</item></rss>"), 2.0)
        self.assertEqual(S.parse_fred({"observations": [{"date": "2026-01-01", "value": "."},
                                                        {"date": "2026-01-02", "value": "5.5"}]}),
                         [("2026-01-02", 5.5)])

    def test_cboe_vix_csv(self):
        txt = "DATE,OPEN,HIGH,LOW,CLOSE\n10/06/2026,15.1,16.0,14.9,15.5\n10/07/2026,15.21,16.01,14.97,15.08\n\n"
        self.assertEqual(S.parse_cboe_vix(txt), [("2026-10-06", 15.5), ("2026-10-07", 15.08)])


class TestExtras(unittest.TestCase):
    def test_nga_coordinates_and_issue_date(self):
        self.assertEqual(extras.parse_issue("071541Z SEP 2023"), dt.date(2023, 9, 7))
        self.assertIsNone(extras.parse_issue("garbage"))
        lat, lon = extras.parse_coords("MINES NEAR 45-07.10N 030-09.70E AND 12-30S 045-00W")[0]
        self.assertAlmostEqual(lat, 45.1183, 3)
        self.assertAlmostEqual(lon, 30.1617, 3)
        self.assertEqual(extras.parse_coords("12-30S 045-00W"), [(-12.5, -45.0)])

    def test_nga_keeps_only_hazards_with_a_position(self):
        w = [{"navArea": "A", "msgNumber": 1, "msgYear": 2026, "issueDate": "011200Z OCT 2026",
              "text": "BLACK SEA. MISSILE FIRING 44-00N 033-00E."},
             {"text": "BLACK SEA. MISSILE FIRING, NO POSITION."},
             {"text": "LIGHT UNLIT 44-00N 033-00E."}]
        got = extras.parse_nga(w)
        self.assertEqual(len(got), 1)
        self.assertEqual(got[0]["issued"], "2026-10-01")

    def test_nga_keeps_the_whole_text(self):
        """A warning's page shows its full text; it was cut at 160 characters, in the middle of a position."""
        text = "ARABIAN SEA. MISSILE FIRING IN AREA BOUND BY " + ", ".join(f"{20 + i}-00.00N 060-0{i}.00E" for i in range(9)) + "."
        self.assertEqual(extras.parse_nga([{"text": text}])[0]["text"], text)

    def test_nga_new_feed_rows_become_warnings_and_a_30_day_series(self):
        rows = [{"createdOn": "081230Z OCT 2026", "usNavArea": "HYDROPAC", "msgSqncNumber": 2926, "status": "INFORCE",
                 "msgText": "081230Z OCT 26\nHYDROPAC 2926/26.\nARABIAN SEA.\n1. HAZARDOUS OPERATIONS, MISSILE FIRING IN AREA 25-00.00N 060-00.00E."},
                {"createdOn": "250000Z SEP 2026", "usNavArea": "NAVAREA IX", "msgSqncNumber": 300, "status": "CANCELED",
                 "msgText": "GUNNERY EXERCISES 26-00.00N 056-00.00E."},
                {"createdOn": "010000Z JUL 2026", "usNavArea": "NAVAREA IV", "msgSqncNumber": 1, "status": "INFORCE", "msgText": "LIGHT UNLIT 26-00N 056-00E."}]
        got = extras.parse_nga(extras.smaps_to_warnings(rows))
        self.assertEqual([(m["issued"], m["active"]) for m in got], [("2026-10-08", True), ("2026-09-25", False)])
        d = tempfile.mkdtemp()
        old = store.ROOT
        store.ROOT = d
        try:
            extras._CACHE["nga"] = got
            pts = dict(extras.nga_series("iran", today=dt.date(2026, 10, 8)))
        finally:
            store.ROOT = old
            extras._CACHE.pop("nga", None)
        self.assertEqual(min(pts), "2026-08-31")              # a month after the feed began keeping cancelled warnings
        self.assertEqual(pts["2026-09-24"], 0.0)
        self.assertEqual(pts["2026-09-25"], 1.0)              # the cancelled warning still counts as issued
        self.assertEqual(pts["2026-10-08"], 2.0)

    def test_navigation_degradation(self):
        p = {"ac": [{"lat": 1, "lon": 1, "nac_p": 9}, {"lat": 1, "lon": 1, "nac_p": 3}, {"lat": 1, "lon": 1},
                    {"nac_p": 0}]}
        self.assertEqual(extras.parse_nav(p), (3, 1))

    def test_polymarket_skips_closed_and_thin_markets(self):
        p = {"events": [{"title": "e", "markets": [
            {"question": "US strike on Iran", "outcomePrices": '["0.145","0.855"]', "volume": "72000000", "closed": False},
            {"question": "closed", "outcomePrices": '["1","0"]', "volume": "9000000", "closed": True},
            {"question": "thin", "outcomePrices": '["0.5","0.5"]', "volume": "100", "closed": False}]}]}
        self.assertEqual([m["q"] for m in extras.parse_poly(p)], ["US strike on Iran"])

    def test_czib_active_zones_only(self):
        p = {"x": [{"status": "Active", "name": "Airspace of Syria", "coordinates": "33.5, 36.3",
                    "updated": "<time>2026-10-01T16:25:34+03:00</time>"},
                   {"status": "Withdrawn", "name": "old", "coordinates": "1, 1", "updated": ""}]}
        z = extras.parse_czib(p)
        self.assertEqual([(a["name"], a["updated"]) for a in z], [("Airspace of Syria", "2026-10-01")])

    def test_advisory_levels_by_country(self):
        got = extras.country_levels([{"Title": "Iran - Level 4: Do Not Travel"},
                                     {"Title": "Israel, The West Bank and Gaza - Level 3: Reconsider"}, {"Title": "x"}])
        self.assertEqual(got, {"Iran": 4, "Israel": 3})


class TestGeoAndPage(unittest.TestCase):
    def test_projection_is_monotonic_and_clips(self):
        pr = geo.Proj((0, 10, 40, 50), 100, 100)
        self.assertLess(pr.xy(2, 45)[0], pr.xy(8, 45)[0])
        self.assertLess(pr.xy(5, 48)[1], pr.xy(5, 42)[1])
        self.assertFalse(pr.inside(30, 45))

    def test_data_builds_without_map_or_live_layers(self):
        res = run.evaluate(demo.scenario("buildup"))
        d = json.loads(json.dumps(dashboard.build_data(res, "now", True, None, None)))
        self.assertEqual(set(d["theatres"]), set(C.THEATRES))
        self.assertEqual(len(d["series"]), len(catalog.SERIES))
        self.assertIsNone(d["map"])

    def test_ladder_strip_ends_on_the_group_value(self):
        """The ladder rebuilds each day the way the engine scores today, so its last day must equal the group's value now."""
        res = run.evaluate(demo.scenario("buildup"))
        ser = [dashboard.series_json(s) for s in res["series"]]
        end = max(s["points"][-1][0] for s in res["series"] if s["kind"] == "daily" and s["points"])
        strips = dashboard.dom_strips(res, ser, end + " 12:00 UTC")
        for t, v in res["theatres"].items():
            for dom in C.DOMAINS:
                row, z = strips[t][dom], v["doms"][dom]["z"]
                self.assertEqual(len(row), dashboard.STRIP_DAYS)
                if z is not None:
                    self.assertAlmostEqual(row[-1], z, delta=0.03, msg=f"{t} {dom}")   # the score history is kept to 2 decimals

    def test_series_detail_has_history_and_sd_bands(self):
        res = run.evaluate(demo.scenario("buildup"))
        d = dashboard.build_data(res, "now", True, None, None)
        daily = next(s for s in d["series"] if s["kind"] == "daily" and s["st"] == "ok")
        self.assertIn("base", daily)
        self.assertTrue(daily["zh"])
        self.assertIsNotNone(daily["z"])

    def test_page_data_has_events_tempo_and_official_signals(self):
        res = run.evaluate(demo.scenario("buildup"))
        d = dashboard.build_data(res, "2026-10-11 03:51 UTC", True, None, None)
        self.assertGreater(len(d["events"]["list"]), 100)
        self.assertRegex(d["events"]["through"] or "", r"^\d{4}-\d{2}-\d{2}$")
        self.assertEqual(len(d["events"]["list"][0]), 6)
        self.assertIn("official", d["theatres"]["iran"])
        self.assertIn("israel", d["tempo"])

    def test_tempo_reads_the_strike_wave_line(self):
        pts = [((dt.date(2026, 1, 1) + dt.timedelta(days=i)).isoformat(), 2.0 if i < 150 else 9.0) for i in range(160)]
        out = dashboard.tempo_json({"tzeva_israel": {"status": "ok", "points": pts}})["israel"]
        self.assertEqual(len(out["w"]), 12)
        self.assertEqual(out["w"][-1][1], 9.0)
        self.assertEqual(out["w"][-1][2], 5.0)       # twice a median of 2, floored at 5

    def test_history_skips_the_advisory_seam_and_groups_uk_advice(self):
        self.assertEqual(dashboard._steps([("2026-10-09", 10.0), ("2026-10-10", 12.0), ("2026-10-11", 13.0)], "2026-10-01", "2026-10-10"),
                         [("2026-10-11", 12.0, 13.0)])
        d = tempfile.mkdtemp()
        with open(os.path.join(d, "log.csv"), "w") as f:
            f.write("date,theatre,p,lo,hi,raw,base,level\n2026-10-10,iran,0.2,0.1,0.3,0.2,0.1,Watch\n")
        with open(os.path.join(d, "tells.csv"), "w") as f:
            f.write("date,theatre,tell,on,fired,src\n2026-10-09,iran,sea,0,,\n2026-10-10,iran,sea,1,2026-10-10,nga_iran\n2026-10-11,iran,sea,1,2026-10-10,nga_iran\n")
        fc = [("2026-10-05", 1.0), ("2026-10-06", 0.0), ("2026-10-07", 2.0), ("2026-10-11", 0.0)]
        res = {"theatres": {"iran": {}}, "series": [{"id": "fcdo_iran", "kind": "daily", "points": fc}]}
        h = dashboard.hist_json(res, {"fcdo_iran": res["series"][0]}, fwd=d)["iran"]
        self.assertEqual(h["risk"], [["2026-10-10", 2.0, 0.2, "Watch"]])
        self.assertEqual([i[:2] for i in h["items"]], [["2026-10-10", "tell"], ["2026-10-07", "advice"]])
        self.assertIn("2 days", h["items"][1][2])

    def test_history_keeps_the_level_shown_each_day_only_while_the_model_was_off(self):
        """Added November 2026, for the replay on Watch: the forward record's composite_level is the page's level on the days the
        model was off; a day it was on is left out, and the brief carries the last 30 days of it per theatre."""
        d = tempfile.mkdtemp()
        with open(os.path.join(d, "log.csv"), "w") as f:
            f.write("date,theatre,p,lo,hi,raw,base,level,composite_level,p_market,active\n"
                    "2026-10-09,iran,0.2,0.1,0.3,0.2,0.1,Watch,Critical,,1\n"
                    "2026-10-10,iran,0.2,0.1,0.3,0.2,0.1,Elevated,Watch,,0\n"
                    "2026-10-11,iran,0.2,0.1,0.3,0.2,0.1,Elevated,Normal,,0\n"
                    "2026-10-11,_any,0.2,,,,0.1,Watch,,,0\n")
        open(os.path.join(d, "tells.csv"), "w").write("date,theatre,tell,on,fired,src\n")
        res = {"theatres": {"iran": {}}, "series": [{"id": "x", "kind": "daily", "points": [("2026-10-11", 1.0)]}]}
        h = dashboard.hist_json(res, {}, fwd=d)["iran"]
        self.assertEqual(h["levels"], [["2026-10-10", "Watch"], ["2026-10-11", "Normal"]])
        self.assertEqual(len(h["risk"]), 3)          # the standing risk still reads every day
        import contract
        data = {"generated": "2026-11-09 06:00 UTC", "hist": {"iran": h}}
        self.assertEqual(contract.day_levels(data, "iran"), [["2026-10-11", "Normal"]])     # 30 days back from 9 Nov is 11 Oct
        self.assertEqual(contract.day_levels(data, "israel"), [])

    def test_history_keeps_the_tripwires_lit_at_each_day_s_run(self):
        """Second review of November 2026: the replay on Watch shows the tripwires that were lit at a day's first run, read from the
        forward tells record the same way the level is read from log.csv. Every day the record has rows for is there (an empty list
        when nothing was lit); a day with no rows is missing, so the app says it was not kept."""
        d = tempfile.mkdtemp()
        with open(os.path.join(d, "log.csv"), "w") as f:
            f.write("date,theatre,p,lo,hi,raw,base,level\n")
        with open(os.path.join(d, "tells.csv"), "w") as f:
            f.write("date,theatre,tell,on,fired,src,prev_hash,hash\n"
                    "2026-10-20,iran,sea,0,,,a,b\n2026-10-20,iran,wave,0,,,b,c\n"
                    "2026-10-21,iran,sea,1,2026-10-21,nga_iran,c,d\n2026-10-21,iran,wave,1,2026-10-19,x,d,e\n"
                    "2026-10-23,iran,sea,1,2026-10-21,nga_iran,e,f\n2026-10-23,iran,wave,0,,,f,g\n"
                    "2026-10-23,nowhere,sea,1,,,g,h\n")
        res = {"theatres": {"iran": {}, "israel": {}}, "series": [{"id": "x", "kind": "daily", "points": [("2026-10-23", 1.0)]}]}
        h = dashboard.hist_json(res, {}, fwd=d)
        self.assertEqual(h["iran"]["lit"], [["2026-10-20", []], ["2026-10-21", ["sea", "wave"]], ["2026-10-23", ["sea"]]])
        self.assertEqual(h["israel"]["lit"], [])
        import contract
        data = {"generated": "2026-11-19 06:00 UTC", "hist": h}           # 30 days back from 19 Nov is 21 Oct
        self.assertEqual(contract.day_wires(data, "iran"), [["2026-10-21", ["sea", "wave"]], ["2026-10-23", ["sea"]]])
        self.assertEqual(contract.day_wires(data, "israel"), [])

    def test_feed_is_valid_rss(self):
        import xml.etree.ElementTree as ET
        res = run.evaluate(demo.scenario("buildup"))
        d = dashboard.build_data(res, "2026-10-11 03:51 UTC", True, None, None)
        root = ET.fromstring(dashboard.feed_xml(d))
        self.assertEqual(root.tag, "rss")
        self.assertEqual(len(root.findall("./channel/item")), len(dashboard.feed_items(d)))
        self.assertIn("Tripwires, official steps", root.find("./channel/description").text)
        # each item links to its theatre's own address, not the old page's #theatre (audit B3)
        for link in root.findall("./channel/item/link"):
            self.assertNotIn("#", link.text)
            self.assertRegex(link.text, r"^https://khourix\.github\.io/kestrel/[a-z_]+/$")

    def test_region_map_has_countries(self):
        topo = geo.load()
        if topo is None:
            self.skipTest("basemap not downloaded")
        rm = geo.region_map(topo)
        names = {c["name"] for c in rm["countries"]}
        self.assertTrue({"Ukraine", "Iran", "Yemen", "Israel"} <= names)

    def test_history_z_scores_each_day(self):
        pts = demo.daily(3, 1.0)
        h = stats.history_z(pts, "daily", 10)
        self.assertEqual(len(h), 10)
        self.assertEqual(h[-1][0], pts[-1][0])


class TestSources(unittest.TestCase):
    def test_gdelt_events_filtered_by_country_and_root(self):
        row = [""] * 58
        row[28], row[51] = "15", "IR"
        other = list(row); other[51] = "US"
        got = S.parse_gdelt_events([row, other, row], ["IR"])
        self.assertEqual(got, {("IR", "all"): 2, ("IR", "15"): 2})   # every event counts toward 'all' (the share's denominator), watched roots also count alone

    def test_gdelt_series_merges_history_and_cache_and_builds_shares(self):
        import store
        import tempfile
        old = store.ROOT
        store.ROOT = tempfile.mkdtemp()
        try:
            hist = S.gdelt_history()
            self.assertTrue(hist, "committed GDELT history missing")
            last = max(d for v in hist.values() for d in v)
            day = (dt.date.fromisoformat(last) + dt.timedelta(days=1)).isoformat()
            store.cache_rows_save("gdelt_events", [[day, "IR", "13", "10"], [day, "IR", "all", "100"]])
            pts = dict(S.gdelt_series("iran", ("13",)))
            self.assertEqual(pts[day], 10.0)
            self.assertIn(last, pts)
            self.assertAlmostEqual(dict(S.gdelt_series("iran", ("13",), share=True))[day], 100.0)   # 10 of 100 events = 100 per 1,000
        finally:
            store.ROOT = old

    def test_ioda_parse_daily_means(self):
        p = {"data": [[{"from": 1759708800, "step": 3600, "values": [10, 20]}]]}
        got = S.parse_ioda(p)
        self.assertEqual(list(got.values())[0], 15.0)

    def test_adsb_classes(self):
        p = {"ac": [{"t": "K35R", "lat": 30, "lon": 50}, {"t": "F16", "lat": 30, "lon": 50}, {"t": "C17", "lat": 30, "lon": 50},
                    {"t": "E3TF", "lat": 30, "lon": 50}, {"t": "F16", "lat": 80, "lon": 0}]}
        c = S.adsb_classes(p, (24, 40, 44, 64))
        self.assertEqual((c["mil"], c["tanker"], c["fighter"], c["lift"], c["isr"]), (4, 1, 1, 2, 1))

    def test_retired_nga_series_are_gone_and_the_sea_tell_reads_navwarn(self):
        import tells
        ids = {s["id"] for s in catalog.SERIES}
        self.assertFalse(any(i.startswith("nga_") for i in ids))
        self.assertIn("navwarn_iran", ids)
        sea = next(t for t in tells.TELLS if t["id"] == "sea")
        self.assertIn("navwarn_{t}", sea["series"])

    def test_fireref_osm_jobs_cover_every_fire_box(self):
        """fireref.yml runs one OpenStreetMap job per FIRMS box; a box missing from the matrix would never refresh its sites."""
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".github", "workflows", "fireref.yml")) as f:
            wf = f.read()
        boxes = re.search(r"box: \[([^\]]+)\]", wf).group(1)
        self.assertEqual({b.strip() for b in boxes.split(",")}, set(C.FIRMS_BOX))


class TestStore(unittest.TestCase):
    def test_append_and_daily_mean(self):
        store.append("t1", 2, "2026-10-01T00:00")
        store.append("t1", 4, "2026-10-01T12:00")
        store.append("t1", 9, "2026-10-02T00:00")
        self.assertEqual(store.daily("t1"), [("2026-10-01", 3.0), ("2026-10-02", 9.0)])


class TestScoring(unittest.TestCase):
    def test_catalogue_is_wellformed(self):
        ids = [s["id"] for s in catalog.SERIES]
        self.assertEqual(len(ids), len(set(ids)))
        for s in catalog.SERIES:
            self.assertIn(s["domain"], C.DOMAINS)
            self.assertIn(s["theatre"], C.THEATRES)
            self.assertIn(s["kind"], ("monthly", "daily"))

    def test_calm_is_mostly_normal(self):
        lv = [v["level"] for v in run.evaluate(demo.scenario("calm"))["theatres"].values()]
        self.assertGreaterEqual(lv.count("Normal"), 10)      # thresholds are 90/95/99th calm percentiles: a stray Watch is by design

    def test_buildup_is_critical_with_both_basis(self):
        v = run.evaluate(demo.scenario("buildup"))["theatres"]["ukraine"]
        self.assertEqual(v["level"], "Critical")
        self.assertEqual(v["basis"], "leading and lagging")

    def test_down_direction_flags_falls(self):
        self.assertEqual(scoring.directed(-4.0, "down"), 4.0)
        self.assertEqual(scoring.directed(-4.0, "up"), -4.0)
        self.assertEqual(scoring.directed(-4.0, "both"), 4.0)

    def test_fails_closed(self):
        res = run.evaluate([{"id": "x", "domain": "logistics", "theatre": "ukraine", "lag": True, "direction": "up",
                             "kind": "daily", "points": [], "score": None, "status": "error", "error": "boom"}])
        self.assertEqual(res["theatres"]["ukraine"]["level"], "insufficient data")

    def test_missing_key_is_reported_not_hidden(self):
        os.environ.pop("CENSUS_API_KEY", None)
        got = run.collect({"us_pickups_to_ukraine"})
        self.assertEqual(got[0]["status"], "awaiting_key")



class TestOsint(unittest.TestCase):
    def test_aircraft_owner_and_class(self):
        import osint
        a = osint.aircraft({"hex": "ae1234", "flight": "REACH402 ", "t": "C17", "lat": 36.0, "lon": 36.0, "alt_baro": 31000, "gs": 440, "track": 120, "squawk": "1200"})
        self.assertEqual(a["ct"], "United States")
        self.assertIn("Air Mobility", a["o"])
        self.assertEqual(a["cls"], "lift")
        self.assertIn("C-17", a["d"])
        self.assertEqual(a["th"], osint.theatre_at(36.0, 36.0))
        self.assertFalse(a["em"])

    def test_squawk_parse(self):
        import osint
        out = osint.parse_squawks({"ac": [{"hex": "43c123", "flight": "RRR1", "t": "E3TF", "lat": 50, "lon": 10, "alt_baro": 20000},
                                          {"hex": "x", "lat": 1, "lon": 1, "alt_baro": "ground"}]}, "7700")
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["mean"], "General emergency")
        self.assertEqual(out[0]["ct"], "United Kingdom")

    def test_heading_toward(self):
        import osint
        self.assertIn("AB, Germany", osint.heading_toward(52.0, 7.6, 180))
        self.assertEqual(osint.heading_toward(52.0, 7.6, None), "")

    def test_usni_regions_and_ships(self):
        import osint
        xml = ("<item><content:encoded><![CDATA[<p>The fleet as of Oct. 5, 2026.</p><p>In the Arabian Sea, USS George Washington (CVN-73) is operating in support "
               "of U.S. operations. USS Spruance (DDG-111) is also here.</p><p>In the Eastern Mediterranean, USS Carney (DDG-64) is conducting patrols.</p>]]></content:encoded></item>")
        out = osint.parse_usni(xml, "http://u", "Mon, 05 Oct")
        names = [s["n"] for s in out]
        self.assertIn("USS George Washington (CVN-73)", names)
        self.assertEqual([s for s in out if "George" in s["n"]][0]["k"], "carrier")
        self.assertEqual([s for s in out if "Carney" in s["n"]][0]["loc"], "Eastern Mediterranean")

    def test_incident_news(self):
        import osint, datetime as dt
        xml = ("<rss><item><title>Crude oil tanker struck by unknown projectile off Oman, UKMTO says - Reuters</title><link>http://x</link>"
               "<pubDate>Fri, 02 Oct 2026 23:31:28 GMT</pubDate><source url=\"http://r\">Reuters</source></item>"
               "<item><title>Stocks rally</title><link>http://y</link><pubDate>Fri, 02 Oct 2026 23:31:28 GMT</pubDate></item></rss>")
        out = osint.parse_incident_news(xml, today=dt.date(2026, 10, 5))
        self.assertEqual(len(out), 0)   # no place keyword in the Oman headline
        xml2 = xml.replace("off Oman", "in the Gulf of Oman")
        out = osint.parse_incident_news(xml2, today=dt.date(2026, 10, 5))
        self.assertEqual(len(out), 1)
        self.assertTrue(out[0]["uk"])
        self.assertEqual(out[0]["loc"], "Gulf of Oman")

    def test_ukmto_official(self):
        import osint, datetime as dt
        rows = [{"incidentNumber": 78, "utcDateOfIncident": "2026-10-01T11:22:00Z", "incidentTypeName": "Suspicious Activity", "locationLatitude": 12.6,
                 "locationLongitude": 48.2, "place": "Gulf of Aden", "vesselName": "..", "vesselType": "Tanker ", "otherDetails": "UKMTO WARNING 078-26\r\nUKMTO has received a report of an incident 85NM south of Balhaf.",
                 "crewHeld": 0, "vesselUnderPirateControl": False},
                {"incidentNumber": 1, "utcDateOfIncident": "2024-01-01T00:00:00Z", "locationLatitude": 1, "locationLongitude": 1}]
        out = osint.parse_ukmto(rows, today=dt.date(2026, 10, 5))
        self.assertEqual(len(out), 1)
        self.assertIn("Suspicious Activity", out[0]["t"])
        self.assertTrue(out[0]["tx"].startswith("UKMTO has received"))
        for kind, name, says in (("Tanker", "tkr", "Attack, Tanker near Gulf of Oman"), ("Cargo", "cargo", "Attack, Cargo near Gulf of Oman"),
                                 ("Tanker", "Sea Star", "Attack, Tanker Sea Star near Gulf of Oman")):
            row = {"incidentNumber": 261, "utcDateOfIncident": "2026-10-01T11:22:00Z", "incidentTypeName": "Attack", "locationLatitude": 25.1,
                   "locationLongitude": 57.2, "place": "Gulf of Oman", "vesselName": name, "vesselType": kind}
            self.assertEqual(osint.parse_ukmto([row], today=dt.date(2026, 10, 5))[0]["t"], "UKMTO 261: " + says)

    def test_market_history(self):
        h = extras.parse_poly_history({"history": [{"t": 1762387203 + i * 21600, "p": 0.1 + i / 1000} for i in range(300)]})
        self.assertEqual(len(h), 90)
        self.assertEqual(h[0][1], 0.1)
        k = extras.parse_kalshi_history({"candlesticks": [{"end_period_ts": 1759032000, "price": {"close_dollars": "0.0800"}}]})
        self.assertEqual(k[0][1], 0.08)

    def test_firms_parse(self):
        import osint
        t = "latitude,longitude,bright_ti4,acq_date,confidence,frp\n48.1,37.2,340,2026-10-05,n,12.5\n48.2,37.3,330,2026-10-05,l,3\n"
        out = osint.parse_firms(t)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["frp"], 12.5)
        self.assertEqual(out[0]["ts"], "")   # no acq_time column: no pass time
        t = "latitude,longitude,acq_date,acq_time,confidence,frp\n48.1,37.2,2026-10-05,912,n,12.5\n"
        self.assertEqual(osint.parse_firms(t)[0]["ts"], "2026-10-05T09:12Z")

    def test_firms_low_confidence_counted_like_the_archive(self):
        import osint
        t = "latitude,longitude,acq_date,confidence,frp\n48.1,37.2,2026-10-05,n,12.5\n48.2,37.3,2026-10-05,l,3\n"
        self.assertEqual(len(osint.parse_firms(t)), 1)
        self.assertEqual(len(osint.parse_firms(t, keep_low=True)), 2)

    def test_ukmto_series_only_where_the_feed_covers_the_whole_window(self):
        import osint
        rows = [{"utcDateOfIncident": d, "locationLatitude": 26.5, "locationLongitude": 56.2, "incidentNumber": n}
                for n, d in enumerate(("2026-07-01", "2026-08-10", "2026-08-12"))]
        d, old = tempfile.mkdtemp(), store.ROOT
        store.ROOT = d
        try:
            osint._UK["all"] = rows
            out = dict(osint.ukmto_series("iran", today=dt.date(2026, 8, 20)))
            self.assertEqual(min(out), "2026-07-31")                 # a month after the oldest incident
            self.assertEqual(out["2026-07-31"], 1.0)                  # 07-01 is still inside the 30 days
            self.assertEqual(out["2026-08-01"], 0.0)
            self.assertEqual(out["2026-08-20"], 2.0)
            osint._UK["all"] = rows[1:]                               # the feed drops the oldest incident; the archive keeps it
            out = dict(osint.ukmto_series("iran", today=dt.date(2026, 8, 20)))
            self.assertEqual((min(out), out["2026-07-31"]), ("2026-07-31", 1.0))
        finally:
            store.ROOT = old
            osint._UK.clear()

    def test_tzeva_counts_hostile_waves_inside_covered_windows(self):
        import osint
        day = lambda d, h=12: int(dt.datetime(2026, 10, d, h, tzinfo=dt.timezone.utc).timestamp())
        groups = [{"id": 3, "alerts": [{"time": day(9), "cities": ["A", "B"], "threat": 0, "isDrill": False}, {"time": day(9, 13), "cities": ["B", "C"], "threat": 5, "isDrill": False}]},
                  {"id": 2, "alerts": [{"time": day(5), "cities": ["A"], "threat": 3, "isDrill": False}]},     # earthquake: not an attack
                  {"id": 1, "alerts": [{"time": day(2), "cities": ["A"], "threat": 0, "isDrill": True}]},      # drill
                  {"id": 0, "alerts": [{"time": day(1), "cities": ["D"], "threat": 0, "isDrill": False}]}]
        rows = osint.parse_tzeva(groups)
        self.assertEqual([r[0] for r in rows], ["3", "0"])
        self.assertEqual(rows[0][2:], ["0|5", "3"])
        d, old, oldb = tempfile.mkdtemp(), store.ROOT, store.BACKFILL
        store.ROOT = store.BACKFILL = d
        try:
            osint._TZ["all"] = groups
            out = dict(osint.tzeva_series(today=dt.date(2026, 10, 10)))
            self.assertEqual(min(out), "2026-10-08")                  # a full week after the oldest wave
            self.assertEqual((out["2026-10-08"], out["2026-10-09"]), (0.0, 1.0))
            osint._TZ["all"] = groups[:1]                              # the feed drops old waves; the archive keeps them
            self.assertEqual(min(dict(osint.tzeva_series(today=dt.date(2026, 10, 10)))), "2026-10-08")
            with open(os.path.join(d, "tzeva_israel.csv"), "w") as f:      # the Home Front Command mirror fills the days before
                f.write("2026-10-07,4\n2026-10-08,9\n")
            out = osint.tzeva_series(today=dt.date(2026, 10, 10))
            self.assertEqual(out[:2], [("2026-10-07", 4.0), ("2026-10-08", 0.0)])
        finally:
            store.ROOT, store.BACKFILL = old, oldb
            osint._TZ.clear()

    def test_crisiswatch_from_rss(self):
        import osint
        body = ('&lt;h4&gt;Conflict Risk Alerts&lt;/h4&gt; &lt;p&gt; &lt;a data-entry-target="iran"&gt;Iran&lt;/a&gt; &lt;a data-entry-target="saudi-arabia"&gt;Saudi Arabia&lt;/a&gt; &lt;/p&gt;'
                '&lt;h4&gt;Deteriorated Situations&lt;/h4&gt; &lt;p&gt; &lt;a data-entry-target="yemen"&gt;Yemen&lt;/a&gt; &lt;/p&gt;')
        rss = (f"<rss><item><title>September Trends and October Alerts 2026</title><description>{body}</description></item>"
               "<item><title>Inside Sudan's War</title><description>&lt;h4&gt;Conflict Risk Alerts&lt;/h4&gt;&lt;p&gt;&lt;a data-entry-target=\"sudan\"&gt;&lt;/p&gt;</description></item></rss>")
        rows = osint.parse_crisiswatch(rss)
        self.assertEqual(rows, [("2026-10-01", "alert", "iran"), ("2026-10-01", "alert", "saudi-arabia"), ("2026-10-01", "deteriorated", "yemen")])
        d, old = tempfile.mkdtemp(), store.ROOT
        store.ROOT = d
        try:
            osint._CW["rows"] = osint.crisiswatch_archive(rows)
            self.assertEqual(osint.crisiswatch_series("yemen"), [("2026-10-01", 3.0)])   # Saudi alert plus Yemen deteriorated
            self.assertEqual(osint.crisiswatch_series("iran"), [("2026-10-01", 2.0)])
            self.assertEqual(osint.crisiswatch_series("korea"), [("2026-10-01", 0.0)])
        finally:
            store.ROOT = old
            osint._CW.clear()

    def test_jcg_warning_texts(self):
        page = ("<html><body><pre>NAVAREA XI NO.26-0454 発表日時：2026年10月10日 03時 TSUNAMI INFORMATION. PACIFIC OCEAN. EARTHQUAKE IN 07-30.0N 080-48.0W."
                "</pre><pre>NO.26-0430 発表日時：2026年09月28日 11時 KOREA, EAST COAST. GUNNERY EXERCISES 0000Z TO 0900Z DAILY 01 TO 31 OCT "
                "IN AREA BOUNDED BY 37-40.0N 129-10.0E, 37-40.0N 129-40.0E.</pre></body></html>")
        out = extras.parse_jcg_texts("NAVAREA11", page)
        self.assertEqual(len(out), 1)                     # the tsunami notice is not a hazard warning
        self.assertEqual((out[0]["id"], out[0]["issued"], out[0]["lat"]), ("NAVAREA11-0430/26", "2026-09-28", 37.67))
        jp = (" 日本航行警報 番号：26-3998 発表日時：2026年10月10日 20時 恵山岬東南東、 射撃、１０月１５日（予備１６日）０８００−２４００、 "
              "４１−４３．０Ｎ １４１−２９．４Ｅを中心とする半径５海里の円内。 番号：26-3996 発表日時：2026年10月10日 03時 津波情報、 太平洋、０７．５Ｎ ０８０．８Ｗ。"
              " 番号：26-3993 発表日時：2026年10月09日 20時 ★ 朝鮮半島南岸、済州島北西、 射撃、３４−２０−３０Ｎ １２４−３０−００Ｅ で囲まれる海面。")
        out = extras.parse_jcg_texts("JAPANNW", jp)
        self.assertEqual([(o["id"], o["issued"], o["lat"], o["lon"]) for o in out],
                         [("JAPANNW-3998/26", "2026-10-10", 41.72, 141.49), ("JAPANNW-3993/26", "2026-10-09", 34.34, 124.5)])

    def test_msa_military_warnings_by_bureau(self):
        items = [{"articleId": "a", "articleTitle": "军事训练—琼航警196/26", "articlePublishTime": "2026-10-10 17:40"},
                 {"articleId": "b", "articleTitle": "MILITARY EXERCISES—HN188/26", "articlePublishTime": "2026-10-10 17:40"},
                 {"articleId": "c", "articleTitle": "军事活动-渤海—鲁航警883/26", "articlePublishTime": "2026-10-09 17:37"},
                 {"articleId": "d", "articleTitle": "拖带作业—粤航警726/26", "articlePublishTime": "2026-10-10 17:49"},
                 {"articleId": "e", "articleTitle": "实弹射击—闽航警0512/26", "articlePublishTime": "2026-09-01 08:00"}]
        items += [{"articleId": "f", "articleTitle": "渤海北部军事演习", "articlePublishTime": "2026-10-10 08:00"},
                  {"articleId": "g", "articleTitle": "军事训练取消--桂航警58/23", "articlePublishTime": "2026-10-10 08:00"},
                  {"articleId": "h", "articleTitle": "东海实弹射击  浙航警659/22", "articlePublishTime": "2026-09-02 08:00"}]
        rows = extras.parse_msa(items)
        self.assertEqual([r[:3] for r in rows], [["a", "2026-10-10", "琼"], ["c", "2026-10-09", "鲁"], ["e", "2026-09-01", "闽"], ["f", "2026-10-10", ""], ["h", "2026-09-02", "浙"]])
        self.assertEqual([extras.msa_theatre(r[3]) for r in rows], ["scs", "korea", "taiwan", "korea", "taiwan"])
        rows = rows[:3]
        out = dict(extras.msa_counts(rows, "taiwan", dt.date(2026, 9, 1), dt.date(2026, 10, 1)))
        self.assertEqual((out["2026-09-01"], out["2026-09-30"], out["2026-10-01"]), (1.0, 1.0, 0.0))
        self.assertEqual(extras.msa_counts(rows, "korea", dt.date(2026, 10, 10), dt.date(2026, 10, 10)), [("2026-10-10", 1.0)])

    def test_gacc_by_country(self):
        row = lambda n, *v: "<tr><td class='x'>" + n + "</td>" + "".join(f"<td align='right'>{x}&nbsp;</td>" for x in v) + "</tr>"
        page = ("<table>" + row("Moldova", "68,514", "512,673", "47,256", "420,060", "21,257", "92,614", "51.9", "68.7", "4.6")
                + row("Russia", "25,603,151", "185,047,800", "11,851,101", "84,675,063", "13,752,050", "100,372,737", "28.4", "30.7", "26.5")
                + row("Democratic People's Republic of Korea", "237,878", "1,973,931", "182,853", "1,550,580", "55,025", "423,352", "20.0", "13.4", "52.1") + "</table>")
        out = extras.parse_gacc_country(page)
        self.assertEqual(out, {"russia": 11851.101, "dprk": 182.853})
        bulletin = ("<option value=\"2026\">2026</option><tr><td>(2) Imports and Exports by Country (Region) of Origin/Destination</td><td>"
                    "<a href=http://english.customs.gov.cn/Statics/a.html> Jan.</a><a href=http://english.customs.gov.cn/Statics/b.html> Feb.</a><span>Mar.</span></td></tr>")
        self.assertEqual(extras.gacc_month_links(bulletin), [("2026-01-01", "http://english.customs.gov.cn/Statics/a.html"), ("2026-02-01", "http://english.customs.gov.cn/Statics/b.html")])

    def test_ua_air_alerts_whole_regions_only(self):
        import osint
        p = {"alerts": [{"id": 1, "location_uid": "31", "started_at": "2026-10-09T23:10:00.000Z", "alert_type": "air_raid"},
                        {"id": 2, "location_uid": "1293", "started_at": "2026-10-09T23:12:00.000Z", "alert_type": "air_raid"},   # a district inside it
                        {"id": 3, "location_uid": "31", "started_at": None, "alert_type": "air_raid"}]}
        self.assertEqual(osint.parse_ua_alerts(p, 31), [["1", "2026-10-09T23:10", "31", "air_raid"]])

    def test_oref_mirror_waves(self):
        import osint
        text = ("data,date,time,alertDate,category,category_desc,matrix_id,rid\n"
                "A,24.07.2014,17:05:26,2014-07-24T17:05:00,1,ירי רקטות וטילים,1,1\n"
                "B,24.07.2014,17:09:00,2014-07-24T17:09:00,1,ירי רקטות וטילים,1,2\n"
                "B,24.07.2014,17:12:00,2014-07-24T17:12:00,13,האירוע הסתיים,10,3\n"
                "C,24.07.2014,19:00:00,2014-07-24T19:00:00,2,חדירת כלי טיס עוין,2,4\n"
                "C,25.07.2014,10:00:00,2014-07-25T10:00:00,3,רעידת אדמה,3,5\n")
        t = osint.parse_oref_csv(text)
        self.assertEqual(len(t), 3)
        self.assertEqual(t[0].strftime("%H:%M"), "14:05")                  # Israel summer time is UTC+3
        w = osint.alert_waves(t)
        self.assertEqual(len(w), 2)                                         # 17:05 and 17:09 are one wave
        self.assertEqual(osint.weekly_waves(w, dt.date(2014, 7, 24), dt.date(2014, 7, 31))[-2:], [("2014-07-30", 2.0), ("2014-07-31", 0.0)])

    def test_bsky_rate_per_theatre(self):
        import osint
        n, hits = osint.bsky_tally([("Missiles hit Kharkiv, Ukraine says", ["en"]), ("Ukraine is lovely in spring", ["en"]),
                                    ("Iran war talk", ["fa"]), ("Israeli strikes in Lebanon", ["en", "ar"]), ("no langs", None)])
        self.assertEqual((n, hits), (3, {"ukraine": 1, "israel": 1, "lebanon": 1}))   # a post counts for every theatre it names
        osint._BS["rows"] = [["2026-10-09T00:00", "8000", "ukraine:4 iran:1"], ["2026-10-09T00:30", "4000", "ukraine:2"], ["2026-10-10T00:00", "500", "ukraine:5"]]
        try:
            self.assertEqual(osint.bsky_series("ukraine"), [("2026-10-09", 5.0)])   # 6 per 12,000; the thin day is left out
            self.assertEqual(osint.bsky_series("iran"), [("2026-10-09", 1e4 / 12000)])
        finally:
            osint._BS.clear()

    def test_seed_uses_archive_only_before_the_live_series_starts(self):
        d = tempfile.mkdtemp()
        with open(os.path.join(d, "demo_series.csv"), "w") as f:
            f.write("2026-01-01,1\n2026-01-02,2\n2026-01-03,3\n")
        old, store.BACKFILL = store.BACKFILL, d
        try:
            self.assertEqual(store.seed("demo_series", [("2026-01-03", 9.0), ("2026-01-04", 8.0)]),
                             [("2026-01-01", 1.0), ("2026-01-02", 2.0), ("2026-01-03", 9.0), ("2026-01-04", 8.0)])
            self.assertEqual(store.seed("no_such_series", [("2026-01-03", 9.0)]), [("2026-01-03", 9.0)])
        finally:
            store.BACKFILL = old

    def test_daily_series_need_matches_the_scorer(self):
        pts = [(str(dt.date(2026, 1, 1) + dt.timedelta(days=i)), float(i % 5)) for i in range(stats.MIN_DAILY)]
        self.assertIsNotNone(stats.score_series(pts, "daily"))
        self.assertIsNone(stats.score_series(pts[:-1], "daily"))

    def test_firms_routine_sources_burn_on_several_days(self):
        import osint
        flare = [{"lat": 30.0 + 0.001 * i, "lon": 48.0, "date": f"2026-10-0{i + 1}", "frp": 9} for i in range(3)]
        new = [{"lat": 31.5, "lon": 47.0, "date": "2026-10-07", "frp": 40}, {"lat": 31.5, "lon": 47.0, "date": "2026-10-07", "frp": 30}]
        out = osint.mark_routine(flare + new)
        self.assertEqual([p["routine"] for p in out], [True, True, True, False, False])

    def test_the_fires_map_layer_stops_at_its_budget_and_keeps_the_boxes_it_did_not_finish_out_of_the_daily_counts(self):
        """On 17 and 18 December 2026 FIRMS answered slowly and the map layer's 42 calls, which had no limit, pushed three builds
        past their 55 minutes: no page was published. No call starts past budget_s, each call's timeout is cut to what is left,
        and a box cut short is reported and keeps its old daily counts."""
        import osint
        import firecls
        clock, calls = [0.0], []

        def get(url, raw=False, retries=3, wait=6, timeout=None, **k):
            calls.append((retries, timeout))
            clock[0] += 100
            return ""
        old = osint.S.get
        osint.S.get = get
        try:
            short = []
            self.assertEqual(osint.fetch_fires_by_box("k", {"a": (0, 1, 0, 1), "b": (2, 3, 2, 3)}, budget_s=250, left_out=short,
                                                      clock=lambda: clock[0]), [])
            self.assertEqual((calls, short), ([(2, 60), (1, 60), (1, 50)], ["a", "b"]))
            calls[:], clock[0] = [], 0.0
            osint.fetch_fires_by_box("k", {"a": (0, 1, 0, 1), "b": (2, 3, 2, 3)}, clock=lambda: clock[0])
            self.assertEqual(calls, [(2, None)] * 8)         # no budget: every call (2 boxes, 2 satellites, 2 windows)
        finally:
            osint.S.get = old
        saved = (osint.fetch_fires, firecls.save_anoms, firecls.save_daily)
        daily, errors, budget = [], [], []

        def fetch(key, boxes, budget_s=None, left_out=None, failed=None, read=None):
            left_out.append("iran")
            failed.append("NOAA21 2026-12-22: HTTP Error 503")
            read.update({("2026-12-21", "NOAA20"), ("2026-12-21", "NOAA21")})
            return [{"box": "iraq", "n": 1}, {"box": "iran", "n": 2}]
        days_read = []
        osint.fetch_fires, firecls.save_anoms = fetch, lambda pts: None
        firecls.save_daily = lambda pts, read=None: (daily.extend(pts), days_read.append(read))
        try:
            pts = extras.fires_layer("k", errors, budget)
            self.assertEqual(extras.fires_layer(None, errors, budget), [])
        finally:
            osint.fetch_fires, firecls.save_anoms, firecls.save_daily = saved
        self.assertEqual((len(pts), daily, days_read), (2, [{"box": "iraq", "n": 1}], [{"2026-12-21"}]))   # NOAA-20's days only
        self.assertEqual(errors, ["fires: FIRMS slow, iran not finished in 6 minutes", "fires: FIRMS failed for NOAA21 2026-12-22: HTTP Error 503"])
        self.assertEqual(budget, [("fires layer 6 min", "firms.modaps.eosdis.nasa.gov", 360, "iran")])

    FIRMS_CSV = ("latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight\n"
                 "0.5,0.5,330.1,0.4,0.4,{d},{t},N20,VIIRS,n,2.0NRT,290.1,12.5,N\n"         # in box a
                 "0.6,0.6,320.0,0.4,0.4,{d},0130,N20,VIIRS,l,2.0NRT,288.0,3.5,N\n"         # low confidence: left out
                 "40.0,40.0,320.0,0.4,0.4,{d},0130,N20,VIIRS,h,2.0NRT,288.0,3.5,N\n")      # in no box

    def test_the_fires_map_layer_reads_the_lake_and_asks_firms_only_for_the_newest_days_of_the_whole_world(self):
        """22 Dec 2026: the layer asked FIRMS 28 times a build, one theatre box at a time, and ran past its 6 minutes on slow
        nights. Now every day before yesterday comes from the lake's world files, and today (and yesterday until the lake has
        it) from one whole-world call per satellite and day, cut by the boxes here."""
        import osint
        today, boxes = dt.date(2026, 12, 22), {"a": (0, 1, 0, 1), "b": (2, 3, 2, 3)}
        lake = {(f"2026-12-{d}", "NOAA20"): [{"lat": 2.5, "lon": 2.5, "date": f"2026-12-{d}", "ts": f"2026-12-{d}T01:00Z", "frp": 5.0,
                                              "daynight": "N", "bright_ti4": 330.0, "sat": "NOAA20"}] for d in range(16, 22)}
        lake[("2026-12-14", "NOAA20")] = lake[("2026-12-16", "NOAA20")]       # outside the 7 days: left out
        calls = []

        def get(url, raw=False, retries=3, wait=6, timeout=None, **k):
            calls.append(url)
            if "NOAA21_NRT/world/1/2026-12-21" in url:
                raise RuntimeError("HTTP Error 503: busy @ " + url)
            return self.FIRMS_CSV.format(d=url[-10:], t="0042" if "NOAA20" in url else "0135")
        old = osint.S.get
        osint.S.get = get
        try:
            failed, read = [], set()
            pts = osint.fetch_fires("SECRETKEY9", boxes, today=today, failed=failed, read=read, lake=lake)
            self.assertEqual([u.split("/csv/")[1] for u in calls],
                             ["SECRETKEY9/VIIRS_NOAA20_NRT/world/1/2026-12-22", "SECRETKEY9/VIIRS_NOAA21_NRT/world/1/2026-12-22",
                              "SECRETKEY9/VIIRS_NOAA21_NRT/world/1/2026-12-21"])      # NOAA-20's yesterday is in the lake
            self.assertEqual(sorted((p["box"], p["date"], p["sat"]) for p in pts),
                             sorted([("a", "2026-12-22", "NOAA20"), ("a", "2026-12-22", "NOAA21")]
                                    + [("b", f"2026-12-{d}", "NOAA20") for d in range(16, 22)]))
            self.assertEqual(read, {(f"2026-12-{d}", "NOAA20") for d in range(16, 23)} | {("2026-12-22", "NOAA21")})
            self.assertEqual(len(failed), 1)
            self.assertIn("NOAA21 2026-12-21: HTTP Error 503", failed[0])
            self.assertNotIn("SECRETKEY9", failed[0])
            clock, short, calls[:] = [0.0], [], []

            def slow(url, **k):
                clock[0] += 400
                return get(url, **k)
            osint.S.get = slow
            osint.fetch_fires("k", boxes, today=today, budget_s=360, left_out=short, lake=lake, clock=lambda: clock[0])
            self.assertEqual((len(calls), short), (1, ["a", "b"]))   # past the budget: no new call, every box misses a day
        finally:
            osint.S.get = old

    def test_the_lake_fire_points_are_cut_by_the_boxes_and_a_broken_file_is_not_a_day(self):
        import csv
        import gzip
        import hashlib
        import json as J
        import osint
        files = {}

        def put(asset, day, pts, source="firms_n20"):
            body = J.dumps({"day": day, "source": "VIIRS_NOAA20_NRT", "point_fields": ["lat", "lon", "hhmm", "frp", "daynight", "bright_ti4"],
                            "points": pts}).encode()
            files[asset] = gzip.compress(body)
            return [f"{day}T12:20:00Z", source, f"lake-{source}-2026-12", asset, len(pts), len(body), 0, hashlib.sha256(body).hexdigest()]
        whole = [[0.5, 0.5, "0042", 12.5, "N", 330.1]] + [[40.0, 40.0, "0130", 3.5, "D", 300.0]] * 1500
        rows = [put("a.json.gz", "2026-12-20", whole), put("b.json.gz", "2026-12-21", whole[:10]),
                put("c.json.gz", "2026-12-10", whole)]
        d = tempfile.mkdtemp()
        p = os.path.join(d, "manifest-2026.csv")
        with open(p, "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["stored_at", "source", "release", "asset", "rows", "json_bytes", "gz_bytes", "sha256"])
            w.writerows(rows)
        got = osint.lake_fire_points(dt.date(2026, 12, 22), 6, {"a": (0, 1, 0, 1)}, manifests=[p], repo="x/y",
                                     get=lambda u: files[u.rsplit("/", 1)[1]])
        self.assertEqual(list(got), [("2026-12-20", "NOAA20")])      # 21 Dec too small to be a day, 10 Dec too old
        self.assertEqual(got[("2026-12-20", "NOAA20")], [{"lat": 0.5, "lon": 0.5, "date": "2026-12-20", "ts": "2026-12-20T00:42Z",
                                                          "frp": 12.5, "daynight": "N", "bright_ti4": 330.1, "sat": "NOAA20"}])

    def test_digitraffic_military(self):
        import osint
        loc = {"features": [{"mmsi": 230111000, "geometry": {"coordinates": [25.0, 59.9]}, "properties": {"sog": 10}},
                            {"mmsi": 230222000, "geometry": {"coordinates": [25.1, 59.9]}, "properties": {"sog": 0}}]}
        ves = [{"mmsi": 230111000, "name": "PATROL", "shipType": 35, "destination": ""}, {"mmsi": 230222000, "name": "CARGO", "shipType": 70}]
        ships, total = osint.parse_digitraffic(loc, ves, (50, 70, 10, 40))
        self.assertEqual(total, 2)
        self.assertEqual([s["n"] for s in ships], ["PATROL"])

    def test_ais_messages(self):
        import osint
        m = [{"MetaData": {"MMSI": 1, "ShipName": "X ", "latitude": 1.0, "longitude": 2.0}, "Message": {"PositionReport": {"Sog": 7}}},
             {"MetaData": {"MMSI": 1}, "Message": {"ShipStaticData": {"Type": 35, "Destination": "ABC ", "Name": "NAVYSHIP"}}}]
        s = osint.parse_ais_messages(m)["1"]
        self.assertEqual((s["type"], s["spd"], s["dest"], s["n"]), (35, 7, "ABC", "NAVYSHIP"))

    def test_ws_frame_roundtrip(self):
        import osint
        f = osint.ws_read(bytes([0x81, 0x03]) + b"abc")
        self.assertEqual(f[:2], (1, b"abc"))
        self.assertEqual(f[2], b"")

    def test_war_filter(self):
        self.assertTrue(extras.is_war("Will the US strike Iran by December?"))
        self.assertFalse(extras.is_war("Will the Lakers win the NBA title?"))
        self.assertFalse(extras.is_war("Bitcoin above 100k attack on resistance?"))

class TestGfw(unittest.TestCase):
    def test_parse_presence_sums_hours_per_day(self):
        pl = {"entries": [{"public-global-presence:v4.0": [
            {"date": "2026-09-30", "flag": "IRN", "hours": 1, "lat": 26.7, "lon": 55.7},
            {"date": "2026-09-30", "flag": "PAN", "hours": 13, "lat": 25, "lon": 56.6},
            {"date": "2026-09-29", "flag": "MHL", "hours": 1.5, "lat": 23.1, "lon": 59.7}]}]}
        self.assertEqual(S.parse_gfw_presence(pl), [("2026-09-29", 1.5), ("2026-09-30", 14.0)])


class TestRegions(unittest.TestCase):
    def test_every_theatre_in_one_region(self):
        kids = [k for _, _, ks in C.REGIONS for k in ks]
        self.assertEqual(sorted(kids), sorted(t for t in C.THEATRES if t != "global"))

    def test_region_level_is_highest_child(self):
        import dashboard
        import engine
        th = {t: {"level": "Normal", "score": 10.0, "zc": 0.0, "theatre": t} for t in C.THEATRES}
        th["yemen"].update(level="Elevated", score=80.0)
        reg, gti = engine.rollup(th, C.REGIONS)
        r = {x["id"]: x for x in dashboard.regions_json(reg)}
        self.assertEqual(r["mideast"]["level"], "Elevated")
        self.assertEqual(gti["level"], "Elevated")
        self.assertEqual(r["eastasia_r"]["level"], "Normal")

    def test_spillover_theatres_exist_and_point_at_theatres(self):
        for t, wars in C.SPILLOVER.items():
            self.assertIn(t, C.THEATRES)
            self.assertTrue(wars and all(w in C.THEATRES and w not in C.SPILLOVER for w in wars))
        self.assertTrue(set(C.SUBTHEATRES) <= set(C.SPILLOVER))

    def test_theatre_configs_complete(self):
        for t in C.BOXES:
            self.assertIn(t, C.THEATRES)
            self.assertIn(t, C.GNEWS)
            self.assertIn(t, C.GDELT_CC)
            self.assertIn(t, C.CITIES)

    def test_gdelt_backfills_new_country(self):
        import store
        import tempfile
        old = store.ROOT
        store.ROOT = tempfile.mkdtemp()
        try:
            day = dt.date(2030, 1, 10)   # after the committed history, which is not re-fetched
            store.cache_rows_save("gdelt_events", [[day.isoformat(), "UP", "15", "3"]])
            calls = []
            orig = S.gdelt_day
            S.gdelt_day = lambda d, ccs: calls.append(d) or {}
            S._GDELT_DONE.clear()
            S.gdelt_update(days=3, max_days=3, today=day + dt.timedelta(days=2))
            self.assertIn(day, calls)   # day was cached for UP only, so it is re-read for the other countries
        finally:
            S.gdelt_day = orig
            store.ROOT = old


def _toy_model(active=True):
    theta = {"a0": -2.0, "delta": {}, "hist": [0.5, 0.0, 0.0], "w": {"brent": 2.0, "gdelt_threat": 1.0}}
    return {"version": "t", "fitted": "2026-01-01", "gamma": 1.0, "phi": 0.5, "bands": [0.05, 0.10, 0.25], "base": {t: 0.05 for t in model.TH},
            "pooled_base": 0.05, "p_any_clim": 0.4, "mm_share": {t: 0.3 for t in model.TH}, "theta": theta, "boot": [theta], "gates": {"pass": active},
            "active": active, "p_cap": 0.6}


class TestModel(unittest.TestCase):
    def test_shrink_pulls_toward_base_and_floors(self):
        self.assertAlmostEqual(model.shrink(0.5, 0.05, 1.0, 0.0), 0.5)
        self.assertAlmostEqual(model.shrink(0.5, 0.05, 0.0, 0.0), 0.05)    # gamma 0: the base rate
        self.assertAlmostEqual(model.shrink(0.001, 0.05, 1.0, 0.5), 0.025)  # floor at half the base rate

    def test_history_counts_only_earlier_events(self):
        ev = [("iran", dt.date(2026, 1, 1)), ("iran", dt.date(2026, 10, 1)), ("ukraine", dt.date(2026, 5, 1))]
        h = model.history(ev, "iran", dt.date(2026, 10, 1))   # the event on the day itself is not yet history
        self.assertEqual(h[:2], [1 / 3, 1 / 5])
        self.assertGreater(model.history(ev, "iran", dt.date(2026, 10, 2))[0], h[0])

    def test_evidence_is_one_sided_and_takes_the_strongest(self):
        def row(i, th, z, d="up"):
            return {"id": i, "theatre": th, "direction": d, "score": {"z": z}}
        ev = model.evidence([row("gdelt_threat_iran", "iran", 3.0), row("gdelt_threat_ukraine", "ukraine", 5.0), row("brent", "global", -4.0),
                             row("gold", "global", -4.0, "down")], "iran")
        self.assertEqual(ev, {"gdelt_threat": 3.0, "brent": 0.0, "gold": 4.0})

    def test_probability_rises_with_evidence_and_is_capped(self):
        m = _toy_model()
        quiet = model.predict(m, [], "iran", [], dt.date(2026, 10, 1))
        hot = model.predict(m, [{"id": "brent", "theatre": "global", "direction": "up", "score": {"z": 5.0}}], "iran", [], dt.date(2026, 10, 1))
        self.assertLess(quiet["p"], hot["p"])
        self.assertLessEqual(hot["p"], m["p_cap"])
        self.assertEqual(hot["contrib"][0][0], model.WORLD)      # global families are one line: the same for every theatre
        self.assertLessEqual(hot["lo"], hot["p"])
        self.assertGreaterEqual(hot["hi"], hot["p"])

    def test_active_model_sets_levels_inactive_only_shadows(self):
        for active in (True, False):
            res = run.evaluate(demo.scenario("calm"))
            before = {t: v["level"] for t, v in res["theatres"].items()}
            res = model.apply(res, events=[], today=dt.date(2026, 10, 1), m=_toy_model(active))
            self.assertEqual(res["model"]["active"], active)
            for t in model.TH:
                if active and t in C.SUBTHEATRES:      # the model passed, the sub-theatre has not: no chance shown, level unchanged
                    self.assertNotIn("p", res["theatres"][t])
                    self.assertEqual(res["theatres"][t]["level"], before[t])
                    continue
                self.assertIn("p", res["theatres"][t])
                if not active:
                    self.assertEqual(res["theatres"][t]["level"], before[t])
                else:
                    self.assertEqual(res["theatres"][t]["level"], res["model"]["theatres"][t]["level"])
                    self.assertEqual(res["theatres"][t]["level_composite"], before[t])
            self.assertIn("p_any", res["global"])

    def test_backfill_extends_the_history_file_by_missing_days(self):
        import backfill
        import gzip
        import shutil
        p = os.path.join(tempfile.mkdtemp(), "g.csv.gz")
        shutil.copy(S.GDELT_HISTORY, p)
        last = max(d for v in S.gdelt_history().values() for d in v)
        orig = S.gdelt_day
        S.gdelt_day = lambda d, ccs: {("IR", "all"): 10, ("IR", "13"): 2}
        try:
            n = backfill.gdelt(2, today=dt.date.fromisoformat(last) + dt.timedelta(days=5), path=p)
        finally:
            S.gdelt_day = orig
        self.assertEqual(n, 2)
        with gzip.open(p, "rt") as f:
            self.assertEqual(f.read().splitlines()[-1].split(",")[0], (dt.date.fromisoformat(last) + dt.timedelta(days=2)).isoformat())

    def test_gdelt_back_fill_of_added_countries_resumes_and_merges_once(self):
        import backfill
        import gzip
        d = tempfile.mkdtemp()
        hist = os.path.join(d, "h.csv.gz")
        with gzip.open(hist, "wt", newline="") as f:
            f.write("2024-01-01,IR,13,1\n2024-01-01,IR,all,9\n2024-01-02,IR,13,2\n2024-01-02,IR,all,8\n")
        calls = []

        def day(dd, ccs):
            calls.append((dd, tuple(sorted(ccs))))
            if dd == dt.date(2024, 1, 2):
                raise RuntimeError("not published")
            return {("IZ", "all"): 5, ("IZ", "18"): 1}

        n = backfill.gdelt_add(["IZ", "SA"], dt.date(2024, 1, 1), dt.date(2024, 1, 3), shard_dir=d, day_fn=day)
        self.assertEqual(n, 2)                                              # the unpublished day is skipped
        self.assertEqual(backfill.gdelt_add(["IZ", "SA"], dt.date(2024, 1, 1), dt.date(2024, 1, 3), shard_dir=d, day_fn=day), 0)
        self.assertEqual([c[0] for c in calls].count(dt.date(2024, 1, 1)), 1)   # a day in the shard is not read again
        self.assertEqual(backfill.gdelt_merge(path=hist, shard_dir=d), 10)  # 2024-01-01 only: 2 countries x 5 roots; 01-03 is past the file's end
        self.assertEqual(backfill.gdelt_merge(path=hist, shard_dir=d), 0)
        self.assertEqual(backfill.missing_codes(hist), sorted({c for v in C.GDELT_CC.values() for c in v} - {"IR", "IZ", "SA"}))
        with gzip.open(hist, "rt") as f:
            rows = [ln.split(",") for ln in f.read().splitlines()]
        self.assertIn(["2024-01-01", "IZ", "18", "1"], rows)
        self.assertIn(["2024-01-01", "SA", "all", "0"], rows)
        self.assertEqual(rows, sorted(rows, key=lambda r: (r[0], r[1], backfill.ROOT_ORDER[r[2]])))

    def test_a_feed_still_filling_is_collecting_not_failed(self):
        def pending():
            raise C.Pending("first refresh pending (test)")

        def broken():
            raise RuntimeError("HTTP 500")
        saved = list(catalog.SERIES)
        mk = lambda sid, fn: dict(id=sid, label=sid, domain="geospatial", theatre="iraq", kind="daily", lag=False, why="", fetch=fn,
                                  direction="up", needs=[], drop=0, url="", sub="", every=None, scored=True, scale=None)
        try:
            catalog.SERIES[:] = [mk("p", pending), mk("b", broken)]
            os.environ["KESTREL_NO_RETRY"] = "1"
            out = {r["id"]: r for r in run.collect()}
        finally:
            catalog.SERIES[:] = saved
            os.environ.pop("KESTREL_NO_RETRY", None)
        self.assertEqual(out["p"]["status"], "collecting")
        self.assertEqual(out["b"]["status"], "error")

    def test_a_source_that_is_down_is_not_fetched_for_every_series(self):
        calls = []

        def down():
            calls.append(1)
            raise RuntimeError("HTTP Error 503")
        saved = list(catalog.SERIES)
        mk = lambda sid, fn, url: dict(id=sid, label=sid, domain="geospatial", theatre="iraq", kind="daily", lag=False, why="", fetch=fn,
                                       direction="up", needs=[], drop=0, url=url, sub="", every=None, scored=True, scale=None)
        try:
            catalog.SERIES[:] = [mk(f"d{i}", down, "https://down.example/") for i in range(6)] + [mk("other", lambda: [("2026-11-01", 1.0)], "https://up.example/")]
            os.environ["KESTREL_NO_RETRY"] = "1"
            out = {r["id"]: r for r in run.collect()}
        finally:
            catalog.SERIES[:] = saved
            os.environ.pop("KESTREL_NO_RETRY", None)
        self.assertEqual(len(calls), run.DOWN_AFTER)                 # the rest of that source's series are not fetched
        self.assertEqual(out["d5"]["status"], "error")
        self.assertIn("not fetched", out["d5"]["error"])
        self.assertEqual(out["other"]["status"], "ok")               # another source is unaffected

    def test_a_series_that_hangs_is_cut_off_and_its_source_counted_down(self):
        """One IODA request hung the build from 09:16 UTC on 13 December 2026 until its 55 minutes ran out; nothing deployed."""
        import time

        def hang():
            while True:   # a retry loop that catches Exception must not swallow the limit
                try:
                    time.sleep(5)
                except Exception:
                    pass
        limit, t = run.SERIES_LIMIT_S, time.time()
        run.SERIES_LIMIT_S = 1
        try:
            out = self._collect([self._mk("h", hang, "https://stuck.example/"), self._mk("ok", lambda: [("2026-11-01", 1.0)], "https://up.example/")])
        finally:
            run.SERIES_LIMIT_S = limit
        self.assertLess(time.time() - t, 5)
        self.assertEqual((out["h"]["status"], out["h"]["error"]), ("error", "took longer than 1 s"))
        self.assertEqual(out["ok"]["status"], "ok")

    def test_a_slow_host_and_a_slow_first_pass_stop_being_fetched_but_keep_their_last_copy(self):
        """IODA answered, but took two to three minutes a series from 16:48 UTC on 13 December 2026, so it never failed and the
        build ran out of its 55 minutes for a day. A host past its budget, and every host once the first pass is past its own,
        goes to its last good copy without a retry; series that only read the repository still run."""
        import time
        import store
        clock = [0.0]
        mono, budget, first = time.monotonic, run.HOST_BUDGET_S, run.FIRST_BUDGET_S

        def slow(n):
            def f():
                clock[0] += n
                return [("2026-11-01", 1.0)]
            return f
        root, store.ROOT = store.ROOT, tempfile.mkdtemp()
        os.makedirs(os.path.join(store.ROOT, "cache"))
        store.cache_save("s3", [("2026-10-01", 2.0)])
        self._stamp("s3", 1)
        time.monotonic = lambda: clock[0]
        run.HOST_BUDGET_S, run.FIRST_BUDGET_S = 100, 1000
        try:
            out = self._collect([self._mk("s1", slow(60), "https://slow.example/a"), self._mk("s2", slow(60), "https://slow.example/b"),
                                 self._mk("s3", slow(60), "https://slow.example/c"), self._mk("f1", slow(1), "https://fast.example/"),
                                 self._mk("big", slow(900), "https://big.example/"), self._mk("f2", slow(1), "https://fast.example/"),
                                 self._mk("loc", slow(1), local=True)])
        finally:
            time.monotonic, run.HOST_BUDGET_S, run.FIRST_BUDGET_S, store.ROOT = mono, budget, first, root
        self.assertEqual([out[k]["status"] for k in ("s1", "s2", "f1", "big", "loc")], ["ok"] * 5)
        self.assertEqual((out["s3"]["status"], out["s3"]["stale"], out["s3"]["points"]), ("ok", "2026-10-01", [("2026-10-01", 2.0)]))
        self.assertEqual((out["f2"]["status"], out["f2"]["error"]), ("error", "not fetched: the first pass took over 16 minutes"))

    def test_the_budgets_a_build_runs_out_of_go_to_the_ledger(self):
        """The phase 4 gate counts days inside every budget (tools/phase4-gate.py), so the build writes each budget it ran out of
        to history/budget.csv: the host and the series it left unfetched, and the first pass."""
        import csv
        import time
        import store
        clock = [0.0]
        mono, budget, first = time.monotonic, run.HOST_BUDGET_S, run.FIRST_BUDGET_S

        def slow(n):
            def f():
                clock[0] += n
                return [("2026-11-01", 1.0)]
            return f
        root, store.ROOT = store.ROOT, tempfile.mkdtemp()
        os.makedirs(os.path.join(store.ROOT, "cache"))
        time.monotonic = lambda: clock[0]
        run.HOST_BUDGET_S, run.FIRST_BUDGET_S = 100, 1000
        try:
            self._collect([self._mk("s1", slow(60), "https://slow.example/a"), self._mk("s2", slow(60), "https://slow.example/b"),
                           self._mk("s3", slow(60), "https://slow.example/c"), self._mk("big", slow(900), "https://big.example/"),
                           self._mk("f2", slow(1), "https://fast.example/"), self._mk("loc", slow(1), local=True)])
            with open(os.path.join(store.ROOT, run.BUDGET_LOG), newline="") as f:
                rows = list(csv.reader(f))
        finally:
            time.monotonic, run.HOST_BUDGET_S, run.FIRST_BUDGET_S, store.ROOT = mono, budget, first, root
        self.assertEqual(rows[0], run.BUDGET_COLS)
        self.assertEqual([r[1:] for r in rows[1:]], [["build", "host 1 min", "big.example", "900", ""],
                                                     ["build", "host 1 min", "slow.example", "120", "s3"],
                                                     ["build", "first pass 16 min", "", "1021", "f2"]])
        self.assertEqual(run.budget_rows("build", {}, {"fast.example": 5}, [], [], 30), [])

    def _collect(self, series):
        saved = list(catalog.SERIES)
        try:
            catalog.SERIES[:] = series
            os.environ["KESTREL_NO_RETRY"] = "1"
            return {r["id"]: r for r in run.collect()}
        finally:
            catalog.SERIES[:] = saved
            os.environ.pop("KESTREL_NO_RETRY", None)

    @staticmethod
    def _mk(sid, fn, url="", kind="daily", local=False):
        return dict(id=sid, label=sid, domain="geospatial", theatre="iraq", kind=kind, lag=False, why="", fetch=fn, direction="up", needs=[],
                    drop=0, url=url, sub="", every=None, scored=True, scale=None, local=local)

    @staticmethod
    def _stamp(sid, hours_ago):
        import store
        with open(os.path.join(os.path.dirname(store.cache_path(sid)), f"{sid}.ok"), "w") as f:
            f.write((dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=hours_ago)).strftime("%Y-%m-%dT%H:%M"))

    def test_a_stale_copy_is_scored_only_while_it_is_young(self):
        import store

        def broken():
            raise RuntimeError("HTTP Error 503")
        now = dt.datetime.now(dt.timezone.utc)
        day = lambda n: (now - dt.timedelta(days=n)).strftime("%Y-%m-%d")
        pts = [(day(40 - i), float(i % 5)) for i in range(39)]
        for sid in ("young", "old", "nostamp"):
            store.cache_save(sid, pts, stamp=False)
        store.cache_save("nostamp_old", pts[:-14], stamp=False)
        store.cache_save("monthly_old", [("2026-01", 1.0), ("2026-02", 2.0)], stamp=False)
        self._stamp("young", 30)
        self._stamp("old", 14 * 24)
        out = self._collect([self._mk(sid, broken, "https://x%d.example/" % i) for i, sid in enumerate(("young", "old", "nostamp", "nostamp_old"))]
                            + [self._mk("monthly_old", broken, "https://m.example/", kind="monthly")])
        self.assertEqual(out["young"]["status"], "ok")                  # down 30 hours: the last good copy still counts
        self.assertTrue(out["young"]["stale"])
        self.assertEqual(out["nostamp"]["status"], "ok")                # no fetch on record, newest point 2 days old
        for sid in ("old", "nostamp_old", "monthly_old"):               # down two weeks (or a monthly series stuck in February): shown, not scored
            self.assertEqual(out[sid]["status"], "error", sid)
            self.assertIn("not scored", out[sid]["error"])
            self.assertTrue(out[sid]["points"])
            self.assertTrue(out[sid]["stale"])
        scored = run.score([dict(out["old"]), dict(out["young"])])
        self.assertIsNone(scored[0]["score"])
        self.assertTrue(any("for 14 days" in m for m in run.collect.long_down))

    def test_a_cache_its_job_stopped_refreshing_is_not_scored(self):
        import store
        now = dt.datetime.now(dt.timezone.utc)
        pts = [((now - dt.timedelta(days=40 - i)).strftime("%Y-%m-%d"), 1.0) for i in range(39)]
        reader = lambda: store.cache_load("job_series")
        mk = lambda: dict(self._mk("job_series", reader, "https://job.example/"), cached=True)
        store.cache_save("job_series", pts, stamp=False)
        self._stamp("job_series", 5 * 24)                              # the job's last real fetch was 5 days ago
        out = self._collect([mk()])
        self.assertEqual(out["job_series"]["status"], "error")
        self.assertIn("not refreshed", out["job_series"]["error"])
        self._stamp("job_series", 2)
        out = self._collect([mk()])
        self.assertEqual(out["job_series"]["status"], "ok")
        self._stamp("job_series", 5 * 24)
        self._collect([mk()])                                          # the build reading the cache does not stamp it
        self.assertGreater(store.ok_age_hours("job_series"), 100)
        os.environ["KESTREL_LIVE"] = "1"
        try:
            self._collect([mk()])                                      # the job that fetches it does
        finally:
            os.environ.pop("KESTREL_LIVE", None)
        self.assertLess(store.ok_age_hours("job_series"), 1)
        store.cache_save("job_series", pts[:-12], stamp=False)       # the job ran and stamped, but its source gave nothing new for 12 days
        out = self._collect([mk()])
        self.assertEqual(out["job_series"]["status"], "error")
        self.assertIn("newest data", out["job_series"]["error"])

    def test_a_successful_fetch_is_stamped(self):
        import store
        self._collect([self._mk("fresh", lambda: [("2026-11-01", 1.0)], "https://up.example/")])
        self.assertLess(store.ok_age_hours("fresh"), 1)

    def test_monthly_labels_have_an_age(self):
        import store
        now = dt.datetime(2026, 11, 12, tzinfo=dt.timezone.utc)
        self.assertEqual(store.hours_since("2026-10", now), 11 * 24)     # October is complete on 1 November
        self.assertEqual(store.hours_since("2026-11-10", now), 48)

    def test_an_adsb_outage_is_asked_once_for_all_75_series(self):
        import sources
        calls = []

        def boom(*a, **k):
            calls.append(1)
            raise RuntimeError("HTTP Error 503")
        saved, sources.get = sources.get, boom
        sources._ADSB.pop("mil", None)
        try:
            for s in [s for s in catalog.SERIES if s["id"].startswith("adsb_")]:
                try:
                    s["fetch"]()
                except Exception:
                    pass
        finally:
            sources.get = saved
            sources._ADSB.pop("mil", None)
        self.assertEqual(len(calls), 1)

    def test_series_reading_repo_files_are_not_skipped_when_their_source_is_down(self):
        calls = []

        def down():
            calls.append(1)
            raise RuntimeError("HTTP Error 503")
        local = [self._mk(f"l{i}", lambda: [("2026-11-01", 1.0)], "https://down.example/", local=True) for i in range(2)]
        broken_local = [self._mk("bl", down, "https://down.example/", local=True)]
        out = self._collect([self._mk(f"d{i}", down, "https://down.example/") for i in range(2)] + broken_local
                            + [self._mk("d2", down, "https://down.example/")] + local + [self._mk("d3", down, "https://down.example/")])
        self.assertEqual(out["l0"]["status"], "ok")                    # read from the repo even after the source tripped
        self.assertEqual(out["l1"]["status"], "ok")
        self.assertIn("not fetched", out["d3"]["error"])                # the network series are still skipped
        self.assertEqual(len(calls), 4)                                 # d0, d1, bl (does not count), d2; d3 not fetched

    def test_series_read_from_the_country_record_are_not_skipped_when_a_source_with_their_url_is_down(self):
        calls = []

        def down():
            calls.append(1)
            raise RuntimeError("ArcGIS error 429: Unable to perform query. Too many requests. API calls quota exceeded")
        u = "https://portwatch.imf.org/"
        record = dict(self._mk("ports_x", lambda: [("2026-12-11", 40.0)], u), offline=True)
        out = self._collect([self._mk(f"pw{i}", down, u) for i in range(3)] + [record, self._mk("pw3", down, u)])
        self.assertEqual(out["ports_x"]["status"], "ok")                # read from the record after the chokepoints tripped
        self.assertIn("not fetched", out["pw3"]["error"])               # the series that do call PortWatch are still skipped
        self.assertEqual(len(calls), 3)
        by = {s["id"]: s for s in catalog.SERIES}
        for sid in ("ports_iran", "ports_sudan", "ooni_iran", "ioda_bgp_iran", "cfr_http_iran", "adsb_gulf_mil"):
            self.assertTrue(by[sid]["offline"], sid)
        for sid in ("portwatch_hormuz", "navwarn_ukraine"):
            self.assertFalse(by[sid]["offline"], sid)
        self.assertFalse(by["ports_iran"]["local"])                     # still aged by its own rules, not LOCAL_STALE_H

    def test_adsb_archive_series_survive_a_failed_live_snapshot(self):
        import store
        import sources
        store_dir = store.BACKFILL
        d = tempfile.mkdtemp()
        with open(os.path.join(d, "adsb_gulf_mil.csv"), "w") as f:
            f.write("2026-11-01,3\n2026-11-02,4\n")
        saved = sources.fetch_adsb
        store.BACKFILL = d
        sources.fetch_adsb = lambda: (_ for _ in ()).throw(RuntimeError("TLS handshake timed out"))
        try:
            pts = catalog._adsb("gulf", "mil")()
        finally:
            sources.fetch_adsb = saved
            store.BACKFILL = store_dir
        self.assertEqual(pts, [("2026-11-01", 3.0), ("2026-11-02", 4.0)])
        self.assertTrue(next(s for s in catalog.SERIES if s["id"] == "adsb_gulf_mil")["local"])
        self.assertTrue(next(s for s in catalog.SERIES if s["id"] == "flights_dep_gulf")["local"])

    def test_a_failed_hub_is_fetched_once_until_the_retry_pass(self):
        import extras
        calls = []

        def boom(lat, lon, r):
            calls.append(1)
            raise RuntimeError("TLS handshake timed out")
        saved = extras.fetch_hub
        extras.fetch_hub = boom
        for lat, lon, _r in C.HUBS["korea"]:
            extras._CACHE.pop(("hub", lat, lon), None)
        try:
            for _ in range(2):
                with self.assertRaises(RuntimeError):
                    extras.hub_stats("korea")
            self.assertEqual(len(calls), 1)
            extras.forget_failures()
            with self.assertRaises(RuntimeError):
                extras.hub_stats("korea")
            self.assertEqual(len(calls), 2)
        finally:
            extras.fetch_hub = saved
            extras.forget_failures()

    def test_nga_feed_failure_is_fetched_once_per_run(self):
        import extras
        calls = []

        def boom():
            calls.append(1)
            raise RuntimeError("HTTP Error 503")
        saved = extras.fetch_nga
        extras._CACHE.pop("nga", None)
        extras.fetch_nga = boom
        try:
            for th in ("iran", "gulf"):
                with self.assertRaises(RuntimeError):
                    extras.nga_series(th)
        finally:
            extras.fetch_nga = saved
            extras._CACHE.pop("nga", None)
        self.assertEqual(len(calls), 1)

    def test_sealagom_feed_parses_hazard_warnings_with_both_coordinate_styles(self):
        import extras
        feed = {"items": [
            {"title": "NAVAREA IX 426/26", "date_published": "2026-11-02T17:20:00+00:00",
             "content_text": "021720 UTC NOV 2026\nNAVAREA IX 426/26\nARABIAN SEA\n1. LIVE WEAPON FIRING SCHEDULED IN FOLLOWING AREA:\n25-54.71N 065-52.02E"},
            {"title": "NAVAREA III 0169/26", "date_published": "2026-11-03T00:00:00+00:00",
             "content_text": "CENTRAL MEDITERRANEAN SEA\nNAVAL EXERCISE\nFOLLOWING THE DOTTED LINE:\n42 11,718N 009 59,778E"},
            {"title": "NAVAREA III 0168/26", "date_published": "2026-11-03T00:00:00+00:00",
             "content_text": "NAVAREA III IN FORCE ON 03 NOV 26 AT 0600 UTC."},                 # no position: skipped
            {"title": "NAVAREA IX 425/26", "date_published": "2026-11-02T15:00:00+00:00",
             "content_text": "STRAIT OF HORMUZ\nTUG REPORTED SUNK IN\n26-22.55N 056-20.47E"}]}  # no hazard word: skipped
        out = extras.parse_sealagom(feed, 9)
        self.assertEqual([m["id"] for m in out], ["9-426/26", "3-169/26"])
        self.assertEqual(out[0]["issued"], "2026-11-02")
        self.assertAlmostEqual(out[0]["lat"], 25.91, places=2)
        self.assertAlmostEqual(out[1]["lat"], 42.2, places=2)
        self.assertAlmostEqual(out[1]["lon"], 10.0, places=2)

    def test_navwarn_series_counts_archived_warnings_in_the_box(self):
        import extras
        msgs = [{"id": "9-1/26", "issued": "2026-11-20", "lat": 26.5, "lon": 56.3, "text": "", "active": True},
                {"id": "3-1/26", "issued": "2026-11-20", "lat": 42.2, "lon": 10.0, "text": "", "active": True}]
        for k in ("navwarn", "navwarn_rows"):
            extras._CACHE.pop(k, None)
        extras._CACHE["navwarn"] = msgs
        try:
            with self.assertRaises(C.Pending):
                extras.navwarn_series("iran", today=dt.date(2026, 11, 20))
            got = dict(extras.navwarn_series("iran", today=dt.date(2026, 12, 25)))
        finally:
            for k in ("navwarn", "navwarn_rows"):
                extras._CACHE.pop(k, None)
        self.assertEqual(got["2026-12-03"], 1.0)
        self.assertEqual(got["2026-12-25"], 0.0)

    def test_hazard_map_falls_back_to_navarea_feeds_when_nga_is_down(self):
        import extras
        extras._CACHE["nga"] = RuntimeError("HTTP Error 503")
        extras._CACHE["navwarn"] = [{"id": "9-1/26", "issued": "2026-11-02", "lat": 26.5, "lon": 56.3, "text": "x", "active": True},
                                    {"id": "9-2/25", "issued": "2025-01-01", "lat": 26.5, "lon": 56.3, "text": "x", "active": True}]
        errors = []
        try:
            got = extras.hazard_layer(errors, today=dt.date(2026, 11, 3))
        finally:
            for k in ("nga", "navwarn"):
                extras._CACHE.pop(k, None)
        self.assertEqual([m["id"] for m in got], ["9-1/26"])
        self.assertTrue(any("SeaLagom" in e for e in errors))

    def test_gfw_presence_can_keep_only_some_vessel_classes(self):
        seen = {}

        def fake(url, data=None, headers=None, timeout=None, retries=3):
            seen["url"] = url
            return {"entries": [{"x": [{"date": "2026-10-30", "hours": 2.5}, {"date": "2026-10-30", "hours": 1.5}]}]}
        saved = S.get
        S.get = fake
        try:
            got = S.fetch_gfw_presence((26.0, 27.0, 55.8, 57.0), "tok", vessel_types=("cargo", "tanker"))
            self.assertIn("vessel_type+in+%28%27cargo%27%2C%27tanker%27%29", seen["url"])
            S.fetch_gfw_presence((26.0, 27.0, 55.8, 57.0), "tok")
            self.assertNotIn("filters", seen["url"])
        finally:
            S.get = saved
        self.assertEqual(got, [("2026-10-30", 4.0)])

    def test_strait_replacements_are_outside_the_score_until_tested(self):
        ids = {s["id"]: s for s in catalog.SERIES}
        for frag in C.CHOKEPOINTS:
            s = ids[f"choke_{frag.lower().replace(' ', '_')}"]
            self.assertFalse(s["scored"])
            self.assertIn(frag, C.CHOKE_BOX)
        self.assertFalse(ids["navwarn_iran"]["scored"])

    def test_arcgis_error_body_raises(self):
        with self.assertRaises(RuntimeError) as cm:
            S._arcgis({"error": {"code": 504, "message": "Your request has timed out.", "details": []}})
        self.assertIn("timed out", str(cm.exception))
        self.assertEqual(S._arcgis({"features": []}), {"features": []})

    def test_opensky_airborne_counts_only_aircraft_in_the_air(self):
        import extras
        import io
        import urllib.request
        self.assertIsNone(extras.opensky_airborne((0, 1, 0, 1), cid="", secret=""))
        orig = (urllib.request.urlopen, extras.S.get)
        urllib.request.urlopen = lambda req, timeout=0: io.BytesIO(b'{"access_token": "t"}')
        extras.S.get = lambda url, **k: {"states": [["a", "", "IQ", 0, 0, 44, 33, 9000, False], ["b", "", "IQ", 0, 0, 44, 33, 0, True], ["c", "", "IQ", 0, 0, 44, 33, 8000, False]]}
        try:
            self.assertEqual(extras.opensky_airborne((29, 37.5, 38.5, 48.7), cid="x", secret="y"), 2.0)
            extras.S.get = lambda url, **k: {"states": None}
            self.assertEqual(extras.opensky_airborne((29, 37.5, 38.5, 48.7), cid="x", secret="y"), 0.0)   # an empty sky is a reading
        finally:
            urllib.request.urlopen, extras.S.get = orig

    def test_global_probability_is_chance_of_any(self):
        m = _toy_model()
        per = {t: {"p": 0.1} for t in model.TH}
        g = model.global_view(m, per)
        n = len(model.TH) - len(C.SUBTHEATRES)      # a sub-theatre's events are its parents' too, so it is not counted again
        self.assertAlmostEqual(g["p_any"], 1 - 0.9 ** n)
        self.assertAlmostEqual(g["p_market_moving"], 1 - 0.97 ** n)

    def test_validated_sub_theatre_shows_its_chance(self):
        m = _toy_model(True)
        m["sub"] = {"iraq": {"active": True}, "gulf": {"active": False}}
        res = model.apply(run.evaluate(demo.scenario("calm")), events=[], today=dt.date(2026, 10, 1), m=m)
        self.assertIn("p", res["theatres"]["iraq"])
        self.assertNotIn("p", res["theatres"]["gulf"])
        self.assertIn("gulf", res["model"]["theatres"])          # still predicted and logged to the forward record
        mid = next(r for r in res["regions"] if r["id"] == "mideast")
        self.assertIn("gulf", mid["kids"])
        self.assertNotEqual(mid.get("lead"), "gulf")             # a held sub-theatre sits out of the roll-up

    def test_sub_theatre_reads_its_parents_evidence(self):
        def row(sid, th, z):
            return {"id": sid, "theatre": th, "direction": "up", "scored": True, "score": {"z": z}}
        series = [row("gdelt_threat_gulf", "gulf", 1.0), row("gdelt_threat_iran", "iran", 3.0), row("gdelt_threat_yemen", "yemen", 2.0),
                  row("gdelt_threat_israel", "israel", 4.5), row("brent", "iran", 2.5), row("gold", "global", 1.5)]
        ev = model.evidence(series, "gulf")
        self.assertEqual(ev["gdelt_threat"], 3.0)      # the stronger of its own and its parents' (Iran, Yemen); not Israel's
        self.assertEqual(ev["brent"], 2.5)
        self.assertEqual(model.evidence(series, "iran")["gdelt_threat"], 3.0)     # a parent does not read the sub-theatre

    def test_events_in_a_sub_theatre_count_for_both(self):
        ev = model.load_events()
        self.assertIn(("gulf", dt.date(2025, 6, 23)), ev)      # Al Udeid
        self.assertIn(("iran", dt.date(2025, 6, 23)), ev)
        import csv
        with open(os.path.join(model.DATA, "events.csv"), newline="") as f:
            rows = list(csv.DictReader(f))
        self.assertTrue(all(set(C.sites(r["site_theatre"])) <= set(C.SUBTHEATRES) for r in rows))
        self.assertEqual(len(ev), len(rows) + sum(len(C.sites(r["site_theatre"])) for r in rows))

    def test_levant_sub_theatres_and_their_events(self):
        for t, parents in (("lebanon", ["israel"]), ("syria", ["israel", "iran"])):
            self.assertEqual(C.SUBTHEATRES[t]["parents"], parents)
            self.assertEqual(C.SUBTHEATRES[t]["pool"], C.SUBTHEATRES["iraq"]["pool"])     # the same Middle East mean as Iraq and the GCC
            self.assertIn(t, next(ks for r, _, ks in C.REGIONS if r == "mideast"))
            for d in (C.BOXES, C.FIRS, C.HUBS, C.FCDO, C.STATE_ISO, C.GDELT_CC, C.GNEWS, C.CITIES, catalog.IODA):
                self.assertIn(t, d)
        self.assertNotIn("jordan", C.THEATRES)
        self.assertEqual(C.STATE_ISO["israel"], ["IS", "LE", "JO", "EG"])     # Israel's own feeds are unchanged
        self.assertEqual(C.GDELT_CC["israel"], ["IS", "LE"])
        self.assertEqual(list(C.BOXES)[-2:], ["lebanon", "syria"])  # last, so a point in Israel's box stays with Israel
        ev = model.load_events()
        for t, d in (("lebanon", dt.date(2024, 9, 23)), ("lebanon", dt.date(2023, 10, 8)), ("syria", dt.date(2024, 11, 27))):
            self.assertIn((t, d), ev)
        for t in ("iraq", "syria", "iran"):                                    # struck in both countries: labels both, and its theatre
            self.assertIn((t, dt.date(2024, 2, 2)), ev)
        self.assertEqual(C.sites("iraq;syria"), ["iraq", "syria"])
        self.assertEqual(C.sites(""), [])

    def test_market_probability_filters_converts_and_blends(self):
        end = (dt.date.today() + dt.timedelta(days=90)).isoformat()
        mk = [{"theatre": "iran", "p": 0.2, "vol": 100000, "end": end}, {"theatre": "iran", "p": 0.9, "vol": 1000, "end": end},
              {"theatre": "ukraine", "p": 0.5, "vol": 100000, "end": end}]
        p = model.market_probability(mk, "iran")           # the thin market and the other theatre are ignored
        self.assertIsNotNone(p)
        self.assertLess(p, 0.2)                              # 90-day 20% is about 7% over 30 days, then recalibrated
        self.assertIsNone(model.market_probability(mk, "taiwan"))
        self.assertAlmostEqual(model.blend(0.1, None), 0.1)
        self.assertGreater(model.blend(0.1, 0.5), 0.1)

    def test_forward_record_is_hash_chained_once_a_day(self):
        res = model.apply(run.evaluate(demo.scenario("calm")), events=[], today=dt.date(2026, 10, 1), m=_toy_model())
        path = os.path.join(tempfile.mkdtemp(), "log.csv")
        n = model.forward_append(res, "2026-10-01", path)
        self.assertEqual(n, len(model.TH) + 1)
        self.assertEqual(model.forward_append(res, "2026-10-01", path), 0)    # one batch per day
        self.assertGreater(model.forward_append(res, "2026-10-02", path), 0)
        ok, bad, rows = model.forward_verify(path)
        self.assertTrue(ok)
        self.assertEqual(len(rows), 2 * (len(model.TH) + 1))
        import csv
        with open(path, newline="") as f:
            lines = list(csv.DictReader(f))
        lines[3]["p"] = "0.99999"
        with open(path, "w", newline="") as f:
            w = csv.DictWriter(f, model.FIELDS)
            w.writeheader()
            w.writerows(lines)
        ok, bad, _ = model.forward_verify(path)
        self.assertFalse(ok)
        self.assertEqual(bad, 4)

    def test_committed_model_and_events_are_consistent(self):
        m = model.load()
        self.assertIsNotNone(m)
        self.assertTrue(all(w >= 0 for w in m["theta"]["w"].values()))
        self.assertTrue(all(all(w >= 0 for w in b["w"].values()) for b in m["boot"]))
        self.assertEqual(m["active"], m["gates"]["pass"])
        self.assertEqual(sorted(m["base"]), sorted(model.TH))
        ev = model.load_events()
        self.assertGreaterEqual(len(ev), 78)
        self.assertTrue(all(t in model.TH for t, _ in ev))
        import csv
        with open(os.path.join(model.DATA, "events.csv"), newline="") as f:
            rows = list(csv.DictReader(f))
        self.assertTrue(all(r["type"] in ("onset", "strike", "maritime", "exercise", "other") and r["source"] for r in rows))
        self.assertEqual([r["date"] for r in rows], sorted(r["date"] for r in rows))

    def test_chance_change_against_the_forward_record(self):
        import tempfile
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False) as f:
            f.write("date,theatre,p\n2026-09-28,iran,0.05\n2026-10-01,iran,0.06\n2026-10-08,iran,0.09\n2026-10-08,korea,0.03\n")
        got = dashboard.p_change({"iran": 0.093, "korea": 0.03, "global": None}, path=f.name)
        os.unlink(f.name)
        self.assertEqual(got["iran"], [0.033, 7])   # the newest day at least 7 days back
        self.assertNotIn("korea", got)              # one day of record: nothing to compare with

    def test_page_data_carries_probabilities(self):
        res = model.apply(run.evaluate(demo.scenario("calm")), events=[], today=dt.date(2026, 10, 1), m=_toy_model())
        d = dashboard.build_data(res, "now", True, None, None)
        self.assertTrue(d["model"]["active"])
        self.assertIsNotNone(d["theatres"]["iran"]["p"])
        self.assertIn("p_any", res["global"])


try:
    import numpy  # noqa: F401
    import pandas  # noqa: F401
    import scipy  # noqa: F401
    import validate
except ImportError:
    validate = None


@unittest.skipIf(validate is None, "validate.py needs numpy, pandas and scipy")
class TestValidate(unittest.TestCase):
    def test_labels_follow_the_codebook_windows(self):
        import numpy as np
        import pandas as pd
        days = pd.date_range("2024-01-01", "2024-04-30", freq="D")
        P = pd.DataFrame({"date": list(days) * len(validate.TH), "theatre": np.repeat(validate.TH, len(days))})
        ev = pd.DataFrame({"date": [pd.Timestamp("2024-03-01")], "theatre": ["iran"]})
        y, excl, unk, _ = validate.labels(P, ev, pd.Timestamp("2024-04-30"))
        m = (P["theatre"] == "iran").values
        d = P["date"]
        self.assertEqual(y[m & (d == "2024-01-31").values].sum(), 1)    # 30 days ahead
        self.assertEqual(y[m & (d == "2024-01-30").values].sum(), 0)    # 31 days ahead
        self.assertEqual(y[m & (d == "2024-03-01").values].sum(), 0)    # the day itself is not a warning
        self.assertTrue(excl[m & (d == "2024-03-15").values].all())     # the aftermath is left out
        self.assertFalse(excl[m & (d == "2024-04-01").values].any())
        self.assertEqual(y[~m].sum(), 0)
        self.assertTrue(unk[(d > "2024-03-31").values].all())          # labels need 30 days of events file beyond them

    def test_sub_theatre_panel_reads_its_parents_and_keeps_theatres_unchanged(self):
        import pandas as pd
        z = {dt.date(2024, 1, 2): 3.0}
        H = {"gdelt_threat_iran": {"theatre": "iran", "domain": "information", "direction": "up", "lag": False, "z": z},
             "gdelt_threat_iraq": {"theatre": "iraq", "domain": "information", "direction": "up", "lag": False, "z": {dt.date(2024, 1, 2): 1.0, dt.date(2024, 1, 3): 2.0}}}
        P0, _ = validate.panel(H, end=pd.Timestamp("2024-01-05"))
        P1, _ = validate.panel(H, end=pd.Timestamp("2024-01-05"), subs=True)
        self.assertNotIn("iraq", set(P0["theatre"]))
        core = P1[P1["theatre"].isin(validate.TH)].reset_index(drop=True)
        pd.testing.assert_frame_equal(core, P0)          # the theatres' rows do not change
        iq = P1[P1["theatre"] == "iraq"].set_index("date")["gdelt_threat"]
        self.assertEqual(iq["2024-01-02"], 3.0)          # Iran's 3 beats Iraq's own 1
        self.assertEqual(iq["2024-01-03"], 2.0)          # Iraq's own where Iran has nothing

    def test_sub_theatre_events_label_both_and_offset_pools(self):
        import numpy as np
        import pandas as pd
        ev = validate.read_events()
        self.assertEqual(int((~ev["dup"]).sum()), len(pd.read_csv(os.path.join(validate.DATA, "events.csv"))))
        udeid = ev[ev["date"] == "2025-06-23"]
        self.assertEqual(sorted(udeid["theatre"]), ["gulf", "iran"])
        self.assertEqual(sorted(ev[ev["date"] == "2024-02-02"]["theatre"]), ["iran", "iraq", "syria"])   # one copy per site
        self.assertEqual(sorted(ev[ev["date"] == "2024-01-28"]["theatre"]), ["iran"])                    # Tower 22: Jordan is no sub-theatre
        days = pd.date_range("2024-01-01", "2024-12-31", freq="D")
        ths = ["iran", "israel", "yemen", "iraq"]
        P = pd.DataFrame({"date": list(days) * len(ths), "theatre": np.repeat(ths, len(days))})
        T = validate.offsets(P)
        r = (P["theatre"] == "iraq").values
        cols = validate.ALL
        self.assertTrue(np.allclose(T[r][:, [cols.index(x) for x in ("iran", "israel", "yemen")]], 1 / 3))
        self.assertTrue((T[r][:, cols.index("iraq")] == 1).all())
        X = np.hstack([np.ones((len(P), 1)), T, np.zeros((len(P), 3))])
        theta = np.zeros(X.shape[1])
        theta[0] = -3.0
        for y_rate, sign in ((0.0, -1), (0.5, 1)):
            y = np.where(r, (np.arange(len(P)) % 2 == 0) * (y_rate > 0), 0).astype(int)
            u = validate.sub_theta(X, y, theta, P, np.ones(len(P), bool))[1 + cols.index("iraq")]
            self.assertEqual(np.sign(u), sign)                  # no events: below the pooled offset; frequent ones: above it
            self.assertLess(abs(u), 10)                         # the ridge keeps it finite even with no events
        b, _ = validate.base_rates(P, np.where(P["theatre"] == "iran", 1, 0), np.ones(len(P), bool))
        self.assertGreater(b["iraq"], 0.2)                      # pulled toward the Middle East theatres' rate, not the global one

    def test_auc_and_shrink(self):
        import numpy as np
        self.assertAlmostEqual(validate.auc(np.array([0, 0, 1, 1]), np.array([.1, .2, .3, .4])), 1.0)
        self.assertAlmostEqual(validate.auc(np.array([0, 1, 0, 1]), np.array([.1, .1, .1, .1])), 0.5)
        self.assertAlmostEqual(float(validate.shrink(np.array([0.5]), np.array([0.05]), 0.0, 0.0)[0]), 0.05)


class AlertSmoothing(unittest.TestCase):
    def test_recent_max_uses_the_last_seven_days_before_today(self):
        import datetime as dt
        import model
        rows = ["date,theatre,p\n", "2026-10-01,iran,0.30\n", "2026-10-02,iran,0.08\n", "2026-10-06,iran,0.04\n", "2026-10-06,_any,0.90\n", "2026-10-07,yemen,0.12\n"]
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False) as f:
            f.writelines(rows)
        try:
            got = model.recent_max(dt.date(2026, 10, 8), path=f.name)
            self.assertEqual(got, {"iran": 0.08, "yemen": 0.12})     # 10-01 is outside the 7-day window; _any is not a theatre
            self.assertEqual(model.recent_max(dt.date(2026, 10, 8), path=f.name + ".missing"), {})
        finally:
            os.unlink(f.name)


class LlmForecaster(unittest.TestCase):
    """kestrel/llmcast.py: the free LLM shadow forecaster (no network: the API call is replaced)."""

    def test_parse_reads_the_last_probability_line(self):
        import llmcast
        self.assertAlmostEqual(llmcast.parse("PROBABILITY: 0.9\nOn reflection...\nPROBABILITY: 0.12"), 0.12)
        self.assertAlmostEqual(llmcast.parse("**PROBABILITY:** 15%"), 0.15)
        self.assertAlmostEqual(llmcast.parse("PROBABILITY: 0"), llmcast.P_MIN)
        self.assertIsNone(llmcast.parse("I cannot say."))
        self.assertIsNone(llmcast.parse("PROBABILITY: 250"))

    def test_prompt_never_shows_the_model_probability(self):
        import llmcast
        txt = llmcast.prompt("iran", dt.date(2026, 11, 5), 0.22189, [(dt.date(2026, 6, 13), "strike: test")])
        self.assertIn("22%", txt)
        self.assertIn("2026-12-04", txt)            # 30 days, inclusive
        self.assertNotIn("model", txt.lower().replace("most 30-day", ""))

    HEADS = [{"d": "2026-11-01", "src": "Reuters", "t": "Troops mass near the border", "u": "x"},
             {"d": "2026-11-03", "src": "AP", "t": "Embassy tells citizens to leave", "u": "y"}]

    def _env(self, **keys):
        return mock.patch.dict(os.environ, {"OPENCODE_API_KEY": "", "GEMINI_API_KEY": "", "BRAVE_API_KEY": "", **keys})

    def test_prompt_lists_the_headlines_and_never_asks_for_a_web_search(self):
        import llmcast
        txt = llmcast.prompt("iran", dt.date(2026, 11, 5), 0.2, [], self.HEADS)
        self.assertIn("[2] 2026-11-03 AP: Embassy tells citizens to leave", txt)
        self.assertNotIn("search for news", txt.lower())
        self.assertIn("no headlines were found", llmcast.prompt("iran", dt.date(2026, 11, 5), 0.2, [], []))
        self.assertEqual(llmcast.signs("SIGN: troops [1]\n**SIGN:** exodus [2]\nSIGN: made up [9]\nSIGN: no cite", 2),
                         [("troops", 1), ("exodus", 2)])

    def test_forecast_reads_headlines_logs_one_chained_row_per_theatre_once_a_day(self):
        import llmcast
        calls, fetched = [], []

        def ask(text, provider):
            calls.append((provider, "Troops mass near the border" in text))
            return "Tense.\nSIGN: troops at the border [1]\nSIGN: invented [7]\nPROBABILITY: 0.07", "deepseek-test-1"

        def fetch(t, start, end):
            fetched.append((t, start, end))
            return list(self.HEADS)
        with tempfile.TemporaryDirectory() as d, self._env(OPENCODE_API_KEY="k", GEMINI_API_KEY="g"):
            log, notes, news = os.path.join(d, "log_llm.csv"), os.path.join(d, "notes"), os.path.join(d, "news")
            kw = dict(today=dt.date(2026, 11, 5), ask=ask, fetch=fetch, log_path=log, notes=notes, news_root=news, sleep=lambda s: None,
                      get=lambda *a, **k: {})
            n = llmcast.forecast(**kw)
            self.assertEqual(n, len(model.TH) + 1)               # every theatre plus the any-theatre row
            self.assertEqual(calls, [("opencode", True)] * len(model.TH))
            self.assertEqual(fetched[0][1:], (dt.date(2026, 10, 22), dt.date(2026, 11, 4)))   # the 14 days before today
            ok, bad, rows = model.forward_verify(log)
            self.assertTrue(ok)
            self.assertEqual(rows[0]["model"], "llm-deepseek-test-1+news")
            self.assertEqual(rows[0]["p"], "0.07000")
            with open(os.path.join(notes, "2026-11.jsonl")) as f:
                note = json.loads(f.readline())
            self.assertEqual(note["signs"], [{"sign": "troops at the border", "headline": "Troops mass near the border", "src": "Reuters", "d": "2026-11-01"}])
            self.assertNotIn("SIGN", note["why"])
            with gzip.open(os.path.join(news, "2026-11", "2026-11-05.json.gz"), "rt") as f:
                self.assertEqual(json.load(f)[model.TH[0]][1]["t"], "Embassy tells citizens to leave")
            self.assertIsNone(llmcast.forecast(**kw))
            self.assertEqual(len(calls), len(model.TH))           # no second call the same day

    def test_headlines_merge_google_gdelt_and_brave_and_survive_a_failing_source(self):
        import llmcast
        calls = []

        def get(url, body=None, headers=None):
            calls.append(url.split("?")[0])
            if "gdeltproject" in url:
                self.assertIn("startdatetime=20261022000000", url)
                return {"articles": [{"seendate": "20261102T101500Z", "domain": "bbc.co.uk", "title": "Troops  mass near the border", "url": "g1"},
                                     {"seendate": "20261103T090000Z", "domain": "dw.com", "title": "Navy  drills begin", "url": "g2"},
                                     {"seendate": "20260101T000000Z", "domain": "old.com", "title": "Too old", "url": "g3"}]}
            self.assertIn("freshness=2026-10-22to2026-11-04", url)
            self.assertEqual(headers["X-Subscription-Token"], "tk")
            return {"results": [{"title": "Strike on depot", "url": "https://www.example.org/a", "page_age": "2026-11-04T08:00:00",
                                 "meta_url": {"hostname": "www.example.org"}},
                                {"title": "Undated piece", "url": "https://x.net/b"}]}
        with self._env(BRAVE_API_KEY="tk"):
            hs = llmcast.headlines("iran", dt.date(2026, 11, 5), fetch=lambda *a: list(self.HEADS), get=get, sleep=lambda s: None)
        self.assertEqual(sorted((h["t"], h["via"]) for h in hs),
                         [("Embassy tells citizens to leave", "google"), ("Navy drills begin", "gdelt"), ("Strike on depot", "brave"),
                          ("Troops mass near the border", "gdelt"), ("Undated piece", "brave")])      # a headline in two sources is kept once
        self.assertEqual([h["src"] for h in hs if h["via"] == "brave"], ["example.org", "x.net"])

        def boom(*a, **k):
            raise OSError("down")
        with self._env():
            hs = llmcast.headlines("iran", dt.date(2026, 11, 5), fetch=lambda *a: list(self.HEADS), get=boom, sleep=lambda s: None)
        self.assertEqual(len(hs), 2)                              # GDELT down, no Brave key: Google News alone

        many = [{"d": f"2026-11-0{1 + i % 4}", "src": "G", "t": f"google story {i}", "u": ""} for i in range(300)]
        few = {"results": [{"title": f"brave story {i}", "url": "https://b.org/x", "page_age": "2026-11-02T00:00:00"} for i in range(10)]}
        with self._env(BRAVE_API_KEY="tk"):
            hs = llmcast.headlines("iran", dt.date(2026, 11, 5), fetch=lambda *a: list(many),
                                   get=lambda url, *a: few if "brave" in url else {}, sleep=lambda s: None)
        import eventdesk
        self.assertEqual((len(hs), sum(h["via"] == "brave" for h in hs)), (eventdesk.MAX_HEADLINES, 10))   # Google cannot crowd Brave out

    def test_the_home_runners_gdelt_file_is_written_and_read_in_place_of_asking_gdelt(self):
        import llmcast
        art = {"articles": [{"seendate": "20261102T101500Z", "domain": "bbc.co.uk", "title": "Troops mass near the border", "url": "g1"}]}
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "2026-11", "2026-11-05.json.gz")
            self.assertEqual(llmcast.gdelt_out(dt.date(2026, 11, 5), path, get=lambda url, *a: art, sleep=lambda s: None), len(model.TH))
            got = llmcast.collected_gdelt(dt.date(2026, 11, 5), d)
            self.assertEqual(got[model.TH[0]][0]["src"], "bbc.co.uk")
            self.assertIsNone(llmcast.collected_gdelt(dt.date(2026, 11, 6), d))
            ticks = iter(range(0, 10 ** 6, 1000))
            n = llmcast.gdelt_out(dt.date(2026, 11, 6), os.path.join(d, "b.json.gz"), get=lambda url, *a: art, sleep=lambda s: None,
                                  budget=2500, clock=lambda: next(ticks))
            self.assertEqual(n, 2)                                # the budget ran out after two theatres; what arrived is written

            def no_gdelt(url, *a):
                self.assertNotIn("gdeltproject", url)
                return {}
            hs = llmcast.headlines("iran", dt.date(2026, 11, 5), fetch=lambda *a: [], get=no_gdelt, sleep=lambda s: None, collected=got)
            self.assertEqual([(h["t"], h["via"]) for h in hs], [("Troops mass near the border", "gdelt")])

    def test_a_timeout_is_retried_on_the_same_provider(self):
        import llmcast
        calls = []

        def ask(text, provider):
            calls.append(provider)
            if len(calls) == 1:
                raise TimeoutError("The read operation timed out")
            return "PROBABILITY: 0.2", "deepseek-test-1"
        with tempfile.TemporaryDirectory() as d, self._env(OPENCODE_API_KEY="k", GEMINI_API_KEY="g"):
            llmcast.forecast(today=dt.date(2026, 11, 5), ask=ask, fetch=lambda *a: [], log_path=os.path.join(d, "l.csv"), notes=None,
                             news_root=None, sleep=lambda s: None, get=lambda *a, **k: {})
        self.assertEqual(calls, ["opencode"] * (len(model.TH) + 1))

    def test_falls_back_to_the_next_provider_for_the_whole_day(self):
        import llm
        import llmcast
        calls = []

        def ask(text, provider):
            calls.append(provider)
            if provider == "opencode":
                raise llm.DailyLimit("opencode: 429")
            return "PROBABILITY: 0.2", "gemini-test-1"
        with tempfile.TemporaryDirectory() as d, self._env(OPENCODE_API_KEY="k", GEMINI_API_KEY="g"):
            llmcast.forecast(today=dt.date(2026, 11, 5), ask=ask, fetch=lambda *a: [], log_path=os.path.join(d, "l.csv"), notes=None,
                             news_root=None, sleep=lambda s: None, get=lambda *a, **k: {})
            self.assertEqual(calls, ["opencode"] + ["gemini"] * len(model.TH))

    def test_without_keys_or_answers_nothing_is_written(self):
        import llmcast
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "l.csv")
            with self._env():
                self.assertEqual(llmcast.forecast(today=dt.date(2026, 11, 5), ask=None, fetch=None, log_path=log, notes=None, news_root=None), 0)
            calls = []

            def refuse(text, provider):
                calls.append(provider)
                raise RuntimeError("down")
            with self._env(GEMINI_API_KEY="g"):
                n = llmcast.forecast(today=dt.date(2026, 11, 5), ask=refuse, fetch=lambda *a: [], log_path=log, notes=None, news_root=None,
                                     sleep=lambda s: None, get=lambda *a, **k: {})
            self.assertEqual((n, calls), (0, ["gemini"]))        # only the provider with a key, once, then stop
            self.assertFalse(os.path.exists(log))


class ArmedShadow(unittest.TestCase):
    def test_shadow_logs_to_its_own_record_and_leaves_the_page_alone(self):
        import demo
        import model
        res = run.evaluate(demo.scenario("buildup"))
        res = model.apply(res, today=dt.date(2026, 10, 8), forward_path=os.devnull)
        levels = {t: v["level"] for t, v in res["theatres"].items()}
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "log_armed.csv")
            n = model.shadow(res, today=dt.date(2026, 10, 8), log_path=log)
            self.assertEqual(n, len(res["model"]["theatres"]) + 1)
            ok, bad, rows = model.forward_verify(log)
            self.assertTrue(ok)
            self.assertEqual(rows[0]["model"], res["model"]["version"] + "-armed")
            self.assertEqual(model.shadow(res, today=dt.date(2026, 10, 8), log_path=log), 0)   # once per day
        self.assertEqual(levels, {t: v["level"] for t, v in res["theatres"].items()})
        self.assertEqual(model.load_events(types=model.ARMED_TYPES) != [], True)


    def test_nohist_shadow_logs_every_theatre_with_no_history_terms(self):
        import demo
        import model
        res = run.evaluate(demo.scenario("buildup"))
        res = model.apply(res, today=dt.date(2026, 10, 8), forward_path=os.devnull)
        levels = {t: v["level"] for t, v in res["theatres"].items()}
        m = model.load(model.NOHIST_MODEL)
        self.assertTrue(all(abs(h) < 1e-9 for h in m["theta"]["hist"]))     # fitted with the history terms at zero
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "log_nohist.csv")
            n = model.shadow_nohist(res, today=dt.date(2026, 10, 8), log_path=log)
            self.assertEqual(n, len(res["model"]["theatres"]) + 1)
            ok, _, rows = model.forward_verify(log)
            self.assertTrue(ok)
            self.assertEqual(rows[0]["model"], m["version"] + "-nohist")
            self.assertEqual(model.shadow_nohist(res, today=dt.date(2026, 10, 8), log_path=log), 0)   # once per day
        self.assertEqual(levels, {t: v["level"] for t, v in res["theatres"].items()})

    def test_forward_descriptions_score_the_market_blend_on_market_days_only(self):
        import forward_score
        import model
        rows = [(0.1, 0.05, k % 5 == 0, {"p_market": "0.3" if k < 10 else ""}) for k in range(40)]
        L = "\n".join(forward_score.describe(rows))
        self.assertIn("| Published probability, all days | 40 | 8 |", L)
        self.assertIn("| Market, calibrated | 10 | 2 |", L)
        self.assertIn("Blend", L)
        self.assertAlmostEqual(model.blend(0.1, 0.3), model.sigmoid(0.7 * model.logit(0.1) + 0.3 * model.logit(0.3)))

    def test_wave_shadow_logs_only_its_theatres_and_forward_gates_wait(self):
        import demo
        import forward_score
        import model
        import tells
        res = run.evaluate(demo.scenario("buildup"))
        res = model.apply(res, today=dt.date(2026, 10, 8), forward_path=os.devnull)
        levels = {t: v["level"] for t, v in res["theatres"].items()}
        m = model.load(model.WAVE_MODEL)
        self.assertEqual(m["horizon"], 7)
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "log_wave.csv")
            n = model.shadow_wave(res, today=dt.date(2026, 10, 8), log_path=log)
            self.assertEqual(n, len([t for t in m["theatres"] if t in res["theatres"]]) + 1)
            ok, _, rows = model.forward_verify(log)
            self.assertTrue(ok)
            self.assertEqual({r["theatre"] for r in rows} - {"_any"}, set(m["theatres"]))
        self.assertEqual(levels, {t: v["level"] for t, v in res["theatres"].items()})
        # a wave starts when the 7-day count doubles its usual level (and reaches 5), and again only after 7 quiet days
        day = lambda k: (dt.date(2026, 1, 1) + dt.timedelta(days=k)).isoformat()
        pts = [(day(k), 2.0) for k in range(120)] + [(day(120 + k), 9.0) for k in range(3)] + [(day(123 + k), 2.0) for k in range(4)] + [(day(127), 9.0)]
        self.assertEqual(tells.wave_onsets(pts), [dt.date(2026, 1, 1) + dt.timedelta(days=120)])
        g = forward_score.gates([(0.1, 0.1, k % 7 == 0, {"date": day(k), "theatre": "israel"}) for k in range(30)])
        self.assertFalse(g["ready"])      # read only once 90 days have matured

    def test_track_record_reads_gates_after_90_days(self):
        import forward_score
        day = lambda k: (dt.date(2026, 1, 1) + dt.timedelta(days=k)).isoformat()
        import random
        hits = {th: set(random.Random(i).sample(range(120), 12)) for i, th in enumerate(("israel", "iran"))}   # not periodic, so no shift lines up again
        good = [(0.3 if k in hits[th] else 0.05, 0.08, k in hits[th], {"date": day(k), "theatre": th}) for k in range(120) for th in ("israel", "iran")]
        g = forward_score.gates(good)
        self.assertTrue(g["ready"] and g["would_pass"])
        self.assertFalse(g["pass"])                               # 120 days is an interim report: only the read at READ_DAYS promotes
        self.assertTrue(forward_score.gates(good, read_days=100)["pass"])
        self.assertGreater(g["bss"], 0)
        flat = [(0.08, 0.08, y, r) for _, _, y, r in good]
        self.assertFalse(forward_score.gates(flat, read_days=100)["pass"])     # the base rate itself has no skill
        # right theatres, wrong days: Iran runs hot (high p, more events) but its probabilities miss the event days
        hot = [((0.25 if k % 10 == 5 else 0.2) if th == "iran" else 0.02, 0.1 if th == "iran" else 0.03, th == "iran" and k % 10 == 0,
                {"date": day(k), "theatre": th}) for k in range(120) for th in ("israel", "iran")]
        h = forward_score.gates(hot, read_days=100)
        self.assertGreater(h["auc_lo"], 0.5)                      # the old gates' AUC test is fooled by knowing which theatre is hot
        self.assertFalse(h["pass"])                               # the shuffled-timing control is not
        card = forward_score.scorecard()
        self.assertEqual([c["k"] for c in card], ["main", "armed", "wave"])
        self.assertIsNone(dashboard.build_data(run.evaluate(demo.scenario("calm")), "now", True, None, None)["forward"])


class TestTells(unittest.TestCase):
    @staticmethod
    def days(vals, start=dt.date(2026, 1, 1)):
        return [((start + dt.timedelta(days=i)).isoformat(), float(v)) for i, v in enumerate(vals)]

    def test_rules(self):
        p = self.days([0] * 100 + [1] * 3)
        self.assertTrue(tells.rose(p, p[-1][0]))
        self.assertFalse(tells.rose(p, p[-5][0]))
        self.assertFalse(tells.rose(self.days([1] * 103), "2026-04-13"))
        t = self.days([1] * 100 + [6, 6, 6])
        self.assertTrue(tells.surge(t, t[-1][0], 3, 4))
        self.assertFalse(tells.surge(self.days([1] * 100 + [3, 3, 3]), t[-1][0], 3, 4))    # under the floor of 4
        c = self.days([100] * 60 + [50] * 7)
        self.assertTrue(tells.slump(c, c[-1][0], 0.6))
        self.assertFalse(tells.slump(self.days([100] * 60 + [70] * 7), c[-1][0], 0.6))
        self.assertFalse(tells.slump(self.days([100] * 10 + [50] * 7), "2026-01-17", 0.6))   # too little baseline

    def test_evaluate_marks_seen_unseen_and_unwatched(self):
        tank = self.days([1] * 100 + [8, 8, 8])
        today = tank[-1][0]
        series = [{"id": "adsb_iran_tanker", "points": tank}, {"id": "state_dep_iran", "points": self.days([0] * 103)}]
        rows = {r["id"]: r for r in tells.evaluate(series, today=today, record={})["iran"]}
        self.assertTrue(rows["tankers"]["on"])
        self.assertEqual(rows["tankers"]["date"], today)
        self.assertEqual(rows["tankers"]["src"], "adsb_iran_tanker")
        self.assertIs(rows["departure"]["on"], False)
        self.assertIsNone(rows["airlines"]["on"])          # no airliner series in this test: not watched
        self.assertIsNone(rows["civil"]["on"])             # no source at all
        self.assertNotIn("global", tells.evaluate(series, today=today, record={}))

    def test_replay_counts_hits_and_caught_events(self):
        vals = [1] * 200
        for i in (120, 121, 160, 161):
            vals[i] = 9
        p = self.days(vals)
        ev = [("iran", (dt.date(2026, 1, 1) + dt.timedelta(days=124)).isoformat()), ("iran", "2026-06-01"), ("israel", "2026-05-03")]
        r = tells.replay(tells.TELLS[3], "iran", lambda sid: p if sid == "adsb_iran_tanker" else [], ev)
        self.assertEqual(r["episodes"], 2)
        self.assertEqual(r["hits"], 1)
        self.assertEqual(r["events"], 2)
        self.assertEqual(r["caught"], 1)

    def test_forward_record_once_a_day_and_chained(self):
        path = os.path.join(tempfile.mkdtemp(), "tells.csv")
        rows = {"iran": [{"id": "tankers", "on": True, "date": "2026-10-10", "src": "adsb_iran_tanker"},
                         {"id": "civil", "on": None, "date": None, "src": None}]}
        self.assertEqual(tells.forward_append(rows, day="2026-10-10", path=path), 1)
        self.assertEqual(tells.forward_append(rows, day="2026-10-10", path=path), 0)
        self.assertEqual(tells.forward_append(rows, day="2026-10-11", path=path), 1)
        import csv as _csv
        with open(path) as f:
            got = list(_csv.DictReader(f))
        self.assertEqual(got[1]["prev_hash"], got[0]["hash"])
        self.assertEqual(got[1]["hash"], tells._digest(got[0]["hash"], got[1]))

    def test_departures_read_from_the_main_advisory(self):
        items = [{"Title": "Iraq - Level 4: Do Not Travel", "Category": ["IZ"],
                  "Summary": "On June 11, 2025, the Department ordered the departure of non-emergency U.S. government personnel"},
                 {"Title": "Iran - Level 4: Do Not Travel", "Category": ["IR"], "Summary": "Do not travel to Iran."},
                 {"Title": "Gaza - Level 4: Do Not Travel", "Category": ["IS"], "Summary": "authorized departure"},
                 {"Title": "Israel - Level 3: Reconsider Travel", "Category": ["IS"], "Summary": "Reconsider travel."}]
        self.assertEqual(S.state_departures(items, ["IR", "IZ"]), 1.0)
        self.assertEqual(S.state_departures(items, ["IS"]), 0.0)          # Israel's own advisory, not Gaza's

    def test_departure_series_is_not_scored(self):
        for s in catalog.SERIES:
            if s["id"].startswith("state_dep_"):
                self.assertFalse(s["scored"], s["id"])

class ModelRan(unittest.TestCase):
    """audit.json says whether the probability model ran, so a model that fails behind a green build shows."""

    def _patched(self, apply):
        saved = {k: getattr(model, k) for k in ("apply", "forward_append", "shadow", "shadow_wave", "shadow_nohist")}
        model.apply, model.forward_append, model.shadow, model.shadow_wave, model.shadow_nohist = apply, lambda res: 0, lambda res: 0, lambda res: 0, lambda res: 0
        self.addCleanup(lambda: [setattr(model, k, v) for k, v in saved.items()])

    def test_true_when_the_model_sets_its_probabilities(self):
        real = model.apply
        self._patched(lambda res, markets=None: real(res, today=dt.date(2026, 10, 8), forward_path=os.devnull))
        res = run.evaluate(demo.scenario("buildup"))
        self.assertTrue(run.run_model(res, None))
        self.assertIn("model", res)

    def test_false_when_the_model_fails_or_has_no_weights(self):
        def boom(res, markets=None):
            raise RuntimeError("weights unreadable")
        self._patched(boom)
        self.assertFalse(run.run_model(run.evaluate(demo.scenario("buildup")), None))
        self._patched(lambda res, markets=None: res)     # model.load() found no weights: apply returns the page unchanged
        self.assertFalse(run.run_model(run.evaluate(demo.scenario("buildup")), None))

    def test_demo_render_writes_model_ran_false(self):
        with tempfile.TemporaryDirectory() as d:
            argv = sys.argv
            sys.argv = ["run.py", "--demo", "buildup", "--out", os.path.join(d, "index.html")]
            try:
                run.main()
            finally:
                sys.argv = argv
            with open(os.path.join(d, "audit.json")) as f:
                self.assertIs(json.load(f)["model_ran"], False)


class TestEngine(unittest.TestCase):
    def test_modified_z_matches_formula_and_winsorizes(self):
        import stats
        base = [10, 11, 9, 10, 12, 8, 10, 11, 9, 10]
        z, raw = stats.modified_z(13, base)
        self.assertAlmostEqual(raw, 0.6745 * 3 / 1.0)
        z, raw = stats.modified_z(1000, base)
        self.assertEqual(z, 5.0)
        self.assertGreater(raw, 5.0)

    def test_locf_fills_short_gaps_only(self):
        import stats
        pts = [("2026-01-01", 1.0), ("2026-01-04", 4.0), ("2026-01-09", 9.0)]
        vals, obs, filled = stats.calendar_fill(pts, 9)
        self.assertEqual(vals[1], 1.0)       # Jan 2: carried
        self.assertEqual(vals[2], 1.0)       # Jan 3: carried
        self.assertEqual(obs, 3)
        self.assertEqual(vals[5], 4.0)       # Jan 6: second day after Jan 4... carried
        self.assertIsNone(vals[7])           # Jan 8: third missing day, left missing

    def test_owa_weights_hit_orness(self):
        import engine
        for n in (2, 4, 6):
            w = engine.owa_weights(n)
            self.assertAlmostEqual(sum(w), 1.0)
            self.assertAlmostEqual(sum(x * (n - 1 - i) / (n - 1) for i, x in enumerate(w)), engine.ORNESS, places=4)

    def test_calm_readings_never_cancel_an_alarm(self):
        import engine
        def row(i, z, domain="logistics"):
            return {"id": i, "theatre": "ukraine", "domain": domain, "direction": "up", "lag": False, "kind": "daily", "points": [],
                    "score": {"z": z}}
        its = engine.theatre_items([row("a", -4.0), row("b", 3.0)], "ukraine")
        self.assertEqual({i["id"]: i["z"] for i in its}, {"a": 0.0, "b": 3.0})

    def test_zero_weight_series_are_ignored_by_the_composite(self):
        import engine
        row = {"id": "ooni_iran", "theatre": "iran", "domain": "information", "direction": "up", "lag": False, "kind": "daily",
               "points": [], "score": {"z": 5.0}, "scored": False}
        self.assertEqual(engine.theatre_items([row], "iran"), [])
        zero = [s["id"] for s in catalog.SERIES if not s["scored"]]
        self.assertTrue(zero and all(i.startswith(catalog.ZERO_WEIGHT + catalog.TELL_ONLY + catalog.NOT_TESTED) for i in zero))
        self.assertTrue(any(i.startswith("ooni_") for i in zero))

    def test_levels_do_not_depend_on_the_day_s_other_readings(self):
        import engine
        self.assertEqual(engine.evaluate_all([], [], {})[1], (0.0, 1.0))
        self.assertFalse(hasattr(engine, "estimate_calib"))

    def test_mpi_penalises_lopsided_profile(self):
        import engine
        even = engine.mpi([1, 1, 1, 1, 1], [.2] * 5)[2]
        lop = engine.mpi([0, 0, 0, 0, 5], [.2] * 5)[2]
        self.assertGreater(lop, even)

    def test_correlated_series_count_once(self):
        import engine
        ch = {str(i): float(i % 5) for i in range(30)}
        a = {"id": "a", "kind": "daily", "z": 3.0, "sign": 1, "ch": ch}
        b = {"id": "b", "kind": "daily", "z": 3.0, "sign": 1, "ch": {k: v * 2 for k, v in ch.items()}}
        c = {"id": "c", "kind": "daily", "z": 0.0, "sign": 1, "ch": {k: float((int(k) * 7) % 11) for k in ch}}
        g, pairs = engine.groups_of([a, b, c])
        self.assertEqual(sorted(len(x) for x in g), [1, 2])

    def test_deterministic_and_weights_sum_to_one(self):
        import engine
        import demo
        a = run.evaluate(demo.scenario("buildup"))["theatres"]["ukraine"]["zc"]
        b = run.evaluate(demo.scenario("buildup"))["theatres"]["ukraine"]["zc"]
        self.assertEqual(a, b)
        for t, w in engine.load_weights()["weights"].items():
            self.assertAlmostEqual(sum(w.values()), 1.0, msg=t)


class ShareCard(unittest.TestCase):
    """The link preview: share.py words today's state for the card and the page's og/twitter tags."""

    @classmethod
    def setUpClass(cls):
        cls.base = dashboard.build_data(run.evaluate(demo.scenario("buildup")), "2026-10-24 01:17 UTC", True, None, None)

    def _data(self, levels=None, tells_on=()):
        import copy
        d = copy.deepcopy(self.base)
        for t, v in d["theatres"].items():
            v["level"] = (levels or {}).get(t, "Normal")
            for x in v.get("tells") or []:
                x["on"] = t in tells_on
        return d

    def test_headline_words_the_levels_and_tells(self):
        import share
        self.assertEqual(share.summary(self._data())[0], "Every theatre reads steady. No tripwires fired this week.")
        head, f = share.summary(self._data({"yemen": "Elevated"}))
        self.assertTrue(head.startswith("Yemen is the only theatre above steady."))
        head, _ = share.summary(self._data({"iran": "Watch", "israel": "Critical", "sudan": "Elevated", "libya": "Watch"}))
        self.assertTrue(head.startswith("Four theatres are above steady, led by Israel."), head)
        self.assertEqual(f["theatres"], len(C.THEATRES) - 1)     # the global row is not a theatre

    def test_card_renders(self):
        import share
        d = self._data({"yemen": "Elevated"})
        card = share.card_html(d, None)
        self.assertIn("Yemen is the only theatre above steady.", card)
        self.assertIn("24 Oct 2026 · 01:17 UTC", card)
        self.assertIn("Updated every 30 minutes", share.card_html(d, None, fallback=True))

    def _quiet(self, scores, active=False):
        """Every theatre quiet, with these readings (others None), and the forecast model on or off."""
        d = self._data()
        for t, v in d["theatres"].items():
            v["score"] = scores.get(t)
        d["model"] = dict(d.get("model") or {}, active=active)
        return d

    def test_quiet_day_names_the_theatre_closest_to_watch(self):
        """As the app's dispatch words it (watch.tsx): only while the model is off and the reading is under the line of 50."""
        import share
        head = share.summary(self._quiet({"yemen": 45.2, "iraq": 6.5, "southasia": 30}))[0]
        self.assertEqual(head, "Every theatre reads steady. Yemen comes closest to Watch, at 45 against a line of 50. No tripwires fired this week.")
        d = self._quiet({"yemen": 45.2})   # the tripwires that fired stay in the sentence, after the closest theatre, as in the app
        d["theatres"]["iran"]["tells"] = [{"on": True}] * 3
        d["theatres"]["yemen"]["tells"] = [{"on": True}] * 9 + [{"on": False}]
        self.assertEqual(share.summary(d)[0], "Every theatre reads steady. Yemen comes closest to Watch, at 45 against a line of 50. Twelve tripwires fired this week.")
        d["theatres"]["iran"]["tells"] = [{"on": True}] * 4
        self.assertTrue(share.summary(d)[0].endswith("against a line of 50. 13 tripwires fired this week."))
        self.assertIn("South Asia comes closest to Watch, at 31 against", share.summary(self._quiet({"southasia": 30.5}))[0])   # short name, half up
        self.assertIn("at 49 against a line of 50.", share.summary(self._quiet({"yemen": 49.7}))[0])    # under 50 never reads 50
        self.assertEqual(share.summary(self._quiet({"yemen": 50.2}))[0], "Every theatre reads steady. No tripwires fired this week.")
        self.assertEqual(share.summary(self._quiet({"yemen": 45.2}, active=True))[0], "Every theatre reads steady. No tripwires fired this week.")
        self.assertEqual(share.summary(self._quiet({}))[0], "Every theatre reads steady. No tripwires fired this week.")
        d = self._quiet({"yemen": 45.2})
        d["theatres"]["iran"]["level"] = "Watch"
        self.assertEqual(share.summary(d)[0], "Iran is the only theatre above steady. No tripwires fired this week.")

    def test_whole_matches_the_app(self):
        import share
        self.assertEqual([share.whole(x) for x in (0.4, 44.5, 45.2, 49.5, 49.99, 50, 50.4, 99.6)], [0, 45, 45, 49, 49, 50, 50, 100])

    def test_brief_and_card_carry_the_same_headline_and_counts(self):
        import contract
        import share
        d = self._quiet({"yemen": 45.2})
        head, f = share.summary(d)
        b = contract.brief(d)
        self.assertEqual(b["headline"], head)
        self.assertEqual(b["counts"]["strong"], f["strong"])
        card = share.card_html(d, None)
        self.assertIn(head, card)
        self.assertIn(f"{f['theatres']} theatres · {share.signals_phrase(f)}", card)
        # one signal count (audit B2): every public signal, and how many are scored, the same numbers the brief carries
        self.assertEqual(f["signals"], len(d["series"]))
        self.assertEqual((b["counts"]["signals"], b["counts"]["scored"]), (f["signals"], f["scored"]))
        self.assertRegex(share.signals_phrase(f), r"^[\d,]+ public signals, [\d,]+ scored$")
        self.assertIn("Dispatch · 24 Oct 2026 · 01:17 UTC", card)

    def test_card_uses_the_midnight_colours_and_keeps_numbers_in_ink(self):
        import share
        card = share.card_html(self._data({"yemen": "Elevated"}, tells_on=("iran",)), geo.load())
        self.assertIn("background:#080b11", card)
        for old in ("#090b0f", "#e9b44c", "#f28a3e", "IBM Plex", "Source Serif"):
            self.assertNotIn(old, card)
        self.assertNotIn("<b style", card)                                  # the three counts are never amber or orange
        self.assertIn("border-color:#ff7438", card)                         # Yemen's label takes its level's colour
        self.assertIn("Sentient,Georgia,serif", card)                       # system fonts when the fetched ones are missing
        self.assertIn("src:url(og-fonts/switzer-normal.woff2)", card)

    def test_write_cards_copies_the_fonts_it_finds_and_draws_without_them(self):
        import share
        fonts, out, bare = tempfile.mkdtemp(), tempfile.mkdtemp(), tempfile.mkdtemp()
        with open(os.path.join(fonts, "switzer-normal.woff2"), "wb") as f:
            f.write(b"wOF2 a font")
        with open(os.path.join(fonts, "sentient-normal.woff2"), "wb") as f:
            f.write(b"<html>an error page</html>")                         # not a font: left out
        self.assertEqual(share.write_cards(out, self._data(), None, font_dir=fonts), len(C.THEATRES))
        self.assertEqual(os.listdir(os.path.join(out, "og-fonts")), ["switzer-normal.woff2"])
        self.assertEqual(share.write_cards(bare, self._data(), None, font_dir=os.path.join(bare, "none")), len(C.THEATRES))
        self.assertFalse(os.path.exists(os.path.join(bare, "og-fonts")))
        self.assertTrue(os.path.getsize(os.path.join(bare, "og-card.html")) > 1000)


class ContextLine(unittest.TestCase):
    def test_context_lines_are_well_formed(self):
        import re
        for t, (line, month, now) in C.CONTEXT.items():
            self.assertIn(t, C.THEATRES)
            self.assertIn(now, C.NOW_TIERS)
            self.assertTrue(line and len(line) <= 40 and not line.endswith("."), line)
            self.assertRegex(month, r"^20\d\d-(0[1-9]|1[0-2])$")
        v = {"doms": {d: {"z": None, "n": 0, "fast": False, "drivers": [], "w": 0, "contrib": 0} for d in C.DOMAINS}, "level": "Normal",
             "firing": [], "scorable": 0, "basis": "", "score": 0, "zc": 0, "index": 0, "imbalance": 0, "worst": None, "confidence": 0,
             "conf_label": "", "missing": [], "th": None}
        self.assertEqual(dashboard.theatre_json("ukraine", v, [])["ctx"], C.CONTEXT["ukraine"][0])
        self.assertIsNone(dashboard.theatre_json("libya", v, [])["ctx"])


class DataContract(unittest.TestCase):
    """data/v1/ (contract.py): every file matches its shape, positions are [lon, lat], and the brief stays small."""

    @classmethod
    def setUpClass(cls):
        import contract
        cls.data = dashboard.build_data(run.evaluate(demo.scenario("buildup")), "2026-10-24 01:17 UTC", True, demo.extras("buildup"), geo.load())
        cls.files = contract.files(cls.data)

    def test_every_file_matches_its_shape(self):
        import contract
        bad = {k: p for k, v in self.files.items() for p in [contract.validate(v)] if p}
        self.assertEqual(bad, {})
        self.assertIn("brief.json", self.files)
        self.assertTrue(all(f"theatres/{t}.json" in self.files for t in C.THEATRES if t != "global"))
        self.assertLess(len(json.dumps(self.files["brief.json"], separators=(",", ":"))), 80_000)   # 30 days of feed: about 45 KB live

    def test_validate_catches_a_broken_file(self):
        import contract
        b = json.loads(json.dumps(self.files["brief.json"]))
        del b["theatres"][0]["level"]
        b["regions"] = "x"
        self.assertTrue(any("missing level" in p for p in contract.validate(b)))
        self.assertTrue(any("brief.regions" in p for p in contract.validate(b)))
        self.assertEqual(contract.validate({"schema": "kestrel/v0"}), ["schema is 'kestrel/v0', not 'kestrel/v1'"])

    def test_now_trend_and_change(self):
        import contract
        self.assertEqual(contract.now_tier("ukraine"), "war")
        self.assertIsNone(contract.now_tier("libya"))
        self.assertIsNone(contract.change7([["2026-10-20", 5.0]]))
        tr = [[f"2026-10-{d:02d}", float(d)] for d in range(1, 25)]
        self.assertEqual(contract.change7(tr), 7.0)
        for t in C.THEATRES:
            if t == "global":
                continue
            th = self.files[f"theatres/{t}.json"]
            self.assertLessEqual(len(th["trend"]), contract.TREND_DAYS)
            self.assertTrue(all(x is None or 0 <= x <= 100 for _, x in th["trend"]))
            if th["shares"]:
                self.assertAlmostEqual(sum(th["shares"].values()), 100, delta=0.6)

    def test_feed_tiers(self):
        import contract
        T = contract.tier
        self.assertEqual(T({"kind": "tell", "title": "x"}), "key")
        self.assertEqual(T({"kind": "level", "title": "Level rose to Watch"}), "key")
        self.assertEqual(T({"kind": "base", "title": "x", "detail": "Satellite radar, two passes"}), "key")
        self.assertEqual(T({"kind": "base", "title": "x", "detail": "Satellite radar, one pass"}), "routine")
        self.assertEqual(T({"kind": "fire", "title": "x"}), "routine")
        self.assertEqual(T({"kind": "official", "title": "US travel advisories raised: Iran"}), "key")
        self.assertEqual(T({"kind": "official", "title": "US ordered or authorised departures went from 2 to 3"}), "key")
        self.assertEqual(T({"kind": "official", "title": "US ordered or authorised departures went from 3 to 2"}), "routine")
        self.assertTrue(all(f.get("tier") in ("key", "routine") for f in self.files["brief.json"]["feed"]))

    def test_status_and_badge(self):
        import contract
        st = contract.status(self.data, "ukraine")
        self.assertEqual(st["theatre"], "ukraine")
        self.assertEqual(st["now"], "war")
        self.assertNotEqual(st["buildup"], "Normal")
        svg = contract.badge(dict(st, name="A <b> & \"c\""))
        self.assertTrue(svg.startswith("<svg") and svg.endswith("</svg>"))
        self.assertNotIn("<b>", svg)
        self.assertIn("&lt;b&gt; &amp;", svg)

    def test_positions_are_lon_lat(self):
        m = self.files["map/live.json"]
        kyiv = next(c for c in m["cities"] if c["name"] == "Kyiv")
        self.assertAlmostEqual(kyiv["ll"][0], 30.52, delta=0.05)     # lon first
        self.assertAlmostEqual(kyiv["ll"][1], 50.45, delta=0.05)
        for b in m["bases"]:
            self.assertEqual(self.files[f"bases/{b['id']}.json"]["ll"], b["ll"])

    def test_counts_agree_between_brief_and_theatre(self):
        b = self.files["brief.json"]
        for t in b["theatres"]:
            th = self.files[f"theatres/{t['id']}.json"]
            self.assertEqual(t["strong"], th["signals"]["strong"], t["id"])
            self.assertEqual(t["tellsTotal"], len(th["tells"]), t["id"])
            self.assertLessEqual(th["signals"]["strong"], th["signals"]["scored"])
            self.assertLessEqual(th["signals"]["scored"], th["signals"]["total"])
        self.assertEqual(b["counts"]["strong"], sum(t["strong"] for t in b["theatres"]))

    def test_base_carries_parts_and_images(self):
        import contract
        b = {"id": "x", "n": "X Air Base", "k": "air", "side": "US", "ths": ["iran"], "st": "out", "z": -3.1, "last": "2026-10-22", "lo": "2026-10-20",
             "ll": [25.1, 51.3], "pts": [0.1, -3.1], "why": "Fewer.", "wy": "Hub.", "note": "", "mp": "apron",
             "img": {"r": "img/bases/x_r.jpg", "rd": "2026-10-22", "a": "img/bases/x_a.jpg", "ad": "2026-10-20"},
             "pr": [{"p": "apron", "w": "Aircraft", "wh": "on the aprons", "st": "out", "z": -3.1, "d": "2026-10-16 and 2026-10-22", "s": "fewer than usual",
                     "t": True, "now": 4.0, "u": 20.0, "lo": 15.0, "hi": 26.0, "h": [["2026-10-22", 4.0, 20.0, 15.0, 26.0]],
                     "mk": {"d": "2026-10-22", "b": "2026-10-16", "n": 4, "new": 0, "gone": 12},
                     "img": {"m": "img/bases/x_m_apron.jpg", "md": "2026-10-22"}}]}
        f = contract.base({"generated": "2026-10-24 01:17 UTC"}, b)
        self.assertEqual(contract.validate(f), [])
        self.assertEqual(f["ll"], [51.3, 25.1])
        self.assertEqual(f["images"]["radar"], {"src": "img/bases/x_r.jpg", "date": "2026-10-22"})
        self.assertIsNone(f["images"]["radarBefore"])
        p = f["parts"][0]
        self.assertEqual((p["part"], p["low"], p["high"], p["marks"]["gone"]), ("apron", 15.0, 26.0, 12))
        self.assertEqual(p["images"], {"marked": {"src": "img/bases/x_m_apron.jpg", "date": "2026-10-22"}, "before": None})

    def test_feed_reaches_back_30_days(self):
        """The 30-day strip under the map: tells, travel steps, CrisisWatch, base passes and fires from the whole window, not
        only the newest 40 items (which stopped the strip at the last day or two)."""
        import contract
        store.cache_rows_save("fire_anoms", [["cid", "box", "lat", "lon", "first_ts", "last_ts", "max_frp", "score", "c"],
                                             ["iran_1_2_2026-10-08", "iran", "32.1", "51.2", "2026-10-08T01:00Z", "2026-10-08T01:00Z", "40.0", "80", "anom"],
                                             ["iran_1_3_2026-10-08", "iran", "32.2", "51.3", "2026-10-08T01:10Z", "2026-10-08T01:10Z", "12.0", "70", "anom"],
                                             ["iran_1_4_2026-10-09", "iran", "32.3", "51.4", "2026-10-09T01:10Z", "2026-10-09T01:10Z", "9.0", "65", "anom"],
                                             ["iran_1_5_2026-08-01", "iran", "32.3", "51.4", "2026-08-01T01:10Z", "2026-08-01T01:10Z", "9.0", "65", "anom"]])
        store.cache_rows_save("fire_review", [["cid", "verdict", "burn_ha", "landcover", "before_date", "after_date", "before_id", "after_id", "checked_at"],
                                              ["iran_1_4_2026-10-09", "scar", "2.0", "cropland", "2026-10-01", "2026-10-11", "a", "b", "2026-10-12"]])
        try:
            data = {"generated": "2026-10-24 01:17 UTC", "theatres": {"iran": {"tells": [], "official": []}, "yemen": {"tells": [], "official": []}},
                    "hist": {"iran": {"items": [["2026-10-03", "tell", "Airspace closed or restricted", "notam_iran"],
                                                ["2026-10-14", "advisory", "US travel advisories raised: level sum 7.81818 to 8", "state_iran"],
                                                ["2026-10", "rating", "CrisisWatch: conflict-risk alert", "crisiswatch_iran"],
                                                ["2026-08-13", "advice", "UK travel advice updated", "fcdo_iran"]]},
                             "yemen": {"items": [["2026-10-20", "advice", "UK travel advice updated on 3 days that week", "fcdo_yemen"]]}},
                    "map": {"bases": [{"id": "x", "n": "X Air Base, Qatar", "mp": "apron", "th": "iran", "st": "out", "last": "2026-10-22",
                                       "ev": [["2026-10-05", "changed"], ["2026-10-21", "out"]]}],
                            "fires": [{"d": "2026-10-23", "c": "anom", "th": "iran", "p": 86.0, "site": "Isfahan air base"},
                                      {"d": "2026-10-23", "c": "seas", "th": "iran", "p": 5.0, "site": ""}]}}
            f = contract.feed(data)
        finally:
            store.cache_rows_save("fire_anoms", [])
            store.cache_rows_save("fire_review", [])
        got = {(x["date"], x["kind"], x["theatre"], x["title"]) for x in f}
        self.assertEqual(got, {
            ("2026-10-03", "tell", "iran", "Airspace closed or restricted"),
            ("2026-10-14", "official", "iran", "US travel advisories raised"),
            ("2026-10-01", "official", "iran", "CrisisWatch: conflict-risk alert"),
            ("2026-10-20", "official", "yemen", "UK travel advice updated on 3 days that week"),
            ("2026-10-22", "base", "iran", "X Air Base: far fewer bright objects than usual"),
            ("2026-10-05", "base", "iran", "X Air Base: one pass differed"),           # 21 Oct is the current reading, not a second item
            ("2026-10-23", "fire", "iran", "Heat near Isfahan air base"),
            ("2026-10-08", "fire", "iran", "2 unusual fires"),                        # one item per theatre and day; 9 Oct was a burnt field
        })
        self.assertEqual([x["date"] for x in f], sorted((x["date"] for x in f), reverse=True))
        adv = next(x for x in f if x["title"] == "US travel advisories raised")
        self.assertEqual(adv["detail"], "Level sum 7.8 to 8. US State Department")
        self.assertEqual({x["title"]: x["detail"] for x in f if x["kind"] == "base"},
                         {"X Air Base: far fewer bright objects than usual": "Satellite radar, two passes",
                          "X Air Base: one pass differed": "Satellite radar, one pass"})
        # a base whose current reading is one pass that differed says one pass, not two
        one = contract.feed({"generated": "2026-10-24 01:17 UTC", "theatres": {"iran": {"tells": [], "official": []}}, "hist": {},
                             "map": {"bases": [{"id": "y", "n": "Y Base, Iran", "th": "iran", "st": "changed", "last": "2026-10-23", "ev": []}]}})
        self.assertEqual([(x["title"], x["detail"]) for x in one if x["kind"] == "base"], [("Y Base: one pass differed", "Satellite radar, one pass")])
        self.assertTrue(next(x for x in f if x["kind"] == "tell")["detail"].startswith("Tripwire"))
        self.assertEqual(next(x for x in f if x["kind"] == "fire" and x["date"] == "2026-10-08")["detail"], "Strongest 40 MW, NASA VIIRS")

    def test_base_changes_replay_each_pass(self):
        import basewatch as B
        zs = [("2026-09-01", 0.2), ("2026-10-02", -3.0), ("2026-10-06", -2.8), ("2026-10-12", 0.1), ("2026-10-20", 3.1), ("2026-10-23", None)]
        self.assertEqual(B.past_states(zs, dt.date(2026, 10, 24)), [("2026-10-02", "changed"), ("2026-10-06", "out"), ("2026-10-20", "changed")])
        self.assertEqual(B.past_states(zs, dt.date(2026, 10, 24), alerts=False)[1], ("2026-10-06", "changed"))

    def test_satellite_pictures_carry_their_footprint(self):
        """The map lays a base's chips and a fire's Sentinel-2 close-ups on the ground, so each carries the window it covers."""
        import contract
        m = {"lat": 32.75, "lon": 51.86, "frp": 86.0, "date": "2026-10-24", "cid": "iran_1_2_2026-10-24", "rv": {"verdict": "none", "bd": "2026-10-20", "ad": "2026-10-25"}}
        d = dashboard.fire_json(m, lambda la, lo: [0, 0], {"iran_1_2_2026-10-24": (32.7512, 51.8601)})
        w, s, e, n = d["img"]["bb"]
        self.assertAlmostEqual((n - s) * 110.574, 2.56, places=2)                # 2.56 km tall, centred where firereview.py cut the chips
        self.assertAlmostEqual((w + e) / 2, 51.8601, places=4)
        self.assertNotIn("bb", dashboard.fire_json(m, lambda la, lo: [0, 0], {})["img"])
        live = contract.live_map(dict(self.data, map=dict(self.data["map"], bases=[dict(self.data["map"]["bases"][0], bb=[51.29, 25.08, 51.33, 25.14])])))
        self.assertEqual(live["bases"][0]["bounds"], [51.29, 25.08, 51.33, 25.14])

    def test_lines_sit_where_the_reading_crosses_each_threshold(self):
        """Added November 2026: where Watch, Elevated and Critical sit on the 0 to 100 reading, per theatre, in the theatre file and
        the brief. Watch is 50 and Critical 90 by construction (engine.logistic_score); Elevated is the reading at its own threshold."""
        import contract
        import engine
        b = {t["id"]: t for t in self.files["brief.json"]["theatres"]}
        seen = 0
        for t, v in self.data["theatres"].items():
            if t == "global":
                continue
            ln = self.files[f"theatres/{t}.json"]["lines"]
            self.assertEqual(b[t]["lines"], ln, t)
            if not v.get("th"):
                self.assertIsNone(ln, t)
                continue
            seen += 1
            self.assertEqual((ln["watch"], ln["critical"]), (50.0, 90.0), t)
            self.assertLess(50.0, ln["elevated"], t)
            self.assertLess(ln["elevated"], 90.0, t)
            self.assertAlmostEqual(ln["elevated"], v["ln"][1], places=2)                                  # from the unrounded thresholds
            self.assertAlmostEqual(ln["elevated"], engine.logistic_score(v["th"][1], v["th"]), delta=0.1)   # near the stored ones
            if v.get("zc") is not None and v["level"] in engine.LEVELS:   # the level the thresholds set agrees with the reading against the lines
                lv = engine.LEVELS[sum(v["zc"] >= x for x in v["th"])]
                sc = engine.logistic_score(v["zc"], v["th"])
                self.assertEqual(lv, engine.LEVELS[sum(sc >= x - 1e-6 for x in (ln["watch"], ln["elevated"], ln["critical"]))], t)
        self.assertGreater(seen, 0)
        self.assertIsNone(contract.lines({"th": None}))
        self.assertEqual(contract.lines({"th": [1.0, 1.5, 2.0]})["watch"], 50.0)

    def test_lines_come_from_the_unrounded_thresholds(self):
        """The level is set from the unrounded reading against the unrounded thresholds and the score is rounded to 0.1, so the lines
        must come from the same unrounded thresholds: a theatre set Elevated with a score of 66.4 can have its line at 66.43, never
        further than the score's rounding above it (the gauge reads a score within 0.1 of a line its level has reached as at it)."""
        import contract
        import engine
        import math
        th = [1.00049, None, 2.00049]
        tau = (th[2] - th[0]) / math.log(9)

        def at(s):                                           # the reading that scores s
            return th[0] - tau * math.log(100 / s - 1)
        th[1] = at(66.4302)                                  # the Elevated threshold sits at 66.4302
        zc = at(66.44)                                       # a reading just past it, which rounds to 66.4
        self.assertEqual(engine.LEVELS[sum(zc >= x for x in th)], "Elevated")
        score = round(engine.logistic_score(zc, th), 1)
        ln = contract.lines({"th": [round(x, 3) for x in th], "ln": [engine.logistic_score(x, th) for x in th]})
        self.assertEqual((score, ln["elevated"]), (66.4, 66.43))
        self.assertLessEqual(ln["elevated"] - score, 0.1)
        self.assertEqual((ln["watch"], ln["critical"]), (50.0, 90.0))
        # older page data carries no "ln": the lines fall back to the stored thresholds
        self.assertAlmostEqual(contract.lines({"th": [round(x, 3) for x in th]})["elevated"], 66.43, delta=0.05)
        # every theatre of the run whose level the reading set: a level that has reached a line has a score no further than 0.1 below it
        for t, v in self.data["theatres"].items():
            ln = self.files[f"theatres/{t}.json"]["lines"] if t != "global" else None
            if not ln or v.get("score") is None or v.get("zc") is None or v["level"] != engine.LEVELS[sum(v["zc"] >= x for x in v["th"])]:
                continue
            for need, k in ((1, "watch"), (2, "elevated"), (3, "critical")):
                if engine.LEVELS.index(v["level"]) >= need:
                    self.assertGreaterEqual(v["score"], ln[k] - 0.1, (t, k))

    def test_chokepoints_say_whether_dark_ships_cover_them(self):
        """Added November 2026: each chokepoint says whether it lies in a Global Fishing Watch waters box (gfw.BOX), the only places
        the dark-ship and loitering data cover; elsewhere the app says they are not covered instead of showing 0."""
        import contract
        import gfw
        cp = self.files["map/live.json"]["chokepoints"]
        self.assertTrue(cp)
        for c in cp:
            self.assertIsInstance(c["gfw"], bool, c["name"])
        by = {c["id"]: c["gfw"] for c in cp}
        for k, (la, lo, _) in C.CHOKE_XY.items():
            inside = any(a <= la <= b and c <= lo <= d for a, b, c, d in gfw.BOX.values())
            self.assertEqual(contract.gfw_covers(k, [lo, la]), inside, k)
            if k in by:
                self.assertEqual(by[k], inside, k)
        self.assertTrue(contract.gfw_covers("Hormuz", [0, 0]))         # the Gulf is in iran's box
        self.assertFalse(contract.gfw_covers("Panama", [0, 0]))        # no box in the Americas' canals
        self.assertTrue(contract.gfw_covers("", [42.0, 15.0]))         # an unknown key: its position, here the Red Sea
        self.assertFalse(contract.gfw_covers("", [-79.7, 9.1]))

    def test_buildup_carries_each_theatres_group_histories(self):
        """Added November 2026: signals/buildup.json, the Signals page's wall. Its numbers are the theatre files' group histories,
        aligned to the last 60 dates (a short history is padded with null at the start)."""
        import contract
        f = self.files["signals/buildup.json"]
        self.assertEqual(contract.validate(f), [])
        self.assertEqual(len(f["dates"]), 60)
        self.assertEqual(f["dates"][-1], self.data["strip_end"])
        self.assertEqual([r["id"] for r in f["theatres"]], [t["id"] for t in self.files["brief.json"]["theatres"]])
        for r in f["theatres"]:
            th = self.files[f"theatres/{r['id']}.json"]
            self.assertEqual(sorted(r["groups"]), sorted(contract.GROUPS.values()))
            for g, h in r["groups"].items():
                self.assertEqual(len(h), 60, (r["id"], g))
                self.assertEqual(h, th["groups"][g]["history"], (r["id"], g))
        self.assertLess(len(json.dumps(f, separators=(",", ":"))), 40_000)
        d = json.loads(json.dumps(self.data))       # an older run: one group short, one with no history at all
        d["theatres"]["iran"]["doms"]["logistics"]["h"] = [1.5, None, 2.5]
        d["theatres"]["iran"]["doms"]["financial"].pop("h", None)
        row = next(r for r in contract.buildup(d)["theatres"] if r["id"] == "iran")
        self.assertEqual(row["groups"]["Logistics"], [None] * 57 + [1.5, None, 2.5])
        self.assertEqual(row["groups"]["Markets"], [None] * 60)

    def test_brief_theatres_carry_their_daily_levels_for_the_replay(self):
        """Added November 2026: every theatre row of brief.json has "levels", [[day, level]] within the feed's 30 days, oldest first."""
        import contract
        for t in self.files["brief.json"]["theatres"]:
            self.assertIsInstance(t["levels"], list)
            days = [d for d, _ in t["levels"]]
            self.assertEqual(days, sorted(days))
            for d, lv in t["levels"]:
                self.assertIn(lv, ("Normal", "Watch", "Elevated", "Critical"))
                self.assertGreaterEqual(d, (dt.date.fromisoformat(self.data["generated"][:10]) - dt.timedelta(days=contract.FEED_DAYS - 1)).isoformat())

    def test_replay_rows_skip_malformed_rows_one_by_one(self):
        """Second review of November 2026: a level or tripwire row that is not [day, value] is left out and logged, the rest kept,
        like past_events; a theatre whose rows cannot be read at all gets an empty list and the brief is still written."""
        import contract
        import io
        import contextlib
        data = {"generated": "2026-11-09 06:00 UTC", "hist": {"iran": {
            "levels": [["2026-10-20", "Watch"], ["2026-10", "Normal"], ["2026-10-21"], None, ["2026-10-22", 3], "x", ["2026-10-23", "Elevated"]],
            "lit": [["2026-10-20", ["sea", 5, ""]], ["bad", ["sea"]], ["2026-10-21", "sea"], ["2026-10-22", []], 7]}}}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(contract.day_levels(data, "iran"), [["2026-10-20", "Watch"], ["2026-10-23", "Elevated"]])
            self.assertEqual(contract.day_wires(data, "iran"), [["2026-10-20", ["sea"]], ["2026-10-22", []]])
        self.assertIn("::warning title=Replay levels::", out.getvalue())
        self.assertIn("::warning title=Replay tripwires::", out.getvalue())
        d = json.loads(json.dumps(self.data))
        d.setdefault("hist", {}).setdefault("iran", {})["levels"] = 5          # not a list: the whole row fails
        d["hist"]["iran"]["lit"] = {"a": 1}
        with contextlib.redirect_stdout(io.StringIO()):
            b = contract.files(d)["brief.json"]
        self.assertEqual(contract.validate(b), [])
        row = next(t for t in b["theatres"] if t["id"] == "iran")
        self.assertEqual((row["levels"], row["wires"]), ([], []))

    def test_brief_says_how_far_back_heat_is_kept_and_names_the_tripwires(self):
        """Second review of November 2026: unusual fires are kept firecls.KEEP_DAYS days, fewer than the feed's 30, so the brief
        says from which day heat is kept (a replayed day before it says heat was not kept, not "0 heat reports"), and maps each
        tripwire id in "wires" to its name. Every other lane of the feed reaches back the whole 30 days."""
        import contract
        import firecls
        import tells
        b = self.files["brief.json"]
        day = dt.date.fromisoformat(self.data["generated"][:10])
        self.assertEqual(b["replay"]["heatFrom"], (day - dt.timedelta(days=firecls.KEEP_DAYS)).isoformat())
        self.assertLess(firecls.KEEP_DAYS, contract.FEED_DAYS)
        self.assertEqual(b["replay"]["tripwires"], {t["id"]: t["name"] for t in tells.TELLS})
        for t in b["theatres"]:
            for d, ids in t["wires"]:
                self.assertTrue(all(k in b["replay"]["tripwires"] for k in ids))
        self.assertGreaterEqual(dashboard.HIST_DAYS, contract.FEED_DAYS)       # official steps: the 90-day history
        for t, row in zip([t for t in self.data.get("order", self.data["theatres"]) if t in self.data["theatres"] and t != "global"], b["theatres"]):
            self.assertEqual(row["tellsLit"], [x["id"] for x in self.data["theatres"][t].get("tells") or [] if x.get("on")])  # today's, for notifying on onset
            self.assertEqual(len(row["tellsLit"]), row["tellsOn"])
        x = json.loads(json.dumps(b))
        x["replay"] = {"heatFrom": 5}
        self.assertTrue(any("replay" in p for p in contract.validate(x)))
        x = json.loads(json.dumps(b))
        del x["theatres"][0]["wires"]
        self.assertTrue(any("missing wires" in p for p in contract.validate(x)))

    def test_reasons_cut_any_markup_and_only_an_address_at_the_end(self):
        """Second review of November 2026: any markup a server sent back is cut, not only pages that open with <!, <html, <head or
        <body (an XML error, a bare <title>), and only an address at the end (" @ http...", before any closing note) is dropped:
        text with an "@" in it, like a mail address, stays."""
        import contract
        got = contract.failing_sources([
            "a: HTTP Error 502: <title>Bad Gateway</title>",
            "b: not what we asked for <?xml version=\"1.0\"?><Error><Code>AccessDenied</Code></Error>",
            "c: quota reached, write to ops@example.org",
            "d: refused @ https://x.example/q?key=SECRET (retried twice)",
            "e: count < 5 and a<b stays",
            "f: HTTP 500 </p> tail",
            "g: timed out @ http://h.example/x?k=SECRET",
        ])
        self.assertEqual(got, [{"source": "a", "why": "HTTP Error 502."}, {"source": "b", "why": "Not what we asked for."},
                               {"source": "c", "why": "Quota reached, write to ops@example.org."},
                               {"source": "d", "why": "Refused (retried twice)"}, {"source": "e", "why": "Count < 5 and a<b stays."},
                               {"source": "f", "why": "HTTP 500."}, {"source": "g", "why": "Timed out."}])
        for x in got:
            self.assertNotIn("SECRET", x["why"])
            self.assertNotIn("http", x["why"])

    def test_brief_carries_data_health_for_the_top_bar(self):
        """Added November 2026: the top bar's readout. Signal statuses as record.json counts them, each source problem of the run
        with its reason (any page text a server sent back cut off), and the cadence the app judges the data's age by."""
        import contract
        b = self.files["brief.json"]
        self.assertEqual(contract.validate(b), [])
        h = b["health"]
        self.assertEqual(h["statuses"], self.files["record.json"]["health"]["statuses"])
        self.assertEqual(sum(h["statuses"].values()), len(self.data["series"]))
        self.assertEqual(h["sources"], contract.failing_sources(self.data.get("errors")))
        self.assertLessEqual(len(h["sources"]), len(self.data.get("errors") or []))     # two names for one source are one entry
        self.assertEqual((h["everyMinutes"], h["lateAfterMinutes"]), (30, 90))
        got = contract.failing_sources(["nga: NGA feed failed earlier this run: HTTP Error 503: Service Unavailable <!DOCTYPE html><html>  (map shows NAVAREA warnings via SeaLagom)",
                                        "msi.nga.mil: no fresh data for 16 days.", "a plain message", "usni: HTTP Error 500 <html><body>oops</body></html>"])
        self.assertEqual(got, [{"source": "nga", "why": "NGA feed failed earlier this run: HTTP Error 503: Service Unavailable (map shows NAVAREA warnings via SeaLagom) "
                                                        "No fresh data for 16 days."},
                               {"source": "", "why": "A plain message."}, {"source": "usni", "why": "HTTP Error 500."}])
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".github", "workflows", "kestrel.yml")) as f:
            self.assertIn("+ 1800 -", f.read())     # the "next" job's 30 minutes, which RUN_EVERY_MIN states

    def test_source_problems_read_as_sentences_without_addresses(self):
        """Review of November 2026: each reason a sentence with a capital, <urlopen error X> unwrapped, a server's HTML page and the
        " @ address" tail gone (an address can carry a key), nothing left as "null" or empty, and one source named twice merged."""
        import contract
        got = contract.failing_sources([
            "x: <urlopen error timed out>",
            "nga: HTTP Error 403: Forbidden <!DOCTYPE html><title>403 (Forbidden)</title> @ https://msi.nga.mil/api/x?key=SECRET",
            "msi.nga.mil: no fresh data for 3 days.",
            "gdelt: HTTP Error 429 @ https://api.gdeltproject.org/q?apikey=SECRET",
            "acled: HTTP Error 500 <HTML><BODY>oops</BODY></HTML>",
            "empty: ", "", None, 5, "fred: ok so far, then <head>junk",
        ])
        self.assertEqual(got, [{"source": "x", "why": "Timed out."},
                               {"source": "nga", "why": "HTTP Error 403: Forbidden. No fresh data for 3 days."},
                               {"source": "gdelt", "why": "HTTP Error 429."},
                               {"source": "acled", "why": "HTTP Error 500."},
                               {"source": "", "why": "5."},
                               {"source": "fred", "why": "Ok so far, then."}])
        for x in got:
            self.assertNotIn("SECRET", x["why"])
            self.assertNotIn("http", x["why"])
            self.assertNotIn("<", x["why"])

    def test_a_bad_event_row_or_tripwire_row_does_not_stop_the_files(self):
        """Review of November 2026: an events.csv row dated "2026-10", a tripwire record row without "last" or with a start that is
        not a date are skipped one by one; a part that still fails (here the run's errors are not a list) is null, logged, and every
        other file is written."""
        import contract
        d = json.loads(json.dumps(self.data))
        end = dt.date.fromisoformat(d["strip_end"])
        e1 = (end - dt.timedelta(days=10)).isoformat()
        d["events"] = {"through": e1, "list": [["2026-10", "iran", "", "x", "month only", False], [e1, "iran", "", "strike", "A recent strike", False]]}
        rec = {"window": 7, "per_theatre": {"airlines": {"iran": {"first": "2024-01-01", "starts": []}},
                                            "tankers": {"iran": {"first": "2024-01-01", "last": end.isoformat(), "starts": ["2026-1", (end - dt.timedelta(days=12)).isoformat()]}}}}
        past = contract.past_events(d, rec)
        self.assertEqual([p["text"] for p in past], ["A recent strike"])
        self.assertEqual(past[0]["tripwires"], {"watched": 1, "started": [{"id": "tankers", "name": next(t["name"] for t in __import__("tells").TELLS if t["id"] == "tankers")}]})
        files = contract.files(d)
        self.assertEqual(contract.validate(files["record.json"]), [])
        d["errors"] = 5
        with tempfile.TemporaryDirectory() as tmp:
            n = contract.write(tmp, d)
            self.assertEqual(n, len(contract.files(d)))
            with open(os.path.join(tmp, "data", "v1", "brief.json")) as f:
                b = json.load(f)
        self.assertIsNone(b["health"])
        self.assertEqual(contract.validate(b), [])

    def test_validate_checks_health_and_past_events(self):
        """Review of November 2026: brief.health and record.past are in the contract's shapes, so a malformed one is caught."""
        import contract
        b = json.loads(json.dumps(self.files["brief.json"]))
        b["health"]["sources"] = ["just a string"]
        b["health"].pop("everyMinutes")
        probs = contract.validate(b)
        self.assertTrue(any("everyMinutes" in p for p in probs) and any("sources[0]" in p for p in probs), probs)
        r = json.loads(json.dumps(self.files["record.json"]))
        r["past"] = [{"date": "2026-10-01"}]
        self.assertTrue(any(p.startswith("record.past[0]: missing") for p in contract.validate(r)))
        r["past"] = None
        self.assertEqual(contract.validate(r), [])

    def test_record_says_what_came_before_past_events(self):
        """Added November 2026: record.json "past", the newest labelled events with the tripwires whose replay covers the date, the
        ones that started an episode 1 to 7 days before (the record's "caught" test), and each group's highest reading in that week
        while the 60-day strips reach back to it."""
        import contract
        d = json.loads(json.dumps(self.data))
        end = dt.date.fromisoformat(d["strip_end"])
        e1, e2 = (end - dt.timedelta(days=10)).isoformat(), "2025-03-01"
        d["events"] = {"through": e1, "list": [[e2, "iran", "", "strike", "An old strike", False], [e1, "iran", "gulf", "strike", "A recent strike", False],
                                              ["2026-01-01", "nowhere", "", "other", "Not a watched theatre", False]]}
        for g in d["theatres"]["iran"]["doms"].values():
            g["h"] = [0.5] * 60
        d["theatres"]["iran"]["doms"]["financial"]["h"][-12] = 2.4            # the day before e1: inside the week
        d["theatres"]["iran"]["doms"]["financial"]["h"][-9] = 4.0             # 2 days after e1: outside it
        d["theatres"]["iran"]["doms"]["logistics"]["h"] = [None] * 60
        rec = {"window": 7, "per_theatre": {
            "airlines": {"iran": {"first": "2024-06-19", "last": end.isoformat(), "starts": [(end - dt.timedelta(days=13)).isoformat()]}},
            "tankers": {"iran": {"first": "2024-06-19", "last": end.isoformat(), "starts": [(end - dt.timedelta(days=10)).isoformat(), "2025-02-25"]}},     # e1's own day does not count
            "departure": {"iran": {"first": "2025-06-01", "last": end.isoformat(), "starts": []}}}}
        past = contract.past_events(d, rec)
        self.assertEqual([p["text"] for p in past], ["A recent strike", "An old strike"])     # newest first; an unknown theatre left out
        new, old = past
        self.assertEqual(new["tripwires"], {"watched": 3, "started": [{"id": "airlines", "name": next(t["name"] for t in __import__("tells").TELLS if t["id"] == "airlines")}]})
        self.assertEqual((new["site"], new["window"]), ("gulf", 7))
        self.assertEqual(new["groups"]["Markets"], 2.4)
        self.assertEqual(new["groups"]["People"], 0.5)
        self.assertIsNone(new["groups"]["Logistics"])
        self.assertEqual(old["tripwires"]["watched"], 2)                # departure's replay starts after it
        self.assertEqual([x["id"] for x in old["tripwires"]["started"]], ["tankers"])
        self.assertEqual(set(old["groups"].values()), {None})            # the strips do not reach back a year
        self.assertEqual(len(contract.past_events(dict(d, events={"list": [[e1, "iran", "", "x", "y", False]] * 40}), rec)), contract.PAST_EVENTS)
        self.assertEqual(contract.past_events(dict(d, events=None), rec), [])
        self.assertEqual(contract.past_events(d, {})[0]["tripwires"], {"watched": 0, "started": []})
        self.assertIn("past", self.files["record.json"])
        self.assertEqual(contract.validate(self.files["record.json"]), [])

    def test_write_lays_out_the_tree(self):
        import contract
        out = tempfile.mkdtemp()
        n = contract.write(out, self.data)
        self.assertEqual(n, len(self.files))
        with open(os.path.join(out, "data", "v1", "brief.json")) as f:
            self.assertEqual(json.load(f)["kind"], "brief")


class TheatreCards(unittest.TestCase):
    """One share card per theatre (share.py), for the page at /kestrel/<theatre>/."""

    @classmethod
    def setUpClass(cls):
        cls.data = dashboard.build_data(run.evaluate(demo.scenario("buildup")), "2026-10-24 01:17 UTC", True, None, None)

    def test_headline_words_level_and_tells(self):
        import share
        self.assertEqual(share.theatre_headline("Iran", "Normal", 0), "Iran reads steady. No tripwires fired this week.")
        self.assertEqual(share.theatre_headline("Yemen", "Elevated", 1), "Yemen reads elevated. One tripwire fired this week.")
        self.assertEqual(share.theatre_headline("Korea", "Odd", 12), "Korea reads steady. Twelve tripwires fired this week.")
        self.assertEqual(share.theatre_headline("Korea", "Odd", 13), "Korea reads steady. 13 tripwires fired this week.")
        self.assertEqual(share.theatre_headline("South Asia (India-Pakistan)", "Watch", 2), "South Asia reads watch. Two tripwires fired this week.")   # the short name, as on the card's name row

    def test_cards_render_for_every_theatre(self):
        import share
        out = tempfile.mkdtemp()
        n = share.write_cards(out, self.data, None)
        self.assertEqual(n, len(C.THEATRES))     # the site card plus one per theatre; the global row has none
        with open(os.path.join(out, "og-card-ukraine.html"), encoding="utf-8") as f:
            card = f.read()
        self.assertIn("khourix.github.io/kestrel/ukraine", card)
        self.assertIn(C.CONTEXT["ukraine"][0], card)
        self.assertIn("24 Oct 2026 · 01:17 UTC", card)

    def test_card_words_the_level_and_counts_as_the_app_does(self):
        import copy
        import share
        d = copy.deepcopy(self.data)
        d["theatres"]["southasia"]["level"] = "Elevated"
        card = share.theatre_card_html(d, None, "southasia")
        _, f = share.theatre_summary(d, "southasia")
        self.assertIn('<div class="name">South Asia<span class="lv" style="color:#ff7438">Elevated</span>', card)
        self.assertIn(f"of {f['scored']} scored", card)
        self.assertIn("tripwires fired<br>this week" if f["tells"] != 1 else "tripwire fired<br>this week", card)
        self.assertNotIn("<b style", card)
        quiet = share.theatre_card_html(self.data, None, "iran")
        self.assertIn('>Steady</span>', quiet)


class Pages(unittest.TestCase):
    """The switch-over (pages.py): the app at the root and a page per address with its own tags. The old page retired on
    7 Dec 2026 (audit S3); its address, classic/, sends its links on like next/."""

    @classmethod
    def setUpClass(cls):
        import contract
        cls.data = dashboard.build_data(run.evaluate(demo.scenario("buildup")), "2026-10-24 01:17 UTC", True, demo.extras("buildup"), None)
        cls.files = contract.files(cls.data)
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "web", "index.html"), encoding="utf-8") as f:
            cls.shell = f.read()

    def _site(self):
        import contract
        site, dist = tempfile.mkdtemp(), tempfile.mkdtemp()
        contract.write(site, self.data)
        os.makedirs(os.path.join(dist, "assets"))
        with open(os.path.join(dist, "index.html"), "w", encoding="utf-8") as f:
            f.write(self.shell.replace("</body>", '<div id="root"></div></body>') if 'id="root"' not in self.shell else self.shell)
        with open(os.path.join(dist, "assets", "app.js"), "w") as f:
            f.write("//")
        return site, dist

    def _read(self, *p):
        with open(os.path.join(*p), encoding="utf-8") as f:
            return f.read()

    def test_font_preloads_come_after_the_base_on_every_address(self):
        """Second review of November 2026: a preload above <base> resolves against the page's address (/kestrel/iran/assets/...),
        a 404, and the font is then fetched twice. Links a build put above the charset move to just after the base; the rest stay."""
        import pages
        import re
        shell = ('<!doctype html><html><head>\n<link rel="preload" as="font" crossorigin href="./assets/switzer-normal-x.woff2">\n'
                 '<meta charset="utf-8">\n<title>Kestrel</title>\n<meta name="description" content="x">\n'
                 '<link rel="icon" href="favicon.svg">\n</head><body><div id="root"></div></body></html>')
        for path in ("", "iran/", "wall/"):
            out = pages.page(shell, path, "T", "D", "https://x/og.jpg", "A")
            base = out.index('<base href="')
            self.assertLess(base, out.index('rel="preload"'))
            self.assertEqual(out.count('rel="preload"'), 1)
            self.assertLess(out.index('<meta charset="utf-8">'), base)
            self.assertIn('<link rel="icon" href="favicon.svg">', out)
            for m in re.finditer(r'(?:href|src)="', out):
                self.assertGreaterEqual(m.start(), base, out[:m.start() + 40])
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "web", "vite.config.ts")) as f:
            self.assertNotIn("head-prepend", f.read())

    def test_switch_over_writes_every_address(self):
        import pages
        site, dist = self._site()
        os.makedirs(os.path.join(site, "og"))
        open(os.path.join(site, "og", "yemen.jpg"), "wb").close()     # the workflow drew Yemen's card, not Iran's
        n = pages.build(site, dist, today=dt.date(2026, 11, 1))
        root = self._read(site, "index.html")
        self.assertIn('id="root"', root)
        self.assertIn('<base href="/kestrel/">', root)
        self.assertIn('<meta property="og:url" content="https://khourix.github.io/kestrel/">', root)
        self.assertIn('og.jpg?v=202610240117"', root)
        self.assertNotIn('noindex', root)
        yemen = self._read(site, "yemen", "index.html")
        self.assertIn("<title>Yemen · Kestrel</title>", yemen)
        self.assertIn('content="https://khourix.github.io/kestrel/og/yemen.jpg?v=202610240117"', yemen)
        self.assertIn('<link rel="canonical" href="https://khourix.github.io/kestrel/yemen/">', yemen)
        self.assertIn('content="https://khourix.github.io/kestrel/og.jpg?v=202610240117"', self._read(site, "iran", "index.html"))
        self.assertIn(C.CONTEXT["ukraine"][0] + ". Ukraine reads", self._read(site, "ukraine", "index.html"))
        for path in ("signals", "ground", "record", "map"):
            self.assertIn('<base href="/kestrel/">', self._read(site, path, "index.html"))
        ground = self._read(site, "ground", "index.html")     # added November 2026: the Ground page, with the site's share image
        self.assertIn("<title>Satellite · Kestrel</title>", ground)
        self.assertIn('<link rel="canonical" href="https://khourix.github.io/kestrel/ground/">', ground)
        self.assertIn('<meta property="og:image" content="https://khourix.github.io/kestrel/og.jpg?v=202610240117">', ground)
        nb = len(self.files["map/live.json"]["bases"])
        self.assertIn((f"{nb} {'base is' if nb == 1 else 'bases are'}" if nb else "Bases are") + " watched on satellite images; most are passed by Sentinel-1 radar every two to three days.", ground)
        bases = [b for b in self.files["map/live.json"]["bases"]]
        if bases:   # K7: a site lives at site/<id>/; its old address opens the same page with site/<id>/ as its canonical address
            old = self._read(site, "base", bases[0]["id"], "index.html")
            self.assertIn("· Kestrel</title>", old)
            self.assertIn(f'<link rel="canonical" href="https://khourix.github.io/kestrel/site/{bases[0]["id"]}/">', old)
            self.assertIn(f'<link rel="canonical" href="https://khourix.github.io/kestrel/site/{bases[0]["id"]}/">',
                          self._read(site, "site", bases[0]["id"], "index.html"))
        self.assertIn('<meta name="robots" content="noindex">', self._read(site, "404.html"))
        self.assertIn("location.replace('../' + location.hash)", self._read(site, "next", "index.html"))
        self.assertTrue(os.path.exists(os.path.join(site, "assets", "app.js")))
        self.assertEqual(self._read(site, "classic", "index.html"), self._read(site, "next", "index.html"))
        # added December 2026 (proposal 28): each theatre's tabs and its signals page, and each signal, answer 200
        iran_ground = self._read(site, "iran", "ground", "index.html")
        self.assertIn("<title>Iran, Sites · Kestrel</title>", iran_ground)
        self.assertIn('<link rel="canonical" href="https://khourix.github.io/kestrel/iran/ground/">', iran_ground)
        self.assertIn("<title>Signals in Iran · Kestrel</title>", self._read(site, "signals", "iran", "index.html"))
        sigs = [x for x in self.files.get("signals/index.json", {}).get("signals", []) if re.fullmatch(r"[\w.-]+", x.get("id", ""))]
        if sigs:
            self.assertIn('<base href="/kestrel/">', self._read(site, "signal", sigs[0]["id"], "index.html"))
        # 6 for each theatre: its page, the four sections with an address of their own and its signals page
        self.assertIn("<title>Iran, Who is involved · Kestrel</title>", self._read(site, "iran", "context", "index.html"))
        self.assertEqual(n, (len(C.THEATRES) - 1) * 6 + 2 * len(bases) + len(sigs) + 8 + 3)   # 8: root, signals, record, map, guide, glossary (the old address), wall, ground
        self.assertEqual(pages.build(site, dist), n)     # a second run on the same site/ writes the same pages

    def test_every_page_carries_the_brief(self):
        """Added December 2026 (audit P8): the run's brief.json is written into each page, escaped, so the board paints without a fetch."""
        import pages
        site, dist = self._site()
        pages.build(site, dist, today=dt.date(2026, 11, 1))
        for path in (("index.html",), ("iran", "index.html"), ("404.html",)):
            text = self._read(site, *path)
            m = re.search(r'<script id="ww-brief" type="application/json">(.*?)</script>', text, re.S)
            self.assertTrue(m, path)
            self.assertNotIn("<", m.group(1))
            self.assertEqual(json.loads(m.group(1))["generated"], json.loads(self._read(site, "data", "v1", "brief.json"))["generated"])

    def test_guide_page_has_its_own_title_and_description(self):
        """Added November 2026 at /kestrel/glossary/; moved to /kestrel/guide/ in December 2026 (audit S5). The old address
        is the same page with /guide/ as its canonical address, and it is left out of the sitemap."""
        import pages
        site, dist = self._site()
        pages.build(site, dist, today=dt.date(2026, 11, 1))
        g = self._read(site, "guide", "index.html")
        self.assertEqual(self._read(site, "glossary", "index.html"), g)
        self.assertNotIn("/glossary/", self._read(site, "sitemap.xml"))
        self.assertIn("/guide/", self._read(site, "sitemap.xml"))
        self.assertIn("<title>Guide · Kestrel</title>", g)
        self.assertIn('<link rel="canonical" href="https://khourix.github.io/kestrel/guide/">', g)
        self.assertIn('<meta property="og:title" content="Guide · Kestrel">', g)
        import html
        self.assertIn(f'<meta name="description" content="{html.escape(pages.GLOSSARY, quote=True)}">', g)
        self.assertIn(f'<meta property="og:description" content="{html.escape(pages.GLOSSARY, quote=True)}">', g)
        self.assertIn('<base href="/kestrel/">', g)
        self.assertNotIn("noindex", g)

    def test_wall_page_has_its_own_title_and_description(self):
        """Added November 2026: /kestrel/wall/, Watch for a spare screen, with its own title and link preview text."""
        import pages, html
        site, dist = self._site()
        pages.build(site, dist, today=dt.date(2026, 11, 1))
        w = self._read(site, "wall", "index.html")
        self.assertIn("<title>Wall · Kestrel</title>", w)
        self.assertIn('<link rel="canonical" href="https://khourix.github.io/kestrel/wall/">', w)
        self.assertIn(f'<meta name="description" content="{html.escape(pages.WALL, quote=True)}">', w)
        self.assertIn('<base href="/kestrel/">', w)

    def test_app_can_be_added_to_the_home_screen(self):
        """The manifest the pages link to: standalone, its start and scope at the site root (/kestrel/ on GitHub Pages), and icons
        for the home screen."""
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(here, "static", "site.webmanifest")) as f:
            m = json.load(f)
        self.assertEqual((m["display"], m["start_url"], m["scope"], m["id"]), ("standalone", "./", "./", "./"))
        self.assertTrue({"192x192", "512x512"} <= {i["sizes"] for i in m["icons"]})
        for i in m["icons"]:
            self.assertTrue(os.path.exists(os.path.join(here, "static", i["src"])), i["src"])
        site, dist = self._site()
        import pages
        pages.build(site, dist, today=dt.date(2026, 11, 1))
        self.assertIn('<link rel="manifest" href="site.webmanifest">', self._read(site, "iran", "index.html"))
        # Android shapes the installed icon itself: a maskable icon fills its shape instead of a padded plain one (audit B3)
        self.assertTrue({"192x192", "512x512"} <= {i["sizes"] for i in m["icons"] if i.get("purpose") == "maskable"})

    def test_search_engines_get_robots_and_a_sitemap_of_the_real_addresses(self):
        """Audit B3: robots.txt and sitemap.xml were 404. Both are written with the pages; the sitemap lists the root, each theatre
        and its tabs and the pages, never the old page, the redirect page or the wall."""
        import xml.etree.ElementTree as ET
        import pages
        site, dist = self._site()
        pages.build(site, dist, today=dt.date(2026, 11, 1))
        robots = self._read(site, "robots.txt")
        self.assertIn("Sitemap: https://khourix.github.io/kestrel/sitemap.xml", robots)
        self.assertIn("Disallow: /kestrel/classic/", robots)
        ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        locs = [e.text for e in ET.parse(os.path.join(site, "sitemap.xml")).getroot().findall("s:url/s:loc", ns)]
        self.assertIn("https://khourix.github.io/kestrel/", locs)
        self.assertIn("https://khourix.github.io/kestrel/iran/", locs)
        self.assertIn("https://khourix.github.io/kestrel/iran/history/", locs)
        self.assertIn("https://khourix.github.io/kestrel/iran/context/", locs)
        self.assertIn("https://khourix.github.io/kestrel/signals/", locs)
        self.assertFalse([u for u in locs if "/classic/" in u or "/next/" in u or "/wall/" in u or "/signal/" in u or "/base/" in u])
        for u in locs:
            path = u.split("/kestrel/", 1)[1]
            self.assertTrue(os.path.isfile(os.path.join(site, path, "index.html")), u)

    def test_data_run_checks_the_contract_and_leaves_the_unit_tests_to_tests_yml(self):
        """Audit P2: the unit tests were 48% of every 30-minute data run. The data run checks every data file against the contract
        instead, and the tests run on push, pull request and once a day."""
        import contract
        root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        run_yml = self._read(root, ".github", "workflows", "kestrel.yml")
        self.assertNotIn("tests/test_kestrel.py", run_yml)
        self.assertIn("contract.py site/data/v1", run_yml)
        tests_yml = self._read(root, ".github", "workflows", "tests.yml")
        for need in ("pull_request:", "schedule:", "push:", "test_kestrel.py"):
            self.assertIn(need, tests_yml)
        site, _ = self._site()
        self.assertEqual(contract.check_dir(os.path.join(site, "data", "v1")), [])
        with open(os.path.join(site, "data", "v1", "brief.json"), "w") as f:
            f.write("{")
        self.assertTrue(any("brief.json" in p for p in contract.check_dir(os.path.join(site, "data", "v1"))))

    def test_workflow_caches_card_fonts_but_never_hands_them_out(self):
        """Added November 2026: the Fontshare files are cached between runs, keyed on the script that fetches them; the cache and
        the fetch may fail without stopping the run, and the fonts stay out of the backup artifact (licence)."""
        here = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        with open(os.path.join(here, ".github", "workflows", "kestrel.yml")) as f:
            wf = f.read()
        cache = wf[wf.index("- name: Cached fonts"):wf.index("- name: Fonts for the share cards")]
        self.assertIn("uses: actions/cache/restore@", cache)
        self.assertIn("id: fonts-cache", cache)
        self.assertIn("continue-on-error: true", cache)
        self.assertIn("key: fonts-${{ hashFiles('web/scripts/fetch-fonts.mjs') }}", cache)
        self.assertIn("web/src/fonts/switzer-*.woff2", cache)
        fetch = wf[wf.index("- name: Fonts for the share cards"):wf.index("run: node web/scripts/fetch-fonts.mjs")]
        self.assertIn("continue-on-error: true", fetch)
        self.assertIn("id: fonts", fetch)
        # review of November 2026: saved only when the script says every file is whole, never a partial first save
        save = wf[wf.index("- name: Keep the fonts for the next run"):wf.index("- name: Fetch, score, render")]
        self.assertIn("uses: actions/cache/save@", save)
        self.assertIn("if: steps.fonts.outputs.complete == 'true'", save)
        self.assertIn("continue-on-error: true", save)
        self.assertIn("key: fonts-${{ hashFiles('web/scripts/fetch-fonts.mjs') }}", save)
        self.assertIn("web/src/fonts/sentient-*.woff2", save)
        self.assertLess(wf.index("run: node web/scripts/fetch-fonts.mjs"), wf.index("- name: Keep the fonts for the next run"))
        with open(os.path.join(here, "web", "scripts", "fetch-fonts.mjs")) as f:
            js = f.read()
        self.assertIn("complete=${got.every(Boolean)}", js)
        self.assertIn("buf.readUInt32BE(8) === buf.length", js)
        self.assertIn("!site/og-fonts/", wf)

    def test_places_get_pages_described_by_their_lead_and_sit_in_the_sitemap(self):
        """K8 (KESTREL_SPEC.md 6.9): each sea lane has its address; a country's and a lane's description is its file's lead; the
        sitemap lists Places, each country's Overview and each lane, never a country's tabs."""
        import xml.etree.ElementTree as ET
        import pages
        site, dist = self._site()
        v1 = os.path.join(site, "data", "v1")
        for rel, obj in (("places.json", {"places": [{"k": "c", "id": "irq", "n": "Iraq"}, {"k": "l", "id": "red_sea", "n": "Red Sea"}]}),
                         ("countries.json", {"countries": [{"id": "irq", "name": "Iraq"}]}),
                         ("country/irq.json", {"lead": "Iraq: not enough to read yet.", "signals": [{"id": "fires", "label": "Fire detections"}]}),
                         ("lane/red_sea.json", {"lead": "Red Sea: 2 incidents in 30 days.", "signals": [{"id": "transits", "label": "Transits"}]})):
            os.makedirs(os.path.dirname(os.path.join(v1, rel)), exist_ok=True)
            with open(os.path.join(v1, rel), "w", encoding="utf-8") as f:
                json.dump(obj, f)
        pages.build(site, dist, today=dt.date(2026, 11, 1))
        lane = self._read(site, "lane", "red_sea", "index.html")
        self.assertIn("<title>Red Sea · Kestrel</title>", lane)
        self.assertIn('<meta property="og:description" content="Red Sea: 2 incidents in 30 days.">', lane)
        self.assertIn('<meta property="og:description" content="Iraq: not enough to read yet.">', self._read(site, "country", "irq", "index.html"))
        self.assertIn('content="Iraq: not enough to read yet."', self._read(site, "country", "irq", "signals", "index.html"))
        ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        locs = {e.text.split("/kestrel/", 1)[1] for e in ET.parse(os.path.join(site, "sitemap.xml")).getroot().findall("s:url/s:loc", ns)}
        self.assertTrue({"places/", "country/irq/", "lane/red_sea/"} <= locs)
        self.assertNotIn("country/irq/signals/", locs)
        # each signal in a place's file has its page (8.7), out of the sitemap, without the inlined brief
        ps = self._read(site, "signal", "fires.irq", "index.html")
        self.assertIn("<title>Iraq: Fire detections · Kestrel</title>", ps)
        self.assertNotIn('id="ww-brief"', ps)
        self.assertIn("<title>Red Sea: Transits · Kestrel</title>", self._read(site, "signal", "transits.red_sea", "index.html"))
        self.assertNotIn("signal/fires.irq/", locs)

    def test_old_page_is_gone_and_its_address_sends_links_on(self):
        """Audit S3 (retired 7 Dec 2026): no template, no renderer, and /kestrel/classic/#iran/signals lands on the app, which
        moves the old hash link to its path."""
        import pages
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.assertFalse(os.path.exists(os.path.join(here, "page.html")))
        self.assertFalse(hasattr(dashboard, "page_html") or hasattr(dashboard, "render"))
        site, dist = self._site()
        pages.build(site, dist, today=dt.date(2026, 12, 8))
        self.assertIn("location.replace('../' + location.hash)", self._read(site, "classic", "index.html"))
        self.assertIn('id="root"', self._read(site, "index.html"))
        self.assertFalse(os.path.exists(os.path.join(site, "series.json")))

    def test_a_broken_shell_leaves_the_site_alone(self):
        import pages
        site, dist = self._site()
        with open(os.path.join(dist, "index.html"), "w") as f:
            f.write("<html><head></head><body></body></html>")
        with self.assertRaises(ValueError):
            pages.build(site, dist)
        self.assertFalse(os.path.exists(os.path.join(site, "index.html")))
        self.assertFalse(os.path.exists(os.path.join(site, "iran")))


class MainGuardIsLast(unittest.TestCase):
    """CI runs this file as a script; a class below the guard would silently never run."""

    def test_no_test_class_after_main_guard(self):
        with open(__file__) as f:
            src = f.read()
        guard = src.rindex('if __name__ == "__main__":')
        self.assertNotIn("\nclass ", src[guard:])


class TelegramPoster(unittest.TestCase):
    """Added November 2026: telegram_post.pick sends key items once, at most DAILY_CAP a day, and nothing on its first run."""
    def _brief(self, n=3, tier="key", day="2026-11-26"):
        return {"theatres": [{"id": "iran", "name": "Iran (and proxies)"}],
                "feed": [{"date": f"{day}T0{i}:00Z", "kind": "tell", "theatre": "iran", "title": f"Wire {i}", "detail": "Tripwire.",
                          "to": {"view": "theatre", "id": "iran"}, "tier": tier} for i in range(n)]}

    def test_first_run_sends_nothing_and_marks_all(self):
        import telegram_post as T
        out, st = T.pick(self._brief(), {}, "2026-11-26")
        self.assertEqual(out, [])
        self.assertEqual(len(st["sent"]), 3)

    def test_sends_new_key_items_once_with_a_link(self):
        import telegram_post as T
        out, st = T.pick(self._brief(), {"sent": [], "day": "2026-11-26", "count": 0}, "2026-11-26")
        self.assertEqual(len(out), 3)
        self.assertTrue(out[0][1].startswith("Iran · Wire 0\nTripwire.\nhttps://khourix.github.io/kestrel/iran/"))
        st["sent"] += [k for k, _ in out]
        again, _ = T.pick(self._brief(), st, "2026-11-26")
        self.assertEqual(again, [])

    def test_an_official_alert_names_its_place_and_links_the_country(self):
        """Added December 2026: an alert row (contract.feed, kind "alert") names a place, not a theatre; two outages on one day
        share a title, so the place is part of the key."""
        import telegram_post as T
        b = {"theatres": [], "feed": [{"date": "2026-12-12", "kind": "alert", "theatre": "", "title": t, "detail": d, "where": w,
                                       "to": {"view": "country", "id": c}, "tier": "key"}
                                      for t, d, w, c in (("Tropical Cyclone X", "GDACS Red alert", "Philippines", "phl"),
                                                         ("Internet outage", "IODA", "Gabon", "gab"), ("Internet outage", "IODA", "Chad", "tcd"))]}
        out, _ = T.pick(b, {"sent": [], "day": "2026-12-12", "count": 0}, "2026-12-12")
        self.assertEqual(len(out), 3)
        self.assertEqual(out[0][1], "Philippines · Tropical Cyclone X\nGDACS Red alert\nhttps://khourix.github.io/kestrel/country/phl/")

    def test_routine_old_and_over_the_cap_are_held(self):
        import telegram_post as T
        self.assertEqual(T.pick(self._brief(tier="routine"), {"sent": []}, "2026-11-26")[0], [])
        self.assertEqual(T.pick(self._brief(day="2026-11-20"), {"sent": []}, "2026-11-26")[0], [])
        out, st = T.pick(self._brief(n=9), {"sent": [], "day": "2026-11-26", "count": 2}, "2026-11-26")
        self.assertEqual(len(out), T.DAILY_CAP - 2)
        self.assertEqual(st["count"], T.DAILY_CAP)
        self.assertEqual(len(T.pick(self._brief(n=9), {"sent": [], "day": "2026-11-25", "count": 6}, "2026-11-26")[0]), T.DAILY_CAP)

    def test_no_secrets_posts_nothing(self):
        import telegram_post as T
        env = {k: os.environ.pop(k) for k in ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID") if k in os.environ}
        try:
            self.assertEqual(T.main(["--brief", "/nonexistent", "--state", "/nonexistent"]), 0)
        finally:
            os.environ.update(env)


class IodaBreaker(unittest.TestCase):
    """Added November 2026: two IODA failures in a row skip the rest of its series in that run, without a request."""
    def test_skips_after_two_failures_and_resets_on_success(self):
        import sources as S
        calls = []
        def bad(*a, **k):
            calls.append(1)
            raise RuntimeError("HTTP Error 504")
        old, S._fetch_ioda = S._fetch_ioda, bad
        S.IODA_DOWN["fails"] = 0
        try:
            for _ in range(2):
                with self.assertRaises(RuntimeError):
                    S.fetch_ioda("IR")
            with self.assertRaisesRegex(RuntimeError, "skipped"):
                S.fetch_ioda("UA")
            self.assertEqual(len(calls), 2)
            S.IODA_DOWN["fails"] = 1
            S._fetch_ioda = lambda *a, **k: [("2026-11-25", 1.0)]
            self.assertEqual(S.fetch_ioda("IR"), [("2026-11-25", 1.0)])
            self.assertEqual(S.IODA_DOWN["fails"], 0)
        finally:
            S._fetch_ioda = old
            S.IODA_DOWN["fails"] = 0



class Phase4GateTest(unittest.TestCase):
    """tools/phase4-gate.py: the test for phase 4 (docs/PER_COUNTRY.md), written down before its first run."""

    @classmethod
    def setUpClass(cls):
        import importlib.util
        spec = importlib.util.spec_from_file_location("phase4gate", os.path.join(os.path.dirname(__file__), "..", "..", "tools", "phase4-gate.py"))
        cls.G = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.G)

    def test_series_that_call_once_per_place_are_found_through_the_functions_they_close_over(self):
        saved = list(catalog.SERIES)
        mk = TestModel._mk
        try:
            catalog.SERIES.append(mk("probe_ioda", (lambda cc: lambda: S.fetch_ioda(cc))("IR")))
            calling, fallback, news, whole = self.G.per_place()
        finally:
            catalog.SERIES[:] = saved
        ids = {i: h for i, h in calling}
        self.assertEqual(ids.pop("probe_ioda"), ["fetch_ioda"])
        self.assertFalse(whole)                       # no ACLED record in the test's history folder: its series still call HAPI
        self.assertTrue(ids and all(i.startswith("acled_") and h == ["fetch_hapi_events"] for i, h in ids.items()), ids)
        self.assertFalse(any(i.startswith("firms_") for i in ids))     # the FIRMS box counts come from the lake's world file
        self.assertEqual(fallback, [])
        self.assertTrue(all(i.startswith("news_") for i, _ in news))
        self.assertFalse(any(i.startswith("ucdp_") for i in ids))     # one world download cut by box is not a call per place

    def test_a_run_counts_against_its_time_limit_only_when_a_job_was_stopped_there(self):
        jobs = {1: [{"started_at": "2026-12-18T21:11:00Z", "completed_at": "2026-12-18T22:06:00Z", "conclusion": "cancelled"}],
                2: [{"started_at": "2026-12-18T10:00:00Z", "completed_at": "2026-12-18T10:50:00Z", "conclusion": "success"},
                    {"started_at": "2026-12-18T10:50:00Z", "completed_at": "2026-12-18T10:56:00Z", "conclusion": "success"}]}
        old = self.G.api
        self.G.api = lambda path: {"jobs": jobs[int(path.split("/runs/")[1].split("/")[0])]}
        try:
            self.assertEqual(self.G.at_limit(1, 55), 55)
            self.assertIsNone(self.G.at_limit(2, 55))     # a 56-minute run: a 50-minute build and its deploy
        finally:
            self.G.api = old



class Gathered(unittest.TestCase):
    """CI runs this file alone, and a second class of one name would silently take the first one's place."""

    def test_every_test_file_is_gathered_here_and_no_two_classes_share_a_name(self):
        here = os.path.dirname(os.path.abspath(__file__))
        own, seen = open(os.path.join(here, os.path.basename(__file__)), encoding="utf-8"), {}
        with own:
            text = own.read()
        for fn in sorted(os.listdir(here)):
            if not re.fullmatch(r"test_\w+\.py", fn) or fn == "test_eventstudy.py":     # that one runs with the monthly refit
                continue
            with open(os.path.join(here, fn), encoding="utf-8") as f:
                for name in re.findall(r"^class (\w+)", f.read(), re.M):
                    self.assertNotIn(name, seen, f"{fn} and {seen.get(name)}")
                    seen[name] = fn
            if fn != os.path.basename(__file__):
                self.assertIn(f"from {fn[:-3]} import *", text)


if __name__ == "__main__":
    unittest.main()
