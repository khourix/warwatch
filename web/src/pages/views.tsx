import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { m } from 'motion/react'
import { ArrowLeft, ChevronRight, Info, Pin } from 'lucide-react'
import { useFollow } from '../app/follow'
import { useReplay } from '../app/replay'
import {
  parseGen,
  GROUPS,
  useTheatre,
  useSignals,
  summary,
  countWord,
  gatesSentence,
  wireName,
  figName,
  levelWord,
  wholeAt,
  lineWhole,
  groupTone,
  stepFixed,
  short,
  fmtZ,
  fmtChange,
  NOW_WORD,
  shortDate,
  type Brief,
  type BriefTheatre,
  type LiveMap,
  type Route,
  type Signal,
  type FeedItem,
  type Theatre,
  type Tell,
  type Group,
  levelVar,
} from '../data/data'
import { GroundTab } from './ground'
import {
  Spark,
  Tabs,
  tabPanel,
  Lnk,
  Failed,
  useWidth,
  CopyLink,
  Explain,
  NowMark,
  Shape,
  Door,
  AmberKey,
  AmberRamp,
} from '../components/ui'
import { ChartTable } from '../components/charttable'
import {
  LightPanel,
  Pager,
  Slide,
  useDirection,
  usePager,
  useFit,
  useTravel,
  leaveIntent,
  takeIntent,
  useGrow,
  More,
  pinTop,
} from '../components/pane'
import { reducedMotion } from '../app/settings'
import { EASE_X, T } from '../app/motion'

type Go = (r: Route, replace?: boolean) => void
export const toRoute = (to: FeedItem['to']): Route =>
  to.view === 'theatre' && to.id
    ? { v: 'theatre', id: to.id, tab: to.tab }
    : to.view === 'base' && to.id
      ? { v: 'base', id: to.id }
      : { v: 'brief' }

/* the level as a data mark (the dot before a tag); Steady has none */
export const levelMark = (l: string) =>
  l === 'Critical' ? 'var(--crit)' : l === 'Elevated' ? 'var(--z3)' : l === 'Watch' ? 'var(--z2)' : undefined
/* how unusual a signal reads, as a mark (the end of a sparkline); its number stays ink */
export const zMark = (z: number | null | undefined) =>
  z == null ? 'var(--fg3)' : Math.abs(z) >= 3 ? 'var(--z3)' : Math.abs(z) >= 2 ? 'var(--z2)' : 'var(--fg2)'

