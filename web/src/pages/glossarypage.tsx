import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { Search, Play, ArrowLeft } from 'lucide-react'
import { TERMS, ORDER, type TermKey } from '../data/glossary'
import { BoardRow } from './board'
import { byStatus } from '../data/list'
import { Lnk, NowMark, Door, Opening } from '../components/ui'
import { LightPanel, Keys } from '../components/pane'
import { GRADE_WORD, GRADE_SAYS, gradeAll, gradeClass, type Grade } from '../data/grade'
import {
  useTheatre,
  useLiveMap,
  briefTells,
  routeHref,
  short,
  shortDate,
  NOW_WORD,
  boardTheatres,
  levelVar,
  levelWord,
  warnWord,
  type Brief,
  type Level,
  type Route,
  type Now,
} from '../data/data'
import { NAME, FORMER } from '../data/brand'
import { laneOn } from '../data/livelane'

/* The Guide on one screen (proposal 10): an index on the left with a search, and the part picked on the right. "How to read it"
   is a live row of World's list with five callouts (pointing at a callout lights its part in the row), the two scales with the chance each
   step starts at and how many places stand on it, the three Now marks, the tripwire light panel and the evidence grades on a real report. A word opens in place. The
   tour plays again from here. Every term keeps its address (#sd, #tripwire), so a link or the search opens it. */
