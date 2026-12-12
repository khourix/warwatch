"""Dated snapshots of public feeds (lake.py). Run with test_warwatch.py.
Fixtures copy the shape of real responses read on 11 December 2026 (GDACS, USGS, WHO, FCDO, Germany, IODA) and the Radar docs."""
import csv
import datetime as dt
import gzip
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import lake as L  # noqa: E402

NOW = dt.datetime(2026, 12, 11, 21, 0, 5, tzinfo=dt.timezone.utc)


def _gdacs_feature(i, level="Green", kind="EQ"):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [157.5, 50.9]},
            "properties": {"eventtype": kind, "eventid": i, "episodeid": i * 10, "alertlevel": level, "country": "Russia",
                           "fromdate": "2026-12-05T13:56:08", "htmldescription": "<b>long</b>", "icon": "x.png", "iconoverall": "y.png",
                           "severitydata": {"severity": 4.9, "severityunit": "M"}}}


class _TmpLake:
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = L.ROOT
        L.ROOT = self.tmp.name

    def tearDown(self):
        L.ROOT = self.old
        self.tmp.cleanup()


class FakeStore:
    def __init__(self, fail=False):
        self.puts, self.fail = [], fail

    def put(self, tag, source, name, gz):
        if self.fail:
            raise RuntimeError("HTTP 502")
        self.puts.append((tag, source, name, gz))


