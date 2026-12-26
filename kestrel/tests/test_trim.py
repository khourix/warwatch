"""The shorter build (December 2026): sources that keep failing are left alone for a while (backoff.py), the retry pass is capped,
market prices are fetched side by side, the share cards are drawn once per slot, and no job pulls every branch. Run with test_kestrel.py."""
import datetime as dt
import json
import os
import re
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import backoff  # noqa: E402
import catalog  # noqa: E402
import drawcards  # noqa: E402
import extras  # noqa: E402
import run  # noqa: E402
import share  # noqa: E402
import sources as S  # noqa: E402
import store  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
T0 = dt.datetime(2026, 12, 24, 12, 0, tzinfo=dt.timezone.utc)
at = lambda minutes: T0 + dt.timedelta(minutes=minutes)


class OwnHistory(unittest.TestCase):
    """Each test gets an empty history folder and a fresh list of failing sources."""

    def setUp(self):
        self.root, store.ROOT = store.ROOT, tempfile.mkdtemp()
        os.makedirs(os.path.join(store.ROOT, "cache"))
        self.before, backoff._NOW[0] = backoff._NOW[0], None

    def tearDown(self):
        store.ROOT, backoff._NOW[0] = self.root, self.before


class LeftAlone(OwnHistory):
    def _build(self, minutes, down=True, key="x"):
        """One build: -> True when the source was asked."""
        led = backoff.start(at(minutes))
        asked = not led.wait(key)
        if asked:
            led.failed(key, "HTTP Error 503") if down else led.ok(key)
        led.save()
        return asked

    def test_a_dead_source_is_asked_less_and_less_but_at_least_every_three_hours(self):
        asked = [m for m in range(0, 24 * 60, 30) if self._build(m)]
        self.assertEqual(asked[:5], [0, 30, 90, 210, 390])                       # next build, then 1, 2, 3 and 3 hours on
        self.assertLessEqual(max(b - a for a, b in zip(asked, asked[1:])), 180)
        self.assertLess(len(asked), 12)                                           # out of 48 builds

    def test_one_good_answer_clears_it(self):
        for m in (0, 30):
            self._build(m)
        self.assertFalse(self._build(60))
        self.assertTrue(self._build(90, down=False))
        self.assertEqual(store.cache_rows(backoff.NAME), [])
        self.assertTrue(self._build(120))

    def test_builds_that_start_a_few_minutes_early_do_not_wait_another_round(self):
        self._build(0), self._build(30)
        self.assertTrue(self._build(86))

    def test_failing_twice_in_one_build_counts_once(self):
        led = backoff.start(T0)
        led.failed("x", "a"), led.failed("x", "b")
        self.assertEqual(led.rows["x"], ["2026-12-24T12:00", "2026-12-24T12:00", 1, "b"])

    def test_a_damaged_list_only_means_the_source_is_asked(self):
        with open(store.cache_path(backoff.NAME), "w") as f:
            f.write("x,yesterday,today,many\ny\n\nz,2026-12-24T10:00,2026-12-24T11:30,4,503\n")
        led = backoff.start(T0)
        self.assertEqual((led.wait("x"), led.wait("y")), ("", ""))
        self.assertIn("next try after 14:30", led.wait("z"))
        self.assertIn("down since 2026-12-24 10:00 UTC", led.wait("z"))

    def test_nothing_is_written_when_nothing_changed(self):
        backoff.start(T0).save()
        self.assertFalse(os.path.exists(store.cache_path(backoff.NAME)))