type Go = (r: Route) => void
export function GlossaryView({
  go,
  term,
  brief,
  phone = false,
}: {
  go: Go
  term?: string
  brief?: Brief
  phone?: boolean
}) {
  const [q, setQ] = useState('')
  const at = term && (term in TERMS || term === 'keys' || term === 'sources') ? term : 'read'
  const [index, setIndex] = useState(!term || term === 'read')
  useEffect(() => {
    if (term) setIndex(false)
  }, [term])
  /* the phone's page starts at the top for each part it opens */
  useEffect(() => {
    if (phone) document.querySelector('[data-phone-scroll]')?.scrollTo({ top: 0 })
  }, [at, index, phone])
  const terms = useMemo(
    () => ORDER.filter(k => !q || `${TERMS[k].term} ${TERMS[k].says}`.toLowerCase().includes(q.toLowerCase().trim())),
    [q],
  )
  const pick = (k: string) => go({ v: 'glossary', term: k })
  const item = (k: string, label: ReactNode, aside?: ReactNode) => (
    <li key={k}>
      <a
        href={routeHref({ v: 'glossary', term: k })}
        onClick={e => {
          e.preventDefault()
          pick(k)
          setIndex(false)
        }}
        aria-current={at === k ? 'true' : undefined}
        className={`flex min-h-8 pointer-coarse:min-h-11 max-[899px]:min-h-11 items-center justify-between gap-2 rounded-r2 px-3 py-1 text-sm transition-colors duration-hover ${at === k ? 'bg-s3 font-medium text-fg' : 'text-fg2 hover:bg-s2 hover:text-fg'}`}
      >
        {label}
        {aside}
      </a>
    </li>
  )
  const nav = (
    <nav aria-label="Guide index" className="flex h-full min-h-0 flex-col">
      <h1 className={`font-semibold leading-none tracking-tighter ${phone ? 'text-lg' : 'text-xl'}`}>Guide</h1>
      {/* the opening (audit B4) */}
      <Opening
        className="mt-2"
        sentence={`${ORDER.length} words and numbers ${NAME} uses, each in one plain sentence, with where it comes from, and every source with its licence.`}
        how={
          <>
            Pick a word to read what it means, where it comes from and how it moves. A word with a dotted underline
            anywhere in {NAME} opens its entry here; ? opens this guide from any page. {NAME} was called {FORMER} until
            December 2026.
          </>
        }
      />
      <label className="mt-3 flex h-9 max-[899px]:h-11 shrink-0 items-center gap-2 rounded-r2 border border-line bg-s1 px-3 focus-within:border-line2">
        <Search size={14} className="text-fg3" aria-hidden />
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Find a word"
          aria-label="Find a word in the guide"
          className="w-full bg-transparent text-sm outline-none placeholder:text-fg3"
        />
      </label>
      <div className="scroll-thin mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
        {!q && (
          <>
            <p className="eyebrow mb-1 px-3">Start here</p>
            <ul>
              {item('read', 'How to read it')}
              <li>
                <button
                  onClick={() => dispatchEvent(new Event('ww-tour'))}
                  className="flex min-h-8 pointer-coarse:min-h-11 max-[899px]:min-h-11 w-full items-center justify-between rounded-r2 px-3 text-left text-sm text-fg2 hover:bg-s2 hover:text-fg"
                >
                  Take the tour
                  <Play size={12} aria-hidden />
                </button>
              </li>
              {item('keys', 'Keyboard')}
            </ul>
          </>
        )}
        <p className="eyebrow mb-1 mt-4 px-3">Words and numbers</p>
        <ul>
          {terms.map(k => item(k, TERMS[k].term))}
          {!terms.length && (
            <li className="px-3 py-2 text-xs text-fg3">
              No word matches.{' '}
              <button type="button" className="tap lnk" onClick={() => setQ('')}>
                Clear the search
              </button>
            </li>
          )}
        </ul>
        {!q && (
          <>
            <p className="eyebrow mb-1 mt-4 px-3">Sources and credits</p>
            <ul>{item('sources', 'Every source and its licence')}</ul>
          </>
        )}
      </div>
    </nav>
  )
  const page =
    at === 'read' ? (
      <Read brief={brief} go={go} phone={phone} />
    ) : at === 'keys' ? (
      <KeysPart />
    ) : at === 'sources' ? (
      <Sources />
    ) : (
      <Term k={at as TermKey} go={go} />
    )
  /* the phone: the page reads down and ends with a door to the next part of the Guide (proposal 24) */
  const seq = ['read', ...ORDER, 'sources'],
    nx = seq[seq.indexOf(at) + 1]
  const nxName = nx === 'sources' ? 'Every source and its licence' : nx ? TERMS[nx as TermKey]?.term : null
  if (phone)
    return (
      <div className="flex flex-col px-3 pb-4 pt-3">
        {index ? (
          nav
        ) : (
          <>
            <button
              onClick={() => setIndex(true)}
              className="tap mb-2 inline-flex h-9 shrink-0 items-center gap-2 self-start text-xs text-fg2"
            >
              <ArrowLeft size={14} aria-hidden />
              Guide index
            </button>
            <div className="pb-1">{page}</div>
            {nx && nxName ? (
              <Door to={{ v: 'glossary', term: nx }} go={go} label={nxName} sub="Next in the Guide" />
            ) : (
              <Door to={{ v: 'brief' }} go={go} label="World" sub="Back to the list" />
            )}
          </>
        )}
      </div>
    )
  return (
    /* the word list narrows on a tablet so the page beside it keeps room for its cards (click-through audit) */
    <div className="grid h-full min-h-0 grid-cols-[clamp(240px,22vw,320px)_minmax(0,1fr)]">
      <div className="min-h-0 border-r border-line px-4 pb-3 pt-5">{nav}</div>
      <div className="@container scroll-thin min-h-0 overflow-y-auto px-5 pb-4 pt-4">{page}</div>
    </div>
  )
}