class LakeFetchers(unittest.TestCase):
    def test_gdacs_pages_until_a_short_page_and_trims(self):
        calls = []

        def get(url, **k):
            calls.append(url)
            page = int(url.rsplit("=", 1)[1])
            if "alertlevel=Green;Orange;Red" in url:
                return {"features": [_gdacs_feature(page * 1000 + i) for i in range(100 if page < 3 else 7)]}
            return {"features": [_gdacs_feature(1000, "Orange", "DR")]}
        payload, rows = L.fetch_gdacs(get, NOW)
        self.assertEqual(len(payload["all_levels_7d"]), 207)
        self.assertEqual(len(payload["orange_red_90d"]), 1)
        self.assertEqual(rows, 208)   # the drought is its own event (type DR)
        self.assertIn("fromDate=2026-12-04&toDate=2026-12-11", calls[0])
        self.assertIn("fromDate=2026-09-12", calls[-1])
        p = payload["all_levels_7d"][0]["properties"]
        self.assertNotIn("htmldescription", p)
        self.assertNotIn("icon", p)
        self.assertEqual(p["alertlevel"], "Green")

    def test_gdacs_error_on_first_page_raises_but_not_past_the_end(self):
        def dead(url, **k):
            raise RuntimeError("HTTP Error 503")
        with self.assertRaises(RuntimeError):
            L.fetch_gdacs(dead, NOW)

        def full_then_error(url, **k):
            if url.endswith("pagenumber=1"):
                return {"features": [_gdacs_feature(i) for i in range(100)]}
            raise RuntimeError("no such page")
        payload, rows = L.fetch_gdacs(full_then_error, NOW)
        self.assertEqual(len(payload["all_levels_7d"]), 100)

    def test_usgs_drops_the_generated_time_so_copies_compare(self):
        def get(url, gen=[0], **k):
            gen[0] += 1
            return {"metadata": {"generated": 1797022500000 + gen[0], "count": 2, "title": "USGS"},
                    "features": [{"id": "us7000a", "properties": {"mag": 5.1, "alert": "green"}},
                                 {"id": "us7000b", "properties": {"mag": 6.4, "alert": "yellow"}}]}
        a, rows = L.fetch_usgs(get, NOW)
        b, _ = L.fetch_usgs(get, NOW)
        self.assertEqual(rows, 2)   # the same quakes in both lists count once
        self.assertNotIn("generated", a["4.5_day"]["metadata"])
        self.assertEqual(L.snapshot(a)[1], L.snapshot(b)[1])

    def test_ioda_window_and_error(self):
        seen = []

        def get(url, **k):
            seen.append(url)
            return {"data": [{"location": "asn/131", "start": 1797000000, "duration": 3600, "datasource": "bgp", "score": 12}],
                    "error": None}
        payload, rows = L.fetch_ioda(get, NOW)
        self.assertEqual(rows, 1)
        self.assertEqual(payload["until"] - payload["from"], 2 * 86400)
        self.assertFalse(payload["truncated"])
        self.assertIn("limit=5000", seen[0])
        with self.assertRaisesRegex(RuntimeError, "IODA error"):
            L.fetch_ioda(lambda url, **k: {"data": [], "error": "bad range"}, NOW)

    def test_radar_needs_its_key_and_counts_both_lists(self):
        with self.assertRaises(L.NoKey):
            L.fetch_radar(lambda *a, **k: {}, NOW, token="")
        hdrs = []

        def get(url, headers=None, **k):
            hdrs.append(headers)
            if "annotations/outages" in url:
                return {"success": True, "result": {"annotations": [{"locations": ["UA"], "eventType": "OUTAGE"}] * 3}}
            return {"success": True, "result": {"trafficAnomalies": [{"status": "VERIFIED"}] * 2, "meta": {}}}
        payload, rows = L.fetch_radar(get, NOW, token="t0k")
        self.assertEqual(rows, 5)
        self.assertEqual(set(payload), {"outages", "anomalies"})
        self.assertTrue(all(h["Authorization"].startswith("Bearer ") for h in hdrs))
        with self.assertRaisesRegex(RuntimeError, "Radar"):
            L.fetch_radar(lambda *a, **k: {"success": False, "errors": [{"code": 10000}]}, NOW, token="t0k")

    def test_who_asks_for_the_light_fields_only(self):
        seen = []

        def get(url, **k):
            seen.append(url)
            return {"value": [{"DonId": "2026-DON632", "LastModified": "2026-12-04T20:29:23Z", "Title": "Ebola"}]}
        payload, rows = L.fetch_who(get, NOW)
        self.assertEqual(rows, 1)
        self.assertIn("$select=Id,DonId,UrlName,Title,PublicationDateAndTime,LastModified,Summary", seen[0])
        self.assertIn("$orderby=PublicationDateAndTime%20desc", seen[0])

    def test_fcdo_reads_each_country_and_tolerates_a_few_failures(self):
        kids = [{"base_path": f"/foreign-travel-advice/c{i}", "details": {"country": {"name": f"C{i}", "slug": f"c{i}"}}}
                for i in range(20)]

        def get(url, **k):
            if url == L.FCDO:
                return {"links": {"children": kids + [{"base_path": "/elsewhere"}]}}
            if url.endswith("/c3"):
                raise RuntimeError("HTTP 500")
            return {"title": "X", "public_updated_at": "2026-12-10T09:00:00Z", "updated_at": "2026-12-10T09:00:01Z",
                    "details": {"alert_status": ["avoid_all_travel_to_parts"], "change_description": "Latest update: ...",
                                "parts": [{"body": "x" * 1000}]}}
        payload, rows = L.fetch_travel_uk(get, NOW, sleep=lambda s: None)
        self.assertEqual(rows, 19)
        self.assertEqual(payload["failed"], ["/foreign-travel-advice/c3"])
        c = payload["countries"][0]
        self.assertEqual(c["alert_status"], ["avoid_all_travel_to_parts"])
        self.assertEqual(c["country"]["slug"], "c0")
        self.assertNotIn("parts", c)

        def mostly_down(url, **k):
            if url == L.FCDO:
                return {"links": {"children": kids}}
            raise RuntimeError("HTTP 503")
        with self.assertRaisesRegex(RuntimeError, "20 of 20"):
            L.fetch_travel_uk(mostly_down, NOW, sleep=lambda s: None)

    def test_travel_us_ca_de(self):
        p, rows = L.fetch_travel_us(lambda url, **k: [{"Title": "Ukraine - Level 4: Do Not Travel"}] * 3, NOW)
        self.assertEqual(rows, 3)
        with self.assertRaises(RuntimeError):
            L.fetch_travel_us(lambda url, **k: {"error": "x"}, NOW)
        p, rows = L.fetch_travel_ca(lambda url, **k: {"metadata": {"generated": {"timestamp": 1}, "x": 1},
                                                      "data": {"UA": {"advisory-state": 3}, "FR": {"advisory-state": 0}}}, NOW)
        self.assertEqual(rows, 2)
        self.assertNotIn("generated", p["metadata"])
        p, rows = L.fetch_travel_de(lambda url, **k: {"response": {
            "lastModified": 1797000000, "contentList": ["1", "2"],
            "1": {"countryCode": "UA", "warning": True}, "2": {"countryCode": "FR", "warning": False}}}, NOW)
        self.assertEqual(rows, 2)

    def test_select(self):
        self.assertEqual(L.select("fast"), ["gdacs", "usgs", "ioda", "radar"])
        self.assertIn("travel_uk", L.select("slow"))
        self.assertEqual(L.select("all"), list(L.SOURCES))
        self.assertEqual(L.select("usgs, who_don"), ["usgs", "who_don"])
        with self.assertRaises(SystemExit):
            L.select("nope")


