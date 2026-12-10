# Naming: one name for each thing

Use these words everywhere a reader sees them: the app, the share cards, link previews, the feed,
page titles and addresses. When a new place needs a name, add it here first.

| Thing | Say | Not |
|---|---|---|
| The home page | World | Overview, Watch, Home |
| A theatre's first tab | Overview | Now |
| A theatre's other tabs | Ground, Signals, History | Markets, Alerts |
| The page of every signal | Signals | Series, public series, indicators |
| One public data series WarWatch reads | signal | series, indicator |
| The satellite page | Ground | Bases, Imagery |
| The record of past calls | Record | Track record |
| How to read WarWatch | Guide | Glossary |
| The list of what moved | What changed | Changes, Notifications, This week |
| A fixed yes or no rule | tripwire | tell, trigger |
| The 0 to 100 number | reading | score, index |

"Public signals" is every series on the Signals page. "Scored" is those with a reading this run. A
count comes from `share.signals_phrase` and its app twin `signalsPhrase`. Never write one by hand:
`hardcoded-counts` in `tools/check-agent-text.py` fails on a literal.

Browser notifications (the follow switch in settings) are the browser's own feature and keep that
name.
