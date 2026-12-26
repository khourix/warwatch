# Design system

The rules the app (`web/`) is built to. The tokens live in `web/src/styles.css` (colour, type, space, state, elevation) and
`web/src/app/motion.ts` (durations, curves, corners, layers). `npm run lint:tokens` refuses a raw value beside them, and
`web/scripts/smoke.mjs` checks the result on every page. `NAMING.md` holds the one name for each thing.

Settled rules, from the earlier design rounds, come first and win over everything below:

- One screen per page on a laptop. Lists scroll inside their own pane; the page never does.
- If it has colour, it is data. On the map's land and beside a place's name, amber, orange and red mean one thing: an early
  warning. On a signal they mean how far above its usual it is. Violet (`risk`) means standing danger and nothing else. Slate
  (`cool`) is only for aircraft and ships, ivory (`happened`) for what happened, red (`crit`) only for an alarm, always with
  its word.
- Count numbers are ink. A warning colour appears only once a line is passed.
- Nothing lifts or changes height on hover. Nothing loops. No name is cut.
- A card never inverts against its theme. Two themes: midnight (dark, the default) and paper (light).

## Places

Kestrel's five rules for every place page (country, theatre, sea lane, site; `docs/KESTREL_SPEC.md` section 2). They come
after the settled rules above and before everything below.

1. **Name the place first.** Every lead sentence, share card, tooltip and notification starts with the place's name.
2. **Compare with its own usual.** A number is shown beside the place's own usual, never beside another place's. Two
   countries' readings are listed, never ranked against each other in words; neighbours are ordered by name.
3. **Say what isn't seen.** Where a domain has no live signal, the page says so in words (`Absent`) and draws a hatch
   (`.ww-hatch`, thin diagonal lines in `line2`). Silence is never shown as calm.
4. **Colour must be earned.** A level gets its colour only after its gate passed (countries: the calm-day check in
   `COUNTRY_LINES_PLAN.md`). Until then a country shows its signals and kinds of signal, but no reading, no lines and no
   level, and its Signals section says "Not yet switched on". A place with too few live kinds of signal says "Not enough signals
   to score" instead, gate or no gate: that is a fact about coverage, not about the gate. The signals number, when shown, is
   grey at every value (`ReadingBar`).
5. **Three facts, one order.** What is happening now, which stands under the name; the next four weeks (the early warning); standing
   danger (the 30-day chance, always with its percentage). A theatre has a warning and a country has a danger; a page that gives the
   other's names the place it comes from. A fact nobody keeps says so.

Every place opens in the same frame (`web/src/place/page.tsx`: the way back, the name, its sections, their cards), beside World's
globe, which flies to the place. Each part in `web/src/place/parts.tsx` draws all its states, missing
ones included, and each state is on the `?kit` page.

## Colour roles

| Role | Token | Dark | Light |
|---|---|---|---|
| Canvas, surface | `bg`, `s1` | #080b11, #0c1119 | #f2efe7, #f8f6f0 |
| Raised, pressed track | `s2`, `s3` | #111822, #18212e | #fffefb, #e9e5da |
| Text: primary, secondary, tertiary | `fg`, `fg2`, `fg3` | #e8ecf2, #a3adbb, #7f8c9e | #161a20, #4f5560, #5f656f |
| Divider, strong divider, control edge | `line`, `line2`, `edge` | 8.5 %, 17 %, #64707f | 11 %, 24 %, #767b84 |
| Selected, focus | `sel`, `focus` | the text colour | the text colour |
| Above usual: usual, raised, unusual, strong | `z0` to `z3` | tint, #86702c, #f0b03c, #e77947 | tint, #b87400, #a03a00, #560a20 |
| Early warning: watch, warning, flaring up | `z2-text`, `z3-text`, `crit` | as text, and mixed into the land on the map | the same |
| Standing danger | `risk` | #a594f9 | #5b45b8 |
| Alarm | `crit` | #ff4a45 | #b0201a |
| What happened | `happened` | #f4ecdc | #3a3526 |
| Aircraft, ships and seas | `cool` | #9fb9d6 | #51657a |
| Data health | `ok` | #52cf9d | #1c7049 |