class TheBuildLeavesDeadSourcesAlone(OwnHistory):
    def setUp(self):
        super().setUp()
        self.calls, self.slept, self.series = [], [], list(catalog.SERIES)
        self.up = set()

    def tearDown(self):
        catalog.SERIES[:] = self.series
        super().tearDown()

    def _mk(self, sid, url=None, **more):
        def fetch():
            self.calls.append(sid)
            if sid in self.up:
                return [("2026-12-23", 1.0), ("2026-12-24", 2.0)]
            raise RuntimeError("HTTP Error 503")
        return dict(dict(id=sid, label=sid, domain="geospatial", theatre="iraq", kind="daily", lag=False, why="", fetch=fetch, direction="up",
                         needs=[], drop=0, url=url or f"https://{sid}.example/", sub="", every=None, scored=True, scale=None), **more)

    def _run(self, series, minutes=0, env=(), only=None):
        """One build at T0 + minutes, with no real waiting. -> {id: record}; self.calls holds what was asked."""
        catalog.SERIES[:] = series
        self.calls.clear(), self.slept.clear()

        class Clock(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return at(minutes)
        keep = {k: v for k, v in os.environ.items() if k not in ("KESTREL_LIVE", "KESTREL_NO_RETRY")}
        with mock.patch.object(run.dt, "datetime", Clock), mock.patch.object(run.time, "sleep", self.slept.append), \
                mock.patch.dict(os.environ, dict(keep, **dict(env)), clear=True):
            return {r["id"]: r for r in run.collect(only)}

    def test_first_failure_is_retried_the_second_is_not_and_then_it_is_left_alone(self):
        store.cache_save("dead", [("2026-12-23", 5.0)])
        s = [self._mk("dead"), self._mk("fine")]
        self.up.add("fine")
        self._run(s)
        self.assertEqual(self.calls, ["dead", "fine", "dead"])          # a new failure still gets its second try
        self._run(s, 30)
        self.assertEqual((self.calls, self.slept), (["dead", "fine"], []))      # asked once, and no minute of waiting for it
        out = self._run(s, 60)
        self.assertEqual(self.calls, ["fine"])
        self.assertEqual((out["dead"]["stale"], out["dead"]["points"]), ("2026-12-23", [("2026-12-23", 5.0)]))   # as for any failure
        self.assertIn("not asked: down since 2026-12-24 12:00 UTC", out["dead"]["error"])
        self.up.add("dead")
        out = self._run(s, 90)
        self.assertEqual((out["dead"]["status"], out["dead"]["stale"], out["dead"]["error"]), ("ok", "", ""))
        self.assertEqual(store.cache_rows(backoff.NAME), [])

    def test_no_copy_means_an_error_never_a_guess(self):
        s = [self._mk("dead")]
        for m in (0, 30):
            self._run(s, m)
        out = self._run(s, 60)
        self.assertEqual((out["dead"]["status"], out["dead"]["points"]), ("error", []))

    def test_a_failure_the_retry_mends_leaves_no_mark(self):
        s = [self._mk("flaky")]
        real = s[0]["fetch"]

        def once():
            try:
                return real()
            finally:
                self.up.add("flaky")
        s[0]["fetch"] = once
        out = self._run(s)
        self.assertEqual((out["flaky"]["status"], self.calls), ("ok", ["flaky", "flaky"]))
        self.assertEqual(store.cache_rows(backoff.NAME), [])

    def test_series_read_from_caches_or_files_are_never_left_alone(self):
        s = [self._mk("cached", cached=True), self._mk("filed", local=True)]
        for m in (0, 30, 60):
            self._run(s, m)
            self.assertEqual(set(self.calls), {"cached", "filed"})
        self.assertEqual(store.cache_rows(backoff.NAME), [])

    def test_the_news_and_slow_jobs_and_a_partial_run_neither_read_nor_write_the_list(self):
        s = [self._mk("dead")]
        for m in (0, 30):
            self._run(s, m)
        kept = store.cache_rows(backoff.NAME)
        for how in (dict(env={"KESTREL_LIVE": "1"}), dict(only={"dead"})):
            self._run(s, 60, **how)
            self.assertEqual(self.calls, ["dead", "dead"], how)
            self.assertEqual(store.cache_rows(backoff.NAME), kept)

    def test_a_series_out_of_time_keeps_its_count(self):
        """A host that is slow, not down, is no reason to leave its series alone for hours."""
        with mock.patch.object(run, "FIRST_BUDGET_S", -1):
            out = self._run([self._mk("late")])
        self.assertIn("the first pass took over", out["late"]["error"])
        self.assertEqual((self.calls, store.cache_rows(backoff.NAME)), ([], []))

    def test_the_retry_pass_stops_at_its_budget_and_says_so_in_the_ledger(self):
        clock = [0.0]
        s = [self._mk(f"d{i}") for i in range(6)]
        with mock.patch.object(run.time, "monotonic", lambda: clock[0]), mock.patch.object(run, "RETRY_BUDGET_S", 100):
            sleep = self.slept
            self.slept = mock.Mock(append=lambda n: clock.__setitem__(0, clock[0] + n), clear=lambda: None)
            try:
                self._run(s)
            finally:
                self.slept = sleep
        self.assertEqual(self.calls[6:], ["d0", "d1", "d2"])        # 60 s, then 20 s after each failure
        with open(os.path.join(store.ROOT, run.BUDGET_LOG)) as f:
            self.assertIn(",build,retry 1 min,,120,d3 d4 d5", f.read())
        self.assertEqual(len(store.cache_rows(backoff.NAME)), 6)    # they did fail, so all six count


class MapFeedsLeftAlone(OwnHistory):
    def setUp(self):
        super().setUp()
        self.cache = dict(extras._CACHE)
        extras._CACHE.clear()

    def tearDown(self):
        extras._CACHE.clear()
        extras._CACHE.update(self.cache)
        super().tearDown()

    def test_nga_is_not_asked_while_it_is_down_and_the_map_keeps_its_stand_in(self):
        extras._CACHE["navwarn"] = [{"id": "9-1/26", "issued": "2026-12-20", "lat": 26.5, "lon": 56.3, "text": "x", "active": True}]
        asked = []
        for m in (0, 30, 60, 90):
            extras._CACHE.pop("nga", None)
            led = backoff.start(at(m))
            with mock.patch.object(extras, "fetch_nga", side_effect=RuntimeError("HTTP Error 503")) as nga:
                errors = []
                got = extras.hazard_layer(errors, today=dt.date(2026, 12, 24))
                asked.append(nga.call_count)
            led.save()
            self.assertEqual([w["id"] for w in got], ["9-1/26"])
            self.assertIn("map shows NAVAREA warnings", errors[0])
        self.assertEqual(asked, [1, 1, 0, 1])


class SideBySide(unittest.TestCase):
    def test_results_keep_their_order_and_a_failure_is_none(self):
        def f(i):
            time.sleep(0.02 * (3 - i % 3))
            if i == 4:
                raise RuntimeError("no")
            return i
        self.assertEqual(S.parallel([lambda i=i: f(i) for i in range(9)]), [0, 1, 2, 3, None, 5, 6, 7, 8])
        self.assertEqual(S.parallel([]), [])

    def test_never_more_than_its_workers_at_once(self):
        busy, most, lock = [0], [0], threading.Lock()

        def f():
            with lock:
                busy[0] += 1
                most[0] = max(most[0], busy[0])
            time.sleep(0.02)
            with lock:
                busy[0] -= 1
        S.parallel([f] * 20, workers=4)
        self.assertEqual(most[0], 4)

    def test_the_layers_time_limit_still_ends_it_and_no_further_call_starts(self):
        started = []

        def hang():
            started.append(1)
            time.sleep(3)
        t = time.monotonic()
        with self.assertRaises(S.TooLong):
            S.bounded(lambda: S.parallel([hang] * 40, workers=4), 1)
        self.assertLess(time.monotonic() - t, 2.5)
        time.sleep(2.5)
        self.assertEqual(len(started), 4)

    def test_markets_come_out_as_before(self):
        """Same markets, same order, same line ending at today's price; a market whose history fails is still listed."""
        poly = [{"q": f"q{i}", "p": 0.1 * i, "vol": 100 - i, "src": "Polymarket", "tok": str(i)} for i in range(1, 5)]
        hist = {"1": [["2026-01-01", 0.5]], "2": [["2999-01-01", 0.4]], "3": []}

        def history(m):
            if m["tok"] == "4":
                raise RuntimeError("down")
            return [list(x) for x in hist[m["tok"]]]
        with mock.patch.object(extras, "fetch_poly", return_value=[dict(m) for m in poly]), \
                mock.patch.object(extras, "fetch_kalshi", return_value=[]), mock.patch.object(extras, "fetch_history", history):
            top = extras.fetch_markets()
        today = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
        self.assertEqual([m["q"] for m in top], ["q1", "q2", "q3", "q4"])
        self.assertEqual(top[0]["h"], [["2026-01-01", 0.5], [today, 0.1]])
        self.assertEqual(top[1]["h"], [[today, 0.2]])
        self.assertTrue(all("h" not in m and "tok" not in m for m in top[2:]))

    def test_a_search_that_fails_drops_only_its_own_markets(self):
        def get(url, **kw):
            if "Hormuz" in url:
                raise RuntimeError("429")
            return {"q": url}
        with mock.patch.object(S, "get", get), mock.patch.object(extras, "parse_poly", lambda p: [{"q": p["q"]}, {"q": "same"}] if p else []):
            got = extras.fetch_poly(queries=("Iran war", "Hormuz", "Taiwan"))
        self.assertEqual(len(got), 3)
        self.assertEqual(got[1]["q"], "same")

    def test_no_wait_after_the_last_try(self):
        slept = []
        with mock.patch.object(S.time, "sleep", slept.append), mock.patch.object(S.urllib.request, "urlopen", side_effect=OSError("down")):
            self.assertRaises(RuntimeError, S.get, "https://x.example/a")
        self.assertEqual(slept, [6, 12])


class CardsOncePerSlot(unittest.TestCase):
    def setUp(self):
        self.site, self.kept, self.shot = tempfile.mkdtemp(), os.path.join(tempfile.mkdtemp(), "og-drawn"), []

    def _card(self, name, text, when="24 Dec 2026 · 12:00 UTC", globe="<path d='M0'/>"):
        with open(os.path.join(self.site, f"og-card-{name}.html"), "w", encoding="utf-8") as f:
            f.write(f'<html><body><svg class="globe">{globe}</svg><div class="chip dim">Yemen<em>{len(globe)}</em></div><h1>{text}</h1>'
                    f'<div class="foot"><span>{when}</span></div></body></html>')

    def _shoot(self, src, dst):
        name = os.path.basename(src)[8:-5]
        self.shot.append(name)
        if name == "bad":
            return False
        with open(src, encoding="utf-8") as f, open(dst, "w", encoding="utf-8") as g:
            g.write(f.read())
        return True

    def _draw(self, slot="a"):
        self.shot.clear()
        got = drawcards.draw(self.site, self.kept, slot, self._shoot)
        return got, sorted(self.shot), sorted(os.listdir(os.path.join(self.site, "og")))

    def test_a_card_is_drawn_again_for_new_words_or_a_new_slot_only(self):
        self._card("iran", "Iran reads steady."), self._card("iraq", "Iraq reads steady.")
        self.assertEqual(self._draw(), ((2, 0, []), ["iran", "iraq"], ["iran.jpg", "iraq.jpg"]))
        self._card("iran", "Iran reads steady.", "24 Dec 2026 · 12:30 UTC", "<path d='M1 1'/>")
        self.assertEqual(self._draw()[:2], ((0, 2, []), []))
        self._card("iran", "Iran reads critical.")
        self.assertEqual(self._draw()[:2], ((1, 1, []), ["iran"]))
        with open(os.path.join(self.site, "og", "iran.jpg")) as f:
            self.assertIn("critical", f.read())
        self.assertEqual(self._draw("b")[0], (2, 0, []))

    def test_a_card_that_fails_is_left_out_and_tried_next_time(self):
        self._card("bad", "x"), self._card("iran", "y")
        self.assertEqual(self._draw(), ((1, 0, ["bad"]), ["bad", "iran"], ["iran.jpg"]))
        self.assertEqual(self._draw()[:2], ((0, 1, ["bad"]), ["bad"]))

    def test_a_place_without_a_card_loses_its_old_one(self):
        self._card("iran", "x"), self._card("country-irq", "y")
        self._draw()
        os.remove(os.path.join(self.site, "og-card-country-irq.html"))
        self._draw()
        self.assertEqual(sorted(os.listdir(self.kept)), ["drawn.json", "iran.jpg"])

    def test_a_damaged_list_or_a_lost_picture_is_drawn_again(self):
        self._card("iran", "x")
        for harm in (lambda: open(os.path.join(self.kept, "drawn.json"), "w").close(), lambda: os.remove(os.path.join(self.kept, "iran.jpg")),
                     lambda: json.dump([1], open(os.path.join(self.kept, "drawn.json"), "w"))):
            self._draw()
            harm()
            self.assertEqual(self._draw()[0], (1, 0, []))

    def test_the_time_on_a_real_card_is_not_one_of_its_words(self):
        """The pattern must go on matching what share.py prints, or every card would be drawn in every build."""
        a, b = (share._when({"generated": g}) for g in ("2026-12-24 12:00 UTC", "2026-12-05 03:30 UTC"))
        self.assertNotEqual(a, b)
        self.assertEqual(drawcards.words(f"<body><h1>x</h1>{a}"), drawcards.words(f"<body><h1>x</h1>{b}"))
        self.assertNotEqual(drawcards.words("<body>x"), drawcards.words("<body>x", ["switzer-normal.woff2"]))


class Workflows(unittest.TestCase):
    def test_no_job_pulls_every_branch(self):
        """A bare "git pull" in a one-commit checkout fetched every branch and most of the repository's past: 95 s of each build."""
        d = os.path.join(REPO, ".github", "workflows")
        for fn in sorted(os.listdir(d)):
            with open(os.path.join(d, fn), encoding="utf-8") as f:
                for line in f:
                    for cmd in re.findall(r"^\s*(?!#).*?(git pull [^&|)]*)", line):
                        self.assertRegex(cmd, r" origin (main|\"\$GITHUB_REF_NAME\")", fn)

    def test_a_build_that_waited_in_the_queue_starts_from_the_newest_commit(self):
        """On 25 December 2026 a queued build began from the commit it was queued with and read the slow tender sources again."""
        with open(os.path.join(REPO, ".github", "workflows", "kestrel.yml"), encoding="utf-8") as f:
            build = f.read().split("\n  build:\n", 1)[1]
        first = build[build.index("actions/checkout@"):]
        self.assertRegex(first, r"\Aactions/checkout@v\d+\n +with:\n +ref: \$\{\{ github\.ref_name \}\}\n")

    def test_the_build_draws_cards_by_slot(self):
        with open(os.path.join(REPO, ".github", "workflows", "kestrel.yml"), encoding="utf-8") as f:
            wf = f.read()
        self.assertIn("key: og-cards-${{ steps.slot.outputs.s }}", wf)
        self.assertIn('drawcards.py site og-drawn "${{ steps.slot.outputs.s }}"', wf)
        self.assertLess(wf.index("- name: Fetch, score, render"), wf.index("drawcards.py"))
        self.assertLess(wf.index("drawcards.py"), wf.index("pages.py site"))      # the pages point at the cards that were drawn


if __name__ == "__main__":
    unittest.main()
