# Every feed per country

December 2026. WarWatch began as seventeen theatres, and nearly every one of its 965 series is a theatre's
own: a box on the map, a list of GDELT codes, a query. The country pages (COUNTRIES.md) cover all 250
countries and territories, but outside the theatres they had only travel advice, official alerts and one
day of GDELT. This is the plan to collect every feed per country first, and only then set the theatres up
again as groups of countries.

## Where each feed stands

Four classes, by what it would take to read the feed for every country.

**A. Already worldwide in the lake.** The lake (LAKE.md) stores whole-world files every day: GDELT's daily
events, VIIRS fire detections from NOAA-20 and NOAA-21, GPSJam's aircraft per H3 cell, OONI's measurements
by country, Cloudflare Radar, the four governments' travel advice, GDACS, WHO outbreak notices, IODA
outages, USGS quakes, VIEWS and the UCDP candidate release. Advice, alerts and the outside forecast were
already on every country page. Phase 1 turns the first four into daily signals per country.

**B. Fetched worldwide, kept for the theatres only.** These feeds already download the whole world in one
call or one file, then keep only what falls in a theatre:

| Family | Series | Feed | What it takes |
|---|---:|---|---|
| Air, Travel, Navigation, Derived | 238 | adsb.lol `/v2/mil`, one global call | count aircraft by the country under them, not by box |
| Events | 119 | GDELT's daily file | read every country's FIPS code, not the theatre list |
| Airspace | 63 | FAA NOTAM bulk feed, GPSJam | place each NOTAM by its flight region's country |
| Satellite | 46 | NASA FIRMS | the lake's whole-world files, as phase 1 does |
| Conflict events, Unrest | 63 | UCDP, HDX HAPI | both are global; group by country |
| Ports | 17 | IMF PortWatch | global; each port has a country |
| Expert | 17 | Crisis Group's CrisisWatch | global, monthly, by country |
| Censorship | 15 | OONI | the lake's whole-world file, as phase 1 does |

**C. One query per place, with a budget.** Google News (17 queries), IODA's per-country signals, Cloudflare
Radar's API by location, Global Fishing Watch by region, Bluesky search, markets and currencies by ticker,
satellite imagery by area. Each needs a call per country, so each needs a rotation that stays inside its
limits (SAM.gov about 10 a day; BigQuery inside the free tier).

**D. Tied to one place.** Israel's and Ukraine's alert sirens, DeepState and WarSpotting, hormuz.now, the
base imagery, the pizza places by the Pentagon. These cannot widen; each stays on its own country's page.

## The phases

1. **Daily signals from the lake (this change).** `kestrel/countrysignals.py` reads each new GDELT,
   FIRMS, GPSJam and OONI file once and appends one value per country and day to
   `kestrel/history/country/<metric>.csv`: news events, material conflict, threats and shows of
   force, fire detections, aircraft heard, the share of aircraft with bad GPS, internet tests, and the share
   of web tests interfered with. Every country page shows them with the last 30 days and, from two weeks
   kept, the usual. Aircraft heard and internet tests now count in "How well WarWatch sees here", so a
   country is graded on three ways of noticing trouble, not on the news alone.
2. **The whole record (this change too).** `kestrel/countrybackfill.py` reads each source's own archive a
   day at a time, newest first, through the lake's own parsers: GDELT's daily files from 1 April 2013,
   OONI's aggregate counts from December 2012 (a month per request), GPSJam's daily files from 14 February
   2022, and FIRMS's world days for NOAA-20 from April 2018 and NOAA-21 from January 2024 (the
   near-real-time set while FIRMS holds the day, its standard archive before), and UCDP's conflict events
   from 1 January 1989 (its yearly release, then the candidate months since, from its public downloads,
   read in one go). The `country-backfill`
   workflow runs it: it starts when the backfill changes on `main`, then the 30-minute chain starts it again
   whenever no run is going, each run stopping itself after 150 minutes, until every source reaches its
   first day. GDELT runs as four jobs by years, its translated feed (from 19 February 2015, 96 files a day)
   as three; FIRMS as one job, one world day at a time with a pause, so the backfill never crowds the lake's
   own use of the key. Country pages then show the last 30 days, the
   last year a week at a time, and the whole record a month at a time, each week or month as its mean per
   day.
