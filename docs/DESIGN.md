# Design system

The rules the app (`web/`) is built to. The tokens live in `web/src/styles.css` (colour, type, space, state, elevation) and
`web/src/app/motion.ts` (durations, curves, corners, layers). `npm run lint:tokens` refuses a raw value beside them, and
`web/scripts/smoke.mjs` checks the result on every page. `NAMING.md` holds the one name for each thing.

Settled rules, from the earlier design rounds, come first and win over everything below:

- One screen per page on a laptop. Lists scroll inside their own pane; the page never does.
- If it has colour, it is data. Amber and orange are only for build-up, slate (`cool`) only for aircraft and ships, ivory
  (`happened`) for what happened, red (`crit`) only for an alarm, always with its word.
- Count numbers are ink. A warning colour appears only once a line is passed.
- Nothing lifts or changes height on hover. Nothing loops. No name is cut.
- A card never inverts against its theme. Two themes: midnight (dark, the default) and paper (light).

## Colour roles

| Role | Token | Dark | Light |
|---|---|---|---|
| Canvas, surface | `bg`, `s1` | #080b11, #0c1119 | #f2efe7, #f8f6f0 |
| Raised, pressed track | `s2`, `s3` | #111822, #18212e | #fffefb, #e9e5da |
| Text: primary, secondary, tertiary | `fg`, `fg2`, `fg3` | #e8ecf2, #a3adbb, #7f8c9e | #161a20, #4f5560, #5f656f |
| Divider, strong divider, control edge | `line`, `line2`, `edge` | 8.5 %, 17 %, #64707f | 11 %, 24 %, #767b84 |
| Selected, focus | `sel`, `focus` | the text colour | the text colour |
| Build-up: usual, raised, unusual, strong | `z0` to `z3` | tint, #86702c, #f0b03c, #e77947 | tint, #a37c2a, #9a5000, #7f2407 |
| Alarm | `crit` | #ff4a45 | #b0201a |
| What happened | `happened` | #f4ecdc | #3a3526 |
| Aircraft and ships | `cool` | #9fb9d6 | #51657a |
| Data health | `ok` | #52cf9d | #1c7049 |

The four build-up steps stay apart in grayscale and under protanopia, deuteranopia and tritanopia (CIEDE2000 10 or more between
neighbours, both themes). In light they run lightest (usual) to darkest (strong). Every text token is at least 4.5:1 and every mark
at least 3:1 on every surface. Hairlines (`line`, `line2`) are decoration and never the only edge of a control; `edge` is.

## Type

Three faces, one job each. Switzer: every interface word and every number (its figures are tabular by default, so columns line up).
Sentient: the voice, one lead sentence per view, Guide definitions, the wall, water names on the map. JetBrains Mono: ids, dates,
eyebrows and keys. Seven steps: `text-2xs` 12, `text-xs` 13, `text-sm` 14, `text-md` 16, `text-lg` 20, `text-xl` 27, `text-2xl`
40 px on a laptop (the three small steps one size up on phones, and every step up above 1800 px). Three weights: 400, 500, 600 (a bare `<b>` is 600). Four
line heights: none, tight, snug, normal. The wall sizes everything in `em` from one root size, so it scales with the screen; it is
the one exception. The wordmark is drawn at its own size.

## Space

One 4 px scale: 2, 4, 8, 12, 16, 20, 24, 32, 40, 48 px (Tailwind steps 0.5 to 12), and whole larger steps for layout offsets. No
half steps above 0.5, no raw px or em. When a value falls between steps, vertical space rounds down (the page still fits one
screen) and horizontal space rounds up.

## Elevation

| Level | Name | Look | Used by |
|---|---|---|---|
| 0 | canvas | `bg` | the page, the map |
| 1 | surface | `s1` or `s2`, `line` border | panels, tiles, rows |
| 2 | raised | `line2` border, plus `--shadow-1` in light | a view's primary card (a theatre's Reading) |
| 3 | overlay | `s1`, `line2` border, `--shadow` | popovers, sheets, drawers, dialogs |