The four steps above usual stay apart in grayscale and under protanopia, deuteranopia and tritanopia (CIEDE2000 10 or more
between neighbours, 15 in the light theme). A signal below its usual is grey, however far. In light they run lightest (usual) to darkest (strong). Every text token is at least 4.5:1 and every mark
at least 3:1 on every surface. Hairlines (`line`, `line2`) are decoration and never the only edge of a control; `edge` is.

## Type

Three faces, one job each. Switzer: every interface word and every number (its figures are tabular by default, so columns line up).
Sentient: the voice, one lead sentence per view, a place's name at the head of its page, Guide definitions, the wall, water names on
the map. JetBrains Mono: ids, keys and the stamps on satellite pictures; dates and counts are Switzer. Labels are in sentence case,
never in capitals: `.eyebrow` over a title, `.cardhead` for the title of a card. Seven steps: `text-2xs` 12, `text-xs` 13, `text-sm` 14, `text-md` 16, `text-lg` 20, `text-xl` 27, `text-2xl`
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
| 1 | surface over the map | `s1` at 95%, `line2` border, 12 px corners, no shadow and no blur, which would be drawn anew for every frame the globe turns | World's list, details and timeline, and their bars |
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
(`AmberKey`, with words). There is no categorical palette: groups are told apart
by name and position. Irregular samples (radar passes) are dots, not lines. A line stops where the readings stop
(`components/line.ts`) and a note under it gives the dates: a gap is never drawn as zero, and never joined up.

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

## The right panel

Everything opened from World appears in the panel at its right, in one frame (`web/src/place/page.tsx`). On a phone the same page is in
the sheet over the globe ("On a phone", below). Every part and state of it is on `?kit`.

- The head is 46 px and never scrolls away: the way back, "World" and, once its heading has scrolled out of sight, the page's name; then
  the place before and after it in the list, Follow, and the button that hides the panel, always last.
- Under it the title: what the page is and where, the name, and what is happening there now.
- A page with more than three sections has a row that jumps to them. It stays under the head and marks the section at the top of the
  view. A section with nothing in it is left out, of the page and of the row.
- A section is one or more cards (`Card`): `s2`, 12 px corners, 16 px inside, 12 px apart. A title in `text-sm` at the left and one figure
  at the right that never wraps. One card may take the colour of a state, thinly: a theatre's next four weeks, and Today's highest.
- A list shows its first rows and a button with the full count, "All 40" and never "More" (`Fold`). What it holds is drawn, and its file
  asked for, when it is opened.
- An empty part says so in a sentence. A part that could not load says that, with a button that asks for that file again.
- A page opened deeper comes from the right and the way back from the left, 32 px in 240 ms. A place beside the last one fades in place.
- Today is the panel with nothing open: four counts with their last 30 days, each opening the list it counts; the theatre furthest above its
  usual, or the highest warning, or nothing; what is new since the last visit; and what changed.
- What changed has one row to an event (`web/src/data/events.ts`), however many ways it was noticed: a base that emptied and the
  tripwire it set off are one, and so are the attacks in one sea on one day, a day's heat, and a tripwire that went off in several
  theatres at once. Its sign is at the left, a site's latest picture at the right. It shows seven days, and the rest of the month on request.
- A theatre's sections: Now (next four weeks, attacks each month, its question, the bets, tripwires), Signals, Sites (pictures, military
  aircraft, numbers to know), At sea, Events (what changed, what was reported), History (since 2018, the test model) and Who (countries,
  official steps). Each number is said once on the page.
- A country's sections: Now (what is happening, standing danger, how unusual today is, tripwires, what changed), Signals, Advice, Attacks,
  Places (its theatres, neighbours, sites and sea lanes), Alerts and History. A site, a sea lane and a signal are short enough to have
  no sections: a card for each thing there is to say.
- A site leads with its picture. A chart of radar passes gives each pass its own usual range, as a bar behind its dot, because the
  satellite looks from two sides in turn; the dots are never joined, and one outside its range is orange.
