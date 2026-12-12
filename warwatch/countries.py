"""The country table: one row per country, with the code each source files it under. Standard library only.

    python3 warwatch/countries.py build --geonames countryInfo.txt --cities cities15000.txt \\
        --us travel_us.json.gz --uk travel_uk.json.gz --ca travel_ca.json.gz --de travel_de.json.gz
    python3 warwatch/countries.py show IR

`data/countries.csv` is the table. `build` rewrites it from public sources and nothing else:

- GeoNames country info (CC BY 4.0): ISO and FIPS codes, name, continent, capital, population and neighbours.
  Either GeoNames' own countryInfo.txt or a JSON copy of it with the same field names.
- GeoNames cities (cities15000, as .txt or JSON): the capital's position.
- The Natural Earth map in assets/countries-50m.json: the name the map draws and the country's main box.
- The lake's latest travel-advice snapshots (lake-travel_us, _uk, _ca and _de): the code or slug each government
  files the country under.

Only NAME_FIX, UK_SLUG and NO_MAP below are typed by hand, and each line says why. The theatre lookups in config.py
are still hand-written; tests/test_countries.py proves every code they use resolves to one row of this table, which is
the step before generating them from it.

The box is the country's main extent on the map, not every island: the largest shape, then every shape within 8 degrees
of a shape already kept, until nothing more joins. Overseas parts far away (French Guiana, Hawaii) stay out. Longitudes
are clamped to -180..180, so Russia's and Fiji's boxes stop at the antimeridian, and Kiribati's covers only the Line
Islands, its largest part, which leaves its capital Tarawa outside.
"""
import csv
import gzip
import json
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo  # noqa: E402

TABLE = os.path.join(HERE, "data", "countries.csv")
FIELDS = ["iso2", "iso3", "isonum", "fips", "name", "map_name", "continent", "capital", "cap_lat", "cap_lon",
          "lat_min", "lat_max", "lon_min", "lon_max", "neighbours", "population",
          "us_state", "uk_fcdo", "ca_slug", "de_id"]
DROP = {"CS", "AN"}   # GeoNames still lists Serbia and Montenegro and the Netherlands Antilles; neither exists since 2006 and 2010
NAME_FIX = {"PS": "Palestine"}   # GeoNames says "Palestinian Territory"; the map, the UK and the app say Palestine
NO_MAP = {"Kosovo": "XK"}   # the map gives Kosovo no ISO number, since XK is a user-assigned code
UK_SLUG = {   # UK slugs no other name spells
    "naoero": ["NR"],
    "cook-islands-tokelau-and-niue": ["CK", "TK", "NU"],
    "bonaire-sint-eustatius-saba": ["BQ"],
    "st-martin-and-st-barthelemy": ["MF", "BL"],
    "st-helena-ascension-and-tristan-da-cunha": ["SH"],
    "antarctica-british-antarctic-territory": ["AQ"],
    "pitcairn-island": ["PN"],
    "usa": ["US"],
    "federated-states-of-micronesia": ["FM"], "cote-d-ivoire": ["CI"], "cape-verde": ["CV"],
    "st-lucia": ["LC"], "st-vincent-and-the-grenadines": ["VC"], "south-georgia-and-south-sandwich-islands": ["GS"],
}
US_LINK = {"xgz": "PS", "xwb": "PS", "xks": "XK", "xqx": "BQ"}   # State's page codes for Gaza, the West Bank, Kosovo, Saba
US_TITLE = {"French West Indies": ["GP", "MQ", "MF", "BL"]}   # the islands that advisory's own text lists
NEAR = 8.0


def load(path=TABLE):
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def index(rows, key):
    """key -> row, for a column whose values are unique (iso2, iso3, fips, map_name)."""
    return {r[key]: r for r in rows if r[key]}