3. **Class B for every country.** The engine's air, events, airspace, conflict, ports and expert families
   computed per country from the calls they already make. GDELT 1.0 codes English-language news only, so
   countries reported mostly in other languages read thin (Myanmar had 13 events on 11 December, Mali 2).
   GDELT 2.0's translated feed fixes that and belongs in this phase. The lake has collected it since
   14 December (`gdelt_tr`, LAKE.md), with conflictforecast.org and the JWC listed areas. Every country
   page shows it as two more daily signals, news events and material conflict in other languages, kept
   apart from GDELT 1.0's because its record starts in 2015, not 2013. UCDP's deaths in organised violence
   are a daily signal too, from 1989: the lake's monthly candidate release is a month of days in one file,
   each day marked read, and deaths in state-based conflict and the number of events are stored beside
   them for the escalation labels (phase 5). An event counts in UCDP's own country, or the map's where UCDP
   did not list that country on the day (`countrysignals.UCDP_LATER`: Gaza, which UCDP codes as Israel,
   and the states that split off since 1989); anywhere else the map is too coarse at borders (it puts Goma
   in Rwanda) and puts Crimea in Russia, so UCDP's country is taken. The page's outside forecast adds
   conflictforecast.org's chances of an outbreak beside VIEWS, and says whether the Joint War Committee
   lists the country or the waters off it for marine war risk (COUNTRIES.md). On 15 December the ports and
   expert families followed: IMF PortWatch's port calls by country are a daily signal (the lake's
   `portwatch` file holds five weeks, and each day is written once; the backfill reads it from 2019, a
   week of every country at a time), and Crisis Group's CrisisWatch lists join the outside forecast. Later
   that day, with their keys set, ENTSO-E's electricity load became a daily signal for the 40 European
   countries that report it (the lake's `entsoe` file; no backfill yet), and IOM's DTM displacement rounds
   joined the outside forecast (`dtm`). On 15 December the air family followed: military aircraft per
   country, every country, from adsb.lol's daily archive (the release tars the `adsb-daily` job already
   reads for the theatre counts, `backfill/sources_adsb.py`), not the live `/v2/mil` call, which sees one
   moment. Each aircraft is counted once a day in every country it crossed, by the same map the other signals
   use, in all and by kind (airlift, tanker, ISR, fighter; the page shows all). The job writes
   `history/country/backfill/adsb/`, newest days first, then goes back through the archive with the time
   left, about 45 days a run and two runs a day, to 20 March 2024. Then the airspace family: the FAA's
   international NOTAM load, which the news job already pulls once a day for the theatres (the FAA allows one
   bulk call a day), is counted for every country too (`sources.nms_country_day`). Each NOTAM goes to the
   country of its ICAO location, or of its flight region when the location has no ICAO code
   (`kestrel/icao.py`, the nationality letters of ICAO Doc 7910), and the daily signal "Airspace warnings"
   counts the ones the theatre series counts: issued in the last 30 days and restricting or warning. The FAA's
   archive is not public, so that record starts on the first pull after the change. The conflict and unrest
   family came next: ACLED's events through HDX HAPI, which the theatre series read a country at a time, are
   read a month of every country at a time into the lake (`acled`, sums by country, month and kind only), and
   each country page shows the newest complete month beside the year before it, next to UCDP's count. The
   theatre series stay as they are until the parallel run (phase 5).