- A number is never given for what nobody counts, or for a source that is late: the card says which it is, and until when it was read.
- A signal opened from a place takes the place's page, and gives it back as it was. It says in a sentence what today's reading is, and
  shows it on one scale from calmer to toward trouble. The dot keeps the colour of its distance, so a reading on the calm side is grey.
- The place's name in the head, where it is a step on the way back, returns to it; Escape and Back do the same.
- ↑ and ↓ go through the list a page was opened from: the panel at the left, a country's signals, a theatre's sites. They do so with the
  focus in the list, on the page's name or nowhere, and scroll the page everywhere else.
- Everything the globe marks has a page: a ship report, an aircraft, a warship, a heat, an alert, an airport, a sea warning, a flight
  that landed elsewhere, a ship gone dark, one that waited at sea. It says first in a sentence what the thing is, then what is known of
  it, then the others near it, then its source. A source's own words are given whole and named as its own. `web/src/place/mark.tsx`.
- A mark's name in its address is one that does not change from one run to the next (`web/src/data/marks.ts`): the report's number, the
  aircraft's code, the hull number, the agency's own number. A mark that has left the data says so and opens the page it stood on.
- The layer of an open mark is on the globe while its page is open, whatever Layers says, and the globe comes as near as that kind of
  mark needs. Several marks in one ring open as a list of what is there.
- Five lists: reports from ships, sites that look different, tripwires, signals far from usual, and data health
  (`web/src/place/lists.tsx`). Each has the address its count or its button leads to, and what is opened from it steps through it.
- A past day, chosen on the timeline, is a page too: the world's, with its own four counts and events, or an open theatre's, whose first
  card gives that day's level, tripwires and events and says that the rest is today's. Any other page gives way to the world's day.

### The live lane

- Today opens with the Live card (`web/src/pages/livecard.tsx`): four things at a glance, then the newest three events, or headlines,
  each with its source, its age and, where the source belongs to a side of a war, whose it is. An open theatre has its own, once there
  is something to tell. A past day has none.
- The lane stands beside the data and never in it: it changes no level, count or chart, and the card says so. The card also says to
  follow the official alert app first.
- Down is never shown as quiet. A feed that stopped says since when it was not read, in place of its number, and its layer says "Not
  being read now". A line that fell takes every live mark off the globe, and the card says since when it is down.
- `crit` is for a siren that sounds now, and for nothing else on the card. `z3` is serious and `fg3` is worth knowing. A ring is over,
  older than ten minutes for a siren and an hour for the rest, or from before the line fell.
- On the globe, sirens are on from the start; unknown heat and fighting in the news are under Layers with the rest. The
  aircraft and warships move to where they are now. Each live mark has a page that says what it cannot tell.
- With Today closed to its bar, sirens that sound now take the bar's line.
- It is one setting, `VITE_LIVE_URL` at build time. Without it the app draws nothing of this and opens no connection.

### A full briefing

A theatre, a country, a site or a sea lane opens over the whole of World from the button beside the one that hides the panel. It is the
same page with more room, and never holds anything the panel does not.

- Its head is the globe itself: the place at the right, its name in the serif at the foot of the left, and the land fading under the name.
  The bar with the way back floats over it, and the row of sections stays under that bar once the head has scrolled away.
- The cards of every section run in one grid of columns: three from 1,180 px of page, two from 740, one below. Each column fills from
  the top, so no card leaves a hole beside a taller one, and the order of the sections still reads from the top left.
- It has an address (`?view=full`) and is a step of its own, so Back closes it. Its button and Escape close it at the section the reader
  is in. A move to another section, or to the place before or after it, stays a full briefing.
- The list, the timeline and the map's tools wait behind it, out of reach of the pointer and of Tab. A mark or a signal opened from it
  stands in the panel as always, and the way back from there leads to the briefing.
- The map's own credit line is out of sight, so the head has a button for it.

## The timeline

The last 30 days along the foot of the globe (`web/src/components/timeline.tsx`; what counts as an event is in `web/src/data/events.ts`).

