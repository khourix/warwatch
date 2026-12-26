"""The series catalogue: one entry per watched indicator.

Fields: id, label, domain (one of five groups), sub (short sub-category chip),
theatre (ukraine, europe_east, iran, yemen, israel or global), kind
(monthly|daily), lag (published late), direction (up|down|both: which way is a
warning), why, needs (env var names), fetch (callable returning [(label, value)]).

A theatre is scored from its own series only; global series are scored under
'global' so every theatre shows indicators that belong to it.
"""
import datetime as dt
import os

import config as C
import extras
import flights
import openfeeds
import pizza
import gfw
import sources as S
import store

SERIES = []
DOD = 4   # USAspending: current month plus the 3-month DoD publication delay
TH = {t: v["name"] for t, v in C.THEATRES.items()}


# The noise floor each family is scored with (stats.noise_floor): small counts and small shares, where a
# near-empty history otherwise reads one aircraft or a tenth of a percent as a maximal change.
SCALE = (("adsb_", "count"), ("package_", "count"), ("civil_", "count"), ("firms_", "count"), ("gdelt_", "count"),
         ("flights_", "count"), ("bizjet_", "count"), ("darkships_", "count"), ("loiter_", "count"), ("portcalls_", "count"),
         ("darkshare_", ("share", 1.0)),
         ("news_", "count"), ("ports_", "count"), ("portwatch_", "count"), ("fcdo_", "count"),
         ("nga_", "window"), ("navwarn_", "window"), ("notam_", "window"), ("msa_", "window"), ("jcg_", "window"), ("ukmto_", "window"),
         ("czib_", "window"), ("tzeva_", "window"), ("uaair_", "window"), ("geoconf_", "window"),
         ("hormuz_", "count"), ("aisday_", "count"), ("warspot_", "count"), ("deepstate_", "count"),
         ("gpsjam_", ("share", 1.0)), ("gnss_", ("share", 1.0)),        # percent
         ("gdeltshare_", ("share", 10.0)),                               # per 1,000 events
         ("ooni_", ("share", 0.01)))                                     # a fraction


def scale_for(sid):
    return next((v for k, v in SCALE if sid.startswith(k)), None)


def add(id, label, domain, theatre, kind, lag, why, fetch, direction="up", needs=(), drop=None, url="", sub=""):
    """drop: newest months discarded before scoring because still incomplete
    (default 1 for monthly series)."""
    if drop is None:
        drop = 1 if kind == "monthly" else 0
    SERIES.append(dict(id=id, label=label, domain=domain, theatre=theatre, kind=kind, lag=lag, why=why,
                       fetch=fetch, direction=direction, needs=list(needs), drop=drop, url=url, sub=sub, every=None, scored=True,
                       scale=scale_for(id) if kind == "daily" else None))


def _cached(go):
    """Marks a fetch that, in the dashboard build, reads what another job wrote (history/cache, GDELT files, the radar and
    imagery jobs) instead of asking the source. run.collect judges such a series by when that job last fetched it, not by
    this read succeeding."""
    go.cached = True
    return go


def _offline(go):
    """Marks a fetch that makes no network call at all: it reads only the country record (and the series' own cache) that
    other jobs fill. A source being down this run says nothing about it, so run.collect never skips it for that, and its
    failures never count toward the source being down. It keeps its own age rules (unlike catalog.LOCAL): PortWatch's
    chokepoint layer answering 429 on every build on 21 December 2026 had the 17 ports_ series, which share its url but
    only read the record, skipped as not fetched."""
    go.offline = True
    return go


def _slow(sid, fn):
    """Rate-limited sources run in slow.yml and cache; the build reads the cache."""
    def go():
        if os.environ.get("KESTREL_LIVE"):
            return fn()
        pts = store.cache_load(sid)
        if not pts:
            raise C.Pending("first refresh pending (rate-limited source; slow job fills it)")
        return pts
    return _cached(go)


def _snap(sid, fn):
    """Sources that only expose 'now': append each run to history, score once enough days exist."""
    def go():
        v = fn()
        if v is not None:
            store.append(sid, v)
        return store.daily(sid)
    return go


def _key(name):
    return os.environ.get(name, "")


def _sum(lst):
    tot = {}
    for s in lst:
        for k, v in s:
            tot[k] = tot.get(k, 0.0) + v
    return sorted(tot.items())


# ============ GLOBAL: what the US and EU buy and stock ahead of a war (published late: confirms) ============
USA = "https://www.usaspending.gov/"
for sid, label, why, kw, sub in (
    ("us_boots_awards", "US boot and footwear contract awards (PSC 8430)",
     "Combat boots are bought before troops deploy. DoD data is ~90 days late, so this confirms rather than leads.",
     dict(psc=["8430"]), "Procurement"),
    ("us_footwear_naics", "US footwear manufacturing awards (NAICS 316210)", "Catches boot orders coded by industry.",
     dict(naics=["316210"]), "Procurement"),
    ("us_armor_awards", "US body armor and protective gear awards (PSC 8470)", "Armor plates: companion to boots in readiness.",
     dict(psc=["8470"]), "Procurement"),
    ("us_rations_awards", "US composite food package (MRE ration) awards (PSC 8970)", "Field rations are bought ahead of ground operations.",
     dict(psc=["8970"]), "Procurement"),
    ("us_shelter_awards", "US tents, tarpaulins and shelter awards (PSC 8340)", "Forward-deployed forces need shelter.",
     dict(psc=["8340"]), "Procurement"),
    ("us_individual_equipment_awards", "US individual equipment awards (PSC 8465)", "Packs, field gear and soldier kit.",
     dict(psc=["8465"]), "Procurement"),
    ("us_tactical_vehicle_awards", "US truck and tactical vehicle awards (PSC 2310, 2320, 2330)", "Light and heavy military trucks.",
     dict(psc=["2310", "2320", "2330"]), "Procurement"),
    ("us_lubricant_awards", "US lubricants, oils and fluids awards (PSC 9150)",
     "Bulk lubricants and fluids mean preparation for sustained vehicle uptime.", dict(psc=["9150"]), "Fuel and engines"),
    ("us_fuel_awards", "US fuel and propellant awards (PSC 9130, 9140)", "Fuel stocking ahead of sustained operations.",
     dict(psc=["9130", "9140"]), "Fuel and engines"),
    ("us_medical_awards", "US medical supply awards (PSC 6510, 6515, 6545)", "Dressings, trauma equipment and kits.",
     dict(psc=["6510", "6515", "6545"]), "Medical"),
    ("us_biologics_naics", "US biological product awards (NAICS 325414: blood derivatives, plasma)",
     "Nearest free proxy for blood-product buying.", dict(naics=["325414"]), "Medical"),
    ("us_blood_bank_naics", "US blood and organ bank contract awards (NAICS 621991)",
     "Blood-bank contracting is a headline indicator in the AJ Signal framework.", dict(naics=["621991"]), "Medical"),
    ("us_fencing_bridging_awards", "US fencing and bridging awards (PSC 5660, 5420)",
     "Tactical bridging and barrier material. Border works add noise.", dict(psc=["5660", "5420"]), "Engineering"),
):
    add(sid, label, "logistics", "global", "monthly", True, why, (lambda kw=kw: S.fetch_usaspending(**kw)),
        drop=DOD, url=USA, sub=sub)
add("us_kit_tenders", "US boot and armor tenders posted per day (SAM.gov, PSC 8430, 8470)", "logistics", "global", "daily", False,
    "Tenders are posted before awards, so this leads the award series.",
    _slow("us_kit_tenders", lambda: S.fetch_sam(["8430", "8470"], _key("SAM_API_KEY"))), needs=["SAM_API_KEY"],
    url="https://sam.gov/", sub="Procurement")
add("us_medical_tenders", "US medical tenders posted per day (SAM.gov, PSC 6510, 6515, 6505)", "logistics", "global", "daily", False,
    "Tenders lead awards.", _slow("us_medical_tenders", lambda: S.fetch_sam(["6510", "6515", "6505"], _key("SAM_API_KEY"))),
    needs=["SAM_API_KEY"], url="https://sam.gov/", sub="Medical")
TED = "https://ted.europa.eu/"
for sid, label, why, cpv, sub in (
    ("eu_kit_tenders", "EU protective footwear tenders (TED, CPV 18830000, 18800000)", "EU tenders appear within days of publication.",
     ["18830000", "18800000"], "Procurement"),
    ("eu_vehicle_tenders", "EU 4x4 and special vehicle tenders (TED, CPV 34113000, 34114000)", "Tenders lead awards.",
     ["34113000", "34114000"], "Procurement"),
    ("eu_medical_tenders", "EU medical consumable tenders (TED, CPV 33140000, 33141000)",
     "Blood bags, dressings, hemostatics and tourniquets.", ["33140000", "33141000"], "Medical"),
    ("eu_fencing_tenders", "EU fencing and bridge tenders (TED, CPV 44312000, 45221110)", "Civil works dominate: low weight.",
     ["44312000", "45221110"], "Engineering"),
):
    add(sid, label, "logistics", "global", "monthly", False, why, (lambda c=cpv: S.fetch_ted(c)), url=TED, sub=sub)

FRED = "https://fred.stlouisfed.org/series/"
add("vix", "VIX equity fear gauge (Cboe)", "financial", "global", "daily", False, "Equity markets price in escalation risk.",
    lambda: S.fetch_cboe_vix(), url="https://www.cboe.com/tradable_products/vix/vix_historical_data/", sub="Markets")
add("diesel_nyh", "Diesel, New York Harbor, USD per gallon (FRED)", "financial", "global", "daily", False,
    "Diesel stress shows up before crude when refineries and shipping lanes are hit.",
    lambda: S.fetch_fred("DDFUELNYH", _key("FRED_API_KEY")), needs=["FRED_API_KEY"], url=FRED + "DDFUELNYH", sub="Fuel")
add("jet_fuel_gulf", "Jet fuel, US Gulf Coast, USD per gallon (FRED)", "financial", "global", "daily", False,
    "Military and airlift demand moves jet fuel before civil demand does.",
    lambda: S.fetch_fred("DJFUELUSGULF", _key("FRED_API_KEY")), needs=["FRED_API_KEY"], url=FRED + "DJFUELUSGULF", sub="Fuel")
for sym, name in (("ITA", "US aerospace and defence ETF (ITA)"), ("LMT", "Lockheed Martin"), ("RTX", "RTX (Raytheon)"),
                  ("NOC", "Northrop Grumman")):
    add(f"def_{sym.lower()}", f"{name} share price (Yahoo Finance)", "financial", "global", "daily", False,
        "Defence stocks rally on expected demand; a sharp surge is a strong signal in conflict models.",
        (lambda s=sym: S.fetch_market(s)),
        url="https://finance.yahoo.com/", sub="Defence stocks")
