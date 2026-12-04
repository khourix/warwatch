---
name: verify-warwatch
description: "Prove a WarWatch change works: unit tests, an offline demo render of the data (data/v1, feed.xml, audit.json), source links, the app built and written at every address, opened at laptop and phone size in both themes (screenshots, accessibility, links, budgets, hit areas), the probability model, the forward record chain, and (read-only) the freshness of the live page. Use before every commit (quick), before every PR (full), and when asked whether the live site is healthy (live-read)."
---

# verify-warwatch

WarWatch is a static site. `warwatch/run.py` fetches public series, scores them, applies the probability model
and writes `site/` (data/v1/ for the app, feed.xml, audit.json, index.json). The app in `web/` is built with Vite and
`warwatch/pages.py` writes it at every address. GitHub Actions rebuilds it about every 30 minutes and deploys it to
GitHub Pages (https://khourix.github.io/warwatch/). The user surface is the app and the RSS feed. The old one-file page
(page.html) retired on 7 Dec 2026 (audit S3). There is no server: "launch" means render into a temp folder.

## Run it

```
.agents/skills/verify-warwatch/verify.sh quick       # never-list guard + all unit tests (about 3 min, no network)
.agents/skills/verify-warwatch/verify.sh full        # quick + demo render, parse, levels, links, model, forward chain, the app built and opened, no-writes (about 15 min, no network)
.agents/skills/verify-warwatch/verify.sh live-read   # GET the live audit.json: age under 90 min, model_ran true
```

One verdict line per check (`PASS`, `FAIL`, `SKIP`), then a summary line. Exit 0 means no check failed.
Before you open a PR, run `full` and paste its output in the PR body.

Needs: `python3` (3.9+, standard library only), Node 22 and `web/node_modules` (run `npm ci` in `web/` once), and for
`app-smoke` Playwright's Chromium (`require('playwright')` must work from `web/`).

## Launch

`full` runs `python3 warwatch/run.py --demo buildup --out <tmp>/site/index.html` with `WARWATCH_HISTORY=<tmp>/...`.
Demo mode uses the synthetic scenario in `warwatch/demo.py`: no network, no keys, and it skips the model and every
forward-record append. Ready means `render-demo` passed: feed.xml, audit.json, index.json and data/v1/brief.json exist. A real (non-demo) run is never
part of this skill (see Never).

## Doctor

`verify.sh quick`. If `never-guard` fails, stop: the guard is broken and no other check is safe to run.
If `unit-tests` fails, read `.verify-evidence/<run>/unit-tests.log`.

## Drive

Each check is a function in `checks.py`; names match the verdict lines.

| Check | Level | What it proves |
|---|---|---|
| `never-guard` | quick | the guard in `sh()` refuses every Never command, and allows the demo render |
| `unit-tests` | quick | `python3 -m unittest test_warwatch` in `warwatch/tests` passes (all classes; see Gotchas) |
| `render-demo` | full | the data builds: feed.xml, audit.json, index.json, data/v1/brief.json |
| `outputs-parse` | full | audit.json, index.json and every data/v1 file parse; feed.xml is valid XML with items |
| `every-area-level` | full | every theatre and the global area has a level (Normal, Watch, Elevated, Critical or insufficient data) |
| `links-data` | full | every source link in data/v1 (`url`, `u`) is an http(s) URL |
| `audit-model-ran` | full | audit.json carries `model_ran`; it is `false` on the demo render because demo skips the model |
| `model-runs` | full | `model.apply` on the demo scenario (forward path `/dev/null`) gives a probability for every theatre |
| `forward-chain` | full | `forward/log.csv`, `log_armed.csv`, `log_wave.csv` hash chains verify (read-only) |
| `app-unit` | full | the token lint (no raw sizes, durations, corners or layers in `web/src`), Prettier's check, ESLint and the app's unit tests pass |
| `app-build` | full | `tsc --noEmit` and `vite build` pass |
| `app-pages` | full | `pages.py` writes the app at every address, 404.html, robots.txt and sitemap.xml |
| `app-smoke` | full | `web/scripts/smoke.mjs` opens 15 routes at laptop and phone size in both themes: no console error, no page scroll on a laptop, no serious axe issue, no empty or broken link, scripts within budget, every control's hit area at least 24 px (44 px on a phone); screenshots saved |
| `no-writes` | full | `forward/`, `warwatch/history/` and `git status` are byte-for-byte unchanged after the run |
| `live-fresh` | live-read | live audit.json was generated under 90 minutes ago and has theatres and series |
| `live-model-ran` | live-read | live audit.json says `model_ran: true` |

To look at a route yourself after a `full` run, open the screenshots in `.verify-evidence/<run>/smoke/`, or build and serve
the site: `python3 warwatch/run.py --demo buildup --out /tmp/ww/index.html`, `npm run build` in `web/`, then
`python3 warwatch/pages.py /tmp/ww web/dist` and serve `/tmp/ww` at `/warwatch/`. Routes are paths: `/`, `/<theatre>/`,
`/<theatre>/ground/`, `/signals/`, `/signal/<id>/`, `/ground/`, `/record/`, `/map/`, `/guide/`, `/wall/`; `?kit` shows every component.

## Evidence

`.verify-evidence/<YYYYmmdd-HHMMSS>/` at the repo root (git-ignored): `summary.txt` (the verdict lines),
`unit-tests.log`, `render.log`, `demo-audit.json`, `demo-index.json`, `demo-feed.xml`, `model-probe.log`, `app-*.log`,
`smoke/` (every route's screenshot), `screenshot-app-laptop-dark-world.png`, `screenshot-app-laptop-dark-theatre.png`,
`screenshot-app-phone-dark-world.png`, `live-audit.json`. Paste `summary.txt` in the PR.
Proof standard: a check passes on what it observed in files, the rendered DOM or the live response, never on a
command's exit code alone.

## Cleanup

The script deletes its own temp folder (`verify-warwatch-*` under the system temp dir) at the end. It starts no
server and no background process. The evidence folder stays. Delete old evidence folders by hand when you no longer need them.

## Never

The script refuses these in code (`NEVER` in `checks.py`, tested by `never-guard`); do not run them by hand either:

- `git push` of any kind. The public repo is written only by its own workflows (and by you through a PR branch, outside this skill).
- `gh workflow run|enable|disable`, `gh pr merge`, `gh api -X POST|PUT|PATCH|DELETE`. Never trigger workflows.
- `python3 warwatch/run.py` without `--demo`: it fetches live sources and appends `forward/log.csv` and the shadow records.
- `python3 warwatch/validate.py fit`, `python3 warwatch/forward_score.py`: they rewrite committed docs and records.
- Never edit or rewrite `forward/log.csv` (or `log_armed.csv`, `log_wave.csv`, `tells.csv`): they are hash-chained public records.

## Gotchas

- The README form (`python3 warwatch/tests/test_warwatch.py`) and this skill's unittest discovery run the same
  tests. The `unittest.main()` guard must stay the last thing in the file: a class defined below it never runs in the
  script form (CI). `MainGuardIsLast` fails if a class lands after the guard.
- `quick` takes about 3 minutes, over the 2-minute target: the unit tests render the demo several times.
- The demo render does not run the model, so `model_ran` is `false` there by design. `model-runs` covers the model
  offline; `live-model-ran` covers the real build.
- `live-model-ran` fails until the PR that added `model_ran` is merged and the next live build has deployed.
- Without `web/node_modules` or Playwright's Chromium, `app-build` and `app-smoke` fail (not skip): screenshots are required proof here.
- Feature map: [features/README.md](features/README.md).
