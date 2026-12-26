/* Today, World's right panel with no place open: four counts, the theatre furthest above its usual, and what changed, one row to an event
   (docs/DESIGN.md, "The right panel"). On a phone it is the second part of World. A past day picked on the timeline shows that day's
   counts and its list. */
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useIsPresent } from 'motion/react'
import { MonitorPlay } from 'lucide-react'
import {
  boardTheatres,
  isKey,
  short,
  shortDate,
  useTheatre,
  type Brief,
  type BriefTheatre,
  type LiveMap,
  type Route,
} from '../data/data'
import { byDay, eventRows, last30, perDay, week } from '../data/events'
import { byStatus, stateOf, timesUsual } from '../data/list'
import { feedKey, type Since } from '../app/since'
import { useReplay, type Replay } from '../app/replay'
import { Lnk, Tabs } from '../components/ui'
import { EventDays } from '../components/eventlist'
import { ICON } from '../components/panelbar'
import { MonthsChart, usualMonth } from '../components/months'
import { Card, PageHead } from '../place/page'
import { warnColour } from '../place/warning'
import { litUsual, SinceBlock, type Kind } from './watch'
import { LiveCard } from './livecard'

type Go = (r: Route) => void
const fullDay = (d: string) =>
  new Date(d + 'T12:00Z')
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .replace(',', '')

