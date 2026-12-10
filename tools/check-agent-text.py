#!/usr/bin/env python3
"""Agent-text checks for this repo: the instruction files must be true.

Run: python3 tools/check-agent-text.py [--github]

One verdict line per check (PASS, FAIL or SKIP). Exit 0 when no check failed.
Standard library only, so it runs on the same Python as the engine (3.9 or newer).

--github also reads the public GitHub API: the repo is public, and the llm-forecast workflow
is disabled. Without the flag, or without the network, those two checks report SKIP and never PASS.
"""
import ast
import importlib.util
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request

ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True).stdout.strip()
AGENTS = os.path.join(ROOT, "AGENTS.md")
SKILL = os.path.join(ROOT, ".agents", "skills", "verify-warwatch", "SKILL.md")
SECRET_NAMES = os.path.join(ROOT, ".github", "secret-names.txt")
MAX_AGENTS_BYTES = 8000
MAX_SCAN_BYTES = 2 * 1024 * 1024

EM_DASH = chr(0x2014)
SECTIONS = ("1. What this repo is", "2. Hard rules", "3. Layout and where to look",
            "4. Verify and merge", "5. Key facts", "6. Workflow")
FORBIDDEN = ("pstack-harness", "aekInvest", "~/_Projects/homelab/")

SECRET_SHAPES = [
    (re.compile(r"AKIA[0-9A-Z]{16}"), "AWS access key id"),
    (re.compile(r"\bghp_[A-Za-z0-9]{30,}"), "GitHub personal access token"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{40,}"), "GitHub fine-grained token"),
    (re.compile(r"\bsk-[A-Za-z0-9]{32,}"), "OpenAI-style key"),
    (re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}"), "Slack token"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "private key block"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{35}"), "Google API key"),
    (re.compile(r"\bBearer\s+[A-Za-z0-9._-]{30,}"), "bearer token"),
    (re.compile(r"""(?i)\b(api[_-]?key|token|secret|password)\s*[:=]\s*["'][A-Za-z0-9_\-/+]{24,}["']"""),
     "literal credential"),
]

# A path from someone's own machine. Matches a home folder only when a machine folder follows it,
# so a URL such as travel.state.gov/.../home/international-travel/ is not a hit.
PRIVATE_PATH = re.compile(r"""(?:/(?:Users|home)/[^/\s"']+/(?:_Projects|Documents|Downloads|Desktop|Library|Developer|\.hermes|\.claude)|[A-Za-z]:\\Users\\[^\\\s"']+)""")

COUNT_PHRASE = re.compile(r"\b\d[\d,]*\s+(?:public signals|signals scored)\b")

DB_MODULES = {"sqlite3", "psycopg", "psycopg2", "pymysql", "MySQLdb", "pymongo", "sqlalchemy", "duckdb", "redis"}


def repo_files():
    """Tracked files plus untracked files that are not git-ignored: everything a commit would carry."""
    out = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                         cwd=ROOT, capture_output=True, check=True).stdout
    return [p.decode("utf-8", "replace") for p in out.split(b"\0") if p]


def read(path, limit=MAX_SCAN_BYTES):
    """Text of a repo file, or None for a binary file or one larger than the limit."""
    full = os.path.join(ROOT, path)
    if os.path.islink(full) or not os.path.isfile(full):
        return None
    if os.path.getsize(full) > limit:
        return None
    with open(full, "rb") as f:
        raw = f.read()
    if b"\0" in raw[:8000]:
        return None
    return raw.decode("utf-8", "replace")


def text_files():
    for p in repo_files():
        body = read(p)
        if body is not None:
            yield p, body


def lines_of(body):
    return body.splitlines()


# ---------- checks ----------

def c_agents_md():
    """AGENTS.md fits the six-section standard, no CLAUDE.md exists, .gitignore covers .DS_Store."""
    assert os.path.isfile(AGENTS), "AGENTS.md is missing"
    body = open(AGENTS, encoding="utf-8").read()
    size = len(body.encode("utf-8"))
    assert size <= MAX_AGENTS_BYTES, f"AGENTS.md is {size} bytes, the limit is {MAX_AGENTS_BYTES}"
    assert EM_DASH not in body, f"AGENTS.md has {body.count(EM_DASH)} em dash(es)"
    heads = re.findall(r"^## (\d\.[^\n]*)$", body, re.M)
    assert heads == list(SECTIONS), f"AGENTS.md sections are {heads}, expected {list(SECTIONS)}"
    for word in FORBIDDEN:
        assert word not in body, f"AGENTS.md names {word}"
    claude = [p for p in repo_files() if os.path.basename(p).lower() == "claude.md"]
    assert not claude, f"CLAUDE.md must not exist: {claude}"
    ignore = read(".gitignore") or ""
    assert ".DS_Store" in ignore, ".gitignore does not list .DS_Store"
    skill = read(".agents/skills/verify-warwatch/SKILL.md") or ""
    assert EM_DASH not in skill, f"SKILL.md has {skill.count(EM_DASH)} em dash(es)"
    return f"{size} bytes, six sections, no em dash, no CLAUDE.md"


