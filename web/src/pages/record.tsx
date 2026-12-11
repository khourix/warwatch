import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { m } from 'motion/react'
import { Check, CircleDashed } from 'lucide-react'
import {
  useRecord,
  useTheatre,
  useSignals,
  gatesSentence,
  gatesPassed,
  wireName,
  short,
  shortDate,
  parseGen,
  groupTone,
  stepFixed,
  GROUPS,
  type Brief,
  type Route,
  type Forward,
  type PastEvent,
  type RecordFile,
} from '../data/data'
import { Skeleton, Failed, Lnk, Explain, listAnim, Tabs, tabPanel, Shape, Door, Opening } from '../components/ui'
import { recordLine } from './views'
import { ScoreTile, Slide, useDirection, takeIntent, useGrow, More, JumpChips, pinTop } from '../components/pane'
import { VList } from '../components/vlist'
import { usePrefs, fmtTime } from '../app/settings'
import { StatusBar, statusRows } from '../app/health'
import { EASE, T } from '../app/motion'

/* Record: how WarWatch knows what it shows and how it has done. The 30-day model's checks and its forward log, shown as a test in
   progress; past events and what the tripwires and readings did before them; the tripwire record; data health; the method and
   each source's notes. Every number here is read from brief.json and record.json; nothing is worked out beyond counting. */

type Go = (r: Route) => void
const card = 'rounded-r3 border border-line bg-s1'
/* on a phone the parts sit one after another in the page's own scroll: nothing scrolls or pages inside them (proposal 24) */
const Flow = createContext(false)

/* One screen (proposal 9): a scorecard first, four tiles that each answer one question with one figure, then the prose behind tabs
   at a fixed height. A list in a tab pages; a long text scrolls inside its pane, never the page. */
/* three tabs, as the proposal names them; the model's checks sit with the past events they are tested on, and how it works with
   what it cannot see. A tile that names one opens its tab at that part. */
