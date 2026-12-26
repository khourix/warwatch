import { LiveCard } from '../pages/livecard'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useReplay } from '../app/replay'
import { countryOf } from '../app/pairs'
import { reducedMotion } from '../app/settings'
import {
  boardTheatres,
  chanceWord,
  countWord,
  dayWord,
  gatesSentence,
  NOW_WORD,
  parseGen,
  short,
  shortDate,
  summary,
  useCountries,
  useCountry,
  useCountryFiles,
  usePlaces,
  useSeries,
  useTheatre,
  wireName,
  type Brief,
  type BriefTheatre,
  type CountryFile,
  type LiveMap,
  type NowTier,
  type PlaceRef,
  type PlaceRow,
  type Question,
  type Route,
  type Tell,
  type Theatre,
  type TheatreMember,
} from '../data/data'
import { Explain, Lnk, NowMark, Shape, Spark } from '../components/ui'
import { ChartTable } from '../components/charttable'
import { EventList } from '../components/eventlist'
import { eventRows } from '../data/events'
import { DANGER_FULL, Meter } from '../components/meter'
import { useTravel } from '../components/pane'
import { NoSuch } from '../pages/notfound'
import { AirPicture, reports, watched } from '../pages/ground'
import { Card, CardNote, Fold, PageSection, PlacePage, useNear, type SectionRow, useHeadFocus } from './page'
import { AttacksCard, Bettors, NextFourWeeks } from './warning'
import { held, modelOn, SignalCards } from './theatresignals'
import { ChangedCard, NumbersCard, ReportsCard, SeaCard, SitesCard } from './theatreground'
import { FollowButton } from './parts'
import { Lamp, onSince } from './wires'
import { WhatHappened } from './history'
import { Squares } from './context'

type Go = (r: Route, replace?: boolean) => void
/* the country's own parts, on the page the two share; asked for with the country's file, so the page opens whole */
const country = () => import('./country')
const OfficialCards = lazy(() => country().then(m => ({ default: m.OfficialCards })))

/* The sections, in their order. Five have an address of their own, the ones a theatre's tabs had; the other two are places on the page
   and the address stays the theatre's. */
type Section = 'now' | 'signals' | 'sites' | 'sea' | 'events' | 'history' | 'who'
const WORD: Record<Section, string> = {
  now: 'Now',
  signals: 'Signals',
  sites: 'Sites',
  sea: 'At sea',
  events: 'Events',
  history: 'History',
  who: 'Who',
}
const TAB: Partial<Record<Section, string>> = {
  signals: 'signals',
  sites: 'ground',
  history: 'history',
  who: 'context',
}
const sectionOf = (tab?: string) =>
  (Object.entries(TAB) as [Section, string][]).find(([, t]) => t === tab)?.[0] ?? ('now' as const)

/* ---------------------------------------------------------------- Theatre */
/* A theatre's page: one scroll of cards in seven sections. Three kinds of theatre share it. Seventeen have signals, tripwires and a
   history of their own. Eight are newer and have none yet, so theirs are read country by country. Thirteen, of either kind, share their
   name with their one country: that country's page is this page (app/pairs.ts), with what is counted for the country alone said as such,
   never mixed in. */
