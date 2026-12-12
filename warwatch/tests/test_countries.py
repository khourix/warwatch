"""The country table (countries.py, data/countries.csv, docs/COUNTRIES.md). Run with test_warwatch.py.
The build fixtures copy the shape of GeoNames' countryInfo.txt and cities15000.txt and of the lake's travel snapshots
read on 12 December 2026."""
import csv
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import config as C  # noqa: E402
import countries as K  # noqa: E402

ROWS = K.load()


class CountryTable(unittest.TestCase):
    def test_one_row_per_country_and_unique_codes(self):
        self.assertGreaterEqual(len(ROWS), 245)
        for key in ("iso2", "iso3", "isonum", "fips", "map_name"):
            vals = [r[key] for r in ROWS if r[key]]
            self.assertEqual(len(vals), len(set(vals)), key)
        self.assertEqual(list(ROWS[0]), K.FIELDS)

    def test_every_theatre_country_is_on_the_map(self):
        by = K.index(ROWS, "map_name")
        for t, th in C.THEATRES.items():
            for name in th["countries"]:
                self.assertIn(name, by, (t, name))

    def test_every_hand_written_code_resolves_to_one_country(self):
        iso, fips = K.index(ROWS, "iso2"), K.index(ROWS, "fips")
        for t, slugs in C.FCDO.items():
            for s in slugs:
                self.assertEqual(len(K.fcdo_rows(ROWS, s)), 1, (t, s))
        for t, codes in C.STATE_ISO.items():
            for code in codes:
                hit = K.state_rows(ROWS, code)
                self.assertTrue(hit, (t, code))
                self.assertEqual(hit[0]["name"], C.STATE_NAME[code], code)
        for t, codes in C.GDELT_CC.items():
            for code in codes:
                self.assertIn(code, fips, (t, code))
        for t, p in C.PARTNERS.items():
            for code in p["iso"]:
                self.assertIn(code, iso, (t, code))

    def test_lookups_rebuild_the_hand_written_lists(self):
        """Given a theatre's countries, the table gives back config.py's lists in the same order."""
        fips = K.index(ROWS, "fips")
        for t in C.THEATRES:
            if t in C.FCDO:
                cs = [K.fcdo_rows(ROWS, s)[0]["iso2"] for s in C.FCDO[t]]
                self.assertEqual(K.lookups(ROWS, cs)["fcdo"], C.FCDO[t], t)
            if t in C.STATE_ISO:
                cs = [K.state_rows(ROWS, c)[0]["iso2"] for c in C.STATE_ISO[t]]
                self.assertEqual(K.lookups(ROWS, cs)["state"], C.STATE_ISO[t], t)
            if t in C.GDELT_CC:
                cs = [fips[c]["iso2"] for c in C.GDELT_CC[t]]
                self.assertEqual(K.lookups(ROWS, cs)["gdelt"], C.GDELT_CC[t], t)

    def test_shared_us_codes_put_the_fips_owner_first(self):
        self.assertEqual([r["iso2"] for r in K.state_rows(ROWS, "IS")], ["IL", "PS"])

    def test_boxes_hold_their_capitals(self):
        """Larger countries only: the 50m map draws small islands a few kilometres off. Kiribati's box is its largest
        part, the Line Islands, far from Tarawa (docs/COUNTRIES.md)."""
        for r in ROWS:
            if r["iso2"] == "KI" or not r["lat_min"] or r["cap_lat"] == "" or int(r["population"]) < 1_000_000:
                continue
            b = K.box(r)
            self.assertTrue(b[0] <= float(r["cap_lat"]) <= b[1] and b[2] <= float(r["cap_lon"]) <= b[3], r["iso2"])

    def test_every_row_has_codes_for_the_feeds_that_cover_it(self):
        """Every country of a million people or more has every code. A government does not advise on its own country,
        Puerto Rico is covered under the USA, and Canada covers Palestine on its Israel page."""
        none = {"us_state": {"US", "PR"}, "uk_fcdo": {"GB", "PR"}, "ca_slug": {"CA", "PS"}, "de_id": {"DE", "PR"}}
        big = [r for r in ROWS if int(r["population"]) >= 1_000_000]
        self.assertGreater(len(big), 150)
        for r in big:
            for key in ("fips", "map_name", "lat_min", "cap_lat", "us_state", "uk_fcdo", "ca_slug", "de_id"):
                self.assertEqual(r[key] == "", r["iso2"] in none.get(key, ()), (r["iso2"], key))

