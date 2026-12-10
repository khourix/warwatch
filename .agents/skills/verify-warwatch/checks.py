#!/usr/bin/env python3
"""verify-warwatch checks. Run through verify.sh: quick | full | live-read.

Prints one verdict line per check (PASS, FAIL or SKIP) and exits 0 only when no check failed.
Evidence goes to <repo>/.verify-evidence/<YYYYmmdd-HHMMSS>/. Standard library only.
"""
import datetime as dt
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET

ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=os.path.dirname(os.path.abspath(__file__)),
                      capture_output=True, text=True, check=True).stdout.strip()
WW = os.path.join(ROOT, "warwatch")
LIVE = "https://khourix.github.io/warwatch/"
LEVELS = ("Normal", "Watch", "Elevated", "Critical", "insufficient data")
MAX_AGE_MIN = 90

# The never list (SKILL.md). Every command this script runs goes through sh(), which refuses these.
NEVER = [
    (re.compile(r"\bgit\b.*\bpush\b"), "git push: the public repo is written only by its own workflows"),
    (re.compile(r"\bgh\b.*\bworkflow\b.*\b(run|enable|disable)\b"), "gh workflow run: never trigger workflows"),
    (re.compile(r"\bgh\b.*\b(pr\s+merge|api\b.*-X\s*(POST|PUT|PATCH|DELETE))"), "gh write calls"),
    (re.compile(r"\brun\.py\b(?!.*--demo)"), "run.py without --demo fetches live data and appends forward/log.csv"),
    (re.compile(r"\b(validate\.py\s+fit|forward_score\.py)\b"), "refit and forward scoring rewrite committed files"),
]


class Refused(Exception):
    pass


def guard(cmd):
    line = " ".join(cmd)
    for rx, why in NEVER:
        if rx.search(line):
            raise Refused(f"refused ({why}): {line}")


def sh(cmd, log=None, timeout=900, env=None, cwd=ROOT):
    guard(cmd)
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout,
                       env=dict(os.environ, **(env or {})))
    if log:
        with open(log, "w") as f:
            f.write(f"$ {' '.join(cmd)}\nexit {p.returncode}\n--- stdout\n{p.stdout}\n--- stderr\n{p.stderr}")
    return p


class Run:
    def __init__(self, level):
        self.level = level
        self.ev = os.path.join(ROOT, ".verify-evidence", dt.datetime.now().strftime("%Y%m%d-%H%M%S"))
        os.makedirs(self.ev, exist_ok=True)
        self.tmp = tempfile.mkdtemp(prefix="verify-warwatch-")
        self.results = []

    def check(self, name, fn):
        t0 = time.time()
        try:
            out = fn()
            verdict, detail = out if isinstance(out, tuple) else ("PASS", out or "")
        except AssertionError as e:
            verdict, detail = "FAIL", str(e)
        except Exception as e:  # noqa: BLE001 - a crash in a check is a failed check
            verdict, detail = "FAIL", f"{type(e).__name__}: {e}"
        line = f"{verdict:4}  {name:18} {detail}  ({time.time() - t0:.0f}s)"
        print(line, flush=True)
        self.results.append((verdict, name, line))

    def finish(self):
        failed = [n for v, n, _ in self.results if v == "FAIL"]
        verdict = "FAIL" if failed else "PASS"
        summary = f"verify-warwatch {self.level}: {verdict}" + (f" (failed: {', '.join(failed)})" if failed else "")
        with open(os.path.join(self.ev, "summary.txt"), "w") as f:
            f.write("\n".join(l for _, _, l in self.results) + "\n" + summary + "\n")
        shutil.rmtree(self.tmp, ignore_errors=True)   # scratch only; the evidence folder stays
        print(summary)
        print("evidence:", os.path.relpath(self.ev, ROOT))
        return 1 if failed else 0


# ---------- quick ----------

def c_never_guard(r):
    "The guard refuses every Never command and allows the demo render."
    for cmd in (["git", "push", "origin", "HEAD"], ["gh", "workflow", "run", "warwatch.yml"],
                ["python3", "warwatch/run.py", "--out", "site/index.html"], ["python3", "warwatch/validate.py", "fit"]):
        try:
            guard(cmd)
        except Refused:
            continue
        raise AssertionError(f"guard let through: {' '.join(cmd)}")
    guard(["python3", "warwatch/run.py", "--demo", "buildup", "--out", "x/index.html"])
    return "4 never-list commands refused, demo render allowed"