# Finer purchase codes the OSINT community watches: munitions, armour, missiles, charter airlift, sealift, site works
for sid, label, why, kw, sub in (
    ("us_ammo_awards", "US ammunition awards (PSC 1305, 1310, 1315, 1320, 1325, 1330, 1340)",
     "Ammunition buying leads sustained fighting: stocks are replenished ahead of use. Awards publish ~90 days late, so this confirms rather than leads.",
     dict(psc=["1305", "1310", "1315", "1320", "1325", "1330", "1340"]), "Munitions"),
    ("us_ammo_naics", "US ammunition manufacturing awards (NAICS 332992, 332993, 332994)", "Industry-coded munition orders, which PSC filters miss.",
     dict(naics=["332992", "332993", "332994"]), "Munitions"),
    ("us_missile_awards", "US guided missile and rocket awards (PSC 1410, 1420, 1425, 1427)", "Missile replenishment follows heavy interceptor and strike use.",
     dict(psc=["1410", "1420", "1425", "1427"]), "Munitions"),
    ("us_armored_naics", "US armored vehicle manufacturing awards (NAICS 336992)", "Ground-force vehicles for deployment or transfer.",
     dict(naics=["336992"]), "Procurement"),
    ("us_air_charter_naics", "US non-scheduled air charter freight awards (NAICS 481212)",
     "Commercial charter freight chartered by DoD is a surge-airlift signal.", dict(naics=["481212"]), "Airlift"),
    ("us_sealift_naics", "US deep-sea freight awards (NAICS 483111, 483113)", "Sealift charters move heavy equipment ahead of a deployment.",
     dict(naics=["483111", "483113"]), "Sealift"),
    ("us_site_works_naics", "US site preparation and heavy civil works awards (NAICS 237990, 238910, 237310)",
     "Runways, ramps and revetments at forward bases are built before forces arrive.", dict(naics=["237990", "238910", "237310"]), "Engineering"),
    ("us_chem_protective_awards", "US chemical and biological protective gear awards (PSC 4240, 4220)",
     "Masks, suits and decontamination kit are bought when CBRN risk is in the plan.", dict(psc=["4240", "4220"]), "Medical"),
    ("us_aircraft_parts_awards", "US aircraft engine and spare-part awards (PSC 2840, 2915, 1560)",
     "Spares buying ahead of high operating tempo.", dict(psc=["2840", "2915", "1560"]), "Fuel and engines"),
):
    add(sid, label, "logistics", "global", "monthly", True, why, (lambda kw=kw: S.fetch_usaspending(**kw)), drop=DOD, url=USA, sub=sub)

# DoD spending by place of performance: where the money lands moves before the forces do
POP = {"europe_east": ("POL", "LTU", "LVA", "EST", "ROU"), "israel": ("ISR",), "iran": ("KWT", "QAT", "BHR", "ARE", "SAU", "JOR", "OMN", "IRQ"),
       "iraq": ("IRQ",), "gulf": ("KWT", "QAT", "BHR", "ARE", "SAU", "OMN"), "lebanon": ("LBN",), "syria": ("SYR",),
       "yemen": ("DJI", "SAU", "OMN"), "ukraine": ("UKR", "MDA", "ROU"),
       "taiwan": ("TWN", "JPN"), "korea": ("KOR",), "scs": ("PHL", "SGP", "THA"), "venezuela": ("COL", "PAN", "HND", "CUB", "GUY")}
BUILD = ["236220", "237990", "237310", "238910", "236210", "238120"]
for th, ccs in POP.items():
    add(f"dod_pop_{th}", f"DoD obligations performed in {TH[th]} region ({', '.join(ccs)})", "logistics", th, "monthly", True,
        "Contract money performed in the host countries rises when forces and supplies are being positioned there. DoD data is ~90 days late.",
        (lambda c=ccs: S.fetch_usaspending(pop=list(c), dod=True)), drop=DOD, url=USA, sub="Procurement")
    add(f"dod_build_{th}", f"DoD construction and site-works obligations in {TH[th]} region", "logistics", th, "monthly", True,
        "Construction at host-nation bases (aprons, ammunition storage, barracks) precedes a surge; it is the slowest to hide.",
        (lambda c=ccs: S.fetch_usaspending(naics=BUILD, pop=list(c), dod=True)), drop=DOD, url=USA, sub="Engineering")

add("pizza_busy", "Pizza places by the Pentagon, busyness as % of their usual", "behavioral", "global", "daily", False,
    "Crisis staffing is said to show up as late food orders around the Pentagon. Four places are read twice an evening from Google Maps' live busyness, through SerpApi. A weak signal: a game night or bad weather moves it too.",
    _cached(pizza.series), needs=[pizza.KEY], url="https://serpapi.com/google-maps-api", sub="Behaviour")
add("czib_global", "Airspace risk bulletins revised in last 30 days, worldwide (EASA)", "geospatial", "global", "daily", False,
    "EASA revises its conflict-zone bulletins when it sees rising danger to airliners. Snapshots start now.",
    _snap("czib_global", lambda: extras.czib_recent()),
    url="https://www.easa.europa.eu/en/domains/air-operations/czibs", sub="Airspace")

# ============ PER THEATRE ============
EUR = "https://ec.europa.eu/eurostat/comext/newxtweb/"
CEN = "https://www.census.gov/foreign-trade/index.html"
for th in ("ukraine", "europe_east", "israel", "iran"):
    nm = TH[th]
    add(f"eu_trucks_to_{th}", f"EU goods-vehicle exports to {nm} (HS 8704)", "logistics", th, "monthly", True,
        "HS 8704 holds pickups such as the Hilux; Comext is ~2 months late.",
        (lambda t=th: S.fetch_comext("8704", C.PARTNERS[t]["iso"])), url=EUR, sub="Trade")
    add(f"eu_medical_to_{th}", f"EU dressing and blood-fraction exports to {nm} (HS 3005, 3002)", "logistics", th,
        "monthly", True, "Gauze and bandages (3005) and blood fractions (3002).",
        (lambda t=th: _sum([S.fetch_comext("3005", C.PARTNERS[t]["iso"]), S.fetch_comext("3002", C.PARTNERS[t]["iso"])])),
        url=EUR, sub="Trade")
for th in ("ukraine", "europe_east", "israel"):
    nm = TH[th]
    add(f"eu_boots_to_{th}", f"EU footwear exports to {nm} (HS 6403)", "logistics", th, "monthly", True,
        "Eurostat trade is ~2 months late.", (lambda t=th: S.fetch_comext("6403", C.PARTNERS[t]["iso"])), url=EUR, sub="Trade")
    add(f"us_boots_to_{th}", f"US footwear exports to {nm} (HS 640391, 640399)", "logistics", th, "monthly", True,
        "Census trade is ~2 months late.",
        (lambda t=th: S.fetch_census(["640391", "640399"], C.PARTNERS[t]["names"], _key("CENSUS_API_KEY"))),
        needs=["CENSUS_API_KEY"], url=CEN, sub="Trade")
    add(f"us_pickups_to_{th}", f"US pickup exports to {nm} (HS 870421, 870431, 870422, 870432)", "logistics", th,
        "monthly", True, "Census trade is ~2 months late.",
        (lambda t=th: S.fetch_census(["870421", "870431", "870422", "870432"], C.PARTNERS[t]["names"], _key("CENSUS_API_KEY"))),
        needs=["CENSUS_API_KEY"], url=CEN, sub="Trade")

ADS = "https://adsb.lol/"


def _adsb(th, cls):
    def go():
        sid = f"adsb_{th}_{cls}"
        try:   # the instant snapshots keep accumulating in history/, but the score reads the archive series, so a live
            # adsb.lol failure loses one snapshot and must not take the archive series (already in the repo) down with it
            store.append(sid, S.adsb_classes(S.fetch_adsb(), C.BOXES[th])[cls])
        except Exception as e:
            print(f"snapshot skipped {sid}: {str(e)[:120]}", flush=True)
        pts = store.backfill(sid)
        if not pts:
            raise C.Pending("no archive history yet (the adsb-daily job fills it)")
        return pts
    return go


ADSB_TH = [t for t in C.BOXES if t not in ("sudan", "drc")]   # too little military traffic there to score
for th in ADSB_TH:
    nm = TH[th]
    for cls, label, why in (
        ("mil", "Military aircraft visible over", "Transponding military flights only: aircraft with transponders off are invisible. Counts the different aircraft seen in the box each UTC day, from the adsb.lol daily archives (history from March 2024, one day behind)."),
        ("lift", "Airlift aircraft over", "Transports surge before operations; an 'empty' return leg means cargo was delivered."),
        ("tanker", "Aerial tankers over", "Tankers appearing with fighters and AWACS mean strike packaging, not routine training."),
        ("isr", "Surveillance and AWACS aircraft over", "Reconnaissance and early-warning aircraft orbit before and during operations."),
        ("fighter", "Fighter aircraft over", "Combat aircraft on transponders are usually deployments or air policing; a rise is worth reading."),
    ):
        add(f"adsb_{th}_{cls}", f"{label} {nm} (adsb.lol)", "geospatial", th, "daily", False, why, _adsb(th, cls), url=ADS, sub="Air")


def _gnss(theatre):
    def f():
        n, bad = extras.hub_stats(theatre)
        return 100.0 * bad / n if n >= 8 else None   # too few aircraft to read a percentage
    return f


OPENSKY_CIVIL = {"iraq"}   # public ADS-B receivers see no aircraft over central Iraq; OpenSky has more receivers there


def _civil(th):
    if th in OPENSKY_CIVIL:
        n = extras.opensky_airborne(C.BOXES[th])
        if n is not None:     # zero is a reading here: Iraq's airspace emptying is the signal
            return n
    return float(extras.hub_stats(th)[0]) or None