def _topo():
    """Two shapes for France 20 degrees apart and a small island 2 degrees off, plus Ashmore and Cartier on 036."""
    sq = lambda x, y, w: [[x, y], [w, 0], [0, w], [-w, 0], [0, -w]]
    return {"type": "Topology", "transform": {"scale": [1, 1], "translate": [0, 0]},
            "arcs": [sq(0, 40, 8), sq(10, 42, 1), sq(30, 0, 4), sq(130, -30, 20), sq(123, -12, 1), sq(20, 42, 1)],
            "objects": {"countries": {"type": "GeometryCollection", "geometries": [
                {"type": "MultiPolygon", "id": "250", "properties": {"name": "France"}, "arcs": [[[0]], [[1]], [[2]]]},
                {"type": "Polygon", "id": "036", "properties": {"name": "Australia"}, "arcs": [[3]]},
                {"type": "Polygon", "id": "036", "properties": {"name": "Ashmore and Cartier Is."}, "arcs": [[4]]},
                {"type": "Polygon", "properties": {"name": "Kosovo"}, "arcs": [[5]]}]}}}


GEONAMES = """# GeoNames country info
#ISO\tISO3\tISO-Numeric\tfips\tCountry\tCapital\tArea(in sq km)\tPopulation\tContinent\ttld\tCurrencyCode\tCurrencyName\tPhone\tPostal Code Format\tPostal Code Regex\tLanguages\tgeonameid\tneighbours\tEquivalentFipsCode
FR\tFRA\t250\tFR\tFrance\tParis\t547030\t66987244\tEU\t.fr\tEUR\tEuro\t33\t\t\tfr\t3017382\tCH,DE,BE\t
AU\tAUS\t036\tAS\tAustralia\tCanberra\t7686850\t24992369\tOC\t.au\tAUD\tDollar\t61\t\t\ten\t2077456\t\t
XK\tXKX\t0\tKV\tKosovo\tPristina\t10908\t1845300\tEU\t.xk\tEUR\tEuro\t\t\t\tsq\t831053\tRS,AL\t
PS\tPSE\t275\tWE\tPalestinian Territory \tEast Jerusalem\t5970\t4569087\tAS\t.ps\tILS\tShekel\t970\t\t\tar\t6254930\tJO,IL,EG\t
IL\tISR\t376\tIS\tIsrael\tJerusalem\t20770\t8883800\tAS\t.il\tILS\tShekel\t972\t\t\the\t294640\tSY,JO,LB,EG,PS\t
GM\tGMB\t270\tGA\tGambia\tBanjul\t11300\t2280102\tAF\t.gm\tGMD\tDalasi\t220\t\t\ten\t2413451\tSN\t
TO\tTON\t776\tTN\tTonga\tNuku'alofa\t748\t103197\tOC\t.to\tTOP\tPa'anga\t676\t\t\tto\t4032283\t\t
CS\tSCG\t891\tYI\tSerbia and Montenegro\tBelgrade\t102350\t10829175\tEU\t.cs\tRSD\tDinar\t381\t\t\tcu\t8505033\tAL,HU\t
"""


def _city(name, cc, lat, lon, pop, alt=""):
    return "\t".join(["1", name, name, alt, str(lat), str(lon), "P", "PPLC", cc, "", "", "", "", "", str(pop)] + [""] * 4)


CITIES = "\n".join([_city("Paris", "FR", 48.853, 2.349, 2138551), _city("Paris", "FR", 46.0, 4.0, 2000),
                    _city("Canberra", "AU", -35.283, 149.128, 367752), _city("Prishtina", "XK", 42.67, 21.17, 161751, "Pristina"),
                    _city("Banjul", "GM", 13.453, -16.578, 34589)])
US = {"advisories": [
    {"Category": ["FR"], "Link": "https://travel.state.gov/x/destination.fra.html", "Title": "France - Level 2"},
    {"Category": ["IS"], "Link": "https://travel.state.gov/x/destination.isr.html", "Title": "Israel - Level 3"},
    {"Category": ["IS"], "Link": "https://travel.state.gov/x/destination.xgz.html", "Title": "Gaza - Level 4"},
    {"Category": ["TA"], "Link": "https://travel.state.gov/x/destination.ton.html", "Title": "Tonga - Level 1"},
    {"Category": ["TN"], "Link": "https://travel.state.gov/x/tonga-travel-advisory.html", "Title": "Tonga - Level 1"},
    {"Category": ["ZZ"], "Link": "https://travel.state.gov/x/atlantis.html", "Title": "Atlantis - Level 1"}]}
