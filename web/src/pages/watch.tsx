import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type KeyboardEvent } from 'react'
import { m } from 'motion/react'
import NumberFlow from '@number-flow/react'
import {
  GROUPS,
  short,
  levelWord,
  groupTone,
  feedDetail,
  fmtZ,
  fmtChange,
  shortDate,
  parseGen,
  isKey,
  NOW_WORD,
  type Brief,
  type BriefTheatre,
  type FeedItem,
  type Route,
  wholeScore,
  levelVar,
  usePrefetchTheatre,
} from '../data/data'
import { usePrefs, fmtTime } from '../app/settings'
import { toRoute } from './views'
import { feedKey, type Since } from '../app/since'
import { Tabs, Explain, NowMark, Spark, hoverTheatre, useHoveredTheatre } from '../components/ui'
import { ChartTable } from '../components/charttable'
import { X, Pin, ChevronLeft, ChevronRight, ChevronRight as Arrow, Play, Pause, ArrowLeft } from 'lucide-react'
import { useFollow } from '../app/follow'
import { useReplay, minusDays, WINDOW, isWave, type Replay, type DayTheatre } from '../app/replay'
import { Keys, leaveIntent, useArrowKeys, markTravel, EASE as E2, T } from '../components/pane'
import { EASE_CSS, EASE_X, EASE_X_CSS, MS } from '../app/motion'

/* World: the dispatch, the theatre board, what changed, and the 30-day timeline under the map. Everything here is written
   from brief.json in the browser. The 0 to 100 "unusual readings" number has shown no predictive skill, so its meter and
   number stay grey at every value; colour on the board belongs to the signal groups and the tripwires.
   One screen: all 17 theatres on one line each, What changed one day at a time (proposal 2). */

type Go = (r: Route) => void
const EASE = E2
const RANK: Record<string, number> = { Normal: 0, Watch: 1, Elevated: 2, Critical: 3 }
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const word = (n: number, cap = false) => {
  const w = WORDS[n] ?? String(n)
  return cap ? w[0].toUpperCase() + w.slice(1) : w
}
const byScore = (a: BriefTheatre, b: BriefTheatre) => (b.score ?? -1) - (a.score ?? -1)
/* theatres at Watch or above, highest level first; and the quiet theatre with the highest reading */
const above = (b: Brief) =>
  b.theatres.filter(t => t.level !== 'Normal').sort((x, y) => RANK[y.level] - RANK[x.level] || byScore(x, y))
const closest = (b: Brief) => b.theatres.filter(t => t.level === 'Normal' && t.score != null).sort(byScore)[0]
/* the line sets a theatre's level while the model is off, or while the model passes but holds this sub-theatre (it then gives
   it no chance, so no standing risk) */
const lineSets = (b: Brief, t: BriefTheatre) => !b.model.active || t.standingRisk == null
const underLine = (b: Brief, t?: BriefTheatre) => !!t && lineSets(b, t) && t.score! < 50
const utcDay = (d: Date) => d.toISOString().slice(0, 10)
const still = (m: string) => m === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------------------------------------------------------------- the top bar's status sentence */
export function Status({ brief }: { brief: Brief }) {
  const rp = useReplay()
  if (rp) return <ReplayStatus brief={brief} rp={rp} />
  /* World says the state of the theatres once, in the dispatch headline (audit U2): the header strip carries only the time and
     freshness (the data-health readout beside it), and the board's title only "Theatres" */
  return null
}

/* ---------------------------------------------------------------- the dispatch card */
/* full: with the week's tripwires (the Wall's sentence); the dispatch on World leaves them to its first figure */
export function sentence(brief: Brief, full = true): ReactNode {
  const up = above(brief),
    near = closest(brief)
  const most = [...brief.theatres].sort((a, b) => b.tellsOn - a.tellsOn)[0],
    n = brief.counts.tells
  const lead = !up.length ? (
    <>Every theatre reads steady. </>
  ) : up.length === 1 ? (
    <>
      <em>{short(up[0].name)}</em> is at {up[0].level}; every other theatre reads steady.{' '}
    </>
  ) : (
    <>
      {word(up.length, true)} theatres are at Watch or above, led by <em>{short(up[0].name)}</em> at {up[0].level}.{' '}
    </>
  )
  const gap = !near ? null : underLine(brief, near) ? (
    <>
      {up.length ? 'Of the rest, ' : ''}
      <em>{short(near.name)}</em> comes closest to Watch, at {wholeScore(near.score!)} against a line of 50.{' '}
    </>
  ) : (
    <>
      {up.length ? 'Of the rest, ' : ''}
      <em>{short(near.name)}</em> has the highest reading, at {wholeScore(near.score!)} of 100.{' '}
    </>
  )
  if (!full)
    return (
      <>
        {lead}
        {gap}
      </>
    )
  const wires = !n
    ? 'No tripwire fired this week.'
    : n === 1
      ? `One tripwire fired this week, on ${short(most.name)}.`
      : `${word(n, true)} tripwires fired this week, ${most.tellsOn === n ? (n === 2 ? 'both' : 'all of them') : `${word(most.tellsOn)} of them`} on ${short(most.name)}.`
  return (
    <>
      {lead}
      {gap}
      {wires}
    </>
  )
}

/* The sentence is the page's heading on World; with a theatre or base open, that dossier's name is. Its three figures are doors,
   with an arrow, into the page that lists what they count: the tripwire record, Ground's changed bases, Signals' strong ones. */