def state_rows(rows, code):
    """Rows the US travel feed files under `code`. It files Gaza and the West Bank under Israel's IS and Saint Kitts
    and Nevis under North Korea's KN, so a code can name more than one; the row whose FIPS code it is comes first."""
    hits = [r for r in rows if code in r["us_state"].split()]
    return sorted(hits, key=lambda r: r["fips"] != code)


def fcdo_rows(rows, slug):
    return [r for r in rows if r["uk_fcdo"] == slug]


def box(row):
    return tuple(float(row[k]) for k in ("lat_min", "lat_max", "lon_min", "lon_max"))


def lookups(rows, iso2s):
    """The per-theatre lookups config.py writes by hand, generated for a list of countries."""
    by = index(rows, "iso2")
    pick = [by[c] for c in iso2s]
    uniq = lambda xs: list(dict.fromkeys(x for x in xs if x))
    boxes = [box(r) for r in pick if r["lat_min"]]
    return {"fcdo": uniq(r["uk_fcdo"] for r in pick),
            "state": uniq(r["us_state"].split()[0] if r["us_state"] else "" for r in pick),
            "gdelt": uniq(r["fips"] for r in pick),
            "iso": uniq(r["iso2"] for r in pick),
            "box": (min(b[0] for b in boxes), max(b[1] for b in boxes), min(b[2] for b in boxes), max(b[3] for b in boxes))
            if boxes else None}


# ---- build -------------------------------------------------------------------------------------------------------

def slug(text):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text.replace("'", "")).strip("-")


def _open(path):
    return gzip.open(path, "rt", encoding="utf-8") if path.endswith(".gz") else open(path, encoding="utf-8")


def read_geonames(path):
    """GeoNames country info -> {iso2: {...}}, from countryInfo.txt or a JSON copy with GeoNames' field names."""
    with _open(path) as f:
        text = f.read()
    if text.lstrip().startswith(("{", "[")):
        data = json.loads(text)
        items = data.values() if isinstance(data, dict) else data
        return {c["iso"]: c for c in items}
    keys = ["iso", "iso3", "isonumeric", "fips", "name", "capital", "areakm2", "population", "continentcode", "tld",
            "currencycode", "currencyname", "phone", "postalcodeformat", "postalcoderegex", "languages", "geonameid",
            "neighbours", "equivalentfipscode"]
    out = {}
    for line in text.splitlines():
        if line and not line.startswith("#"):
            c = dict(zip(keys, line.split("\t")))
            out[c["iso"]] = c
    return out


def read_capitals(path, countries):
    """{iso2: (lat, lon)} for each capital: the most populous city of that name in that country."""
    with _open(path) as f:
        text = f.read()
    if text.lstrip().startswith(("{", "[")):
        data = json.loads(text)
        cities = [(c["name"], c.get("alternatenames") or [], c["countrycode"], float(c["latitude"]), float(c["longitude"]),
                   int(c.get("population") or 0)) for c in (data.values() if isinstance(data, dict) else data)]
    else:
        cities = []
        for line in text.splitlines():
            p = line.split("\t")
            if len(p) > 14:
                cities.append((p[1], p[3].split(","), p[8], float(p[4]), float(p[5]), int(p[14] or 0)))
    best = {}
    for name, alt, cc, lat, lon, pop in cities:
        cap = (countries.get(cc) or {}).get("capital")
        if cap and (name == cap or cap in alt) and pop >= best.get(cc, (0, 0, -1))[2]:
            best[cc] = (lat, lon, pop)
    return {cc: (lat, lon) for cc, (lat, lon, _) in best.items()}