NGA = "https://msi.nga.mil/"
# Too little civil traffic is visible in public ADS-B near these hubs (Yemen's airspace is nearly empty, Venezuela's is thin),
# so the ADS-B GPS and airliner counts cannot be measured there; GPSJam, ports and Radar cover those theatres instead.
# Iraq has no feeders: adsb.lol and adsb.fi returned zero aircraft within 200 nm of Baghdad (adsb.lol also none within 150 nm
# of Erbil) on 12 October 2026 while OpenSky showed traffic over Iraq, so both series failed on every run. GPSJam covers Iraq's GPS.
NO_GNSS = {"yemen", "venezuela", "iraq"}
# NGA's warning feed has answered 503 since 29 Oct 2026; the navwarn_ series (SeaLagom NAVAREA feeds) replaced it on 3 Nov.
# The 15 nga_ series are off the page and out of the run (audit, 11 Dec 2026). The map still asks NGA first (extras.hazard_layer)
# and the archive in history/cache/nga_msgs.csv is kept, so setting this to False brings them back if the feed returns.
NGA_RETIRED = True
NO_CIVIL = {"yemen", "iraq"}
for th in C.HUBS:
    nm = TH[th]
    if th not in NO_GNSS:
        add(f"gnss_{th}", f"Aircraft reporting degraded GPS near {nm} (% of traffic)", "geospatial", th, "daily", False,
            "Jamming shows up as poor navigation accuracy (NACp below 8) in airliners' own broadcasts, often before a strike or deployment. Snapshots start now.",
            _snap(f"gnss_{th}", _gnss(th)), url=ADS, sub="Navigation")
    if th not in NO_CIVIL:
        add(f"civil_{th}", f"Airliners in the air near {nm}", "geospatial", th, "daily", False,
            "A fall means airspace is being closed or avoided. Snapshots start now.",
            _snap(f"civil_{th}", lambda t=th: _civil(t)), direction="down", url=ADS, sub="Airspace")
    if not NGA_RETIRED:
        add(f"nga_{th}", f"New naval and air hazard warnings, last 30 days, {nm} (US NGA)", "geospatial", th, "daily", False,
            "Missile firing, exercises, mines, drones and GPS-interference notices to mariners and pilots; exercises are announced before they happen. From NGA's current feed, kept from 1 August 2026 and counted from 31 August.",
            (lambda t=th: extras.nga_series(t)), url=NGA, sub="Warnings")
    add(f"navwarn_{th}", f"New naval hazard warnings, last 30 days, {nm} (NAVAREA coordinators via SeaLagom)", "geospatial", th, "daily", False,
        "Missile firing, live fire, exercises, mines and GPS-interference warnings to mariners from the NAVAREA coordinators (UK, Spain, the US, "
        "India, Pakistan), read from SeaLagom's public feeds. It stands in for NGA's feed, down since late October 2026. Kept from "
        "3 November 2026 and counted from 3 December.",
        (lambda t=th: extras.navwarn_series(t)), url="https://www.sealagom.com/", sub="Warnings")
    add(f"czib_{th}", f"EASA airspace bulletins revised in last 30 days, {nm}", "geospatial", th, "daily", False,
        "EASA revises conflict-zone bulletins when it sees rising danger to airliners. Snapshots start now.",
        _snap(f"czib_{th}", lambda t=th: extras.czib_recent(box=C.BOXES[t])),
        url="https://www.easa.europa.eu/en/domains/air-operations/czibs", sub="Airspace")
for frag, th in C.CHOKEPOINTS.items():
    add(f"portwatch_{frag.lower().replace(' ', '_')}", f"Daily ship transits: {C.CHOKE_XY[frag][2]} (IMF PortWatch)", "geospatial", th, "daily", False,
        "A fall in transits signals disruption or avoidance; data posts weekly.",
        (lambda f=frag: S.fetch_portwatch(f)), direction="down", url="https://portwatch.imf.org/", sub="Sea")
for frag, th in C.CHOKEPOINTS.items():
    # PortWatch's chokepoint layer stopped answering in November 2026; GFW's AIS presence over the strait's lanes stands in.
    # New ids, so the weights fitted on PortWatch transits are not applied to a different measure (NOT_TESTED below).
    add(f"choke_{frag.lower().replace(' ', '_')}", f"Cargo and tanker vessel-hours in the {C.CHOKE_XY[frag][2]} (Global Fishing Watch AIS)", "geospatial", th,
        "daily", False,
        "Hours that cargo ships, carriers and tankers spent on AIS inside a tight box over the strait's lanes, about five days late. "
        "A fall means shipping is avoiding the strait; it stands in for PortWatch's transit counts, which stopped in November 2026.",
        (lambda f=frag: S.fetch_gfw_presence(C.CHOKE_BOX[f], _key("GFW_TOKEN"), vessel_types=("cargo", "carrier", "tanker"))),
        direction="down", needs=["GFW_TOKEN"], drop=3, url="https://globalfishingwatch.org/map", sub="Sea")

IODA = {"iran": "IR", "ukraine": "UA", "israel": "IL", "lebanon": "LB", "syria": "SY", "yemen": "YE", "europe_east": "PL", "taiwan": "TW", "scs": "PH", "korea": "KR",
        "southasia": "IN", "libya": "LY", "sudan": "SD", "drc": "CD", "venezuela": "VE"}


def _ioda(sid, cc, metric):
    """IODA from the country record that the country-rotate job fills (countryrotate.py), not from IODA itself: a slow IODA
    held up every build on 13 December 2026. The record's days win; this series' own cached history fills the days before
    the record starts."""
    def go():
        import countryrotate
        pts = dict(store.cache_load(sid))
        pts.update(countryrotate.record(metric, cc, days=150))
        if not pts:
            raise C.Pending("first refresh pending (the country-rotate job fills it)")
        return sorted(pts.items())[-150:]
    return _offline(_cached(go))


for th, cc in IODA.items():
    u = f"https://ioda.inetintel.cc.gatech.edu/country/{cc}"
    add(f"ioda_bgp_{th}", f"Internet reachability (routed networks), {cc} (IODA)", "geospatial", th, "daily", False,
        "National blackouts show as a sharp fall in routed networks within minutes; Iran has cut the internet before operations.",
        _ioda(f"ioda_bgp_{th}", cc, "net_bgp"), direction="down", url=u, sub="Network")
    add(f"ioda_ping_{th}", f"Internet reachability (probed networks), {cc} (IODA)", "geospatial", th, "daily", False,
        "Active probing sees disconnections routing data misses, such as power-grid or access-network failure.",
        _ioda(f"ioda_ping_{th}", cc, "net_ping"), direction="down", url=u, sub="Network")

def _from_record(isos, metric, days, per=1.0, read_by=None, behind=7):
    """A series summed over countries from the country record that the build fills from the lake's whole-world files
    (countrysignals.update), not from a call per country (OONI and PortWatch until 19 December 2026). Only the days every
    country has; per: a unit factor. When the source has not been read for `behind` days (read_by: a count of the same
    source, whose days read show it), the fetch fails, as the source being down did, so the last good copy is shown stale; a
    share that is missing on days with too few tests is not that."""
    def go():
        import countryrotate
        seen = countryrotate.record(read_by or metric, isos[0], days=behind)
        if not seen:
            raise RuntimeError(f"the country record has not read {read_by or metric} for {behind} days")
        got = [dict(countryrotate.record(metric, i, days=days)) for i in isos]
        pts = sorted((d, sum(g[d] for g in got) * per) for d in set.intersection(*(set(g) for g in got)))
        if not pts:
            raise RuntimeError(f"no {metric} in the country record for {', '.join(isos)}")
        return pts
    return _offline(go)


for th, cc in IODA.items():
    add(f"ooni_{th}", f"Web-test interference rate, {cc} (OONI)", "information", th, "daily", False,
        "Governments tighten censorship and throttle sites before and during operations; OONI volunteers measure it daily.",
        _from_record((cc,), "net_blocked", 150, per=0.01, read_by="net_tests"), url=f"https://explorer.ooni.org/country/{cc}", sub="Censorship")

def _radar(cc, metric):
    """Cloudflare Radar from the country record that the country-rotate job fills (countryrotate.radar), not from Radar
    itself: until 19 December 2026 the build asked Radar for 15 countries itself, five 28-day answers a series, each scaled to
    its own largest value, so the stitched series jumped where two answers met. The record keeps each day as its ratio to
    the median day of its answer (1 is usual), and the rotation reads these countries first and back to 2024."""
    def go():
        import countryrotate
        pts = countryrotate.record(metric, cc, days=150)
        if not pts:
            raise C.Pending("first refresh pending (the country-rotate job fills it)")
        return pts
    return _offline(_cached(go))


def _radar(cc, metric):
    """Cloudflare Radar from the country record that the country-rotate job fills (countryrotate.radar), not from Radar
    itself: until 19 December 2026 the build asked Radar for 15 countries itself, five 28-day answers a series, each scaled to
    its own largest value, so the stitched series jumped where two answers met. The record keeps each day as its ratio to
    the median day of its answer (1 is usual), and the rotation reads these countries first and back to 2024."""
    def go():
        import countryrotate
        pts = countryrotate.record(metric, cc, days=150)
        if not pts:
            raise C.Pending("first refresh pending (the country-rotate job fills it)")
        return pts
    return _offline(_cached(go))


for th, cc in IODA.items():
    for slug, lab, dirn, dom, why in (
            ("http", "Web traffic", "down", "geospatial", "Traffic into a country falls when the internet is cut, throttled or the population leaves; Cloudflare sees it across its network."),
            ("flows", "Network flows", "down", "geospatial", "Backbone traffic volume drops with outages and power loss, often before official confirmation."),
            ("l7", "Web attacks", "up", "information", "Surges in hostile web traffic accompany cyber operations that precede or accompany force.")):
        add(f"cfr_{slug}_{th}", f"{lab}, {cc} (Cloudflare Radar)", dom, th, "daily", False, why,
            _radar(cc, {"http": "web_traffic", "flows": "net_flows", "l7": "web_attacks"}[slug]), direction=dirn,
            url=f"https://radar.cloudflare.com/{cc.lower()}", sub="Network")

add("gas_ua", "Ukraine gas in storage (GIE AGSI+)", "logistics", "ukraine", "daily", False,
    "Storage draw-down ahead of winter, or strikes on gas infrastructure, show before shortages; published daily.",
    (lambda: S.fetch_agsi("UA", _key("GIE_API_KEY"))), direction="down", needs=["GIE_API_KEY"], url="https://agsi.gie.eu/", sub="Energy")
add("gas_eu", "EU gas in storage (GIE AGSI+)", "logistics", "europe_east", "daily", False,
    "Low or falling EU storage raises exposure to supply coercion; published daily.",
    (lambda: S.fetch_agsi("eu", _key("GIE_API_KEY"))), direction="down", needs=["GIE_API_KEY"], url="https://agsi.gie.eu/", sub="Energy")
for bzn, th, nm in (("PL", "europe_east", "Poland"), ("LT", "europe_east", "Lithuania")):
    add(f"power_{bzn.lower()}", f"Day-ahead power price, {nm} (Energy-Charts)", "financial", th, "daily", False,
        "Power prices jump on grid sabotage, interconnector cuts or supply fears before they appear elsewhere; published daily.",
        (lambda b=bzn: S.fetch_energycharts_price(b)), url="https://www.energy-charts.info/", sub="Energy")