/* ---------------------------------------------------------------- how to read it */
const CALLOUTS: [string, string, string][] = [
  ['1', 'Now', 'Filled square: war. Half filled: strikes. Outline: tension.'],
  ['2', 'Theatre', 'An amber dot and its count: tripwires that fired this week. A bookmark: you follow it.'],
  ['3', 'Trend', 'Attacks each month, the last 18 months. Each theatre is on its own scale.'],
  [
    '4',
    'Against its usual',
    'Attacks in the last four weeks over the usual four. A theatre flaring up, or with a warning, gives both counts under its name.',
  ],
  [
    '5',
    'Next four weeks',
    'The early warning, and its chance where it has one. Rest on the row to read what it is based on.',
  ],
]
/* the two scales, highest first, each with the chance its steps start at: warning.py (WATCH, LINE) and theatrelife.CHANCE_LINES */
const WARNING_ROWS: [Level, string][] = [
  ['Critical', 'attacks have jumped'],
  ['Elevated', '15% or more'],
  ['Watch', '5% to 15%'],
  ['Normal', 'below 5%'],
]
const DANGER_ROWS: [Level, string][] = [
  ['Critical', '9.9% or more'],
  ['Elevated', '2.7% to 9.9%'],
  ['Watch', '1.0% to 2.7%'],
  ['Normal', 'below 1.0%'],
]
const NOW_SAYS: Record<Now, string> = {
  war: 'open fighting',
  strikes: 'attacks, short of war',
  tension: 'a stand-off, or little fighting',
}
function Read({ brief, go, phone }: { brief?: Brief; go: Go; phone: boolean }) {
  /* the part of the live row that is lit: the one pointed at, or the one pressed, which stays */
  const [over, setOver] = useState<string | null>(null),
    [pick, setPick] = useState<string | null>(null)
  const lit = over ?? pick
  const top = brief ? [...brief.theatres].sort((a, b) => (b.score ?? -1) - (a.score ?? -1))[0] : undefined
  const most = brief
    ? [...brief.theatres].sort((a, b) => b.tellsOn - a.tellsOn || (b.score ?? -1) - (a.score ?? -1))[0]
    : undefined
  const lead = most || top
  /* the live row: the first of the list, whose row says the most */
  const row = brief ? boardTheatres(brief).sort(byStatus)[0] : undefined
  const tq = useTheatre(lead?.id || '')
  const counts = brief?.countries?.now
  const live = useLiveMap().data
  const report = useMemo(() => {
    if (!live) return null
    const g = gradeAll(live.incidents)
    const x =
      live.incidents
        .filter(x => x.t)
        .sort((a, b) => (b.d || '').localeCompare(a.d || ''))
        .find(x => g.get(x) === 'official') || live.incidents[0]
    return x ? { x, g: g.get(x) || ('single' as Grade) } : null
  }, [live])
  /* every theatre on the board, the newer ones too: World counts all of them */
  const all = brief ? boardTheatres(brief) : []
  const nows = (['war', 'strikes', 'tension'] as Now[]).map(k => [k, all.filter(t => t.now === k).length] as const)
  const tiles = 'rounded-r3 border border-line bg-s1 px-4 pb-3 pt-3'
  return (
    <div className="grid gap-4">
      <section id="read" aria-labelledby="read-h">
        <p className="eyebrow">How to read it</p>
        <h2
          id="read-h"
          className={`mt-1 max-w-[60ch] font-serif font-normal leading-snug text-fg [text-wrap:pretty] ${phone ? 'text-md' : 'text-lg'}`}
        >
          Every place tells you three things. <b className="font-semibold">Now</b> says what is already happening there.{' '}
          <b className="font-semibold">Next four weeks</b> is the early warning: whether things look likely to get worse
          soon. <b className="font-semibold">Standing danger</b> is how dangerous a country is at any time.
        </h2>
      </section>
      {row && brief && (
        <section className={tiles} aria-label="A row of the list, live">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="cardhead">A row of the list, live: {short(row.name)} today</h3>
            <span className="text-2xs text-fg3">point at a part, or press it, and it lights up in the row</span>
          </div>
          <div data-lit={lit ?? undefined} className="guide-row overflow-hidden rounded-r2 border border-line2 bg-s2">
            <BoardRow t={row} i={0} rise={false} on={false} at={false} go={go} day={null} flow={phone} />
          </div>
          <div
            role="group"
            aria-label="The parts of a row"
            className={`mt-3 grid gap-3 ${phone ? 'grid-cols-1' : 'grid-cols-2 @min-[820px]:grid-cols-5'}`}
          >
            {CALLOUTS.map(([k, h, says], i) => (
              <button
                key={k}
                type="button"
                onPointerEnter={() => setOver(k)}
                onPointerLeave={() => setOver(null)}
                onFocus={() => setOver(k)}
                onBlur={() => setOver(null)}
                onClick={() => setPick(pick === k ? null : k)}
                aria-pressed={pick === k}
                className={`block self-start rounded-r2 px-2 py-1 text-left transition-colors duration-hover ${lit === k ? 'bg-s3' : ''}`}
              >
                <span
                  className={`grid h-5 w-5 place-items-center rounded-full border text-2xs font-medium ${lit === k ? 'border-sel bg-sel text-selink' : 'border-fg3 text-fg'}`}
                >
                  {i + 1}
                </span>
                <b className="mt-1 block text-xs font-medium text-fg">{h}</b>
                <span className="mt-0.5 block text-2xs leading-normal text-fg2">{says}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {/* three cards side by side only where each keeps room for its words; two, with the third under them, on a tablet */}
      <div
        className={`grid gap-3 ${phone ? 'grid-cols-1' : 'grid-cols-1 @min-[560px]:grid-cols-2 @min-[960px]:grid-cols-3 @min-[560px]:@max-[959px]:[&>*:nth-child(3)]:col-span-2'}`}
      >
        {brief && (
          <section className={tiles} aria-label="The two scales">
            <Scale
              title="Next four weeks: early warning"
              says="A theatre's chance of a flare-up in the next four weeks. Amber, orange and red mean this and nothing else."
              aside="theatres"
              rows={WARNING_ROWS.map(([l, range]) => [
                warnWord(l),
                range,
                String(all.filter(t => t.level === l).length),
                { background: levelVar(l) },
              ])}
              more={
                <Lnk to={{ v: 'glossary', term: 'warning' }} go={go} className="lnk">
                  How it works
                </Lnk>
              }
            />
            <Scale
              className="mt-4"
              title="Standing danger"
              says="A country's chance of a serious escalation within 30 days. Always violet, and stronger the higher it is."
              aside="countries"
              rows={DANGER_ROWS.map(([l, range], i) => [
                levelWord(l),
                range,
                l === 'Normal' ? 'all others' : counts ? String(counts[l]) : '',
                l === 'Normal'
                  ? { background: 'var(--fg3)' }
                  : { background: `color-mix(in srgb, var(--risk) ${[100, 66, 38][i]}%, var(--land))` },
              ])}
              more={
                <Lnk to={{ v: 'glossary', term: 'buildup' }} go={go} className="lnk">
                  How it works
                </Lnk>
              }
            />
          </section>
        )}
        <section className={tiles} aria-label="Now marks and tripwires">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="cardhead">Now: three marks</h3>
            <span className="text-2xs text-fg3">of {all.length} theatres</span>
          </div>
          <ul className="mb-4 mt-1">
            {nows.map(([k, n]) => (
              <li key={k} className="grid grid-cols-[14px_64px_minmax(0,1fr)_auto] items-center gap-2 py-1 text-xs">
                <NowMark now={k} word={false} />
                <b className="font-medium text-fg">{NOW_WORD[k]}</b>
                <span className="text-fg2">{NOW_SAYS[k]}</span>
                <span className="num text-fg3">{n}</span>
              </li>
            ))}
          </ul>
          <h3 className="cardhead mb-2">Tripwires</h3>
          {tq.data ? (
            <>
              <LightPanel tells={tq.data.tells} cols={4} small />
              <p className="mt-1 text-2xs text-fg3">
                {tq.data.name} today, {tq.data.tells.filter(x => x.on).length} of {tq.data.tells.length} on
              </p>
            </>
          ) : (
            lead && (
              <>
                <LightPanel tells={briefTells(lead.tellsLit)} cols={4} small />
                <p className="mt-1 text-2xs text-fg3">
                  {lead.name} today, {lead.tellsOn} of {lead.tellsTotal} lit
                </p>
              </>
            )
          )}
          <p className="mt-2 text-2xs leading-normal text-fg2">
            Twelve fixed rules per theatre. A light is on when its rule was met in the last 7 days. A lit tripwire is a
            reason to look closer, not a forecast.
          </p>
          <Lnk to={{ v: 'glossary', term: 'tripwire' }} go={go} className="lnk mt-1 inline-block text-2xs">
            More on tripwires
          </Lnk>
        </section>
        <section className={tiles} aria-label="Evidence grades">
          <h3 className="cardhead mb-2">Evidence grades on reports</h3>
          <dl className="grid grid-cols-[104px_minmax(0,1fr)] items-center gap-x-3 gap-y-1">
            {(['official', 'corroborated', 'single', 'claim'] as Grade[]).map(g => (
              <div key={g} className="contents">
                <dt>
                  <span className={gradeClass(g)}>{GRADE_WORD[g]}</span>
                </dt>
                <dd className="text-2xs leading-snug text-fg2">{GRADE_SAYS[g]}</dd>
              </div>
            ))}
          </dl>
          {report && (
            <>
              <h3 className="cardhead mb-1 mt-3">On a real report</h3>
              <div className="rounded-r2 border border-line bg-s2 px-3 py-2">
                <p className="flex flex-wrap items-center gap-2 text-2xs text-fg3">
                  <span className={gradeClass(report.g)}>{GRADE_WORD[report.g]}</span>
                  {[report.x.d && shortDate(report.x.d.slice(0, 10)), report.x.loc].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-1 text-xs leading-snug text-fg">{(report.x.t || '').replace(/ - [^-]*$/, '')}</p>
              </div>
            </>
          )}
          <p className="mt-2 text-2xs text-fg3">Graded by source, not checked by {NAME}.</p>
        </section>
      </div>
      <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-r3 border border-line bg-s1 px-4 py-2">
        <button
          onClick={() => dispatchEvent(new Event('ww-tour'))}
          className="tap grid h-9 w-9 place-items-center rounded-full bg-sel text-selink"
          aria-label="Take the tour"
        >
          <Play size={14} fill="currentColor" className="translate-x-px" />
        </button>
        <p className="text-sm">
          <b className="font-medium">Take the tour</b>{' '}
          <span className="text-fg2">· four steps on the real screen, under a minute</span>
        </p>
        <Keys
          className="ml-auto"
          items={[
            [['?'], 'this guide'],
            [['⌘K'], 'search'],
            [['↑', '↓'], 'theatres'],
            [['←', '→'], 'days'],
            [['Esc'], 'back'],
          ]}
        />
      </section>
    </div>
  )
}

/* one scale: what it measures, and its steps from the highest with where each starts and how many places stand there today */
function Scale({
  title,
  says,
  aside,
  rows,
  more,
  className = '',
}: {
  title: string
  says: string
  aside: string
  rows: [word: string, range: string, count: string, mark: CSSProperties][]
  more: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="cardhead">{title}</h3>
        <span className="shrink-0 text-2xs text-fg3">{aside} today</span>
      </div>
      <p className="mt-1 text-2xs leading-normal text-fg2">
        {says} {more}
      </p>
      <ul className="mt-1">
        {rows.map(([word, range, count, mark]) => (
          <li key={word} className="grid grid-cols-[14px_64px_minmax(0,1fr)_auto] items-center gap-2 py-1 text-xs">
            <i aria-hidden className="h-2 w-2 rounded-full" style={mark} />
            <b className="font-medium text-fg">{word}</b>
            <span className="num text-fg2">{range}</span>
            <span className="num text-fg3">{count}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ---------------------------------------------------------------- a word, in place */
function Term({ k, go }: { k: TermKey; go: Go }) {
  const t = TERMS[k],
    i = ORDER.indexOf(k)
  const near = [ORDER[i - 1], ORDER[i + 1]].filter(Boolean) as TermKey[]
  return (
    <article id={k} aria-labelledby={`${k}-h`} className="max-w-[68ch]">
      <p className="eyebrow">Words and numbers</p>
      <h2 id={`${k}-h`} className="mt-1 text-xl font-semibold tracking-tighter text-fg">
        {t.term}
      </h2>
      <p className="mt-3 font-serif text-lg leading-normal text-fg [text-wrap:pretty]">{t.says}</p>
      <p className="mt-3 text-sm leading-normal text-fg2">{t.from}</p>
      <p className="mt-4 text-xs text-fg2">
        The same sentences open when you tap a dotted term anywhere in the app. How the numbers have done is on the{' '}
        <Lnk to={{ v: 'record' }} go={go} className="lnk">
          Record
        </Lnk>
        .
      </p>
      <div className="mt-5 flex gap-2">
        {near.map(n => (
          <Lnk
            key={n}
            to={{ v: 'glossary', term: n }}
            go={go}
            className="inline-flex h-8 items-center rounded-r2 border border-edge px-3 text-xs text-fg2 hover:border-fg3 hover:text-fg"
          >
            {TERMS[n].term}
          </Lnk>
        ))}
        <Lnk
          to={{ v: 'glossary', term: 'read' }}
          go={go}
          className="inline-flex h-8 items-center rounded-r2 border border-edge px-3 text-xs text-fg2 hover:border-fg3 hover:text-fg"
        >
          How to read it
        </Lnk>
      </div>
    </article>
  )
}

/* ---------------------------------------------------------------- the keys */
const KEYS: [string[], string][] = [
  [
    ['↑', '↓'],
    'Move through the rows of the list; with a place, a site or a signal open, the one before or after it in the list it came from',
  ],
  [['←', '→'], 'Step a day on World, through the last 30; turn a page of a list'],
  [['↵'], 'Open the highlighted row'],
  [['['], 'On World, hide or show the list'],
  [[']'], 'On World, hide or show the details'],
  [['\\'], 'On World, only the map; again brings the panels back'],
  [['?'], 'Open this guide'],
  [['⌘', 'K'], 'Search theatres, countries, sites, signals and words (also /)'],
  [['F'], 'On the wall, switch full screen'],
  [
    ['Esc'],
    'Back one step: close what is open, make a full briefing a panel again, leave a replayed day, then return to the page you came from',
  ],
]
function KeysPart() {
  return (
    <section id="keys" aria-labelledby="keys-h" className="max-w-[72ch]">
      <p className="eyebrow">Start here</p>
      <h2 id="keys-h" className="mt-1 text-xl font-semibold tracking-tighter">
        Keyboard
      </h2>
      <p className="mt-2 text-sm text-fg2">
        The same keys work on every page. Each pane names the ones it answers in a line at its foot. The single keys (/,
        ?, [, ], \ and F) can be turned off in Settings, for speech input.
      </p>
      <dl className="mt-4 rounded-r3 border border-line bg-s1 px-4">
        {KEYS.map(([ks, what]) => (
          <div
            key={what}
            className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3 border-t border-line py-2 first:border-0"
          >
            <dt className="flex gap-1">
              {ks.map(x => (
                <kbd
                  key={x}
                  className="grid h-6 min-w-6 place-items-center rounded-r1 border border-line2 px-2 font-mono text-2xs text-fg"
                >
                  {x}
                </kbd>
              ))}
            </dt>
            <dd className="text-xs text-fg2">{what}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/* ---------------------------------------------------------------- sources */
/* source, what Kestrel takes from it, its terms as Kestrel uses them, and where to read more */
/* what only the live lane reads */
const LIVE_SOURCES: [string, string, string, string][] = [
  ['aisstream.io', 'Navy and coastguard ships, live', 'aisstream.io terms of use', 'https://aisstream.io'],
  ['FAA NOTAM service', 'Airspace notices, live', 'US government work', 'https://notams.aim.faa.gov/notamSearch/'],
  ['EMSC', 'Earthquakes, live', 'CC BY 4.0', 'https://www.seismicportal.eu'],
  ['US embassies', 'Security alerts to US citizens, live', 'US government work', 'https://travel.state.gov'],
  [
    'Newsrooms',
    'Titles from public feeds, each with its outlet',
    'Linked, not copied',
    'https://github.com/khourix/kestrel/blob/main/live/src/news.ts',
  ],
  ['NetBlocks', 'Posts on internet outages, live', 'Linked, with credit', 'https://mastodon.social/@netblocks'],
  ['ReliefWeb', 'Titles of humanitarian reports, live', 'Linked, not copied', 'https://reliefweb.int'],
  [
    'Hyperliquid, Bitpin and Polymarket',
    'Oil, gold, the rial and bets, live',
    'Public prices',
    'https://polymarket.com',
  ],
  ['NOAA', 'Solar storms, which also make GPS poor', 'US government work', 'https://www.swpc.noaa.gov'],
]
const SOURCES: [string, string, string, string][] = [
  [
    'Copernicus Sentinel-1 and Sentinel-2',
    'Radar and optical pictures of watched sites and heat',
    'Copernicus open licence',
    'https://dataspace.copernicus.eu',
  ],
  ['NASA FIRMS (VIIRS)', 'Fires and heat seen from orbit', 'NASA open data', 'https://firms.modaps.eosdis.nasa.gov'],
  [
    'NASA GIBS',
    'Wide satellite tiles under heat',
    'NASA open data',
    'https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api',
  ],
  ['adsb.lol', 'Military aircraft positions and diverted flights', 'ODbL', 'https://adsb.lol'],
  [
    'Global Fishing Watch',
    'Ships with no AIS on radar, and loitering carrier vessels',
    'GFW terms of use',
    'https://globalfishingwatch.org',
  ],
  ['IMF PortWatch', 'Daily ship transits through chokepoints', 'IMF terms of use', 'https://portwatch.imf.org'],
  ['UKMTO', 'Maritime security incidents', 'Public notices', 'https://www.ukmto.org'],
  ['NGA maritime safety', 'Navigational warnings at sea', 'US government work', 'https://msi.nga.mil'],
  ['US State Department', 'Travel advisories and ordered departures', 'US government work', 'https://travel.state.gov'],
  ['UK FCDO', 'Travel advice for every country', 'Open Government Licence', 'https://www.gov.uk/foreign-travel-advice'],
  [
    'Global Affairs Canada',
    'Travel advice for every country',
    'Open Government Licence - Canada',
    'https://travel.gc.ca',
  ],
  [
    'German Federal Foreign Office',
    'Travel warnings for every country',
    'Open data',
    'https://www.auswaertiges-amt.de',
  ],
  ['GDACS', 'Orange and Red disaster alerts', 'GDACS terms of use', 'https://www.gdacs.org'],
  [
    'WHO Disease Outbreak News',
    'Outbreak notices',
    'WHO terms of use',
    'https://www.who.int/emergencies/disease-outbreak-news',
  ],
  ['IODA', 'Internet outages by country', 'IODA terms of use', 'https://ioda.inetintel.cc.gatech.edu'],
  ['USGS', 'Earthquakes', 'US government work', 'https://earthquake.usgs.gov'],
  ['GeoNames', 'Country names, capitals and population', 'CC BY 4.0', 'https://www.geonames.org'],
  [
    'VIEWS (Uppsala University and PRIO)',
    'Conflict-death forecasts on the country pages',
    'Open data',
    'https://viewsforecasting.org',
  ],
  ['UCDP', 'Recorded conflict deaths on the country pages', 'CC BY 4.0', 'https://ucdp.uu.se'],
  ['Tzeva Adom and alerts.in.ua', 'Siren and air-raid alerts', 'Public alerts', 'https://www.oref.org.il'],
  ['GDELT and Google News', 'News counts and links to reports', 'Linked, not copied', 'https://www.gdeltproject.org'],
  ['Natural Earth', 'Borders and coastlines', 'Public domain', 'https://www.naturalearthdata.com'],
  [
    'NASA Blue Marble and GEBCO',
    'The relief on the globe: NASA Earth Observatory’s map of the heights in GEBCO’s chart of the oceans',
    'Public domain',
    'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/topography-bathymetry-maps/',
  ],
  [
    'NASA Black Marble',
    'The lights of cities on the globe, as they were in 2016',
    'Public domain',
    'https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/',
  ],
  ['OpenStreetMap and Protomaps', 'The detailed basemap', 'ODbL', 'https://www.openstreetmap.org/copyright'],
]
function Sources() {
  return (
    <section id="sources" aria-labelledby="src-h">
      <p className="eyebrow">Sources and credits</p>
      <h2 id="src-h" className="mt-1 text-xl font-semibold tracking-tighter">
        Every source and its licence
      </h2>
      <p className="mt-2 text-xs text-fg2">
        {NAME} only reads public data. Each signal's own page links to where it comes from.
      </p>
      <ul className="mt-3 grid gap-x-6 rounded-r3 border border-line bg-s1 px-4 min-[1100px]:grid-cols-2">
        {[...SOURCES, ...(laneOn ? LIVE_SOURCES : [])].map(([name, what, terms, url]) => (
          <li
            key={name}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-t border-line py-2 min-[1100px]:[&:nth-child(-n+2)]:border-0 first:border-0"
          >
            <span className="min-w-0">
              <a href={url} target="_blank" rel="noreferrer" className="lnk text-xs text-fg">
                {name}
              </a>
              <span className="block text-2xs leading-snug text-fg2">{what}</span>
            </span>
            <span className="text-right text-2xs text-fg3">{terms}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-2xs leading-normal text-fg3">
        Contains modified Copernicus Sentinel data. News reports are linked, never copied, and are graded by who
        published them, not checked. {NAME} is not affiliated with any source above.
      </p>
    </section>
  )
}
