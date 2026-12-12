# The country table

WarWatch covers 17 theatres today, and each one's lookups are typed by hand in `config.py`: the UK
travel-advice slugs, the US advisory codes, the GDELT codes, the boxes. That cannot reach 200
countries. The global monitoring plan replaces the typing with one table, one row per country, that
every theatre's lookups are generated from. This is the table. Nothing reads it yet: the next step
generates the theatre lookups from it, and after that it feeds the country pages.

## What a row holds

`warwatch/data/countries.csv` has 250 rows: every ISO 3166-1 country and territory, plus Kosovo.

| Column | What it is | From |
|---|---|---|
| `iso2`, `iso3`, `isonum` | ISO 3166-1 codes (Kosovo uses the user-assigned XK) | GeoNames |
| `fips` | FIPS 10-4 code, which GDELT files events under | GeoNames |
| `name` | Common name in English (GeoNames' "Palestinian Territory" reads Palestine, as the map and the app say) | GeoNames |
| `map_name` | The name the Natural Earth map draws, and the name `THEATRES` lists | `assets/countries-50m.json` |
| `continent`, `capital`, `population`, `neighbours` | As GeoNames gives them; neighbours are ISO codes | GeoNames |
| `cap_lat`, `cap_lon` | The capital's position: the most populous city of that name in that country | GeoNames cities15000 |
| `lat_min` .. `lon_max` | The main box, in the order `BOXES` uses (see below) | the map |
| `us_state` | The code the US State Department's advisory feed files the country under | lake `travel_us` |
| `uk_fcdo` | The UK's travel-advice slug | lake `travel_uk` |
| `ca_slug` | Canada's travel-advice slug | lake `travel_ca` |
| `de_id` | Germany's Federal Foreign Office content ID | lake `travel_de` |

**The box** is the country's main extent on the map, not every island. It starts from the country's
largest shape and adds every shape within 8 degrees of a shape already kept, until nothing more joins.
Overseas parts far away, such as French Guiana and Hawaii, stay out. Longitudes stay inside
-180..180, so Russia's and Fiji's boxes stop at the antimeridian, and Kiribati's covers only the Line
Islands, its largest part, which leaves Tarawa outside. Fourteen small territories have no shape on
the 50m map and no box.

**The US code** is mostly the FIPS code, but not always. The feed files Switzerland under SR, Guinea-
Bissau under its ISO code GW, and Gaza and the West Bank under Israel's IS. When one code names more
than one row, `state_rows` returns the row whose FIPS code it is first. When the feed files one country
under two codes (Tonga, and the French West Indies advisory), the FIPS code comes first.

Gaps that are correct: no government advises on its own country, Puerto Rico is covered on the USA's
pages, and Canada covers Palestine on its Israel page.

## How it is built

```
python3 warwatch/countries.py build --geonames countryInfo.txt --cities cities15000.txt \
    --us travel_us.json.gz --uk travel_uk.json.gz --ca travel_ca.json.gz --de travel_de.json.gz
```

GeoNames' `countryInfo.txt` and `cities15000.txt` come from download.geonames.org (a JSON copy with
GeoNames' field names also works). The four travel files are the lake's own snapshots, downloaded from
the `lake-travel_*` releases. The build prints any feed entry it could not match to exactly one
country. Three short lists in `countries.py` are typed by hand, and each line says why: UK slugs no
other name spells, two US page codes for places that have no ISO code of their own, and the islands
the French West Indies advisory lists.

The first table was built on 12 December 2026 from the lake's first travel snapshots (stored at 04:25
UTC) and GeoNames' country and city files as the geonamescache 3.0.2 package carries them. Every
advisory entry matched one country.

`python3 warwatch/countries.py show IR` prints one row.

## What the tests prove

`warwatch/tests/test_countries.py`, run with the rest of the suite:

- ISO codes, FIPS codes and map names are unique.
- Every country `THEATRES` lists is on the map under that name.
- Every code `config.py` writes by hand (`FCDO`, `STATE_ISO` with `STATE_NAME`, `GDELT_CC`,
  `PARTNERS`) resolves to one row, and `lookups()` gives back each theatre's list in the same order.
  This is the check that must hold before the hand-written lists are replaced.
- Every country of a million people or more has every column filled, apart from the gaps above.
- Each such country's capital lies inside its box.
- The build reads GeoNames' text and JSON formats alike, matches every feed the way described here,
  and reports what it cannot match.

## Credits

Codes, names, capitals, population and neighbours: [GeoNames](https://www.geonames.org), CC BY 4.0.
Boxes and map names: [Natural Earth](https://www.naturalearthdata.com), public domain. Advisory codes:
the US State Department (US government work), the UK FCDO (Open Government Licence), Global Affairs
Canada (Open Government Licence - Canada) and Germany's Federal Foreign Office open-data service.