def _gdelt_line(sqldate, cc, adm1, root, quad, arts=3, gs=-5.0, tone=-2.5):
    f = [""] * 58
    f[0], f[1], f[26], f[28], f[29], f[30], f[33], f[34], f[51], f[52] = "1", sqldate, root + "0", root, quad, str(gs), str(arts), str(tone), cc, adm1
    return "\t".join(f)


class LakeSecondWave(unittest.TestCase):
    FIRMS_CSV = ("latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight\n"
                 "48.51,37.99,330.1,0.4,0.4,2026-12-10,0042,N20,VIIRS,h,2.0NRT,290.1,12.5,N\n"
                 "48.62,37.80,320.0,0.4,0.4,2026-12-10,1102,N20,VIIRS,n,2.0NRT,288.0,3.5,D\n"
                 "-12.30,-60.10,310.0,0.4,0.4,2026-12-10,1720,N20,VIIRS,l,2.0NRT,285.0,1.0,D\n"
                 "10.00,10.00,310.0,0.4,0.4,2026-12-09,2350,N20,VIIRS,h,2.0NRT,285.0,9.0,N\n")

    def test_firms_grid_counts_yesterday_per_cell(self):
        rows, n = L.firms_grid(self.FIRMS_CSV, "2026-12-10")
        self.assertEqual(n, 3)                         # the 9 December point is left out
        self.assertEqual(rows[0][:2], [-12.5, -60.25])
        self.assertEqual(rows[1], [48.5, 37.75, 2, 1, 1, 16.0, 12.5])
        with self.assertRaisesRegex(RuntimeError, "not CSV"):
            L.firms_grid("Invalid MAP_KEY.", "2026-12-10")

    def test_firms_needs_its_key_and_never_leaks_it(self):
        f = L.SOURCES["firms_n20"][1]
        with self.assertRaises(L.NoKey):
            f(lambda *a, **k: "", NOW, key="")
        seen = []

        def get(url, **k):
            seen.append(url)
            return self.FIRMS_CSV
        payload, n = f(get, NOW, key="SECRETKEY123")
        self.assertEqual(n, 3)
        self.assertIn("/VIIRS_NOAA20_NRT/world/1/2026-12-10", seen[0])
        self.assertEqual(payload["fields"][0], "lat")

        def boom(url, **k):
            raise RuntimeError("HTTP Error 500 body @ https://firms.modaps.eosdis.nasa.gov/api/area/csv/SECRETKEY123/V")
        with self.assertRaises(RuntimeError) as cm:
            f(boom, NOW, key="SECRETKEY123")
        self.assertNotIn("SECRETKEY", str(cm.exception))
        self.assertIn("500", str(cm.exception))

    def test_scrub_removes_env_keys(self):
        old = os.environ.get("UCDP_TOKEN")
        os.environ["UCDP_TOKEN"] = "tok-abcdef"
        try:
            self.assertEqual(L.scrub("refused tok-abcdef here"), "refused *** here")
        finally:
            if old is None:
                del os.environ["UCDP_TOKEN"]
            else:
                os.environ["UCDP_TOKEN"] = old

    def test_gdelt_counts_by_region_and_root_code(self):
        text = "\n".join([_gdelt_line("20261210", "UP", "UP14", "19", "4"), _gdelt_line("20261210", "UP", "UP14", "19", "4", arts=5, gs=-9.0),
                          _gdelt_line("20261209", "SU", "SU01", "14", "3"), "short\tline"])
        rows, n = L.gdelt_counts(text)
        self.assertEqual(n, 3)
        self.assertEqual(rows[-1], ["20261210", "UP", "UP14", "19", "4", 2, 8, -7.0, -2.5])
        with self.assertRaisesRegex(RuntimeError, "malformed"):
            L.gdelt_counts("a\tb\nc\td")

    def test_gdelt_reads_the_zip_for_yesterday(self):
        import zipfile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("20261210.export.CSV", _gdelt_line("20261210", "UP", "UP14", "19", "4") + "\n")
        urls = []
        payload, n = L.fetch_gdelt(None, NOW, fetch=lambda url: urls.append(url) or buf.getvalue())
        self.assertEqual(urls, ["http://data.gdeltproject.org/events/20261210.export.CSV.zip"])
        self.assertEqual((n, payload["day"], payload["file"]), (1, "2026-12-10", "20261210.export.CSV"))

    def test_gdelt_reads_the_day_before_when_yesterday_is_not_out(self):
        import zipfile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("20261209.export.CSV", _gdelt_line("20261209", "UP", "UP14", "19", "4") + "\n")
        urls = []

        def fetch(url):
            urls.append(url)
            if "20261210" in url:
                raise RuntimeError("HTTP 404 @ data.gdeltproject.org")
            return buf.getvalue()
        payload, n = L.fetch_gdelt(None, NOW, fetch=fetch)
        self.assertEqual([u.rsplit("/", 1)[1] for u in urls], ["20261210.export.CSV.zip", "20261209.export.CSV.zip"])
        self.assertEqual((n, payload["day"]), (1, "2026-12-09"))
        with self.assertRaisesRegex(RuntimeError, "HTTP 500"):
            L.fetch_gdelt(None, NOW, fetch=lambda url: (_ for _ in ()).throw(RuntimeError("HTTP 500 @ data.gdeltproject.org")))

    def test_gpsjam_ooni_hdx(self):
        seen = []
        p, n = L.fetch_gpsjam(lambda url, **k: seen.append(url) or "hex,count_good_aircraft,count_bad_aircraft\n841f053ffffffff,30,12\n", NOW)
        self.assertEqual((n, p["cells"][0], p["day"]), (1, ["841f053ffffffff", 30, 12], "2026-12-09"))
        with self.assertRaises(RuntimeError):
            L.fetch_gpsjam(lambda url, **k: "<html>", NOW)
        p, n = L.fetch_ooni(lambda url, **k: seen.append(url) or {"result": [{"probe_cc": "IR", "test_name": "web_connectivity",
                                                                               "anomaly_count": 9, "measurement_count": 50}]}, NOW)
        self.assertEqual(n, 1)
        self.assertIn("axis_x=probe_cc&axis_y=test_name", seen[-1])

        def hdx(url, **k):
            if "package_show" in url:
                return {"result": {"resources": [{"format": "JSON", "url": "u0"}, {"format": "CSV", "url": "https://x/signals.csv", "name": "signals"}]}}
            return "iso3,indicator_id,date\nSDN,ipc,2026-12-01\nHTI,acled,2026-12-03\n"
        p, n = L.fetch_hdx_signals(hdx, NOW)
        self.assertEqual((n, p["rows"][0]["iso3"], p["resource"]), (2, "SDN", "signals"))

    def test_views_finds_the_newest_run_and_follows_pages(self):
        err = ('{"detail":[{"loc":["path","run"],"msg":"value is not a valid enumeration member; permitted: '
               "'d_2021_02_01', 'fatalities001_2022_06_t01', 'fatalities002_2026_10_t01', 'fatalities002_2026_11_t01'\"}]}")
        self.assertEqual(L.views_latest(err), "fatalities002_2026_11_t01")
        self.assertIsNone(L.views_latest("<html>no runs</html>"))
        bodies = {L.VIEWS_API: "<html>index</html>", L.VIEWS_API + "current/cm/sb": err}
        first = L.VIEWS_API + "fatalities002_2026_11_t01/cm/sb?pagesize=1000"
        pages = {first: {"data": [{"isoab": "UKR"}] * 2, "next_page": "p2", "start_date": 557},
                 "p2": {"data": [{"isoab": "SDN"}], "next_page": ""}}
        p, n = L.fetch_views(lambda url, **k: pages[url], NOW, body=lambda url: bodies[url])
        self.assertEqual((n, p["meta"]["start_date"], p["meta"]["run"]), (3, 557, "fatalities002_2026_11_t01"))
        with self.assertRaisesRegex(RuntimeError, "no fatalities run"):
            L.fetch_views(lambda url, **k: {}, NOW, body=lambda url: "nothing")

    def test_ucdp_candidate_finds_the_newest_release(self):
        calls = []

        def get(url, headers=None, **k):
            calls.append(url)
            v = url.split("/gedevents/")[1].split("?")[0]
            if v not in ("26.0.10", "26.0.11"):
                raise RuntimeError("HTTP Error 404")
            if "pagesize=1&" in url:
                return {"Result": [{"id": 1}]}
            page = int(url.rsplit("page=", 1)[1])
            return {"Result": [{"id": page}] * 3, "NextPageUrl": "next" if page == 0 else ""}
        with self.assertRaises(L.NoKey):
            L.fetch_ucdp_candidate(get, NOW, token="")
        p, n = L.fetch_ucdp_candidate(get, NOW, token="t")
        self.assertEqual((p["version"], n), ("26.0.11", 6))
        self.assertTrue(calls[0].endswith("26.0.14?pagesize=1&page=0"))

    def test_reliefweb_needs_an_app_name(self):
        with self.assertRaises(L.NoKey):
            L.fetch_reliefweb(lambda *a, **k: {}, NOW, appname="")
        p, n = L.fetch_reliefweb(lambda url, **k: {"data": [{"id": 1}]}, NOW, appname="warwatch-x")
        self.assertEqual((n, set(p)), (2, {"disasters", "reports"}))

    def test_daily_group(self):
        self.assertEqual(L.select("daily"), ["firms_n20", "firms_n21", "gdelt", "gpsjam", "ooni"])


