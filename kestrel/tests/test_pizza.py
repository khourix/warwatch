"""The pizza places by the Pentagon (pizza.py). The answers here have the shape SerpApi describes; none was read live. Run with
test_kestrel.py."""
import datetime as dt
import os
import sys
import tempfile
import unittest
import urllib.parse
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import catalog  # noqa: E402
import config as C  # noqa: E402
import pizza  # noqa: E402
import run  # noqa: E402
import sources as S  # noqa: E402
import store  # noqa: E402

UTC = dt.timezone.utc
EARLY = dt.datetime(2026, 12, 29, 0, 5, tzinfo=UTC)     # 19:05 on 28 December in Washington
LATE = dt.datetime(2026, 12, 29, 2, 5, tzinfo=UTC)      # 21:05 the same evening


def busy(live=None, usual=40):
    now = {"time": "7 PM", "info": "Usually a little busy", "busyness_score": usual, "current": True}
    if live is not None:
        now["live_busyness_score"] = live
    return {"place_results": {"popular_times": {"current_day": "monday", "graph_results": {
        "sunday": [{"time": "7 PM", "busyness_score": 90}], "monday": [{"time": "6 PM", "busyness_score": 70}, now], "tuesday": []}}}}


class Google:
    """Stands in for sources.get: answers a search with a place and a place with its busyness."""
    def __init__(self, live=(60, 60, 60, 60)):
        self.live, self.asked, self.fail = dict(zip("0123", live)), [], set()

    def __call__(self, url, **kw):
        q = dict(urllib.parse.parse_qsl(url.split("?", 1)[1]))
        what = q["type"] if q["type"] == "search" else q["place_id"]
        if what in self.fail:
            raise RuntimeError(f"HTTP Error 503 {url}")
        self.asked.append(what)
        if what == "search":
            i = next(i for i, p in enumerate(pizza.PLACES) if p[0] in q["q"])
            return {"local_results": [{"title": "Another Pizza", "address": pizza.PLACES[i][2], "place_id": "no"},
                                      {"title": pizza.PLACES[i][0].upper(), "address": pizza.PLACES[i][2] + ", Arlington, VA 22202", "place_id": str(i)}]}
        return busy(self.live[what])