def c_no_secrets():
    """No key, token or password literal in any file a commit would carry."""
    hits, scanned = [], 0
    for path, body in text_files():
        scanned += 1
        for i, line in enumerate(lines_of(body), 1):
            for rx, what in SECRET_SHAPES:
                if rx.search(line):
                    hits.append(f"{path}:{i} {what}")
    assert not hits, f"{len(hits)} credential-shaped string(s): " + "; ".join(hits[:5])
    return f"no credential shape in {scanned} files"


def c_secret_names():
    """The secret names used by the workflows and .github/secret-names.txt agree."""
    used = set()
    for path in repo_files():
        if not path.startswith(".github/workflows/") or not path.endswith((".yml", ".yaml")):
            continue
        for name in re.findall(r"secrets\.([A-Za-z_][A-Za-z0-9_]*)", read(path) or ""):
            used.add(name)
    body = read(os.path.relpath(SECRET_NAMES, ROOT))
    assert body is not None, ".github/secret-names.txt is missing"
    listed = [l.strip() for l in lines_of(body) if l.strip() and not l.strip().startswith("#")]
    bad = [n for n in listed if not re.fullmatch(r"[A-Z][A-Z0-9_]*", n)]
    assert not bad, f"secret-names.txt has lines that are not NAMES: {bad}"
    dupes = {n for n in listed if listed.count(n) > 1}
    assert not dupes, f"secret-names.txt repeats {sorted(dupes)}"
    missing, extra = sorted(used - set(listed)), sorted(set(listed) - used)
    assert not missing and not extra, f"workflows use {missing} not in the list; the list has {extra} that no workflow uses"
    return f"{len(used)} secret names, workflows and the list agree"


def c_private_paths():
    """No path from someone's own machine in any file a commit would carry."""
    hits = [f"{path}:{i}" for path, body in text_files()
            for i, line in enumerate(lines_of(body), 1) if PRIVATE_PATH.search(line)]
    assert not hits, f"machine path in {len(hits)} place(s): " + ", ".join(hits[:5])
    return "no home or project path in the repo"


def stdlib_names():
    names = set(getattr(sys, "stdlib_module_names", ()))
    if not names:
        import pkgutil
        import sysconfig
        for key in ("stdlib", "platstdlib"):
            p = sysconfig.get_paths().get(key)
            if p and os.path.isdir(p):
                names |= {m.name for m in pkgutil.iter_modules([p])}
        names |= set(sys.builtin_module_names) | {"__future__"}
    return names


def is_stdlib(name):
    """True when the module ships with Python itself, not with the packages installed beside it."""
    if name in stdlib_names():
        return True
    try:
        spec = importlib.util.find_spec(name)
    except (ImportError, ValueError):
        return False
    if spec is None:
        return False
    origin = spec.origin or ""
    if "site-packages" in origin or "dist-packages" in origin:
        return False
    import sysconfig
    stdlib = os.path.realpath(sysconfig.get_paths()["stdlib"])
    roots = [origin] + [str(p) for p in (spec.submodule_search_locations or [])]
    return any(r and os.path.realpath(r).startswith(stdlib) for r in roots)