export function TheatreView({
  id,
  tab,
  wire,
  of,
  brief,
  live,
  go,
  phone = false,
}: {
  id: string
  tab?: string
  /* the tripwire the page was opened at (What changed) */
  wire?: string
  /* the Signals section: the signals of the country alone */
  of?: 'country'
  brief: Brief
  live?: LiveMap
  go: Go
  phone?: boolean
}) {
  const row = useMemo(() => boardTheatres(brief).find(t => t.id === id), [brief, id])
  const q = useTheatre(row ? id : '')
  const twin = countryOf(id)
  const cq = useCountry(twin ?? '')
  const rp = useReplay()
  const t = q.data,
    c = twin ? cq.data : undefined
  const waiting = q.isPending || (!!twin && cq.isPending)
  useEffect(() => {
    if (twin) void country().catch(() => {})
  }, [twin])
  const travel = useTravel<HTMLHeadingElement>(id, reducedMotion()),
    focus = useHeadFocus(`theatre/${id}:${waiting}`)
  const pq = usePlaces(),
    places = pq.data?.places
  const [sites, lanes] = useMemo(() => {
    const join = (a: PlaceRef[] = [], b: PlaceRef[] = []) => [...a, ...b.filter(x => !a.some(y => y.id === x.id))]
    return [join(t?.sites, c?.sites), join(t?.lanes, c?.lanes)]
  }, [t, c])
  const bases = useMemo(() => watched(live, sites, id), [live, sites, id])
  const news = useMemo(() => reports(live, id), [live, id])
  /* a section with no address that was pressed last */
  const [pressed, setPressed] = useState<Section | null>(null)
  if (!row) {
    /* on the list of places but not in this run's early warnings: a page that could not be read, not one that does not exist */
    const listed = places?.find(p => p.k === 't' && p.id === id)?.n
    if (pq.isPending) return <Shape kind="theatre" />
    if (!listed) return <NoSuch kind="theatre" id={id} />
    return (
      <PlacePage
        data="theatre"
        name={listed}
        eyebrow="Theatre"
        section="now"
        onSection={() => {}}
        back={{ v: 'brief' }}
        go={go}
        state="failed"
        error={new Error('This run has no early warning for it')}
        retry={() => pq.refetch()}
        phone={phone}
      />
    )
  }
  const name = t?.name ?? row.name
  /* a newer theatre is in no region's list; its row names the region by id */
  const region = brief.regions.find(r => r.theatres.includes(id) || r.id === row.region)?.name || row.region || ''
  const core = t?.members
    ? t.members.filter(m => m.role === 'core').map(m => m.id)
    : (places ?? []).filter(p => p.k === 'c' && p.r === 'core' && p.in?.includes(id)).map(p => p.id)
  const status = t?.status === 'provisional' || t?.status === 'emerging' ? t.status : null
  /* one with nothing in it is left out; for the seventeen the rest are known before the file is here */
  const has: Record<Section, boolean> = {
    now: true,
    signals: true,
    sites: !row.newer || sites.length > 0,
    sea: lanes.length > 0,
    events: true,
    history: true,
    who: true,
  }
  const sections: SectionRow<Section> =
    waiting && row.newer ? [] : (Object.keys(WORD) as Section[]).filter(k => has[k]).map(k => [k, WORD[k]] as const)
  const at = tab && tab !== 'now' ? sectionOf(tab) : (pressed ?? 'now')
  const day = rp ? (rp.theatres[id] ?? null) : null
  return (
    <PlacePage
      data="theatre"
      name={name}
      eyebrow={`${twin ? 'Theatre and country' : 'Theatre'}${region ? `, ${region}` : ''}`}
      sub={<NowLine t={t ?? row} status={status} go={go} />}
      sections={sections}
      section={at}
      onSection={k => {
        setPressed(TAB[k] || k === 'now' ? null : k)
        go({ v: 'theatre', id, tab: TAB[k] }, true)
      }}
      anchor={wire ? 'wires' : of === 'country' ? 'alone' : undefined}
      back={{ v: 'brief' }}
      go={go}
      phone={phone}
      aside={<FollowButton id={id} name={name} />}
      state={waiting ? 'loading' : t ? 'ready' : 'failed'}
      error={q.error}
      retry={() => q.refetch()}
      headRef={el => {
        travel(el)
        focus.current = el
      }}
    >
      {t && (
        <>
          <PageSection k="now" label="Now">
            {rp ? (
              <DayCard
                t={t}
                day={{ day: rp.day, level: day?.level ?? null, wires: day?.wires ?? null }}
                brief={brief}
                live={live}
                go={go}
              />
            ) : t.warning ? (
              <NextFourWeeks w={t.warning} why={t.why} />
            ) : (
              <Card id="now" title="Next four weeks">
                <p className="font-serif text-md leading-snug text-fg">{summary(t, modelOn(brief, t))}</p>
              </Card>
            )}
            {!rp && <LiveCard brief={brief} th={t.id} />}
            <AttacksCard t={t} phone={phone} />
            {t.question && <QuestionCard q={t.question} phone={phone} />}
            {t.warning && <Bettors w={t.warning} />}
            {t.tells.length > 0 ? (
              <Wires t={t} row={row} wire={wire} c={c} />
            ) : (
              c && <OwnWires c={c} name={short(name)} alone />
            )}
          </PageSection>
          <PageSection k="signals" label="Signals">
            <SignalCards t={t} c={c} core={core} own={of === 'country'} brief={brief} phone={phone} go={go} />
          </PageSection>
          {has.sites && (
            <PageSection k="sites" label="Sites">
              {(sites.length > 0 || bases.length > 0 || !t.newer) && (
                <SitesCard id={id} bases={bases} sites={sites} brief={brief} live={live} go={go} />
              )}
              {!t.newer && live && <AirPicture id={id} t={t} live={live} />}
              <NumbersCard t={t} />
            </PageSection>
          )}
          {has.sea && (
            <PageSection k="sea" label="At sea">
              <SeaCard lanes={lanes} go={go} />
            </PageSection>
          )}
          <PageSection k="events" label="Events">
            <ChangedCard
              t={t}
              c={c}
              core={core}
              brief={brief}
              live={live}
              today={parseGen(brief.generated).toISOString().slice(0, 10)}
              go={go}
            />
            {!t.newer && <ReportsCard name={name} live={live} rows={news} />}
          </PageSection>
          <PageSection k="history" label="History">
            <WhatHappened
              events={t.events.length ? t.events : (c?.events ?? [])}
              through={brief.eventsThrough}
              warning={t.warning}
            />
            {!t.newer && <TestModel t={t} brief={brief} />}
          </PageSection>
          <PageSection k="who" label="Who">
            <Who t={t} c={c} core={core} places={places} go={go} />
            <Official t={t} />
            {c ? (
              <Suspense fallback={<Shape kind="rows" n={8} />}>
                <OfficialCards c={c} />
              </Suspense>
            ) : (
              <Countries ids={core} go={go} />
            )}
          </PageSection>
        </>
      )}
    </PlacePage>
  )
}

