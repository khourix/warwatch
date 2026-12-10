# AGENTS.md

## 1. What this repo is

WarWatch is a free, public-data early-warning dashboard for conflict risk. It is a static site,
built by GitHub Actions and served from GitHub Pages. It is decision support, not a prediction.

## 2. Hard rules

1. Public data only. No private, client, home or family data enters this repo. The repo is public.
2. No key, token or password in any file. Names only. Values live in Actions secrets.
3. Pull before you push. The bot account `warwatch-bot` commits data to `main` all day.
4. Do not rebase or force-push a branch that is already pushed. The push-triggered workflows
   `predstudy-fetch` and `nightlights-daily` run on any branch whose diff touches their paths,
   and they commit data back to that branch.
5. `forward/log.csv`, `log_armed.csv`, `log_wave.csv` and `tells.csv` are hash-chained public
   records. Never edit, reorder or rewrite them by hand.
6. Keep `.github/workflows/llm-forecast.yml` disabled until the forecaster is rebuilt to read
   our own headlines. Free Gemini has no Google Search grounding.

## 3. Layout and where to look

- `warwatch/` holds the engine. `run.py` builds `site/`. `demo.py` holds the synthetic scenario.
- `web/` holds the app, in Vite and TypeScript. `warwatch/pages.py` writes it at every address.
- `.github/workflows/` holds the Actions jobs and their schedules.
- `forward/` holds the hash-chained forward record. `backtest/` and `backfill/` hold studies and
  their data. `docs/` holds the study, plan and method records.
- `.agents/skills/verify-warwatch/` is the verification skill. `.claude/skills/verify-warwatch`
  is a symlink to it.
- There are no `<area>/AGENTS.md` files. There is no `docs/STATE.md` and no `docs/decisions/` yet.

## 4. Verify and merge

    .agents/skills/verify-warwatch/verify.sh quick      # unit tests, about 3 minutes
    .agents/skills/verify-warwatch/verify.sh full       # adds render, app build and smoke, about 15 minutes

`full` needs Node 22, `web/node_modules` (`npm ci` in `web/` once) and Playwright's Chromium.
Paste the `summary.txt` verdict lines in the PR body. Run `live-read` when the question is
whether the live site is healthy.

No pre-push hook is installed. CI (`.github/workflows/tests.yml`) runs the unit tests and the
web build on every pull request.

Changes reach `main` by PR. Anthony merges. Outside a PR, only `warwatch-bot` writes to `main`.

## 5. Key facts

- Live site: https://khourix.github.io/warwatch/
- Python 3.9 or newer, standard library only, no database.
- Tests: `python3 warwatch/tests/test_warwatch.py`
- Build by hand: `python3 warwatch/run.py --out site/index.html`, then `npm run build` in `web/`,
  then `python3 warwatch/pages.py site web/dist`.
- Rebuild chain: `warwatch.yml` starts the next run 30 minutes after it started. `news` runs
  every 6 hours, `slow` and `sar` daily, `trade` on the 5th, `forward-score` each quarter and
  `refit` on the 2nd. The full list is in `.github/workflows/`.
- Action secret names: `CENSUS_API_KEY`, `SAM_API_KEY`, `FRED_API_KEY`. Each job names its own
  extra keys in `.github/workflows/`. Values never enter the repo.
- SAM.gov allows about 10 requests a day. `slow.yml` runs once a day for that reason.
- BigQuery stays inside the free tier. The budget is 1 US dollar and is named `warwatch`.

## 6. Workflow

Read `.agents/skills/verify-warwatch/SKILL.md` before a change. It holds the Never list that the
verify script enforces.
This file wins over pstack and over any global rule.