export function Dispatch({
  brief,
  heading,
  go,
  compact = false,
}: {
  brief: Brief
  heading: boolean
  go: Go
  compact?: boolean
}) {
  const H = heading ? 'h1' : 'p'
  const { prefs } = usePrefs()
  const rp = useReplay()
  const at = parseGen(brief.generated)
  const date = at.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: prefs.tz === 'utc' ? 'UTC' : undefined,
  })
  const c = brief.counts
  const num = (v: number) => (
    <NumberFlow
      value={v}
      animated={!still(prefs.motion)}
      transformTiming={{ duration: MS.travel, easing: EASE_X_CSS }}
      spinTiming={{ duration: MS.travel, easing: EASE_X_CSS }}
      opacityTiming={{ duration: MS.hover, easing: EASE_CSS }}
    />
  )
  const usual = rp ? null : litUsual(brief)
  const scoring = brief.health?.statuses?.ok
  /* replaying: the same card, written from what the day keeps (replay.tsx). A count the data does not keep for that day is a dash
     with the reason, never a zero. Live, each figure opens the page that lists what it counts. */
  /* emphasis follows the data: when this week's tripwires run above their usual range, the figure gets the amber lamp and its line
     says "above usual". The number stays ink; the other figures have no usual range, so they stay as they are. */
  const above = !!usual && c.tells > usual.high
  const facts: [number | null, ReactNode, ReactNode, (() => void) | null, boolean?][] = rp
    ? replayFacts(rp).map(([v, l]) => [v, l, null, null])
    : [
        [
          c.tells,
          <>{c.tells === 1 ? 'tripwire' : 'tripwires'} fired this week</>,
          usual ? (
            <span title={`Tripwires lit at each day's run across all theatres, over the last ${usual.n} kept days`}>
              {above ? 'above usual' : 'usual'} {usual.median}{' '}
              <span className="num whitespace-nowrap">
                ({usual.low}–{usual.high})
              </span>
            </span>
          ) : null,
          () => {
            leaveIntent('only', 'wires')
            go({ v: 'signals' })
          },
          above,
        ],
        [
          c.bases,
          c.bases === 1 ? 'base changed on radar' : 'bases changed on radar',
          c.basesWatched ? <>of {c.basesWatched} watched</> : null,
          () => {
            leaveIntent('ground', 'changed')
            go({ v: 'ground' })
          },
        ],
        [
          c.strong,
          <>{c.strong === 1 ? 'signal' : 'signals'} reading strong</>,
          scoring ? <>of {scoring} scored</> : null,
          () => {
            leaveIntent('only', 'strong')
            go({ v: 'signals' })
          },
        ],
      ]
  const door = `group relative flex min-w-0 flex-col rounded-r2 border border-inkline px-3 text-left transition-colors duration-hover ${compact ? 'pb-1 pt-2' : 'pb-2 pt-2'}`
  /* while a day replays, the card only grows, never shrinks, so the board under it does not bob up and down as the days step past
     (click-through audit); back on today it takes its own height again */
  /* the sentence holds its lines too, so the three figures under it stay where they were */
  const box = useRef<HTMLElement>(null),
    head = useRef<HTMLHeadingElement>(null),
    liveH = useRef<[number, number]>([0, 0]),
    [floor, setFloor] = useState<[number, number] | null>(null)
  useLayoutEffect(() => {
    const el = box.current,
      hd = head.current
    if (!el || !hd) return
    if (!rp) {
      liveH.current = [el.offsetHeight, hd.offsetHeight]
      if (floor != null) setFloor(null)
      return
    }
    const f: [number, number] = [
      Math.max(liveH.current[0], el.offsetHeight),
      Math.max(liveH.current[1], hd.offsetHeight),
    ]
    if (!floor || f[0] !== floor[0] || f[1] !== floor[1]) setFloor(f)
  })
  return (
    <section
      ref={box}
      aria-label="Dispatch"
      data-tour="dispatch"
      className={`shrink-0 px-4 ${compact ? 'pb-2 pt-3' : 'pb-3 pt-4'}`}
      style={floor ? { minHeight: floor[0] } : undefined}
    >
      <div className="eyebrow flex flex-wrap items-center gap-x-2">
        {rp ? (
          <>
            <span>Replay</span>
            <span>{shortDate(rp.day)}</span>
          </>
        ) : (
          <>
            <span>Dispatch</span>
            <span>·</span>
            <span>{date}</span>
            <span>{fmtTime(at, prefs.tz)}</span>
          </>
        )}
        {brief.demo && <span className="text-crit">demo data</span>}
      </div>
      <H
        ref={head}
        className={`mt-2 font-serif font-normal leading-tight tracking-tight text-fg [text-wrap:balance] ${compact ? 'text-md !leading-tight' : 'text-lg'}`}
        style={floor ? { minHeight: floor[1] } : undefined}
      >
        {rp ? daySentence(brief, rp) : sentence(brief, false)}
      </H>
      <ul className={`grid grid-cols-3 gap-2 ${compact ? 'mt-2' : 'mt-3'}`}>
        {facts.map(([v, label, sub, open, lamp], i) => {
          const body = (
            <>
              <span
                className={`num flex items-center justify-between ${compact ? 'text-lg' : 'text-lg'} font-medium leading-none tracking-tighter text-fg`}
              >
                <span className="flex items-center gap-2">
                  {v == null ? <span aria-label="not kept">–</span> : num(v)}
                  {lamp && <i aria-hidden className="h-2 w-2 rounded-full bg-z2" />}
                  {lamp && compact && <span className="sr-only">above usual</span>}
                </span>
                {open && (
                  <Arrow
                    size={14}
                    aria-hidden
                    className="text-fg3 transition-transform duration-hover group-hover:translate-x-0.5 group-hover:text-fg"
                  />
                )}
              </span>
              <span className="mt-1 block text-2xs leading-tight text-fg2">
                {label}
                {sub && !compact && <span className="mt-0.5 block text-2xs leading-snug text-fg3">{sub}</span>}
              </span>
            </>
          )
          return (
            <li key={i} className="flex min-w-0">
              {open ? (
                <button type="button" onClick={open} className={`${door} w-full hover:border-line2 hover:bg-s2`}>
                  {body}
                </button>
              ) : (
                <div className={`${door} w-full`}>{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/* the usual lit-tripwire count: the median and range of the totals lit at each kept day's run, today left out; null with under 7 days */
export function litUsual(brief: Brief): { median: number; low: number; high: number; n: number } | null {
  const by = new Map<string, number>(),
    today = brief.generated.slice(0, 10)
  for (const t of brief.theatres)
    for (const [d, ids] of t.wires || []) if (d < today) by.set(d, (by.get(d) || 0) + ids.length)
  const v = [...by.values()].sort((a, b) => a - b)
  if (v.length < 7) return null
  return { median: v[Math.floor(v.length / 2)], low: v[0], high: v[v.length - 1], n: v.length }
}

/* the replayed day's three counts: tripwires lit at that day's run, base changes and heat reports in the week to it */
function replayFacts(rp: Replay): [number | null, ReactNode][] {
  const d = shortDate(rp.day),
    lit = Object.values(rp.theatres).reduce((a, x) => a + (x.wires?.length ?? 0), 0)
  const n = (k: FeedItem['kind'], from = '') => rp.week.filter(f => f.kind === k && f.date.slice(0, 10) >= from).length
  const wk = minusDays(rp.day, WINDOW - 1)
  /* heat: kept from heatFrom only; a day before it has no count, a week that starts before it counts from heatFrom */
  const heat: [number | null, ReactNode] =
    rp.heatFrom && rp.day < rp.heatFrom
      ? [null, 'heat reports: not kept that far back']
      : rp.heatFrom && wk < rp.heatFrom
        ? [
            n('fire', rp.heatFrom),
            `${n('fire', rp.heatFrom) === 1 ? 'heat report' : 'heat reports'} from ${shortDate(rp.heatFrom)} to ${d}, as far back as heat is kept`,
          ]
        : [n('fire'), `${n('fire') === 1 ? 'heat report' : 'heat reports'} in the week to ${d}`]
  return [
    rp.wiresKept
      ? [
          lit,
          <>
            <Explain k="tripwire">{lit === 1 ? 'tripwire' : 'tripwires'}</Explain> lit at the run of {d}
          </>,
        ]
      : [
          null,
          <>
            <Explain k="tripwire">tripwires</Explain> lit on {d}: not kept
          </>,
        ],
    /* a week that starts before the data does counts from its first day, and says so on the figure (as heat does), so no note
       has to appear under the card on those days and push the board down (click-through audit) */
    [
      n('base'),
      rp.partial
        ? `${n('base') === 1 ? 'base change' : 'base changes'} on radar from ${shortDate(rp.feedFrom)} to ${d}`
        : `${n('base') === 1 ? 'base change' : 'base changes'} on radar in the week to ${d}`,
    ],
    heat,
  ]
}

/* a replayed day in words: the levels kept for it (each theatre's level at that day's first run) and the tripwires lit at that run */
function daySentence(brief: Brief, rp: Replay): ReactNode {
  const d = shortDate(rp.day),
    kept = brief.theatres.filter(t => rp.theatres[t.id].level)
  const up = kept
    .filter(t => rp.theatres[t.id].level !== 'Normal')
    .sort((x, y) => RANK[rp.theatres[y.id].level!] - RANK[rp.theatres[x.id].level!])
  const missing = brief.theatres.length - kept.length
  const lead = !kept.length ? (
    <>No theatre's level was kept for {d}. </>
  ) : !up.length ? (
    <>
      At the first run of {d}, {missing ? `all ${kept.length} theatres with a level kept` : 'every theatre'} read
      steady.{' '}
    </>
  ) : up.length === 1 ? (
    <>
      At the first run of {d}, <em>{short(up[0].name)}</em> was at {rp.theatres[up[0].id].level};{' '}
      {missing ? 'the others with a level kept' : 'every other theatre'} read steady.{' '}
    </>
  ) : (
    <>
      At the first run of {d}, {word(up.length)} theatres were at Watch or above, led by <em>{short(up[0].name)}</em> at{' '}
      {rp.theatres[up[0].id].level}.{' '}
    </>
  )
  const gap =
    missing && kept.length ? (
      <>
        {word(missing, true)} {missing === 1 ? 'theatre has' : 'theatres have'} no level kept for that day.{' '}
      </>
    ) : null
  if (!rp.wiresKept)
    return (
      <>
        {lead}
        {gap}Which tripwires were lit that day was not kept.
      </>
    )
  const by = brief.theatres.map(t => [t, rp.theatres[t.id].wires?.length ?? 0] as const).sort((a, b) => b[1] - a[1])
  const w = by.reduce((a, x) => a + x[1], 0),
    top = by[0]
  const wires = !w
    ? 'No tripwire was lit at that run.'
    : w === 1
      ? `One tripwire was lit at that run, on ${short(top[0].name)}.`
      : `${word(w, true)} tripwires were lit at that run, ${top[1] === w ? (w === 2 ? 'both' : 'all of them') : `${word(top[1])} of them`} on ${short(top[0].name)}.`
  return (
    <>
      {lead}
      {gap}
      {wires}
    </>
  )
}

/* the top bar's sentence while replaying: the day, and its levels as kept, never today's */
function ReplayStatus({ brief, rp }: { brief: Brief; rp: Replay }) {
  const sep = <i className="mx-2 inline-block h-3.5 w-px translate-y-[2px] bg-line2" aria-hidden />
  const kept = brief.theatres.filter(t => rp.theatres[t.id].level),
    up = kept.filter(t => rp.theatres[t.id].level !== 'Normal')
  return (
    <>
      <b className="font-medium text-fg">Replaying {shortDate(rp.day)}</b>
      {sep}
      <span>
        {!kept.length
          ? 'No level kept for that day'
          : kept.length === brief.theatres.length
            ? `${up.length} of ${kept.length} at Watch or above`
            : `${up.length} of ${kept.length} theatres with a level kept at Watch or above`}
      </span>
    </>
  )
}

/* ---------------------------------------------------------------- the theatre board */
export type Order = 'closest' | 'region'
/* the board in its live order (by reading), or a replayed day's (by that day's level, then its lit tripwires) */
export function useBoardOrder(brief: Brief) {
  const rp = useReplay()
  return useMemo(
    () =>
      rp
        ? brief.theatres
            .map((t, k) => [t, k] as const)
            .sort(
              ([a, i], [b, j]) =>
                RANK[rp.theatres[b.id].level ?? 'Normal'] - RANK[rp.theatres[a.id].level ?? 'Normal'] ||
                (rp.theatres[b.id].wires?.length ?? 0) - (rp.theatres[a.id].wires?.length ?? 0) ||
                i - j,
            )
            .map(x => x[0])
        : [...brief.theatres].sort(byScore),
    [brief, rp],
  )
}
/* ↑ ↓ move a highlight through the rows, Enter opens it (the board); on a theatre, ↑ ↓ switch to the next theatre (the switcher) */
function useRowKeys(ids: string[], on: boolean, open: (id: string) => void, cur: string | null, live = false) {
  const [at, setAt] = useState<string | null>(null)
  const r = useRef({ ids, at, cur, open })
  r.current = { ids, at, cur, open }
  useEffect(() => {
    if (!on) return
    const k = (e: globalThis.KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement)?.closest?.(
          'input,textarea,select,[contenteditable],[role=slider],[role=tablist],[role=grid],[role=listbox],[role=tab],[cmdk-root]',
        ) ||
        document.querySelector('[aria-modal="true"]')
      )
        return
      const { ids, at, cur, open } = r.current,
        from = ids.indexOf((live ? cur : at) ?? cur ?? '')
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const i = from < 0 ? 0 : Math.max(0, Math.min(ids.length - 1, from + (e.key === 'ArrowDown' ? 1 : -1)))
        if (live) open(ids[i])
        else {
          setAt(ids[i])
          document.querySelector<HTMLElement>(`[data-row="${ids[i]}"]`)?.scrollIntoView({ block: 'nearest' })
        }
      } else if (e.key === 'Enter' && !live && at && !(e.target as HTMLElement)?.closest?.('button,a')) {
        e.preventDefault()
        open(at)
      }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [on, live])
  return at
}

/* The board: every theatre on one line, so all 17 fit. "Steady" is said once, in the heading; a row names its level only when it
   is not steady. Each row: what is happening now (the mark), the name and its lit tripwires, the five group bars, the last 30 days of
   the reading, the reading on its bar, the number and its change over 7 days. The rows scroll inside the board when followed theatres
   or a short window push them past the screen; the page itself never does. */
export function Board({
  brief,
  sel,
  go,
  order,
  setOrder,
  keys = true,
  limit,
  flow = false,
}: {
  brief: Brief
  sel: string | null
  go: Go
  order: Order
  setOrder: (o: Order) => void
  keys?: boolean
  limit?: number
  flow?: boolean
}) {
  const first = useRef(true)
  useEffect(() => {
    first.current = false
  }, [])
  const rp = useReplay()
  const { ids: follow } = useFollow()
  const byId = useMemo(() => Object.fromEntries(brief.theatres.map(t => [t.id, t])), [brief])
  const sorted = useBoardOrder(brief)
  const line = !rp && brief.theatres.some(t => lineSets(brief, t))
  const pinned = follow.map(id => byId[id]).filter(Boolean)
  const rest = (L: BriefTheatre[]) =>
    L.filter(t => !follow.includes(t.id)).slice(0, limit ? Math.max(0, limit - pinned.length) : undefined)
  const flat =
    order === 'closest'
      ? [...pinned, ...rest(sorted)]
      : [...pinned, ...brief.regions.flatMap(r => rest(r.theatres.map(id => byId[id]).filter(Boolean)))]
  const at = useRowKeys(
    flat.map(t => t.id),
    keys,
    id => go({ v: 'theatre', id }),
    sel,
  )
  const row = (t: BriefTheatre, i: number) => (
    <BoardRow
      key={t.id}
      t={t}
      i={i}
      rise={first.current}
      on={sel === t.id}
      at={at === t.id}
      line={lineSets(brief, t)}
      go={go}
      day={rp ? rp.theatres[t.id] : null}
    />
  )
  return (
    /* flow (the phone): every theatre in the page's own scroll, rows 48 px tall (styles.css .ww-tall), nothing scrolls inside */
    <section
      aria-label="Theatres"
      data-tour="board"
      className={flow ? 'ww-tall flex flex-col' : 'flex min-h-0 flex-1 flex-col'}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-1 pt-2">
        <h2 className="text-sm font-semibold tracking-tight">
          Theatres{rp && <span className="font-normal text-fg2"> {shortDate(rp.day)}</span>}
        </h2>
        <Tabs
          variant="seg"
          size="sm"
          label="Order of the board"
          value={order}
          onChange={setOrder}
          tabs={[
            ['closest', rp ? 'By level' : 'Closest to Watch'],
            ['region', 'By region'],
          ]}
        />
      </div>
      {/* the column heads, on the row's own grid (BOARD_COLS), so each head sits over its column */}
      {/* the phone's top eight (limit) leave out the heads and the foot: the Guide's live row names each part */}
      {!limit && !flow && (
        <div className={`grid h-[20px] shrink-0 ${BOARD_COLS} items-end pb-1 pl-4 pr-4 text-2xs text-fg3`} aria-hidden>
          <span />
          <span>Theatre</span>
          <span title="The five signal groups, slowest to move first: Logistics, Markets, People, News, Physical. Taller and warmer is further from usual.">
            Groups
          </span>
          <span title="The reading over the last 30 days">30 days</span>
          <span
            className="col-span-2"
            title={
              rp
                ? 'The 0 to 100 reading is not kept per day.'
                : `How unusual today's signals are, 0 to 100.${line ? ' The tick is the Watch line at 50.' : ''}`
            }
          >
            {rp ? 'Not kept' : 'Reading'}
          </span>
          <span className="text-right" title="The reading's change over the last 7 days">
            7 d
          </span>
        </div>
      )}
      <div className={flow ? '' : 'scroll-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden'}>
        {pinned.length > 0 && (
          <div role="group" aria-label="Following">
            <div className="px-4 pb-1 pt-1 text-2xs font-medium text-fg2">Following</div>
            {pinned.map(row)}
            <div className="h-1.5" />
          </div>
        )}
        {order === 'closest' ? (
          <div role={pinned.length ? 'group' : undefined} aria-label={pinned.length ? 'All theatres' : undefined}>
            {pinned.length > 0 && <div className="px-4 pb-1 pt-1 text-2xs font-medium text-fg2">All theatres</div>}
            {rest(sorted).map(row)}
          </div>
        ) : (
          brief.regions.map(r => {
            const L = rest(r.theatres.map(id => byId[id]).filter(Boolean))
            return (
              L.length > 0 && (
                <div key={r.id} role="group" aria-label={r.name}>
                  <div className="px-4 pb-1 pt-2 text-2xs font-medium text-fg3">{r.name}</div>
                  {L.map(row)}
                </div>
              )
            )
          })
        )}
        {rp && (
          <p className="mx-4 mb-2 mt-2 text-2xs leading-normal text-fg3">
            Each theatre's level is the one shown at the first run of {shortDate(rp.day)}
            {rp.groupsKept
              ? ", and the five cells are that day's signal groups, rebuilt from each signal's own history"
              : rp.groupsPending
                ? '; the group cells for that day are loading'
                : '; the group cells for that day could not be loaded'}
            .{' '}
            {rp.wiresKept ? (
              <>
                The dot counts the <Explain k="tripwire">tripwires</Explain> lit at that run.
              </>
            ) : (
              <>
                Which <Explain k="tripwire">tripwires</Explain> were lit that day was not kept.
              </>
            )}{' '}
            The 0 to 100 reading is not kept per day.
          </p>
        )}
      </div>
      {!limit && (
        <div
          className={`flex h-9 shrink-0 items-center justify-between gap-3 border-t border-line px-4 ${flow ? 'h-11' : ''}`}
        >
          <Keys
            items={[
              [['↑', '↓'], 'move'],
              [['↵'], 'open'],
            ]}
          />
          <button onClick={() => go({ v: 'glossary', term: 'read' })} className="tap lnk text-2xs text-fg2">
            How to read a row
          </button>
        </div>
      )}
    </section>
  )
}

/* the group cells in words, for the row's name: only groups at 1 SD or more, as the cells colour them */
const groupWords = (g: Record<string, number | null>) => {
  const w = GROUPS.flatMap(k => {
    const z = g[k]
    return z == null || z < 1 ? [] : [`${k} ${z >= 3 ? 'very strong' : z >= 2 ? 'strong' : 'unusual'}`]
  })
  return w.length ? w.join(', ') : 'No signal group unusual'
}

/* The board's columns: what is happening now (a mark), the theatre, the five group bars, the 30-day line, the reading's bar and
   number, and its change over 7 days. The head (Board) and every row share them, so heads and values line up. */
/* a name with a mark tied to its last word (a tripwire count or dot), so the mark never sits alone on a line */
function NameWith({ name, nameClass, mark }: { name: string; nameClass: string; mark: ReactNode }) {
  const k = name.lastIndexOf(' ')
  return (
    <span data-name className={nameClass}>
      {k > 0 ? name.slice(0, k + 1) : ''}
      <span className="whitespace-nowrap">
        {k > 0 ? name.slice(k + 1) : name}
        {mark}
      </span>
    </span>
  )
}
export const BOARD_COLS = 'grid-cols-[12px_minmax(0,1fr)_42px_50px_minmax(34px,58px)_22px_28px] gap-x-2'
/* a group's bar: height and colour both carry the step (none, 1, 2, 3+ SD), so the bars read in greyscale and for colour-blind
   readers; a group with no reading is a dashed outline */
const STEP_H = ['h-[4px]', 'h-[8px]', 'h-[12px]', 'h-[16px]']
export function GroupBars({
  g,
  className = '',
}: {
  g: Partial<Record<string, number | null>> | null
  className?: string
}) {
  return (
    <span
      className={`grid h-4 grid-cols-5 items-end gap-1 ${className}`}
      aria-hidden
      title={
        g
          ? GROUPS.map(k => `${k} ${g[k] == null ? 'no data' : fmtZ(g[k]) + ' SD'}`).join(' · ')
          : 'Not kept for this day'
      }
    >
      {GROUPS.map(k => {
        const z = g?.[k]
        const st = z == null ? -1 : z < 1 ? 0 : z < 2 ? 1 : z < 3 ? 2 : 3
        return (
          <i
            key={k}
            className={`block rounded-r1 ${st < 0 ? 'h-[4px] border border-dashed border-line2' : STEP_H[st]}`}
            style={st < 0 ? undefined : { background: groupTone(z) }}
          />
        )
      })}
    </span>
  )
}

/* a row: the theatre (opens its dossier) and its follow pin, shown on hover beside the name. Replaying (day), the level, bars and
   tripwire count are that day's, and the reading and its change are left empty because they are not kept per day. A reading that
   changes while the page is open (a new run) rolls to its new value and the row washes once in ivory. Rows slide to a new rank. */
export function BoardRow({
  t,
  i,
  rise,
  on,
  at,
  line,
  go,
  day,
}: {
  t: BriefTheatre
  i: number
  rise: boolean
  on: boolean
  at: boolean
  line: boolean
  go: Go
  day: DayTheatre | null
}) {
  const { has, toggle } = useFollow()
  const prefetch = usePrefetchTheatre()
  const lit = useHoveredTheatre() === t.id
  const { prefs } = usePrefs()
  const st = still(prefs.motion)
  const pin = has(t.id)
  const score = day ? null : t.score == null ? null : Math.max(0, Math.min(100, t.score))
  const level = day ? day.level : t.level,
    groups = day ? day.groups : t.groups,
    wires = day ? (day.wires?.length ?? 0) : t.tellsOn
  const ch = day ? null : (t.change7 ?? null)
  /* a new run that moved the whole number: wash the row once (1.8 s), never on first paint */
  const prev = useRef(score == null ? null : wholeScore(score)),
    [wash, setWash] = useState(0)
  useEffect(() => {
    const w = score == null ? null : wholeScore(score)
    if (prev.current !== w && prev.current != null && w != null) setWash(k => k + 1)
    prev.current = w
  }, [score])
  const lvSay = level ? levelWord(level).toLowerCase() : 'level not kept for this day'
  const say = `${t.name}. Now: ${t.now && !day ? NOW_WORD[t.now].toLowerCase() : 'nothing set'}. Build-up ${lvSay}. ${groups ? groupWords(groups) : 'Group readings not kept for this day'}.${day ? '' : ` Reading ${score == null ? 'not available' : `${wholeScore(score)} of 100`}${ch == null ? '' : `, ${Math.round(ch) === 0 ? 'unchanged' : `${Math.round(ch) > 0 ? 'up' : 'down'} ${Math.abs(Math.round(ch))}`} over 7 days`}.`}${day && !day.wires ? ' Tripwires not kept for this day.' : wires ? ` ${wires} ${wires === 1 ? 'tripwire' : 'tripwires'} ${day ? "lit at that day's run" : 'fired this week'}.` : ''}`
  return (
    <m.div
      layout={st ? false : 'position'}
      transition={{ layout: { duration: T.travel, ease: EASE_X } }}
      data-row={t.id}
      className={`group relative border-t border-line transition-colors duration-hover ${on ? 'bg-s3' : lit || at ? 'bg-s2' : 'hover:bg-s2'} ${rise ? 'rise' : ''}`}
      style={{ ['--i' as string]: i }}
      onPointerEnter={e => {
        if (e.pointerType === 'mouse') {
          hoverTheatre(t.id)
          prefetch(t.id)
        }
      }}
      onPointerDown={() => prefetch(t.id)}
      onFocus={() => prefetch(t.id)}
      onPointerLeave={() => hoverTheatre(null)}
    >
      {wash > 0 && !st && <i key={wash} aria-hidden className="ww-wash pointer-events-none absolute inset-0" />}
      <button
        onClick={e => {
          markTravel(t.id, e.currentTarget.querySelector('[data-name]'))
          go({ v: 'theatre', id: t.id })
        }}
        aria-current={on ? 'true' : undefined}
        className={`relative grid min-h-[28px] w-full ${BOARD_COLS} items-center py-0.5 pl-4 pr-4 text-left`}
      >
        {(on || at) && <i className={`absolute inset-y-0 left-0 w-[2px] ${on ? 'bg-sel' : 'bg-fg3'}`} aria-hidden />}
        <span className="grid place-items-center" aria-hidden>
          <NowMark now={day ? null : t.now} word={false} />
        </span>
        {/* a name is never cut and never split inside a word; the tripwire count rides on its last word and the level word follows
            in the same line of text, so a long name takes two lines at most and the row grows to hold them (click-through audit) */}
        <span className="min-w-0 text-sm leading-tight" aria-hidden>
          <NameWith
            name={short(t.name)}
            nameClass="font-medium [overflow-wrap:break-word]"
            mark={
              wires > 0 && (
                <span className="ml-2 inline-flex items-center gap-1 align-[1px] font-mono text-2xs font-medium leading-none text-z2t">
                  <i className="h-1.5 w-1.5 rounded-full bg-z2 shadow-[0_0_6px_color-mix(in_srgb,var(--z2)_70%,transparent)]" />
                  {wires}
                </span>
              )
            }
          />
          {level && level !== 'Normal' && (
            <span className="ml-2 inline-block text-2xs font-medium" style={{ color: levelVar(level) }}>
              {levelWord(level)}
            </span>
          )}
          {!level && <span className="ml-2 inline-block text-2xs text-fg3">not kept</span>}
        </span>
        <GroupBars g={groups} />
        {day ? <span /> : <Spark v={t.trend || []} w={50} h={16} variant="trend" rule={line ? 50 : false} />}
        <span className="relative h-1.5 rounded-r1 bg-z0" aria-hidden>
          <m.i
            className="absolute inset-0 origin-left rounded-r1 bg-fg2"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: (score ?? 0) / 100 }}
            transition={{ duration: st ? 0 : T.travel, ease: EASE_X, delay: rise ? Math.min(i, 8) * 0.02 : 0 }}
          />
          {line && !day && <i className="absolute -inset-y-1 left-1/2 w-px bg-fg3" />}
        </span>
        <b className="num text-right text-xs font-medium leading-none text-fg" aria-hidden>
          {score == null ? (
            '–'
          ) : (
            <NumberFlow
              value={wholeScore(score)}
              animated={!st}
              transformTiming={{ duration: MS.arrive, easing: EASE_CSS }}
              spinTiming={{ duration: MS.arrive, easing: EASE_CSS }}
            />
          )}
        </b>
        <span
          className={`num text-right text-2xs leading-none ${ch != null && Math.round(ch) !== 0 ? 'text-fg2' : 'text-fg3'}`}
          aria-hidden
        >
          {fmtChange(ch)}
        </span>
        {/* the row's name for a screen reader: the drawn parts above are hidden from it (a label would not contain their text) */}
        <span className="sr-only">{say}</span>
      </button>
      {/* the follow pin sits over the start of the bars on hover or focus; it takes no column, so no name is shortened for it */}
      <button
        onClick={() => toggle(t.id)}
        data-follow={t.id}
        aria-pressed={pin}
        aria-label={pin ? `Following ${short(t.name)}, press to stop` : `Follow ${short(t.name)}`}
        title={
          pin
            ? `Following ${short(t.name)}. Press to stop.`
            : `Follow ${short(t.name)}: keep it at the top of the board`
        }
        className={`tap absolute left-0 top-0 grid h-[28px] w-4 place-items-center pointer-coarse:hidden transition-opacity duration-hover ${pin ? 'text-fg opacity-0 group-hover:opacity-100 focus-visible:opacity-100' : 'text-fg3 opacity-0 hover:text-fg focus-visible:opacity-100 group-hover:opacity-100'}`}
      >
        <Pin size={10} strokeWidth={pin ? 2.2 : 1.7} fill={pin ? 'currentColor' : 'none'} aria-hidden />
      </button>
    </m.div>
  )
}

/* ---------------------------------------------------------------- the theatre switcher */
/* With a theatre or a base open, the board narrows to a switcher beside the map: change theatre without going back to World.
   ↑ ↓ move through all 17. */
export function Switcher({
  brief,
  sel,
  go,
  keys = true,
}: {
  brief: Brief
  sel: string | null
  go: Go
  keys?: boolean
}) {
  const rp = useReplay()
  const sorted = useBoardOrder(brief)
  const prefetch = usePrefetchTheatre()
  useRowKeys(
    sorted.map(t => t.id),
    keys,
    id => go({ v: 'theatre', id }),
    sel,
    true,
  )
  /* ↑ ↓ step to the theatre above or below: have both files ready */
  useEffect(() => {
    const k = sorted.findIndex(t => t.id === sel)
    if (k < 0) return
    for (const t of [sorted[k - 1], sorted[k + 1]]) if (t) prefetch(t.id)
  }, [sel])
  return (
    <nav aria-label="Switch theatre" className="flex h-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
        <button
          onClick={() => go({ v: 'brief' })}
          className="tap inline-flex h-8 items-center gap-2 rounded-r1 px-2 text-xs text-fg2 hover:bg-s2 hover:text-fg"
        >
          <ArrowLeft size={14} aria-hidden />
          World
        </button>
        <span className="ml-auto text-2xs text-fg3">{brief.theatres.length} theatres</span>
      </div>
      {/* rows give up height before a name is cut: all 17 fit down to a 720 px screen (proposal 32) */}
      <ul className="scroll-thin grid min-h-0 flex-1 auto-rows-[minmax(32px,42px)] content-start overflow-y-auto pointer-coarse:auto-rows-[minmax(45px,auto)]">
        {sorted.map(t => {
          const on = sel === t.id,
            s = rp ? null : t.score,
            wires = rp ? (rp.theatres[t.id]?.wires?.length ?? 0) : t.tellsOn,
            lv = rp ? rp.theatres[t.id]?.level : t.level
          return (
            <li key={t.id} data-row={t.id} className="border-b border-line">
              <button
                onClick={e => {
                  markTravel(t.id, e.currentTarget.querySelector('[data-name]'))
                  go({ v: 'theatre', id: t.id })
                }}
                aria-current={on ? 'true' : undefined}
                onPointerEnter={e => {
                  if (e.pointerType === 'mouse') {
                    hoverTheatre(t.id)
                    prefetch(t.id)
                  }
                }}
                onPointerDown={() => prefetch(t.id)}
                onFocus={() => prefetch(t.id)}
                onPointerLeave={() => hoverTheatre(null)}
                className={`relative grid h-full w-full grid-cols-[12px_minmax(0,1fr)_40px_22px] items-center gap-2 px-3 text-left transition-colors duration-hover ${on ? 'bg-s3' : 'hover:bg-s2'}`}
              >
                {on && (
                  <m.i
                    layoutId="switcher"
                    className="absolute inset-y-0 left-0 w-[2px] bg-sel"
                    transition={{ duration: T.leave, ease: EASE }}
                    aria-hidden
                  />
                )}
                <span className="grid place-items-center">
                  <NowMark now={rp ? null : t.now} word={false} />
                </span>
                <span className="min-w-0 text-xs leading-tight">
                  <NameWith
                    name={short(t.name)}
                    nameClass={`[overflow-wrap:break-word] ${on ? 'font-medium text-fg' : 'text-fg'}`}
                    mark={
                      wires > 0 && (
                        <i
                          className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-z2 align-middle"
                          title={`${wires} ${wires === 1 ? 'tripwire' : 'tripwires'}`}
                        />
                      )
                    }
                  />
                  {lv && lv !== 'Normal' && (
                    <span className="ml-2 inline-block text-2xs font-medium" style={{ color: levelVar(lv) }}>
                      {levelWord(lv)}
                    </span>
                  )}
                </span>
                <span className="relative h-1 rounded-r1 bg-z0" aria-hidden>
                  {s != null && (
                    <i
                      className="absolute inset-y-0 left-0 rounded-r1 bg-fg2"
                      style={{ width: `${Math.max(2, Math.min(100, s))}%` }}
                    />
                  )}
                  <i className="absolute -inset-y-1 left-1/2 w-px bg-fg3" />
                </span>
                <span className="num text-right text-2xs text-fg2">{s == null ? '–' : wholeScore(s)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="flex h-9 shrink-0 items-center border-t border-line px-3">
        <Keys items={[[['↑', '↓'], 'switch theatre']]} />
      </div>
    </nav>
  )
}

/* ---------------------------------------------------------------- what changed: one day at a time */
/* What changed and the bell are one stream with two tiers (contract.tier): Key (a tripwire or strike wave, a build-up level change,
   a base that differed on two radar passes, a government raising its advice) and All (heat, single passes, advice rewritten,
   ratings). It shows one day: seven bars and two arrows step the day, and the 30-day strip under the map is the same control (a
   day before today replays it). What is new since the last visit carries a dot; one line above the list can show only those. */
export type Kind = 'key' | 'all'
const KIND_WORD: Record<FeedItem['kind'], string> = {
  tell: 'Tripwire',
  base: 'Base',
  fire: 'Heat',
  official: 'Official',
  level: 'Build-up',
}
/* a small glyph per kind, the same marks the timeline and the map use */
const GLYPH: Record<FeedItem['kind'], ReactNode> = {
  tell: <i className="h-2 w-2 rounded-full bg-z2 shadow-[0_0_7px_color-mix(in_srgb,var(--z2)_60%,transparent)]" />,
  base: <i className="h-2 w-2 rotate-45 bg-z3" />,
  fire: <i className="h-[7px] w-[7px] rounded-full border-[1.5px] border-z3" />,
  official: <i className="h-[7px] w-[9px] rounded-r1 border-[1.5px] border-fg2" />,
  level: <i className="h-[9px] w-[9px] rounded-r1 border-[1.5px] border-z2" />,
}
const dayLabel = (d: string, today: string, long = false) => {
  const n = Math.round((Date.parse(today + 'T12:00Z') - Date.parse(d + 'T12:00Z')) / 864e5),
    x = new Date(d + 'T12:00Z')
  const dm = x.toLocaleDateString('en-GB', { day: 'numeric', month: long ? 'long' : 'short', timeZone: 'UTC' })
  const wd = x.toLocaleDateString('en-GB', { weekday: long ? 'long' : 'short', timeZone: 'UTC' })
  return long
    ? `${n === 0 ? 'Today, ' : n === 1 ? 'Yesterday, ' : ''}${wd} ${dm}`
    : `${n === 0 ? 'Today' : n === 1 ? 'Yesterday' : wd}, ${dm}`
}
/* a base that differed on several passes in the window: its newest row stays, the others fold into it as "also on" days */
type Row = { f: FeedItem; also: string[] }
export function foldRows(items: FeedItem[]): Row[] {
  const out: Row[] = [],
    at = new Map<string, Row>()
  for (const f of [...items].sort((a, b) => b.date.localeCompare(a.date))) {
    const k = f.kind === 'base' ? `${f.to?.id}|${f.title}` : ''
    const r = k ? at.get(k) : undefined
    if (r) {
      r.also.push(f.date.slice(0, 10))
      continue
    }
    const row = { f, also: [] }
    out.push(row)
    if (k) at.set(k, row)
  }
  return out
}
/* the 30 days the feed keeps, oldest first; index 29 is today */
const last30 = (brief: Brief) => {
  const end = parseGen(brief.generated).getTime()
  return Array.from({ length: 30 }, (_, i) => utcDay(new Date(end - (29 - i) * 864e5)))
}

/* newOnly: show only what arrived since the last visit (across the days, newest first); keys: ← → step a day */
export function Feed({
  brief,
  day,
  setDay,
  kind,
  setKind,
  go,
  since,
  dismiss,
  newOnly = false,
  setNewOnly,
  block = true,
  keys = true,
  flow = false,
}: {
  brief: Brief
  day: string | null
  setDay: (d: string | null) => void
  kind: Kind
  setKind: (k: Kind) => void
  go: Go
  since?: Since | null
  dismiss?: () => void
  newOnly?: boolean
  setNewOnly?: (b: boolean) => void
  block?: boolean
  keys?: boolean
  flow?: boolean
}) {
  const days = useMemo(() => last30(brief), [brief])
  const today = days[29]
  const shown = day ?? today,
    at = days.indexOf(shown)
  const only = newOnly && !!since
  const rp = useReplay(),
    noHeat = !!day && !!rp?.heatFrom && day < rp.heatFrom
  const pick = (i: number) => {
    const k = Math.max(0, Math.min(29, i))
    setDay(k === 29 ? null : days[k])
  }
  useArrowKeys(
    keys && !only,
    () => pick(at - 1),
    () => pick(at + 1),
  )
  const kinded = useMemo(() => brief.feed.filter(f => kind === 'all' || isKey(f)), [brief.feed, kind])
  const perDay = useMemo(() => {
    const m = new Map<string, number>()
    for (const f of kinded) {
      const d = f.date.slice(0, 10)
      m.set(d, (m.get(d) || 0) + 1)
    }
    return m
  }, [kinded])
  const scope = useMemo(
    () => brief.feed.filter(f => (only ? since!.fresh.has(feedKey(f)) : f.date.slice(0, 10) === shown)),
    [brief.feed, only, since, shown],
  )
  const nKey = scope.filter(isKey).length
  const groups = useMemo(() => {
    const m = new Map<string, Row[]>()
    for (const r of foldRows(scope.filter(f => kind === 'all' || isKey(f)))) {
      const d = r.f.date.slice(0, 10)
      m.set(d, [...(m.get(d) || []), r])
    }
    return [...m]
  }, [scope, kind])
  const name = (id: string) => {
    const t = brief.theatres.find(x => x.id === id)
    return t ? short(t.name) : ''
  }
  /* Key with fewer than four rows: the rest of All follows under "Also changed", so a quiet day does not look empty (audit U4) */
  const keyRows = groups.reduce((a, [, r]) => a + r.length, 0)
  const alsoRows = useMemo(
    () => (kind === 'key' && !only && keyRows < 4 ? foldRows(scope.filter(f => !isKey(f))) : []),
    [kind, only, keyRows, scope],
  )
  const list = (rows: Row[]) => (
    <ul>
      {rows.map(({ f, also }, i) => {
        const isNew = !!since?.fresh.has(feedKey(f))
        return (
          <li key={i} className="border-b border-line last:border-0">
            <button
              onClick={() => go(toRoute(f.to))}
              className="group grid w-full scroll-mt-9 grid-cols-[16px_minmax(0,1fr)] gap-x-3 px-4 py-2 text-left transition-colors duration-hover hover:bg-s2 focus-visible:relative focus-visible:z-raised focus-visible:outline-offset-[-2px]"
            >
              <span className="grid h-[18px] w-4 place-items-center" aria-hidden>
                {GLYPH[f.kind] ?? GLYPH.official}
              </span>
              <span className="min-w-0">
                <span className="block text-xs leading-normal">
                  {isNew && (
                    <i className="mr-2 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-sel align-middle" />
                  )}
                  <span className="sr-only">
                    {isNew ? 'New. ' : ''}
                    {isWave(f) ? 'Strike wave' : (KIND_WORD[f.kind] ?? 'Change')}:{' '}
                  </span>
                  {name(f.theatre) && (
                    <>
                      <b className="font-medium">{name(f.theatre)}</b> ·{' '}
                    </>
                  )}
                  {f.title}
                </span>
                <span className="mt-px block text-2xs leading-normal text-fg3 group-hover:text-fg2">
                  {feedDetail(f.detail).replace(/\.$/, '')}
                  {also.length > 0 && ` · also ${also.map(x => shortDate(x)).join(', ')}`}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
  /* the seven bars: the week that ends today, or the week that ends on the day shown when it is older */
  const end = Math.max(at, 6),
    week = days.slice(end - 6, end + 1)
  const mx = Math.max(1, ...week.map(d => perDay.get(d) || 0))
  return (
    <section aria-label="What changed" id="feed" className={flow ? 'flex flex-col' : 'flex h-full min-h-0 flex-col'}>
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-1 pt-3">
        <h2 className="text-sm font-semibold leading-6 tracking-tight">What changed</h2>
        <Tabs
          variant="seg"
          size="sm"
          label="Show"
          value={kind}
          onChange={setKind}
          tabs={[
            [
              'key',
              <>
                Key <span className="num font-normal">{nKey}</span>
              </>,
            ],
            [
              'all',
              <>
                All <span className="num font-normal">{scope.length}</span>
              </>,
            ],
          ]}
        />
      </div>
      {block && since && dismiss && setNewOnly && (
        <SinceBlock
          since={since}
          dismiss={dismiss}
          newOnly={only}
          setNewOnly={v => {
            setDay(null)
            setNewOnly(v)
          }}
          className="mx-4 mb-1 mt-1"
        />
      )}
      {!only && (
        <>
          {/* the week as a picture (audit U3): the timeline is the one control that picks a day */}
          <div
            role="img"
            aria-label={`The last week: ${week.map(d => `${dayLabel(d, today)} ${perDay.get(d) || 0}`).join(', ')} ${kind === 'key' ? 'key ' : ''}changes`}
            className="grid shrink-0 grid-cols-7 items-end gap-2 px-4 pb-1 pt-2"
          >
            {week.map(d => {
              const i = days.indexOf(d),
                n = perDay.get(d) || 0,
                on = d === shown
              return (
                <span key={d} className="flex flex-col items-center gap-1">
                  <span className={`num text-2xs leading-none ${on ? 'text-fg' : 'text-fg3'}`} aria-hidden>
                    {n}
                  </span>
                  <span className="flex h-7 w-full items-end">
                    <m.i
                      className={`block h-full w-full origin-bottom rounded-r1 ${on ? 'bg-sel' : 'bg-line2'}`}
                      initial={false}
                      animate={{ scaleY: Math.max(3, (n / mx) * 28) / 28 }}
                      transition={{ duration: T.arrive, ease: EASE }}
                    />
                  </span>
                  <span
                    className={`whitespace-nowrap text-2xs leading-none ${on ? 'font-medium text-fg' : 'text-fg3'}`}
                    aria-hidden
                  >
                    {i === 29
                      ? 'Today'
                      : new Date(d + 'T12:00Z').toLocaleDateString('en-GB', {
                          weekday: 'short',
                          day: 'numeric',
                          timeZone: 'UTC',
                        })}
                  </span>
                </span>
              )
            })}
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 pb-2 pt-2">
            <span className="text-xs font-medium text-fg">{dayLabel(shown, today, true)}</span>
          </div>
        </>
      )}
      <div className={flow ? '' : 'scroll-thin min-h-0 flex-1 overflow-y-auto'}>
        {noHeat && kind === 'all' && (
          <p className="mx-4 mb-1 mt-2 text-2xs leading-normal text-fg2">
            Heat is kept from {shortDate(rp!.heatFrom!)} only, so this day shows no heat reports whether or not there
            were any.
          </p>
        )}
        {groups.length === 0 && !alsoRows.length && (
          <p className="mx-4 mb-5 mt-3 text-xs text-fg3">
            {only
              ? `Nothing ${kind === 'key' ? 'key ' : ''}new since your last visit.`
              : `Nothing ${kind === 'key' ? 'key ' : ''}on this day.`}
            {kind === 'key' && scope.length > 0 && (
              <>
                {' '}
                <button onClick={() => setKind('all')} className="lnk">
                  Show all {scope.length}
                </button>
              </>
            )}
          </p>
        )}
        {groups.map(([d, rows]) => (
          <div key={d} role="group" aria-label={dayLabel(d, today)}>
            {only && (
              <div className="sticky top-0 z-raised bg-s1 px-4 pb-1 pt-2 text-2xs font-medium text-fg3">
                {dayLabel(d, today)}
              </div>
            )}
            {list(rows)}
          </div>
        ))}
        {alsoRows.length > 0 && (
          <div role="group" aria-labelledby="feed-also">
            <h3 id="feed-also" className="border-t border-line px-4 pb-1 pt-2 text-2xs font-medium text-fg3">
              Also changed
            </h3>
            {list(alsoRows)}
          </div>
        )}
      </div>
      <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-t border-line px-4 text-2xs text-fg3">
        <span>
          {only ? (
            'New since your last visit'
          ) : day ? (
            <button onClick={() => setDay(null)} className="tap lnk text-fg2">
              Today
            </button>
          ) : (
            'Last 30 days kept'
          )}
        </span>
        {!only && <Keys items={[[['←', '→'], 'step a day']]} />}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- since you last looked (since.ts keeps the snapshot) */
/* One line: how many key and other items are new since the last visit, a switch to show only those, and a dismiss. */
export function SinceBlock({
  since,
  dismiss,
  newOnly,
  setNewOnly,
  className = 'mx-4 mb-2',
}: {
  since: Since
  dismiss: () => void
  newOnly: boolean
  setNewOnly: (b: boolean) => void
  className?: string
}) {
  const { prefs } = usePrefs()
  const when = `${since.at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: prefs.tz === 'utc' ? 'UTC' : undefined })}, ${fmtTime(since.at, prefs.tz)}`
  const n = since.fresh.size,
    k = since.key
  return (
    <section
      aria-label="Since you last looked"
      className={`${className} flex shrink-0 items-center gap-2 rounded-r2 border border-line bg-s2 py-1 pl-3 pr-1`}
    >
      <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-sel" aria-hidden />
      <p className="min-w-0 flex-1 text-2xs leading-snug text-fg2">
        <span className="text-fg">{n ? `${n} new` : 'Nothing new'}</span>
        {n ? `, ${k} key,` : ''} since {when}
      </p>
      {n > 0 && (
        <button
          onClick={() => setNewOnly(!newOnly)}
          aria-pressed={newOnly}
          className={`tap h-7 shrink-0 rounded-r1 px-2 text-2xs transition-colors duration-hover ${newOnly ? 'bg-sel font-medium text-selink' : 'text-fg2 hover:bg-s3 hover:text-fg'}`}
        >
          {newOnly ? 'Showing new' : 'Show new'}
        </button>
      )}
      <button
        onClick={dismiss}
        aria-label="Dismiss since you last looked"
        className="tap grid h-7 w-7 shrink-0 place-items-center rounded-r1 text-fg3 hover:bg-s3 hover:text-fg"
      >
        <X size={14} />
      </button>
    </section>
  )
}

/* ---------------------------------------------------------------- the 30-day timeline */
const LANES: [Exclude<FeedItem['kind'], 'level'>, string, string][] = [
  ['tell', 'Tripwires', 'var(--z2)'],
  ['base', 'Bases', 'var(--z3)'],
  ['fire', 'Heat', 'color-mix(in srgb, var(--z3) 55%, var(--z0))'],
  ['official', 'Official', 'var(--fg2)'],
]
const WORD_OF: Record<string, [string, string]> = {
  tell: ['tripwire', 'tripwires'],
  base: ['base change', 'base changes'],
  fire: ['heat report', 'heat reports'],
  official: ['official step', 'official steps'],
}
export const TIME_H = 150 // px the timeline takes at the foot of the map, with its margin

/* The timeline is also the replay: picking a day (a click or tap, a drag across the days, or the arrow keys) shows that day on the
   board, the dispatch, the tripwires and the feed (replay.tsx). Today is live. "Today" or Escape returns to it. The play
   button replays the month a day at a time, and the board re-ranks in place as it goes. th: count one theatre's changes only (a
   theatre or base is open). inline: drawn in the flow of a column (the phone) instead of over the foot of the map. */
export function Timeline({
  brief,
  day,
  setDay,
  inline = false,
  th = null,
}: {
  brief: Brief
  day: string | null
  setDay: (d: string | null) => void
  inline?: boolean
  th?: string | null
}) {
  const end = parseGen(brief.generated).getTime()
  const days = useMemo(() => Array.from({ length: 30 }, (_, i) => utcDay(new Date(end - (29 - i) * 864e5))), [end])
  const feed = useMemo(() => (th ? brief.feed.filter(f => f.theatre === th) : brief.feed), [brief.feed, th])
  const { counts, waves } = useMemo(() => {
    const c = Object.fromEntries(LANES.map(([k]) => [k, days.map(() => 0)])) as Record<FeedItem['kind'], number[]>,
      w = days.map(() => 0)
    for (const f of feed) {
      const i = days.indexOf(f.date.slice(0, 10))
      if (i >= 0 && c[f.kind]) {
        c[f.kind][i] += 1
        if (isWave(f)) w[i] += 1
      }
    }
    return { counts: c, waves: w }
  }, [feed, days])
  /* heat before heatFrom and tripwire days the record did not keep are not zeros: their cells are left open and say so */
  const heatFrom = brief.replay?.heatFrom ?? null
  const litKept = useMemo(() => new Set(brief.theatres.flatMap(t => (t.wires || []).map(x => x[0]))), [brief.theatres])
  const noHeat = (i: number) => !!heatFrom && days[i] < heatFrom
  const at = day ? days.indexOf(day) : 29
  const strip = useRef<HTMLDivElement>(null),
    drag = useRef<{ x: number; y: number; on: boolean } | null>(null)
  /* index 29 is today: live, so it clears the replay */
  const pick = (k: number, focus = false) => {
    const i = Math.max(0, Math.min(29, k))
    setDay(i === 29 ? null : days[i])
    if (focus) strip.current?.focus()
  }
  /* play: a day every 700 ms from the first day kept, ending on today (live); any pick stops it */
  const [playing, setPlaying] = useState(false)
  const atRef = useRef(at)
  atRef.current = at
  useEffect(() => {
    if (!playing) return
    if (atRef.current >= 29) pick(0)
    const id = setInterval(() => {
      const n = atRef.current + 1
      if (n >= 29) {
        pick(29)
        setPlaying(false)
      } else pick(n)
    }, 700)
    return () => clearInterval(id)
  }, [playing])
  const key = (e: KeyboardEvent) => {
    const to =
      e.key === 'ArrowLeft'
        ? at - 1
        : e.key === 'ArrowRight'
          ? at + 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? 29
              : null
    if (to == null) return
    e.preventDefault()
    setPlaying(false)
    pick(to, true)
  }
  const fromX = (x: number) => {
    const r = strip.current!.getBoundingClientRect()
    return Math.floor(((x - r.left) / r.width) * 30)
  }
  const say = (i: number) => {
    const n = (k: FeedItem['kind']) => (k === 'tell' ? counts.tell[i] - waves[i] : counts[k][i])
    const parts = LANES.map(([k]) =>
      n(k) ? `${n(k)} ${WORD_OF[k][n(k) === 1 ? 0 : 1]} ${k === 'tell' ? 'fired' : ''}`.trim() : '',
    ).filter(Boolean)
    if (waves[i]) parts.splice(1, 0, `${waves[i]} ${waves[i] === 1 ? 'strike wave began' : 'strike waves began'}`)
    const gaps = [
      noHeat(i) ? 'heat not kept that far back' : '',
      i < 29 && litKept.size && !litKept.has(days[i]) ? 'lit tripwires not kept' : '',
    ].filter(Boolean)
    return `${i === 29 ? 'Today, live, ' : ''}${shortDate(days[i])}: ${parts.length ? parts.join(', ') : 'nothing logged'}${gaps.length ? `; ${gaps.join(', ')}` : ''}`
  }
  const thName = th ? short(brief.theatres.find(t => t.id === th)?.name || '') : ''
  /* the strip's counts as a table, newest day first (04-charts 4): a strike wave is its own column only when one began */
  const anyWave = waves.some(Boolean)
  const table = (
    <ChartTable
      label={`Last 30 days, ${th ? thName : 'all theatres'}`}
      head={['Day', 'Tripwires', ...(anyWave ? ['Strike waves'] : []), 'Bases', 'Heat', 'Official']}
      rows={days
        .map((d, i): [string, ...(number | null)[]] => [
          i === 29 ? `Today, ${shortDate(d)}` : shortDate(d),
          counts.tell[i] - waves[i],
          ...(anyWave ? [waves[i]] : []),
          counts.base[i],
          noHeat(i) ? null : counts.fire[i],
          counts.official[i],
        ])
        .reverse()}
      note={heatFrom ? `Heat is kept from ${shortDate(heatFrom)}.` : undefined}
      phone={inline}
      flat
    />
  )
  const step =
    'tap grid h-7 min-w-7 place-items-center rounded-r1 border border-edge text-fg2 hover:border-fg3 hover:text-fg'
  return (
    <div
      data-tour="timeline"
      className={
        inline
          ? '@container rounded-r3 border border-line bg-s2 px-3 pb-2 pt-2'
          : '@container absolute inset-x-3.5 bottom-3.5 z-raised rounded-r3 border border-line bg-[color-mix(in_oklab,var(--bg)_88%,transparent)] px-4 pb-2 pt-2 backdrop-blur-[12px]'
      }
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-3">
          <button
            onClick={() => setPlaying(p => !p)}
            aria-pressed={playing}
            aria-label={playing ? 'Stop the replay of the month' : 'Replay the month, a day at a time'}
            title={playing ? 'Stop' : 'Replay the month'}
            className={`tap grid shrink-0 place-items-center rounded-full bg-sel text-selink ${inline ? 'h-9 w-9' : 'h-7 w-7'}`}
          >
            {playing ? (
              <Pause size={12} fill="currentColor" aria-hidden />
            ) : (
              <Play size={12} fill="currentColor" className="translate-x-px" aria-hidden />
            )}
          </button>
          {/* on a narrow strip the dates under it say "30 days", so the title keeps only what it covers and no name is cut */}
          <span className="eyebrow min-w-0 truncate">
            {day ? (
              <>
                Replaying<span className="@max-[479px]:hidden"> {shortDate(day)}</span>
              </>
            ) : (
              <>
                <span className="@max-[479px]:hidden">Last 30 days, </span>
                {th ? thName : 'all theatres'}
              </>
            )}
          </span>
        </span>
        {/* the arrows keep their place under the pointer (click-through audit): Today appears to the left of the day, and the day's
            chip holds one width whether it reads "Today, 11 Dec" or "10 Dec" */}
        <span className="flex shrink-0 items-center gap-2 text-2xs text-fg3">
          {day && (
            <button
              onClick={() => {
                setPlaying(false)
                setDay(null)
              }}
              aria-label="Today: back to the live day"
              className="tap min-h-7 rounded-r1 border border-sel bg-sel px-2 font-medium text-selink"
            >
              Today
            </button>
          )}
          <span
            className={`num inline-flex h-7 min-w-[104px] items-center justify-center rounded-full border px-3 text-2xs ${day ? 'border-line text-fg2' : 'border-line2 text-fg'}`}
          >
            {day ? shortDate(day) : `Today, ${shortDate(days[29])}`}
          </span>
          <button
            onClick={() => {
              setPlaying(false)
              pick(at - 1, false)
            }}
            disabled={at === 0}
            aria-label="One day earlier"
            className={step}
          >
            <ChevronLeft size={13} aria-hidden />
          </button>
          <button
            onClick={() => {
              setPlaying(false)
              pick(at + 1, false)
            }}
            disabled={at === 29}
            aria-label="One day later"
            className={step}
          >
            <ChevronRight size={13} aria-hidden />
          </button>
        </span>
      </div>
      <div className="flex gap-0">
        <div className="flex w-[62px] shrink-0 flex-col gap-1 text-2xs leading-none text-fg3" aria-hidden>
          {LANES.map(([k, label]) => (
            <span key={k} className="h-[11px]">
              {label}
            </span>
          ))}
        </div>
        {/* one control (audit U3, U7): the strip is a single slider over the 30 days, the whole strip its hit area; the days in it are
            a picture, not 30 small buttons */}
        <div
          ref={strip}
          role="slider"
          tabIndex={0}
          aria-label="Day to show, last 30 days"
          aria-valuemin={1}
          aria-valuemax={30}
          aria-valuenow={at + 1}
          aria-valuetext={say(at)}
          onKeyDown={key}
          /* a day is picked on a tap (lifted within 8 px of where it went down) or once a drag is clearly sideways; a swipe that
             starts here going up or down scrolls and picks nothing */
          onPointerDown={e => {
            if (e.button) return
            setPlaying(false)
            drag.current = { x: e.clientX, y: e.clientY, on: false }
          }}
          onPointerMove={e => {
            const g = drag.current
            if (!g) return
            const dx = Math.abs(e.clientX - g.x),
              dy = Math.abs(e.clientY - g.y)
            if (!g.on) {
              if (dy > 8 && dy >= dx) {
                drag.current = null
                return
              }
              if (dx > 8 && dx > dy * 1.5) {
                g.on = true
                ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
              } else return
            }
            const k = fromX(e.clientX)
            if (k >= 0 && k < 30 && k !== at) pick(k)
          }}
          onPointerUp={e => {
            const g = drag.current
            drag.current = null
            if (!g || g.on || Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8) return
            const k = fromX(e.clientX)
            if (k >= 0 && k < 30) pick(k, true)
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
          className="grid min-w-0 flex-1 cursor-pointer touch-pan-y gap-0.5 rounded-r1 py-1 outline-offset-2"
          style={{ gridTemplateColumns: 'repeat(30, minmax(0, 1fr))' }}
        >
          {/* a hovered day gets a hairline outline; its cells keep their size, so nothing in the strip moves under the pointer */}
          {days.map((d, i) => {
            const on = i === at,
              today = i === 29
            return (
              <div
                key={d}
                aria-hidden
                title={say(i)}
                data-today={today || undefined}
                className={`group flex flex-col gap-1 rounded-r1 outline-offset-1 ${on ? 'outline outline-1 outline-sel' : 'hover:outline hover:outline-1 hover:outline-fg3'} ${day && i > at ? 'opacity-40' : ''}`}
              >
                {LANES.map(([k, , tone]) => {
                  const n = counts[k][i],
                    mx = Math.max(1, ...counts[k]),
                    open = k === 'fire' && noHeat(i)
                  return (
                    <i
                      key={k}
                      className={`h-[11px] w-full rounded-r1 ${open ? 'border border-dashed border-line2' : ''}`}
                      style={{
                        background: open ? 'transparent' : n ? tone : 'var(--z0)',
                        opacity: !n ? 1 : n / mx > 0.6 ? 1 : n / mx > 0.25 ? 0.7 : 0.45,
                      }}
                    />
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
      {/* under the lane names, the strip's values as a table; the dates beside it */}
      <div className="mt-0.5 flex items-center">
        <span className="flex w-16 shrink-0">{table}</span>
        <div
          className="grid min-w-0 flex-1 gap-0.5 font-mono text-2xs leading-none text-fg3"
          style={{ gridTemplateColumns: 'repeat(30, minmax(0, 1fr))' }}
          aria-hidden
        >
          {days.map((d, i) => (
            <span
              key={d}
              className={`whitespace-nowrap ${i === 29 ? 'text-right font-medium text-fg2' : ''}`}
              style={i === 29 ? { direction: 'rtl' } : undefined}
            >
              {i === 29 ? 'today' : i % (inline ? 10 : 7) === 0 && i < 25 ? shortDate(d) : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