/* ---------------------------------------------------------------- the title */
/* what is happening there now, in the record's words; and, where the theatre is new, what that means */
function NowLine({
  t,
  status,
  go,
}: {
  t: Pick<BriefTheatre, 'now'> & Partial<Pick<Theatre, 'context' | 'contextChecked' | 'nowBy'>>
  status: 'provisional' | 'emerging' | null
  go: Go
}) {
  const rp = useReplay(),
    now = t.now as NowTier | null | undefined
  const [what, more] = (t.context ?? '').split(/: (.*)/)
  return (
    <>
      <p
        data-now={now ?? 'none'}
        title={
          rp
            ? undefined
            : now
              ? `${t.nowBy === 'members' ? 'Counted from recorded deaths and attacks' : 'Set by hand'}${t.contextChecked ? `, ${t.nowBy === 'members' ? 'to' : 'checked'} ${shortDate(t.contextChecked)}` : ''}. It never changes the early warning.`
              : 'No fighting or stand-off is on record for its core countries.'
        }
      >
        {rp ? (
          'What was happening there is not kept for past days.'
        ) : now ? (
          <>
            <NowMark now={now} word={false} className="mr-2" />
            <span className="text-happened">{what || NOW_WORD[now]}</span>
            {more && `. ${more[0].toUpperCase()}${more.slice(1)}`}
          </>
        ) : (
          'No fighting or stand-off on record'
        )}
      </p>
      {status && (
        <p data-status={status} className="mt-1 text-2xs text-fg3">
          {status === 'emerging'
            ? 'It opened on its own, after fighting there crossed a border, and closes after 60 calm days. '
            : 'It has no labelled history yet. '}
          <Lnk to={{ v: 'glossary', term: 'provisional' }} go={go} className="tap lnk text-fg2">
            What {status} means
          </Lnk>
        </p>
      )}
    </>
  )
}