def _gpsjam(th):
    def go():
        if os.environ.get("KESTREL_LIVE") or not store.cache_load(f"gpsjam_{th}"):
            S.gpsjam_update(C.BOXES, store)
        pts = store.cache_load(f"gpsjam_{th}")
        if not pts:
            raise C.Pending("first refresh pending (GPSJam history fills a few weeks per run)")
        return pts
    return _cached(go)


def _notam(th):
    def go():
        if os.environ.get("KESTREL_LIVE"):
            S.nms_update(C.FIRS, store)
        pts = store.cache_load(f"notam_{th}")
        if not pts:
            raise C.Pending("first refresh pending (FAA NOTAM snapshots start now)")
        return pts
    return _cached(go)


for th in C.FIRS:
    add(f"notam_{th}", f"New airspace restriction and warning NOTAMs, last 30 days, {TH[th]} (FAA)", "geospatial", th, "daily", False,
        "Airspace closures, restricted areas and conflict warnings are issued before and during operations. Snapshots start now.",
        _notam(th), url="https://notams.aim.faa.gov/", sub="Airspace")

for th in C.BOXES:
    add(f"gpsjam_{th}", f"Aircraft with degraded GPS, share per day, {TH[th]} (GPSJam)", "geospatial", th, "daily", False,
        "Jamming and spoofing of navigation signals rise before and during operations; GPSJam publishes a daily map from ADS-B reports, two days late, with history from 2022.",
        _gpsjam(th), url="https://gpsjam.org/", sub="Airspace")

add("brent_libya", "Brent crude, USD (FRED)", "financial", "libya", "daily", False,
    "Libya's output and exports move the oil price; closures of its terminals show up there first.",
    lambda: S.fetch_fred("DCOILBRENTEU", _key("FRED_API_KEY")), needs=["FRED_API_KEY"], url=FRED + "DCOILBRENTEU", sub="Fuel")
PORTS = {   # theatre: (ISO3, port-name fragments, label). Since late October 2026 PortWatch serves only country totals
            # without a login, so the series counts calls at all of a country's ports; the fragments record the ports that matter most.
    "iran": ("IRN", ("Bandar Abbas",), "all Iranian ports"),
    "iraq": ("IRQ", ("Umm Qasr", "Basra"), "all Iraqi ports"),
    "gulf": (("ARE", "SAU", "QAT"), ("Jebel Ali", "Fujairah", "Ras Tanura", "Ras Laffan", "Hamad"), "all ports of the UAE, Saudi Arabia and Qatar"),
    "israel": ("ISR", ("Haifa", "Ashdod"), "all Israeli ports"),
    "lebanon": ("LBN", ("Beirut",), "all Lebanese ports"),
    "syria": ("SYR", ("Lattakia", "Latakia", "Tartus", "Tartous"), "all Syrian ports"),
    "yemen": ("YEM", ("Aden", "Hodeidah"), "all Yemeni ports"),
    "taiwan": ("TWN", ("Kaohsiung",), "all Taiwanese ports"),
    "korea": ("KOR", ("Busan",), "all South Korean ports"),
    "europe_east": ("POL", ("Gdansk", "Gdynia"), "all Polish ports"),
    "ukraine": ("UKR", (), "all Ukrainian ports"),
    "southasia": ("PAK", ("Karachi",), "all Pakistani ports"),
    "libya": ("LBY", ("Tripoli",), "all Libyan ports"),
    "venezuela": ("VEN", (), "all Venezuelan ports"),
    "drc": ("COD", (), "all Congolese ports"),
    "sudan": ("SDN", (), "all Sudanese ports"),
    "scs": ("PHL", ("Manila",), "all Philippine ports"),
}
_ISO2 = {r["iso3"]: r["iso2"] for r in __import__("countries").load() if r.get("iso3") and r.get("iso2")}
for th, (iso, names, nm) in PORTS.items():
    add(f"ports_{th}", f"Daily vessel calls, {nm} (IMF PortWatch)", "logistics", th, "daily", False,
        "Merchant ships stop calling at ports ahead of a blockade, war-risk repricing or evacuation; satellite-derived, posted weekly, so it leads supply-chain and trade statistics by months.",
        _from_record(tuple(_ISO2[i] for i in ((iso,) if isinstance(iso, str) else iso)), "port_calls", 300, behind=21),
        direction="down", url="https://portwatch.imf.org/", sub="Ports")

_LAKE_UK = {}
UK_STALE_H = 48      # the lake reads every country's page once a day; a file older than this means its job has stopped


def lake_uk(now=None, load=None):
    """{slug: [times of the page's published changes]} from the lake's newest travel_uk file, read once a run. Until
    19 December 2026 the build read 41 gov.uk pages itself every build; the lake already read all of them once a day."""
    if "error" in _LAKE_UK:     # tried this run and failed: the other series fail at once, not after another download
        raise RuntimeError(_LAKE_UK["error"])
    if "pages" not in _LAKE_UK:
        try:
            payload = _lake_uk_payload(now) if load is None else load()
        except Exception as e:
            _LAKE_UK["error"] = f"the lake's travel_uk file could not be read: {e!r}"[:200]
            raise RuntimeError(_LAKE_UK["error"]) from e
        pages = {}
        for c in payload.get("countries", []):
            if "changes" in c:   # files stored before 19 December 2026 have no change times
                pages[(c.get("base_path") or "").rsplit("/", 1)[-1]] = c["changes"]
        _LAKE_UK["pages"] = pages
    return _LAKE_UK["pages"]