/* one row of tabs: the record used to nest a second row of parts inside two of its tabs */
type RTab = 'past' | 'model' | 'wires' | 'unseen' | 'method'
const RTABS: RTab[] = ['past', 'model', 'wires', 'unseen', 'method']
export function RecordView({ brief, go, phone = false }: { brief: Brief; go: Go; phone?: boolean }) {
  const rq = useRecord()
  const tq = useTheatre(brief.theatres[0]?.id || '')
  const [tab, setTab] = useState<RTab>(() => {
    const i = takeIntent('record')
    return i === 'wires' ? 'wires' : 'past'
  })
  const dir = useDirection(tab, RTABS)
  const openAt = (t: RTab) => {
    setTab(t)
    setCards(false)
  }
  const [cards, setCards] = useState(true)
  const g = brief.model.gates,
    n = g ? gatesPassed(g) : 0
  const tells = tq.data?.tells || []
  const eps = tells.reduce((a, x) => a + (x.record?.episodes || 0), 0),
    hits = tells.reduce((a, x) => a + (x.record?.hits || 0), 0)
  const fw = (rq.data?.forward || []).filter(f => !f.err)
  const st = rq.data?.health.statuses || brief.health?.statuses || {},
    total = Object.values(st).reduce((a, b) => a + b, 0)
  const srcs = brief.health?.sources?.length ?? rq.data?.health.errors.length ?? 0
  /* a figure still on its way: a still bar a few digits wide, so the words around it wrap where they will once it lands and nothing
     reads "0 of 0" or "none on record" before the tripwire file has come (click-through audit) */
  const wiresIn = !tq.isPending
  const hold = (w: string) => (
    <span aria-hidden className={`ww-hold inline-block h-[0.8em] rounded-r1 bg-[var(--line)] align-baseline ${w}`} />
  )
  /* the opening (audit B4): what the record says today, worked out from it */
  const opening = (
    <>
      The 30-day model has passed {n} of 3 checks{brief.model.active ? ' and sets the levels' : ', so it sets no level'}
      ;{' '}
      {!wiresIn ? (
        <>
          {hold('w-[2ch]')} of {hold('w-[3ch]')} tripwire firings were followed by an event within 7 days
        </>
      ) : eps ? (
        `${hits} of ${eps} tripwire firings were followed by an event within 7 days`
      ) : (
        'no tripwire firing is on record yet'
      )}
      .
    </>
  )
  const how = (
    <>
      Record is how WarWatch knows what it shows and how it has done. The four questions at the top are answered from
      this run's data; each opens the part that explains it. A lit tripwire is a reason to look closer, not a forecast.
    </>
  )
  const tiles = (
    <>
      <button onClick={() => openAt('model')} className="text-left">
        <ScoreTile
          className="h-full transition-colors duration-hover hover:border-line2"
          q="Has the 30-day model passed its checks?"
          figure={
            <>
              {n}
              <span className="text-md font-normal text-fg3"> of 3</span>
            </>
          }
          scale={
            <span className="flex gap-1">
              {[0, 1, 2].map(i => (
                <i key={i} className={`h-1.5 flex-1 rounded-full ${i < n ? 'bg-fg' : 'bg-z0'}`} />
              ))}
            </span>
          }
          meaning={
            brief.model.active
              ? 'In use: it sets the levels.'
              : 'Not in use: no level, colour or headline comes from it.'
          }
        />
      </button>
      <button onClick={() => openAt('wires')} className="text-left">
        <ScoreTile
          className="h-full transition-colors duration-hover hover:border-line2"
          q="When a tripwire fired, did an event follow?"
          figure={
            wiresIn ? (
              <>
                {hits}
                <span className="text-md font-normal text-fg3"> of {eps}</span>
              </>
            ) : (
              hold('w-[4ch]')
            )
          }
          scale={
            <span className="flex h-6 items-end gap-1" aria-hidden>
              {tells.map(x => {
                const e = x.record?.episodes || 0,
                  h = x.record?.hits || 0
                return (
                  <span
                    key={x.id}
                    title={`${wireName(x)}: ${h} of ${e}`}
                    className="relative flex-1 rounded-r1 bg-z0"
                    style={{
                      height: `${Math.max(12, Math.min(100, (e / Math.max(1, ...tells.map(t => t.record?.episodes || 0))) * 100))}%`,
                    }}
                  >
                    <i
                      className="absolute inset-x-0 bottom-0 rounded-r1 bg-fg"
                      style={{ height: e ? `${Math.max(h ? 8 : 0, (h / e) * 100)}%` : 0 }}
                    />
                  </span>
                )
              })}
            </span>
          }
          meaning="Firings followed by an event within 7 days, every rule on every theatre. A reason to look, not a forecast."
        />
      </button>
      <button onClick={() => openAt('model')} className="text-left">
        <ScoreTile
          className="h-full transition-colors duration-hover hover:border-line2"
          q="How far along is the forward log?"
          figure={
            fw[0] ? (
              <>
                {fw[0].days}
                <span className="text-md font-normal text-fg3"> of {fw[0].need} days</span>
              </>
            ) : (
              '–'
            )
          }
          scale={
            <span className="grid gap-1">
              {fw.slice(0, 3).map(f => (
                <span key={f.k} className="relative block h-1.5 rounded-full bg-z0">
                  <i
                    className="absolute inset-y-0 left-0 rounded-full bg-fg2"
                    style={{ width: `${Math.min(100, (f.days / Math.max(1, f.read || f.need)) * 100)}%` }}
                  />
                </span>
              ))}
            </span>
          }
          meaning="Forecasts written down before the outcome; the first scored report comes when the tracks fill."
        />
      </button>
      <button onClick={() => openAt('unseen')} className="text-left">
        <ScoreTile
          className="h-full transition-colors duration-hover hover:border-line2"
          q="Is the data holding up today?"
          figure={
            <>
              {st.ok || 0}
              <span className="text-md font-normal text-fg3"> of {total} scored</span>
            </>
          }
          scale={total ? <StatusBar st={st} /> : undefined}
          meaning={
            srcs
              ? `${srcs} ${srcs === 1 ? 'source' : 'sources'} reported a problem this run; the next run tries again.`
              : 'No source reported a problem this run.'
          }
        />
      </button>
    </>
  )
  /* the phone: one page, four pinned chips that jump to each part; a tile jumps to its part */
  const jumpTo = (id: string) => {
    const el = document.getElementById(id)
    if (el instanceof HTMLDetailsElement) el.open = true
    const sc = el?.closest('[data-phone-scroll]') as HTMLElement | null
    if (el && sc)
      sc.scrollTo({
        top: el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - pinTop(sc) - 52,
      })
  }
  if (phone)
    return (
      <Flow.Provider value>
        <div className="pb-4">
          <div className="px-3 pt-3">
            <h1 className="text-lg font-semibold leading-none tracking-tighter">Record</h1>
            <Opening className="mt-1" sentence={opening} how={how} />
          </div>
          <div className="mt-2">
            <JumpChips
              label="Parts of Record"
              items={[
                ['rp-card', 'Scorecard'],
                ['rp-past', 'Events'],
                ['rp-wires', 'Tripwires'],
                ['rp-unseen', 'Cannot see'],
              ]}
            />
          </div>
          <div className="px-3">
            <section
              id="rp-card"
              aria-label="Scorecard"
              className="pt-3"
              onClickCapture={e => {
                const b = (e.target as HTMLElement).closest('button')
                if (!b || !b.parentElement?.hasAttribute('data-tiles')) return
                e.stopPropagation()
                const i = [...b.parentElement.children].indexOf(b)
                jumpTo(['rp-model', 'rp-wires', 'rp-model', 'rp-unseen'][i])
              }}
            >
              {/* on a phone each tile is its question and figure; the part it opens explains it */}
              <div
                data-tiles
                className="grid grid-cols-2 gap-3 @min-[600px]:grid-cols-4 @max-[599px]:[&_[data-meaning]]:hidden"
              >
                {tiles}
              </div>
            </section>
            {rq.isPending ? (
              <Shape kind="rows" n={6} />
            ) : rq.isError && !rq.data ? (
              <Failed what="the record" error={rq.error} retry={() => rq.refetch()} className="my-3" />
            ) : (
              <>
                <div id="rp-past">
                  <Past brief={brief} past={rq.data.past} go={go} />
                </div>
                <details id="rp-model" className={`${card} mt-3 px-4 py-2`}>
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-fg">
                    The model's checks and the forward log
                  </summary>
                  <ModelTest brief={brief} rec={rq.data} pending={rq.isPending} failed={rq.isError && !rq.data} />
                </details>
              </>
            )}
            <div id="rp-wires">
              <TripwireRecord brief={brief} />
            </div>
            {rq.data && (
              <div id="rp-unseen">
                <Unseen brief={brief} rec={rq.data} go={go} />
                <details className={`${card} mt-3 px-4 py-2`}>
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-fg">
                    How it works
                  </summary>
                  <Method brief={brief} rec={rq.data} />
                </details>
              </div>
            )}
            <Door
              to={{ v: 'glossary' }}
              go={go}
              label="The Guide"
              sub="How to read WarWatch, its words and its sources"
            />
          </div>
        </div>
      </Flow.Provider>
    )
  const body = rq.isPending ? (
    <Shape kind="rows" n={8} />
  ) : rq.isError && !rq.data ? (
    <Failed what="the record" error={rq.error} retry={() => rq.refetch()} className="my-3" />
  ) : tab === 'past' ? (
    <Past brief={brief} past={rq.data.past} go={go} />
  ) : tab === 'model' ? (
    <ModelTest brief={brief} rec={rq.data} pending={rq.isPending} failed={rq.isError && !rq.data} />
  ) : tab === 'wires' ? (
    <TripwireRecord brief={brief} />
  ) : tab === 'method' ? (
    <Method brief={brief} rec={rq.data} />
  ) : (
    <Unseen brief={brief} rec={rq.data} go={go} />
  )
  return (
    <div className={`flex h-full min-h-0 flex-col ${phone ? 'px-3 pt-3' : 'mx-auto max-w-[1280px] px-5 pt-4'}`}>
      <div className="flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className={`font-semibold leading-none tracking-tighter ${phone ? 'text-lg' : 'text-xl'}`}>Record</h1>
        {!phone && <Opening sentence={opening} how={how} />}
      </div>
      {phone && (
        <Tabs
          variant="seg"
          label="Show"
          value={cards ? 'card' : 'more'}
          onChange={k => setCards(k === 'card')}
          tabs={[
            ['card', 'Scorecard'],
            ['more', 'The detail'],
          ]}
          className="mt-2 w-full"
        />
      )}
      {(!phone || cards) && (
        <div className={`mt-3 grid shrink-0 gap-3 ${phone ? 'grid-cols-2' : 'grid-cols-4'}`}>{tiles}</div>
      )}
      {(!phone || !cards) && (
        <>
          <div className="mt-3 shrink-0 border-b border-line">
            <Tabs
              id="rec"
              label="Record"
              value={tab}
              onChange={k => setTab(k as RTab)}
              panel
              tabs={[
                ['past', 'Before past events', rq.data?.past?.length],
                ['model', "The model's checks"],
                ['wires', 'Tripwires', tells.length || undefined],
                ['unseen', 'What it cannot see'],
                ['method', 'How it works'],
              ]}
            />
          </div>
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <Slide k={tab} dir={dir} className="absolute inset-0">
              <div {...tabPanel('rec', tab)} className="h-full outline-none">
                {body}
              </div>
            </Slide>
          </div>
        </>
      )}
    </div>
  )
}

