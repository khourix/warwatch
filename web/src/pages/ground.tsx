import { gradeAll, gradeClass, GRADE_WORD, GRADE_SAYS } from '../data/grade'
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { Satellite, Plane, ExternalLink, ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  useBase,
  asset,
  baseState,
  shortDate,
  short,
  emergency,
  type Brief,
  type LiveMap,
  type Route,
  type BasePart,
  type BaseFile,
  type Pic,
  type MapBase,
  type Theatre,
  type AirKey,
  type MapAirport,
} from '../data/data'
import { Tabs, Spark, Lnk, Tag, Skeleton, Failed, useWidth, Explain, Shape, Door } from '../components/ui'
import { Crumbs, Tile } from './views'
import { Pager, Keys, usePager, useArrowKeys, useGrow, More, useNoShrink } from '../components/pane'
import { NotFound } from './notfound'

/* What is physically happening in a theatre (its Ground tab), and the base dossier. Everything here reads map/live.json,
   theatres/<id>.json (aircraft48h) and bases/<id>.json. */

type Go = (r: Route, replace?: boolean) => void
const PART_TITLE: Record<string, string> = { apron: 'Aircraft', harbour: 'Ships', ground: 'Vehicles and equipment' }
/* basewatch's own words (STATE_WHY): radar counts bright objects; whether they are aircraft, ships or vehicles it cannot tell */
export const baseWord = (state: string, _part?: string) => baseState(state)[0]
/* a base's state as a data mark (a dot or the end of its sparkline); the words stay ink */
export const baseMark = (state: string) =>
  state === 'out' || state === 'in' ? 'var(--z3)' : state === 'changed' ? 'var(--z2)' : undefined
const FIRE_WORD: Record<string, string> = {
  anom: 'Unusual heat',
  hot: 'Much more heat than usual',
  unex: 'Heat with no known source',
  ind: 'Industry or gas flare',
  seas: 'Farm or grass burning',
  volc: 'Volcano',
  off: 'Offshore platform',
}
export const fireWord = (c: string) => FIRE_WORD[c] || 'Heat'
export const KIND: Record<string, string> = {
  air: 'Air base',
  naval: 'Naval base',
  'air+naval': 'Air and naval base',
  launch: 'Launch site',
  port: 'Port',
  missile: 'Missile base',
  depot: 'Depot',
  airdef: 'Air defence',
}
export const rankBase = (b: MapBase) =>
  ((({ out: 5, in: 5, changed: 4, normal: 2, optical: 1, nodata: 0 }) as Record<string, number>)[b.state] || 0) * 10 +
  Math.abs(b.z || 0)

/* ---------------------------------------------------------------- the theatre's Ground tab */
/* One screen (proposal 4): the watched bases eight to a page, changed first, as pictures with their state and radar line; the
   reports on the ground three to a page, folded by incident; and the air picture as five small lines. Heat and ships are on the
   map and on the Ground page. */
const fold = (L: LiveMap['incidents']) => {
  const out: { x: LiveMap['incidents'][number]; more: number }[] = [],
    at = new Map<string, number>()
  for (const x of L) {
    const k = `${(x.d || '').slice(0, 10)}|${(x.loc || '').toLowerCase()}`
    const i = x.loc ? at.get(k) : undefined
    if (i != null) {
      out[i].more++
      continue
    }
    at.set(k, out.length)
    out.push({ x, more: 0 })
  }
  return out
}
export function GroundTab({
  id,
  t,
  live,
  go,
  phone = false,
}: {
  id: string
  t: Theatre
  live?: LiveMap
  brief: Brief
  go: Go
  phone?: boolean
}) {
  const bases = useMemo(
    () =>
      live
        ? live.bases
            .filter(b => b.theatres.includes(id))
            .sort((a, b) => rankBase(b) - rankBase(a) || a.name.localeCompare(b.name))
        : [],
    [live, id],
  )
  const news = useMemo(
    () =>
      live
        ? fold(live.incidents.filter(x => x.th === id && x.t).sort((a, b) => (b.d || '').localeCompare(a.d || '')))
        : [],
    [live, id],
  )
  const grades = useMemo(() => gradeAll(live?.incidents || []), [live])
  const bp = usePager(bases, phone ? 6 : 8, id),
    np = usePager(news, 3, id)
  const [holdBases, basesH] = useNoShrink<HTMLUListElement>(id),
    [holdNews, newsH] = useNoShrink<HTMLOListElement>(id)
  /* the phone: nine bases as pictures and a button for the rest, then the reports, then the air picture, down the page (proposal 20) */
  const bg = useGrow(bases, 9, 1000, id),
    ng = useGrow(news, 4, 10, id)
  /* empty, with the one next step: the Ground page lists every watched base */
  const noBases = (
    <>
      No base in this theatre is watched yet.{' '}
      <button type="button" className="tap lnk" onClick={() => go({ v: 'ground' })}>
        See every watched base
      </button>
    </>
  )
  if (!live) return <Shape kind="tiles" n={8} />
  if (phone)
    return (
      <div className="grid gap-3">
        <Tile title="Watched bases" aside="changed first" empty={bases.length === 0 && noBases}>
          {bases.length === 0 ? null : (
            <ul className="grid grid-cols-3 gap-x-2 gap-y-2 @min-[600px]:grid-cols-5">
              {bg.shown.map(b => (
                <li key={b.id}>
                  <BaseCell b={b} go={go} />
                </li>
              ))}
            </ul>
          )}
          {bg.more > 0 && (
            <button
              type="button"
              onClick={bg.grow}
              className="tap mt-2 flex h-11 w-full items-center justify-center rounded-r2 border border-edge text-xs font-medium text-fg hover:border-fg3"
            >
              Show the other {bg.more} bases
            </button>
          )}
        </Tile>
        <div className="grid gap-3 @min-[600px]:grid-cols-2 @min-[600px]:items-start">
          <Tile
            title="Reported on the ground"
            aside={news.length ? `${news.length} ${news.length === 1 ? 'report' : 'reports'}` : undefined}
            empty={news.length === 0 && 'No report from this theatre in the last week.'}
          >
            {news.length === 0 ? null : (
              <ol>
                {ng.shown.map(({ x, more }, i) => (
                  <NewsItem key={i} x={x} more={more} g={grades.get(x) || 'single'} />
                ))}
              </ol>
            )}
            <More more={ng.more} step={ng.step} onClick={ng.grow} label="reports" />
            <p className="pt-1 text-2xs text-fg3">
              <Explain k="evidence">Graded by source</Explain>, not checked by WarWatch.
            </p>
          </Tile>
          <AirPicture id={id} t={t} live={live} />
        </div>
      </div>
    )
  const basesTile = (
    <Tile
      title="Watched bases"
      aside={
        phone ? (
          bp.pages > 1 && <Pager {...bp} label="bases" />
        ) : (
          <span className="flex items-center justify-end gap-3">
            <span>
              changed first · <span className="whitespace-nowrap">Sentinel-1 radar</span> about every two days
            </span>
            <Pager {...bp} label="bases" dots keys />
          </span>
        )
      }
      empty={bases.length === 0 && noBases}
    >
      {bases.length > 0 && (
        <ul
          ref={holdBases}
          style={phone ? undefined : basesH}
          className={`grid content-start gap-x-2 ${phone ? 'grid-cols-3 gap-y-1' : 'grid-cols-4 gap-y-2'}`}
        >
          {bp.slice.map(b => (
            <li key={b.id}>
              <BaseCell b={b} go={go} />
            </li>
          ))}
        </ul>
      )}
    </Tile>
  )
  const newsTile = (
    <Tile
      title="Reported on the ground"
      aside={
        news.length > 3 ? (
          <Pager {...np} label="reports" />
        ) : news.length ? (
          `${news.length} ${news.length === 1 ? 'report' : 'reports'}`
        ) : undefined
      }
      empty={news.length === 0 && 'No report from this theatre in the last week.'}
    >
      {news.length === 0 ? null : (
        <ol ref={holdNews} style={newsH}>
          {np.slice.map(({ x, more }, i) => (
            <NewsItem key={i} x={x} more={more} g={grades.get(x) || 'single'} />
          ))}
        </ol>
      )}
      <p className="mt-auto pt-1 text-2xs text-fg3">
        <Explain k="evidence">Graded by source</Explain>, not checked by WarWatch.
      </p>
    </Tile>
  )
  const airTile = <AirPicture id={id} t={t} live={live} />
  return (
    <div className="scroll-thin grid h-full content-start gap-3 overflow-y-auto p-3">
      {basesTile}
      <div className="grid grid-cols-2 gap-3">
        {newsTile}
        {airTile}
      </div>
      <Keys
        className="px-1"
        items={[
          [['←', '→'], 'bases'],
          [['↑', '↓'], 'switch theatre'],
        ]}
      />
    </div>
  )
}