def _lake_uk_payload(now=None):
    """The lake's newest travel_uk file, refused when it is older than UK_STALE_H (its job has stopped)."""
    import countrydata as D
    import lake
    row = D.latest(lake._manifests()).get("travel_uk")
    if not row:
        raise RuntimeError("the lake has no travel_uk file")
    now = now or dt.datetime.now(dt.timezone.utc)
    stored = dt.datetime.strptime(row["stored_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)
    if (now - stored).total_seconds() > UK_STALE_H * 3600:
        raise RuntimeError(f"the lake's travel_uk file is from {row['stored_at']}")
    return D.fetch(row, os.environ.get("GITHUB_REPOSITORY", "khourix/kestrel"))


def _fcdo(slugs):
    """UK advice updates a day over the theatre's countries, counted from each page's change history in the lake's file
    (the same history the page itself carries, so the same counts), the last 900 days."""
    def go():
        pages = lake_uk()
        missing = [s for s in slugs if s not in pages]
        if missing:
            raise RuntimeError(f"no change history in the lake's travel_uk file for {', '.join(missing)}")
        tot = {}
        for s in slugs:
            for d, v in S.fcdo_daily({"details": {"change_history": [{"public_timestamp": t} for t in pages[s]]}}):
                tot[d] = tot.get(d, 0.0) + v
        return sorted(tot.items())
    return go


for th, slugs in C.FCDO.items():
    add(f"fcdo_{th}", f"UK travel-advice updates: {TH[th]}", "behavioral", th, "daily", False,
        "A cluster of advisory rewrites precedes evacuations and airline suspensions.",
        _fcdo(slugs), url="https://www.gov.uk/foreign-travel-advice", sub="Advisories")


def _state(theatre):
    def go():
        v = S.state_levels(S.fetch_state(), C.STATE_ISO[theatre])
        # Live readings from October 2026 on (one level per country) go to their own file: the earlier ones summed every
        # item filed under a code (Gaza and the West Bank on top of Israel, Saint Kitts and Nevis under North Korea's code).
        live = f"state_main_{theatre}"
        store.append(live, v)
        return store.seed(f"state_{theatre}", store.daily(live))   # backfill/data holds the weekly Wayback captures back to 2018
    return go


for th in C.STATE_ISO:
    add(f"state_{th}", f"US travel-advisory level sum: {TH[th]}", "behavioral", th, "daily", False,
        "Any step change in a flat series is flagged. History from 2018 is rebuilt from weekly Wayback captures of the State Department page.", _state(th),
        url="https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html", sub="Advisories")


def _state_dep(theatre):
    def go():
        v = S.state_departures(S.fetch_state(), C.STATE_ISO[theatre])
        live = f"state_dep_main_{theatre}"
        store.append(live, v)
        pts = store.daily(live)
        first = pts[0][0] if pts else "9999"
        hist = store.backfill(f"state_dep_{theatre}") or store.backfill(f"state_od_{theatre}")   # ordered only, until the history is re-read
        return [(d, x) for d, x in hist if d < first] + pts
    return go


TELL_ONLY = ("state_dep_",)     # read by the timing panel only: never scored, never in the composite or the model
for th in C.STATE_ISO:
    add(f"state_dep_{th}", f"Countries with a US ordered or authorised departure: {TH[th]}", "behavioral", th, "daily", False,
        "A timing tell, not scored: the State Department sends staff or families home days before many strikes. Read by the timing panel (tells.py).",
        _state_dep(th), url="https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html", sub="Advisories")
    SERIES[-1]["scored"] = False


def _news(th):
    sid = f"news_{th}"

    def go():
        if os.environ.get("KESTREL_LIVE"):
            return S.fetch_gnews(sid, C.GNEWS[th], days=150)
        pts = store.cache_load(sid)
        if not pts:
            raise C.Pending("first refresh pending (news history fills from the news job)")
        return store.seed(sid, pts)   # the back-filled days before the live cache starts, when there are any
    return _cached(go)


def _gdelt(th, roots, share=False):
    def go():
        if os.environ.get("KESTREL_LIVE"):
            S.gdelt_update(days=150)
        pts = S.gdelt_series(th, roots, share)
        if not pts:
            raise C.Pending("first refresh pending (GDELT history fills from the news job)")
        return pts
    return _cached(go)


GD = "https://www.gdeltproject.org/"
for th in C.GNEWS:
    nm = TH[th]
    add(f"news_{th}", f"Headlines with warning language per day, {nm} (Google News)", "information", th, "daily", False,
        "Counts headlines pairing the theatre with mobilization, evacuation, airspace-closure or attack wording. Fast and backfilled, but it also reacts to events, so read it with the other groups.",
        _news(th), url="https://news.google.com/", sub="News")
    add(f"gdelt_posture_{th}", f"Military-posture events per day, {nm} (GDELT)", "information", th, "daily", False,
        "GDELT codes news into events; CAMEO class 15 (show of force, alert, mobilisation) precedes action. Reached through GDELT's daily files, which the API block does not cover.",
        _gdelt(th, ("15",)), url=GD, sub="Events")
    add(f"gdelt_threat_{th}", f"Threats and ultimatums per day, {nm} (GDELT)", "information", th, "daily", False,
        "CAMEO class 13: threats, demands and ultimatums, the diplomatic stage before force.",
        _gdelt(th, ("13",)), url=GD, sub="Events")
    add(f"gdelt_fight_{th}", f"Armed-attack events per day, {nm} (GDELT)", "information", th, "daily", False,
        "CAMEO classes 18 and 19 (assault, fight). Reactive, so it confirms escalation.",
        _gdelt(th, ("18", "19")), url=GD, sub="Events")

add("brent", "Brent crude, USD (FRED)", "financial", "iran", "daily", False, "Oil prices react to Gulf and Hormuz risk.",
    lambda: S.fetch_fred("DCOILBRENTEU", _key("FRED_API_KEY")), needs=["FRED_API_KEY"], url=FRED + "DCOILBRENTEU", sub="Fuel")
add("fx_ils", "Euro in shekels (ECB rate via Frankfurter); a rise means a weaker shekel", "financial", "israel", "daily", False,
    "Currency stress shows up before escalation.", lambda: S.fetch_frankfurter("ILS"), url="https://frankfurter.dev/", sub="Currency")
add("fx_pln", "Euro in zloty (ECB rate via Frankfurter); a rise means a weaker zloty", "financial", "europe_east", "daily", False,
    "Frontline currencies weaken when investors price in conflict risk.", lambda: S.fetch_frankfurter("PLN"),
    url="https://frankfurter.dev/", sub="Currency")
add("eu_gas", "EU natural gas price, USD per MMBtu (FRED, monthly)", "financial", "europe_east", "monthly", True,
    "Gas supply is the lever Russia pulls in a standoff with Europe.",
    lambda: S.fetch_fred("PNGASEUUSDM", _key("FRED_API_KEY"), days=2400), drop=0, needs=["FRED_API_KEY"],
    url=FRED + "PNGASEUUSDM", sub="Fuel")
add("wheat", "Wheat price, USD per tonne (FRED, monthly)", "financial", "ukraine", "monthly", True,
    "Black Sea grain exports are the first thing a Ukraine escalation hits.",
    lambda: S.fetch_fred("PWHEAMTUSDM", _key("FRED_API_KEY"), days=2400), drop=0, needs=["FRED_API_KEY"],
    url=FRED + "PWHEAMTUSDM", sub="Commodities")


# ============ Market stress proxies via Yahoo Finance (no key) ============
TD = "https://finance.yahoo.com/"
for sid, sym, label, th, why, direction in (
    ("gold", "GLD", "Gold ETF (GLD) price", "global", "Money runs to gold ahead of wars, and central banks buy it before sanctions.", "up"),
    ("tanker_equity", "STNG", "Tanker shipping stock (Scorpio Tankers)", "iran", "War-risk freight premia lift tanker equities when Hormuz and Gulf routes look unsafe.", "up"),
    ("container_equity", "ZIM", "Container shipping stock (ZIM)", "yemen", "Red Sea rerouting lifts container rates and the shipping stocks that gain from them.", "up"),
    ("israel_equity", "EIS", "Israel equity ETF (EIS)", "israel", "A falling Israeli equity index prices in escalation before it happens.", "down"),
    ("poland_equity", "EPOL", "Poland equity ETF (EPOL)", "europe_east", "Frontline equity markets fall when investors price a spillover.", "down"),
):
    add(sid, f"{label} (Yahoo Finance)", "financial", th, "daily", False, why, (lambda s=sym: S.fetch_market(s)),
        direction=direction, url=TD, sub="Markets")

# ============ Satellite thermal detections (NASA FIRMS, free key) ============
def _fires(th):
    """The theatre box's daily NOAA-20 detections: the standard archive to 2018, then the daily cache, which the build fills
    from the lake's world file (osint.firms_from_lake, in countrysignals.update). Until 20 December 2026 each series asked
    FIRMS's area API for its own box; the lake's file gives the same counts without a call per box."""
    def go():
        import osint
        pts = osint.firms_series(th)
        if not pts:
            raise C.Pending("NOAA-20 refresh pending (Suomi NPP stopped on 2 Nov 2026; the history fills over a few runs)")
        arch = store.backfill(f"firms_n20_{th}")
        if not arch or arch[-1][0] < "2026-01-01":
            # Not scored until the NOAA-20 archive is in (backfill.yml, source firms): an S-NPP baseline would not match
            raise C.Pending("NOAA-20 archive pending: run the firms backfill (Suomi NPP stopped on 2 Nov 2026)")
        # NOAA-20's standard-processing archive back to 2018, then the live NOAA-20 cache. A day the cache lacks after it
        # starts comes from the archive too, where the archive has it
        return sorted({**dict(arch), **dict(pts)}.items())
    return go


for th in C.FIRMS_BOX:
    add(f"firms_{th}", f"Satellite thermal detections per day, {TH[th]} (NASA FIRMS)", "geospatial", th, "daily", False,
        "Infrared satellites see shelling, strikes, burning depots and refinery fires within hours. A sustained rise inside a war-risk box is an early read on kinetic activity.",
        _fires(th), url="https://firms.modaps.eosdis.nasa.gov/map/", sub="Satellite")

def _fires_anom(th):
    def go():
        import firecls
        pts = firecls.series(th)
        if not pts:
            raise C.Pending("first refresh pending (the map run fills it; the archive replay seeds the history)")
        return pts
    return _cached(go)


for th in C.FIRMS_BOX:
    add(f"firms_anom_{th}", f"Unusual satellite fire detections per day, {TH[th]} (NASA FIRMS, classified)", "geospatial", th, "daily", False,
        "Only the heat with no usual reason: not a gas flare, plant, volcano or farm-burning season, or far hotter than a plant's normal. "
        "Shown for reading; it carries no weight until it passes its test (docs/FIREANOM_PLAN.md).",
        _fires_anom(th), needs=["FIRMS_MAP_KEY"], url="https://firms.modaps.eosdis.nasa.gov/map/", sub="Satellite")

# ============ Evacuation and maritime-incident headlines (Google News, backfilled by the news job) ============
SEA = {"iran": 'tanker OR vessel (attacked OR struck OR seized OR "boarded") (Hormuz OR "Gulf of Oman" OR "Persian Gulf" OR UKMTO)',
       "yemen": 'ship OR vessel OR tanker (attacked OR struck OR missile OR drone) ("Red Sea" OR "Gulf of Aden" OR Houthi OR UKMTO)',
       "ukraine": 'vessel OR ship OR tanker OR port (attacked OR struck OR drone OR mine) ("Black Sea" OR Odesa OR Novorossiysk)',
       "taiwan": 'vessel OR ship OR "coast guard" OR cable (blockade OR inspection OR boarded OR cut OR harassed) ("Taiwan Strait" OR Kinmen OR Matsu OR Taiwan)',
       "scs": 'vessel OR ship OR boat OR "coast guard" (collision OR "water cannon" OR blocked OR harassed OR seized) ("South China Sea" OR "Second Thomas" OR Scarborough)'}


def _newsq(sid, query):
    def go():
        if os.environ.get("KESTREL_LIVE"):
            return S.fetch_gnews(sid, query, days=150)
        pts = store.cache_load(sid)
        if not pts:
            raise C.Pending("first refresh pending (news history fills from the news job)")
        return pts
    return _cached(go)


for th, q in SEA.items():
    add(f"news_sea_{th}", f"Maritime attack headlines per day, {TH[th]} (Google News)", "geospatial", th, "daily", False,
        "Counts headlines on ships attacked, seized or boarded in the theatre's waters (the story UKMTO warnings feed). Seizures and harassment usually precede open strikes.",
        _newsq(f"news_sea_{th}", q), url="https://news.google.com/", sub="Sea")
add("news_evac_global", "Embassy drawdown and ordered-departure headlines per day, worldwide (Google News)", "behavioral", "global", "daily", False,
    "Governments ask staff and families to leave before strikes: 'ordered departure', 'authorized departure', 'embassy drawdown' and citizen evacuation notices.",
    _newsq("news_evac_global", '"ordered departure" OR "authorized departure" OR "embassy drawdown" OR "evacuate its citizens" OR "non-emergency personnel"'),
    url="https://news.google.com/", sub="Evacuation")


# ============ Added theatres: currencies, commodities and equities that price their risk ============
add("fx_twd", "Taiwan dollars per US dollar (Twelve Data)", "financial", "taiwan", "daily", False,
    "A weaker Taiwan dollar means capital is leaving ahead of a Strait crisis.",
    lambda: S.fetch_fx_current("USD/TWD", "DEXTAUS", _key("FRED_API_KEY")), url="https://twelvedata.com/", sub="Currency")
for sid, ccy, label, th, why in (
    ("fx_krw", "KRW", "Korean won per US dollar (ECB reference rate via Frankfurter)", "korea", "The won weakens first when a peninsula crisis is priced."),
    ("fx_inr", "INR", "Indian rupees per US dollar (ECB reference rate via Frankfurter)", "southasia", "Rupee stress shows up as India-Pakistan tension builds."),
):
    add(sid, label, "financial", th, "daily", False, why, (lambda c=ccy: S.fetch_frankfurter(c, base="USD")), direction="up",
        url="https://frankfurter.dev/", sub="Currency")
add("copper", "Copper price, USD per tonne (FRED, monthly)", "financial", "drc", "monthly", True,
    "Congo's copper and cobalt belt supplies a large share of world output, so mine and route disruption moves copper.",
    lambda: S.fetch_fred("PCOPPUSDM", _key("FRED_API_KEY"), days=2400), drop=0, needs=["FRED_API_KEY"], url=FRED + "PCOPPUSDM", sub="Commodities")
for sid, sym, label, th, why, direction in (
    ("taiwan_equity", "EWT", "Taiwan equity ETF (EWT)", "taiwan", "Taiwan's equity market, dominated by chip makers, falls when invasion or blockade risk is priced.", "down"),
    ("china_equity", "FXI", "China large-cap ETF (FXI)", "scs", "Chinese equities fall on sanction and conflict risk around the South China Sea and Taiwan.", "down"),
    ("korea_equity", "EWY", "Korea equity ETF (EWY)", "korea", "Seoul equities discount peninsula escalation.", "down"),
    ("india_equity", "INDA", "India equity ETF (INDA)", "southasia", "Indian equities fall when cross-border escalation is priced.", "down"),
    ("copper_miners", "COPX", "Copper miners ETF (COPX)", "drc", "Copper miners fall or spike on supply risk in Congo and Zambia.", "both"),
    ("latam_equity", "ILF", "Latin America 40 ETF (ILF)", "venezuela", "Regional equities discount Caribbean and Venezuelan escalation.", "down"),
    ("saudi_equity", "KSA", "Saudi Arabia equity ETF (KSA)", "gulf", "Saudi equities fall when strikes on Gulf oil sites or a wider Iran war are priced.", "down"),
    ("uae_equity", "UAE", "UAE equity ETF (UAE)", "gulf", "Emirati equities, heavy in Dubai and Abu Dhabi property and banks, fall when the Gulf looks exposed.", "down"),
    ("qatar_equity", "QAT", "Qatar equity ETF (QAT)", "gulf", "Qatari equities fall when Al Udeid or the LNG plants at Ras Laffan look exposed.", "down"),
):
    add(sid, f"{label} (Yahoo Finance)", "financial", th, "daily", False, why, (lambda s=sym: S.fetch_market(s)),
        direction=direction, url=TD, sub="Markets")


# Same-day proxies for the monthly or two-day-late FRED commodity series. Weightless until validate.py re-tests them (ZERO_WEIGHT below).
for sid, sym, label, th, why in (
    ("wheat_etf", "WEAT", "Wheat futures ETF (WEAT)", "ukraine", "Same-day read on Black Sea grain risk; the monthly wheat series above runs about three months late."),
    ("copper_etf", "CPER", "Copper futures ETF (CPER)", "drc", "Same-day read on Congo copper supply risk; the monthly copper series above runs about three months late."),
    ("brent_etf", "BNO", "Brent crude futures ETF (BNO)", "iran", "Same-day read on Gulf and Hormuz risk; FRED's Brent runs two days late."),
):
    add(sid, f"{label} (Yahoo Finance, Twelve Data fallback)", "financial", th, "daily", False, why, (lambda s=sym: S.fetch_market(s)),
        url=TD, sub="Commodities")

# ============ Radar ship counts (Sentinel-1), filled by the sar workflow ============
def _sar(box):
    def go():
        pts = store.cache_load(f"sar_{box}")
        if not pts:
            raise C.Pending("first refresh pending (the radar job fills this; history backfills in slices)")
        return pts
    return _cached(go)


for box, th, nm in (("hormuz", "iran", "the Strait of Hormuz"), ("bab_el_mandeb", "yemen", "Bab el-Mandeb"), ("gulf_of_aden", "yemen", "the Gulf of Aden")):
    add(f"sar_{box}", f"Radar-detected vessels per 10,000 km2 of sea, {nm} (Sentinel-1)", "geospatial", th, "daily", False,
        "Free live AIS has no receivers here, but radar satellites see every ship, including those with transponders off. Scenes arrive about every two days. "
        "Counts include oil rigs and miss small boats; a fall means fewer ships, a rise means more.",
        _sar(box), direction="down", url="https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc", sub="Sea")

# ============ Military bases watched by satellite (Sentinel-1 radar), filled by basewatch.py in the imagery workflow ============
def _bases(sid):
    def go():
        pts = store.cache_load(sid)
        if not pts:
            raise C.Pending("waiting for the imagery job to write the base counts")
        return pts
    return _cached(go)


def _base_theatres():
    import csv as _csv
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "bases_seed.csv"), newline="", encoding="utf-8") as f:
            return sorted({t for r in _csv.DictReader(f) for t in r["theatres"].split(";") if t in C.THEATRES})
    except OSError:
        return []