class LakeCollect(_TmpLake, unittest.TestCase):
    def _with(self, fetch, min_rows=1):
        old = dict(L.SOURCES)
        L.SOURCES.clear()
        L.SOURCES["demo"] = ("fast", fetch, min_rows)
        self.addCleanup(lambda: (L.SOURCES.clear(), L.SOURCES.update(old)))

    def test_snapshot_is_deterministic(self):
        a = L.snapshot({"b": [1, 2], "a": "é"})
        b = L.snapshot({"a": "é", "b": [1, 2]})
        self.assertEqual(a, b)
        self.assertEqual(json.loads(gzip.decompress(a[2])), {"a": "é", "b": [1, 2]})

    def test_store_then_skip_unchanged_then_store_change(self):
        state = {"rows": [1, 2, 3]}
        self._with(lambda get, now: ({"rows": list(state["rows"])}, len(state["rows"])))
        st = FakeStore()
        tried, code = L.collect(["demo"], store=st, now=NOW, log=lambda *a: None)
        self.assertEqual(code, 0)
        self.assertEqual(len(st.puts), 1)
        tag, source, name, gz = st.puts[0]
        self.assertEqual(tag, "lake-demo-2026-12")
        self.assertEqual(name, "demo-20261211T210005Z.json.gz")
        self.assertEqual(json.loads(gzip.decompress(gz)), {"rows": [1, 2, 3]})
        with open(os.path.join(L.ROOT, "manifest-2026.csv"), newline="") as f:
            rows = list(csv.DictReader(f))
        self.assertEqual(rows[0]["asset"], name)
        self.assertEqual(rows[0]["rows"], "3")
        self.assertEqual(rows[0]["sha256"], L.snapshot({"rows": [1, 2, 3]})[1])

        later = NOW + dt.timedelta(hours=3)
        tried, code = L.collect(["demo"], store=st, now=later, log=lambda *a: None)
        self.assertEqual(len(st.puts), 1)            # same content, nothing uploaded
        self.assertEqual(tried["demo"]["stored"], "unchanged")
        self.assertEqual(tried["demo"]["last_ok"], "2026-12-12T00:00:05Z")

        state["rows"] = [1, 2, 3, 4]
        L.collect(["demo"], store=st, now=later + dt.timedelta(hours=3), log=lambda *a: None)
        self.assertEqual(len(st.puts), 2)
        h = L.health_load()["demo"]
        self.assertEqual(h["state"], "ok")
        self.assertEqual(h["rows"], 4)
        self.assertEqual(h["last_stored"], "2026-12-12T03:00:05Z")

    def test_down_and_empty_are_never_stored_and_keep_the_last_success(self):
        mode = {"m": "ok"}

        def fetch(get, now):
            if mode["m"] == "down":
                raise RuntimeError("HTTP Error 504: Gateway Time-out")
            return ({"rows": []}, 0) if mode["m"] == "empty" else ({"rows": [1]}, 1)
        self._with(fetch)
        st = FakeStore()
        L.collect(["demo"], store=st, now=NOW, log=lambda *a: None)
        mode["m"] = "down"
        tried, code = L.collect(["demo"], store=st, now=NOW + dt.timedelta(hours=3), log=lambda *a: None)
        self.assertEqual(code, 1)                    # every source tried failed
        h = tried["demo"]
        self.assertEqual((h["state"], h["fails"], h["last_ok"]), ("down", 1, "2026-12-11T21:00:05Z"))
        self.assertIn("504", h["error"])
        mode["m"] = "empty"
        tried, _ = L.collect(["demo"], store=st, now=NOW + dt.timedelta(hours=6), log=lambda *a: None)
        self.assertEqual((tried["demo"]["state"], tried["demo"]["fails"]), ("empty", 2))
        self.assertEqual(len(st.puts), 1)
        with open(os.path.join(L.ROOT, "manifest-2026.csv")) as f:
            self.assertEqual(len(f.read().strip().splitlines()), 2)   # header and the one good copy
        mode["m"] = "ok"
        tried, _ = L.collect(["demo"], store=st, now=NOW + dt.timedelta(hours=9), log=lambda *a: None)
        self.assertEqual((tried["demo"]["state"], tried["demo"]["fails"]), ("ok", 0))

    def test_a_failed_upload_is_red_and_leaves_no_manifest_row(self):
        self._with(lambda get, now: ({"rows": [1]}, 1))
        tried, code = L.collect(["demo"], store=FakeStore(fail=True), now=NOW, log=lambda *a: None)
        self.assertEqual(code, 1)
        self.assertTrue(tried["demo"]["error"].startswith("store:"))
        self.assertFalse(os.path.exists(os.path.join(L.ROOT, "manifest-2026.csv")))

    def test_dry_run_writes_nothing_and_is_red_on_any_failure(self):
        self._with(lambda get, now: ({"rows": [1]}, 1))
        tried, code = L.collect(["demo"], dry=True, now=NOW, log=lambda *a: None)
        self.assertEqual((code, tried["demo"]["state"]), (0, "ok"))
        self.assertEqual(os.listdir(L.ROOT), [])
        self._with(lambda get, now: ({"rows": []}, 0))
        tried, code = L.collect(["demo"], dry=True, now=NOW, log=lambda *a: None)
        self.assertEqual(code, 1)

    def test_no_key_is_reported_not_failed(self):
        def nokey(get, now):
            raise L.NoKey("CLOUDFLARE_API_TOKEN is not set")
        self._with(nokey)
        tried, code = L.collect(["demo"], store=FakeStore(), now=NOW, log=lambda *a: None)
        self.assertEqual((code, tried["demo"]["state"]), (0, "nokey"))
        self.assertEqual(L.problems(L.health_load(), NOW + dt.timedelta(days=9)), [])

    def test_check_flags_down_and_stale_sources(self):
        h = {"a": {"group": "fast", "state": "ok", "last_ok": "2026-12-11T20:00:00Z", "fails": 0},
             "b": {"group": "fast", "state": "ok", "last_ok": "2026-12-10T20:00:00Z", "fails": 0},
             "c": {"group": "slow", "state": "down", "last_ok": "2026-12-11T05:00:00Z", "fails": 3, "error": "HTTP 503"},
             "d": {"group": "slow", "state": "down", "last_try": "2026-12-11T20:00:00Z", "fails": 1},
             "e": {"group": "slow", "state": "nokey"}}
        bad = dict(L.problems(h, NOW))
        self.assertEqual(sorted(bad), ["b", "c"])
        self.assertIn("25 h ago", bad["b"])
        self.assertIn("3 tries", bad["c"])
        self.assertEqual(len(L.status_lines(h, NOW)), len(L.SOURCES))