- Five rows of dots, one colour to a row as on the globe: ships attacked, sites changed, tripwires, unusual heat, official alerts. A
  bigger dot is a bigger day; a faint point is a day with nothing. The last seven days are at full strength and the earlier ones at
  66%, which keeps every colour at 3:1. Where a source keeps fewer days, the older ones have no point.
- It is one control, a slider over the days, so it takes one Tab stop. A press or a drag picks a day; ← and → step through them from
  anywhere on World. The pointer gets the day in words, and "Table" gives every number.
- With a theatre open it counts that theatre's events only, and says whose they are.
- Play goes through the days at 900 ms each and stops at today. Escape stops it, and Escape again goes back to today.
- On a phone it stands in Today, under the four counts, with two dates and today along its foot.
- Folded, it is one row: the days as bars of everything together, or "Nothing recorded here".
- On a past day the globe shows what that day had: the land's colour where that day's levels are kept, its ship reports, sites, heat and
  alerts. What has no history (aircraft, warships, airports, warnings) is off, and Layers says "Not kept for past days".

## A place's page

- One place has one page, in the frame above: a theatre, a country, a sea lane or a site.
- Thirteen theatres carry their own country's name (Iran, Iraq, Ukraine). Such a pair is one place: one page at the theatre's
  address, one row in search and in a list of every kind, one word for Now. The country's old address opens it, at the same part.
  What is counted inside the country alone is said as such and never added to the theatre's.
- The first screen answers the question the page is opened for.
- What is not watched is said in one line, not drawn as a row of empty lamps.
- A picture is shown once. A site's satellite picture is on its page, and the globe beside it shows where the site is.

## Getting around

- Back (the arrow, and Escape) returns to the page you came from, as you left it: its filters, its sort and how far down it was.
  The arrow names that page ("Places: critical countries"). A page opened by its address goes up instead: a country to World.
- Escape closes the top thing first: a list, a card, a window, a replayed day; only then does it leave the page.
- An address carries only its own page's settings. A filter on Places never follows you to World.
- An address with a section the place does not have opens the place at its top. A word that is no section's is still Not found, and so is
  anything after the name of a page that has no pages under it (`/record/foo/`).
- A filter, a sort or a tab within a page is part of its address (`?show=strong`, `?sort=-name`, `?tab=wires`), so a reload, Back
  and a copied link find it. Changing it is not a step back. A page as it usually opens has a bare address.
- A signal opened from a place on World takes the right panel. From any other page it opens in a drawer over it. Either has the
  signal's own address. Escape, the cross and Back close it, and the page under it is as it was, on the row you pressed. ↑ and ↓
  step through the list it was opened from. A signal opened by a link stands over the list it belongs to.
- A tripwire in What changed opens its theatre at that tripwire.
- One Copy link: in the top bar from 900 px, on the page itself below that. It copies the address as it is.
- Not found is a plain page: what is missing, the search, World and Places.
- Every place has World's list one press away. From 900 px it is the panel at the left, with the open place marked: it stays when a
  place opens, or waits as a bar in its corner. Below that the page takes the list's place in the sheet, and the arrow at the page's
  top brings the list back as it was.
- ↑ and ↓ step from the open place to the one above or below it in the list, at the same part. A step adds nothing to Back.
- Nothing opens by itself. With the details closed, a press on a place moves the globe there, and the bar says what is open and one
  line about it.
- A count that filters is a button with the word on it. A bar or a dot that shows the same count is a picture and does nothing.
- A list longer than two screens on a phone has a sort menu, and buttons that jump to its parts when its order has parts.
- Settings has four groups, each one screen: Display, Map, Notifications, Data.
- The bell opens over the page you are on and never leaves it.
- The tour has four steps, on the first visit to World and again from the Guide: the list, the globe, the right panel, and closing a
  panel. On a phone they are the list, the globe, the sheet and Today. Each lights a part of the real screen and says in at most four
  lines what it is for; its card stands beside that part and never on it.

## The map

- The land has relief, and in the dark theme the lights of its cities, from one picture (`web/src/map/earth.jpg`, 150 KB, at most
  180). `tools/earth-picture.py` makes it from two NASA maps: the heights of Blue Marble, which are GEBCO's, and Black Marble 2016.
  The map credits both. `earth.ts` draws it over the land's colour and under the borders, with a darker edge and a glow at the rim.
  It loads after the first paint, and the map is whole without it. It gives way to the street map from zoom 4 to 7.