def c_unit_tests(r):
    "Unittest discovery in warwatch/tests passes."
    # unittest discovery. The README form (`python3 test_warwatch.py`) runs the same tests while the
    # unittest.main() guard stays last (MainGuardIsLast checks it); discovery does not depend on that order.
    p = sh([sys.executable, "-m", "unittest", "test_warwatch"], log=os.path.join(r.ev, "unit-tests.log"),
           env={"WARWATCH_HISTORY": os.path.join(r.tmp, "history-tests")}, cwd=os.path.join(WW, "tests"))
    ran = re.findall(r"Ran (\d+) tests?", p.stderr)
    assert p.returncode == 0, f"exit {p.returncode}; see unit-tests.log: " + (p.stderr.strip().splitlines() or ["?"])[-1]
    return f"{ran[-1] if ran else '?'} tests OK"


# ---------- full ----------

def snapshot():
    """Everything a render must not touch: hashes of the forward records and history CSVs, and the git status lines."""
    files = glob.glob(os.path.join(ROOT, "forward", "**"), recursive=True) + glob.glob(os.path.join(WW, "history", "**"), recursive=True)
    snap = {}
    for p in sorted(f for f in files if os.path.isfile(f)):
        with open(p, "rb") as f:
            snap[os.path.relpath(p, ROOT)] = hashlib.sha256(f.read()).hexdigest()
    st = sh(["git", "status", "--porcelain", "--untracked-files=all"]).stdout
    snap["git status"] = "\n".join(l for l in st.splitlines() if ".verify-evidence/" not in l)
    return snap


def c_render(r):
    "The demo render writes feed.xml, audit.json, index.json and data/v1/brief.json."
    r.site = os.path.join(r.tmp, "site")
    p = sh([sys.executable, "warwatch/run.py", "--demo", "buildup", "--out", os.path.join(r.site, "index.html")],
           log=os.path.join(r.ev, "render.log"), env={"WARWATCH_HISTORY": os.path.join(r.tmp, "history-render")})
    assert p.returncode == 0, f"run.py --demo buildup exit {p.returncode}; see render.log"
    missing = [f for f in OUTPUTS if not os.path.isfile(os.path.join(r.site, f))]
    assert not missing, "missing " + ", ".join(missing)
    for f in ("audit.json", "index.json", "feed.xml"):
        shutil.copyfile(os.path.join(r.site, f), os.path.join(r.ev, "demo-" + f))
    return ", ".join(OUTPUTS) + " written (the page itself is the app: see app-pages)"


# what run.py writes; the old one-file page (index.html, series.json) retired on 7 Dec 2026 (audit S3)
OUTPUTS = ("feed.xml", "audit.json", "index.json", "data/v1/brief.json")


def data_files(site):
    """Every JSON file of the data contract (data/v1/), which the app reads."""
    return sorted(glob.glob(os.path.join(site, "data", "v1", "**", "*.json"), recursive=True))


def c_parse(r):
    "Every JSON output and the feed parse."
    for f in ("audit.json", "index.json"):
        with open(os.path.join(r.site, f)) as fh:
            json.load(fh)
    files = data_files(r.site)
    for f in files:
        with open(f) as fh:
            json.load(fh)
    items = ET.parse(os.path.join(r.site, "feed.xml")).getroot().findall(".//item")
    return f"audit.json, index.json and {len(files)} data/v1 files parse; feed.xml parses ({len(items)} items)"


def c_levels(r):
    "Every theatre, region and the global area has a level."
    with open(os.path.join(r.site, "index.json")) as f:
        s = json.load(f)
    areas = dict(s["theatres"], **{"global": s["global"]})
    bad = {a: v.get("level") for a, v in areas.items() if v.get("level") not in LEVELS}
    assert not bad, f"areas without a valid level: {bad}"
    count = {}
    for v in areas.values():
        count[v["level"]] = count.get(v["level"], 0) + 1
    return f"{len(areas)} areas, all with a level {count}"