function NewsItem({
  x,
  more,
  g,
}: {
  x: LiveMap['incidents'][number]
  more: number
  g: ReturnType<typeof gradeAll> extends Map<unknown, infer G> ? G : never
}) {
  return (
    <li className="border-t border-line py-1 first:border-0 first:pt-0 max-[899px]:py-2">
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs leading-snug text-fg3">
        <span className={gradeClass(g)} title={GRADE_SAYS[g]}>
          {GRADE_WORD[g]}
        </span>
        <span>{[x.d && shortDate(x.d.slice(0, 10)), x.loc].filter(Boolean).join(' · ')}</span>
        {more > 0 && (
          <span>
            · {more} more {more === 1 ? 'report' : 'reports'}
          </span>
        )}
      </p>
      <p className="mt-0.5 text-xs leading-snug text-fg">
        {x.u ? (
          <a
            href={x.u}
            target="_blank"
            rel="noreferrer"
            className="tap block hover:underline hover:decoration-line2 hover:underline-offset-[3px]"
          >
            {(x.t || '').replace(/ - [^-]*$/, '')}
            <span className="sr-only"> (opens the report)</span>
          </a>
        ) : (
          (x.t || '').replace(/ - [^-]*$/, '')
        )}
      </p>
    </li>
  )
}

/* a base as a picture: its latest radar image ringed by its state, the name and the state word (both wrap, never cut) and its radar line */
function BaseCell({ b, go }: { b: MapBase; go: Go }) {
  const mark = baseMark(b.state)
  return (
    <Lnk to={{ v: 'base', id: b.id }} go={go} className="group @container block">
      <span
        className="block aspect-[2/1] overflow-hidden rounded-r1 bg-s3"
        style={{ boxShadow: mark ? `0 0 0 1.5px ${mark}` : undefined }}
      >
        {b.thumb ? (
          <img
            src={asset(b.thumb)}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-opacity duration-hover group-hover:opacity-80"
            onError={e => {
              e.currentTarget.style.visibility = 'hidden'
            }}
          />
        ) : (
          <span className="grid h-full place-items-center">
            <Satellite size={16} className="text-fg3" aria-hidden />
          </span>
        )}
      </span>
      <span className="mt-1 block text-2xs font-medium leading-tight text-fg group-hover:underline group-hover:decoration-line2 group-hover:underline-offset-[3px]">
        {b.name.split(',')[0]}
      </span>
      {/* the state wraps rather than end in "Usual o…"; a cell under 168 px drops the small radar line to give the words the room
          (the base's page draws it in full) (click-through audit) */}
      <span className="mt-0.5 flex items-start justify-between gap-2 text-2xs leading-tight text-fg3">
        <span className="flex min-w-0 items-start gap-2">
          {
            <i
              aria-hidden
              className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: mark || 'var(--fg3)' }}
            />
          }
          <span className={mark ? 'text-fg2' : ''}>{baseWord(b.state, b.part)}</span>
        </span>
        <span aria-hidden className="shrink-0 max-[520px]:hidden @max-[167px]:hidden">
          <Spark v={b.radar} w={44} h={14} stroke="var(--fg3)" dot={mark || 'var(--fg2)'} variant="line" />
        </span>
      </span>
    </Lnk>
  )
}