/* a tab of the page: a short line, then its content; a body taller than the pane scrolls inside it */
function Part({
  id,
  title,
  lede,
  children,
  aside,
  scroll = true,
}: {
  id: string
  title: ReactNode
  lede?: ReactNode
  children: ReactNode
  aside?: ReactNode
  scroll?: boolean
}) {
  const flow = useContext(Flow)
  return (
    <section
      aria-labelledby={id}
      className={
        flow
          ? 'flex flex-col pt-5'
          : `flex h-full min-h-0 flex-col pt-3 ${scroll ? 'scroll-thin overflow-y-auto pb-3' : 'pb-2'}`
      }
    >
      <div className="mb-2 flex shrink-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className={flow ? 'w-full text-md font-semibold tracking-tight text-fg' : 'sr-only'}>
          {title}
        </h2>
        {lede && <p className="max-w-[860px] text-xs leading-normal text-fg2">{lede}</p>}
        {aside && <span className="text-2xs text-fg3">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/* ---------------------------------------------------------------- the 30-day chance, as a test */
/* One check on a line: the axis, the threshold it must clear (a tick, labelled), the range (a band) and the value (a dot). Ink and
   grey only: the model has not passed, so nothing here carries a warning colour. */
function GateLine({
  lo,
  hi,
  v,
  band,
  at,
  label,
  fmt,
  name,
}: {
  lo: number
  hi: number
  v: number
  band?: [number, number]
  at: number
  label: string
  fmt: (x: number) => string
  name: string
}) {
  const X = (x: number) => Math.max(0, Math.min(1, (x - lo) / (hi - lo))) * 100
  return (
    <div role="img" aria-label={name} className="mt-4">
      <div className="relative h-[34px]">
        <span className="absolute inset-x-0 top-[22px] h-px bg-line2" />
        <span className="absolute top-[12px] h-[21px] w-px bg-fg2" style={{ left: `${X(at)}%` }} />
        <span
          className="absolute top-0 whitespace-nowrap font-mono text-2xs leading-none text-fg2"
          style={{
            left: `${X(at)}%`,
            transform: X(at) > 70 ? 'translateX(-100%)' : X(at) < 15 ? 'none' : 'translateX(-50%)',
          }}
        >
          {label}
        </span>
        {band && (
          <span
            className="ww-fade absolute top-[19px] h-[7px] rounded-full bg-[color-mix(in_oklab,var(--fg3)_45%,transparent)]"
            style={{ left: `${X(band[0])}%`, width: `${X(band[1]) - X(band[0])}%` }}
          />
        )}
        <span
          className="absolute top-[17px] h-[11px] w-[11px] -translate-x-1/2 rounded-full border-2 border-s1 bg-fg"
          style={{ left: `${X(v)}%` }}
        />
      </div>
      <div className="flex justify-between font-mono text-2xs text-fg2" aria-hidden>
        <span>{fmt(lo)}</span>
        <span>{fmt(hi)}</span>
      </div>
    </div>
  )
}

const signed = (x: number, n = 3) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(n)}`
/* one decimal, so 0.047 reads "4.7 in 100" and never rounds up to the limit it is judged against */
const in100 = (p: number) => (p * 100).toFixed(1)
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const NOT_RUN = 'This check has not been run in this data.'

function ModelTest({
  brief,
  rec,
  pending,
  failed,
}: {
  brief: Brief
  rec?: RecordFile
  pending: boolean
  failed: boolean
}) {
  const g = brief.model.gates,
    active = brief.model.active
  const n = g ? gatesPassed(g) : 0
  /* each check reads its own fields; a data run that carries only some of them says "has not been run" for the others */
  const auc = g && isNum(g.auc) && isNum(g.auc_lo) && isNum(g.auc_hi),
    bss = g && isNum(g.bss),
    sh = g && isNum(g.shuffle_p_auc)
  const checks: { ok: boolean | null; title: string; text: string; line: ReactNode }[] = g
    ? [
        {
          ok: auc ? g.auc_lo_above_half === true : null,
          title: 'Ranks past theatre-days better than a coin flip',
          text: auc
            ? `In testing on past theatre-days it scores an AUC of ${g.auc.toFixed(3)}, with a 95% range of ${g.auc_lo.toFixed(3)} to ${g.auc_hi.toFixed(3)} (found by resampling whole theatre-years). The whole range must sit above 0.5, a coin toss.`
            : NOT_RUN,
          line: auc && (
            <GateLine
              name={`AUC ${g.auc.toFixed(3)}, range ${g.auc_lo.toFixed(3)} to ${g.auc_hi.toFixed(3)}, against a coin toss at 0.5`}
              lo={0.4}
              hi={0.8}
              v={g.auc}
              band={[g.auc_lo, g.auc_hi]}
              at={0.5}
              label="coin toss 0.5"
              fmt={x => x.toFixed(1)}
            />
          ),
        },
        {
          ok: bss ? g.bss_positive === true : null,
          title: "Beats each theatre's usual rate",
          text: bss
            ? `Brier skill ${signed(g.bss)}. Above zero means its chances came closer to what happened than always quoting each theatre's long-run rate.`
            : NOT_RUN,
          line: bss && (
            <GateLine
              name={`Brier skill ${signed(g.bss)}, against zero`}
              lo={Math.min(-0.02, g.bss - 0.005)}
              hi={Math.max(0.02, g.bss + 0.005)}
              v={g.bss}
              at={0}
              label="usual rate 0"
              fmt={x => signed(x, 2)}
            />
          ),
        },
        {
          ok: sh ? g.beats_shuffled === true : null,
          title: 'Beats the same signals with their timing shuffled',
          text: sh
            ? `With each theatre's chances shifted in time, an AUC this good or better turned up ${in100(g.shuffle_p_auc)} times in 100. It must be under 5 in 100.${isNum(g.shuffle_p_bss) ? ` For Brier skill it was ${in100(g.shuffle_p_bss)} in 100; the check reads the AUC.` : ''}`
            : NOT_RUN,
          line: sh && (
            <GateLine
              name={`${in100(g.shuffle_p_auc)} in 100, against a limit of 5 in 100`}
              lo={0}
              hi={Math.max(0.5, g.shuffle_p_auc + 0.05)}
              v={g.shuffle_p_auc}
              at={0.05}
              label="must be under 0.05"
              fmt={x => x.toFixed(1)}
            />
          ),
        },
      ]
    : []
  const fw = (rec?.forward || []).filter(f => !f.err),
    bad = (rec?.forward || []).filter(f => f.err)
  /* rows that carry err: the scorer could not read that target's log in this run (forward_score.scorecard), said with its reason */
  const why = [
    ...new Set(
      bad
        .map(f =>
          String(f.err)
            .trim()
            .replace(/^\[Errno \d+\]\s*/, '')
            .replace(/\.$/, ''),
        )
        .map(x => x && x[0].toUpperCase() + x.slice(1)),
    ),
  ].join('; ')
  return (
    <Part
      id="rec-model"
      title={active ? 'The 30-day chance, in use and still scored' : 'The 30-day chance, a test in progress'}
      lede={
        active
          ? 'The 30-day model passed its three checks at its last monthly refit, so it sets the levels. Its forecasts are also written to the forward log before anything happens, the harder test still to come.'
          : `WarWatch has a model that gives each theatre a chance of a qualifying event in the next 30 days. It is switched on only if it passes its three checks at a monthly refit. ${g ? 'It has not passed them' : 'Its checks have not been run yet'}, so the app does not use it: no level, colour or headline comes from it. Here is where the test stands.`
      }
    >
      {!g ? (
        <p className={`${card} px-4 py-3 text-xs text-fg2`}>
          {gatesSentence(null, active)} No check results are in this data run.
        </p>
      ) : (
        <>
          <div className={`${card} flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3`}>
            <span className="inline-flex shrink-0 items-center rounded-full border border-line2 px-3 py-0.5 text-2xs font-medium text-fg">
              {active ? 'In use' : 'Not in use'}
            </span>
            <p className="min-w-[220px] flex-1 text-xs leading-normal text-fg">
              <span className="num">{n} of 3</span> checks passed. {gatesSentence(g, active)}
            </p>
            <p className="w-full text-2xs text-fg2">
              Model {brief.model.version}
              {brief.model.fitted ? `, refitted ${shortDate(brief.model.fitted)}` : ''}. It is refitted and checked
              again every month.
            </p>
          </div>
          <ul className="mt-3 grid gap-3 lg:grid-cols-3">
            {checks.map((c, i) => (
              <m.li key={i} {...listAnim(i)} className={`${card} px-4 pb-3 pt-3`}>
                <div className="flex items-center gap-2 text-2xs font-medium text-fg">
                  <span className="grid h-5 w-5 place-items-center rounded-full border border-line2" aria-hidden>
                    {c.ok ? <Check size={12} strokeWidth={2.6} /> : <CircleDashed size={12} strokeWidth={2} />}
                  </span>
                  {c.ok ? 'Passed' : c.ok === false ? 'Not passed' : 'Not run'}
                </div>
                <h3 className="mt-2 text-sm font-medium leading-snug text-fg">{c.title}</h3>
                <p className="mt-1 text-xs leading-normal text-fg2">{c.text}</p>
                {c.line}
              </m.li>
            ))}
          </ul>
        </>
      )}
      <div className={`${card} mt-3 px-4 py-3`}>
        <h3 className="text-sm font-medium text-fg">
          <Explain k="forward">The forward log</Explain>
        </h3>
        <p className="mt-1 max-w-[680px] text-xs leading-normal text-fg2">
          Every day each forecast is written to a log before its outcome is known, and each line carries a fingerprint
          of the one before, so it cannot be changed afterwards. A forecast counts once its own horizon has passed
          {horizons(fw)} and the event list has caught up
          {fw[0]
            ? `, so a target gets its first scored report after ${fw[0].need} counted days${fw[0].read ? ` and its full read after ${fw[0].read}` : ''}`
            : ''}
          . This is the planned harder test, on forecasts nobody could tune after the fact. It does not switch the model
          on today: the monthly refit's three checks do.
        </p>
        {pending ? (
          <Skeleton lines={3} />
        ) : !fw.length ? (
          <p className="mt-2 text-xs text-fg2">
            {failed
              ? 'The forward log could not be loaded; the error is below.'
              : bad.length
                ? `The forward log could not be read in this data run. The reason given: ${why}.`
                : 'The forward log is not in this data run.'}
          </p>
        ) : (
          <>
            <ul className="mt-1">
              {fw.map(f => (
                <ForwardRow key={f.k} f={f} />
              ))}
            </ul>
            {bad.length > 0 && (
              <p className="mt-2 text-xs text-fg2">
                The log for {bad.map(f => f.name || f.k).join(', ')} could not be read in this data run. The reason
                given: {why}.
              </p>
            )}
          </>
        )}
      </div>
    </Part>
  )
}