4. **Class C on a rotation.** IODA's signals for every country once a day (about 250 calls), Cloudflare
   Radar by location, Google News per country on a rotation, Global Fishing Watch by exclusive economic
   zone. Each feed's budget is set before it is turned on. IODA came first, on 16 December: the
   `country-rotate` job (`kestrel/countryrotate.py`) reads every country, one call each for up to 60 days,
   within 600 calls and 65 minutes a run. A run first brings the record up to yesterday (about 250 calls), then
   goes back with what is left, to 1 January 2024; a window where more than a tenth of the countries failed is
   not written. Country pages show routing and probing as two daily readings, and the build's 30 IODA series
   for 15 theatre countries read the same record instead of calling IODA, which had held up every build on
   13 December. Cloudflare Radar and Google News followed on the same job, for country pages: Radar's web and
   network traffic for the countries read longest ago, 300 calls a run (about 150 countries), each day stored as
   its ratio to the median day of its 28-day answer because Radar scales every answer to its own largest value;
   and Google News, 125 searches a run, one per country and day, for headlines naming the country with words of
   force or crisis. Both are readings: a day not read has no value. On 19 December the build's 45 Radar series
   (web traffic, network flows and web attacks for the same 15 countries) moved to the record too: the build had asked
   Radar for them itself, five 28-day answers a series every build, each answer on its own scale, so the stitched series
   jumped where two answers met. The rotation now reads web attacks as well (`radar_attacks`, one call a country), reads
   the build's 15 countries first, and goes back to 1 January 2024 with what is left of its budget, 600 calls a run for
   traffic and 300 for attacks, each stopping after 15 minutes (about 15 minutes more a run than the 8 it took). The build's Google News theatre series are unchanged: the
   news job still searches once a day per theatre. The same day the build's 15 OONI series and 17 port-call series
   stopped calling OONI's API and PortWatch once per country: they read the record the build fills from the lake's
   whole-world files, the same data (on 19 December their days matched the build's own copies, the OONI shares within
   0.004, the port calls exactly). The build's 17 UK travel-advice series followed: instead of reading 37 countries'
   FCDO pages every build, they count the change times in the lake's daily `travel_uk` file, which keeps them from
   19 December (the same history the pages carry, read up to a day later). On
   18 December the same job added Wikipedia page views: each country's own article on English Wikipedia and in its
   main other languages, found through Wikidata, read from the day after its last row and back to July 2015 on the
   first read (about 450 calls a run, all within one run). The same day UKMTO's incidents at sea, which the build
   already keeps in one list, began to count on the country they happened off (within 200 nautical miles), the record
   rewritten from that list on every build. They belong to sea lanes as much as to countries, so theatres will read
   them by lane in phase 5. The US Maritime Administration's advisories were left out: their page refuses GitHub's
   runners (LAKE.md). Then two satellite readings: night lights in every capital, from the Black Marble tiles the
   `nightlights-daily` job already reads for the map's reference places (about 90 tiles a day more), and nitrogen
   dioxide over every country from Sentinel-5P, one request a day of the world through Copernicus (`countryno2.py`, on
   the `country-rotate` job, back to 1 January 2024). The site list grows alongside: a monthly `sites` job builds candidate sites in every country from
   open lists (Wikidata's military bases, nuclear plants and high dams, WRI's large power plants, NGA's large and medium
   harbours, and the fire site list's refineries and ports), each with its country, all in tier 3 (SITES.md).
   On 19 December the build still read two feeds per place: ACLED's 29 theatre series through HDX HAPI, a country at a
   time, and UCDP's 17 by theatre box in the news job's slow fetch. The lake's ACLED sums by country matched the build's
   series for most theatres and months, but Venezuela's held only about half of Colombia's events in each of the last 13
   months, and Sudan's was 1 to 13% short. The build's call stops at 200,000 rows, and HAPI gives a row for every admin
   area, kind and month, events or not: Colombia's 1,122 municipalities since 2018 come to about 364,000 rows, and Sudan's
   189 localities since 1997 to about 204,000. The call also took more than the 8 minutes the build gives a host. So
   ACLED moved ahead of phase 5 (Anthony's decision, 19 December): the `country-rotate` job keeps ACLED's sums by
   country and month in the record (`countryacled.py`: the lake's newest months, then the older ones read from HAPI a
   month of every country at a time, back to January 1997, about three runs), and once the record runs whole from 1997
   the build's ACLED series are their countries' sums. UCDP's theatre series wait for phase 5. Global Fishing Watch's
   waters boxes and chokepoints stay boxes and become lanes, since the per-country test failed. Markets and currencies
   are read by ticker, not by place.
5. **Theatres as groups of countries.** A theatre becomes a list of countries, plus a box only where it
   watches a sea lane. Its series are its core countries' series, added up; a party or a neighbour counts
   through its own country's chance (decided on 16 December after the phase 3 gate). The country table already
   generates the theatres' code lists (COUNTRIES.md), so the regrouping is a change of definition, not a new
   collector. Signals are scored per country first, and a theatre's level comes from its countries.
   The groups are written down (THEATRES.md): `data/theatres.json` lists each theatre's countries by role
   and its lanes, and `data/event_scope.csv` gives every event where force was used, who used it and which
   lanes it touched. Nothing live reads them until the parallel run. Phase 5a gives every country a 30-day chance in
   shadow first; its labels, evidence, test and gate were written down before the first run (COUNTRY_MODEL_PLAN.md).
   - **The gate has failed.** The first run, on 18 December, passed both parts, but it had read 2014 to 2017 as calm for the
     watched countries, before the codebook began. The corrected run, on 19 December, leaves those years out (COUNTRY_MODEL.md
     keeps both runs' numbers).
     - Hit, on the 48 countries the codebook watched: Brier skill +0.001, AUC 0.72 (0.68 to 0.76), shifted p 0.22. It fails
       the shifted control: chances moved in time score an AUC of 0.71, nearly as well. So the ranking comes from which country
       it is, not from when.
     - Escalation weeks, on every country: Brier skill +0.028, AUC 0.95, shifted p 0.02. This part passes.
     - Acts fails all but the AUC's interval, as before.
     - So country chances stay in shadow, and phase 5b's route A, which adds up country chances, waits. Route B, which adds up
       the members' signals into today's theatre model, does not depend on this gate.
   - **What the build does with it.** It now appends every country's chance to `forward/country/log.csv` once a day
     (`countrymodel.py`, `active` 0). For the 48 watched countries, the hit chance is pulled toward the country's own base rate. For
     the others, no codebook rate exists, so the chance is logged as the model gives it. That number comes from the escalation
     weeks and has never been tested on codebook events.
   - **`escalation_weeks.csv` is a snapshot of the fit's labels.** The build works its escalation weeks out afresh from the
     record each day.
   - **Refits.** `validate_country.py fit` is run by hand for now. It is not yet in the refit workflow.
   Phase 5b builds theatre chances from their countries, and opens the eight new theatres as provisional. Its theatres,
   labels, evidence, test and choice between routes were written down before any run (THEATRE_ROUTES_PLAN.md).
   - **The first run, on 19 December, found neither route better than the other, and neither beats a theatre's own base
     rate** (THEATRE_ROUTES.md). On the 17 theatres over 2021 to 2026:
     - Route B (today's theatre model on its members' summed signals): Brier skill -0.004, AUC 0.61 (0.54 to 0.67), shifted p 0.63.
     - Route A (members' escalation-week chances, calibrated per theatre): Brier skill -0.003, AUC 0.61 (0.54 to 0.67), shifted p 0.78.
     - Their Brier scores differ by less than their interval, so the rule takes an even blend in log-odds. The blend fails the
       same two gates.
     - Today's model, on its own series and filing labels, scores Brier skill +0.005, AUC 0.63, shifted p 0.18 (MODEL.md), so it
       fails the shifted control too. Against those filing labels the blend scores +0.003 and AUC 0.60. Each theatre's AUC is
       close to today's (Yemen 0.71 against 0.72, Korea 0.26 against 0.24): building theatres from countries keeps what today's
       model sees, and adds little to it.
   - **The eight provisional theatres sit near the pooled base rate of 10%**, on the line between Watch and Elevated, because
     they have no labelled history. Their levels mean little until the codebook has watched them for a while.
   - **What the build does with it.** It appends every theatre's chance, with both routes beside the blend, to
     `forward/theatre/log.csv` once a day (`theatremodel.py`, `active` 0), next to `forward/log.csv`, for four weeks. Then
     Anthony signs off the comparison, the eight theatres and their members (the phase 5b gate). Refits are by hand
     (`validate_theatres.py fit`).
   - **The switch, 21 December 2026 (K9).** On 20 December Anthony chose to switch theatres to their members without the
     four-week side-by-side. From `config.THEATRE_SUMS_SINCE` (21 December) each of the 17 theatres' readings and composite
     levels add up their core members' country record (`theatrefrommembers.py`, route B's sums); box series with no member sum
     (ship traffic, GNSS boxes, naval warnings, markets, flights, bases) stay in the composite until they are filed by lane.
     The chance model is not switched: routes A, B and the blend fail their gates, so `forward/theatre/log.csv` keeps
     `active` 0. **`forward/log.csv`'s `composite_level` changes meaning on that day**: before it, the theatre box's composite;
     from it, the members' sums with the remaining box series. Never compare the column across that day without saying so.
     The eight provisional theatres stay provisional, with no level: they have no box composite or theatre file to read.

## The phase 3 gate

`tools/phase3-gate.py` writes `docs/PHASE3_GATE.md`; its test was written down before the first run. On 16
December every class B family had a country record (ACLED's through the lake's `acled` file). The first run added
members up as THEATRES.md said then (core and party at 1, spillover at 0.5), and only the news family tracked its
theatre series, in 14 of 17 theatres: a party's whole country swamped the sums, the United States in Iran's, Russia
in Ukraine's, China in the South China Sea's. Anthony then chose to add up core members only. With that rule news
(17 of 17 theatres), fires (7 of 7), port calls (17 of 17) and web interference (13 of 14) pass. Bad GPS (10 of 14)
and UCDP deaths (10 of 15) do not reach the three quarters the test asks. Both differ where a theatre series reads a
box that cuts across countries (Ukraine's and the Baltic's jamming, the South China Sea, Kashmir in South Asia), and
UCDP also where the theatre series holds events dated at their start over many months (Yemen, November 2020 and
January 2021). Phase 5's parallel run shows whether those theatres keep their box beside the country sum.
On 18 December, with the military aircraft record back to June 2025, the gate ran again: military aircraft
track in 9 of 14 theatres and do not pass. Where they miss, the theatre's box takes in busy airspace next door:
the country sum is under 1% of the box series for Ukraine and Iran, where few military aircraft fly over the
country itself with transponders on, and a third or less for Lebanon and Syria. Airspace warnings wait for
their first 8 weeks of country data (from 17 December); the gate runs again then.

## The phase 4 gate

`tools/phase4-gate.py` writes `docs/PHASE4_GATE.md`; its test, in the tool's docstring, was written down on 19
December before the first run. Two parts: no series the build fetches itself calls a source once per country or theatre
(found through the fetch function and the functions it closes over), and seven whole days inside every budget. For the
second, the build writes each budget it ran out of to `history/budget.csv` (a host past its 8 minutes with the series it
left unfetched, the first pass past 40 minutes, a series past 180 seconds, retries left once the 30-minute fetch budget
is spent, a map layer past its own limit), and the tool adds the runs GitHub stopped at their job's time limit and the
lake sources that ran past theirs. The first reading, on 19 December: part 1 fails only on ACLED's 29 series, which
switch to the country record once it runs whole from 1997; part 2 waits for the ledger's first seven days. The runs list
showed the build stopped at its 55 minutes twice a day on 16 to 18 December, each time on a day FIRMS answered slowly:
the build's FIRMS series ran into their 8-minute host budget, and the map's fire layer then made 42 more calls to FIRMS
with no limit at all. The fire layer now stops starting calls after 6 minutes (a box it did not finish keeps its old
daily counts) and every other map layer stops at 8, so a slow source leaves a layer empty instead of the page unpublished.
On 20 December ACLED's record ran whole from January 1997 and the build's 29 ACLED series became its countries' sums:
Venezuela's conflict events for November went from 211 to 429 (Colombia's other half) and Sudan's from 592 to 627; the
other 27 matched. The same day showed that the checker had missed a call per place: the build's 7 FIRMS theatre series
ask FIRMS's area API once per theatre box (`osint.firms_counts`), so part 1 still fails on them. Their slowness had a cause
of its own: the days already cached were looked up under the bare theatre name, while the rows carry the box's full key,
so none ever counted as cached. Every build asked for 12 five-day windows of every theatre (84 calls) and appended them all
again: `history/cache/firms_events.csv` reached a million rows for 1,869 days and boxes, 44 MB and growing by about
0.7 MB a day, toward GitHub's 50 MB warning and 100 MB limit. Now only the newest window is asked again (7 calls a build),
the file keeps one row per day and box, and the map's fire layer no longer asks for Suomi NPP, which stopped on 2 November
(28 calls instead of 42). The lake's daily world files give the same 7 series exactly (each day of 11 to 18 December, cut
by the same boxes from its 0.25-degree cells), so the series now read the lake instead: each NOAA-20 file the build reads
for the country record is also cut by the boxes into the same daily cache (`osint.firms_from_lake`), and no series calls
FIRMS. The newest day arrives when the lake stores it, usually between 12:15 and 14:15 UTC the next day, rather than shortly
after midnight. The map's fire layer kept asking FIRMS for each box, since it needs the last hours' detections themselves,
and it still ran past its 6 minutes on slow nights (01:11 UTC on 22 December), which spoils that day for part 2. From 22
December the lake's two FIRMS files also keep each detection that is not low confidence (about 44,000 a day per satellite,
roughly 0.7 MB gzipped each), and the layer reads every day before yesterday from them, cut by the boxes in the build
(`osint.lake_fire_points`). Only today, and yesterday until the lake stores it, come from FIRMS: one whole-world call per
satellite and day, two to four calls instead of 28. The layer fills back to its 7 days as the lake stores them, by 29
December; until then a day it has not read keeps its old unusual-fire counts (`firecls.save_daily`). `extras.FIRES_BY_BOX`
turns the box calls back on.