class Pizza(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.google = Google()
        for p in (mock.patch.object(store, "ROOT", self.tmp.name), mock.patch.object(S, "get", self.google),
                  mock.patch.dict(os.environ, {pizza.KEY: "s3cret-key"}), mock.patch.dict(pizza._LAST, clear=True)):
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(self.tmp.cleanup)

    def known(self):
        store.cache_rows_save(pizza.IDS, [[p[0], str(i), "2026-12-20"] for i, p in enumerate(pizza.PLACES)])

    def test_the_live_number_is_read_from_the_current_hour_only(self):
        self.assertEqual(pizza.parse_busy(busy(55)), (55.0, 40.0))
        self.assertIsNone(pizza.parse_busy(busy()))             # Google shows no live number now
        self.assertIsNone(pizza.parse_busy(busy(55, 0)))        # usually closed at this hour
        for empty in ({}, {"place_results": {}}, {"place_results": {"popular_times": {}}}):
            self.assertIsNone(pizza.parse_busy(empty))

    def test_a_reading_needs_two_places_and_is_never_a_guessed_zero(self):
        self.assertEqual(pizza.reading([(60, 40), (20, 40), None, None]), 100.0)
        self.assertEqual(pizza.reading([(0, 40), (0, 40)]), 0.0)        # two places really show nobody
        for few in ([], [None] * 4, [(60, 40), None], [(30, 5), (30, 5)]):
            self.assertIsNone(pizza.reading(few))

    def test_only_the_place_at_the_address_is_taken(self):
        name, word, street = pizza.PLACES[0]
        for r, want in (({"title": name, "address": "1419 S Fern St, Arlington, VA 22202", "place_id": "a"}, "a"),
                        ({"title": name, "address": "3441 Fairfax Dr, Arlington, VA 22201", "place_id": "b"}, ""),
                        ({"title": "Sushi", "address": "1419 S Fern St, Arlington, VA 22202", "place_id": "c"}, "")):
            self.assertEqual(pizza.parse_place({"local_results": [r]}, word, street), want)
            self.assertEqual(pizza.parse_place({"place_results": r}, word, street), want)
        self.assertEqual(pizza.parse_place({}, word, street), "")

    def test_the_slots_follow_washingtons_clock_in_winter_and_summer(self):
        for h, m, want in ((23, 59, None), (0, 0, ("2026-12-28", "early")), (1, 24, ("2026-12-28", "early")), (1, 25, None),
                           (2, 0, ("2026-12-28", "late")), (3, 25, None)):
            day = 28 if h == 23 else 29
            self.assertEqual(pizza.slot_open(dt.datetime(2026, 12, day, h, m, tzinfo=UTC)), want)
        self.assertEqual(pizza.slot_open(dt.datetime(2026, 7, 1, 23, 0, tzinfo=UTC)), ("2026-07-01", "early"))

    def test_each_slot_is_read_once_and_a_place_is_looked_up_once(self):
        pizza.refresh(EARLY)
        self.assertEqual(self.google.asked, ["search", "0", "search", "1", "search", "2", "search", "3"])
        pizza.refresh(EARLY + dt.timedelta(minutes=30))         # the next build finds the slot taken
        pizza.refresh(EARLY + dt.timedelta(hours=1, minutes=25))    # and no slot is open here
        self.assertEqual(len(self.google.asked), 8)
        self.google.live = dict.fromkeys("0123", 20)
        pizza.refresh(LATE)
        self.assertEqual(self.google.asked[8:], ["0", "1", "2", "3"])
        self.assertEqual(pizza.daily(), [("2026-12-28", 100.0)])        # 150 early and 50 late, on Washington's date
        self.assertEqual(pizza.used(store.cache_rows(pizza.READS), LATE), 12)

    def test_too_few_live_places_is_an_answer_and_is_not_asked_again(self):
        self.known()
        self.google.live = {"0": 60, "1": None, "2": None, "3": None}
        pizza.refresh(EARLY)
        pizza.refresh(EARLY + dt.timedelta(minutes=30))
        self.assertEqual(len(self.google.asked), 4)
        self.assertEqual((pizza.daily(), store.cache_rows(pizza.READS)[0][3:]), ([], ["4", "1", "", "none"]))

    def test_a_failure_is_said_and_the_next_build_asks_again(self):
        self.known()
        self.google.fail = {"1", "2", "3"}
        with self.assertRaises(RuntimeError) as e:
            pizza.refresh(EARLY)
        self.assertNotIn("s3cret-key", str(e.exception))
        self.assertEqual(self.google.asked, ["0"])              # and the fourth is left once two have failed
        self.google.fail = {"3"}                                # one place down does not cost the evening
        pizza.refresh(EARLY + dt.timedelta(minutes=30))
        self.assertEqual(pizza.daily(), [("2026-12-28", 150.0)])
        self.assertEqual(pizza.used(store.cache_rows(pizza.READS), EARLY), 4)
        kept = [r for name in (pizza.READS, pizza.IDS) for r in store.cache_rows(name)]
        self.assertNotIn("s3cret-key", str(kept))

    def test_an_error_inside_the_answer_is_a_failure_but_an_unknown_place_is_not(self):
        with mock.patch.object(S, "get", return_value={"error": "Your account s3cret-key has run out of searches."}):
            with self.assertRaisesRegex(RuntimeError, r"account \*\*\* has run out"):
                pizza._ask({"type": "place"})
        with mock.patch.object(S, "get", return_value={"error": "Google hasn't returned any results for this query."}) as get:
            with self.assertRaisesRegex(RuntimeError, "only 0 of the 4 places"):
                pizza.refresh(EARLY)
            self.assertEqual(get.call_count, 4)
            with self.assertRaisesRegex(RuntimeError, "only 0 of the 4 places"):    # still said, and not asked again for a week
                pizza.refresh(LATE)
            self.assertEqual(get.call_count, 4)

    def test_a_month_stays_inside_the_free_plan(self):
        now, days = EARLY, 70
        for _ in range(days * 48):
            try:
                pizza.refresh(now)
            except RuntimeError as e:
                self.assertIn("not asked", str(e))
            now += dt.timedelta(minutes=30)
        rows = store.cache_rows(pizza.READS)
        most = max(pizza.used([r for r in rows if r[0] <= t[0]], dt.datetime.strptime(t[0], "%Y-%m-%dT%H:%M").replace(tzinfo=UTC)) for t in rows)
        self.assertLessEqual(most, pizza.MONTH_CAP)
        self.assertLess(pizza.MONTH_CAP, 250)
        self.assertGreaterEqual(len(pizza.daily()), days - 1)       # and no evening is lost to the cap

    def test_the_series_keeps_its_evenings_when_the_service_is_down_and_the_page_says_why(self):
        self.assertRaises(C.Pending, lambda: self._series(EARLY - dt.timedelta(hours=9)))
        self.assertIsNone(pizza.newest())
        self.assertEqual(self._series(EARLY), [("2026-12-28", 150.0)])
        self.assertEqual(pizza.newest(), {"d": "2026-12-28", "v": 150.0})
        self.google.fail = set("0123")
        self.assertEqual(self._series(LATE), [("2026-12-28", 150.0)])
        self.assertRaisesRegex(RuntimeError, "503", pizza.newest)

    def _series(self, now):
        real = pizza.refresh
        with mock.patch.object(pizza, "refresh", lambda: real(now)), mock.patch("builtins.print"):
            return pizza.series()

    def test_it_is_outside_the_score_waits_for_its_key_and_goes_stale(self):
        s = next(s for s in catalog.SERIES if s["id"] == "pizza_busy")
        self.assertEqual((s["scored"], s["untested"], s["cached"], s["needs"]), (False, True, True, ["SERPAPI_KEY"]))
        self.assertFalse(any(x["id"] == "pizza_index" for x in catalog.SERIES))
        with mock.patch.dict(os.environ):
            del os.environ[pizza.KEY]
            with mock.patch("builtins.print"):
                rec = run.collect(only=["pizza_busy"])[0]
        self.assertEqual((rec["status"], rec["error"], self.google.asked), ("awaiting_key", "needs SERPAPI_KEY", []))
        age, limit, _ = run.data_age(s, [("2026-12-20", 100.0)], EARLY)
        self.assertGreater(age, limit)      # eight days without a reading: shown but too old, though every build "succeeded"


if __name__ == "__main__":
    unittest.main()