import basewatch as _bw   # noqa: E402  (standard library at import)
for th in (_base_theatres() if _bw.ALERTS else []):   # registered once the backfill test passed (docs/BASEWATCH_STUDY.md)
    add(f"bases_out_{th}", f"Bases with far fewer aircraft or ships than usual, {TH[th]} (Sentinel-1 radar)", "geospatial", th, "daily", False,
        "Sites where two radar passes in a week show far fewer bright objects on the aprons or in the harbour than that orbit usually sees. "
        "Al Udeid emptied four days before Iran struck it in June 2025. Passed its backfill test in 2026 (docs/BASEWATCH_STUDY.md).",
        _bases(f"bases_out_{th}"), url="https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc", sub="Satellite")
    add(f"bases_in_{th}", f"Bases with far more aircraft or ships than usual, {TH[th]} (Sentinel-1 radar)", "geospatial", th, "daily", False,
        "Sites where two radar passes in a week show far more bright objects than usual: aircraft or ships arriving. Counted with bases_out (docs/BASEWATCH_STUDY.md).",
        _bases(f"bases_in_{th}"), url="https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc", sub="Satellite")

# ============ Vessel presence from Global Fishing Watch (fills the gaps where live AIS has no receivers) ============
GFW_BOX = gfw.BOX
GFW = "https://globalfishingwatch.org/map"
for th, box in GFW_BOX.items():
    add(f"ais_presence_{th}", f"Vessel-hours at sea in the {TH[th]} waters box (Global Fishing Watch AIS)", "geospatial", th, "daily", False,
        "Satellite and coastal AIS vessel presence from Global Fishing Watch, about five days late. A fall means traffic is avoiding the area (war-risk premiums, closures); an unusual rise means surging naval or shipping activity. It fills the gap where live AIS has no receivers.",
        (lambda b=box: S.fetch_gfw_presence(b, _key("GFW_TOKEN"))),
        direction="both", needs=["GFW_TOKEN"], drop=3, url=GFW, sub="Sea")
    # Not tested yet (NOT_TESTED below): on the page, the map and the timing tells, outside the score until a test on the event list passes.
    for sid, label, why, fn, direction in (
        (f"darkships_{th}", f"Dark ships on satellite radar, {TH[th]} waters (Global Fishing Watch)",
         "Sentinel-1 radar detections of vessels sending no AIS, on each pass day (every few days, about five days late). Ships go dark to hide "
         "where they go: sanctions runs, military moves, ships avoiding being targeted.", gfw.darkships, "up"),
        (f"darkshare_{th}", f"Share of radar-detected ships sending no AIS, {TH[th]} waters (%)",
         "Dark detections as a percent of all radar detections that pass, so a pass that saw only part of the box does not look like a quiet day.",
         gfw.darkshare, "up"),
        (f"loiter_{th}", f"Ships loitering at sea, {TH[th]} waters (Global Fishing Watch)",
         "Loitering events that started each day: carrier vessels slowing or drifting for hours at sea, which is how ship-to-ship transfers "
         "and waiting out a threat look on AIS.", (lambda t, k: gfw.events("loitering", t, k)), "up"),
        (f"portcalls_{th}", f"Port calls in the {TH[th]} waters box (Global Fishing Watch)",
         "Port visits that started each day. A fall means shipping is staying away; a rise in a naval port can mean a fleet coming in.",
         (lambda t, k: gfw.events("port-visits", t, k)), "both"),
    ):
        add(sid, label, "geospatial", th, "daily", False, why, _slow(sid, (lambda f=fn, t=th: f(t, _key("GFW_TOKEN")))), direction=direction,
            needs=["GFW_TOKEN"], url=GFW, sub="Sea")


# ============ Civil flights at theatre airports, from the adsb.lol daily archives (kestrel/flights.py, docs/FLIGHTS.md) ============
def _flights(sid):
    def go():
        pts = store.backfill(sid)
        if not pts:
            raise C.Pending("no archive history yet (the adsb-daily job fills it)")
        return pts
    return go


for th in sorted(set(flights.THEATRE_ISO.values())):
    nm = TH[th]
    for key, label, domain, why, direction in (
        ("flights_dep", f"Airline departures from {nm} airports", "geospatial",
         "Airline flights seen taking off from the theatre's airports each day. Airlines cancel before governments act: Lufthansa dropped "
         "Tehran two days before Iran's April 2024 attack.", "down"),
        ("flights_div", f"Flights diverted away from {nm} airports", "geospatial",
         "Flights that landed somewhere other than the theatre airport their route goes to: closures, threats and GPS jamming on approach "
         "show up as diversions before they are announced.", "up"),
        ("flights_turnback", f"Airline turnbacks at {nm} airports", "geospatial",
         "Airline flights that landed back where they took off after 20 minutes to 4 hours, in view throughout.", "up"),
        ("flights_hold", f"Airliners holding before landing at {nm} airports", "geospatial",
         "Airline flights that circled at least twice near the airport they landed at: airspace closing for a while, or an airport shut.", "up"),
        ("bizjet_dep", f"Business-jet departures from {nm} airports", "behavioral",
         "Private jets leaving the theatre's airports each day. Business jets flew out of Moscow in the days before 24 February 2022; "
         "people with money and inside knowledge leave first.", "up"),
        ("bizjet_out", f"Business jets flying out of {nm} to other countries", "behavioral",
         "The business-jet departures that landed outside the theatre.", "up"),
    ):
        add(f"{key}_{th}", label + " (adsb.lol)", domain, th, "daily", False,
            why + " Counted from the adsb.lol daily archive, one day behind (docs/FLIGHTS.md).", _flights(f"{key}_{th}"), direction=direction,
            url=ADS, sub="Air" if domain == "geospatial" else "Travel")


# ============ Derived indicators, built from series already collected ============
def _package(th):
    """Tanker, surveillance and fighter aircraft present together: counts each class, multiplied by the number of classes present (strike packaging)."""
    def go():
        cls = {c: dict(store.backfill(f"adsb_{th}_{c}")) for c in ("tanker", "isr", "fighter")}
        days = sorted(set().union(*[set(v) for v in cls.values()]))
        out = []
        for d in days:
            vals = [cls[c].get(d, 0.0) for c in cls]
            out.append((d, sum(vals) * sum(1 for v in vals if v > 0)))
        if not out:
            raise C.Pending("no archive history yet (the adsb backfill fills it)")
        return out
    return go


for th in ADSB_TH:
    add(f"package_{th}", f"Strike-package index over {TH[th]} (tankers + AWACS/ISR + fighters together)", "geospatial", th, "daily", False,
        "Derived: tankers, surveillance aircraft and fighters present at the same time. Packaged air power is how operations are staged; any one alone is routine. Built from the archive daily counts.",
        _package(th), url=ADS, sub="Derived")


def _preforce(th):
    def go():
        if os.environ.get("KESTREL_LIVE"):
            S.gdelt_update(days=150)
        pts = _sum([S.gdelt_series(th, ("13",)), S.gdelt_series(th, ("15",))])
        if not pts:
            raise C.Pending("first refresh pending (GDELT history fills from the news job)")
        return pts
    return _cached(go)