def module_imports(path):
    """Top-level module imports only. An import inside a function is lazy and does not load at start."""
    tree = ast.parse(open(path, encoding="utf-8").read())
    found = set()

    def take(node):
        if isinstance(node, ast.Import):
            found.update(a.name.split(".")[0] for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            found.add(node.module.split(".")[0])

    for node in tree.body:
        take(node)
        if isinstance(node, ast.Try):
            for sub in ast.walk(node):
                take(sub)
    return found


def c_live_stdlib():
    """Imports of the live build (warwatch/run.py and its local modules) need only the standard library."""
    base = os.path.join(ROOT, "warwatch")
    local = {f[:-3] for f in os.listdir(base) if f.endswith(".py")}
    seen, stack, outside, db = set(), ["run"], {}, {}
    while stack:
        name = stack.pop()
        if name in seen:
            continue
        seen.add(name)
        path = os.path.join(base, name + ".py")
        if not os.path.isfile(path):
            continue
        for mod in module_imports(path):
            if mod in local:
                stack.append(mod)
            elif mod in DB_MODULES:
                db.setdefault(mod, []).append(name)
            elif not is_stdlib(mod):
                outside.setdefault(mod, []).append(name)
    assert not db, "the live build imports a database driver: " + \
        ", ".join(f"{m} (from {sorted(set(w))})" for m, w in sorted(db.items()))
    assert not outside, "the live build needs a package that is not standard library: " + \
        ", ".join(f"{m} (from {sorted(set(w))})" for m, w in sorted(outside.items()))
    return f"{len(seen)} modules in the live build, standard library only, no database"


def c_hardcoded_counts():
    """Every signal count comes from share.signals_phrase or the app's signalsPhrase, never a literal."""
    hits = []
    for path, body in text_files():
        if not (path.startswith("web/src/") or (path.startswith("warwatch/") and path.endswith(".py"))):
            continue
        if path.startswith("warwatch/tests/") or path.startswith("warwatch/studies/"):
            continue
        for i, line in enumerate(lines_of(body), 1):
            if COUNT_PHRASE.search(line):
                hits.append(f"{path}:{i}")
    assert not hits, f"a signal count is written by hand at {', '.join(hits)}"
    return "no hand-written signal count in the app or the engine"


# ---------- GitHub (needs the network, so it may only report SKIP) ----------

def github(path=""):
    api = os.environ.get("CHECK_AGENT_TEXT_API", "https://api.github.com")
    repo = os.environ.get("CHECK_AGENT_TEXT_REPO")
    if not repo:
        remote = subprocess.run(["git", "remote", "get-url", "origin"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        repo = re.search(r"github\.com[:/]([^/]+/[^/.]+)", remote).group(1)
    url = f"{api}/repos/{repo}" + (f"/{path}" if path else "")
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "check-agent-text"})
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read())


def c_repo_public():
    """The repo is public: GitHub Pages serves it, and a private repo has no free Pages site."""
    info = github("")
    assert info["visibility"] == "public", f"repo visibility is {info['visibility']}"
    return f"{info['full_name']} is public, default branch {info['default_branch']}"


def c_llm_forecast_off():
    """The llm-forecast workflow is disabled in GitHub, so the ungrounded forecaster cannot run on a schedule."""
    state = github("actions/workflows/llm-forecast.yml")["state"]
    assert state != "active", "llm-forecast is active: free Gemini has no search grounding"
    return f"llm-forecast is {state}"


CHECKS = [("agents-md", c_agents_md), ("no-secrets", c_no_secrets), ("secret-names", c_secret_names),
          ("private-paths", c_private_paths), ("live-stdlib", c_live_stdlib),
          ("hardcoded-counts", c_hardcoded_counts)]
GITHUB_CHECKS = [("repo-public", c_repo_public), ("llm-forecast-off", c_llm_forecast_off)]


def main(argv):
    if "--list" in argv:
        for name, fn in CHECKS + GITHUB_CHECKS:
            print(f"{name:18} {fn.__doc__.strip()}")
        return 0
    checks = CHECKS + (GITHUB_CHECKS if "--github" in argv else [])
    if "--only" in argv:
        want = argv[argv.index("--only") + 1]
        checks = [(n, f) for n, f in checks if n == want]
        assert checks, f"no check named {want}; try --list"
    failed = []
    for name, fn in checks:
        try:
            detail = fn()
            verdict = "PASS"
        except urllib.error.HTTPError as e:
            verdict, detail = "FAIL", f"GitHub answered {e.code} for {e.url}"
            failed.append(name)
        except urllib.error.URLError as e:
            verdict, detail = "SKIP", f"no network: {e.reason}"
        except AssertionError as e:
            verdict, detail = "FAIL", str(e)
            failed.append(name)
        except Exception as e:  # noqa: BLE001 - a crash in a check is a failed check
            verdict, detail = "FAIL", f"{type(e).__name__}: {e}"
            failed.append(name)
        print(f"{verdict:4}  {name:18} {detail}")
    print(f"agent-text: {'FAIL' if failed else 'PASS'}" + (f" (failed: {', '.join(failed)})" if failed else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