const targetName = (f: Forward) => f.name.replace(" (the page's model)", '').replace(' (hidden)', '')
/* each target's horizon, from its own row: "(30 days, or 7 for the strike wave)" */
const horizon = (f: Forward) => f.h ?? 30
function horizons(fw: Forward[]) {
  const hs = [...new Set(fw.map(horizon))]
  if (hs.length < 2) return hs.length ? ` (${hs[0]} days)` : ''
  const odd = fw.filter(f => horizon(f) !== horizon(fw[0]))
  return ` (${horizon(fw[0])} days, or ${odd
    .map(
      f =>
        `${horizon(f)} for ${targetName(f)
          .replace(/ within \d+ days.*$/, '')
          .replace(/^A /, 'a ')
          .toLowerCase()}`,
    )
    .join(', ')})`
}
const ROLE: Record<string, string> = {
  main: "the app's model",
  armed: 'the armed-force model, kept off the page',
  wave: 'the strike-wave model, kept off the page',
}
function ForwardRow({ f }: { f: Forward }) {
  const read = f.read || f.need,
    pct = (x: number) => Math.min(100, (x / read) * 100)
  const role = ROLE[f.k] || `the ${f.k} model, kept off the page`
  return (
    <li className="border-t border-line py-3 first:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-xs text-fg">
          {targetName(f)}
          <span className="text-fg2">, {role}</span>
        </span>
        <span className="num text-xs text-fg">
          {f.days} of {f.need} days
        </span>
      </div>
      <div
        className="relative mt-2 h-1.5 rounded-full bg-z0"
        role="img"
        aria-label={`${f.days} counted days. The first report comes at ${f.need}${f.read ? `, the full read at ${f.read}` : ''}.`}
      >
        <m.i
          className="absolute inset-0 origin-left rounded-full bg-fg2"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: (f.days ? Math.max(1, pct(f.days)) : 0) / 100 }}
          transition={{ duration: T.arrive, ease: EASE }}
        />
        {f.read && f.read > f.need && (
          <i className="absolute -inset-y-1 w-px bg-fg3" style={{ left: `${pct(f.need)}%` }} />
        )}
      </div>
      {f.read && f.read > f.need && (
        <div className="relative mt-1 h-3 font-mono text-2xs text-fg2" aria-hidden>
          <span className="absolute -translate-x-1/2" style={{ left: `${pct(f.need)}%` }}>
            {f.need}
          </span>
          <span className="absolute right-0">{f.read}</span>
        </div>
      )}
      <p className="mt-1 text-2xs leading-normal text-fg2">
        {f.logged} {f.logged === 1 ? 'day' : 'days'} of forecasts logged{f.first ? ` since ${shortDate(f.first)}` : ''};
        outcomes known to {shortDate(f.through)}.{' '}
        {f.days === 0
          ? `None has been counted yet, because the outcomes are not known ${horizon(f)} days past any of them.`
          : ''}
        {f.chain === false ? " The log's chain is broken, so its record cannot be trusted until it is checked." : ''}
        {f.ready && f.pass
          ? ' It has passed the forward read.'
          : f.ready
            ? f.final
              ? ' It has not passed the forward read.'
              : ` The interim numbers are in the report; the full read comes at ${read} days.`
            : ''}
      </p>
    </li>
  )
}

