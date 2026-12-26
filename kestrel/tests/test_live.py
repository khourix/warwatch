"""The live lane's Python side (live/): its tables are Kestrel's own, and the trial's verdict is worked out right.
The lane itself is TypeScript, tested in live/tests/ by .github/workflows/live.yml."""
import contextlib
import datetime as dt
import importlib.util
import io
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LIVE = os.path.join(ROOT, "live")
sys.path.insert(0, os.path.join(ROOT, "kestrel"))


def _load(name):
    spec = importlib.util.spec_from_file_location("live_" + name, os.path.join(LIVE, name + ".py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


class TestLiveTables(unittest.TestCase):
    def test_tables_are_current(self):
        T = _load("tables")
        with open(os.path.join(LIVE, "src", "tables.json"), encoding="utf-8") as f:
            self.assertTrue(f.read() == T.text(), "live/src/tables.json is behind Kestrel's tables: run python3 live/tables.py")

    def test_one_place_in_one_theatre(self):
        import config as C
        with open(os.path.join(LIVE, "src", "tables.json"), encoding="utf-8") as f:
            t = json.load(f)
        self.assertEqual([b[0] for b in t["boxes"]], list(C.BOXES), "the first box that holds a point wins, so the order counts")
        self.assertEqual({t["theatre"][c] for c in ("IL", "UA", "TW", "YE")}, {"israel", "ukraine", "taiwan", "yemen"})


def _health(**day):
    d = {"rounds": 5760, "gap": 20, "live": {"mil": 1.0, "news": 0.5}, "load": {"rows": 20000, "calls": 6000, "asked": 30000, "heard": 40000}}
    d.update(day)
    return {"ok": True, "lane": "trial", "awake": "a", "starts": 1, "round": "r", "streams": {"sirens": {"open": True, "heard": 3}},
            "feeds": [{"id": "mil", "status": "live"}, {"id": "news", "status": "late", "err": "HTTP 403"}],
            "days": {"2026-12-25": d, "2026-12-26": {"rounds": 10, "gap": 0, "live": {}, "load": {}}}}


class TestLiveTrial(unittest.TestCase):
    def setUp(self):
        self.T = _load("trial")

    def test_a_good_day_passes_and_names_the_slow_feeds(self):
        out, ok = self.T.report(_health())
        self.assertTrue(ok, out)
        self.assertIn("  news: live 50% of the day", out)
        self.assertTrue(any("HTTP 403" in x for x in out))

    def test_after_a_deploy_it_waits_for_the_first_round(self):
        new, ran = dict(_health(), ok=False), _health()
        ran["feeds"].append({"id": "raids", "status": "off"})
        with mock.patch.object(self.T, "health", side_effect=[OSError(), new, ran]) as asked, mock.patch.object(self.T.time, "sleep"), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(self.T.main(["https://x.example", "--first"]), 0)
        self.assertEqual(asked.call_count, 3)
        self.assertIn("1 of 2 feeds live now", out.getvalue(), "one without its key is not counted")

    def test_99_percent_is_the_line(self):
        self.assertTrue(self.T.report(_health(rounds=5703))[1])
        out, ok = self.T.report(_health(rounds=5701))
        self.assertFalse(ok)
        self.assertIn("FAIL  up less than 99% of the day", out)

    def test_over_a_free_limit_fails(self):
        self.assertFalse(self.T.report(_health(load={"rows": 100001, "calls": 6000}))[1])
        self.assertFalse(self.T.report(_health(load={"rows": 1, "calls": 6000, "heard": 1_900_000}))[1], "20 stream messages count as one request")

    def test_a_part_of_a_day_is_not_a_day(self):
        h = _health()
        del h["days"]["2026-12-26"]
        self.assertFalse(self.T.report(h)[1])
        self.assertTrue(self.T.report(h, first=True)[1], "the first reads are judged alone")


NOW = dt.datetime(2026, 12, 28, 10, 5, tzinfo=dt.timezone.utc)
WELL = {"ok": True, "lane": "on", "round": "r", "feeds": [{"id": "mil", "status": "live"}, {"id": "news", "status": "late"}]}


def _totals(day, **more):
    return {"day": day, "rounds": 5760, "gap": 16, "live": {"mil": 0.99}, "nums": {
        "mil.iran": {"mean": 2.5, "lo": 0, "hi": 7, "n": 1440}, "items.raids.ukraine": {"sum": 14, "n": 14}}, **more}


class TestLiveRecord(unittest.TestCase):
    """What the build asks the lane (kestrel/livelane.py)."""

    def setUp(self):
        import livelane
        self.L = livelane
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        env = mock.patch.dict(os.environ, {"KESTREL_LIVE_URL": "https://lane.example/"})
        env.start()
        self.addCleanup(env.stop)
        self.asked = []

    def get(self, health=WELL, first="2026-12-26"):
        def g(url):
            self.asked.append(url)
            if url.endswith("/health"):
                if isinstance(health, Exception):
                    raise health
                return health
            day = url.split("day=")[1]
            if day < first:
                raise RuntimeError("HTTP Error 404: Not Found @ https://lane.example/totals.json")
            return _totals(day)
        return g

    def text(self):
        with open(os.path.join(self.dir.name, "live_daily.csv"), encoding="utf-8") as f:
            return f.read()

    def test_with_no_address_nothing_is_asked(self):
        for v in ("", "  ", "http://plain.example"):
            with mock.patch.dict(os.environ, {"KESTREL_LIVE_URL": v}):
                self.assertEqual(self.L.read(NOW, self.get(), self.dir.name), [])
        self.assertEqual((self.asked, os.listdir(self.dir.name)), ([], []))

    def test_each_whole_day_is_filed_once(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(self.L.read(NOW, self.get(), self.dir.name), [])
        rows = self.text().splitlines()
        self.assertEqual(rows[0], "day,key,value,lo,hi,n")
        self.assertEqual(rows[1:6], ["2026-12-26,lane.rounds,5760,,,", "2026-12-26,lane.gap,16,,,", "2026-12-26,feed.mil,0.99,,,",
                                     "2026-12-26,items.raids.ukraine,14,,,14", "2026-12-26,mil.iran,2.5,0,7,1440"])
        self.assertEqual({r[:10] for r in rows[1:]}, {"2026-12-26", "2026-12-27"}, "today is not whole yet")
        before = self.text()
        self.L.read(NOW, self.get(), self.dir.name)
        self.assertEqual(self.text(), before)

    def test_a_day_that_cannot_be_read_is_asked_again(self):
        def g(url):
            if "12-26" in url:
                raise RuntimeError("HTTP Error 503 @ https://lane.example/totals.json")
            return self.get()(url)
        out = self.L.read(NOW, g, self.dir.name)
        self.assertEqual(out, ["live lane: no usable answer, HTTP Error 503"])
        self.assertEqual(os.listdir(self.dir.name), [], "days are filed in order, so none is skipped")

    def test_trouble_is_reported_and_the_address_is_not(self):
        say = lambda h: self.L.read(NOW, self.get(h, first="2027"), self.dir.name)
        self.assertEqual(say(dict(WELL, ok=False, round="2026-12-28T09:00:00Z")), ["live lane: stopped, last round 2026-12-28T09:00:00Z"])
        self.assertEqual(say(dict(WELL, lane="off")), ["live lane: switched to off, so the app shows no live data"])
        down = dict(WELL, feeds=WELL["feeds"] + [{"id": "sirens", "status": "down"}])
        self.assertEqual(say(down), ["live lane: 1 of 3 live feeds is down: sirens"])
        out = say(RuntimeError("cannot reach https://lane.example/health @ https://lane.example/health"))
        self.assertTrue(out[0].startswith("live lane: no usable answer") and "lane.example" not in out[0], out)

    def test_an_odd_answer_files_nothing_odd(self):
        t = _totals("2026-12-27", nums={"ok": {"sum": 1, "n": 1}, "a,b\n=x": {"sum": 1, "n": 1}, "word": {"sum": "x", "n": 1}, "yes": {"sum": True}})
        self.assertEqual([r[1] for r in self.L.rows_of(t)], ["lane.rounds", "lane.gap", "feed.mil", "ok"])

    def test_nothing_that_scores_reads_the_file(self):
        """The lane never moves a level: only livelane.py itself names its file."""
        K = os.path.join(ROOT, "kestrel")
        users = []
        for f in sorted(os.listdir(K)):
            if f.endswith(".py"):
                with open(os.path.join(K, f), encoding="utf-8") as x:
                    users += [f] if "live_daily" in x.read() else []
        self.assertEqual(users, ["livelane.py"])

if __name__ == "__main__":
    unittest.main()
