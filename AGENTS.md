# AGENTS.md

## 1. What this repo is

WarWatch is a free early-warning dashboard for conflict risk, built from public data. A static site,
built by GitHub Actions and served from GitHub Pages. It is decision support, not a prediction.

## 2. Hard rules

1. Public data only. This repo is public, so no private, client, home or family data enters it.
2. No key, token or password in any file, and no path from your own machine. `tools/check-agent-text.py`
   scans every file a commit would carry.
3. Pull before you push. The `warwatch-bot` account commits data to `main` all day.
4. Never force-push a branch that is already pushed. `predstudy-fetch` and `nightlights-daily`
   commit data back to the branch that triggers them.
5. Never edit the records in `forward/` by hand. They are hash-chained. `forward-chain` proves it.
6. Keep the `llm-forecast` workflow disabled. Free Gemini has no search grounding. The state lives
   in GitHub, not in the file, and `agent-text --github` checks it.

## 3. Layout and where to look

- `warwatch/` is the engine. `run.py` writes `site/`. `pages.py` writes the app from `web/`.
- `forward/` holds the public records. `backfill/` and `backtest/` hold studies. `docs/` holds the
  method, study and plan records.
- A study commits its plan before it reads its result. `docs/README.md` says how the docs are grouped.
- There are no `<area>/AGENTS.md` files, no `docs/STATE.md` and no `docs/decisions/`.

## 4. Verify and merge

Run `.agents/skills/verify-warwatch/verify.sh full` before you open a PR, and paste `summary.txt`
in the PR body. Run `verify.sh list` for what each check proves.

Changes reach `main` by PR, and a PR merges only when CI is green and Anthony says so. Outside a
PR, only `warwatch-bot` writes to `main`.

## 5. Key facts

- Live site: https://khourix.github.io/warwatch/
- Secret names: `.github/secret-names.txt`. Values live in Actions secrets, never in a file.
- SAM.gov allows about 10 requests a day. `slow.yml` runs once a day for that reason.
- BigQuery stays inside the free tier. The budget is 1 US dollar and is named `warwatch`.
- Schedules live in `.github/workflows/`. Read the cron lines there, not here.

## 6. Workflow

Read `.agents/skills/verify-warwatch/SKILL.md` before a change.
This file wins over pstack and over any global rule.