/* ---------------------------------------------------------------- Now */
/* a past day keeps the level, the tripwires and what was recorded: the day in a sentence, its events, and which cards are its own */
function DayCard({
  t,
  day,
  brief,
  live,
  go,
}: {
  t: Theatre
  day: { day: string; level: string | null; wires: string[] | null }
  brief: Brief
  live?: LiveMap
  go: Go
}) {
  const lit = wiresOn(t, day.wires)
  const rows = useMemo(
    () => eventRows(brief.feed.filter(f => f.theatre === t.id)).filter(r => r.day === day.day),
    [brief.feed, t.id, day.day],
  )
  return (
    <Card id="now" title={`On ${shortDate(day.day)}`}>
      <p data-lead className="font-serif text-md leading-snug text-fg [text-wrap:pretty]">
        {daySummary(t.name, day.day, day.level, lit && lit.map(wireName), brief.warningSince)}
      </p>
      <div className="mt-3 border-t border-line pt-2">
        {rows.length ? (
          <EventList rows={rows} brief={brief} live={live} name={() => ''} here go={go} />
        ) : (
          <p className="text-xs text-fg2">Nothing was recorded here that day.</p>
        )}
      </div>
      <CardNote>
        {!!day.level &&
          !!brief.warningSince &&
          day.day < brief.warningSince &&
          `The early warning began on ${shortDate(brief.warningSince)}. Until then a theatre's level was that of its countries. `}
        The tripwires below are that day's. Everything else on this page is today's.
      </CardNote>
      <Lnk to={{ v: 'brief' }} go={go} className="tap lnk mt-3 inline-block text-xs">
        The whole world on {shortDate(day.day)}
      </Lnk>
    </Card>
  )
}
/* the theatre's tripwires lit at a replayed day's run (the ids contract.day_wires kept); null when that day was not kept */
function wiresOn(t: Theatre, ids: string[] | null): Tell[] | null {
  return ids && t.tells.filter(x => ids.includes(x.id))
}
function daySummary(
  name: string,
  day: string,
  level: string | null,
  wires: string[] | null,
  since?: string | null,
): string {
  const d = shortDate(day)
  const a = level
    ? `At the first run of ${d}, ${name} was ${level === 'Normal' ? 'steady' : `at ${dayWord(level, day, since)}`}.`
    : `${name} has no level for ${d}.`
  const b = !wires
    ? ` Which tripwires were on that day was not kept.`
    : wires.length
      ? ` ${countWord(wires.length)} ${wires.length === 1 ? 'tripwire was' : 'tripwires were'} on: ${wires.map(w => w.toLowerCase()).join(', ')}.`
      : ` No tripwire was on.`
  return a + b
}

/* The question a theatre is asked first (config.QUESTIONS), its answer and the line it was read from. It counts in no warning. */
function QuestionCard({ q, phone }: { q: Question; phone: boolean }) {
  const all = useSeries(q.series).data?.points
  const pts = useMemo(() => (all ?? []).filter(p => p[1] != null).slice(-180), [all])
  const what = q.label.replace(/\s*\([^)]*\)\s*$/, ''),
    by = (q.label.match(/\(([^)]*)\)\s*$/) || [])[1] || 'Source',
    usual = q.usual?.median
  return (
    <Card id="question" title={q.q}>
      <p className="font-serif text-md leading-snug text-fg [text-wrap:pretty]">
        <b className="font-medium">{q.word}</b> {q.say}
      </p>
      {pts.length > 1 && (
        <figure className="mt-3">
          <Spark
            v={pts.map(p => p[1])}
            w="fill"
            h={72}
            zero
            rule={usual ?? false}
            label={`${what}, from ${shortDate(pts[0][0])} to ${shortDate(pts[pts.length - 1][0])}: ${pts[pts.length - 1][1]} on the newest day${usual != null ? `, usually ${usual}` : ''}.`}
          />
          <figcaption aria-hidden className="mt-1 flex justify-between num text-2xs text-fg3">
            <span>{shortDate(pts[0][0].slice(0, 10))}</span>
            {usual != null && <span className="font-sans">dotted: usually {Math.round(usual)}</span>}
            <span>{shortDate(pts[pts.length - 1][0].slice(0, 10))}</span>
          </figcaption>
        </figure>
      )}
      <CardNote>
        {q.url ? (
          <a href={q.url} target="_blank" rel="noreferrer" className="tap lnk !text-fg3">
            {by}
          </a>
        ) : (
          by
        )}
        , newest on {shortDate(q.last.slice(0, 10))}. <Explain k="context">Context</Explain>, not part of the warning.
        {pts.length > 1 && (
          <>
            {' '}
            <ChartTable
              label={what}
              head={['Day', 'Count']}
              rows={[...pts].reverse().map(p => [p[0].slice(0, 10), p[1]] as [string, number | null])}
              phone={phone}
              flat
            />
          </>
        )}
      </CardNote>
    </Card>
  )
}

/* The tripwires: those that are on, each with what set it off and how often an event followed it before; the quiet ones behind a button.
   The one the page was opened at comes first. */