/* Back, then where this sits: World / region / theatre, or World / region / theatre / base. aside: buttons at the end (Follow) */
export function Crumbs({
  back,
  items,
  go,
  aside,
}: {
  back: Route
  items: [string, Route?][]
  go: Go
  aside?: ReactNode
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 px-5 pt-3 text-xs text-fg3 max-[899px]:px-4 max-[899px]:pt-2">
      <button
        onClick={() => go(back)}
        aria-label="Back"
        className="tap -ml-2 grid h-7 w-7 max-[899px]:w-9 shrink-0 place-items-center rounded-r1 hover:bg-s2 hover:text-fg"
      >
        <ArrowLeft size={15} />
      </button>
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        {/* no crumb is cut (a name is never cut): a long theatre name takes the next line instead */}
        <ol className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 max-[899px]:[&>li:not(:last-child):not(:first-child)]:hidden">
          {items.map(([t, r], i) => (
            <li key={i} className="flex min-w-0 items-center gap-2">
              {i > 0 && (
                <span aria-hidden className="text-fg3">
                  /
                </span>
              )}
              {r ? (
                <Lnk to={r} go={go} className="tap block hover:text-fg">
                  {t}
                </Lnk>
              ) : (
                <span className="text-fg2">{t}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      {aside}
      <CopyLink />
    </div>
  )
}

/* ---------------------------------------------------------------- Theatre */
/* Does the 30-day model set this theatre's level? Only when it is active and gives this theatre a chance: a sub-theatre the
   model has not passed for (model.py, "held") keeps its signal-pressure level and carries no chance. */
export const modelOn = (b: Brief, t: Theatre) => b.model.active && t.chance.p != null
const held = (b: Brief, t: Theatre) => b.model.active && t.chance.p == null
const TABS = ['now', 'ground', 'signals', 'history']
const NEXT_SAYS: Record<string, string> = {
  ground: 'Bases on satellite radar, reports on the ground and the air picture',
  signals: 'Its most unusual signals now',
  history: 'Standing risk and every event since 2018',
}

/* One screen (proposal 3): a header of about 160 px (crumbs, the name with its two answers as chips, the question in the serif
   voice), the tabs pinned right under it, and the tab's pane below at a fixed height. Changing tab slides the pane 24 px the way
   of the tab picked. On a phone (proposal 20) the page scrolls down: the tabs pin under the header, each tab is one page that
   grows down, and each ends with a door to the next tab. */
export function TheatreView({
  id,
  tab,
  brief,
  live,
  go,
  phone = false,
}: {
  id: string
  tab?: string
  brief: Brief
  live?: LiveMap
  go: Go
  phone?: boolean
}) {
  const q = useTheatre(id)
  const rp = useReplay(),
    day = rp?.theatres[id] ?? null
  const sub = tab && TABS.includes(tab) ? tab : 'now'
  const dir = useDirection(sub, TABS)
  const bt = brief.theatres.find(t => t.id === id)
  const regionName = brief.regions.find(r => r.theatres.includes(id))?.name || bt?.region || ''
  const crumbs: [string, Route?][] = [['World', { v: 'brief' }], [regionName], [bt?.name || id]]
  const title = useTravel<HTMLHeadingElement>(id, reducedMotion())
  /* a tab picked further down the page brings its first line up under the pinned tabs */
  const tabsRef = useRef<HTMLDivElement>(null),
    firstTab = useRef(true)
  useEffect(() => {
    if (firstTab.current) {
      firstTab.current = false
      return
    }
    const el = tabsRef.current,
      sc = el?.closest('[data-phone-scroll]') as HTMLElement | null
    if (!el || !sc || !phone) return
    const y = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - pinTop(sc)
    if (sc.scrollTop > y) sc.scrollTop = y
  }, [sub, phone])
  const setTab = (s: string) => go({ v: 'theatre', id, tab: s }, true)
  const nBases = live ? live.bases.filter(b => b.theatres.includes(id)).length : undefined
  /* the wide header, the same element tree loading and loaded (click-through audit): the name, its two answers from the brief, the
     question's two lines held in place and the tabs are all there on the first frame, so the tabs never drop when the file lands */
  const wideHead = (t?: Theatre) => {
    const a = t ?? bt
    const dayLit = t && day ? wiresOn(t, day.wires) : null
    return (
      <>
        <Crumbs
          back={{ v: 'brief' }}
          items={crumbs}
          go={go}
          aside={<FollowButton id={id} name={t?.name ?? bt?.name ?? id} />}
        />
        <header className="shrink-0 px-5 pb-3 pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 ref={title} className="text-xl font-semibold leading-tight tracking-tighter">
              {t?.name ?? bt?.name ?? id}
            </h1>
            {a && (
              <AnswerChips
                t={a}
                on={t ? modelOn(brief, t) : brief.model.active}
                day={rp && day ? day.level : undefined}
              />
            )}
          </div>
          {!t ? (
            <div className="mt-2 flex h-11 flex-col justify-center gap-2" aria-hidden>
              <div className="ww-hold h-3.5 w-[92%] rounded-r1 bg-[var(--line)]" />
              <div className="ww-hold h-3.5 w-[58%] rounded-r1 bg-[var(--line)]" />
            </div>
          ) : rp && day ? (
            <p className="mt-2 font-serif text-md leading-snug text-fg [text-wrap:pretty]">
              {daySummary(t.name, rp.day, day.level, dayLit && dayLit.map(x => wireName(x)))}
            </p>
          ) : t.question ? (
            <QuestionLine q={t.question} />
          ) : (
            <p className="mt-2 font-serif text-md leading-snug text-fg [text-wrap:pretty]">
              {summary(t, modelOn(brief, t))}
            </p>
          )}
        </header>
        <div data-tour="tabs" className="shrink-0">
          <Tabs
            id="th"
            label={`${t?.name ?? bt?.name ?? id} dossier`}
            value={sub}
            onChange={setTab}
            panel
            tabs={[
              ['now', 'Overview'],
              ['ground', 'Ground', nBases],
              ['signals', 'Signals', t?.signals.total],
              ['history', 'History', t?.events.length],
            ]}
          />
        </div>
      </>
    )
  }
  if (q.isPending && !phone)
    return (
      <div className="flex h-full min-h-0 flex-col">
        {wideHead()}
        <div className="relative min-h-0 flex-1 overflow-hidden border-t border-line">
          <Shape kind="tiles" n={4} />
        </div>
      </div>
    )
  if (q.isPending)
    return (
      <div className="flex h-full min-h-0 flex-col">
        <Crumbs back={{ v: 'brief' }} items={crumbs} go={go} />
        <h1 className="px-5 pt-2 text-xl font-semibold tracking-tighter">{bt?.name || id}</h1>
        <div className="min-h-0 flex-1">
          <Shape kind="theatre" />
        </div>
      </div>
    )
  if (q.isError && !q.data)
    return (
      <>
        <Crumbs back={{ v: 'brief' }} items={crumbs} go={go} />
        <h1 className="px-5 pt-2 text-xl font-semibold tracking-tighter">{bt?.name || id}</h1>
        <Failed
          what={bt?.name || id}
          error={q.error}
          retry={() => q.refetch()}
          back={['Back to World', () => go({ v: 'brief' })]}
        />
      </>
    )
  const t = q.data
  const on = modelOn(brief, t)
  const dayLit = day ? wiresOn(t, day.wires) : null
  const tabs: [string, string, number?][] = [
    ['now', 'Overview'],
    ['ground', 'Ground', nBases],
    ['signals', 'Signals', t.signals.total],
    ['history', 'History', t.events.length],
  ]
  const next = TABS[TABS.indexOf(sub) + 1],
    nextName = tabs.find(x => x[0] === next)?.[1]
  if (phone)
    return (
      <div className="pb-4">
        <Crumbs back={{ v: 'brief' }} items={crumbs} go={go} aside={<FollowButton id={id} name={t.name} />} />
        <header className="px-4 pb-2 pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 ref={title} className="text-lg font-semibold leading-tight tracking-tighter">
              {t.name}
            </h1>
            <AnswerChips t={t} on={on} day={rp && day ? day.level : undefined} />
          </div>
          {rp && day ? (
            <p className="mt-2 font-serif text-md leading-snug text-fg [text-wrap:pretty]">
              {daySummary(t.name, rp.day, day.level, dayLit && dayLit.map(x => wireName(x)))}
            </p>
          ) : t.question ? (
            <QuestionLine q={t.question} phone />
          ) : (
            <p className="mt-2 font-serif text-md leading-snug text-fg [text-wrap:pretty]">{summary(t, on)}</p>
          )}
        </header>
        <div
          ref={tabsRef}
          data-tour="tabs"
          className="sticky top-[var(--ph,56px)] z-sticky border-b border-line bg-s1 [&_[role=tablist]]:justify-between [&_[role=tablist]]:px-2"
        >
          <Tabs id="th" label={`${t.name} dossier`} value={sub} onChange={setTab} panel tabs={tabs} />
        </div>
        <div {...tabPanel('th', sub)} className="px-3 pt-3 outline-none">
          {sub === 'now' && <Overview t={t} bt={bt} brief={brief} on={on} go={go} setTab={setTab} phone />}
          {sub === 'ground' && <GroundTab id={id} t={t} live={live} brief={brief} go={go} phone />}
          {sub === 'signals' && <SignalsTab t={t} go={go} phone />}
          {sub === 'history' && <HistoryTab t={t} brief={brief} on={on} phone />}
          {next ? (
            <Door to={{ v: 'theatre', id, tab: next }} go={go} label={`${t.name}: ${nextName}`} sub={NEXT_SAYS[next]} />
          ) : (
            <Door to={{ v: 'brief' }} go={go} label="Back to World" sub="All theatres on the board" />
          )}
        </div>
      </div>
    )
  return (
    <div className="flex h-full min-h-0 flex-col">
      {wideHead(t)}
      <div className="relative min-h-0 flex-1 overflow-hidden border-t border-line">
        <Slide k={sub} dir={dir} className="absolute inset-0">
          <div {...tabPanel('th', sub)} className="h-full outline-none">
            {sub === 'now' && <Overview t={t} bt={bt} brief={brief} on={on} go={go} setTab={setTab} phone={phone} />}
            {sub === 'ground' && <GroundTab id={id} t={t} live={live} brief={brief} go={go} phone={phone} />}
            {sub === 'signals' && <SignalsTab t={t} go={go} phone={phone} />}
            {sub === 'history' && <HistoryTab t={t} brief={brief} on={on} phone={phone} />}
          </div>
        </Slide>
      </div>
    </div>
  )
}

/* The two answers as chips beside the name: Now (set by hand, ivory, never warning colour) and Build-up (the level, with the
   reading). A war under way can read Steady; the pair says so plainly instead of one word answering both. */
/* t: the theatre's file, or its brief row while the file loads (both carry what the chips show) */
type ChipSource = Pick<Theatre, 'level' | 'score' | 'lines' | 'now' | 'context' | 'contextChecked'>
function AnswerChips({ t, on, day }: { t: ChipSource; on: boolean; day?: string | null }) {
  const replay = day !== undefined,
    lv = replay ? day : t.level
  const chip = 'inline-flex h-7 items-center gap-2 rounded-full border border-line2 px-3 text-xs leading-none'
  const s = t.score == null ? null : wholeAt(Math.max(0, Math.min(100, t.score)), [t.lines?.watch ?? 50])
  return (
    <span className="flex flex-wrap items-center gap-2" role="group" aria-label="Two answers">
      <span
        className={chip}
        title={
          t.now
            ? `Set by hand${t.contextChecked ? `, checked ${shortDate(t.contextChecked)}` : ''}. It never changes the build-up.`
            : 'Nothing under way is set by hand.'
        }
      >
        <span className="eyebrow !text-2xs">
          <Explain k="now">Now</Explain>
        </span>
        {t.now && !replay ? (
          <>
            <NowMark now={t.now} word={false} />
            <span className="text-happened">{t.context || NOW_WORD[t.now]}</span>
          </>
        ) : (
          <span className="text-fg2">{replay ? 'not kept' : 'nothing set'}</span>
        )}
      </span>
      <span className={chip}>
        <span className="eyebrow !text-2xs">
          <Explain k="buildup">Build-up</Explain>
        </span>
        <b className="font-medium" style={{ color: levelVar(lv, 'var(--fg)') }}>
          {lv ? levelWord(lv) : 'not kept'}
        </b>
        {!replay && s != null && !on && <span className="num text-fg3">{s} of 100</span>}
      </span>
    </span>
  )
}

/* The question the theatre opens with (config.QUESTIONS) and its one-line answer from a named series. Context: not in the reading. */
function QuestionLine({ q, phone }: { q: NonNullable<Theatre['question']>; phone?: boolean }) {
  return (
    <p
      className={`mt-2 font-serif leading-snug text-fg [text-wrap:pretty] ${phone ? 'text-sm !leading-snug' : 'text-md'}`}
    >
      <span className="text-fg2">{q.q}</span> <b className="font-medium">{q.word}</b> {q.say}{' '}
      <span className="whitespace-nowrap font-sans text-2xs text-fg3">
        {q.url ? (
          <a href={q.url} target="_blank" rel="noreferrer" className="tap lnk !text-fg3">
            {(q.label.match(/\(([^)]*)\)\s*$/) || [])[1] || 'source'}
          </a>
        ) : (
          'source'
        )}{' '}
        · {shortDate(q.last.slice(0, 10))} · <Explain k="context">context</Explain>, not in the reading
      </span>
    </p>
  )
}

/* ---------------------------------------------------------------- Overview: five tiles */
/* the tile frame of the Overview and the tabs */
/* empty: a module with no data folds to one line, its title and why (audit U8), instead of a tile of blank space */
export function Tile({
  title,
  aside,
  children,
  className = '',
  foot,
  empty,
}: {
  title?: ReactNode
  aside?: ReactNode
  children?: ReactNode
  className?: string
  foot?: ReactNode
  empty?: ReactNode
}) {
  if (empty)
    return (
      <section
        className={`flex min-w-0 shrink-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-r3 border border-line px-4 py-2 ${className.replace(/\b(h-full|flex-1|min-h-\S+)\b/g, '')}`}
      >
        <h2 className="eyebrow shrink-0">{title}</h2>
        <p className="min-w-0 text-2xs leading-snug text-fg3">{empty}</p>
      </section>
    )
  return (
    <section className={`flex min-w-0 flex-col rounded-r3 border border-line bg-s2 px-4 pb-2 pt-2 ${className}`}>
      {(title || aside) && (
        /* the aside (a count, a pager) wraps its words beside the title first, and goes under the title only when even its pager
           does not fit there, never over the next tile */
        <div className="mb-1 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
          <h2 className="eyebrow shrink-0">{title}</h2>
          {aside && (
            <span className="ml-auto min-w-0 flex-[1_1_0%] text-right text-2xs leading-snug text-fg3 [text-wrap:balance]">
              {aside}
            </span>
          )}
        </div>
      )}
      {children}
      {foot && <div className="mt-auto flex items-center justify-between gap-3 pt-2 text-2xs text-fg3">{foot}</div>}
    </section>
  )
}
function Overview({
  t,
  bt,
  brief,
  on,
  go,
  setTab,
  phone,
}: {
  t: Theatre
  bt?: BriefTheatre
  brief: Brief
  on: boolean
  go: Go
  setTab: (s: string) => void
  phone: boolean
}) {
  const rp = useReplay()
  const sure = (
    <>
      Confidence is {(t.confidence || 'not rated').toLowerCase()}: {t.signals.scored} of {t.signals.total} signals for{' '}
      {t.name} are scored today.{' '}
      {on
        ? 'The level comes from the 30-day model, which has passed its checks. The reading measures how unusual today is and is not a chance of war.'
        : held(brief, t)
          ? 'The build-up level comes from the reading alone. The 30-day model has passed its checks overall but not yet for this theatre, so it gives no chance here.'
          : 'The build-up level comes from the reading alone, which measures how unusual today is and is not a chance of war. A 30-day chance model runs in shadow: its figures are on the History tab.'}
    </>
  )
  const tiles: [string, ReactNode][] = [
    ['Reading', <Reading t={t} active={on} today={!!rp} sure={sure} />],
    ['Tripwires', <WireTile t={t} bt={bt} phone={phone} />],
    ['What makes up the reading', <MakeUp t={t} brief={brief} go={go} setTab={setTab} phone={phone} />],
    ...((t.situation?.length ?? 0) > 0
      ? [
          [
            'Situation',
            <Situation t={t} per={phone || innerHeight >= 1000 ? Math.max(1, t.situation!.length) : 4} phone={phone} />,
          ] as [string, ReactNode],
        ]
      : []),
    ...(t.official.length > 0 ? [['Official word', <Official t={t} phone={phone} />] as [string, ReactNode]] : []),
  ]
  /* the phone: the reading, the 12 tripwires once, what makes it up, all the situation figures and the official word, down the page */
  if (phone)
    return (
      <div className="grid gap-3 @min-[600px]:grid-cols-2">
        {tiles.map(([k, n], i) => (
          <div key={k} className={i > 1 ? '@min-[600px]:col-span-2' : ''}>
            {n}
          </div>
        ))}
      </div>
    )
  return (
    <MoreBelow className="grid content-start gap-2 px-3 py-2" what="more below">
      <div className="grid grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)] gap-3">
        {tiles[0][1]}
        {tiles[1][1]}
      </div>
      {tiles.slice(2).map(([k, n]) => (
        <div key={k}>{n}</div>
      ))}
    </MoreBelow>
  )
}

/* A pane that scrolls and says so (audit U5): rows snap so a scroll stops on whole tiles, and while tiles sit below the fold a fade
   at the foot names how many, as a button that brings the next one into view. Nothing is cut without a cue. The module the foot
   slices stays in view under the fade (click-through audit): hiding it left a blank hole that read as a broken page. */
export function MoreBelow({
  children,
  className = '',
  what,
}: {
  children: ReactNode
  className?: string
  what: string
}) {
  const box = useRef<HTMLDivElement>(null),
    [hidden, setHidden] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const count = () => {
      const bottom = el.getBoundingClientRect().bottom - 1
      setHidden(
        [...el.children].filter(c => !(c as HTMLElement).dataset.more && c.getBoundingClientRect().bottom > bottom)
          .length,
      )
    }
    count()
    el.addEventListener('scroll', count, { passive: true })
    const ro = new ResizeObserver(count)
    ro.observe(el)
    for (const c of el.children) ro.observe(c)
    return () => {
      el.removeEventListener('scroll', count)
      ro.disconnect()
    }
  }, [children])
  const next = () => {
    const el = box.current
    if (!el) return
    const bottom = el.getBoundingClientRect().bottom - 1
    const c = [...el.children].find(c => !(c as HTMLElement).dataset.more && c.getBoundingClientRect().bottom > bottom)
    c?.scrollIntoView({
      block: 'end',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }
  return (
    <div className="relative h-full min-h-0">
      <div
        ref={box}
        className={`scroll-thin h-full snap-y snap-proximity overflow-y-auto [&>*]:snap-start ${className}`}
      >
        {children}
      </div>
      {hidden > 0 && (
        <div
          data-more
          className="pointer-events-none absolute inset-x-0 bottom-0 flex h-14 items-end justify-center bg-gradient-to-t from-s1 via-[color-mix(in_oklab,var(--s1)_70%,transparent)] to-transparent pb-2"
        >
          <button
            type="button"
            onClick={next}
            className="tap pointer-events-auto h-7 rounded-full border border-edge bg-s2 px-3 text-2xs text-fg2 shadow-[var(--shadow)] hover:text-fg"
          >
            {hidden} {what}
          </button>
        </div>
      )}
    </div>
  )
}

/* The reading on its track. Grey at every value: it has shown no skill as a forecast. The Watch, Elevated and Critical ticks are
   drawn only while the model is off, because only then does the reading set the level. Where the lines sit comes from the data
   (theatre.lines); older data has none, and then Watch is 50, Critical 90 and there is no Elevated tick. The score is rounded to
   0.1 and the lines to 0.01, while the level is set from the unrounded reading, so neither the number nor the words can come from
   rounding alone. "How sure is this?" sits behind the info mark. */
const LEVEL_RANK: Record<string, number> = { Normal: 0, Watch: 1, Elevated: 2, Critical: 3 }
function Reading({
  t,
  active,
  today = false,
  sure,
}: {
  t: Theatre
  active: boolean
  today?: boolean
  sure: ReactNode
}) {
  const [tip, setTip] = useState(false)
  const L = t.lines,
    W = L?.watch ?? 50,
    C = L?.critical ?? 90,
    E = L && L.elevated > W && L.elevated < C ? L.elevated : null
  const reached = active
    ? []
    : (
        [
          [W, 1],
          [E, 2],
          [C, 3],
        ] as [number | null, number][]
      )
        .filter(([x, k]) => x != null && (LEVEL_RANK[t.level] ?? -1) >= k)
        .map(([x]) => x!)
  const s =
    t.score == null
      ? null
      : reached.reduce((v, x) => (v < x && v >= x - 0.1 ? x : v), Math.max(0, Math.min(100, t.score)))
  const marks = E == null ? [W, C] : [W, E, C]
  const w = s == null ? null : wholeAt(s, marks)
  const line = !active
  const B = ({ children }: { children: ReactNode }) => <b className="font-medium text-fg">{children}</b>
  const below = (to: number, name: string) => {
    const n = lineWhole(to) - w!
    return (
      <>
        <B>
          {n} {n === 1 ? 'point' : 'points'}
        </B>{' '}
        below {name}
      </>
    )
  }
  const say: ReactNode =
    s == null || w == null ? (
      'No reading today'
    ) : !line ? (
      <>Level today: {levelWord(t.level)}</>
    ) : t.level === 'Normal' ? (
      s < W ? (
        below(W, 'Watch')
      ) : (
        <>
          <B>At</B> the Watch line, level not raised
        </>
      )
    ) : t.level === 'Critical' ? (
      s >= C ? (
        <>
          <B>Past</B> the Critical line
        </>
      ) : (
        <>
          Level <B>held</B> at Critical
        </>
      )
    ) : t.level === 'Elevated' ? (
      E == null ? (
        s >= W ? (
          <>
            <B>Past</B> the Watch line
          </>
        ) : (
          <>
            Level <B>held</B> at Elevated
          </>
        )
      ) : s >= E ? (
        <>
          <B>Past</B> the Elevated line
        </>
      ) : (
        <>
          Level <B>held</B> at Elevated
        </>
      )
    ) : s >= W ? (
      E != null && s < E ? (
        <>
          <B>Past</B> the Watch line, {below(E, 'Elevated')}
        </>
      ) : (
        <>
          <B>Past</B> the Watch line
        </>
      )
    ) : (
      <>
        Level <B>held</B> at {levelWord(t.level)}
      </>
    )
  const tr = t.trend || [],
    last = tr[tr.length - 1]?.[1],
    prevAt = tr.length >= 8 ? tr[tr.length - 8][1] : null
  const ch = last != null && prevAt != null ? last - prevAt : null
  const ticks: [number, string][] = [
    [W, `Watch ${lineWhole(W)}`],
    ...(E != null ? [[E, `Elevated ${lineWhole(E)}`] as [number, string]] : []),
    [C, `Critical ${lineWhole(C)}`],
  ]
  return (
    <Tile
      title={
        <>
          <Explain k="unusual">Reading</Explain>, 0 to 100{today && ', live'}
        </>
      }
      /* the view's primary card sits one level up (docs/DESIGN.md, elevation): a stronger edge, and in light one soft shadow */
      className="relative border-line2 shadow-[var(--shadow-1)]"
      aside={
        <button
          type="button"
          onClick={() => setTip(!tip)}
          onBlur={() => setTip(false)}
          aria-expanded={tip}
          aria-label="How sure is this?"
          className="tap -my-1 grid h-6 w-6 place-items-center rounded-full text-fg3 hover:text-fg"
        >
          <Info size={14} />
        </button>
      }
      foot={
        <>
          <span>
            <b className="font-medium text-fg">{t.confidence || 'n/a'}</b> confidence
          </span>
          <span>
            <b className="num font-medium text-fg">{t.signals.strong}</b> <Explain k="strong">strong</Explain> of{' '}
            {t.signals.scored} scored
          </span>
        </>
      }
    >
      {tip && (
        <p
          role="note"
          className="absolute inset-x-3 top-9 z-raised rounded-r2 border border-line2 bg-s1 p-3 text-2xs leading-normal text-fg2 shadow-[var(--shadow)]"
        >
          <b className="text-fg">How sure is this?</b> {sure}
        </p>
      )}
      <div className="flex items-end justify-between gap-3">
        <p className="num whitespace-nowrap text-2xl font-medium leading-none tracking-tighter text-fg2">
          {w ?? '–'}
          <span className="ml-2 text-xs font-normal tracking-normal text-fg3">of 100</span>
        </p>
        <p className="text-right text-2xs leading-snug text-fg2">
          {say}
          <br />
          <span className="num text-fg3">{ch == null ? '' : `${fmtChange(ch)} over 7 days`}</span>
        </p>
      </div>
      <div
        className={`relative ${line ? 'mb-5' : 'mb-2'} ${line && E != null ? 'mt-6' : 'mt-3'} h-2 rounded-r1 bg-z0`}
        aria-hidden
      >
        {s != null && (
          <m.i
            className="absolute inset-0 origin-left rounded-r1 bg-fg2"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: Math.max(s, 1.2) / 100 }}
            transition={{ duration: T.travel, ease: EASE_X }}
          />
        )}
        {line &&
          ticks.map(([x, l], i) => (
            <i key={l} className="absolute -bottom-[3px] -top-[3px] w-px bg-fg3" style={{ left: `${x}%` }}>
              <em
                className={`absolute left-0 ${i === 1 && E != null ? '-top-[14px]' : 'top-[15px]'} -translate-x-1/2 whitespace-nowrap text-2xs not-italic leading-none text-fg3`}
              >
                {l}
              </em>
            </i>
          ))}
      </div>
      {line && <p className="sr-only">{ticks.map(x => x[1]).join(', ')}.</p>}
      {!today && <TrendLine t={t} W={W} />}
    </Tile>
  )
}

/* The reading over the last 30 days (rebuilt from each group's history with today's lines), with the Watch line */
function TrendLine({ t, W }: { t: Theatre; W: number }) {
  const [ref, w] = useWidth<HTMLSpanElement>()
  const tr = t.trend || [],
    v = tr.map(x => x[1]),
    known = v.filter((x): x is number => x != null)
  if (known.length < 2) return null
  const last = tr[tr.length - 1][1]
  const peak = tr.reduce(
    (b, x) => (x[1] != null && (b == null || x[1] > b[1]!) ? x : b),
    null as [string, number | null] | null,
  )
  const H = 40,
    hi = Math.max(60, ...known)
  const X = (i: number) => (i / Math.max(1, v.length - 1)) * (w - 4) + 2,
    Y = (y: number) => H - 2 - (y / hi) * (H - 4)
  const d = v
    .map((y, i) => (y == null ? '' : `${i && v[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`))
    .join('')
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3 text-2xs text-fg3">
        <span>Last {v.length} days</span>
        {peak && (
          <span className="num">
            peak {Math.round(peak[1]!)} · {shortDate(peak[0])}
          </span>
        )}
      </div>
      <span
        ref={ref}
        className="block w-full"
        style={{ height: H }}
        role="img"
        aria-label={`Reading over the last ${v.length} days, from ${Math.round(known[0])} to ${Math.round(known[known.length - 1])}. The dashed line is Watch at ${lineWhole(W)}.`}
      >
        {w > 0 && (
          <svg width={w} height={H} className="overflow-visible" aria-hidden>
            <line x1={0} x2={w} y1={Y(W)} y2={Y(W)} stroke="var(--fg3)" strokeDasharray="2 3" strokeWidth={1} />
            <path
              d={d}
              fill="none"
              stroke="var(--fg2)"
              strokeWidth={1.5}
              strokeLinejoin="round"
              className="ww-draw"
              pathLength={1}
            />
            {last != null && <circle cx={X(v.length - 1)} cy={Y(last)} r={2.6} fill="var(--fg)" />}
          </svg>
        )}
      </span>
      <div className="mt-0.5 flex justify-between font-mono text-2xs text-fg3" aria-hidden>
        <span>{shortDate(tr[0][0])}</span>
        <span>today</span>
      </div>
    </div>
  )
}

/* The 12 tripwires as a light panel. "2 of 12 lit" is said here, once. Picking a light shows its record in the line below; the
   first lit one is shown to begin with. */
function WireTile({ t: today, bt, phone = false }: { t: Theatre; bt?: BriefTheatre; phone?: boolean }) {
  const rp = useReplay(),
    day = rp?.theatres[today.id],
    unknown = !!day && !day.wires
  const t = useMemo(() => {
    if (!day) return today
    const m = new Set((wiresOn(today, day.wires) || []).map(x => x.id))
    return { ...today, tells: today.tells.map(x => ({ ...x, on: m.has(x.id), date: null })) }
  }, [today, day])
  const lit = t.tells.filter(x => x.on)
  const [pick, setPick] = useState<string | null>(null)
  const x = t.tells.find(w => w.id === pick) || lit[0] || null
  /* the usual count lit at a run here, from the days the record kept (brief.wires) */
  const usual = useMemo(() => {
    const v = (bt?.wires || [])
      .filter(([d]) => d < (bt?.wires?.[bt.wires.length - 1]?.[0] ?? ''))
      .map(([, ids]) => ids.length)
      .sort((a, b) => a - b)
    return v.length >= 7 ? [v[0], v[v.length - 1]] : null
  }, [bt])
  return (
    <Tile
      title={<Explain k="tripwire">Tripwires</Explain>}
      aside={
        rp ? (
          unknown ? (
            `not kept for ${shortDate(rp.day)}`
          ) : (
            <>
              <b className="font-medium text-fg">
                {lit.length} of {t.tells.length}
              </b>{' '}
              lit at the run of {shortDate(rp.day)}
            </>
          )
        ) : (
          <>
            <b className="font-medium text-fg">
              {lit.length} of {t.tells.length}
            </b>{' '}
            lit{usual ? ` · usual ${usual[0]} to ${usual[1]}` : ''}
          </>
        )
      }
    >
      <LightPanel
        tells={t.tells}
        unknown={unknown}
        cols={phone ? 3 : 4}
        small
        className={phone ? 'auto-rows-[46px]' : ''}
        onPick={id => setPick(pick === id ? null : id)}
        picked={pick}
      />
      <p className="mt-1 min-h-[2.8em] text-2xs leading-snug text-fg2" aria-live="polite">
        {x ? (
          <>
            <b className="font-medium text-fg">{wireName(x)}</b>
            {x.on
              ? rp
                ? ` lit at the run of ${shortDate(rp.day)}. `
                : x.date
                  ? ` fired ${shortDate(x.date)}. `
                  : ' fired this week. '
              : ' is not lit. '}
            {x.record?.episodes ? (
              <>
                An event followed{' '}
                <b className="font-medium text-fg">
                  {x.record.hits ?? 0} of {x.record.episodes}
                </b>{' '}
                past firings.
              </>
            ) : (
              recordLine(x) + '.'
            )}
          </>
        ) : (
          'No tripwire is lit. Pick one to see its record.'
        )}
      </p>
    </Tile>
  )
}

/* What makes up the reading: each group's share today, its last 60 days as cells (the board's own steps) and its SD today.
   The groups keep the app's one order (GROUPS, audit U6). A row opens that group on the Signals tab; nothing here changes height.
   On a phone (audit V8) the 60 days sit under the rows in one strip that shows the last 30, dated at both ends, and scrolls
   sideways for the 30 before. */
function MakeUp({
  t,
  brief,
  setTab,
  phone = false,
}: {
  t: Theatre
  brief: Brief
  go: Go
  setTab: (s: string) => void
  phone?: boolean
}) {
  const sh = t.shares || {}
  const rows = GROUPS.map(g => [g, sh[g] ?? 0] as const)
  const n = Math.max(0, ...GROUPS.map(g => (t.groups[g]?.history || []).slice(-60).length))
  const cols = phone
    ? 'grid grid-cols-[72px_minmax(40px,1fr)_36px_30px] items-center gap-x-3'
    : 'grid grid-cols-[72px_minmax(40px,96px)_36px_minmax(0,1fr)_30px] items-center gap-x-3'
  const strip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = strip.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [n, phone])
  const end = parseGen(brief.generated).getTime(),
    dayAt = (i: number) => new Date(end - (n - 1 - i) * 864e5).toISOString().slice(0, 10)
  const cells = (h: (number | null)[]) => (
    <span
      className="grid h-2 gap-px"
      aria-hidden
      style={{ gridTemplateColumns: `repeat(${Math.max(h.length, 1)}, minmax(0,1fr))` }}
    >
      {h.map((z, i) => (
        <i key={i} className="rounded-r1" style={{ background: groupTone(z) }} />
      ))}
    </span>
  )
  /* the strips' values, a day to a row, newest first: what the cells draw but do not print */
  const table = n > 0 && (
    <ChartTable
      label={`${short(t.name)}, each group's distance from usual, last ${n} days`}
      head={['Day', ...GROUPS]}
      rows={Array.from({ length: n }, (_, k) => {
        const i = n - 1 - k
        return [
          shortDate(dayAt(i)),
          ...GROUPS.map(g => {
            const h = (t.groups[g]?.history || []).slice(-60),
              z = h[i - (n - h.length)]
            return z == null ? '–' : stepFixed(z)
          }),
        ]
      })}
      note="In SD from each group's usual level; – no reading that day."
      phone={phone}
      width={440}
    />
  )
  return (
    <Tile
      title={<Explain k="group">What makes up the reading</Explain>}
      aside={
        phone ? (
          'share · SD today'
        ) : (
          <span className="flex items-center justify-end gap-3">
            <span>{n || 60} days</span>
            {n > 0 && <AmberRamp />}
            <span>SD</span>
            {table}
          </span>
        )
      }
    >
      <ul>
        {rows.map(([g, p]) => {
          const d = t.groups[g],
            h = (d?.history || []).slice(-60)
          return (
            <li key={g}>
              <button
                onClick={() => {
                  leaveIntent('thGroup', g)
                  setTab('signals')
                }}
                title={`Open ${g} on the Signals tab`}
                className={`${cols} -mx-2 min-h-6 pointer-coarse:min-h-11 w-[calc(100%+12px)] rounded-r1 px-2 text-left text-xs transition-colors duration-hover hover:bg-s3`}
              >
                <span className="text-fg">{g}</span>
                <span className="relative h-1.5 rounded-r1 bg-z0" aria-hidden>
                  <i
                    className="absolute inset-y-0 left-0 rounded-r1 bg-fg2"
                    style={{ width: `${Math.max(p, p > 0 ? 2 : 0)}%` }}
                  />
                </span>
                <span className="num text-right text-fg">{Math.round(p)}%</span>
                {!phone && cells(h)}
                <span className="num text-right text-fg2">{d?.z == null ? '–' : stepFixed(d.z)}</span>
                <span className="sr-only">{`: ${Math.round(p)}% of the reading, ${d?.z == null ? 'no reading today' : `${stepFixed(d.z)} standard deviations from usual today`}. Open its signals.`}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {phone && n > 0 && (
        <div className="mt-2 border-t border-line pt-2">
          <div className="mb-1 flex items-center justify-between gap-3 text-2xs text-fg3">
            <span>
              Last {n} days{n > 30 ? '; scroll back for the earlier days' : ''}
            </span>
            {table}
          </div>
          <div ref={strip} className="scroll-thin overflow-x-auto pb-1" aria-hidden>
            <div style={{ width: n > 30 ? `${(n / 30) * 100}%` : '100%' }}>
              <div className="grid gap-1">
                {rows.map(([g]) => (
                  <div key={g}>{cells((t.groups[g]?.history || []).slice(-60))}</div>
                ))}
              </div>
              <div className="mt-1 flex font-mono text-2xs text-fg3">
                {n > 30 && (
                  <>
                    <span className="flex-1">{shortDate(dayAt(0))}</span>
                    <span className="flex-1 text-right">{shortDate(dayAt(n - 31))}</span>
                  </>
                )}
                <span className="flex-1 pl-1">{shortDate(dayAt(Math.max(0, n - 30)))}</span>
                <span className="flex-1 text-right">{shortDate(dayAt(n - 1))}</span>
              </div>
            </div>
          </div>
          <AmberKey brief className="mt-1" />
        </div>
      )}
    </Tile>
  )
}

/* ---------------------------------------------------------------- Situation */
/* The theatre's context numbers (contract.situation), four to a page with a pager: each with its value, its change over 7 days, a
   strip of its usual range with today's mark, and its source. Grey and tagged: none of them is in the reading. */
const fmtN = (x: number) =>
  Math.abs(x) >= 100
    ? Math.round(x).toLocaleString('en-GB')
    : Math.abs(x) >= 10
      ? x.toFixed(0)
      : x.toFixed(1).replace(/\.0$/, '')
function Situation({ t, per, phone }: { t: Theatre; per: number; phone: boolean }) {
  const L = t.situation || []
  const p = usePager(L, per, t.id)
  if (!L.length) return <Tile title="Situation" empty="No context figure for this theatre in this run." />
  return (
    <Tile
      title="Situation"
      aside={
        phone ? (
          <>
            <Explain k="context">context</Explain>, not in the reading
          </>
        ) : (
          <span className="flex items-center justify-end gap-3">
            <span>
              <Explain k="context">context</Explain>, not in the reading
            </span>
            <Pager {...p} label="figures" dots />
          </span>
        )
      }
    >
      <ul className={`grid gap-2 ${phone ? 'grid-cols-2 @min-[600px]:grid-cols-4' : 'grid-cols-4'}`}>
        {p.slice.map(c => {
          const u = c.usual,
            hi = u ? Math.max(u.high, c.value) * 1.1 || 1 : 1
          return (
            <li key={c.id} className="flex min-w-0 flex-col gap-0.5 rounded-r2 border border-line bg-s1 px-3 py-1">
              <span className="flex items-baseline gap-2">
                <b className="num text-lg font-medium leading-none tracking-tighter">{fmtN(c.value)}</b>
                {c.change7 != null && c.change7 !== 0 && (
                  <span className="num text-2xs text-fg3">
                    {(c.change7 > 0 ? '+' : '−') + fmtN(Math.abs(c.change7))} in 7 d
                  </span>
                )}
              </span>
              <span className="text-2xs leading-snug text-fg2" title={c.label}>
                {figName(c)}
              </span>
              <span className="flex-1" />
              {u ? (
                <span className="relative mt-1 block h-1 rounded-full bg-z0" aria-hidden>
                  <i
                    className="absolute inset-y-0 rounded-full bg-line2"
                    style={{ left: `${(u.low / hi) * 100}%`, right: `${100 - (u.high / hi) * 100}%` }}
                  />
                  <i
                    className="absolute -inset-y-1 w-[2px] bg-fg"
                    style={{ left: `${Math.min(99, (c.value / hi) * 100)}%` }}
                  />
                </span>
              ) : (
                <span className="mt-1 block border-t border-dashed border-line2" aria-hidden />
              )}
              {/* nothing here is cut (audit U5): the usual range and the source's own name wrap to a second line when they must */}
              <span className="text-2xs leading-snug text-fg3 [overflow-wrap:anywhere]">
                {u ? (
                  <span className="num whitespace-nowrap">
                    usual {fmtN(u.median)} ({fmtN(u.low)}–{fmtN(u.high)})
                  </span>
                ) : (
                  'no usual level yet'
                )}
              </span>
              <span
                className="text-2xs leading-snug text-fg3 [overflow-wrap:anywhere]"
                title={shortDate(c.last.slice(0, 10))}
              >
                {c.url ? (
                  <a href={c.url} target="_blank" rel="noreferrer" className="tap lnk !text-fg3">
                    {c.source || 'source'}
                  </a>
                ) : (
                  c.source || 'source'
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </Tile>
  )
}
/* the official word in one row: each government step, its value and its date */
function Official({ t, phone }: { t: Theatre; phone: boolean }) {
  const p = usePager(t.official, phone ? Math.max(1, t.official.length) : 4, t.id)
  return (
    <section aria-label="Official word" className="flex items-center gap-3 rounded-r3 border border-line px-4 py-2">
      <dl
        className={`grid min-w-0 flex-1 gap-x-3 gap-y-1 ${phone ? 'grid-cols-2 @min-[600px]:grid-cols-4' : 'grid-cols-4'}`}
      >
        {p.slice.map((o, i) => (
          <div key={i} className="min-w-0 border-l border-line pl-3 first:border-0 first:pl-0">
            <dt className="text-2xs leading-snug text-fg3">{o.name}</dt>
            <dd className="text-xs font-medium leading-snug text-fg" title={shortDate(o.date)}>
              {o.value.split(';')[0]}
            </dd>
          </div>
        ))}
      </dl>
      {p.pages > 1 && <Pager {...p} label="steps" />}
    </section>
  )
}

/* the theatre's tripwires lit at a replayed day's run (the ids contract.day_wires kept); null when that day was not kept */
function wiresOn(t: Theatre, ids: string[] | null): Tell[] | null {
  return ids && t.tells.filter(x => ids.includes(x.id))
}
function daySummary(name: string, day: string, level: string | null, wires: string[] | null): string {
  const d = shortDate(day)
  const a = level
    ? `At the first run of ${d}, ${name} was ${level === 'Normal' ? 'steady' : `at ${level}`}.`
    : `${name}'s level was not kept for ${d}.`
  const b = !wires
    ? ` Which tripwires were lit that day was not kept.`
    : wires.length
      ? ` ${countWord(wires.length)} ${wires.length === 1 ? 'tripwire was' : 'tripwires were'} lit at the run of ${d}: ${wires.map(w => w.toLowerCase()).join(', ')}.`
      : ` No tripwire was lit at the run of ${d}.`
  return a + b
}
/* follow: keep this theatre at the top of the board, in this browser */
function FollowButton({ id, name }: { id: string; name: string }) {
  const { has, toggle } = useFollow(),
    on = has(id)
  return (
    <button
      onClick={() => toggle(id)}
      data-follow={id}
      aria-pressed={on}
      aria-label={on ? `Following ${name}, press to stop` : `Follow ${name}`}
      title={
        on
          ? 'Following: it sits at the top of the board in this browser'
          : 'Keep it at the top of the board in this browser'
      }
      className={`tap inline-flex h-7 shrink-0 items-center gap-2 rounded-r2 border px-3 text-2xs transition-colors duration-hover ${on ? 'border-fg3 bg-s3 text-fg' : 'border-edge text-fg2 hover:border-fg3 hover:text-fg'}`}
    >
      <Pin size={12} aria-hidden fill={on ? 'currentColor' : 'none'} />
      {/* one width either way, so the crumbs beside it never move when it is pressed */}
      <span className="grid justify-items-center">
        <span className="invisible col-start-1 row-start-1" aria-hidden>
          Following
        </span>
        <span className="col-start-1 row-start-1">{on ? 'Following' : 'Follow'}</span>
      </span>
    </button>
  )
}

const year = (d?: string) => (d ? d.slice(0, 4) : '')
export function recordLine(x: Tell): string {
  const r = x.record
  if (!r || r.episodes == null) return 'New, no record yet'
  /* the record is summed over every theatre the rule was replayed on (tells.py), so the row says so */
  const where = r.theatres ? ` across ${r.theatres} ${r.theatres === 1 ? 'theatre' : 'theatres'}` : ''
  if (!r.episodes) return `Has not fired${where} since the record began${r.first ? ` in ${year(r.first)}` : ''}`
  return `Fired ${r.episodes} ${r.episodes === 1 ? 'time' : 'times'}${where} since ${year(r.first)}, ${r.hits ?? 0} followed by an event`
}

/* ---------------------------------------------------------------- Signals tab */
/* The theatre's most unusual signals, with the five groups as chips to filter, a page of what fits, and a door to all of them in
   Signals. A label wraps; it is never cut. */
function SignalsTab({ t, go, phone }: { t: Theatre; go: Go; phone: boolean }) {
  const q = useSignals()
  const [g, setG] = useState<Group | 'all'>(() => (takeIntent('thGroup') as Group) || 'all')
  const all = useMemo(() => (q.data?.signals || []).filter(s => s.theatre === t.id), [q.data, t.id])
  const shown = useMemo(
    () =>
      all
        .filter(s => g === 'all' || s.group === g)
        .sort((a, b) => (b.z == null ? -1 : Math.abs(b.z)) - (a.z == null ? -1 : Math.abs(a.z))),
    [all, g],
  )
  const [box, fit] = useFit<HTMLUListElement>(phone ? 52 : 54, 4)
  const p = usePager(shown, fit, g)
  const counts = useMemo(() => Object.fromEntries(GROUPS.map(k => [k, all.filter(s => s.group === k).length])), [all])
  const gr = useGrow(shown, 8, 20, g)
  const chips = (wrap: boolean) => (
    <div
      role="group"
      aria-label="Filter by group"
      className={`flex shrink-0 gap-2 pb-2 ${wrap ? 'flex-wrap' : 'overflow-x-auto [scrollbar-width:none]'}`}
    >
      {(
        [
          ['all', 'All', all.length],
          ...GROUPS.map(k => [k, k, counts[k]]),
        ] /* the app's one group order (audit U6) */ as [Group | 'all', string, number][]
      ).map(([k, l, n]) => (
        <button
          key={k}
          type="button"
          aria-pressed={g === k}
          disabled={!n}
          onClick={() => setG(k)}
          className={`tap h-7 shrink-0 rounded-full border px-3 text-2xs transition-colors duration-hover ${g === k ? 'border-sel bg-sel font-medium text-selink' : 'border-edge text-fg2 hover:border-fg3 hover:text-fg'}`}
        >
          {l} <span className="num font-normal">{n}</span>
        </button>
      ))}
    </div>
  )
  /* the phone: the chips wrap, the list starts with the eight most unusual and grows by 20 (proposal 18) */
  if (phone)
    return (
      <div>
        {chips(true)}
        <section aria-label="Most unusual signals" className="rounded-r3 border border-line bg-s2 px-4 pt-2">
          <div className="flex justify-between gap-3 pb-1 text-2xs text-fg3">
            <span>Most unusual now</span>
            <span>SD from usual</span>
          </div>
          {q.isPending ? (
            <Shape kind="rows" n={8} />
          ) : q.isError && !q.data ? (
            <Failed what="the signals" error={q.error} retry={() => q.refetch()} className="my-3" />
          ) : (
            <ul>
              {gr.shown.length === 0 ? (
                <li className="py-3 text-xs text-fg3">No signal for this theatre is scored today.</li>
              ) : (
                gr.shown.map(s => (
                  <li key={s.id} className="border-t border-line first:border-0">
                    <SignalRow s={s} go={go} />
                  </li>
                ))
              )}
            </ul>
          )}
        </section>
        <More more={gr.more} step={gr.step} onClick={gr.grow} label="signals" />
        <Lnk
          to={{ v: 'signals', th: t.id }}
          go={go}
          className="mt-2 flex h-11 items-center justify-center gap-1 rounded-r2 border border-edge text-xs text-fg hover:border-fg3"
        >
          Open all {all.length} in Signals
          <ChevronRight size={13} aria-hidden />
        </Lnk>
      </div>
    )
  return (
    <div className="flex h-full min-h-0 flex-col px-3 pt-3">
      {chips(true)}
      <div className="flex min-h-0 flex-1 flex-col rounded-r3 border border-line bg-s2">
        <div className="flex shrink-0 justify-between gap-3 px-4 pb-1 pt-2 text-2xs text-fg3">
          <span>Most unusual now, against each signal's own history</span>
          <span>SD from usual</span>
        </div>
        {q.isPending ? (
          <Shape kind="rows" n={8} />
        ) : q.isError && !q.data ? (
          <Failed what="the signals" error={q.error} retry={() => q.refetch()} className="m-3" />
        ) : (
          <ul ref={box} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4">
            {p.slice.length === 0 ? (
              <li className="py-3 text-xs text-fg3">No signal for this theatre is scored today.</li>
            ) : (
              p.slice.map(s => (
                <li key={s.id} className="border-t border-line first:border-0">
                  <SignalRow s={s} go={go} />
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      <div className="flex h-11 shrink-0 items-center justify-between gap-3">
        <Pager {...p} label="signals" keys />
        <Lnk
          to={{ v: 'signals', th: t.id }}
          go={go}
          className="inline-flex h-8 items-center gap-1 rounded-r2 border border-edge px-3 text-xs text-fg hover:border-fg3"
        >
          Open all {all.length} in Signals
          <ChevronRight size={13} aria-hidden />
        </Lnk>
      </div>
    </div>
  )
}
function SignalRow({ s, go }: { s: Signal; go: Go }) {
  const z = s.z,
    w = z == null ? 0 : Math.min(50, Math.abs(z) * 10)
  return (
    <Lnk
      to={{ v: 'signal', id: s.id }}
      go={go}
      className="group grid min-h-[47px] grid-cols-[minmax(0,1fr)_72px_64px_40px] items-center gap-3 py-1"
    >
      <span className="min-w-0">
        <span className="block text-xs leading-tight text-fg [overflow-wrap:anywhere] group-hover:underline group-hover:decoration-line2 group-hover:underline-offset-[3px]">
          {s.label}
        </span>
        <span className="block text-2xs text-fg3">
          {s.group} · {s.sub}
          {s.lagging ? ' · confirms' : ''}
          {s.stale ? ' · last good copy' : ''}
        </span>
      </span>
      <Spark v={s.spark} w={72} h={22} stroke="var(--fg3)" dot={zMark(z)} variant="line" />
      <span className="relative h-1 rounded-full bg-z0" aria-hidden>
        <i className="absolute inset-y-0 w-px bg-fg3" style={{ left: '50%' }} />
        {z != null && (
          <i
            className="absolute inset-y-0 rounded-full"
            style={{ background: zMark(z), left: z < 0 ? `${50 - w}%` : '50%', width: `${w}%` }}
          />
        )}
      </span>
      <span className="num text-right text-2xs font-medium text-fg">{fmtZ(z)}</span>
    </Lnk>
  )
}

/* ---------------------------------------------------------------- History */
/* The standing-risk line, every past event since 2018 as a dot on one track, and the latest eight with a pager */
function HistoryTab({ t, brief, on, phone }: { t: Theatre; brief: Brief; on: boolean; phone: boolean }) {
  const rows = t.history.filter((x): x is [string, number, number, string] => x[1] != null && Number.isFinite(x[1]))
  const hs = rows.map(x => x[1]),
    last = rows[rows.length - 1]
  const events = useMemo(() => [...t.events].sort((a, b) => b.date.localeCompare(a.date)), [t.events])
  const [box, fit] = useFit<HTMLOListElement>(30, 3)
  const p = usePager(events, fit, t.id)
  const evs = useGrow(events, 8, 20, t.id)
  const c = t.chance,
    pct = (x: number) => `${Math.round(x * 100)}%`
  const model = held(brief, t)
    ? 'The 30-day model has passed its checks overall but not yet for this theatre.'
    : c.p != null
      ? `${on ? 'Model' : 'Shadow model'}: ${pct(c.p)} chance in 30 days${c.usual != null ? `, against a usual ${pct(c.usual)}` : ''}.`
      : 'The model gives no chance here today.'
  const track = <EventTrack events={t.events} through={brief.eventsThrough} />
  const risk = hs.length > 1 && (
    <section className="shrink-0 rounded-r3 border border-line bg-s2 px-4 pb-2 pt-2">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="eyebrow">
          <Explain k="standing">Standing risk</Explain>, since {shortDate(rows[0][0])}
        </h2>
        <span className="num text-2xs text-fg2">
          <b className="font-medium text-fg">{last[1].toFixed(2)}×</b> usual, today
        </span>
      </div>
      <span
        role="img"
        aria-label={`Standing risk since ${shortDate(rows[0][0])}, from ${hs[0]} to ${last[1]} times the usual chance.`}
        className="block"
      >
        <Spark v={hs} w="fill" h={phone ? 40 : 52} variant="line" />
      </span>
      <p className="mt-1 text-2xs leading-normal text-fg3">
        {on
          ? "The model's 30-day chance here, divided by its usual chance. The model has passed its checks and sets the level."
          : `The shadow model's 30-day chance here, divided by its usual chance. ${brief.model.gates?.pass || brief.model.active ? 'It does not set the level for this theatre.' : 'It has not passed its tests and does not set the level.'}`}
      </p>
    </section>
  )
  const list = (
    <section className="flex min-h-0 flex-1 flex-col rounded-r3 border border-line bg-s2 px-4 pt-2">
      <ol ref={box} className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {p.slice.map((e, i) => (
          <li
            key={i}
            className="grid min-h-[30px] grid-cols-[86px_64px_minmax(0,1fr)] items-baseline gap-3 border-t border-line py-1 first:border-0 max-[899px]:grid-cols-[76px_minmax(0,1fr)]"
          >
            <span className="num font-mono text-2xs text-fg3">
              {new Date(e.date + 'T00:00Z').toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                timeZone: 'UTC',
              })}
            </span>
            <span className="text-2xs text-fg3 max-[899px]:hidden">{e.kind}</span>
            <span className="text-xs leading-snug text-fg max-[899px]:truncate" title={e.text}>
              {e.text}
            </span>
          </li>
        ))}
        {events.length === 0 && (
          <li className="py-2 text-xs text-fg3">No labelled event in this theatre since 2018.</li>
        )}
      </ol>
    </section>
  )
  const foot = (
    /* the model's line is never clamped mid-word: the foot takes a third line when it must, and the list above gives up the room */
    <div className="flex min-h-10 shrink-0 items-center justify-between gap-3 py-1">
      <Pager {...p} label="events" keys />
      <span
        className="min-w-0 text-right text-2xs leading-snug text-fg3"
        title={`${model} ${gatesSentence(brief.model.gates, on)}`}
      >
        {model} {gatesSentence(brief.model.gates, on).split('. ')[0]}.
      </span>
    </div>
  )
  /* the phone: the risk line, the track, then the newest events growing by 20 (proposal 20) */
  if (phone)
    return (
      <div className="grid gap-3">
        {risk}
        {track}
        <section aria-label="Latest events" className="rounded-r3 border border-line bg-s2 px-4 pt-2">
          <h2 className="eyebrow pb-1">Latest events</h2>
          <ol>
            {evs.shown.map((e, i) => (
              <li
                key={i}
                className="grid grid-cols-[84px_minmax(0,1fr)] items-baseline gap-3 border-t border-line py-2"
              >
                <span className="num font-mono text-2xs text-fg3">
                  {new Date(e.date + 'T00:00Z').toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    timeZone: 'UTC',
                  })}
                </span>
                <span className="text-xs leading-snug text-fg">
                  {e.text} <span className="text-2xs text-fg3">{e.kind}</span>
                </span>
              </li>
            ))}
            {events.length === 0 && (
              <li className="py-2 text-xs text-fg3">No labelled event in this theatre since 2018.</li>
            )}
          </ol>
        </section>
        {evs.more > 0 && <More more={evs.more} step={evs.step} onClick={evs.grow} label="events" className="!mt-0" />}
        <p className="text-2xs leading-normal text-fg3">
          {model} {gatesSentence(brief.model.gates, on)}
        </p>
      </div>
    )
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-3 pt-3">
      {risk}
      {track}
      {list}
      {foot}
    </div>
  )
}
/* every labelled event since 2018 on one track: onsets filled, on the line; strikes and the rest on the row above */
function EventTrack({ events, through }: { events: Theatre['events']; through: string }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const big = (k: string) => ['war', 'onset', 'invasion'].includes(k)
  const t0 = Date.parse('2018-01-01T00:00Z'),
    t1 = Date.parse((through || new Date().toISOString().slice(0, 10)) + 'T00:00Z')
  const X = (d: string) => 6 + ((Date.parse(d + 'T00:00Z') - t0) / Math.max(1, t1 - t0)) * Math.max(1, w - 12)
  const years = Array.from({ length: new Date(t1).getUTCFullYear() - 2017 }, (_, i) => 2018 + i)
  return (
    <section className="shrink-0 rounded-r3 border border-line bg-s2 px-4 pb-2 pt-2">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="eyebrow">What has happened here</h2>
        <span className="text-2xs text-fg3">
          {events.length} events the model is tested on, to {shortDate(through)}
        </span>
      </div>
      <div ref={ref} className="relative h-[54px]" role="img" aria-label={`${events.length} events since 2018`}>
        {w > 0 && (
          <>
            <i className="absolute inset-x-0 top-[30px] h-px bg-line2" />
            {years.map(y => (
              <span
                key={y}
                className="absolute top-[38px] -translate-x-1/2 font-mono text-2xs text-fg3"
                style={{ left: X(`${y}-01-01`) }}
              >
                {y}
              </span>
            ))}
            {events.map((e, i) => (
              <i
                key={i}
                title={`${shortDate(e.date)} ${e.date.slice(0, 4)}: ${e.text}`}
                className="absolute h-[9px] w-[9px] -translate-x-1/2 rounded-full border-[1.5px] border-happened"
                style={{
                  left: X(e.date),
                  top: big(e.kind) ? 26 : 12,
                  background: big(e.kind) ? 'var(--happened)' : 'var(--s2)',
                }}
              />
            ))}
          </>
        )}
      </div>
      <p className="flex gap-4 text-2xs text-fg3">
        <span className="inline-flex items-center gap-2">
          <i className="h-2 w-2 rounded-full bg-happened" />
          war onset, on the line
        </span>
        <span className="inline-flex items-center gap-2">
          <i className="h-2 w-2 rounded-full border-[1.5px] border-happened" />
          strikes and the rest, above
        </span>
      </p>
    </section>
  )
}
