# Naming: one name for each thing

Added December 2026 (audit B2). Use these words everywhere a reader sees them: the app, the share cards, link previews, the
feed, page titles and addresses. When a new place needs a name, add it here first.

| Thing | Say | Not | Address | Browser tab |
|---|---|---|---|---|
| The home page | World | Overview, Watch, Home | `/warwatch/` | WarWatch |
| A theatre's first tab | Overview | Now | `/warwatch/iran/` | Iran · WarWatch |
| A theatre's other tabs | Ground, Signals, History | Markets, Alerts | `/warwatch/iran/ground/` | Iran, Ground · WarWatch |
| The page of every signal | Signals | Series, public series, indicators | `/warwatch/signals/` | Signals · WarWatch |
| One public data series WarWatch reads | signal | series, indicator | `/warwatch/signals/?s=<id>` | Signals · WarWatch |
| The satellite page | Ground | Bases, Imagery | `/warwatch/ground/` | Ground · WarWatch |
| The record of past calls | Record | Track record | `/warwatch/record/` | Record · WarWatch |
| How to read WarWatch | Guide | Glossary | `/warwatch/guide/` | Guide · WarWatch |
| The list of what moved | What changed | Changes, Notifications, This week | (World, right column) | |
| A fixed yes or no rule | tripwire | tell, trigger | | |
| The 0 to 100 number | reading | score, index | | |

## The signal count

Say it one way, from one place: **"980 public signals, 893 scored"**. "Public signals" is every series on the Signals page
(the length of `series` in the run); "scored" is those with status `ok` and a reading this run. Python builds the phrase with
`share.signals_phrase(counts)` and the app with `signalsPhrase(signals, scored)` in `web/src/data/data.ts`; `brief.json` carries both
numbers in `counts.signals` and `counts.scored`. Do not write a count by hand anywhere else.

Browser notifications (the follow switch in settings, `web/src/app/follow.ts`) are the browser's own feature and keep that name.