UK = {"countries": [{"country": {"name": "France", "slug": "france"}}, {"country": {"name": "The Gambia", "slug": "the-gambia"}},
                    {"country": {"name": "Palestine", "slug": "palestine"}}, {"country": {"name": "Kosovo", "slug": "kosovo"}},
                    {"country": {"name": "Narnia", "slug": "narnia"}}]}
CA = {"data": {"FR": {"eng": {"name": "France", "url-slug": "france"}}, "IL": {"eng": {"name": "Israel", "url-slug": "israel-and-palestine"}}}}
DE = {"response": {"contentList": ["1"], "209524": {"countryCode": "FR"}, "199999": {"countryCode": "FR"}, "5": {"countryCode": "QQ"}}}


class CountryBuild(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.gn, self.cities = os.path.join(self.dir, "countryInfo.txt"), os.path.join(self.dir, "cities15000.txt")
        with open(self.gn, "w") as f:
            f.write(GEONAMES)
        with open(self.cities, "w") as f:
            f.write(CITIES)
        self.rows, self.problems = K.build(self.gn, self.cities, _topo(), US, UK, CA, DE)
        self.by = K.index(self.rows, "iso2")

    def test_reads_geonames_and_drops_codes_that_no_longer_exist(self):
        self.assertEqual(sorted(self.by), ["AU", "FR", "GM", "IL", "PS", "TO", "XK"])
        fr = self.by["FR"]
        self.assertEqual((fr["iso3"], fr["isonum"], fr["fips"], fr["continent"], fr["neighbours"]), ("FRA", "250", "FR", "EU", "CH DE BE"))
        self.assertEqual(self.by["PS"]["name"], "Palestine")
        self.assertEqual(self.by["XK"]["neighbours"], "RS AL")

    def test_capital_is_the_biggest_city_of_that_name(self):
        self.assertEqual((self.by["FR"]["cap_lat"], self.by["FR"]["cap_lon"]), (48.853, 2.349))
        self.assertEqual(self.by["XK"]["cap_lat"], 42.67)   # matched on its other spelling
        self.assertEqual(self.by["TO"]["cap_lat"], "")

    def test_box_keeps_near_shapes_and_drops_far_ones(self):
        self.assertEqual(K.box(self.by["FR"]), (40.0, 48.0, 0.0, 11.0))
        self.assertEqual(self.by["AU"]["map_name"], "Australia")
        self.assertEqual(K.box(self.by["AU"]), (-30.0, -10.0, 130.0, 150.0))
        self.assertEqual(self.by["XK"]["map_name"], "Kosovo")

    def test_advisory_codes(self):
        self.assertEqual(self.by["FR"]["us_state"], "FR")
        self.assertEqual(self.by["PS"]["us_state"], "IS")
        self.assertEqual(self.by["TO"]["us_state"], "TN TA")   # an older page matched by title; the FIPS code goes first
        self.assertEqual((self.by["GM"]["uk_fcdo"], self.by["XK"]["uk_fcdo"]), ("the-gambia", "kosovo"))
        self.assertEqual(self.by["IL"]["ca_slug"], "israel-and-palestine")
        self.assertEqual(self.by["FR"]["de_id"], "199999")
        self.assertEqual(self.problems, ["us:Atlantis", "uk:narnia"])

    def test_json_copy_reads_like_the_text_file(self):
        rows = K.read_geonames(self.gn)
        path = os.path.join(self.dir, "countries.json")
        import json
        with open(path, "w") as f:
            json.dump({k: dict(v, isonumeric=int(v["isonumeric"])) for k, v in rows.items()}, f)
        again, _ = K.build(path, self.cities, _topo(), US, UK, CA, DE)
        self.assertEqual(again, self.rows)

    def test_write_and_load_round_trip(self):
        path = os.path.join(self.dir, "countries.csv")
        K.write(self.rows, path)
        back = K.load(path)
        self.assertEqual([r["iso2"] for r in back], [r["iso2"] for r in self.rows])
        with open(path, newline="") as f:
            self.assertEqual(next(csv.reader(f)), K.FIELDS)

    def test_lookups_for_a_new_theatre(self):
        got = K.lookups(self.rows, ["IL", "PS"])
        self.assertEqual((got["fcdo"], got["state"], got["gdelt"], got["iso"]), (["palestine"], ["IS"], ["IS", "WE"], ["IL", "PS"]))
        self.assertIsNone(got["box"])   # neither is on this fixture's map
        self.assertEqual(K.lookups(self.rows, ["FR", "AU"])["box"], (-30.0, 48.0, 0.0, 150.0))


if __name__ == "__main__":
    unittest.main()