def map_shapes(topo):
    """{iso2 or ISO number: (map name, box)} from the Natural Earth map."""
    out = {}
    for num, name, rings in geo.countries(topo):
        shapes = []
        for ring in rings:
            ring = geo._unwrap(ring)
            if len(ring) < 3:
                continue
            _, area = geo._area_centroid(ring)
            lons, lats = [p[0] for p in ring], [p[1] for p in ring]
            shapes.append((area, (min(lats), max(lats), min(lons), max(lons))))
        if not shapes:
            continue
        shapes.sort(key=lambda s: -s[0])
        near = lambda s, t: s[0] <= t[1] + NEAR and s[1] >= t[0] - NEAR and s[2] <= t[3] + NEAR and s[3] >= t[2] - NEAR
        kept, rest = [shapes[0][1]], [s[1] for s in shapes[1:]]
        grew = True
        while grew:   # a shape joins when it lies within NEAR degrees of a shape already kept, not of the growing box
            grew = False
            for s in list(rest):
                if any(near(s, t) for t in kept):
                    kept.append(s)
                    rest.remove(s)
                    grew = True
        b = [min(k[0] for k in kept), max(k[1] for k in kept), min(k[2] for k in kept), max(k[3] for k in kept)]
        b = [round(b[0], 2), round(b[1], 2), round(max(-180.0, b[2]), 2), round(min(180.0, b[3]), 2)]
        key = NO_MAP.get(name) or (num.lstrip("0") or num)
        if key and shapes[0][0] > out.get(key, ("", None, -1))[2]:   # Ashmore and Cartier shares Australia's 036
            out[key] = (name, b, shapes[0][0])
    return {k: (name, b) for k, (name, b, _) in out.items()}


def advisory_codes(us, uk, ca, de, names):
    """The four travel feeds -> {iso2: {"us_state", "uk_fcdo", "ca_slug", "de_id"}}. `names` maps iso2 to the names
    the country goes by, which is how a UK slug is matched (the UK feed carries no code)."""
    by3 = {n["iso3"].lower(): iso2 for iso2, n in names.items()}
    spelled = {}
    for iso2, n in names.items():
        for name in n["names"]:
            for s in (slug(name), slug(name).removeprefix("the-")):
                spelled.setdefault(s, set()).add(iso2)
    out = {c: {"us_state": [], "uk_fcdo": "", "ca_slug": "", "de_id": ""} for c in names}
    unmatched = []
    for a in us["advisories"]:
        # Most pages are named by ISO3 code; a few older pages are not, so fall back to the title's country name.
        m = re.search(r"destination\.([a-z0-9]+)\.html", a.get("Link") or "")
        page = m.group(1) if m else ""
        title = (a.get("Title") or "").split(" - ")[0].strip()
        found = [US_LINK.get(page) or by3.get(page)] if (US_LINK.get(page) or by3.get(page)) else (
            US_TITLE.get(title) or sorted(spelled.get(slug(title)) or []))
        if len(found) != 1 and title not in US_TITLE:
            unmatched.append("us:" + title[:40])
            continue
        for iso2 in found:
            for code in a.get("Category") or []:
                if code not in out[iso2]["us_state"]:
                    out[iso2]["us_state"].append(code)
    for iso2, a in out.items():   # the feed sometimes files one country under two codes; its FIPS code goes first
        a["us_state"].sort(key=lambda c: c != names[iso2]["fips"])
    for iso2, c in ca["data"].items():
        if iso2 in out:
            out[iso2]["ca_slug"] = (c.get("eng") or {}).get("url-slug", "")
    ids = {}
    for cid, c in de["response"].items():
        if isinstance(c, dict) and c.get("countryCode") in out:
            ids.setdefault(c["countryCode"], []).append(int(cid))
    for iso2, found in ids.items():
        out[iso2]["de_id"] = str(min(found))
    for c in uk["countries"]:
        s = (c.get("country") or {}).get("slug", "")
        hits = UK_SLUG.get(s) or sorted(spelled.get(s) or spelled.get(s.removeprefix("the-")) or [])
        if len(hits) != 1 and s not in UK_SLUG:
            unmatched.append("uk:" + s + ("" if not hits else " -> " + ",".join(hits)))
            continue
        for iso2 in hits:
            out[iso2]["uk_fcdo"] = s
    return out, unmatched