def walk_urls(x, path=""):
    """Every value under a key named url or u in the page data (series sources, official reports, markets)."""
    if isinstance(x, dict):
        for k, v in x.items():
            if k in ("url", "u") and not isinstance(v, (dict, list)):
                yield path + "." + k, v
            else:
                yield from walk_urls(v, path + "." + str(k))
    elif isinstance(x, list):
        for i, v in enumerate(x):
            yield from walk_urls(v, f"{path}[{i}]")


def c_links_data(r):
    "Every source link in data/v1 is an http(s) URL."
    urls = []
    for f in data_files(r.site):
        with open(f) as fh:
            urls += list(walk_urls(json.load(fh), os.path.relpath(f, r.site)))
    bad = [(k, v) for k, v in urls if v not in (None, "") and not re.match(r"^https?://[^\s/]+\.[^\s]+$", str(v))]
    assert not bad, f"{len(bad)} malformed source links: {bad[:5]}"
    have = [v for _, v in urls if v]
    assert have, "no source links in the data"
    return f"{len(have)} source links in data/v1, all http(s) URLs"


def c_model_ran_key(r):
    "audit.json carries model_ran, and it is false on the demo render."
    with open(os.path.join(r.site, "audit.json")) as f:
        a = json.load(f)
    assert "model_ran" in a, "audit.json has no model_ran"
    assert a["model_ran"] is False, f"demo render must report model_ran false (demo skips the model), got {a['model_ran']!r}"
    return "audit.json model_ran=false on the demo render (demo skips the model by design)"


MODEL_PROBE = """
import json, os, sys
sys.path.insert(0, "warwatch")
import demo, model, run
res = run.evaluate(demo.scenario("buildup"))
res = model.apply(res, forward_path=os.devnull)
m = res.get("model") or {}
print(json.dumps({"ran": bool(m), "version": m.get("version"), "active": m.get("active"),
                  "theatres": {t: round(v["p"], 4) for t, v in (m.get("theatres") or {}).items()}, "expected": model.TH}))
"""


def c_model_runs(r):
    "model.apply gives a probability for every theatre."
    p = sh([sys.executable, "-c", MODEL_PROBE], log=os.path.join(r.ev, "model-probe.log"),
           env={"WARWATCH_HISTORY": os.path.join(r.tmp, "history-model")})
    assert p.returncode == 0, f"model probe exit {p.returncode}; see model-probe.log"
    o = json.loads(p.stdout.strip().splitlines()[-1])
    assert o["ran"], "model.apply did not set res['model']"
    missing = [t for t in o["expected"] if t not in o["theatres"]]
    assert not missing, f"no probability for {missing}"
    bad = {t: p for t, p in o["theatres"].items() if not 0 <= p <= 1}
    assert not bad, f"probabilities out of range: {bad}"
    return f"model {o['version']} (active={o['active']}) gives a probability for all {len(o['theatres'])} theatres"


def c_forward_chain(r):
    "The hash chains of the forward records verify."
    p = sh([sys.executable, "-c", "import sys; sys.path.insert(0,'warwatch'); import model, activity\n"
            "for f in (model.FORWARD, model.FORWARD_ARMED, model.FORWARD_WAVE):\n"
            "    ok, bad, rows = model.forward_verify(f); print(f.split('/')[-1], ok, bad, len(rows))\n"
            "ok, bad, rows = activity.forward_verify(); print(activity.FORWARD.split('/')[-1], ok, bad, len(rows))"])
    assert p.returncode == 0, p.stderr.strip()[-200:]
    rows = [l.split() for l in p.stdout.strip().splitlines()]
    broken = [f"{n} row {b}" for n, ok, b, _ in rows if ok != "True"]
    assert not broken, "hash chain broken: " + ", ".join(broken)
    return "hash chains intact: " + ", ".join(f"{n} {c} rows" for n, _, _, c in rows)


def c_no_writes(r):
    "forward/, warwatch/history/ and git status are unchanged after the run."
    now = snapshot()
    changed = sorted(k for k in set(now) | set(r.before) if now.get(k) != r.before.get(k))
    assert not changed, f"changed during the run: {', '.join(changed[:5])}" + (f" (git status now: {now['git status']!r:.200})" if "git status" in changed else "")
    return "forward/, warwatch/history/ and git status unchanged"


# ---------- the app (audit S1): the React app people use, built, written per address, and opened in a browser ----------

WEB = os.path.join(ROOT, "web")