export function Today({
  brief,
  live,
  day,
  setDay,
  kind,
  setKind,
  go,
  since,
  dismiss,
  newOnly,
  setNewOnly,
  flow = false,
  timeline,
}: {
  brief: Brief
  /* for the sites' pictures; the list does not wait for it */
  live?: LiveMap
  day: string | null
  setDay: (d: string | null) => void
  kind: Kind
  setKind: (k: Kind) => void
  go: Go
  since?: Since | null
  dismiss: () => void
  newOnly: boolean
  setNewOnly: (b: boolean) => void
  /* in the phone's one column, with no head and no scroll of its own */
  flow?: boolean
  /* on a phone the last 30 days stand here, and not under the globe */
  timeline?: ReactNode
}) {
  const days = useMemo(() => last30(brief), [brief]),
    today = days[29],
    shown = day ?? today,
    at = days.indexOf(shown),
    only = newOnly && !!since
  const rp = useReplay(),
    present = useIsPresent()
  const parts = (
    <div data-cards className={`grid grid-cols-[minmax(0,1fr)] gap-3 ${flow ? 'px-3 pb-6 pt-3' : 'px-5 pb-8 pt-3'}`}>
      {/* what is live has no past day */}
      {!day && <LiveCard brief={brief} />}
      <Tiles brief={brief} days={days} at={at} rp={rp} go={go} />
      {timeline}
      {!day && <Highest brief={brief} go={go} />}
      {since && since.fresh.size > 0 && (
        <SinceBlock
          since={since}
          dismiss={dismiss}
          newOnly={only}
          setNewOnly={v => {
            setDay(null)
            setNewOnly(v)
          }}
          className=""
        />
      )}
      <Changes
        brief={brief}
        live={live}
        days={days}
        day={day}
        kind={kind}
        setKind={setKind}
        since={since}
        only={only}
        go={go}
      />
    </div>
  )
  if (flow)
    return (
      <section aria-label="Today" id="feed" data-today={day ?? 'now'} className="@container">
        {parts}
      </section>
    )
  return (
    <section aria-label="Today" id="feed" data-today={day ?? 'now'} className="flex h-full min-h-0 flex-col">
      <PageHead
        go={go}
        aside={
          <button
            type="button"
            onClick={() => go({ v: 'wall' })}
            aria-label="Wall view"
            title="Wall view: World on one full screen, for a wall or a second monitor"
            className={ICON}
          >
            <MonitorPlay size={16} strokeWidth={1.6} aria-hidden />
          </button>
        }
      >
        <h2 className="min-w-0 flex-1 truncate px-3 text-sm font-medium tracking-tight">
          {day ? fullDay(day) : `Today, ${fullDay(today)}`}
        </h2>
      </PageHead>
      <div
        data-keep-scroll={present || undefined}
        className="@container scroll-thin relative min-h-0 flex-1 overflow-y-auto"
      >
        {parts}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- the four counts */
type Tile = {
  id: string
  /* null: not kept for that day */
  n: number | null
  words: string
  /* more of it: what is counted and from when, for a pointer and a screen reader */
  note: string
  bars?: number[]
  color: string
  to?: Route
}
const INK = 'var(--fg)',
  SITE = 'var(--z3)',
  WIRE = 'var(--z2)'
function tilesOf(brief: Brief, days: string[], at: number, rp: Replay | null): Tile[] {
  const attack = perDay(brief.feed, 'attack', days),
    base = perDay(brief.feed, 'base', days),
    tell = perDay(brief.feed, 'tell', days)
  const ships: Tile = {
    id: 'ships',
    n: week(attack, at),
    words: `${week(attack, at) === 1 ? 'ship' : 'ships'} attacked in 7 days`,
    note: 'Attacks on ships reported to UKMTO, the UK Navy\u2019s shipping office. Opens the reports.',
    bars: attack,
    color: INK,
    to: { v: 'list', list: 'ships' },
  }
  if (rp) {
    const d = shortDate(rp.day),
      lit = Object.values(rp.theatres).filter(x => x.wires?.length),
      n = lit.reduce((a, x) => a + x.wires!.length, 0),
      changed = week(base, at),
      heat = perDay(brief.feed, 'fire', days)
    /* heat is kept from heatFrom only: a day before it has no count */
    const old = !!rp.heatFrom && rp.day < rp.heatFrom
    return [
      { ...ships, to: undefined, note: `Attacks on ships in the week to ${d}` },
      {
        id: 'sites',
        n: changed,
        words: `${changed === 1 ? 'site' : 'sites'} changed in 7 days`,
        note: `On radar, in the week to ${d}`,
        bars: base,
        color: SITE,
      },
      rp.wiresKept
        ? {
            id: 'wires',
            n,
            words: `${n === 1 ? 'tripwire' : 'tripwires'} on in ${lit.length} ${lit.length === 1 ? 'theatre' : 'theatres'}`,
            note: `At the run of ${d}`,
            bars: tell,
            color: WIRE,
          }
        : {
            id: 'wires',
            n: null,
            words: 'tripwires, not kept',
            note: `Which were on that day was not kept`,
            bars: tell,
            color: WIRE,
          },
      {
        id: 'heat',
        n: old ? null : heat[at],
        words: old ? 'places with heat, not kept' : `${heat[at] === 1 ? 'place' : 'places'} with unusual heat`,
        note: old ? `Heat is kept from ${shortDate(rp.heatFrom!)}` : `On ${d}`,
        bars: heat,
        color: SITE,
      },
    ]
  }
  const c = brief.counts,
    usual = litUsual(brief),
    where = boardTheatres(brief).filter(t => t.tellsOn > 0).length
  return [
    ships,
    {
      id: 'sites',
      n: c.bases,
      words: c.bases === 1 ? 'site looks different' : 'sites look different',
      note: `Changed on radar this week${c.basesWatched ? `, of ${c.basesWatched} watched` : ''}. Opens the list.`,
      bars: base,
      color: SITE,
      to: { v: 'list', list: 'sites' },
    },
    {
      id: 'wires',
      n: c.tells,
      words: `${c.tells === 1 ? 'tripwire' : 'tripwires'} on in ${where} ${where === 1 ? 'theatre' : 'theatres'}`,
      note: `Fired this week${usual ? `, ${c.tells > usual.high ? 'above' : 'against'} a usual ${usual.median} (${usual.low} to ${usual.high})` : ''}. Opens the list.`,
      bars: tell,
      color: WIRE,
      to: { v: 'list', list: 'tripwires' },
    },
    {
      id: 'signals',
      n: c.strong,
      words: `${c.strong === 1 ? 'signal' : 'signals'} far from usual`,
      note: `Far outside their usual range today${brief.health?.statuses?.ok ? `, of ${brief.health.statuses.ok} scored` : ''}. Opens the list.`,
      color: INK,
      to: { v: 'list', list: 'signals' },
    },
  ]
}
export function Tiles({
  brief,
  days,
  at,
  rp,
  go,
}: {
  brief: Brief
  days: string[]
  at: number
  rp: Replay | null
  go: Go
}) {
  const tiles = useMemo(() => tilesOf(brief, days, at, rp), [brief, days, at, rp])
  const box = 'grid h-full grid-rows-[auto_auto_1fr] gap-1 rounded-r3 border border-line bg-s2 px-3 py-3'
  return (
    <ul aria-label={rp ? 'That day' : 'This week'} className="grid grid-cols-2 gap-2">
      {tiles.map(t => {
        const body = (
          <>
            <b data-count={t.n ?? ''} className="num text-xl font-medium leading-none tracking-tight text-fg">
              {t.n == null ? '–' : t.n.toLocaleString('en-US')}
            </b>
            <span className="text-2xs leading-snug text-fg2">
              {t.words}
              <span className="sr-only">. {t.note}</span>
            </span>
            <span aria-hidden className="flex min-h-7 items-end pt-1">
              {t.bars ? <DayBars v={t.bars} at={at} color={t.color} /> : <KindBar kinds={brief.counts.strongKinds} />}
            </span>
          </>
        )
        return (
          <li key={t.id} data-tile={t.id}>
            {t.to ? (
              <Lnk to={t.to} go={go} className={`${box} transition-colors duration-hover hover:border-fg3 hover:bg-s3`}>
                {body}
              </Lnk>
            ) : (
              <div className={box} title={t.note}>
                {body}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
/* a bar a day for 30 days; the seven days the figure counts stand out */
function DayBars({ v, at, color }: { v: number[]; at: number; color: string }) {
  const most = Math.max(1, ...v)
  return (
    <span className="flex h-7 w-full items-end gap-px">
      {v.map((n, i) => (
        <i
          key={i}
          className={`min-w-0 flex-1 rounded-t-r1 ${i > at - 7 && i <= at ? '' : 'opacity-40'}`}
          style={{ height: n ? `${Math.max(12, (100 * n) / most)}%` : 1, background: n ? color : 'var(--edge)' }}
        />
      ))}
    </span>
  )
}
/* the signals far from usual by kind, the most first: one bar in parts, and the two largest in words, as tall as a month of days */
const SHADE = ['opacity-100', 'opacity-60', 'opacity-40', 'opacity-25']
function KindBar({ kinds }: { kinds?: Brief['counts']['strongKinds'] }) {
  const rows = Object.entries(kinds ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
  return (
    <span className="grid w-full gap-1">
      <span className="flex h-2 w-full gap-0.5">
        {rows.map(([k, n], i) => (
          <i key={k} className={`min-w-0.5 rounded-r1 bg-fg ${SHADE[Math.min(i, 3)]}`} style={{ flexGrow: n }} />
        ))}
      </span>
      <span className="num truncate text-2xs leading-tight text-fg3">
        {rows
          .slice(0, 2)
          .map(([k, n]) => `${n} ${k.toLowerCase()}`)
          .join(', ')}
      </span>
    </span>
  )
}

/* ---------------------------------------------------------------- the one that stands out most */
/* the theatre furthest above its usual among those flaring up; with none, the highest warning; with neither, nothing */
function Highest({ brief, go }: { brief: Brief; go: Go }) {
  const t = useMemo(() => [...boardTheatres(brief)].sort(byStatus)[0], [brief])
  const s = t && stateOf(t),
    hot = s === 'flaring' || s === 'warning'
  /* its own file has 25 months; the board's 18 stand in where it cannot be read */
  const q = useTheatre(hot ? t.id : ''),
    months = q.data?.months ?? (q.isError ? t?.months : undefined),
    to = q.data?.monthsTo ?? brief.monthsTo
  if (!t?.warning || !hot) return null
  const w = t.warning
  return (
    <Card id="highest" tint={warnColour(s)}>
      <p className="eyebrow">{s === 'flaring' ? 'Furthest above usual' : 'The highest warning'}</p>
      <h3 className="mt-1 font-serif text-lg font-normal leading-snug text-fg [text-wrap:balance]">
        <Lnk to={{ v: 'theatre', id: t.id }} go={go} className="lnk">
          {short(t.name)}
        </Lnk>{' '}
        {s === 'flaring' ? jumped(t) : `has a ${Math.round(100 * w.p)}% chance of a flare-up within four weeks.`}
      </h3>
      {!!months?.length && to && (
        <div className="mt-2">
          <MonthsChart months={months} to={to} usual={usualMonth(w.usual4)} name={t.name} color={warnColour(s)} />
        </div>
      )}
      {q.isPending && <div aria-hidden className="mt-2 h-[126px]" />}
    </Card>
  )
}
const n0 = (v: number) => v.toLocaleString('en-US')
function jumped(t: BriefTheatre): ReactNode {
  const w = t.warning!,
    r = timesUsual(w),
    saw = `saw ${n0(w.last4 ?? 0)} attacks in four weeks`
  return r == null || !w.usual4
    ? `${saw}, where there are usually none.`
    : `${saw}, ${r >= 9.95 ? Math.round(r) : r.toFixed(1)} times its usual ${n0(w.usual4)}.`
}

/* ---------------------------------------------------------------- what changed */
/* The last seven days, the newest first, with the rest of the month behind a button; a past day alone; or, from the bell and the line above,
   only what came since the last visit. Key: what matters most, by the rule the bell has (contract.tier). */
function Changes({
  brief,
  live,
  days,
  day,
  kind,
  setKind,
  since,
  only,
  go,
}: {
  brief: Brief
  live?: LiveMap
  days: string[]
  day: string | null
  kind: Kind
  setKind: (k: Kind) => void
  since?: Since | null
  only: boolean
  go: Go
}) {
  const [month, setMonth] = useState(false)
  const head = useRef<HTMLHeadingElement>(null)
  const today = days[29],
    from = month ? days[0] : days[23]
  const all = useMemo(() => eventRows(brief.feed), [brief.feed])
  const near = useMemo(
    () =>
      all.filter(r =>
        only ? r.items.some(f => since!.fresh.has(feedKey(f))) : day ? r.day === day : r.day >= from && r.day <= today,
      ),
    [all, only, since, day, from, today],
  )
  const rows = kind === 'all' ? near : near.filter(r => r.key)
  const list = byDay(rows, day ?? today).filter(([, xs], i) => xs.length || (i === 0 && !only))
  const heatFrom = brief.replay?.heatFrom,
    noHeat = kind === 'all' && !only && !!heatFrom && (day ?? from) < heatFrom && (month || !!day)
  const name = (id: string) => {
    const t = boardTheatres(brief).find(x => x.id === id)
    return t ? short(t.name) : ''
  }
  const rest = useMemo(
    () => all.filter(r => r.day < days[23] && (kind === 'all' || r.items.some(isKey))).length,
    [all, days, kind],
  )
  return (
    <section data-changed aria-labelledby="changed-head" className="pt-2">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="changed-head" ref={head} tabIndex={-1} className="min-w-0 text-sm font-medium leading-6 outline-none">
          {only ? 'New since your last visit' : 'What changed'}
        </h2>
        <Tabs
          variant="seg"
          size="sm"
          label="Show"
          value={kind}
          onChange={setKind}
          tabs={[
            ['key', 'Key'],
            ['all', 'All'],
          ]}
        />
      </div>
      <EventDays
        days={list}
        today={today}
        none={day ? (kind === 'key' ? 'nothing of note' : 'nothing kept') : 'nothing of note yet'}
        brief={brief}
        live={live}
        name={name}
        fresh={since?.fresh}
        go={go}
      />
      {only && !rows.length && (
        <p className="text-xs text-fg2">Nothing {kind === 'key' ? 'key ' : ''}new since your last visit.</p>
      )}
      {noHeat && (
        <p className="mt-3 text-2xs leading-normal text-fg3">
          Heat is kept from {shortDate(heatFrom!)} only, so no heat is listed before it, whether or not there was any.
        </p>
      )}
      {!day && !only && (rest > 0 || month) && (
        <button
          type="button"
          data-month={month || undefined}
          aria-expanded={month}
          onClick={() => {
            if (month) head.current?.scrollIntoView({ block: 'nearest' })
            setMonth(!month)
          }}
          className="tap mt-3 flex min-h-6 items-center text-xs text-fg2 underline decoration-line2 underline-offset-4 transition-colors duration-hover hover:text-fg pointer-coarse:min-h-11"
        >
          {month ? 'Show the last seven days' : `Show the whole month, ${rest} more`}
        </button>
      )}
    </section>
  )
}