function Wires({ t: today, row, wire, c }: { t: Theatre; row: BriefTheatre; wire?: string; c?: CountryFile }) {
  const rp = useReplay(),
    day = rp?.theatres[today.id],
    unknown = !!day && !day.wires
  const tells = useMemo(() => {
    if (!day) return today.tells
    const on = new Set((wiresOn(today, day.wires) || []).map(x => x.id))
    return today.tells.map(x => ({ ...x, on: on.has(x.id), date: null, line: undefined }))
  }, [today, day])
  const lit = tells.filter(x => x.on),
    first = [...tells.filter(x => x.id === wire), ...lit.filter(x => x.id !== wire)],
    rest = tells.filter(x => !first.includes(x))
  /* the usual count on at a run here, from the days the record kept (brief.wires) */
  const usual = useMemo(() => {
    const v = (row.wires || [])
      .filter(([d]) => d < (row.wires?.[row.wires.length - 1]?.[0] ?? ''))
      .map(([, ids]) => ids.length)
      .sort((a, b) => a - b)
    return v.length >= 7 ? [v[0], v[v.length - 1]] : null
  }, [row])
  const rows = (list: Tell[]) =>
    list.map(x => <Wire key={x.id} x={x} unknown={unknown} day={rp?.day} asked={x.id === wire} />)
  return (
    <Card
      id="wires"
      title={<Explain k="tripwire">Tripwires</Explain>}
      figure={unknown ? `not kept for ${shortDate(rp!.day)}` : `${lit.length} of ${tells.length} on`}
    >
      {first.length > 0 && (
        <ul data-lit={lit.length || undefined} className="grid gap-3">
          {rows(first)}
        </ul>
      )}
      {!lit.length && !unknown && (
        <p className={`text-xs text-fg2 ${first.length ? 'mt-3' : ''}`}>None is on{rp ? '' : ' today'}.</p>
      )}
      {rest.length > 0 && (
        <Fold
          name="wires"
          closed={lit.length ? `The ${rest.length} that are quiet` : `All ${tells.length} tripwires`}
          open="Hide the quiet ones"
        >
          {() => (
            <ul data-rest className="mt-3 grid gap-3 border-t border-line pt-3">
              {rows(rest)}
            </ul>
          )}
        </Fold>
      )}
      {(usual || (c && !rp)) && !unknown && (
        <CardNote>
          {!rp && usual && `Usually ${usual[0] === usual[1] ? usual[0] : `${usual[0]} to ${usual[1]}`} are on. `}
          {c && !rp && <OwnWires c={c} name={short(today.name)} />}
        </CardNote>
      )}
    </Card>
  )
}
export const Wire = ({ x, unknown, day, asked }: { x: Tell; unknown: boolean; day?: string; asked: boolean }) => (
  <Lamp
    id={x.id}
    name={wireName(x)}
    says={x.says}
    on={x.on}
    unknown={unknown}
    since={
      x.line || (day ? `On at the run of ${shortDate(day)}` : x.date ? `Fired ${shortDate(x.date)}` : 'Fired this week')
    }
    /* its places' own record where it has one */
    past={x.placeRecord ?? (x.record && { episodes: x.record.episodes ?? 0, hits: x.record.hits ?? 0 })}
    whose={x.recordOf === 'places' ? ' at its places' : ''}
    asked={asked}
  />
)
/* the tripwires counted inside the country alone: on a shared page they are said apart from the theatre's, which watch its whole area */
function OwnWires({ c, name, alone = false }: { c: CountryFile; name: string; alone?: boolean }) {
  const seen = (c.tripwires ?? []).filter(x => x.on != null),
    on = seen.filter(x => x.on)
  if (!seen.length) return null
  const say = on.length ? (
    <>
      Counted inside {name} alone, {on.length} of {seen.length} {on.length === 1 ? 'is' : 'are'} on:{' '}
      {on.map(x => [x.short, onSince(x)].filter(Boolean).join(', ').toLowerCase()).join('; ')}.
    </>
  ) : seen.length === 1 ? (
    `Counted inside ${name} alone, the one tripwire watched there, ${seen[0].short.toLowerCase()}, is not on.`
  ) : (
    `Counted inside ${name} alone, none of the ${seen.length} watched is on.`
  )
  return alone ? (
    <Card id="wires" title={<Explain k="tripwire">Tripwires</Explain>} figure={`${on.length} of ${seen.length} on`}>
      <p className="text-xs leading-snug text-fg2">{say}</p>
    </Card>
  ) : (
    <span data-own-wires>{say}</span>
  )
}