def c_app_unit(r):
    "Token lint, Prettier, ESLint and the app unit tests pass."
    lint = sh(["node", os.path.join(WEB, "scripts", "lint-tokens.mjs")], log=os.path.join(r.ev, "app-lint-tokens.log"), cwd=WEB)
    assert lint.returncode == 0, "raw sizes, durations, corners or layers in web/src: " + (lint.stdout.strip().splitlines() or ["?"])[0]
    bin_ = os.path.join(WEB, "node_modules", ".bin")
    fmt = sh([os.path.join(bin_, "prettier"), "--check", "."], log=os.path.join(r.ev, "app-prettier.log"), cwd=WEB)
    assert fmt.returncode == 0, "files not in Prettier's style; run npm run format in web/ (see app-prettier.log)"
    es = sh([os.path.join(bin_, "eslint"), "."], log=os.path.join(r.ev, "app-eslint.log"), cwd=WEB)
    assert es.returncode == 0, "ESLint found problems; see app-eslint.log"
    p = sh(["node", "--experimental-strip-types", "--test", *sorted(glob.glob(os.path.join(WEB, "tests", "*.test.ts")))],
           log=os.path.join(r.ev, "app-unit.log"), cwd=WEB)
    passed = re.findall(r"^# pass (\d+)", p.stdout, re.M)
    assert p.returncode == 0, f"exit {p.returncode}; see app-unit.log"
    return f"token lint, Prettier and ESLint clean; {passed[-1] if passed else '?'} app unit tests OK"


def c_app_build(r):
    "tsc --noEmit and vite build pass."
    if not os.path.isdir(os.path.join(WEB, "node_modules")):
        return "FAIL", "web/node_modules is missing: run npm ci in web/ once (needs the network)"
    r.dist = os.path.join(r.tmp, "dist")
    bin_ = os.path.join(WEB, "node_modules", ".bin")
    p = sh([os.path.join(bin_, "tsc"), "--noEmit"], log=os.path.join(r.ev, "app-typecheck.log"), cwd=WEB)
    assert p.returncode == 0, "type check failed; see app-typecheck.log"
    p = sh([os.path.join(bin_, "vite"), "build", "--outDir", r.dist, "--emptyOutDir"], log=os.path.join(r.ev, "app-build.log"), cwd=WEB)
    assert p.returncode == 0 and os.path.isfile(os.path.join(r.dist, "index.html")), "vite build failed; see app-build.log"
    return f"type check and build OK ({len(os.listdir(os.path.join(r.dist, 'assets')))} files in assets/)"


def c_app_pages(r):
    "pages.py writes the app at every address, 404.html, robots.txt and sitemap.xml."
    r.app = os.path.join(r.tmp, "app-site")
    shutil.copytree(r.site, r.app)
    p = sh([sys.executable, os.path.join(WW, "pages.py"), r.app, r.dist], log=os.path.join(r.ev, "app-pages.log"))
    assert p.returncode == 0, f"pages.py exit {p.returncode}; see app-pages.log"
    for f in ("index.html", "404.html", "iran/index.html", "signals/index.html", "robots.txt", "sitemap.xml"):
        assert os.path.isfile(os.path.join(r.app, f)), f"pages.py wrote no {f}"
    with open(os.path.join(r.app, "index.html"), encoding="utf-8") as f:
        assert 'id="root"' in f.read(), "index.html is not the app"
    return p.stdout.strip()


def c_app_smoke(r):
    "Every route opens at laptop and phone size in both themes: no console error, no serious axe issue, scripts in budget, hit areas at least 24 px (44 px on a phone), screenshots saved."
    out = os.path.join(r.ev, "smoke")
    p = sh(["node", os.path.join(WEB, "scripts", "smoke.mjs"), r.app, "--out", out], log=os.path.join(r.ev, "app-smoke.log"), cwd=WEB, timeout=1200)
    fails = [l[5:] for l in p.stdout.splitlines() if l.startswith("FAIL ")]
    assert p.returncode == 0, f"{len(fails)} failure(s), first: {fails[0] if fails else p.stderr.strip()[-200:]}; see app-smoke.log"
    shots = glob.glob(os.path.join(out, "*.png"))
    assert len(shots) >= 40, f"only {len(shots)} screenshots"
    for name in ("laptop-dark-world", "laptop-dark-theatre", "phone-dark-world"):
        shutil.copyfile(os.path.join(out, name + ".png"), os.path.join(r.ev, f"screenshot-app-{name}.png"))
    return f"every route at laptop and phone size in both themes: no console error, no page scroll on a laptop, no serious accessibility issue, scripts in budget ({len(shots)} screenshots)"