Dark builds depth from surface steps and hairlines and has no shadow below level 3.

## States

| State | Rule |
|---|---|
| Hover | a surface or colour step, mouse only, 120 ms; never on a disabled control |
| Focus | a 2 px ring in `--focus`, 2 px out, keyboard only |
| Pressed | the 12 % `--state-press` layer over the control's own surface while it is held; nothing shrinks |
| Selected | `bg-sel text-selink` for segmented controls; an underline for tabs; a left bar and `bg-s2` for rows |
| Disabled | `opacity: var(--disabled)` (0.4) and the not-allowed cursor, from one rule |
| Loading | a still placeholder in the final layout's shape (`.ww-hold`), shown after 180 ms; nothing spins |
| Empty | what will appear, why it is empty, and the one next step where there is one |
| Error | what failed in plain words and one action |

Every control's hit area is at least 24 px on a laptop and 44 px on touch (`.tap`).

## Charts

A chart answers one question, has a name a screen reader reads (`role="img"` and a sentence, or a slider whose value reads each
day), and labels its lines directly where it can. Values a chart draws but does not print are one press away in a "Table"
popover (`components/charttable.tsx`). Bars start at zero; gridlines are few and thin. The build-up scale has one key
(`AmberKey`, with words; `AmberRamp` where a line of words does not fit). There is no categorical palette: groups are told apart
by name and position. Irregular samples (radar passes) are dots, not lines.

## Motion

Four durations: 120 ms (hover, a switch), 180 ms (leaving), 240 ms (arriving: a pane, a drawer, a sheet), 400 ms (anything that
travels, a line drawing on, a lamp lighting). Three curves from Carbon: productive entrance (0, 0, 0.38, 0.9) by default, productive
exit (0.2, 0, 1, 0.9) for leaving, expressive (0.4, 0.14, 0.3, 1) for travel and one-off moments. Reduced motion, from the device
or the app's setting, turns every move into a cut.

## Accessibility

- The target is WCAG 2.2 AA. axe runs on every page, at laptop and phone size, in both themes (`smoke.mjs`).
- Every semantic colour has a second cue: a word, a shape, a filled or open lamp, a printed number.
- Single-key shortcuts (`/`, `?`, and `F` on the wall) can be turned off in Settings; Ctrl or ⌘ K always opens search.
- Focus moves into a drawer, sheet or dialog when it opens and returns to its button when it closes.

## Layout

Phone under 600 px; upright tablet 600 to 899 (phone bars, two columns); wide from 900 (rail, board, map); roomy from 1180 (World's
What changed in its own column, so an 11-inch iPad on its side sees it); from 1200 an open theatre or base keeps the theatre
switcher beside it; from 1800 the type steps up one size. Under 960 px tall (the `mid` variant) Signals' grid and build-up wall
give up a little row height so the list beside them keeps several rows; under 800 px tall (`short`) a page scrolls instead of
cutting its last tile.

## Stability

Nothing moves under the pointer or the finger, and nothing a person did not touch moves either (the click-through audit of
December 2026, which measured every view, tab, pager and popup at laptop and tablet size).

- A view arrives in its final shape. Loading holds the space of what will land (`.ww-hold`); a dossier's header (the name, its
  two answers, the question's two lines and the tabs) is drawn from the brief on the first frame, and a theatre's file is asked
  for as the pointer comes onto its row.
- Columns switch in one step. A width never eases: an eased width re-wraps every line of text on each frame.
- What appears takes a slot that was already there: the replay line lives in the top bar, Today sits to the left of the day so
  the arrows keep their place, a pager keeps its height with or without its arrows, Follow and Following are one width.
- A list or grid that pages keeps the height of its tallest page while it shows the same theatre; World's dispatch only grows
  while a day replays.
- Nothing is hidden to leave a hole: a module the pane's foot slices stays in view under the fade, with its count.
- Nothing runs over its neighbour: a tile's pager wraps under its title, a long name takes a second line and its row grows to
  hold it, and on a narrow picture the two pass labels part to opposite corners.