/* ---------------------------------------------------------------- History */
/* the 30-day test model's line against its usual, folded: it sets no level until it has passed its checks */
function TestModel({ t, brief }: { t: Theatre; brief: Brief }) {
  const on = modelOn(brief, t)
  const rows = t.history.filter((x): x is [string, number, number, string] => x[1] != null && Number.isFinite(x[1]))
  if (rows.length < 2) return null
  const last = rows[rows.length - 1],
    p = t.chance?.p,
    pct = (x: number) => `${Math.round(x * 100)}%`
  return (
    <Card id="model" title={<Explain k="standing">The test model</Explain>} figure={`${last[1].toFixed(2)}× usual`}>
      <p className="text-xs leading-snug text-fg2">
        {p == null
          ? held(brief, t)
            ? 'The 30-day model has passed its checks overall but not yet for this theatre.'
            : 'The model gives no chance here today.'
          : `${on ? 'It' : 'A test, not a warning: it'} gives a ${pct(p)} chance in 30 days${t.chance.usual != null ? `, against a usual ${pct(t.chance.usual)}` : ''}.`}
      </p>
      <Fold name="model" closed={`Its line since ${shortDate(rows[0][0])}, and its checks`} open="Hide its line">
        {() => (
          <div className="mt-3">
            <Spark
              v={rows.map(x => x[1])}
              w="fill"
              h={48}
              variant="line"
              label={`The test model against its usual since ${shortDate(rows[0][0])}, from ${rows[0][1]} to ${last[1]} times the usual chance.`}
            />
            <CardNote>{gatesSentence(brief.model.gates, on)}</CardNote>
          </div>
        )}
      </Fold>
    </Card>
  )
}

/* ---------------------------------------------------------------- Who */
const ROLE: Record<TheatreMember['role'], string> = { core: 'Core', party: 'Party', neighbour: 'Neighbour' }
type Person = { id: string; name: string; role: string; now: NowTier | null; tw: number }
const PEOPLE = 6
/* Every country with a part in it: its role, what is happening there, its signals over 30 days and its standing danger, the chance of a
   serious escalation within 30 days, which belongs to a country and never to a theatre. The most dangerous is at the head. */