# ---------- instruction files ----------

def c_agent_text(r):
    """The instruction files are true: tools/check-agent-text.py passes every check."""
    p = sh([sys.executable, os.path.join(ROOT, "tools", "check-agent-text.py")],
           log=os.path.join(r.ev, "agent-text.log"))
    lines = p.stdout.splitlines()
    assert p.returncode == 0, "agent text failed: " + (lines[-2] if len(lines) > 1 else p.stderr.strip()[-200:])
    return f"{sum(1 for l in lines if l.startswith('PASS'))} instruction checks pass"


# ---------- live-read ----------

def live_audit(r):
    if not hasattr(r, "live"):
        req = urllib.request.Request(LIVE + "audit.json", headers={"User-Agent": "verify-warwatch (read-only)", "Cache-Control": "no-cache"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read()
        with open(os.path.join(r.ev, "live-audit.json"), "wb") as f:
            f.write(body)
        r.live = json.loads(body)
    return r.live


def c_live_fresh(r):
    "The live audit.json was generated under 90 minutes ago and has theatres and series."
    a = live_audit(r)
    gen = dt.datetime.strptime(a["generated"], "%Y-%m-%d %H:%M UTC").replace(tzinfo=dt.timezone.utc)
    age = (dt.datetime.now(dt.timezone.utc) - gen).total_seconds() / 60
    assert age <= MAX_AGE_MIN, f"stale: generated {a['generated']}, {age:.0f} min old (limit {MAX_AGE_MIN})"
    assert a.get("theatres") and a.get("series"), "live audit.json has no theatres or series"
    return f"generated {a['generated']}, {age:.0f} min old, {len(a['theatres'])} theatres, {len(a['series'])} scored series"


def c_live_model_ran(r):
    "The live audit.json says model_ran true."
    a = live_audit(r)
    assert "model_ran" in a, "no model_ran field: the live build predates it"
    assert a["model_ran"] is True, f"model_ran={a['model_ran']!r}: the model failed on the last live build"
    return "model_ran=true on the last live build"


QUICK = [("never-guard", c_never_guard), ("agent-text", c_agent_text), ("unit-tests", c_unit_tests)]
FULL = QUICK + [("render-demo", c_render), ("outputs-parse", c_parse), ("every-area-level", c_levels),
                ("links-data", c_links_data),
                ("audit-model-ran", c_model_ran_key), ("model-runs", c_model_runs), ("forward-chain", c_forward_chain),
                ("app-unit", c_app_unit), ("app-build", c_app_build), ("app-pages", c_app_pages), ("app-smoke", c_app_smoke),
                ("no-writes", c_no_writes)]
LIVE_READ = [("live-fresh", c_live_fresh), ("live-model-ran", c_live_model_ran)]


def main(argv):
    level = argv[0] if argv else ""
    if level == "list":
        for name, fn in FULL + LIVE_READ:
            print(f"{name:18} {(fn.__doc__ or '').strip()}")
        return 0
    checks = {"quick": QUICK, "full": FULL, "live-read": LIVE_READ}.get(level)
    if checks is None:
        print("usage: verify.sh quick | full | live-read | list")
        return 2
    r = Run(level)
    r.before = snapshot()
    print(f"verify-warwatch {level} at {sh(['git', 'rev-parse', '--short', 'HEAD']).stdout.strip()}")
    for name, fn in checks:
        if name in ("outputs-parse", "every-area-level", "links-data", "audit-model-ran") and not getattr(r, "site", None):
            r.check(name, lambda: ("SKIP", "render-demo failed"))
            continue
        if name in ("app-pages", "app-smoke") and not (getattr(r, "site", None) and getattr(r, "dist", None)):
            r.check(name, lambda: ("SKIP", "render-demo or app-build failed"))
            continue
        if name == "app-smoke" and not getattr(r, "app", None):
            r.check(name, lambda: ("SKIP", "app-pages failed"))
            continue
        r.check(name, lambda fn=fn: fn(r))
    return r.finish()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
