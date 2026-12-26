/* World's lists in the right panel, each behind one of Today's four counts, behind a ring with a number on the globe, or behind the data
   health in the top bar (docs/DESIGN.md, "The right panel"): the tripwires, the sites that look different, the signals far from their own
   usual, the reports from ships, and how the sources did. Each has an address of its own, and ↑ and ↓ on what is opened from one step
   through it (app/walk.ts). */
import { useMemo, type ReactNode } from 'react'
import {
  baseState,
  boardTheatres,
  GROUPS,
  parseGen,
  short,
  shortDate,
  useRecord,
  useShips,
  useSignals,
  useTheatre,
  wireName,
  type Brief,
  type Group,
  type LiveMap,
  type MapBase,
  type Route,
  type Tell,
} from '../data/data'
import { NAME } from '../data/brand'
import { KM_PER_MILE, marksOf, milesBetween, type Mark } from '../data/marks'
import { capital, isStrong, plural, where } from '../data/signalwords'
import type { ListName } from '../app/address'
import { ageWords, lateAfter, StatusBar, StatusRows, useAge } from '../app/health'
import { LiveFeeds } from '../pages/livecard'
import { useParam } from '../app/param'
import { LIST_TITLE } from '../app/routes'
import { fmtTime, usePrefs } from '../app/settings'
import { useSetWalk } from '../app/walk'
import { Explain, fmtAsOf, Lnk } from '../components/ui'
import { Troubles } from '../components/trouble'
import { WeekBars } from '../components/weeks'
import { baseMark, KIND, SitePic, sitesInOrder } from '../pages/ground'
import { litUsual } from '../pages/watch'
import { FarLine } from './farrow'
import { MarkRows, reach } from './markrows'
import { Card, CardNote, Fold, PlacePage, useHeadFocus } from './page'
import { degrees } from './rows'
import { Lamp } from './wires'

type Go = (r: Route, replace?: boolean) => void
type ListRoute = Extract<Route, { v: 'list' }>
type Props = {
  at: ListRoute
  brief: Brief
  live?: LiveMap
  /* the page it stands on, by name, where Back leads when it was opened by a link */
  under: { name: string; to: Route }
  go: Go
  phone?: boolean
}

export function ListPage(p: Props) {
  switch (p.at.list) {
    case 'tripwires':
      return <Tripwires {...p} />
    case 'sites':
      return <Sites {...p} />
    case 'signals':
      return <Far {...p} />
    case 'ships':
      return <Ships {...p} />
    case 'health':
      return <DataHealth {...p} />
  }
}

/* the frame they share: the file a list waits for, where it has one */
type Waits = { isError: boolean; data?: unknown; error: unknown; refetch: () => unknown }
function Page({
  at,
  brief,
  under,
  go,
  phone = false,
  name = LIST_TITLE[at.list],
  sub,
  file,
  children,
}: Props & { name?: string; sub?: ReactNode; file?: Waits; children: ReactNode }) {
  const focus = useHeadFocus(`list/${at.list}`)
  return (
    <PlacePage
      data={`list-${at.list satisfies ListName}`}
      name={name}
      eyebrow={`World, ${shortDate(brief.generated.slice(0, 10))}`}
      sub={sub}
      section="now"
      onSection={() => {}}
      back={under.to}
      trail={under.to.v === 'brief' ? undefined : [under.name, under.to]}
      go={go}
      phone={phone}
      state={!file || file.data ? 'ready' : file.isError ? 'failed' : 'loading'}
      error={file?.error}
      retry={() => file?.refetch()}
      headRef={el => {
        focus.current = el
      }}
    >
      {children}
    </PlacePage>
  )
}

/* ---------------------------------------------------------------- tripwires */
/* how often an event followed when it fired before; one with no record yet comes after those that have one */
const right = (w: Tell) => (w.record?.episodes ? (w.record.hits ?? 0) / w.record.episodes : -1)
/* what it watches, without the notes on how it was tested */
const watches = (w: Tell) => w.says.split(/(?<=\.) /)[0]
/* the tripwires lit somewhere now, a card for each with the theatres it is lit in, and the day it last fired there, as the theatre's own
   page says it */