- The land shows one scale at a time, and the bar over the globe chooses it: Early warning (the default, amber to red), Against usual
  (the last four weeks' attacks over the usual four, ivory from 1.2 times and strong from twice) or Standing danger (violet). A
  country takes the highest value among the theatres it is at the core of; standing danger is its own. `web/src/map/land.ts` holds
  the lines, and the figure beside a name, which always follows the land's colour.
- The land's colour weakens from zoom 5 to 7, so close in the places stand out and not the tint. No stars are drawn round the globe.
- Countries at war carry a thin ivory hatch, whatever the scale. Beside an open place every other country is darker.
- Names are placed by one rule (`web/src/map/names.ts`), the most important first: the open place, then Flaring up, Warning, Watch
  and Steady. A theatre with a figure has a pill, and a line to its place where it had to move; the others have plain text right at
  their place, or none. No name covers a name, a mark, a panel, the key or the credits. Flaring up and Warning may cover a mark, and
  stand at the rim with an arrow when their place is behind the globe. Seas come at a globe radius of 360 px, cities at 1,050.
- It starts with what is new and nothing else: the ships attacked in 30 days, the sites that look different, and where war is under
  way. Everything else is one press away under Layers, with how many there are, and a choice is kept in this browser. The open site,
  and an open theatre's sites, are always drawn.
- Marks (`web/src/map/marks.ts`) are told apart by shape: a ring for a ship report (filled for two days, one ring with a number where
  several would touch), a diamond for a site, an arrow for an aircraft, a hull for a warship, a dot, a square and a triangle for a dark
  ship, heat and an alert. Aircraft, ships, alerts and warnings are slate; only a site or a fire that differs is warm.
- The key takes one row under the bar: the land's own colours, then the marks that are on the map, as many as fit. On a phone the
  key stands over the globe while the sheet is at its lowest, and everything is chosen under Layers.
- The credits show for five seconds, then fold behind their button.
- A click on land opens the theatre that country is at the core of; where that theatre is open already, or there is none, it opens
  the country. A click on the sea does nothing. The pointer's tooltip gives the name, then the state, then the attacks counted.
- An open place fills its share of the space the panels leave free: a theatre 92%, a country 72%, a sea lane 70%
  (`web/src/map/fit.ts`, because the map library forgets the panels on a globe). A flight stops the moment the reader touches the
  globe, and newer data never moves a globe the reader has moved.
- Coasts and borders use the detailed shapes once a place is open or the map is closer than the whole world. A small country fills
  the view, and a ring with its name marks it.
- The open place is outlined in ink and named on the map, whether it is a theatre or a country.
- A site or a single mark opens as near as its kind asks for, but always with the nearest coast or border in view: deep inside a large
  country there is nothing to see closer in. The open site carries its name, whatever was seen there.
- A country opens on its mainland (`web/src/map/frames.ts` holds the few whose box gives the wrong view), a newer theatre on its
  member countries.
- A browser that cannot draw the map is told so, with the way to the list. It is not told to reload.

## Layout

Phone, and a tablet held upright, under 900 px ("On a phone", below); wide from 900 (the rail, and World's globe with its panels); from
1240 both side panels fit at once; from 1800 the type steps up one size. Under 960 px tall (the `mid` variant) Signals' grid and build-up wall give up a little row height so the list beside them keeps several
rows; under 800 px tall (`short`) a page scrolls instead of cutting its last tile.

### World's panels

The globe fills everything right of the rail and under the top bar. The list, the details and the timeline float over it, 12 px from
the edges and from each other. Every size is in `web/src/app/panels.ts`, and only there: the map, its tools and its key ask it for
the space the panels leave free, so they can never disagree. `web/tests/panels.test.ts` holds the rules, and `web/scripts/smoke.mjs`
checks that no two parts touch in any mix of open and closed.

| Window | List | Details | Rail | Side panels at once |
|---|---|---|---|---|
| 1800 px and up | 460 | 28% of the window, at most 500 | 72 | both |
| 1440 to 1799 | 412 | 28%, 403 to 500 | 72 | both |
| 1340 to 1439 | 392 | 392 to 403 | 72 | both |
| 1240 to 1339 | 364 | 392 | 72 | both |
| 1101 to 1239 | 372 | 400 | 72 | one |
| 900 to 1100 | 372 | 400 | 60 | one |

- The timeline is 148 px, or one row of 50 px. It starts as one row in a window under 612 px tall.
- A closed side panel leaves a bar 50 px high in its corner, which still says something and opens it again.
- The reader's choice is kept in this browser (`ww-panels`). Only the map, the last of the zoom buttons, closes all three, and brings
  back what was open; it is a look, not a choice, so it is not kept. The address `/map/` opens with all three closed.
- Where one side panel fits, it is the list on World's front and the details once a place is open. Opening the other one swaps them.
- Keys: `[` the list, `]` the details, `\` only the map. They obey Single-key shortcuts in Settings.
- A panel slides, and its width never eases. The timeline, the tools and the zoom buttons take their new place in one step. The globe
  follows in 400 ms: the whole globe takes the new size, and a reader who had zoomed in keeps their scale.
- A closed panel is `inert`. The focus goes to its bar, and back to the button that closes it.
- Where the globe is narrow, the tools stand under a bar (no room beside it), then the three colour choices move into Layers (under
  456 px), then the folded timeline drops its 30 days (430), then the key goes (300).

### On a phone

Under 900 px World is the globe, between the bar at the top (56 px, over it) and the one at the foot (64 px), with one sheet over it
(`web/src/components/sheet.tsx`). The rules are in `web/src/app/panels.ts` with those of the panels.

- The sheet holds the list or the open page, never both. World's own page is the sentence, then a row that stays in view with three tabs:
  Theatres, Countries and Today, which is what the right panel shows with nothing open, and the last 30 days.
- It rests at three heights. Low shows the head of its page and no more: World's sentence, or the open page's name and what is happening
  there (measured, 96 to 190 px). Middle leaves the globe 45% of the height. High leaves 8% and always the bar at the top.
- Its handle follows the finger, and it settles in the direction of the pull; after less than 6% of the height, where it was. A tap goes
  between middle and high, and up from low. At its lowest the whole sheet is its handle, as there is too little of it to scroll.
- It never moves by itself. A press on the globe opens a page at the height the sheet has; only the bell's list of what is new lifts it.
- The globe takes a new size or place only once the sheet has settled, and keeps the middle's view under the high one.
- The address `/map/` is World with the sheet at its lowest; pulled up, it becomes World's own.
- A full briefing takes the whole height, with the globe as its head.
- Signals, Places, Satellite, Record and the Guide have no globe: one column that scrolls under the bar at the top.
- A phone on its side has a 64 px rail, the globe in 42% of the width and the list or the page beside it, with no sheet. "Full map" gives
  the globe all of it.

## Stability

Nothing moves under the pointer or the finger, and nothing a person did not touch moves either (the click-through audit of
December 2026, which measured every view, tab, pager and popup at laptop and tablet size).

- A view arrives in its final shape. Loading holds the space of what will land (`.ww-hold`); a page's title (the name, what is
  happening there and the row of its sections) is drawn from the brief on the first frame, and a theatre's file is asked for as the
  pointer comes onto its row.
- Panels and columns take a new width in one step. A width never eases: an eased width re-wraps every line of text on each frame.
- What appears takes a slot that was already there: the replay line lives in the top bar, Today sits to the left of the day so
  the arrows keep their place, a pager keeps its height with or without its arrows, Follow and Following are one width.
- A list or grid that pages keeps the height of its tallest page while it shows the same theatre; World's sentence only grows
  while a day replays.
- Nothing is hidden to leave a hole: a module the pane's foot slices stays in view under the fade, with its count.
- Nothing runs over its neighbour: a tile's pager wraps under its title, a long name takes a second line and its row grows to
  hold it, and on a narrow picture the two pass labels part to opposite corners.