class LakeDue(_TmpLake, unittest.TestCase):
    """GitHub fires crons hours late or not at all, so the 30-minute chain starts lake.yml and `collect due` picks the groups."""

    def at(self, s):
        return dt.datetime.fromisoformat(s).replace(tzinfo=dt.timezone.utc)

    def test_last_slot_follows_the_old_crons(self):
        self.assertEqual(L.last_slot("fast", self.at("2026-12-12T01:42:00")), self.at("2026-12-12T00:37:00"))
        self.assertEqual(L.last_slot("fast", self.at("2026-12-12T00:37:00")), self.at("2026-12-12T00:37:00"))
        self.assertEqual(L.last_slot("fast", self.at("2026-12-12T00:36:59")), self.at("2026-12-11T21:37:00"))
        self.assertEqual(L.last_slot("slow", self.at("2026-12-12T05:00:00")), self.at("2026-12-11T06:07:00"))
        self.assertEqual(L.last_slot("slow", self.at("2026-12-12T06:07:00")), self.at("2026-12-12T06:07:00"))
        self.assertEqual(L.last_slot("daily", self.at("2026-12-12T23:59:00")), self.at("2026-12-12T12:17:00"))

    def test_nothing_tried_means_every_group_is_due(self):
        self.assertEqual(L.due_groups({}, self.at("2026-12-12T01:42:00")), ["fast", "slow", "daily"])

    def test_a_group_is_due_once_per_slot(self):
        h = {"gdacs": {"group": "fast", "last_try": "2026-12-12T00:50:02Z"},
             "usgs": {"group": "fast", "last_try": "2026-12-12T00:50:09Z"},
             "who_don": {"group": "slow", "last_try": "2026-12-11T19:01:00Z"},
             "gdelt": {"group": "daily", "last_try": "2026-12-11T12:40:00Z"}}
        self.assertEqual(L.due_groups(h, self.at("2026-12-12T03:00:00")), [])
        self.assertEqual(L.due_groups(h, self.at("2026-12-12T03:40:00")), ["fast"])
        self.assertEqual(L.due_groups(h, self.at("2026-12-12T06:30:00")), ["fast", "slow"])
        self.assertEqual(L.due_groups(h, self.at("2026-12-12T12:20:00")), ["fast", "slow", "daily"])

    def test_a_late_try_still_counts_for_its_slot(self):
        # the 06:07 slot collected at 19:01 (GitHub ran it 13 hours late): not due again until the next 06:07
        h = {"who_don": {"group": "slow", "last_try": "2026-12-11T19:01:00Z"}}
        self.assertNotIn("slow", L.due_groups(h, self.at("2026-12-12T06:06:00")))
        self.assertIn("slow", L.due_groups(h, self.at("2026-12-12T06:07:00")))

    def test_collect_due_with_nothing_due_fetches_nothing(self):
        now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
        L.health_save({k: {"group": v[0], "last_try": L.stamp(now)} for k, v in L.SOURCES.items()})
        called = []
        old = L.collect
        L.collect = lambda *a, **k: called.append(a) or ({}, 0)
        try:
            out = io.StringIO()
            old_out, sys.stdout = sys.stdout, out
            try:
                code = L.main(["collect", "due"])
            finally:
                sys.stdout = old_out
        finally:
            L.collect = old
        self.assertEqual(code, 0)
        self.assertEqual(called, [])
        self.assertIn("no group is due", out.getvalue())