function wiresOn(brief: Brief, tells: Tell[]) {
  const fired = (t: string, w: Tell) =>
    brief.feed
      .filter(f => f.kind === 'tell' && f.theatre === t && f.title === w.name)
      .map(f => f.date.slice(0, 10))
      .sort()
      .pop()
  return tells
    .map(w => ({
      w,
      at: boardTheatres(brief)
        .filter(t => t.tellsLit?.includes(w.id))
        .map(t => ({ id: t.id, name: short(t.name), day: fired(t.id, w) }))
        .sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '')),
    }))
    .sort((a, b) => right(b.w) - right(a.w))
}
function Tripwires(p: Props) {
  const { brief, go } = p
  /* every theatre's file names the same tests with the same record, summed over all of them */
  const q = useTheatre(brief.theatres[0].id)
  const all = useMemo(() => wiresOn(brief, q.data?.tells ?? []), [brief, q.data])
  const on = all.filter(x => x.at.length),
    quiet = all.filter(x => !x.at.length),
    n = on.reduce((a, x) => a + x.at.length, 0),
    theatres = new Set(on.flatMap(x => x.at.map(t => t.id))).size,
    usual = litUsual(brief)
  return (
    <Page
      {...p}
      file={q}
      sub={`${n} ${n === 1 ? 'is' : 'are'} on in ${plural(theatres, 'theatre', 'theatres')}${usual ? `. On a usual day ${usual.low === usual.high ? usual.low : `${usual.low} to ${usual.high}`} are on` : ''}.`}
    >
      {on.map(({ w, at }) => (
        <Card key={w.id} id={`wire-${w.id}`}>
          <ul>
            <Lamp
              id={w.id}
              name={wireName(w)}
              says={w.says}
              on
              since={watches(w)}
              past={w.record && { episodes: w.record.episodes ?? 0, hits: w.record.hits ?? 0 }}
            />
          </ul>
          <ul className="mt-2 border-t border-line pt-1">
            {at.map(t => (
              <li key={t.id}>
                <Lnk
                  to={{ v: 'theatre', id: t.id, wire: w.id }}
                  go={go}
                  className="-mx-2 flex min-h-8 items-center justify-between gap-3 rounded-r2 px-2 text-xs text-fg transition-colors duration-hover hover:bg-s3 pointer-coarse:min-h-11"
                >
                  {t.name}
                  <span className="num whitespace-nowrap text-2xs text-fg3">
                    {t.day ? `fired ${shortDate(t.day)}` : 'on'}
                  </span>
                </Lnk>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {!on.length && (
        <Card id="none">
          <p className="text-xs text-fg2">No tripwire is on anywhere.</p>
        </Card>
      )}
      <Card id="quiet" title={on.length ? 'The rest are quiet' : 'What is watched'} figure={`${quiet.length}`}>
        <p className="text-xs leading-snug text-fg2">
          A <Explain k="tripwire">tripwire</Explain> is a test for one early sign of an attack. It turns on when the
          sign appears, and stays on for a week. The one that was most often right comes first.
        </p>
        {quiet.length > 0 && (
          <Fold
            name="quiet"
            closed={quiet.length === 1 ? 'The quiet one' : `The ${quiet.length} quiet ones`}
            open="Hide them"
          >
            {() => (
              <ul className="mt-3 grid gap-3 border-t border-line pt-3">
                {quiet.map(({ w }) => (
                  <Lamp
                    key={w.id}
                    id={w.id}
                    name={wireName(w)}
                    says={w.says}
                    on={false}
                    past={w.record && { episodes: w.record.episodes ?? 0, hits: w.record.hits ?? 0 }}
                  />
                ))}
              </ul>
            )}
          </Fold>
        )}
      </Card>
    </Page>
  )
}

/* ---------------------------------------------------------------- sites */
export function SiteRows({ rows, brief, go }: { rows: MapBase[]; brief: Brief; go: Go }) {
  const name = (id: string) => short(boardTheatres(brief).find(t => t.id === id)?.name ?? id)
  return (
    <ul>
      {rows.map(b => (
        <li key={b.id} data-row={b.id} className="border-t border-line first:border-0">
          <Lnk
            to={{ v: 'site', id: b.id }}
            go={go}
            className="group -mx-2 grid grid-cols-[88px_minmax(0,1fr)] items-start gap-3 rounded-r2 px-2 py-2 transition-colors duration-hover hover:bg-s3"
          >
            <SitePic b={b} className="h-14 overflow-hidden rounded-r1" />
            <span className="min-w-0">
              <span className="flex items-baseline gap-3 text-xs leading-5">
                <span className="min-w-0 flex-1 text-fg">{b.name.split(',')[0]}</span>
                <span className="num shrink-0 text-2xs text-fg3">{shortDate(b.last)}</span>
              </span>
              <span className="flex items-baseline gap-2 text-2xs leading-snug text-fg2">
                <i
                  aria-hidden
                  className="h-1.5 w-1.5 shrink-0 -translate-y-px rotate-45"
                  style={{ background: baseMark(b.state) ?? 'var(--edge)' }}
                />
                {baseState(b.state)[0]}
              </span>
              <span className="block text-2xs leading-snug text-fg3">
                {[KIND[b.kind], b.theatres.map(name).join(', ')].filter(Boolean).join(', for ')}
              </span>
            </span>
          </Lnk>
        </li>
      ))}
    </ul>
  )
}
function Sites(p: Props) {
  const { brief, live, go } = p
  const all = useMemo(() => sitesInOrder(live?.bases ?? []), [live])
  const two = all.filter(b => b.state === 'out' || b.state === 'in'),
    one = all.filter(b => b.state === 'changed'),
    rest = all.filter(b => !two.includes(b) && !one.includes(b))
  useSetWalk(useMemo(() => all.map(b => b.id), [all]))
  const n = two.length + one.length
  return (
    <Page
      {...p}
      file={{ data: live, isError: false, error: null, refetch: () => {} }}
      sub={`${n} of the ${all.length} sites watched from space ${n === 1 ? 'looks' : 'look'} different from usual.`}
    >
      <Card id="two" title="Different on two passes" figure={`${two.length}`}>
        {two.length ? (
          <SiteRows rows={two} brief={brief} go={go} />
        ) : (
          <p className="text-xs text-fg2">No site now. A second pass confirms what the first one saw.</p>
        )}
      </Card>
      <Card id="one" title="Different on one pass" figure={`${one.length}`}>
        {one.length ? (
          <>
            <SiteRows rows={one} brief={brief} go={go} />
            <CardNote>The next pass, about two days later, confirms it or not.</CardNote>
          </>
        ) : (
          <p className="text-xs text-fg2">No site now.</p>
        )}
      </Card>
      <Card id="rest" title="The rest look as usual" figure={`${rest.length}`}>
        <p className="text-xs leading-snug text-fg2">
          Radar counts bright objects: aircraft, ships or vehicles, which it cannot tell apart.
        </p>
        <Fold name="rest" closed={`All ${rest.length} of them`} open="Hide them">
          {() => (
            <div className="mt-2 border-t border-line pt-1">
              <SiteRows rows={rest} brief={brief} go={go} />
            </div>
          )}
        </Fold>
      </Card>
    </Page>
  )
}

/* ---------------------------------------------------------------- signals far from usual */
const FIRST = 8
function Far(p: Props) {
  const { brief, go } = p
  const q = useSignals()
  const ids = useMemo(() => ['all', 'global', ...brief.theatres.map(t => t.id)], [brief])
  const [th, setTh] = useParam<string>('in', 'all', ids)
  const strong = useMemo(
    () => (q.data?.signals ?? []).filter(isStrong).sort((a, b) => Math.abs(b.z!) - Math.abs(a.z!)),
    [q.data],
  )
  const shown = strong.filter(s => th === 'all' || s.theatre === th),
    up = shown.filter(s => s.z! > 0).length,
    kinds = GROUPS.map((g): [Group, typeof shown] => [g, shown.filter(s => s.group === g)])
      .filter(([, xs]) => xs.length)
      .sort((a, b) => b[1].length - a[1].length)
  useSetWalk(useMemo(() => kinds.flatMap(([, xs]) => xs.map(s => s.id)), [strong, th]))
  const count = (id: string) => strong.filter(s => s.theatre === id).length
  const lines = (xs: typeof shown) => (
    <ul>
      {xs.map(s => (
        <li key={s.id} className="border-t border-line first:border-0">
          <FarLine
            to={{ v: 'signal', id: s.id }}
            name={s.short ?? s.label}
            sub={[th === 'all' && where(brief, s.theatre), s.sub !== s.group && s.sub].filter(Boolean).join(', ')}
            z={s.z!}
            line={s.spark}
            go={go}
          />
        </li>
      ))}
    </ul>
  )
  return (
    <Page
      {...p}
      file={q}
      sub={`${up} toward trouble, ${shown.length - up} toward calm${th === 'all' && count('global') ? `, ${count('global')} of them worldwide` : ''}.`}
    >
      <label className="flex items-center justify-between gap-3 px-1 text-2xs text-fg3">
        Where it is read
        <select
          value={th}
          onChange={e => setTh(e.target.value)}
          className="h-8 min-w-0 rounded-r2 border border-line bg-s2 px-2 text-xs text-fg pointer-coarse:h-11"
        >
          {ids
            .filter(id => id === 'all' || id === th || count(id))
            .map(id => (
              <option key={id} value={id}>
                {id === 'all' ? `Everywhere (${strong.length})` : `${where(brief, id)} (${count(id)})`}
              </option>
            ))}
        </select>
      </label>
      {kinds.map(([g, xs]) => (
        <Card key={g} id={`far-${g.toLowerCase()}`} title={g} figure={`${xs.length}`}>
          {lines(xs.slice(0, FIRST))}
          {xs.length > FIRST && (
            <Fold name={g} closed={`All ${xs.length} of them`} open={`Show only the first ${FIRST}`}>
              {() => <div className="border-t border-line">{lines(xs.slice(FIRST))}</div>}
            </Fold>
          )}
        </Card>
      ))}
      {!shown.length && (
        <Card id="none">
          <p className="text-xs text-fg2">None is far from its usual today{th === 'all' ? '' : ' here'}.</p>
        </Card>
      )}
      <CardNote className="px-1">
        The number is how far a signal is from its own usual, in <Explain k="sd">SD</Explain>. It is on this list at 3
        or more.
      </CardNote>
    </Page>
  )
}

/* ---------------------------------------------------------------- reports from ships */
function Ships(p: Props) {
  const { at, go } = p,
    { units } = usePrefs().prefs
  const q = useShips(),
    marks = marksOf('ship', { ships: q.data?.reports }) ?? []
  const spot = at.at,
    miles = Math.round((at.km ?? 0) / KM_PER_MILE)
  const rows = useMemo(
    () =>
      marks.filter(m => !spot || milesBetween(m.x.ll, spot) <= miles).sort((a, b) => b.x.day.localeCompare(a.x.day)),
    [marks, spot?.[0], spot?.[1], miles],
  )
  useSetWalk(useMemo(() => rows.map(m => m.id), [rows]))
  const hits = rows.filter(m => m.x.attack).length,
    rest = rows.length - hits,
    days = q.data?.days ?? 90,
    checked = q.data?.checked,
    month = checked && rows.filter(m => (+new Date(checked) - +new Date(m.x.day)) / 864e5 < 30).length
  return (
    <Page
      {...p}
      file={q}
      name={spot && rows.length ? `Reports near ${most(rows)}` : undefined}
      sub={`${plural(hits, 'attack', 'attacks')} and ${plural(rest, 'threat or warning', 'threats and warnings')} in ${days} days${spot ? `, within ${reach(miles, units)} of ${degrees(spot, 1)}` : ''}${month ? `. ${month} ${month === 1 ? 'is' : 'are'} from the last 30 days` : ''}.`}
    >
      {rows.length > 0 && (
        <Card id="weeks" title="By week">
          <WeekBars
            rows={rows.map(m => m.x)}
            to={q.data!.checked ?? rows[0].x.day}
            name={spot ? most(rows) : 'All seas'}
          />
          <CardNote>A bar is a week; its ivory part is attacks.</CardNote>
        </Card>
      )}
      <Card id="reports" title="The newest first">
        {rows.length ? (
          <MarkRows
            rows={rows.map(m => ({ m, sub: m.x.where, end: shortDate(m.x.day) }))}
            first={12}
            all={`All ${rows.length} reports`}
            go={go}
          />
        ) : (
          <p className="text-xs text-fg2">None in the last {days} days.</p>
        )}
        <CardNote>
          Reported by ships to the UK Navy (UKMTO), which covers the Indian Ocean, the Red Sea and the Gulf.
        </CardNote>
      </Card>
    </Page>
  )
}
/* the sea most of them name */
function most(rows: Mark<'ship'>[]) {
  const n = new Map<string, number>()
  for (const { x } of rows) n.set(x.where, (n.get(x.where) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0][0].replace(/^The /, 'the ')
}

/* ---------------------------------------------------------------- data health */
function DataHealth(p: Props) {
  const { brief, go } = p,
    { tz } = usePrefs().prefs
  const age = useAge(brief),
    late = age > lateAfter(brief),
    st = brief.health?.statuses,
    sources = brief.health?.sources ?? []
  const rec = useRecord()
  return (
    <Page
      {...p}
      sub={`Updated ${fmtTime(parseGen(brief.generated), tz)}, ${ageWords(age)}${late ? ', and the next update is late' : ''}.`}
    >
      <Card id="signals" title="Signals" figure={`run of ${fmtAsOf(brief.generated, tz)}`}>
        {st ? (
          <>
            <StatusBar st={st} />
            <StatusRows st={st} />
          </>
        ) : (
          <p className="text-xs text-fg2">This run does not say how its sources did.</p>
        )}
        <CardNote>A new run is due every {brief.health?.everyMinutes ?? 30} minutes.</CardNote>
      </Card>
      {brief.health && (
        <Card id="sources" title="Sources with a problem" figure={`${sources.length}`}>
          {sources.length ? (
            <>
              <Troubles sources={sources} />
              <CardNote>
                Not all of these lost data: some fell back to another feed, and some are copies {NAME} keeps itself.
              </CardNote>
            </>
          ) : (
            <p className="text-xs text-fg2">Every source answered.</p>
          )}
        </Card>
      )}
      <LiveFeeds />
      <Card id="updates" title="How often sources update">
        {rec.data ? (
          <ul className="grid gap-3">
            {rec.data.health.updates.map(u => (
              <li key={u.s} className="text-xs leading-snug">
                <span className="flex flex-wrap justify-between gap-x-3">
                  <b className="font-medium text-fg">{u.s}</b>
                  <span className="text-2xs text-fg2">{capital(u.e)}</span>
                </span>
                <span className="block text-2xs text-fg3">{u.l}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-fg2">{rec.isError ? 'The update notes could not be loaded.' : 'Loading'}</p>
        )}
      </Card>
      <Card id="blind" title={`What ${NAME} cannot see`} figure={rec.data && `${rec.data.health.unavailable.length}`}>
        <ul className="grid gap-3">
          {rec.data?.health.unavailable.map(u => (
            <li key={u.n} className="text-xs leading-snug">
              <b className="block font-medium text-fg">{u.n}</b>
              <span className="block text-2xs text-fg3">{u.w}</span>
            </li>
          ))}
        </ul>
        <Lnk to={{ v: 'record' }} go={go} className="tap lnk mt-3 inline-block text-xs">
          How often {NAME} was right, on Record
        </Lnk>
      </Card>
    </Page>
  )
}