function Who({ t, c, core, places, go }: { t: Theatre; c?: CountryFile; core: string[]; places?: PlaceRow[]; go: Go }) {
  const [ref, near] = useNear<HTMLDivElement>()
  const files = useCountryFiles(near ? core : [])
  const chance = (id: string) => places?.find(p => p.k === 'c' && p.id === id)?.ch
  const members = t.members ?? [],
    mine = new Set(members.map(m => m.id))
  const all: Person[] = [
    ...members.map(m => ({ id: m.id, name: m.name, role: ROLE[m.role], now: m.now, tw: m.tw })),
    ...(c?.neighbours ?? [])
      .filter(n => !mine.has(n.id))
      .map(n => ({ id: n.id, name: n.name, role: 'Beside it', now: n.now ?? null, tw: 0 }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ]
  if (!all.length) return null
  const most = [...all].sort((a, b) => (chance(b.id) ?? -1) - (chance(a.id) ?? -1))[0],
    high = chance(most.id)
  const others = (c?.members ?? []).filter(m => m.theatre !== t.id)
  const line = (id: string) => files.find(f => f.data?.id === id)?.data?.reading
  const cols = 'grid grid-cols-[minmax(0,1fr)_56px_48px_36px] items-center gap-3'
  const rows = (list: Person[]) => (
    <ul>
      {list.map(p => {
        const ch = chance(p.id),
          rd = line(p.id),
          self = p.id === c?.id
        const body = (
          <>
            <span className="min-w-0">
              <span className="block text-xs leading-snug text-fg">{p.name}</span>
              <span className="flex flex-wrap items-baseline gap-x-2 text-2xs leading-snug text-fg3">
                {p.role}
                {p.now && <NowMark now={p.now} />}
                {p.tw > 0 && <span className="text-fg2">{p.tw === 1 ? '1 tripwire' : `${p.tw} tripwires`} on</span>}
              </span>
            </span>
            <span className="h-5">
              {rd?.shown && (
                <Spark
                  v={rd.trend.map(x => x[1])}
                  w={56}
                  h={20}
                  variant="trend"
                  label={`${p.name}: signals, 30 days`}
                />
              )}
            </span>
            {ch == null ? (
              <span className="col-span-2 text-right text-2xs text-fg3">not measured</span>
            ) : (
              <Meter share={ch / DANGER_FULL} fill="bg-risk">
                {chanceWord(ch)}
              </Meter>
            )}
          </>
        )
        const box = `${cols} -mx-2 min-h-10 rounded-r2 px-2 py-1 pointer-coarse:min-h-11`
        return (
          <li key={p.id} data-member={p.id} className="border-t border-line first:border-0">
            {self ? (
              <div className={box}>{body}</div>
            ) : (
              <Lnk
                to={{ v: 'country', id: p.id }}
                go={go}
                className={`${box} transition-colors duration-hover hover:bg-s3`}
              >
                {body}
              </Lnk>
            )}
          </li>
        )
      })}
    </ul>
  )
  return (
    <Card
      id="who"
      title="Who is involved"
      figure={high != null ? `highest danger ${chanceWord(high)}${all.length > 1 ? `, ${most.name}` : ''}` : undefined}
    >
      <div ref={ref} data-members>
        <div aria-hidden className={`${cols} mb-1 text-2xs text-fg3`}>
          <span />
          <span>30 days</span>
          <span className="col-span-2 text-right">danger</span>
        </div>
        {rows(all.slice(0, PEOPLE))}
        {all.length > PEOPLE && (
          <Fold name="who" closed={`All ${all.length} countries`} open={`Show only the first ${PEOPLE}`}>
            {() => <div className="border-t border-line">{rows(all.slice(PEOPLE))}</div>}
          </Fold>
        )}
      </div>
      <CardNote>
        The line is how <Explain k="unusual">unusual its signals</Explain> were, for the core countries. The bar is its{' '}
        <Explain k="buildup">standing danger</Explain>.
        {others.length > 0 && (
          <>
            {' '}
            {short(t.name)} also counts in {others.length === 1 ? 'the theatre of' : 'the theatres of'}{' '}
            {others.map((m, i) => (
              <span key={m.theatre}>
                {i > 0 && (i === others.length - 1 ? ' and ' : ', ')}
                <Lnk to={{ v: 'theatre', id: m.theatre }} go={go} className="tap lnk text-fg2">
                  {short(m.name)}
                </Lnk>
              </span>
            ))}
            .
          </>
        )}
      </CardNote>
    </Card>
  )
}

/* the official word: each government step, its value and its date */
function Official({ t }: { t: Theatre }) {
  if (!t.official.length) return null
  return (
    <Card id="official" title="Official voices" figure="as published">
      <ul className="grid gap-2">
        {t.official.map(o => (
          <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 text-xs leading-snug">
            <span className="min-w-0 text-fg [text-wrap:pretty]">
              {o.value.split(';')[0].replace(/^./, x => x.toUpperCase())}
              <span className="block text-2xs text-fg3">{o.name}</span>
            </span>
            <span className="num text-2xs leading-snug text-fg3">{shortDate(o.date)}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
/* its core countries' travel advice and official alerts, each a door to the country's page, where they are given in full */
function Countries({ ids, go }: { ids: string[]; go: Go }) {
  const all = useCountries(true).data?.countries
  const rows = ids.flatMap(id => all?.find(r => r.id === id) ?? [])
  if (!rows.length) return null
  return (
    <Card id="advice" title="Travel advice and alerts" figure="its core countries">
      <ul>
        {rows.map(r => (
          <li key={r.id} className="border-t border-line first:border-0">
            <Lnk
              to={{ v: 'country', id: r.id, tab: 'context' }}
              go={go}
              className="-mx-2 grid min-h-8 grid-cols-[minmax(0,1fr)_auto_6rem] items-center gap-3 rounded-r2 px-2 py-1 text-xs text-fg transition-colors duration-hover hover:bg-s3 pointer-coarse:min-h-11"
            >
              {r.name}
              <Squares
                level={r.advice}
                label={r.advice ? `highest travel advice level ${r.advice} of 4` : 'no travel advice'}
              />
              <span className="text-right text-2xs text-fg2">
                {r.alerts ? `${r.alerts} ${r.alerts === 1 ? 'alert' : 'alerts'} open` : 'No alert open'}
              </span>
            </Lnk>
          </li>
        ))}
      </ul>
    </Card>
  )
}