/* ---------------------------------------------------------------- past events */
function Past({ brief, past, go }: { brief: Brief; past?: PastEvent[]; go: Go }) {
  const name = (id: string) => short(brief.theatres.find(t => t.id === id)?.name || id)
  const list = past || []
  /* every event in one scrolling list on a laptop (audit U1: it was a pager, three a page); the phone shows three, then more */
  const flow = useContext(Flow),
    gr = useGrow(list, 3, 10)
  return (
    <Part
      id="rec-past"
      title="Before past events"
      scroll={false}
      aside={
        <span className="flex items-center gap-3">
          {brief.eventsThrough ? `Event list complete to ${shortDate(brief.eventsThrough)}` : ''}
        </span>
      }
      lede={
        <>
          The newest events WarWatch is tested on, and what came before each in that theatre: the{' '}
          <Explain k="tripwire">tripwires</Explain> that started firing in the 7 days before, and each{' '}
          <Explain k="group">signal group</Explain>'s highest reading that week.
        </>
      }
    >
      {!past ? (
        <p className={`${card} px-4 py-3 text-xs text-fg2`}>This list is not in this data run.</p>
      ) : !list.length ? (
        <p className={`${card} px-4 py-3 text-xs text-fg2`}>No labelled event is in this data run.</p>
      ) : flow ? (
        <ol className={`${card} px-4`}>
          {gr.shown.map((e, i) => (
            <li key={i} className="border-t border-line first:border-0">
              <PastRow
                e={e}
                name={name(e.theatre)}
                site={(e.site || '')
                  .split(';')
                  .filter(x => x && x !== e.theatre)
                  .map(name)}
                go={go}
              />
            </li>
          ))}
        </ol>
      ) : (
        <div className={`${card} flex min-h-0 flex-1 flex-col px-2`}>
          <VList
            items={list}
            rowH={72}
            phone={false}
            measure
            label={`Past events, ${list.length}`}
            keyOf={(e, i) => e.date + e.theatre + i}
            row={(e, i) => (
              <div className={`px-2 ${i ? 'border-t border-line' : ''}`}>
                <PastRow
                  e={e}
                  name={name(e.theatre)}
                  site={(e.site || '')
                    .split(';')
                    .filter(x => x && x !== e.theatre)
                    .map(name)}
                  go={go}
                />
              </div>
            )}
          />
        </div>
      )}
      {flow && <More more={gr.more} step={gr.step} onClick={gr.grow} label="events" />}
      {list.length > 0 &&
        (flow ? (
          <details className="mt-2 text-2xs leading-normal text-fg3">
            <summary className="flex min-h-11 cursor-pointer items-center text-2xs text-fg2">
              How this list is built
            </summary>
            <p>
              Group readings are rebuilt from each signal's own score history, with today's grouping, and are kept for
              60 days, so older events show the tripwires alone. They use the data as it stands today, including figures
              published or revised after the event. A tripwire counts when its replay on the stored history covers that
              date. An event that struck another theatre's ground is listed under the theatre that acted, with where it
              struck; the tripwire record counts it in both.
            </p>
          </details>
        ) : (
          <p className="mt-2 shrink-0 text-2xs leading-normal text-fg3">
            Group readings are rebuilt from each signal's own score history, with today's grouping, and are kept for 60
            days, so older events show the tripwires alone. They use the data as it stands today, including figures
            published or revised after the event. A tripwire counts when its replay on the stored history covers that
            date. An event that struck another theatre's ground is listed under the theatre that acted, with where it
            struck; the tripwire record counts it in both.
          </p>
        ))}
    </Part>
  )
}
function PastRow({ e, name, site, go }: { e: PastEvent; name: string; site: string[]; go: Go }) {
  const w = e.tripwires,
    st = w.started.map(x => wireName(x).toLowerCase())
  const wires = !w.watched
    ? 'No tripwire record covers this date here.'
    : !st.length
      ? `None of the ${w.watched} tripwires watched here started in the ${e.window} days before.`
      : `${st.length} of the ${w.watched} tripwires watched here started in the ${e.window} days before: ${st.join(', ')}.`
  const held = GROUPS.filter(g => e.groups[g] != null)
  const top = held.length ? held.reduce((a, b) => (e.groups[b]! > e.groups[a]! ? b : a)) : null
  return (
    <div className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 py-2 max-[420px]:grid-cols-1 max-[420px]:gap-1">
      <span className="num font-mono text-2xs leading-normal text-fg2">
        {shortDate(e.date)}
        {e.date.slice(0, 4) !== String(new Date().getUTCFullYear()) ? ` ${e.date.slice(0, 4)}` : ''}
      </span>
      <div className="min-w-0">
        <p className="text-xs leading-normal text-fg">
          <Lnk
            to={{ v: 'theatre', id: e.theatre }}
            go={go}
            className="font-medium hover:underline hover:decoration-line2 hover:underline-offset-[3px]"
          >
            {name}
          </Lnk>
          {site.length > 0 && <span className="text-fg2">, in {site.join(' and ')}</span>} · {e.text}
        </p>
        <p className="mt-1 text-2xs leading-normal text-fg2">{wires}</p>
        {top ? (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              className="grid w-[86px] grid-cols-5 gap-0.5"
              aria-hidden
              title={GROUPS.map(g => `${g} ${e.groups[g] == null ? 'no reading' : stepFixed(e.groups[g]!)}`).join(
                ' · ',
              )}
            >
              {GROUPS.map(g => (
                <i key={g} className="h-3 rounded-r1" style={{ background: groupTone(e.groups[g]) }} />
              ))}
            </span>
            <span className="text-2xs text-fg2">
              Highest that week: {top} <span className="num text-fg">{stepFixed(e.groups[top]!)}</span> SD
              <span className="sr-only">
                . {GROUPS.map(g => `${g} ${e.groups[g] == null ? 'no reading' : stepFixed(e.groups[g]!)}`).join(', ')}.
              </span>
            </span>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- tripwire record */
/* the record is summed over every theatre a rule was replayed on (tells.py), the same in every theatre file: read it from one */
function TripwireRecord({ brief }: { brief: Brief }) {
  const q = useTheatre(brief.theatres[0]?.id || '')
  const tells = q.data?.tells || []
  const eps = tells.reduce((n, x) => n + (x.record?.episodes || 0), 0),
    hits = tells.reduce((n, x) => n + (x.record?.hits || 0), 0)
  const flow = useContext(Flow)
  return (
    <Part
      id="rec-wires"
      title="The tripwire record"
      lede={
        <>
          Each <Explain k="tripwire">tripwire</Explain> replayed on the stored history of every theatre it watches. Most
          firings were not followed by an event: a lit tripwire is a reason to look closer, not a forecast.
        </>
      }
    >
      {q.isPending ? (
        <Shape kind="rows" n={6} />
      ) : q.isError && !q.data ? (
        <Failed what="the tripwire record" error={q.error} retry={() => q.refetch()} className="my-3" />
      ) : flow ? (
        <ul className="grid grid-cols-2 gap-2 @min-[600px]:grid-cols-3">
          <li className="col-span-2 text-2xs text-fg3 @min-[600px]:col-span-3">
            Firings followed by an event within 7 days, of all firings
          </li>
          {tells.map(x => {
            const r = x.record
            return (
              <li key={x.id} className={`${card} flex min-h-11 items-center justify-between gap-2 px-3 py-1`}>
                <b className="min-w-0 text-xs font-medium leading-tight text-fg">{wireName(x)}</b>
                <span
                  className="num shrink-0 text-2xs text-fg2"
                  aria-label={
                    !r || r.episodes == null
                      ? 'new, no record yet'
                      : `${r.hits ?? 0} of ${r.episodes} firings followed by an event`
                  }
                >
                  {!r || r.episodes == null ? (
                    'new'
                  ) : (
                    <>
                      <span className="text-fg">{r.hits ?? 0}</span>/{r.episodes}
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className={`${card} px-4`}>
          <ul className="grid gap-x-6 min-[900px]:grid-cols-2">
            {tells.map(x => (
              <li
                key={x.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-t border-line py-2 max-[520px]:grid-cols-1 min-[900px]:[&:nth-child(-n+2)]:border-0 first:border-0"
              >
                <span className="min-w-0">
                  <b className="block text-xs font-medium text-fg">{wireName(x)}</b>
                  <span className="block text-2xs leading-normal text-fg2">{recordLine(x)}</span>
                </span>
                <span className="num text-2xs text-fg2 max-[520px]:mt-0.5">
                  {x.record?.events ? (
                    <>
                      Before <span className="text-fg">{x.record.caught ?? 0}</span> of {x.record.events} past events
                    </>
                  ) : (
                    'No events in its span'
                  )}
                </span>
              </li>
            ))}
          </ul>
          {eps > 0 && (
            <p className="border-t border-line py-2 text-2xs text-fg2">
              <span className="num text-fg">{hits}</span> of <span className="num">{eps}</span> firings, across all of
              them, were followed by an event within 7 days.
            </p>
          )}
        </div>
      )}
    </Part>
  )
}

/* ---------------------------------------------------------------- data health */
/* a source problem as the pipeline wrote it ("source: why"), for data without brief.health; the same cleaning as
   contract.failing_sources: <urlopen error X> unwrapped, a server's HTML page and any " @ address" dropped, a sentence with a capital */
export function splitError(e: unknown): { source: string; why: string } | null {
  if (e == null) return null
  const s = typeof e === 'string' ? e : JSON.stringify(e),
    i = s.indexOf(': ')
  let why = (i < 0 ? s : s.slice(i + 2)).replace(/<urlopen error (.*?)>/g, '$1')
  const h = why.search(/\s*<(?:!|html|head|body)/i)
  if (h >= 0) {
    const rest = why.slice(h),
      at = rest.indexOf(' @ '),
      note = rest.match(/\s\([^()<>]*\)\s*$/)
    why = why.slice(0, h) + (at >= 0 ? rest.slice(at) : note ? note[0] : '')
  }
  why = why
    .replace(/\s*@\s*\S+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:;,-]+|[\s:;,-]+$/g, '')
  if (!why) return null
  why = why[0].toUpperCase() + why.slice(1)
  if (!/[.!?)]$/.test(why)) why += '.'
  return { source: i < 0 ? '' : s.slice(0, i).trim(), why }
}

function Unseen({ brief, rec, go }: { brief: Brief; rec: RecordFile; go: Go }) {
  const st = rec.health.statuses,
    total = Object.values(st).reduce((a, b) => a + b, 0),
    { prefs } = usePrefs()
  const sources = brief.health?.sources ?? rec.health.errors.map(splitError).filter(x => x != null)
  const sq = useSignals()
  /* run.py: a signal whose source failed shows its last good copy and still scores while that copy is recent; past its age limit it
     is counted as failed (status error) and kept out of the score */
  const stale = useMemo(() => (sq.data?.signals || []).filter(s => s.stale), [sq.data])
  const expired = stale.filter(s => s.status === 'error').length,
    held = stale.length - expired
  const flow = useContext(Flow)
  return (
    <Part
      id="rec-health"
      title="What WarWatch cannot see, and data health"
      lede="What the data does not reach, then how the sources held up at the last run."
      aside={
        <>
          As of the run at <span className="num">{fmtTime(parseGen(brief.generated), prefs.tz)}</span>
        </>
      }
    >
      {rec.health.unavailable.length > 0 && (
        <div className={`${card} mb-3 px-4 py-2`}>
          <ul className="grid gap-x-6 lg:grid-cols-2">
            {rec.health.unavailable.map((u, i) => (
              <li
                key={i}
                className={`border-t border-line lg:[&:nth-child(-n+2)]:border-0 first:border-0 ${flow ? '' : 'py-2'}`}
              >
                {flow ? (
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-xs font-medium text-fg">
                      {u.n}
                    </summary>
                    <span className="mt-0.5 block text-xs leading-normal text-fg2">{u.w}</span>
                  </details>
                ) : (
                  <>
                    <b className="block text-xs font-medium text-fg">{u.n}</b>
                    <span className="mt-0.5 block text-xs leading-normal text-fg2">{u.w}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(() => {
        const health = (
          <div className="grid gap-3 lg:grid-cols-2">
            <div className={`${card} px-4 py-3`}>
              <h3 className="text-sm font-medium text-fg">
                <span className="num">{st.ok || 0}</span> of <span className="num">{total}</span> signals are scored
              </h3>
              <div className="mt-3">
                <StatusBar st={st} />
              </div>
              <dl className="mt-2">
                {statusRows(st).map(([k, label, n]) => (
                  <div key={k} className="flex justify-between gap-3 border-t border-line py-1 text-xs first:border-0">
                    <dt className="text-fg2">{label}</dt>
                    <dd className="num text-fg">{n}</dd>
                  </div>
                ))}
              </dl>
              {stale.length > 0 && (
                <p className="mt-1 text-2xs leading-normal text-fg2">
                  {stale.length} {stale.length === 1 ? 'signal shows' : 'signals show'} the last good copy.
                  {held > 0 && ` ${held} of them ${held === 1 ? 'is' : 'are'} recent enough to count.`}
                  {expired > 0 &&
                    ` ${expired} ${expired === 1 ? 'is' : 'are'} too old, counted as failed and kept out of the score.`}{' '}
                  <Lnk to={{ v: 'signals' }} go={go} className="lnk">
                    Open Signals
                  </Lnk>
                </p>
              )}
            </div>
            <div className={`${card} px-4 py-3`}>
              <h3 className="text-sm font-medium text-fg">
                {sources.length
                  ? `${sources.length} ${sources.length === 1 ? 'source' : 'sources'} reported a problem this run`
                  : 'No source reported a problem this run'}
              </h3>
              {sources.length > 0 && (
                <ul className="mt-2">
                  {sources.map((s, i) => (
                    <li key={i} className="border-t border-line py-2 text-xs leading-normal first:border-0">
                      <b className="font-medium text-fg">{s.source || 'Unnamed source'}</b>
                      <span className="block text-fg2">{s.why}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-2xs text-fg2">The next run tries every source again.</p>
            </div>
          </div>
        )
        /* the phone keeps the run's data health one tap away, so the page stays near three screens */
        return flow ? (
          <details className={`${card} px-4 py-2`}>
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium text-fg">
              Data health at the last run
              <span className="num text-xs font-normal text-fg2">
                {st.ok || 0} of {total} scoring
              </span>
            </summary>
            {health}
          </details>
        ) : (
          health
        )
      })()}
    </Part>
  )
}

/* ---------------------------------------------------------------- method */
function Method({ brief, rec }: { brief: Brief; rec: RecordFile }) {
  const steps: [ReactNode, ReactNode][] = [
    [
      'Each signal is scored against its own history',
      <>
        Daily data: the latest 7-day average against the 7-day averages of the previous year, leaving out the last 30
        days so a slow build-up does not hide itself (the last 90 days when there is less than 120 days of history).
        Monthly data: the previous 36 months, with the usual seasonal pattern removed. The distance is in{' '}
        <Explain k="sd">SD</Explain>, capped at 5, and only movement in the warning direction counts.
      </>,
    ],
    [
      'One event counts once',
      'Signals that move together (recent changes correlated above 0.8) are averaged into one. Late data, published weeks or months after the fact, counts at a quarter, because the aim is early warning.',
    ],
    [
      'Signals roll up into five groups',
      <>
        Each <Explain k="group">group</Explain> combines its strongest signals with an ordered weighted average, so the
        strongest evidence weighs most.
      </>,
    ],
    [
      'Groups combine into one number per theatre',
      <>
        The <Explain k="unusual">reading</Explain> runs from 0 to 100. <Explain k="lines">Watch</Explain> starts at 50
        and Critical at 90; the build-up level is Steady below Watch. It says how unusual today is, and is not a chance
        of war.
      </>,
    ],
    [
      'Tripwires are separate',
      <>
        Fixed yes or no rules over 7 days on costly, hard to reverse steps. They never set a level or enter the model.
      </>,
    ],
    [
      'Bases on satellite radar',
      <>
        Sentinel-1 radar passes every few days at 10 m. WarWatch counts <Explain k="bright">bright objects</Explain> on
        each base and compares the count with that base's own usual range. One pass far outside it marks the base as
        changed.
      </>,
    ],
    [
      'Context lines',
      'Lines such as "War under way" are set by hand and checked monthly. They say what the baseline is; they never change a level.',
    ],
  ]
  return (
    <Part
      id="rec-method"
      title="How it works"
      lede={`The 30-day model is version ${brief.model.version}${brief.model.fitted ? `, fitted ${shortDate(brief.model.fitted)}` : ''}. The full method is in METHODOLOGY.md and MODEL.md.`}
    >
      <div className="grid gap-3 lg:grid-cols-2">
        <ol className={`${card} px-4 py-1`}>
          {steps.map(([a, b], i) => (
            <li key={i} className="grid grid-cols-[18px_minmax(0,1fr)] gap-2 border-t border-line py-2 first:border-0">
              <span className="num font-mono text-2xs leading-normal text-fg2">{i + 1}</span>
              <span>
                <b className="block text-xs font-medium text-fg">{a}</b>
                <span className="mt-0.5 block text-xs leading-normal text-fg2">{b}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className={`${card} px-4 py-1`}>
          <h3 className="pb-1 pt-2 text-sm font-medium text-fg">Sources and when they update</h3>
          <ul>
            {rec.health.updates.map((u, i) => (
              <li key={i} className="border-t border-line py-2">
                <div className="flex flex-wrap justify-between gap-x-3 text-xs">
                  <b className="font-medium text-fg">{u.s}</b>
                  <span className="text-fg2">{u.e}</span>
                </div>
                <p className="mt-0.5 text-2xs leading-normal text-fg2">{u.l}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mt-3 text-xs text-fg2">
        Read further:{' '}
        <a
          className="lnk"
          href="https://github.com/khourix/warwatch/blob/main/docs/METHODOLOGY.md"
          target="_blank"
          rel="noreferrer"
        >
          METHODOLOGY.md
        </a>
        ,{' '}
        <a
          className="lnk"
          href="https://github.com/khourix/warwatch/blob/main/docs/MODEL.md"
          target="_blank"
          rel="noreferrer"
        >
          MODEL.md
        </a>{' '}
        and{' '}
        <a
          className="lnk"
          href="https://github.com/khourix/warwatch/blob/main/docs/BACKTEST_SUMMARY.md"
          target="_blank"
          rel="noreferrer"
        >
          the backtest in plain words
        </a>
        .
      </p>
    </Part>
  )
}