class LakeGitHubStore(unittest.TestCase):
    def test_makes_a_prerelease_once_then_uploads(self):
        calls = []

        class Resp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def opener(req, timeout=None):
            calls.append((req.get_method(), req.full_url, req.data, dict(req.header_items())))
            if req.get_method() == "GET":
                raise urllib.error.HTTPError(req.full_url, 404, "Not Found", {}, io.BytesIO(b"{}"))
            if "/releases?" in req.full_url or req.full_url.endswith("/releases"):
                return Resp(json.dumps({"id": 77}).encode())
            return Resp(json.dumps({"id": 1, "size": len(req.data)}).encode())
        st = L.GitHubStore("tok", "khourix/warwatch", opener=opener)
        st.put("lake-usgs-2026-12", "usgs", "usgs-20261211T210005Z.json.gz", b"\x1f\x8bdata")
        st.put("lake-usgs-2026-12", "usgs", "usgs-20261212T000005Z.json.gz", b"\x1f\x8bmore")
        methods = [c[0] for c in calls]
        self.assertEqual(methods, ["GET", "POST", "POST", "POST"])   # the release is looked up and made once
        made = json.loads(calls[1][2])
        self.assertEqual((made["tag_name"], made["prerelease"], made["make_latest"]), ("lake-usgs-2026-12", True, "false"))
        self.assertTrue(calls[2][1].startswith("https://uploads.github.com/repos/khourix/warwatch/releases/77/assets?name=usgs-"))
        self.assertEqual(calls[2][3].get("Content-type"), "application/gzip")

    def test_unconfirmed_upload_raises(self):
        class Resp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False
        st = L.GitHubStore("tok", "khourix/warwatch", opener=lambda req, timeout=None: Resp(json.dumps({"id": 5, "size": 1}).encode()))
        with self.assertRaisesRegex(RuntimeError, "not confirmed"):
            st.put("lake-x-2026-12", "x", "x.json.gz", b"12345")

    def test_needs_a_token(self):
        with self.assertRaises(SystemExit):
            L.GitHubStore("", "khourix/warwatch")


if __name__ == "__main__":
    unittest.main()
