import { useMemo, useState, useEffect, useRef } from 'react'
import { Flame, MapPin } from 'lucide-react'
import { focusOnMap } from '../map/sat'
import {
  asset,
  shortDate,
  short,
  heatColour,
  routeHref,
  useLiveMap,
  type Brief,
  type LiveMap,
  type Route,
  type MapBase,
  type MapFire,
  type LonLat,
} from '../data/data'
import { Tabs, Failed, Explain, Shape, Lnk, Door, Opening } from '../components/ui'
import { usePrefs, fmtDist } from '../app/settings'
import { rankBase, plainDates, fireWord, Compare, BasePeek } from './ground'
import { StatusFilter, ContactSheet, Pager, usePager, useArrowKeys, takeIntent, useMoreRight } from '../components/pane'

/* Ground: every watched base as a gallery, the unusual fires the imagery review checked on Sentinel-2, and what the map data
   holds near each sea chokepoint. Everything here reads map/live.json. */

type Go = (r: Route, replace?: boolean) => void
const CHANGED = ['out', 'in', 'changed']
/* One screen (proposal 8): Bases, Chokepoints and Heat are tabs of the page. Bases is a contact sheet: a status bar across the
   top counts every base by state and filters; the changed bases as ringed pictures; every base as a small tile grouped by theatre
   (dashed: no recent pass); the picked base in a pane on the right, where ← → move to the next. On a phone (proposal 23) it is one
   page: the changed bases as a grid of pictures, two rows of pictures per theatre with a count that opens that theatre, and a base
   opens as its own page. */
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const RING: Record<string, string> = { out: 'var(--z3)', in: 'var(--z3)', changed: 'var(--z2)' }
const STATES: { k: string; word: string; tone: string; open?: boolean; of: (b: MapBase) => boolean }[] = [
  { k: 'out', word: 'far fewer', tone: 'var(--z3)', of: b => b.state === 'out' },
  { k: 'in', word: 'far more', tone: 'color-mix(in srgb, var(--z3) 70%, var(--z2))', of: b => b.state === 'in' },
  { k: 'changed', word: 'changed since the last image', tone: 'var(--z2)', of: b => b.state === 'changed' },
  { k: 'normal', word: 'as usual', tone: 'var(--fg3)', of: b => b.state === 'normal' },
  { k: 'optical', word: 'optical only', tone: 'var(--cool)', of: b => b.state === 'optical' },
  {
    k: 'nodata',
    word: 'no recent pass',
    tone: 'transparent',
    open: true,
    of: b => !['out', 'in', 'changed', 'normal', 'optical'].includes(b.state),
  },
]
type GTab = 'bases' | 'chokepoints' | 'heat'
export function GroundView({
  brief,
  live,
  go,
  phone = false,
}: {
  brief: Brief
  live?: LiveMap
  go: Go
  phone?: boolean
}) {
  const lq = useLiveMap() // the same query the shell holds: here for its error
  const [tab, setTab] = useState<GTab>('bases')
  const [f, setF] = useState<string | null>(() => takeIntent('ground') ?? null)
  const [th, setTh] = useState<string>('all')
  const bases = live?.bases || []
  const inTh = useMemo(() => bases.filter(b => th === 'all' || b.theatres.includes(th)), [bases, th])
  const shown = useMemo(
    () =>
      inTh
        .filter(b => !f || (f === 'changed' ? CHANGED.includes(b.state) : STATES.find(s => s.k === f)!.of(b)))
        .sort((a, b) => rankBase(b) - rankBase(a) || a.name.localeCompare(b.name)),
    [inTh, f],
  )
  const changed = useMemo(
    () => inTh.filter(b => CHANGED.includes(b.state)).sort((a, b) => rankBase(b) - rankBase(a)),
    [inTh],
  )
  const groups = useMemo(
    () =>
      brief.theatres
        .map(t => ({
          id: t.id,
          label: short(t.name),
          tiles: shown.filter(
            b =>
              b.theatres[0] === t.id ||
              (!brief.theatres.some(x => x.id === b.theatres[0]) && b.theatres.includes(t.id)),
          ),
        }))
        .filter(g => g.tiles.length)
        .sort((a, b) => b.tiles.length - a.tiles.length),
    [brief, shown],
  )
  const order = useMemo(
    () => [
      ...changed.filter(b => shown.includes(b)),
      ...groups.flatMap(g => g.tiles).filter(b => !CHANGED.includes(b.state)),
    ],
    [changed, groups, shown],
  )
  const [pick, setPick] = useState<string | null>(null)
  const [strip, stripMore] = useMoreRight<HTMLUListElement>()
  const cur = pick && order.some(b => b.id === pick) ? pick : (order[0]?.id ?? null)
  const at = cur ? order.findIndex(b => b.id === cur) : -1
  const step = (d: number) => order.length && setPick(order[(at + d + order.length) % order.length].id)
  useArrowKeys(
    !phone && tab === 'bases' && order.length > 1,
    () => step(-1),
    () => step(1),
  )
  const ths = useMemo(
    () =>
      brief.theatres
        .map(t => [t.id, short(t.name), bases.filter(b => b.theatres.includes(t.id)).length] as const)
        .filter(x => x[2] > 0),
    [brief, bases],
  )
  const nChecks = useMemo(
    () => new Set((live?.fires || []).filter(x => x.images?.a).map(x => x.images!.a)).size,
    [live],
  )
  /* the opening (audit B4): what the ground shows today, worked out from map/live.json; the per-tab notes fold under it */
  const seen = bases.filter(b => b.thumb && b.state !== 'nodata').length,
    nCh = bases.filter(b => CHANGED.includes(b.state)).length
  const opening = live && (
    <Opening
      sentence={`${plural(bases.length, 'base is', 'bases are')} watched on satellite radar and ${seen} have a recent picture; ${nCh ? `${plural(nCh, 'base', 'bases')} changed at the last pass` : 'none changed at the last pass'}, and ${plural(nChecks, 'heat report was', 'heat reports were')} checked on Sentinel-2.`}
      how={
        <>
          Sentinel-1 radar passes most bases every two to three days, and a pass is compared with the base's own usual:
          a ring marks a base that changed. Heat from NASA VIIRS that looked unusual is checked on a Sentinel-2 picture
          for burnt ground. Chokepoints lists what the map data holds near each strait. A picture is evidence to look
          at, not a verdict.
        </>
      }
    />
  )
  const tabs = (
    <Tabs
      variant="seg"
      label="Ground"
      value={tab}
      onChange={setTab}
      tabs={[
        [
          'bases',
          <>
            Bases <span className="num font-normal">{bases.length}</span>
          </>,
        ],
        [
          'chokepoints',
          <>
            Chokepoints <span className="num font-normal">{live?.chokepoints?.length ?? 0}</span>
          </>,
        ],
        [
          'heat',
          <>
            Heat <span className="num font-normal">{nChecks}</span>
          </>,
        ],
      ]}
    />
  )
  const select = (
    <select
      value={th}
      onChange={e => setTh(e.target.value)}
      aria-label="Theatre"
      className="h-8 pointer-coarse:h-11 shrink-0 rounded-r2 border border-line bg-s1 px-2 text-xs text-fg"
    >
      <option value="all">All theatres</option>
      {ths.map(([id, n, c]) => (
        <option key={id} value={id}>
          {n} ({c})
        </option>
      ))}
    </select>
  )
  const curB = order.find(b => b.id === cur)
  const pane = cur && (
    <BasePeek
      id={cur}
      mb={curB}
      go={go}
      place={
        CHANGED.includes(curB?.state || '')
          ? `Changed, ${changed.findIndex(b => b.id === cur) + 1} of ${changed.length}`
          : `${at + 1} of ${order.length}`
      }
      prev={() => step(-1)}
      next={() => step(1)}
    />
  )
  const sheet = (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {changed.length > 0 && !f && (
        <section aria-label="Changed on radar" className="shrink-0">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="eyebrow">
              Changed on radar <b className="ml-1 text-fg">{changed.length}</b>
            </h2>
            <span className="text-2xs text-fg3">
              ring colour is the state · the picked base opens {phone ? 'over the sheet' : 'on the right'}
            </span>
          </div>
          <ul
            ref={strip}
            className={`flex gap-2 overflow-x-auto px-1 pb-1 pt-1 [scrollbar-width:thin] ${stripMore ? '[mask-image:linear-gradient(to_right,black_calc(100%-48px),transparent)]' : ''}`}
          >
            {changed.map(b => (
              <li key={b.id} className="w-[76px] shrink-0">
                <button
                  onClick={() => setPick(b.id)}
                  aria-pressed={cur === b.id}
                  className="group block w-full text-left"
                >
                  <span
                    className="block aspect-square overflow-hidden rounded-r1 bg-s3"
                    style={{ boxShadow: `0 0 0 2px ${RING[b.state]}${cur === b.id ? ', 0 0 0 4px var(--sel)' : ''}` }}
                  >
                    {b.thumb && (
                      <img
                        decoding="async"
                        src={asset(b.thumb)}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </span>
                  <span
                    className={`mt-1 block text-2xs leading-tight ${cur === b.id ? 'font-medium text-fg' : 'text-fg2'}`}
                  >
                    {b.name.split(/,| air base| Air Base| missile base| naval base/)[0]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section
        aria-label={`All ${shown.length} by theatre`}
        className="flex min-h-0 flex-1 flex-col border-t border-line pt-2"
      >
        <div className="mb-2 flex shrink-0 items-baseline justify-between gap-3">
          <h2 className="eyebrow">All {shown.length} by theatre</h2>
          <span className="flex items-center gap-3 text-2xs text-fg3">
            <span className="inline-flex items-center gap-2">
              <i className="h-2.5 w-2.5 rounded-r1 bg-s3" />
              usual
            </span>
            <span className="inline-flex items-center gap-2">
              <i className="h-2.5 w-2.5 rounded-r1 border border-dashed border-line2" />
              no recent pass
            </span>
          </span>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto pr-1">
          <ContactSheet
            groups={groups.map(g => ({
              label: g.label,
              tiles: g.tiles.map(b => ({
                id: b.id,
                name: b.name,
                img: b.thumb ? asset(b.thumb) : null,
                ring: RING[b.state],
                dashed: b.state === 'nodata' || !b.thumb,
              })),
            }))}
            picked={cur}
            onPick={id => setPick(id)}
            size={phone ? 24 : 26}
          />
        </div>
      </section>
    </div>
  )
  const body = !live ? (
    lq.isError ? (
      <Failed
        what="the map data"
        error={lq.error}
        retry={() => lq.refetch()}
        back={['Back to World', () => go({ v: 'brief' })]}
        className=""
      />
    ) : (
      <Shape kind="tiles" n={12} />
    )
  ) : tab === 'chokepoints' ? (
    <Chokepoints live={live} brief={brief} go={go} phone={phone} />
  ) : tab === 'heat' ? (
    <Heat live={live} brief={brief} go={go} phone={phone} />
  ) : (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <StatusFilter
        label="Bases by state"
        value={f}
        onChange={setF}
        parts={STATES.map(s => ({ k: s.k, n: inTh.filter(s.of).length, word: s.word, tone: s.tone, open: s.open }))}
      />
      {phone ? (
        <PhoneSheet changed={f ? [] : changed} groups={groups} go={go} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(360px,32%)] gap-3">
          <div className="flex min-h-0 flex-col rounded-r3 border border-line bg-s1 p-4">{sheet}</div>
          {/* on a short screen the pane scrolls rather than cut the words and the way on under the picture */}
          <aside
            aria-label="The picked base"
            className="scroll-thin min-h-0 overflow-y-auto rounded-r3 border border-line bg-s1 p-4"
          >
            {pane || (
              <p className="text-xs text-fg3">
                No base matches.{' '}
                {(f || th !== 'all') && (
                  <button
                    type="button"
                    className="tap lnk"
                    onClick={() => {
                      setF(null)
                      setTh('all')
                    }}
                  >
                    Clear the filter
                  </button>
                )}
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  )
  if (phone)
    return (
      <div className="px-3 pb-4 pt-3">
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="text-lg font-semibold leading-none tracking-tighter">Ground</h1>
          {tabs}
          {tab === 'bases' && <span className="ml-auto">{select}</span>}
        </div>
        {opening && <div className="mb-3">{opening}</div>}
        {body}
        <Door
          to={{ v: 'record' }}
          go={go}
          label="Record"
          sub="How WarWatch has done: the model's test and what it cannot see"
        />
      </div>
    )
  return (
    <div className={`flex h-full min-h-0 flex-col ${phone ? 'px-3 pb-2 pt-3' : 'px-5 pb-4 pt-4'}`}>
      <div className="mb-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className={`font-semibold leading-none tracking-tighter ${phone ? 'text-lg' : 'text-xl'}`}>Ground</h1>
        {tabs}
        {tab === 'bases' && <span className="ml-auto">{select}</span>}
      </div>
      {opening && <div className="-mt-1 mb-3 shrink-0">{opening}</div>}
      {body}
    </div>
  )
}

/* The phone's bases: the changed ones as a three-column grid of named pictures, then each theatre's bases as two rows of pictures
   with a count that opens that theatre's Ground tab. A picture opens its base as a page. Nothing slides sideways. */
type Group = { id: string; label: string; tiles: MapBase[] }
function PhoneSheet({ changed, groups, go }: { changed: MapBase[]; groups: Group[]; go: Go }) {
  const PER = 24 // one row of seven, each square over 44 px, on a phone (the rest hidden, the count links on), two rows of twelve on a tablet
  return (
    <div className="grid gap-4">
      {changed.length > 0 && (
        <section aria-label="Changed on radar">
          <h2 className="eyebrow mb-2">
            Changed on radar <b className="ml-1 text-fg">{changed.length}</b>
          </h2>
          <ul className="grid grid-cols-3 gap-x-2 gap-y-3 @min-[600px]:grid-cols-5">
            {changed.map(b => (
              <li key={b.id}>
                <Lnk to={{ v: 'base', id: b.id }} go={go} className="group block">
                  <span
                    className="block aspect-[4/3] overflow-hidden rounded-r1 bg-s3"
                    style={{ boxShadow: `0 0 0 2px ${RING[b.state]}` }}
                  >
                    {b.thumb && (
                      <img
                        decoding="async"
                        src={asset(b.thumb)}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </span>
                  <span className="mt-1 block text-2xs leading-tight text-fg">
                    {b.name.split(/,| air base| Air Base| missile base| naval base/)[0]}
                  </span>
                </Lnk>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Every base by theatre" className="border-t border-line pt-3">
        <h2 className="eyebrow mb-2">All {groups.reduce((a, g) => a + g.tiles.length, 0)} by theatre</h2>
        <div className="grid gap-3">
          {groups.map(g => (
            <div key={g.id}>
              <Lnk
                to={{ v: 'theatre', id: g.id, tab: 'ground' }}
                go={go}
                className="flex min-h-11 items-center justify-between gap-3 text-xs text-fg"
              >
                <b className="font-medium">{g.label}</b>
                <span className="text-fg2">
                  {g.tiles.length} {g.tiles.length === 1 ? 'base' : 'bases'} ›
                </span>
              </Lnk>
              <ul className="grid grid-cols-7 gap-2 @min-[600px]:grid-cols-12 @max-[599px]:[&>li:nth-child(n+8)]:hidden">
                {g.tiles
                  .filter(b => b.thumb && b.state !== 'nodata')
                  .slice(0, PER)
                  .map(b => (
                    <li key={b.id}>
                      <Lnk
                        to={{ v: 'base', id: b.id }}
                        go={go}
                        label={b.name}
                        className={`block aspect-square overflow-hidden rounded-r1 ${b.state === 'nodata' || !b.thumb ? 'border border-dashed border-line2' : 'bg-s3'}`}
                        style={{ boxShadow: RING[b.state] ? `0 0 0 2px ${RING[b.state]}` : undefined }}
                      >
                        {b.thumb && b.state !== 'nodata' && (
                          <img
                            src={asset(b.thumb)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover opacity-90"
                            onError={e => {
                              e.currentTarget.style.visibility = 'hidden'
                            }}
                          />
                        )}
                      </Lnk>
                    </li>
                  ))}
              </ul>
              {/* bases with no picture yet: one line that opens on a tap (audit V3) */}
              {(() => {
                const rest = g.tiles.filter(b => !b.thumb || b.state === 'nodata')
                return (
                  rest.length > 0 && (
                    <details className="mt-1">
                      <summary className="flex min-h-11 cursor-pointer items-center text-2xs text-fg3">
                        {rest.length} more {rest.length === 1 ? 'base' : 'bases'}, no pass yet
                      </summary>
                      <ul className="grid gap-1 pb-1">
                        {rest.map(b => (
                          <li key={b.id}>
                            <Lnk
                              to={{ v: 'base', id: b.id }}
                              go={go}
                              className="flex min-h-11 items-center text-xs text-fg2"
                            >
                              {b.name}
                            </Lnk>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )
                )
              })()}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

/* ---------------------------------------------------------------- heat checked on Sentinel-2 */
/* firereview.py measures the burnt ground (dNBR 0.27 or more) over the central kilometre between a clear picture before and after */
const VERDICT: Record<string, [string, string]> = {
  scar: ['Burn scar', 'at least 1 hectare of ground burnt'],
  unclear: ['Unclear', 'between 0.2 and 1 hectare burnt, or no clear picture from before'],
  none: ['No burn scar', 'under 0.2 hectares burnt'],
}
const openFire = (f: MapFire, go: Go) => {
  go({ v: 'map' })
  setTimeout(() => focusOnMap({ kind: 'fire', x: f }), 80)
}

/* one card per check: VIIRS sees a fire as several hot spots over days, and the review checks a cluster once, so the hot spots that
   share a picture are one check. A place can be checked more than once (on different days, or a neighbouring cluster): checks are
   counted apart from places, a place being the named site, else the cluster (its id in the picture's name, without the date) */
type Checked = { f: MapFire; spots: number; first: string; last: string; mw: number; day: string; place: string }
const checkDay = (src: string) => src.match(/_(\d{4}-\d{2}-\d{2})_a\.\w+$/)?.[1]
const clusterOf = (src: string) => src.replace(/^.*\//, '').replace(/_\d{4}-\d{2}-\d{2}_a\.\w+$/, '')
function Heat({ live, brief, go, phone }: { live: LiveMap; brief: Brief; go: Go; phone: boolean }) {
  const checks = useMemo(() => {
    const by = new Map<string, MapFire[]>()
    for (const f of live.fires || [])
      if (f.images && f.images.a && VERDICT[f.images.v]) by.set(f.images.a, [...(by.get(f.images.a) || []), f])
    return [...by.entries()]
      .map(([a, fs]): Checked => {
        const f = [...fs].sort((x, y) => y.score - x.score || y.mw - x.mw)[0],
          ds = fs.map(x => x.date).sort()
        return {
          f,
          spots: fs.length,
          first: ds[0],
          last: ds[ds.length - 1],
          mw: Math.max(...fs.map(x => x.mw)),
          day: checkDay(a) || ds[ds.length - 1],
          place: f.site || clusterOf(a),
        }
      })
      .sort((a, b) => b.last.localeCompare(a.last) || b.f.score - a.f.score)
  }, [live])
  const n = (v: string) => checks.filter(p => p.f.images!.v === v).length
  const places = new Set(checks.map(c => c.place)).size
  const spots = checks.reduce((a, p) => a + p.spots, 0)
  const [box, w] = useWidthOf()
  const per = phone ? 1 : Math.max(1, Math.floor((w + 16) / 288)) * 1
  const p = usePager(checks, phone ? Math.max(1, checks.length) : per)
  return (
    <section aria-labelledby="g-heat" className={phone ? 'flex flex-col' : 'flex min-h-0 flex-1 flex-col'}>
      <h2 id="g-heat" className="sr-only">
        Heat with a satellite picture
      </h2>
      {checks.length === 0 ? (
        <p className="mt-2 text-xs text-fg3">No unusual fire has a Sentinel-2 check in this data run.</p>
      ) : (
        <>
          <p className="shrink-0 max-w-[90ch] text-xs leading-normal text-fg2">
            {plural(checks.length, 'check', 'checks')} at {plural(places, 'place', 'places')} with unusual heat (
            {plural(spots, 'hot spot', 'hot spots')} seen by NASA VIIRS) compare a clear Sentinel-2 picture from after
            the fire with one from before, where there was one: {n('scar')} {n('scar') === 1 ? 'shows' : 'show'} a{' '}
            <Explain k="scar">burn scar</Explain>, {n('unclear')} {n('unclear') === 1 ? 'is' : 'are'} unclear and{' '}
            {n('none')} {n('none') === 1 ? 'shows' : 'show'} no burn scar. The verdict is an automatic reading, not a
            person's: it measures how much ground turned dark in short-wave infrared over the central kilometre. A burn
            scar shows that something burned, not what caused it.
          </p>
          <ul
            ref={box}
            className={`mt-3 grid content-start gap-4 ${phone ? '' : 'min-h-0 flex-1 overflow-hidden'}`}
            style={{ gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))` }}
          >
            {p.slice.map(({ f, spots, first, last, mw, day }) => {
              const im = f.images!,
                [v, means] = VERDICT[im.v],
                place = f.site ? `Near ${f.site}` : fireWord(f.class),
                th = brief.theatres.find(t => t.id === f.theatre)
              return (
                <li key={im.a} className="min-w-0 rounded-r3 border border-line bg-s1 p-3">
                  <Compare
                    before={im.b && im.bd ? { src: im.b, date: im.bd } : null}
                    after={{ src: im.a, date: im.ad || f.date }}
                    what="Sentinel-2 picture"
                    name={`${place}, ${shortDate(day)}`}
                    className=""
                    lazy
                    words={['Before', 'After']}
                  />
                  <div className="px-0.5 pt-2">
                    <h3 className="flex items-start gap-2 text-xs font-medium leading-snug text-fg">
                      <Flame
                        size={13}
                        aria-hidden
                        className="mt-0.5 shrink-0"
                        style={{ color: heatColour(f.score, f.class) }}
                      />
                      <span className="min-w-0">
                        {place}
                        <span className="num font-normal text-fg2">, {shortDate(day)}</span>
                      </span>
                    </h3>
                    <p className="num mt-0.5 text-2xs text-fg3">
                      {[
                        th ? short(th.name) : '',
                        first === last
                          ? first === day
                            ? ''
                            : `seen ${shortDate(first)}`
                          : `seen ${shortDate(first)} to ${shortDate(last)}`,
                        `${spots > 1 ? 'strongest ' : ''}${Math.round(mw)} MW`,
                        spots > 1 ? plural(spots, 'hot spot', 'hot spots') : f.night ? 'night' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <p className="mt-1 text-2xs leading-normal text-fg">
                      <b className="font-medium">{v}</b>
                      <span className="text-fg2">: {means}.</span>
                    </p>
                    {f.why && <p className="mt-1 line-clamp-3 text-2xs leading-normal text-fg3">{plainDates(f.why)}</p>}
                    <a
                      href={routeHref({ v: 'map' })}
                      onClick={e => {
                        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                        e.preventDefault()
                        openFire(f, go)
                      }}
                      className="lnk mt-1 inline-block text-2xs"
                    >
                      Show it on the map
                    </a>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="mt-2 flex shrink-0 items-center justify-between gap-3">
            <p className="text-2xs text-fg3">Pictures 2.5 km across. Contains modified Copernicus Sentinel data.</p>
            {!phone && <Pager {...p} label="checks" keys />}
          </div>
        </>
      )}
    </section>
  )
}

/* ---------------------------------------------------------------- chokepoints */
/* counts of what the map data holds near each strait, within NM nautical miles: the hubs' sampling circles are 120 to 250 nm
   (config.HUBS), and 150 nm reaches the approaches without taking in the next strait */
const NM = 150
const nmBetween = (a: LonLat, b: LonLat) => {
  const R = 3440.065,
    r = Math.PI / 180,
    dLat = (b[1] - a[1]) * r,
    dLon = (b[0] - a[0]) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
const openPlace = (ll: LonLat, go: Go) => {
  go({ v: 'map' })
  setTimeout(() => focusOnMap({ kind: 'place', ll, zoom: 5.6 }), 80)
}

function Chokepoints({ live, brief, go, phone }: { live: LiveMap; brief: Brief; go: Go; phone: boolean }) {
  const rows = useMemo(
    () =>
      (live.chokepoints || []).map(c => {
        const near = <T extends { ll: LonLat | null }>(xs: T[] | undefined) =>
          (xs || []).filter(x => x.ll && nmBetween(c.ll, x.ll) <= NM)
        const dark = near(live.darkShips)
        /* dark ships and loitering come only from Global Fishing Watch's waters boxes: outside them a 0 would read as calm, so those
       rows are left out and a line says they are not covered (data without the flag: not covered) */
        const gfw = c.gfw === true
        return {
          c,
          gfw,
          counts: [
            [near(live.ships).length, 'military and coast-guard ships', ''],
            ...(gfw
              ? [
                  [
                    dark.reduce((s, x) => s + (x.count || 0), 0),
                    'ships dark on radar',
                    dark.length ? `in ${plural(dark.length, 'radar area', 'radar areas')}` : '',
                  ],
                  [near(live.loitering).length, 'loitering carrier vessels', ''],
                ]
              : []),
            [near(live.warnings).length, 'sea warnings', ''],
            [near(live.incidents).length, 'news reports', '(unverified)'],
          ] as [number, string, string][],
        }
      }),
    [live],
  )
  const { units } = usePrefs().prefs
  if (!rows.length) return null
  return (
    <section aria-labelledby="g-choke" className={phone ? 'flex flex-col' : 'flex min-h-0 flex-1 flex-col'}>
      <h2 id="g-choke" className="sr-only">
        Chokepoints
      </h2>
      <p className="shrink-0 max-w-[110ch] text-xs leading-normal text-fg2">
        What the map data holds within {fmtDist(NM, units)} of each strait or canal. These are counts now, with no usual
        level to compare them with yet, so none of them is marked as unusual.
        <span className="mt-1 block text-2xs text-fg3">
          Military and coast-guard ships: US Navy positions from USNI News (approximate, weekly) and military or
          law-enforcement ships heard on AIS. Dark ships and loitering carrier vessels are from Global Fishing Watch,
          about five days behind, and only in the waters it is asked about. Sea warnings are NGA navigational warnings.
          News reports are unverified.
        </span>
      </p>
      <ul
        className={`mt-3 grid gap-3 ${phone ? 'grid-cols-1' : 'min-h-0 flex-1 grid-cols-4 content-start overflow-y-auto'}`}
      >
        {rows.map(({ c, gfw, counts }) => {
          const th = brief.theatres.find(t => t.id === c.theatre),
            empty = counts.every(x => !x[0])
          return (
            <li key={c.name} className="flex flex-col rounded-r3 border border-line bg-s1 px-4 pb-3 pt-3">
              <h3 className="text-sm font-medium text-fg">{c.name}</h3>
              <p className="text-2xs text-fg3">
                {th ? short(th.name) : ''}
                {th ? ' · ' : ''}within {fmtDist(NM, units)}
              </p>
              {empty ? (
                <p className="mt-2 text-2xs text-fg3">Nothing in the map data within {fmtDist(NM, units)} now.</p>
              ) : (
                <dl className="mt-2">
                  {counts.map(([n, what, src]) => (
                    <div
                      key={what}
                      className="flex items-baseline justify-between gap-3 border-t border-line py-1 first:border-0"
                    >
                      <dt className="min-w-0 text-2xs leading-snug text-fg2">
                        {what === 'ships dark on radar' ? (
                          <Explain k="dark">ships dark on radar</Explain>
                        ) : what === 'loitering carrier vessels' ? (
                          <Explain k="loiter">loitering carrier vessels</Explain>
                        ) : (
                          what
                        )}
                        {src && <span className="text-fg3"> {src}</span>}
                      </dt>
                      <dd className="num shrink-0 text-md font-medium text-fg">{n}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {!gfw && (
                <p className="mt-1 text-2xs leading-normal text-fg3">Dark ships and loitering are not covered here.</p>
              )}
              <span className="flex-1" />
              <a
                href={routeHref({ v: 'map' })}
                onClick={e => {
                  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                  e.preventDefault()
                  openPlace(c.ll, go)
                }}
                className="lnk mt-2 inline-flex items-center gap-1 self-start text-2xs"
              >
                <MapPin size={12} aria-hidden />
                Show on the map
              </a>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/* the width of a list, kept as it resizes, so a page holds as many cards as fit across */
function useWidthOf(): [React.RefObject<HTMLUListElement | null>, number] {
  const ref = useRef<HTMLUListElement>(null),
    [w, setW] = useState(1100)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const f = () => setW(el.clientWidth)
    f()
    const ro = new ResizeObserver(f)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}