/* the bases of the open base's theatre, changed first, beside the map; ↑ ↓ step from base to base */
export function BaseList({ id, brief, live, go }: { id: string; brief: Brief; live?: LiveMap; go: Go }) {
  const th = live?.bases.find(b => b.id === id)?.theatres[0]
  const bases = useMemo(
    () =>
      live && th
        ? live.bases
            .filter(b => b.theatres.includes(th))
            .sort((a, b) => rankBase(b) - rankBase(a) || a.name.localeCompare(b.name))
        : [],
    [live, th],
  )
  const at = bases.findIndex(b => b.id === id)
  useArrowKeys(
    bases.length > 1,
    () => at > 0 && go({ v: 'base', id: bases[at - 1].id }, true),
    () => at < bases.length - 1 && go({ v: 'base', id: bases[at + 1].id }, true),
    'y',
  )
  const thName = th ? short(brief.theatres.find(t => t.id === th)?.name || th) : ''
  return (
    <nav aria-label={`Bases in ${thName}`} className="flex h-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
        <button
          onClick={() => go(th ? { v: 'theatre', id: th, tab: 'ground' } : { v: 'brief' })}
          className="tap inline-flex h-8 items-center gap-2 rounded-r1 px-2 text-xs text-fg2 hover:bg-s2 hover:text-fg"
        >
          <ArrowLeft size={14} aria-hidden />
          {thName || 'World'}
        </button>
        <span className="ml-auto text-2xs text-fg3">{bases.length} bases</span>
      </div>
      <ul className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {bases.map(b => {
          const on = b.id === id,
            m = baseMark(b.state)
          return (
            <li key={b.id} data-row={b.id} className="border-b border-line">
              <button
                onClick={() => go({ v: 'base', id: b.id }, true)}
                aria-current={on ? 'true' : undefined}
                ref={el => {
                  if (on && el) el.scrollIntoView({ block: 'nearest' })
                }}
                className={`relative flex min-h-[34px] w-full items-center gap-2 px-3 py-1 text-left text-xs leading-tight transition-colors duration-hover ${on ? 'bg-s3 font-medium text-fg' : 'text-fg hover:bg-s2'}`}
              >
                {on && <i className="absolute inset-y-0 left-0 w-[2px] bg-sel" aria-hidden />}
                <i
                  aria-hidden
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${b.state === 'nodata' ? 'border border-fg3' : ''}`}
                  style={{ background: b.state === 'nodata' ? 'transparent' : m || 'var(--fg3)' }}
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">{b.name.split(',')[0]}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="flex h-9 shrink-0 items-center border-t border-line px-3">
        <Keys items={[[['↑', '↓'], 'next base']]} />
      </div>
    </nav>
  )
}

/* ---------------------------------------------------------------- the air picture */
const AIR: [AirKey, string][] = [
  ['mil', 'All military'],
  ['fighter', 'Fighters'],
  ['isr', 'Surveillance'],
  ['lift', 'Transport'],
  ['tanker', 'Tankers'],
]
const LOW = 0.7
const ratio = (a: MapAirport) => (a.usual > 0 ? a.departures / a.usual : Infinity)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function AirPicture({ id, t, live }: { id: string; t: Theatre; live: LiveMap }) {
  const ports = (live.airports || [])
    .filter(a => a.theatre === id)
    .sort((a, b) => ratio(a) - ratio(b) || b.usual - a.usual)
  const divs = (live.diversions || []).filter(d => d.theatre === id)
  const series = AIR.map(([k, label]) => [k, label, (t.aircraft48h?.[k] || []).filter(p => p && p[0])] as const).filter(
    s => s[2].filter(p => p[1] != null).length > 1,
  )
  const nowAir = [...live.aircraft, ...live.squawks].filter(a => a.th === id)
  const low = ports.filter(a => ratio(a) < LOW)
  const sq = nowAir.filter(a => emergency(a))
  /* a series that counted no aircraft at all in 48 hours says nothing either (audit U8): the tile folds to one line */
  const counted = series.filter(sr => sr[2].some(p => (p[1] ?? 0) > 0))
  const nothing = !ports.length && !divs.length && !counted.length && !nowAir.length
  return (
    <Tile
      title="Air picture, 48 hours"
      aside={counted.length ? 'count per run' : undefined}
      empty={nothing && 'No air data for this theatre.'}
    >
      {counted.length > 0 && <AirCharts series={series} />}
      {(ports.length > 0 || divs.length > 0) && (
        <p className="mt-2 text-2xs leading-normal text-fg2">
          {low.length ? (
            <>
              <b className="font-medium text-fg">
                {low
                  .map(a => a.name.split(' ')[0])
                  .slice(0, 2)
                  .join(', ')}
              </b>{' '}
              {low.length === 1 ? 'airport is' : 'airports are'} below 70% of usual departures.{' '}
            </>
          ) : ports.length ? (
            `${plural(ports.length, 'airport', 'airports')} at their usual departures. `
          ) : (
            ''
          )}
          {divs.length ? `${plural(divs.length, 'flight', 'flights')} diverted or turned back in 7 days.` : ''}
        </p>
      )}
      {sq.length > 0 && (
        <p className="mt-1 flex items-center gap-2 text-2xs text-fg">
          <Plane size={12} aria-hidden style={{ color: 'var(--crit)' }} />
          {sq.length} emergency {sq.length === 1 ? 'squawk' : 'squawks'} now
        </p>
      )}
      {!nothing && (
        <p className="mt-auto pt-1 text-2xs leading-normal text-fg3">
          Most military aircraft fly with the transponder off, so none seen is not none there. adsb.lol and OpenSky.
        </p>
      )}
    </Tile>
  )
}

/* Five small lines on one time axis: military aircraft broadcasting over the theatre, about every half hour for 48 hours */
const tms = (s: string) => Date.parse(s.length <= 16 ? s + 'Z' : s)
function AirCharts({ series }: { series: (readonly [AirKey, string, [string, number | null][]])[] }) {
  const [ref, W] = useWidth<HTMLDivElement>()
  const t0 = Math.min(...series.map(s => tms(s[2][0][0]))),
    t1 = Math.max(...series.map(s => tms(s[2][s[2].length - 1][0])))
  const span = t1 - t0 || 1,
    H = 26,
    labelW = 84,
    valW = 26,
    w = Math.max(40, W - labelW - valW - 16)
  const hh = (ms: number) => new Date(ms).toISOString().slice(11, 16)
  return (
    <div ref={ref}>
      <h3 className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-2xs font-medium text-fg2">
        Military aircraft broadcasting, last 48 hours<span className="font-normal text-fg3">count per run</span>
      </h3>
      {W > 0 &&
        series.map(([k, label, pts]) => {
          const vals = pts.map(p => p[1]).filter((v): v is number => v != null),
            last = [...pts].reverse().find(p => p[1] != null)?.[1] ?? null
          return (
            <div
              key={k}
              className="grid items-center gap-2"
              style={{ gridTemplateColumns: `${labelW}px ${w}px ${valW}px` }}
            >
              <span className="text-2xs text-fg2">{label}</span>
              <Spark
                v={pts.map(p => p[1])}
                at={pts.map(p => (tms(p[0]) - t0) / span)}
                w={w}
                h={H}
                variant="line"
                zero
                dot="var(--fg)"
                label={`${label}: ${last ?? 'no count'} at the latest run; highest ${Math.max(0, ...vals)}, lowest ${vals.length ? Math.min(...vals) : 0} in 48 hours`}
              />
              <span className="num text-right text-2xs font-medium text-fg">{last ?? '–'}</span>
            </div>
          )
        })}
      {W > 0 && (
        <div
          className="mt-0.5 grid gap-2 font-mono text-2xs leading-none text-fg3"
          style={{ gridTemplateColumns: `${labelW}px ${w}px ${valW}px` }}
          aria-hidden
        >
          <span />
          <span className="flex justify-between">
            <span>
              {shortDate(new Date(t0).toISOString().slice(0, 10))} {hh(t0)}
            </span>
            <span>{hh(t1)} UTC</span>
          </span>
          <span className="text-right">now</span>
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- Base dossier */
/* One screen (proposal 5): the breadcrumb World / region / theatre / base, the name with its tags and why it is marked; then the
   before-and-after slider on the radar image beside the count on each pass against its usual range, why it is watched and the way
   on. The theatre's other bases are listed beside the map (BaseList); ↑ ↓ step through them. */
export function BaseView({
  id,
  brief,
  live,
  go,
  phone = false,
}: {
  id: string
  brief: Brief
  live?: LiveMap
  go: Go
  phone?: boolean
}) {
  const q = useBase(id)
  const mb = live?.bases.find(b => b.id === id)
  const th = (q.data?.theatres || mb?.theatres || [])[0]
  const thName = th ? short(brief.theatres.find(t => t.id === th)?.name || th) : null
  const region = th ? brief.regions.find(r => r.theatres.includes(th))?.name : undefined
  const back: Route = th ? { v: 'theatre', id: th, tab: 'ground' } : { v: 'brief' }
  const name = (q.data?.name || mb?.name || 'Base').split(',')[0]
  const crumbs = (
    <Crumbs
      back={back}
      items={[
        ['World', { v: 'brief' }],
        ...(region ? [[region] as [string]] : []),
        ...(th && thName ? [[thName, { v: 'theatre', id: th, tab: 'ground' }] as [string, Route]] : []),
        [name],
      ]}
      go={go}
    />
  )
  if (q.isPending)
    return (
      <div className="flex h-full min-h-0 flex-col">
        {crumbs}
        <h1 className="px-5 pt-2 text-lg font-semibold tracking-tighter">{mb?.name || 'Base'}</h1>
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px] max-[899px]:grid-cols-1">
          <Shape kind="block" />
          <Shape kind="rows" n={5} />
        </div>
      </div>
    )
  /* a base the map does not list and whose file is not there was never watched: say so (proposal 28), not "could not load" */
  if (q.isError && !mb && live && /HTTP 404/.test(String(q.error)))
    return <NotFound kind="base" id={id} go={go} phone={phone} />
  if (q.isError && !mb && !live)
    return (
      <div className="flex h-full min-h-0 flex-col">
        {crumbs}
        <Shape kind="block" />
      </div>
    )
  if (q.isError && !mb)
    return (
      <>
        {crumbs}
        <h1 className="px-5 pt-2 text-lg font-semibold tracking-tighter">Base</h1>
        <Failed
          what="this base"
          error={q.error}
          retry={() => q.refetch()}
          back={[th && thName ? `Back to ${thName}` : 'Back to World', () => go(back)]}
        />
      </>
    )
  /* the phone's page ends with the next base of the same theatre, changed first (proposal 21) */
  const peers =
    live && th
      ? live.bases
          .filter(b => b.theatres.includes(th))
          .sort((a, b) => rankBase(b) - rankBase(a) || a.name.localeCompare(b.name))
      : []
  const nextB = peers.length > 1 ? peers[(peers.findIndex(b => b.id === id) + 1) % peers.length] : undefined
  return q.data ? (
    <BaseFull b={q.data} mb={mb} crumbs={crumbs} th={th} thName={thName} go={go} phone={phone} next={nextB} />
  ) : (
    <BaseLite b={mb!} crumbs={crumbs} />
  )
}

function BaseHead({
  name,
  state,
  part,
  kind,
  side,
  why,
  phone,
}: {
  name: string
  state: string
  part?: string
  kind: string
  side: string
  why: string
  phone?: boolean
}) {
  return (
    <div className={`shrink-0 ${phone ? 'px-4 pb-2 pt-1' : 'px-5 pb-3 pt-1'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className={`font-semibold leading-tight tracking-tighter ${phone ? 'text-lg' : 'text-xl'}`}>{name}</h1>
        <span className="flex flex-wrap gap-2">
          <Tag mark={baseMark(state)}>{baseWord(state, part)}</Tag>
          <Tag>{KIND[kind] || kind || 'Site'}</Tag>
          {side && <Tag>{side}</Tag>}
        </span>
      </div>
      <p className={`mt-2 font-serif leading-snug text-fg [text-wrap:pretty] ${phone ? 'text-md' : 'text-md'}`}>
        {why ? whyText(why) : 'No radar reading for this base yet.'}
      </p>
    </div>
  )
}
/* ISO dates in the pipeline's sentences read as "10 Nov"; the "not yet checked" clause moves to the closing note */
export const plainDates = (s: string) => s.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (_, d) => shortDate(d))
const whyText = (s: string) => plainDates(s.split(/ Not yet checked/)[0])
const coords = (ll: [number, number]) => (
  <span className="font-mono">
    {ll[1].toFixed(3)}, {ll[0].toFixed(3)}
  </span>
)

/* a base whose own file is missing: what the map knows */
function BaseLite({ b, crumbs }: { b: MapBase; crumbs: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      {crumbs}
      <BaseHead name={b.name} state={b.state} part={b.part} kind={b.kind} side={b.side} why={b.why} />
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 px-5 pb-3">
        {b.thumb ? (
          <div className="aspect-square overflow-hidden rounded-r2 bg-black">
            <img
              loading="lazy"
              decoding="async"
              src={asset(b.thumb)}
              alt={`Latest radar image of ${b.name}`}
              className="block h-full w-full object-cover"
            />
          </div>
        ) : (
          <span />
        )}
        {b.radar.length > 1 && (
          <Tile title="Radar on each pass" aside="band is the usual range">
            <Spark
              v={b.radar}
              w="fill"
              h={60}
              variant="line"
              band={[-1, 1]}
              dot={baseMark(b.state) || 'var(--fg)'}
              label={`Radar reading against this base's usual on the last ${b.radar.length} passes; latest ${b.radar[b.radar.length - 1]?.toFixed(1)} standard deviations`}
            />
          </Tile>
        )}
      </div>
      <p className="px-5 pb-3 text-2xs text-fg3">
        A change on radar is a reason to look, not proof. Coordinates {coords(b.ll)}.
      </p>
    </div>
  )
}
function BaseFull({
  b,
  mb,
  crumbs,
  th,
  thName,
  go,
  phone,
  next,
}: {
  b: BaseFile
  mb?: MapBase
  crumbs: ReactNode
  th?: string
  thName: string | null
  go: Go
  phone: boolean
  next?: MapBase
}) {
  const main = Math.max(
    0,
    b.parts.findIndex(p => p.part === b.mainPart),
  )
  const [sel, setSel] = useState(main)
  const [optical, setOptical] = useState(false)
  const p: BasePart | undefined = b.parts[sel]
  const radarPair: [Pic, Pic] | null = p?.images.marked
    ? [p.images.before, p.images.marked]
    : b.images.radar
      ? [b.images.radarBefore, b.images.radar]
      : null
  const optPair: [Pic, Pic] | null = b.images.optical ? [b.images.opticalBefore, b.images.optical] : null
  const showOpt = (optical && !!optPair) || (!radarPair && !!optPair)
  const pair = showOpt ? optPair : radarPair
  const hot = baseMark(p?.state || b.state)
  const caveat = (
    <p className="mt-1 shrink-0 text-2xs leading-normal text-fg3">
      A change on radar is a reason to look, not proof. Bright points are metal objects; shelters hide them.
      {p && !p.tested ? ' This count is not yet tested against past events.' : ''} Contains modified Copernicus Sentinel
      data.
    </p>
  )
  const parts = b.parts.length > 1 && (
    <ul aria-label="Parts of the base" className="mt-2 shrink-0 rounded-r2 border border-line px-3 py-1">
      {b.parts.map((q, i) => {
        const m = baseMark(q.state)
        return (
          <li key={q.part}>
            <button
              aria-pressed={i === sel}
              onClick={() => {
                setSel(i)
                setOptical(false)
              }}
              className={`flex w-full flex-wrap items-baseline justify-between gap-x-3 rounded-r1 py-1 text-left text-2xs ${i === sel ? 'text-fg' : 'text-fg2 hover:text-fg'}`}
            >
              {/* the state goes under a long part name instead of squeezing it to a word a line */}
              <span>
                <b className={i === sel ? 'font-medium' : 'font-normal'}>{PART_TITLE[q.part] || q.what}</b>{' '}
                <span className="text-fg3">{q.where}</span>
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-2">
                {m && <i aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: m }} />}
                {baseWord(q.state, q.part)}
                {q.now != null && q.usual != null ? (
                  <span className="num text-fg3">
                    {' '}
                    · {Math.round(q.now)} of {Math.round(q.usual)}
                  </span>
                ) : null}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
  const picture = (
    <div className="flex min-h-0 min-w-0 flex-col">
      <div className="mb-1 flex shrink-0 items-center justify-between gap-2">
        {radarPair && optPair ? (
          <Tabs
            variant="seg"
            size="sm"
            label="Kind of image"
            value={showOpt ? 'opt' : 'radar'}
            onChange={k => setOptical(k === 'opt')}
            tabs={[
              ['radar', 'Radar'],
              ['opt', 'Optical'],
            ]}
          />
        ) : (
          <span />
        )}
        <span className="min-w-0 text-right text-2xs text-fg3">
          {!showOpt && p ? (
            <>
              {PART_TITLE[p.part] || p.what} {p.where} ·{' '}
            </>
          ) : null}
          drag to compare
        </span>
      </div>
      {pair ? (
        <Compare
          before={pair[0]}
          after={pair[1]}
          what={showOpt ? 'Sentinel-2 optical image' : 'Sentinel-1 radar image'}
          name={b.name.split(',')[0]}
          className={`min-h-0 ${phone ? '[&>img:first-child]:aspect-[16/10]' : '[&>img:first-child]:aspect-square'} [&>img:first-child]:object-cover`}
          fitHeight={!phone}
        />
      ) : mb?.thumb ? (
        <div className="overflow-hidden rounded-r2 bg-black">
          <img
            loading="lazy"
            decoding="async"
            src={asset(mb.thumb)}
            alt={`Latest radar image of ${b.name}`}
            className={`block ${phone ? 'aspect-[16/10]' : 'aspect-square'} w-full object-cover`}
          />
        </div>
      ) : (
        <p className="text-xs text-fg3">No image of this base yet. Images arrive with the next imagery run.</p>
      )}
      {!phone && parts}
      {!phone && caveat}
    </div>
  )
  const pass = p ? (
    <PassTile p={p} hot={hot} />
  ) : (
    b.radar.length > 1 && (
      <Tile title="Radar on each pass" aside="band is the usual range">
        <Spark
          v={b.radar}
          w="fill"
          h={60}
          variant="line"
          band={[-1, 1]}
          dot={baseMark(b.state) || 'var(--fg)'}
          label={`Radar reading against this base's usual on the last ${b.radar.length} passes; latest ${b.radar[b.radar.length - 1]?.toFixed(1)} standard deviations`}
        />
      </Tile>
    )
  )
  const why = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {(b.about || b.note) && (
        <Tile title="Why it is watched">
          <p className="text-xs leading-normal text-fg2">{b.about || plainDates(b.note!)}</p>
        </Tile>
      )}
      <div className="grid gap-2">
        {th && thName && (
          <Lnk
            to={{ v: 'theatre', id: th, tab: 'ground' }}
            go={go}
            className="grid h-9 pointer-coarse:h-11 place-items-center rounded-r2 bg-sel text-xs font-medium text-selink"
          >
            Open {thName}
          </Lnk>
        )}
        <a
          href={`https://browser.dataspace.copernicus.eu/?zoom=14&lat=${b.ll[1]}&lng=${b.ll[0]}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 pointer-coarse:h-11 items-center justify-center gap-2 rounded-r2 border border-line text-xs text-fg2 hover:bg-s2"
        >
          Copernicus Browser <ExternalLink size={12} aria-hidden />
        </a>
      </div>
      {phone && caveat}
      <p className="mt-auto text-2xs text-fg3">Coordinates {coords(b.ll)}</p>
    </div>
  )
  const side = (
    <div className="flex min-h-0 min-w-0 flex-col gap-3">
      {pass}
      {why}
    </div>
  )
  /* the phone: one page, the picture full width, then the count, the parts, why it is watched and the way on (proposal 21) */
  if (phone)
    return (
      <div className="pb-4">
        {crumbs}
        <BaseHead name={b.name} state={b.state} part={b.mainPart} kind={b.type} side={b.side} why={b.why} phone />
        <div className="grid gap-3 px-4 @min-[600px]:grid-cols-2 @min-[600px]:items-start">
          {picture}
          {pass}
          {parts}
          {why}
          {next && (
            <Door
              to={{ v: 'base', id: next.id }}
              go={go}
              label={next.name.split(',')[0]}
              sub={`Next base in ${thName || 'this theatre'} · ${baseWord(next.state, next.part)}`}
              className="!mt-1 @min-[600px]:col-span-2"
            />
          )}
        </div>
      </div>
    )
  return (
    <div className="flex h-full min-h-0 flex-col">
      {crumbs}
      <BaseHead name={b.name} state={b.state} part={b.mainPart} kind={b.type} side={b.side} why={b.why} phone={phone} />
      {
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-3 overflow-hidden px-5 pb-3">
          {picture}
          {side}
        </div>
      }
    </div>
  )
}

/* the count on each pass drawn against its usual range, with the latest, the usual and the range */
function PassTile({ p, hot }: { p: BasePart; hot?: string }) {
  const r = (v: number | null) => (v == null ? '–' : Math.round(v))
  return (
    <Tile title={`${PART_TITLE[p.part] || p.what} per pass`} aside={p.tested ? undefined : 'not yet tested'}>
      <p className="num mb-1 text-xl font-medium leading-none tracking-tighter text-fg">
        {r(p.now)}
        <span className="ml-2 text-2xs font-normal tracking-normal text-fg3">on the latest pass</span>
      </p>
      <PassChart p={p} hot={hot} marked={p.state === 'out' || p.state === 'in' ? 2 : p.state === 'changed' ? 1 : 0} />
      <p className="mt-1 flex gap-4 text-2xs text-fg3">
        <span>
          <b className="num font-medium text-fg">{r(p.usual)}</b> usual
        </span>
        <span>
          <b className="num font-medium text-fg">
            {p.low != null && p.high != null ? `${r(p.low)}–${r(p.high)}` : '–'}
          </b>{' '}
          usual range
        </span>
      </p>
    </Tile>
  )
}

/* Count on each pass as a dot on its own usual range (a bar, with the usual as a tick); the last two passes carry the base's mark.
   Dots and bars, not a line and a band: passes alternate between orbits that see the apron differently, and joining them drew a
   sawtooth that hid the level (04-charts 2). A dot inside its bar is a usual pass. */
/* marked: how many of the last passes made the state (basewatch.state: two for fewer or more than usual, one for changed) */
function PassChart({ p, hot, marked }: { p: BasePart; hot?: string; marked: number }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const h = useMemo(() => p.history.filter(x => x[1] != null), [p])
  const hh = 112,
    L = 30,
    R = 6,
    T = 10,
    B = 20
  const geo = useMemo(() => {
    if (h.length < 2 || w < 60) return null
    const vals = h.flatMap(x => [x[1], x[2], x[3], x[4]].filter((v): v is number => v != null))
    const mn = Math.min(...vals) * 0.92,
      mx = Math.max(...vals) * 1.04 || 1
    const X = (i: number) => L + (i / (h.length - 1)) * (w - L - R),
      Y = (v: number) => T + (1 - (v - mn) / (mx - mn || 1)) * (hh - T - B)
    return { X, Y, mn, mx }
  }, [h, w])
  const out = h.filter(x => x[3] != null && x[4] != null && (x[1] < x[3] || x[1] > x[4])).length
  const lastV = h.length ? h[h.length - 1][1] : null
  const label =
    h.length < 2
      ? 'Too few passes to draw.'
      : `${PART_TITLE[p.part] || p.what} counted on each of the last ${h.length} passes, ${shortDate(h[0][0])} to ${shortDate(h[h.length - 1][0])}: ${lastV} on the latest pass${p.usual != null ? `, against a usual ${Math.round(p.usual)}` : ''}${p.low != null && p.high != null ? ` (range ${Math.round(p.low)} to ${Math.round(p.high)})` : ''}. Outside the usual range on ${out} of ${h.length} passes.`
  return (
    <div ref={ref} style={{ minHeight: h.length > 1 ? hh : undefined }}>
      {h.length < 2 ? (
        <p className="text-2xs text-fg3">Too few passes to draw yet.</p>
      ) : (
        geo && (
          <svg width={w} height={hh} role="img" aria-label={label} className="block">
            {/* each pass's own usual range as a short bar, and its usual as a tick across it: the two orbits see the apron
                differently, so the usual changes from pass to pass and a joined band would zigzag */}
            {h.map((x, i) =>
              x[3] != null && x[4] != null ? (
                <rect
                  key={`r${i}`}
                  x={geo.X(i) - 2}
                  y={geo.Y(x[4])}
                  width={4}
                  height={Math.max(1, geo.Y(x[3]) - geo.Y(x[4]))}
                  rx={1}
                  fill="color-mix(in srgb, var(--fg3) 22%, transparent)"
                />
              ) : null,
            )}
            {h.map((x, i) =>
              x[2] != null ? (
                <line
                  key={`u${i}`}
                  x1={geo.X(i) - 3}
                  x2={geo.X(i) + 3}
                  y1={geo.Y(x[2])}
                  y2={geo.Y(x[2])}
                  stroke="var(--fg3)"
                  strokeWidth={1}
                />
              ) : null,
            )}
            {h.map((x, i) => {
              const m = marked > 0 && !!hot && i >= h.length - marked,
                last = i === h.length - 1
              return (
                <circle
                  key={i}
                  cx={geo.X(i)}
                  cy={geo.Y(x[1])}
                  r={m ? 3.4 : last ? 3 : 2.2}
                  fill={m ? hot : 'var(--fg)'}
                />
              )
            })}
            <text
              x={L - 6}
              y={geo.Y(geo.mx) + 8}
              textAnchor="end"
              style={{ fontSize: 'var(--text-2xs)' }}
              fill="var(--fg3)"
              fontFamily="var(--font-mono)"
            >
              {Math.round(geo.mx)}
            </text>
            <text
              x={L - 6}
              y={geo.Y(geo.mn)}
              textAnchor="end"
              style={{ fontSize: 'var(--text-2xs)' }}
              fill="var(--fg3)"
              fontFamily="var(--font-mono)"
            >
              {Math.round(geo.mn)}
            </text>
            <text
              x={L}
              y={hh - 5}
              style={{ fontSize: 'var(--text-2xs)' }}
              fill="var(--fg3)"
              fontFamily="var(--font-mono)"
            >
              {shortDate(h[0][0])}
            </text>
            <text
              x={w - R}
              y={hh - 5}
              textAnchor="end"
              style={{ fontSize: 'var(--text-2xs)' }}
              fill="var(--fg3)"
              fontFamily="var(--font-mono)"
            >
              {shortDate(h[h.length - 1][0])}
            </text>
            <text
              x={geo.X(h.length - 1) - 9}
              y={Math.max(16, Math.min(hh - B - 4, geo.Y(h[h.length - 1][1]) + 4))}
              textAnchor="end"
              style={{ fontSize: 'var(--text-2xs)' }}
              fontWeight={500}
              fill="var(--fg)"
              stroke="var(--s1)"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {Math.round(h[h.length - 1][1])} now
            </text>
          </svg>
        )
      )}
    </div>
  )
}

/* Before on the left of the divider, the latest pass under it on the right. Drag anywhere on the picture (mouse or touch; a
   vertical swipe still scrolls), or focus the handle and use the arrow keys (Shift for larger steps), Home and End. */
/* className places it (a dossier's 20 px margins by default); lazy defers the pictures until they near the screen (a long list).
   A picture that fails to load is dropped: without the before, the latest shows alone; without the latest, a quiet line says so. */
/* A picture is shown at most about twice its own size, centred, with its ground resolution under it (audit V2): Sentinel-1 radar
   and Sentinel-2 pictures are 10 m per pixel, so a wider pane does not blow a 250-pixel picture up into blur. */
const MAX_SCALE = 2
/* fitHeight: the picture also fits the height its column leaves (a base on a wide screen, where the column does not scroll): its width
   is capped so its height, with the resolution line, stays inside, and nothing after it is covered (audit G) */
export function Compare({
  before: b0,
  after,
  what,
  name,
  className = 'mx-5',
  lazy = false,
  words = ['Before', 'Now'],
  res = '10 m per pixel',
  fitHeight = false,
}: {
  before: Pic
  after: Pic
  what: string
  name: string
  className?: string
  lazy?: boolean
  words?: [string, string]
  res?: string
  fitHeight?: boolean
}) {
  const [pos, setPos] = useState(50)
  const [nat, setNat] = useState<[number, number]>([0, 0]) // the latest picture's own size in pixels, once loaded
  const [room, setRoom] = useState(0) // with fit: the height the column leaves for the picture and its resolution line
  const frameRef = useRef<HTMLDivElement>(null)
  /* measured before the first paint, so a picture never shows a frame at its own size before it is fitted */
  useLayoutEffect(() => {
    const el = frameRef.current
    if (!fitHeight || !el) return
    const f = () => setRoom(el.clientHeight)
    f()
    const ro = new ResizeObserver(f)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fitHeight])
  const tall = fitHeight && room > 0 && nat[1] > 0 ? Math.max(96, (room - 20) * (nat[0] / nat[1])) : Infinity
  const cap = !lazy && nat[0] ? Math.min(nat[0] * MAX_SCALE, tall) : undefined
  const onNat = (e: { currentTarget: HTMLImageElement }) =>
    setNat([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])
  const frame = (inner: ReactNode) =>
    lazy ? (
      inner
    ) : (
      <div
        ref={frameRef}
        className={fitHeight ? `${className} flex min-h-0 flex-1 flex-col overflow-hidden` : className}
      >
        {inner}
        <p className="mt-1 shrink-0 text-center text-2xs text-fg3">{res}</p>
      </div>
    )
  /* failed pictures by source, so a failure never outlives a switch to other pictures (another part, radar or optical) */
  const [bad, setBad] = useState<Record<string, true>>({})
  const fail = (src: string) => () => setBad(x => ({ ...x, [src]: true }))
  const before = b0 && bad[b0.src] ? null : b0
  const load = lazy ? ('lazy' as const) : undefined,
    fit = lazy ? 'aspect-square object-cover' : '' // lazy: square chips (the fire close-ups), sized before they load
  const box = useRef<HTMLDivElement>(null),
    drag = useRef(false)
  /* a touch waits to see which way it goes: sideways moves the divider, up or down is left to scroll the page; a tap moves it there */
  const touch = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null) // moved: it became a drag
  if (!after) return null
  if (bad[after.src])
    return (
      <div
        className={`${className} grid aspect-square place-items-center rounded-r2 bg-s3 px-4 text-center text-2xs text-fg2`}
      >
        The picture of {shortDate(after.date)} is not available.
      </div>
    )
  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    setPos(Math.round(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))))
  }
  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2
    const to =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown'
        ? pos - step
        : e.key === 'ArrowRight' || e.key === 'ArrowUp'
          ? pos + step
          : e.key === 'PageDown'
            ? pos - 10
            : e.key === 'PageUp'
              ? pos + 10
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? 100
                  : null
    if (to == null) return
    e.preventDefault()
    setPos(Math.max(0, Math.min(100, to)))
  }
  /* on a narrow picture the latest pass's label moves to the foot, so the two labels never run into each other (click-through
     audit); each stays on one line */
  const label =
    'font-mono absolute top-2 max-w-[calc(100%-16px)] whitespace-nowrap rounded-r1 bg-black/75 px-2 py-1 text-2xs font-medium leading-none text-white'
  const nowAt = '@max-[279px]:top-auto @max-[279px]:bottom-2'
  /* fitted: hidden until its own size is known, so it never shows a frame at that size before it is fitted to the room */
  const place = lazy ? className : fitHeight ? `mx-auto w-full shrink-0 ${nat[0] ? '' : 'invisible'}` : 'mx-auto'
  if (!before)
    return frame(
      <div className={`@container relative ${place} overflow-hidden rounded-r2 bg-black`} style={{ maxWidth: cap }}>
        <img
          decoding="async"
          src={asset(after.src)}
          alt={`${what} of ${name}, ${shortDate(after.date)}`}
          loading={load}
          onError={fail(after.src)}
          onLoad={onNat}
          className={`block w-full ${fit}`}
        />
        <span className={`${label} right-2`}>
          {words[1]} · {shortDate(after.date)}
        </span>
      </div>,
    )
  return frame(
    <div
      ref={box}
      className={`@container relative ${place} cursor-ew-resize select-none overflow-hidden rounded-r2 bg-black`}
      style={{ touchAction: 'pan-y', maxWidth: cap }}
      onPointerDown={e => {
        if (e.button) return
        if (e.pointerType !== 'mouse') {
          touch.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }
          return
        }
        drag.current = true
        box.current?.setPointerCapture(e.pointerId)
        at(e)
      }}
      onPointerMove={e => {
        const t = touch.current
        if (t && !drag.current) {
          const dx = Math.abs(e.clientX - t.x),
            dy = Math.abs(e.clientY - t.y)
          if (dy > 8 && dy >= dx) {
            touch.current = null
            return
          } // a scroll: leave the divider alone
          if (dx > 8 && dx > dy) {
            drag.current = true
            t.moved = true
            try {
              box.current?.setPointerCapture(t.id)
            } catch {
              /* pointer gone */
            }
          } else return
        }
        if (drag.current) at(e)
      }}
      onPointerUp={e => {
        const t = touch.current
        if (t && !t.moved && !drag.current) at(e)
        drag.current = false
        touch.current = null
      }}
      onPointerCancel={() => {
        drag.current = false
        touch.current = null
      }}
    >
      <img
        decoding="async"
        src={asset(after.src)}
        alt={`${what} of ${name}, latest pass, ${shortDate(after.date)}`}
        draggable={false}
        loading={load}
        onError={fail(after.src)}
        onLoad={onNat}
        className={`pointer-events-none block w-full ${fit}`}
      />
      <img
        decoding="async"
        src={asset(before.src)}
        alt={`${what} of ${name}, earlier pass, ${shortDate(before.date)}`}
        draggable={false}
        loading={load}
        onError={fail(before.src)}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
      />
      <span className={`${label} left-2`}>
        {words[0]} · {shortDate(before.date)}
      </span>
      <span className={`${label} right-2 ${nowAt}`}>
        {words[1]} · {shortDate(after.date)}
      </span>
      <div
        className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.4)]"
        style={{ left: `${pos}%` }}
      >
        <span
          role="slider"
          tabIndex={0}
          aria-label="Compare the earlier and the latest pass"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pos}
          aria-valuetext={`${pos}% of the picture shows the earlier pass of ${shortDate(before.date)}, the rest the latest of ${shortDate(after.date)}`}
          onKeyDown={key}
          className="pointer-events-auto absolute left-1/2 top-1/2 h-[26px] w-[26px] -translate-x-1/2 pointer-coarse:h-11 pointer-coarse:w-11 -translate-y-1/2 rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,.5)] focus-visible:shadow-[0_0_0_3px_#000,0_0_0_5px_#fff] focus-visible:outline-none"
        />
      </div>
    </div>,
  )
}

/* ---------------------------------------------------------------- a base in the Ground page's detail pane */
/* The picked base on the contact sheet: its before-and-after slider, the count on each pass, why it is marked and the way on */
export function BasePeek({
  id,
  mb,
  go,
  place,
  prev,
  next,
}: {
  id: string
  mb?: MapBase
  go: Go
  place: ReactNode
  prev: () => void
  next: () => void
}) {
  const q = useBase(id)
  const b = q.data
  const [holdHead, headH] = useNoShrink<HTMLDivElement>('peek')
  const p: BasePart | undefined = b
    ? b.parts[
        Math.max(
          0,
          b.parts.findIndex(x => x.part === b.mainPart),
        )
      ]
    : undefined
  const pair: [Pic, Pic] | null = p?.images.marked
    ? [p.images.before, p.images.marked]
    : b?.images.radar
      ? [b.images.radarBefore, b.images.radar]
      : null
  const state = b?.state || mb?.state || 'nodata',
    name = b?.name || mb?.name || 'Base'
  const btn =
    'tap grid h-7 w-7 place-items-center rounded-r1 border border-edge text-fg2 hover:border-fg3 hover:text-fg'
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className="text-2xs text-fg3">{place}</span>
        <span className="flex gap-1">
          <button onClick={prev} aria-label="Previous base" className={btn}>
            <ChevronLeft size={13} />
          </button>
          <button onClick={next} aria-label="Next base" className={btn}>
            <ChevronRight size={13} />
          </button>
        </span>
      </div>
      {/* the name and its tags keep the room of the tallest seen, so stepping base to base does not move the picture under them */}
      <div ref={holdHead} style={headH} className="shrink-0">
        <h2 className="mt-1 text-lg font-semibold leading-tight tracking-tighter">{name}</h2>
        <div className="mt-1 flex flex-wrap gap-2">
          <Tag mark={baseMark(state)}>{baseWord(state)}</Tag>
          {(b?.type || mb?.kind) && <Tag>{KIND[b?.type || mb!.kind] || b?.type || mb?.kind}</Tag>}
          {(b?.side || mb?.side) && <Tag>{b?.side || mb?.side}</Tag>}
        </div>
      </div>
      {/* the picture takes the room the pane leaves, fitted inside it: it never runs over the count and the words under it, and
          nothing under it moves when it loads (click-through audit). It keeps 128 px; below that the pane scrolls. */}
      <div className="mt-2 flex min-h-32 flex-1 flex-col">
        {q.isPending ? (
          <Skeleton lines={4} />
        ) : pair ? (
          <Compare
            before={pair[0]}
            after={pair[1]}
            what="Sentinel-1 radar image"
            name={name.split(',')[0]}
            className="min-h-0"
            fitHeight
          />
        ) : mb?.thumb ? (
          <div className="overflow-hidden rounded-r2 bg-black">
            <img
              loading="lazy"
              decoding="async"
              src={asset(mb.thumb)}
              alt={`Latest radar image of ${name}`}
              className="block aspect-[2/1] w-full object-cover"
            />
          </div>
        ) : (
          <p className="rounded-r2 border border-dashed border-line2 px-3 py-6 text-center text-2xs text-fg3">
            No recent radar pass of this base.
          </p>
        )}
      </div>
      {p && (
        <div className="mt-2 grid shrink-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <p className="num text-xl font-medium leading-none">
            {p.now == null ? '–' : Math.round(p.now)}
            <span className="mt-1 block text-2xs font-normal text-fg3">
              {PART_TITLE[p.part] || p.what}, usual {p.usual == null ? '–' : Math.round(p.usual)}
            </span>
          </p>
          <PassChart
            p={p}
            hot={baseMark(p.state)}
            marked={p.state === 'out' || p.state === 'in' ? 2 : p.state === 'changed' ? 1 : 0}
          />
        </div>
      )}
      <p className="mt-2 shrink-0 text-xs leading-normal text-fg2">
        {whyText(b?.why || mb?.why || '') || 'No radar reading for this base yet.'}
      </p>
      <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2">
        <Lnk
          to={{ v: 'base', id }}
          go={go}
          className="inline-flex h-8 items-center rounded-r2 bg-sel px-3 text-xs font-medium text-selink"
        >
          Open the base
        </Lnk>
        {(b?.ll || mb?.ll) && (
          <a
            href={`https://browser.dataspace.copernicus.eu/?zoom=14&lat=${(b?.ll || mb!.ll)[1]}&lng=${(b?.ll || mb!.ll)[0]}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-2 rounded-r2 border border-line px-3 text-xs text-fg2 hover:bg-s2"
          >
            Copernicus Browser <ExternalLink size={12} aria-hidden />
          </a>
        )}
        <Keys className="ml-auto" items={[[['←', '→'], 'next base']]} />
      </div>
    </div>
  )
}