for th in C.GNEWS:
    # shares of all coded events: a rise in coverage of a country does not move them, a change in the kind of event does
    for key, roots, nm, why in (("threat", ("13",), "Threat share", "Threats and ultimatums (CAMEO 13) per 1,000 coded events."),
                                ("posture", ("15",), "Posture share", "Military-posture events (CAMEO 15) per 1,000 coded events."),
                                ("fight", ("18", "19"), "Armed-attack share", "Assault and fight events (CAMEO 18, 19) per 1,000 coded events. Reactive, so it confirms escalation."),
                                ("preforce", ("13", "15"), "Pre-force share", "Threats plus military posture events per 1,000 coded events; the strongest broad lead in the methodology review.")):
        add(f"gdeltshare_{key}_{th}", f"{nm}, {TH[th]} (GDELT)", "information", th, "daily", False, why + " A share, so changes in news volume do not move it.",
            _gdelt(th, roots, True), url=GD, sub="Events")
    add(f"gdelt_preforce_{th}", f"Pre-force index: threats plus military posture events per day, {TH[th]} (GDELT)", "information", th, "daily", False,
        "Derived: ultimatums (CAMEO 13) and shows of force (CAMEO 15) together. Escalation ladders run threat, then posture, then force, so both rising together is the pattern that precedes strikes.",
        _preforce(th), url=GD, sub="Derived")


# ============ Japan Coast Guard warnings: NAVAREA XI (Japan coordinates it) and Japan's own navigational warnings ============
for th in ("korea", "taiwan", "scs"):
    add(f"jcg_{th}", f"New firing, missile and exercise warnings, last 30 days, {TH[th]} waters (Japan Coast Guard)", "geospatial", th, "daily", False,
        "Live-fire, missile and exercise notices broadcast by Japan's Coast Guard for the northwest Pacific, including South Korean firing areas and "
        "North Korean launch windows; exercises are announced before they happen. Kept from 10 October 2026 and counted from 9 November.",
        (lambda t=th: extras.jcg_series(t)), url="https://www1.kaiho.mlit.go.jp/TUHO/keiho/navarea11.html", sub="Warnings")


# ============ China MSA military navigational warnings by issuing bureau (mobile-site list API; history from backfill.py msa) ============
for th, where in (("taiwan", "East China Sea and Taiwan Strait"), ("scs", "South China Sea and Gulf of Tonkin"), ("korea", "Yellow Sea and Bohai")):
    add(f"msa_{th}", f"China's military navigational warnings, last 30 days, {TH[th]} waters (China MSA)", "geospatial", th, "daily", False,
        f"Closures China's Maritime Safety Administration posts for military exercises, live fire and missile tests ({where}). "
        "Counts routine and live-fire closures; the PLA's largest drills around Taiwan (2022, 2023, 2024) were announced through Xinhua instead, so this tracks the tempo around them. History from July 2020, when all three seas post to the list.",
        (lambda t=th: extras.msa_series(t)), url="https://www.msa.gov.cn/msacncms_wap/pages/info_warn.jhtml?channelId=9c219298b27f460e995a99401b3ff6af", sub="Warnings")


# ============ China Customs: monthly exports to the countries at war or under sanctions (GACC English Monthly Bulletin) ============
for key, th, nm in (("russia", "ukraine", "Russia"), ("belarus", "ukraine", "Belarus"), ("iran", "iran", "Iran"), ("dprk", "korea", "North Korea")):
    add(f"gacc_{key}", f"China's exports to {nm}, US$ million a month (China Customs)", "logistics", th, "monthly", True,
        f"What China ships to {nm} each month, from its own customs bulletin, about three weeks after the month ends. A supplier stocking a partner "
        "before or during a war shows up here first; Comtrade's mirror data carries the same flow months later.",
        (lambda k=key: extras.gacc_series(k)), drop=0, url=extras.GACC_MONTHLY, sub="Trade")


# ============ Official UKMTO incident counts (the Royal Navy maritime trade centre feed behind ukmto.org) ============
for th in ("iran", "yemen"):
    add(f"ukmto_{th}", f"UKMTO incident reports in last 30 days, {TH[th]} waters (official)", "geospatial", th, "daily", False,
        "Suspicious approaches, hijackings and attacks reported by masters to UKMTO. Harassment and approaches usually precede strikes on shipping. The feed keeps about 100 days, so the history starts a month after its oldest incident.",
        (lambda t=th: __import__("osint").ukmto_series(t)), url="https://www.ukmto.org/recent-incidents", sub="Sea")


# ============ Israel's rocket, missile and drone sirens (Tzeva Adom, which mirrors Home Front Command alerts) ============
add("tzeva_israel", "Rocket, missile and drone alert waves in Israel, last 7 days (Tzeva Adom)", "geospatial", "israel", "daily", False,
    "Each wave is one attack that set off Home Front Command sirens: rockets from Gaza or Lebanon, missiles from Iran or Yemen, hostile drones. "
    "Sirens less than 10 minutes apart count as one wave. Reactive, so it confirms escalation, and a run of waves marks a new round. "
    "Tzeva Adom serves only its latest 50 waves; the history before them comes from the open mirror of Home Front Command alerts, back to July 2014.",
    (lambda: __import__("osint").tzeva_series()), url="https://www.tzevaadom.co.il/", sub="Strikes")

# ============ Crisis Group CrisisWatch alerts (read from the Crisis Group RSS feed; the CrisisWatch pages themselves refuse automated readers) ============
for th in __import__("osint").CW_THEATRE:
    add(f"crisiswatch_{th}", f"CrisisWatch rating, {TH[th]} region: 2 for a conflict-risk alert, plus 1 for a deteriorated situation (Crisis Group)", "information", th, "monthly", False,
        "Crisis Group's monthly global tracker, written by its country analysts. A conflict-risk alert is their judgement that a war or a sharp escalation is likely in the coming month. "
        "Read from the issue posted in Crisis Group's RSS feed and kept from October 2026.",
        (lambda t=th: __import__("osint").crisiswatch_series(t)), drop=0, url="https://www.crisisgroup.org/crisiswatch", sub="Expert")


# ============ Ukraine air-raid alerts (alerts.in.ua; news.yml fills the cache every 6 hours) ============
add("uaair_ukraine", "Air-raid alerts on whole oblasts across Ukraine, last 7 days (alerts.in.ua)", "geospatial", "ukraine", "daily", False,
    "Each count is one oblast (or Kyiv city) placed under air-raid alert. A Russian missile or drone wave sets off most of the country at once, so the "
    "count rises with each wave. Reactive, so it confirms escalation. The service keeps a month per region; the archive starts on 10 October 2026, a month back.",
    _slow("uaair_ukraine", lambda: __import__("osint").ua_air_series(_key("ALERTS_IN_UA_TOKEN"))), needs=["ALERTS_IN_UA_TOKEN"], url="https://alerts.in.ua/", sub="Strikes")


# ============ Bluesky war talk per theatre (Jetstream firehose sample, five minutes every half hour; news.yml fills the cache) ============
for th in extras.KEYS:
    add(f"bsky_{th}", f"Bluesky posts about war naming {TH[th]}, per 10,000 English posts", "information", th, "daily", False,
        "Share of English Bluesky posts that name the theatre and use war words (strike, missiles, troops, evacuation). A share, so the network's growth "
        "does not move it. Social talk spikes with the news, so it mostly confirms; a rise before the headlines is the signal worth watching.",
        _slow(f"bsky_{th}", (lambda t=th: __import__("osint").bsky_series(t))), url="https://docs.bsky.app/blog/jetstream", sub="Social")


# ============ ACLED conflict-event counts via HDX HAPI (the open route to ACLED data; ~2 months behind) ============
HAPI_LOC = {"ukraine": ("UKR",), "europe_east": ("POL", "LTU", "LVA", "EST"), "iran": ("IRN",), "yemen": ("YEM",), "israel": ("ISR", "PSE", "LBN"),
            "iraq": ("IRQ",), "gulf": ("SAU", "ARE", "QAT", "BHR", "KWT", "OMN"), "lebanon": ("LBN",), "syria": ("SYR",),
            "scs": ("PHL",), "southasia": ("IND", "PAK"), "libya": ("LBY",), "sudan": ("SDN", "SSD"), "drc": ("COD",), "venezuela": ("VEN", "COL")}
_ACLED_REC = {}     # the record's ACLED sums, read once a run


def _acled(locs, kinds):
    """ACLED events a month over the theatre's countries. Once the country record's ACLED sums (countryacled.py: HAPI read a
    month of every country at a time) run without a gap from January 1997: the sum of its countries' sums. Until then HAPI a
    country at a time, as before 19 December 2026. That call stops at 200,000 rows, and HAPI gives a row for every admin area,
    kind and month, so it cut Venezuela's series to about half of Colombia's events and Sudan's by 1 to 13% a month; and it
    took more than the 8 minutes the build gives a host (PER_COUNTRY.md)."""
    def go():
        import countryacled as A
        if "rec" not in _ACLED_REC:
            _ACLED_REC["rec"] = A.read()
        if A.complete(_ACLED_REC["rec"]):
            return A.theatre(_ACLED_REC["rec"], locs, kinds)
        return S.fetch_hapi_events(locs, kinds)
    return go


for th, locs in HAPI_LOC.items():
    add(f"acled_demo_{th}", f"Demonstrations per month, {TH[th]} region (ACLED via HDX HAPI)", "behavioral", th, "monthly", True,
        "Protest waves and unrest precede and accompany regime stress, mobilisation and war decisions. ACLED data through the open HDX HAPI feed, about two months behind.",
        _acled(locs, ("demonstration",)), drop=0, url="https://hapi.humdata.org/", sub="Unrest")
    if th != "europe_east":
        add(f"acled_viol_{th}", f"Political violence and civilian-targeting events per month, {TH[th]} region (ACLED via HDX HAPI)", "geospatial", th, "monthly", True,
            "Counts of armed clashes, strikes and attacks on civilians coded by ACLED. Reactive, so it confirms escalation. Open HDX HAPI feed, about two months behind.",
            _acled(locs, ("political_violence", "civilian_targeting")), drop=0, url="https://hapi.humdata.org/", sub="Conflict events")

# The full download takes about ten minutes, so news.yml fetches it every 6 hours and the build only reads the cache
# (no 'every' cadence below: the build re-reading the cache would re-stamp it and the slow job would never refetch).
for th, box in C.BOXES.items():
    add(f"ucdp_deaths_{th}", f"Deaths in organised violence per month, {TH[th]} region (UCDP)", "geospatial", th, "monthly", True,
        "Uppsala's event-by-event conflict dataset: best-estimate deaths from battles, one-sided attacks and non-state clashes inside the theatre box. Reactive, so it confirms escalation. Runs two to three months behind and is revised.",
        _slow(f"ucdp_deaths_{th}", lambda b=box: S.fetch_ucdp(b, _key("UCDP_TOKEN"))), drop=0, needs=["UCDP_TOKEN"], url="https://ucdp.uu.se/", sub="Conflict events")