def build(geonames, cities, topo, us, uk, ca, de):
    """-> (rows, problems). A problem is a feed entry that matched no country, or matched more than one."""
    gn = {k: {f: v.strip() if isinstance(v, str) else v for f, v in c.items()}
          for k, c in read_geonames(geonames).items() if k not in DROP}
    caps = read_capitals(cities, gn)
    shapes = map_shapes(topo)
    names = {}
    for iso2, c in gn.items():
        cand = [c["name"], NAME_FIX.get(iso2, "")]
        cae = (ca["data"].get(iso2) or {}).get("eng") or {}
        cand += [cae.get("name", ""), cae.get("url-slug", "")]
        shape = shapes.get(iso2) or shapes.get(str(int(c["isonumeric"])))
        cand.append(shape[0] if shape else "")
        names[iso2] = {"iso3": c["iso3"], "fips": c["fips"], "names": [n.strip() for n in cand if n.strip()]}
    adv, problems = advisory_codes(us, uk, ca, de, names)
    rows = []
    for iso2, c in sorted(gn.items()):
        shape = shapes.get(iso2) or shapes.get(str(int(c["isonumeric"])))
        lat, lon = caps.get(iso2, ("", ""))
        b = shape[1] if shape else ["", "", "", ""]
        a = adv[iso2]
        rows.append({"iso2": iso2, "iso3": c["iso3"], "isonum": "%03d" % int(c["isonumeric"]), "fips": c["fips"],
                     "name": NAME_FIX.get(iso2, c["name"]), "map_name": shape[0] if shape else "",
                     "continent": c["continentcode"], "capital": c["capital"],
                     "cap_lat": "" if lat == "" else round(lat, 3), "cap_lon": "" if lon == "" else round(lon, 3),
                     "lat_min": b[0], "lat_max": b[1], "lon_min": b[2], "lon_max": b[3],
                     "neighbours": " ".join(n for n in (c.get("neighbours") or "").split(",") if n and n not in DROP),
                     "population": int(c.get("population") or 0),
                     "us_state": " ".join(a["us_state"]), "uk_fcdo": a["uk_fcdo"], "ca_slug": a["ca_slug"], "de_id": a["de_id"]})
    return rows, problems


def write(rows, path=TABLE):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def _json(path):
    with _open(path) as f:
        return json.load(f)


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv[:1] == ["show"] and len(argv) == 2:
        rows = load()
        hit = [r for r in rows if argv[1].upper() in (r["iso2"], r["iso3"], r["fips"]) or argv[1].lower() == r["name"].lower()]
        for r in hit:
            print("\n".join("%-10s %s" % (k, r[k]) for k in FIELDS))
        return 0 if hit else 1
    if argv[:1] == ["build"]:
        opts = dict(zip(argv[1::2], argv[2::2]))
        need = ["--geonames", "--cities", "--us", "--uk", "--ca", "--de"]
        if any(k not in opts for k in need):
            print("countries: build needs " + " ".join(k + " PATH" for k in need), file=sys.stderr)
            return 2
        topo = geo.load()
        if not topo:
            print("countries: no map at " + geo.ASSET, file=sys.stderr)
            return 2
        rows, problems = build(opts["--geonames"], opts["--cities"], topo, _json(opts["--us"]), _json(opts["--uk"]),
                               _json(opts["--ca"]), _json(opts["--de"]))
        write(rows, opts.get("--out", TABLE))
        print("countries: %d rows; %d with a map shape, %d with a capital position; US %d, UK %d, Canada %d, Germany %d"
              % (len(rows), sum(1 for r in rows if r["map_name"]), sum(1 for r in rows if r["cap_lat"] != ""),
                 sum(1 for r in rows if r["us_state"]), sum(1 for r in rows if r["uk_fcdo"]),
                 sum(1 for r in rows if r["ca_slug"]), sum(1 for r in rows if r["de_id"])))
        for p in problems:
            print("countries: unmatched " + p)
        return 0
    print(__doc__.strip().splitlines()[0] + "\nusage: python3 warwatch/countries.py build ... | show CODE", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