## Known gaps

- ReliefWeb waits on the `RELIEFWEB_APPNAME` secret, and IPC on a key.
- ACLED's licence keeps its rows out of this public repo; they stay in the private collector. Country pages show
  ACLED's monthly sums by country from HDX HAPI (the lake's `acled` file), as the theatre series already did.
- `llmcast.py` still asks one question per theatre. It moves to countries with phase 5. (`data/bases.json` now
  gives each site its country: SITES.md.)
- The map behind the per-country lookups (Natural Earth, `assets/countries-50m.json`) draws Crimea inside Russia, so
  fires, aircraft and jamming there count for Russia, not Ukraine. The site list puts Crimea's bases in Ukraine with
  Russia as operator (SITES.md); the signals need the same fix, with Crimea's own shape.
- GPSJam hears an aircraft only where a volunteer's receiver does: none over Mali, Niger, the Central
  African Republic, Chad, Sudan or Somalia. Zero there means unheard, not empty, and the grade says so.

## How the files work

The build writes `history/country/<source>/<year>.csv`, one row per country with a value:
`day,iso2,<the source's values>,stamp`. GDELT's values are news events, material conflict, and threats and
shows of force, and the translated feed's (`gdelt_tr`) the same three; GPSJam's aircraft heard and the share
with bad GPS; OONI's tests and the share of web tests interfered with; each FIRMS satellite's its detections;
UCDP's (`ucdp`, from the lake's `ucdp_candidate`) deaths, deaths in state-based conflict, and events.
adsb.lol's military aircraft (`adsb`: all, airlift, tanker, ISR, fighter) exist only as backfill files, which
the `adsb-daily` job writes for yesterday as well as for the past. So do the FAA's NOTAMs (`notam`: airspace
warnings, and all NOTAMs in force as a measure of how fully the country is in the feed), which the news job
writes for the day of each pull.
`stamp` is when the lake stored the file: the lake can store a day twice (an early, partial file, then the
full one), and the later file's rows replace the earlier ones for that day. `history/country/read.csv` lists
each lake file read (`asset,source,day`, a line per day for UCDP's month), so each is read once. A read day
with no row for a country counts as 0 for a count. A share (bad GPS, web interference) is given only from 20 aircraft or 50 web tests.

The backfill writes `history/country/backfill/<source>/<year>.csv`: the same rows without a stamp, then a
row `day,*` once the day is read, or `day,-` when the archive has no file for it (that day is a gap, not a
zero). A day the build read itself always wins over the backfill's. Each backfill file has one writer, so
the parallel jobs never touch one file. Every file is append-only and merges by union (`.gitattributes`),
like the theatre series. A file that fails its hash or its parse is skipped and tried again next time.
The whole record comes to about 60 MB of text when the backfill is done, plus about 20 MB for the translated
feed (GDELT 1.0's country rows take 1.7 MB a year; the translated feed's should take no more) and 3 MB for
UCDP from 1989, and then grows by a few megabytes a year. UCDP's candidate months keep their first published
figures; its yearly release revises them, and reading each yearly release over the candidate months is left
for later.