# ============ Open sources found in the Argos Atlas review (November 2026; kestrel/openfeeds.py, kestrel/sanctions.py) ============
# All new and untested (NOT_TESTED below): on the page, the map and the forward record, outside the score.
HZ = "https://hormuz.now/"
add("hormuz_cross_iran", "Ships crossing the Strait of Hormuz per day (hormuz.now)", "geospatial", "iran", "daily", False,
    "Crossings both ways, counted by hormuz.now from several AIS feeds; free AIS hears almost nothing in the Gulf, and PortWatch posts a week late. "
    "A fall means shipping is avoiding the strait. History from 19 October 2026, so it is a forward record, not a backtest. "
    + openfeeds.HORMUZ_CREDIT + ".", openfeeds.hormuz_crossings, direction="down", url=HZ, sub="Sea")
add("hormuz_silent_iran", "Ships near the Strait of Hormuz whose AIS went silent (hormuz.now)", "geospatial", "iran", "daily", False,
    "Ships that stopped transmitting near the strait: masters switch AIS off under threat or to hide a crossing. Snapshots start now. "
    + openfeeds.HORMUZ_CREDIT + ".", _snap("hormuz_silent_iran", lambda: openfeeds.hormuz_now("silent")), url=HZ, sub="Sea")
add("hormuz_waiting_iran", "Ships waiting to cross the Strait of Hormuz (hormuz.now)", "geospatial", "iran", "daily", False,
    "Ships holding off the strait rather than crossing: a queue builds when owners wait for escorts or for a threat to pass. Snapshots start now. "
    + openfeeds.HORMUZ_CREDIT + ".", _snap("hormuz_waiting_iran", lambda: openfeeds.hormuz_now("waiting")), url=HZ, sub="Sea")
for th in C.BOXES:
    add(f"geoconf_{th}", f"Events geolocated from photo or video, last 30 days, {TH[th]} (GeoConfirmed)", "geospatial", th, "daily", False,
        "Strikes, clashes and damage that GeoConfirmed's volunteers placed on the map from footage, inside the theatre box. Verified, so it "
        "confirms rather than leads; volunteer effort varies, so the count partly measures attention. Volunteers geolocate days after the event, "
        "so the last week is left out. History from January 2023.",
        (lambda t=th: openfeeds.geoconf_series(t)), drop=7, url="https://geoconfirmed.org/", sub="Conflict events")
for th in openfeeds.ISO2:
    add(f"ca_{th}", f"Canada travel-advisory level sum: {TH[th]}", "behavioral", th, "daily", False,
        "Canada's advice per country (1 normal precautions to 4 avoid all travel), summed over the theatre's countries, beside the US and UK "
        "advice: a raise by a third government makes an evacuation signal stronger. Snapshots start now.",
        _snap(f"ca_{th}", lambda t=th: openfeeds.canada_level(t)), url="https://travel.gc.ca/travelling/advisories", sub="Advisories")
add("deepstate_gain_ukraine", "Ukrainian territory Russia took in the last 7 days, km² (DeepStateMap)", "geospatial", "ukraine", "daily", False,
    "Change in the area DeepStateMap marks as occupied (since and before 24 February 2022) against the map a week earlier; negative when "
    "Ukraine takes ground back. Measures the ground war, so it confirms rather than leads. History from every map version DeepStateMap keeps.",
    openfeeds.deepstate_series, url="https://deepstatemap.live/", sub="Ground war")
add("warspot_ukraine", "Russian equipment losses documented with photo or video, last 7 days (WarSpotting)", "geospatial", "ukraine", "daily", False,
    "Tanks, armoured vehicles, artillery and other Russian equipment shown destroyed, damaged, abandoned or captured, counted on the day it was "
    "lost. Losses are documented days to weeks later, so the newest week is left out. Measures the intensity of ground fighting; coincident.",
    openfeeds.warspot_series, drop=7, url="https://ukr.warspotting.net/", sub="Ground war")


def _ais_sanctioned(sid):
    def go():
        pts = store.cache_load(sid)
        if not pts:
            raise C.Pending("first day pending (the AIS job writes a day once the sanctions list is downloaded)")
        return pts
    return _cached(go)


for _r, (_box, th) in __import__("aiswatch").REGIONS.items():
    add(f"aisday_sanctioned_{_r}", f"Ships on the US sanctions list heard on AIS per day, {_r} waters", "logistics", th, "daily", False,
        "Tankers and cargo ships named on the US Treasury's sanctions list (matched by IMO number or MMSI) heard in the region each day: the "
        "shadow fleet that carries Russian and Iranian oil. Free AIS hears the Baltic, the Black Sea and the eastern Mediterranean well.",
        _ais_sanctioned(f"aisday_sanctioned_{_r}"), url="https://sanctionssearch.ofac.treas.gov/", sub="Sea")
for th in sorted(set(flights.THEATRE_ISO.values())):
    add(f"flights_sanc_{th}", f"Flights by US-sanctioned aircraft at {TH[th]} airports (adsb.lol)", "logistics", th, "daily", False,
        "Take-offs and landings at the theatre's airports by aircraft on the US Treasury's sanctions list, matched by tail number or Mode S code. "
        "Sanctioned cargo carriers fly arms and parts without a military flag, so the military-aircraft counts miss them. One day behind.",
        _flights(f"flights_sanc_{th}"), url=ADS, sub="Air")

# ============ How often each source is worth fetching (hours between full fetches) ============
# Slow-moving sources are re-read from their cache in between, so the page can rebuild every 30 minutes
# for the live layers without hammering rate-limited APIs.
for _s in SERIES:
    _id = _s["id"]
    if _id.startswith(("us_", "eu_", "dod_", "acled_", "gacc_")) and _s["kind"] == "monthly":
        _s["every"] = 20      # trade and contract data change monthly, after a lag
    elif "FRED_API_KEY" in _s["needs"] or "fetch_market" in _s["fetch"].__code__.co_names:
        _s["every"] = 6       # daily closes
    elif _id.startswith(("portwatch_", "fcdo_", "crisiswatch_")):
        _s["every"] = 12      # PortWatch posts weekly, FCDO rewrites advice rarely, CrisisWatch is monthly
    elif _id.startswith("deepstate_"):
        _s["every"] = 3       # a new map version most days; the first runs read the back history 150 versions at a time
    elif _id.startswith(("ioda_", "ooni_", "ports_", "cfr_", "gas_", "power_", "fx_", "msa_", "jcg_", "navwarn_")):
        _s["every"] = 3
    elif _id.startswith(("geoconf_", "ca_", "warspot_")):
        _s["every"] = 6       # GeoConfirmed's files are large; Canada rewrites advice rarely
    elif _id.startswith(("ais_presence_", "choke_")):
        _s["every"] = 12      # one call per box; the source posts daily with a ~5 day delay


# ============ Zero weight: families the methodology review found to be noise ============
# bases_ left this list on 2026-10-17, when the base watch passed its backfill test (docs/BASEWATCH_STUDY.md).
# Their noise-to-signal ratio on 78 labelled events (2018-2026) was 1 or more, so they raised false alarms without adding
# warning (docs/METHODOLOGY.md, "Zero-weight families"). They stay on the page and keep being scored; the composite ignores
# them until a refit shows they lead events. Remove an id here to give it weight again.
ZERO_WEIGHT = ("ioda_", "ooni_", "diesel_nyh", "jet_fuel_gulf", "fx_ils", "dod_build_", "wheat_etf", "copper_etf", "brent_etf", "sar_", "firms_anom_")
for _s in SERIES:
    if _s["id"].startswith(ZERO_WEIGHT):
        _s["scored"] = False

# ============ Not tested yet: new families added in October 2026 (docs/FLIGHTS.md, docs/SHIPS.md) ============
# Shown on the page and the map and read by the timing tells, but outside the composite and the model until a test written
# down before it is run, on the labelled event list, shows they lead events (docs/METHODOLOGY.md). Remove a prefix to give it weight.
# Series that only read files already in the repository (the adsb.lol daily archives, and indices derived from them; the FIRMS
# box counts the build cuts from the lake's daily file, and the unusual-fire counts the map layer keeps). They make no network
# call, so a source being down this run says nothing about them: run.collect never skips them for it, and their failures never
# count toward a source being down. They are judged by their newest day (LOCAL_STALE_H), not by a fetch that cannot fail.
LOCAL = ("flights_", "bizjet_", "package_", "adsb_", "firms_")
for _s in SERIES:
    _s["local"] = _s["id"].startswith(LOCAL)
    _s["cached"] = _s["local"] or bool(getattr(_s["fetch"], "cached", False))
    _s["offline"] = _s["local"] or bool(getattr(_s["fetch"], "offline", False))   # no network call (_offline)

NOT_TESTED = ("pizza_", "flights_", "bizjet_", "darkships_", "darkshare_", "loiter_", "portcalls_", "choke_", "navwarn_",
              "hormuz_", "geoconf_", "ca_", "deepstate_", "warspot_", "aisday_sanctioned_")   # the last six from the Argos Atlas review, November 2026
for _s in SERIES:
    if _s["id"].startswith(NOT_TESTED):
        _s["scored"] = False
        _s["untested"] = True


# ============ Prices scored on their change ============
# A price that trends sits above its own yearly baseline for months: gold, copper, FX and the defence stocks read z >= 2 on
# 20-34% of calm days when scored on their level (docs/INDICATORSTUDY.md). Scored on their % change (20 trading days,
# 3 months for monthly series) the same series do so on 2-10%. VIX and power prices mean-revert, so they keep their level.
CHANGE_SCORED = ("def_", "brent", "gold", "fx_", "tanker_equity", "container_equity", "israel_equity", "poland_equity", "taiwan_equity",
                 "china_equity", "korea_equity", "india_equity", "latam_equity", "saudi_equity", "uae_equity", "qatar_equity", "copper", "eu_gas", "wheat", "diesel_nyh", "jet_fuel_gulf")
for _s in SERIES:
    if _s["domain"] == "financial" and _s["id"].startswith(CHANGE_SCORED):
        _s["transform"] = "chg"


# ============ Steps and actions scored as events ============
# An advisory level is a decision that holds for months: scored as a level, one raise read +5 against a flat year and kept
# reading high until the year baseline caught up. Scored on its step (the change in the last 14 days) it reads when the
# decision is made and goes quiet after. A CrisisWatch rating is already a monthly judgement, so its newest value is the
# reading (it could never have been scored as a level: that needs 40 issues). stats._scored_as_event has the scales.
for _s in SERIES:
    if _s["id"].startswith(("state_", "ca_")) and not _s["id"].startswith(TELL_ONLY):
        _s["transform"] = "step"
    elif _s["id"].startswith("crisiswatch_"):
        _s["transform"] = "event"
