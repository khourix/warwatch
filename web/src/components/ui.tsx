import {
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
  type ErrorInfo,
} from 'react'
import { Link2, ArrowRight } from 'lucide-react'
import {
  levelVar,
  levelWord,
  zColor,
  routeHref,
  shortDate,
  parseGen,
  NOW_WORD,
  type Now,
  type Level,
  type Route,
} from '../data/data'
import { term, type TermKey } from '../data/glossary'
import { usePrefs, fmtTime } from '../app/settings'
import { EASE, T } from '../app/motion'
import { Popover } from './popover'

export function Mark({ size = 22, live = true }: { size?: number; live?: boolean }) {
  // The trace-W: a reading that dips, rises and dips again, ending in the live dot (a CSS pulse, so reduced motion stops it).
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path
        d="M3 9.5 9.6 24 16 13.6 22.4 24 26.2 15.4"
        stroke="currentColor"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="28" cy="10.4" r="3.1" fill="currentColor" data-live={live || undefined} />
    </svg>
  )
}
/* compact: below 360 px the name is read out but not drawn, so the phone bar's buttons fit */
export function Wordmark({
  size = 15.5,
  mark = true,
  compact = false,
}: {
  size?: number
  mark?: boolean
  compact?: boolean
}) {
  return (
    <span className="flex shrink-0 items-center gap-2 text-fg">
      {mark && <Mark size={size + 6} />}
      <span
        className={`font-semibold tracking-tighter ${compact ? 'max-[359px]:sr-only' : ''}`}
        style={{ fontSize: size }}
      >
        WarWatch
      </span>
    </span>
  )
}

/* copying a link: the clipboard where the browser allows it, else the older copy command; false when neither works */
export async function copyText(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t)
    return true
  } catch {
    /* not allowed here: try the older way */
  }
  try {
    const a = document.createElement('textarea')
    a.value = t
    a.setAttribute('readonly', '')
    a.style.cssText = 'position:fixed;opacity:0;top:0;left:0'
    document.body.appendChild(a)
    a.select()
    const ok = document.execCommand('copy')
    a.remove()
    return ok
  } catch {
    return false
  }
}
/* the Copy link button on a dossier or page: the shell copies the address with the view in it (App.tsx, ww-copy-link) */
export function CopyLink({ className = '' }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => dispatchEvent(new Event('ww-copy-link'))}
      className={`tap inline-flex min-h-8 shrink-0 items-center gap-2 rounded-r2 border border-edge px-3 text-2xs text-fg2 transition-colors duration-hover hover:border-fg3 hover:text-fg ${className}`}
    >
      <Link2 size={13} aria-hidden />
      Copy link
    </button>
  )
}

export function LevelChip({ level, size = 'sm' }: { level: Level; size?: 'sm' | 'lg' }) {
  const i = ['Normal', 'Watch', 'Elevated', 'Critical'].indexOf(level)
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-line2 ${size === 'lg' ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-2xs'} font-medium`}
      style={{ color: levelVar(level) }}
    >
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2, 3].map(k => (
          <i
            key={k}
            className={`${size === 'lg' ? 'h-2.5 w-[5px]' : 'h-2 w-1'} rounded-r1`}
            style={{ background: k <= i && i > 0 ? 'currentColor' : 'var(--line2)' }}
          />
        ))}
      </span>
      <span>{levelWord(level)}</span>
    </span>
  )
}

/* The one sparkline (audit D2). Variants:
   area  (default) a line over a faint fill, ending in a dot;
   line  the same without the fill;
   trend the board's 30-day reading: a thinner, quieter line on a 0..60+ scale, the Watch line (50) dotted, drawn in once.
   w='fill' measures its box and draws at that width. band shades a usual range; rule draws a dotted reference value.
   at places each point on a shared time axis (0 to 1), so several lines line up; zero counts up from 0 over a hairline. */
type SparkProps = {
  v: (number | null)[]
  w?: number | 'fill'
  h?: number
  variant?: 'area' | 'line' | 'trend'
  stroke?: string
  band?: [number, number]
  dot?: string
  rule?: number | false
  label?: string
  at?: number[]
  zero?: boolean
}
export function Spark(p: SparkProps) {
  if (p.w === 'fill') return <FillSpark {...p} />
  return <SparkSvg {...p} w={p.w ?? 96} />
}
function FillSpark(p: SparkProps) {
  const [ref, w] = useWidth<HTMLSpanElement>(),
    h = p.h ?? 24
  return (
    <span
      ref={ref}
      role={p.label ? 'img' : undefined}
      aria-label={p.label}
      className="block w-full"
      style={{ height: h }}
    >
      {w > 0 && <SparkSvg {...p} label={undefined} w={w} />}
    </span>
  )
}
function SparkSvg({
  v,
  w,
  h = 24,
  variant = 'area',
  stroke,
  band,
  dot,
  rule,
  label,
  at,
  zero,
}: SparkProps & { w: number }) {
  const trend = variant === 'trend'
  const xs = v.map((x, i) => [i, x] as const).filter(([, x]) => x != null) as [number, number][]
  if (xs.length < 2) return <span className="block" style={{ width: w, height: h }} aria-hidden />
  const ref = rule === false ? undefined : (rule ?? (trend ? 50 : undefined))
  const vals = xs.map(p => p[1])
  const lo = trend || zero ? 0 : Math.min(...vals, band?.[0] ?? Infinity, ref ?? Infinity)
  const hi = trend ? Math.max(60, ...vals) : Math.max(...vals, band?.[1] ?? -Infinity, ref ?? -Infinity),
    r = hi - lo || 1
  const pad = trend ? 1.5 : 3
  const X = (i: number) => (at ? at[i] : i / Math.max(1, v.length - 1)) * (w - 4) + 2,
    Y = (y: number) => h - pad - ((y - lo) / r) * (h - 2 * pad)
  const d = xs.map(([i, y], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join('')
  const last = xs[xs.length - 1],
    ink = stroke ?? (trend ? 'var(--fg3)' : 'var(--fg2)')
  return (
    <svg
      width={w}
      height={h}
      className="block overflow-visible"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {zero && <line x1={0} x2={w} y1={h - pad} y2={h - pad} stroke="var(--line)" />}
      {band && <rect x={0} width={w} y={Y(band[1])} height={Math.max(1, Y(band[0]) - Y(band[1]))} fill="var(--line)" />}
      {ref != null && <line x1={0} x2={w} y1={Y(ref)} y2={Y(ref)} stroke="var(--line2)" strokeDasharray="1.5 2.5" />}
      {variant === 'area' && <path d={`${d}L${X(last[0])},${h}L${X(xs[0][0])},${h}Z`} fill={ink} opacity={0.1} />}
      <path
        d={d}
        fill="none"
        stroke={ink}
        strokeWidth={trend ? 1.2 : 1.4}
        strokeLinejoin="round"
        className={trend ? 'ww-draw' : undefined}
        pathLength={trend ? 1 : undefined}
      />
      <circle
        cx={X(last[0])}
        cy={Y(last[1])}
        r={trend ? 1.9 : dot ? 2.4 : 2.2}
        fill={dot || (trend ? 'var(--fg2)' : ink)}
      />
    </svg>
  )
}

export function Strip({ h, n = 60 }: { h: number[]; n?: number }) {
  const v = h.slice(-n)
  return (
    <span className="grid h-5 w-full gap-px" style={{ gridTemplateColumns: `repeat(${v.length || 1}, minmax(0,1fr))` }}>
      {v.map((z, i) => (
        <i
          key={i}
          className="rounded-r1"
          style={{ background: z >= 0.3 ? zColor(z * 1.6) : 'var(--line)' }}
          title={`${v.length - i - 1} days ago`}
        />
      ))}
    </span>
  )
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line px-5 py-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="eyebrow">{title}</h3>
        {aside && <span className="text-2xs text-fg3">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/* The one tab bar (audit D2), in three variants:
   line  page and dossier tabs: a tablist with an underline; arrow keys, Home and End move between them (and choose, as the panels
         are cheap); only the chosen tab is in the tab order. Give panel to name the tabpanel they control (render it with tabPanel()).
   seg   a segmented switch for a view or an order: a group of pressed buttons in a bordered box.
   chip  the same as seg, drawn as round chips (inside a popover).
   A tab is [key, label, count?]. */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
  variant = 'line',
  id,
  panel,
  sticky,
  size = 'md',
  className = '',
}: {
  tabs: readonly (readonly [K, ReactNode, number?])[]
  value: K
  onChange: (v: K) => void
  label: string
  variant?: 'line' | 'seg' | 'chip'
  id?: string
  panel?: boolean
  sticky?: boolean
  size?: 'sm' | 'md'
  className?: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const [auto] = useState(() => `tb${++tabsN}`),
    tid = id ?? auto
  const count = (n?: number, on?: boolean) =>
    n != null && (
      <span className={`num ml-2 font-mono text-2xs ${on && variant !== 'line' ? 'text-selink/75' : 'text-fg3'}`}>
        {n}
      </span>
    )
  if (variant !== 'line') {
    const chip = variant === 'chip'
    return (
      <span
        role="group"
        aria-label={label}
        className={
          chip
            ? `flex gap-0.5 overflow-x-auto text-2xs ${className}`
            : `inline-flex shrink-0 rounded-r2 border border-edge p-0.5 ${size === 'sm' ? 'text-2xs' : 'text-xs'} ${className}`
        }
      >
        {tabs.map(([k, l, n]) => (
          <button
            key={k}
            type="button"
            aria-pressed={value === k}
            onClick={() => onChange(k)}
            className={`tap relative shrink-0 whitespace-nowrap ${chip ? 'rounded-full px-2 py-1' : `rounded-r2 ${size === 'sm' ? 'px-2 py-0.5' : 'px-3 py-1'}`} transition-colors duration-hover ${value === k ? `bg-sel text-selink ${chip ? '' : 'font-medium'}` : 'text-fg2 hover:text-fg'}`}
          >
            {l}
            {count(n, value === k)}
          </button>
        ))}
      </span>
    )
  }
  const key = (e: KeyboardEvent, i: number) => {
    const n = tabs.length,
      to =
        e.key === 'ArrowRight'
          ? (i + 1) % n
          : e.key === 'ArrowLeft'
            ? (i - 1 + n) % n
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? n - 1
                : null
    if (to == null) return
    e.preventDefault()
    onChange(tabs[to][0])
    refs.current[to]?.focus()
  }
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] ${sticky ? 'sticky top-[var(--stick,0px)] z-raised border-b border-line bg-s1' : ''} ${className}`}
    >
      {tabs.map(([k, l, n], i) => (
        <button
          key={k}
          ref={el => {
            refs.current[i] = el
          }}
          role="tab"
          id={`${tid}-tab-${k}`}
          aria-selected={value === k}
          aria-controls={panel ? `${tid}-panel` : undefined}
          tabIndex={value === k ? 0 : -1}
          onClick={() => onChange(k)}
          onKeyDown={e => key(e, i)}
          className={`relative shrink-0 px-3 pb-2 pt-2 text-sm max-[899px]:min-h-11 transition-colors focus-visible:outline-offset-[-2px] ${value === k ? 'text-fg' : 'text-fg3 hover:text-fg2'}`}
        >
          {l}
          {count(n)}
          {value === k && <i className="ww-fade absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-sel" />}
        </button>
      ))}
    </div>
  )
}
let tabsN = 0
export const tabPanel = (id: string, value: string) =>
  ({ role: 'tabpanel', id: `${id}-panel`, 'aria-labelledby': `${id}-tab-${value}` }) as const

/* the width of a box, kept as it resizes, so a chart draws at its real size (text in it stays the size it says) */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null),
    [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.clientWidth)
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

/* A link to a page of the app: a real address (open in a new tab, copy), and a plain click moves within the app */
export function Lnk({
  to,
  go,
  className,
  children,
  label,
  style,
}: {
  to: Route
  go: (r: Route) => void
  className?: string
  children: ReactNode
  label?: string
  style?: React.CSSProperties
}) {
  return (
    <a
      href={routeHref(to)}
      aria-label={label}
      className={className}
      style={style}
      onClick={e => {
        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        go(to)
      }}
    >
      {children}
    </a>
  )
}

/* A tag under a dossier's name: ink text; a data mark (a level, a lit tripwire, a base change) shows as a small dot before it */
export function Tag({ mark, children }: { mark?: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line2 px-2 py-0.5 text-2xs text-fg2">
      {mark && <i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: mark }} aria-hidden />}
      {children}
    </span>
  )
}

/* Three facts in a row under a hairline: the value, then what it is */
export function Facts({ items, className = '' }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={`grid grid-cols-3 border-t border-line pt-2 ${className}`}>
      {items.map(([v, label], i) => (
        <div key={i} className={`flex min-w-0 flex-col-reverse justify-end ${i ? 'border-l border-line pl-3' : ''}`}>
          <dt className="mt-1 text-2xs leading-snug text-fg3">{label}</dt>
          <dd className="num text-md font-medium leading-none tracking-tighter text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

/* A dossier section: a plain heading (h2 under the dossier's h1) with a quiet aside */
export function Block({
  title,
  aside,
  children,
  id,
}: {
  title: ReactNode
  aside?: ReactNode
  children: ReactNode
  id?: string
}) {
  return (
    <section className="border-b border-line px-5 pb-4 pt-3" aria-labelledby={id}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 id={id} className="text-xs font-semibold leading-tight text-fg">
          {title}
        </h2>
        {aside && <span className="text-2xs text-fg3">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/* The closing note of a dossier: dashed, quiet */
export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="mx-5 my-5 rounded-r2 border border-dashed border-line2 px-3 py-2 text-2xs leading-normal text-fg3 [&_b]:font-medium [&_b]:text-fg2">
      {children}
    </div>
  )
}

export const listAnim = (i: number) => ({
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: Math.min(i, 8) * 0.02, duration: T.arrive, ease: EASE },
})

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2 px-5 py-5" role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="ww-hold h-3.5 rounded-r1 bg-[var(--line)]" style={{ width: `${92 - i * 14}%` }} />
      ))}
    </div>
  )
}

/* Loading in the shape of what will land (proposal 16), so nothing shifts when the data arrives:
   page: a title, its counts and two panes; theatre: the two chips, the question, the tabs and the tile grid; tiles: a grid of boxes;
   rows: list rows at the list's own height; block: one pane. */
/* the map's pane before the map library has drawn (audit D4): the ocean's colour and a still globe outline, faded in once */
export function MapHold() {
  return (
    <div
      className="ww-hold absolute inset-0 grid place-items-center bg-[var(--ocean)]"
      aria-busy="true"
      aria-label="Loading the map"
    >
      <i
        className="aspect-square w-[min(56%,56vh)] rounded-full border border-line bg-[var(--land)] opacity-60"
        aria-hidden
      />
    </div>
  )
}

export function Shape({ kind, n = 6 }: { kind: 'page' | 'theatre' | 'tiles' | 'rows' | 'block'; n?: number }) {
  /* still, never pulsing ("nothing loops", audit D4): the shape fades in once, a moment after the page asks, so a quick load shows nothing */
  const b = 'ww-hold rounded-r2 bg-[var(--line)]'
  const box = (c = '') => <div className={`${b} ${c}`} />
  const body =
    kind === 'page' ? (
      <div className="flex h-full flex-col gap-3 px-5 py-4">
        <div className="flex items-center gap-6">
          {box('h-7 w-32')}
          {box('h-5 w-20')}
          {box('h-5 w-20')}
          {box('h-5 w-20')}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[288px_minmax(0,1fr)] gap-3 max-[899px]:grid-cols-1">
          {box('h-full')}
          <div className="flex flex-col gap-3">
            {box('h-40')}
            {box('flex-1')}
          </div>
        </div>
      </div>
    ) : kind === 'theatre' ? (
      <div className="flex h-full flex-col gap-3 px-5 py-3">
        <div className="flex gap-2">
          {box('h-7 w-36')}
          {box('h-7 w-40')}
        </div>
        {box('h-4 w-[90%]')}
        {box('h-4 w-[60%]')}
        <div className="mt-2 flex gap-6">
          {[0, 1, 2, 3].map(i => (
            <span key={i}>{box('h-5 w-16')}</span>
          ))}
        </div>
        <div className="mt-1 grid min-h-0 flex-1 grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)] grid-rows-[1fr_.6fr_.8fr] gap-2 max-[899px]:grid-cols-1">
          {box()}
          {box()}
          <div className={`${b} col-span-2 max-[899px]:col-span-1`} />
          <div className={`${b} col-span-2 max-[899px]:col-span-1`} />
        </div>
      </div>
    ) : kind === 'tiles' ? (
      <div className="grid h-full grid-cols-4 content-start gap-3 p-3 max-[899px]:grid-cols-2">
        {Array.from({ length: n }, (_, i) => (
          <div key={i}>
            {box('aspect-[2/1] w-full')}
            {box('mt-1 h-3 w-3/4')}
          </div>
        ))}
      </div>
    ) : kind === 'rows' ? (
      <div className="px-4 py-1">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="flex h-12 items-center gap-3 border-t border-line first:border-0">
            {box('h-3.5 flex-1')}
            {box('h-3.5 w-16')}
            {box('h-3.5 w-10')}
          </div>
        ))}
      </div>
    ) : (
      <div className="h-full p-3">{box('h-full min-h-24')}</div>
    )
  return (
    <div className="h-full" role="status" aria-busy="true" aria-label="Loading">
      {body}
    </div>
  )
}

/* A term or number that explains itself: tap it, or focus it from the keyboard, for what it means, where it comes from and (with
   asOf) when it was last updated. The words come from glossary.ts. Hover shows it too; Escape, a second tap or a tap elsewhere
   hides it. Never put one inside another button or link. */
let explainN = 0
/* the opening's shape while its sentence is worked out: three lines of the serif voice and the "How to read this" line */
export function OpeningHold({ className = '' }: { className?: string }) {
  const bar = 'ww-hold h-3.5 rounded-r1 bg-[var(--line)]'
  return (
    <div className={`flex h-[89px] max-w-[860px] flex-col gap-2 pt-1 ${className}`} aria-hidden>
      <div className={`${bar} w-[96%]`} />
      <div className={`${bar} w-[90%]`} />
      <div className={`${bar} w-[48%]`} />
      <div className={`${bar} mt-1 h-3 w-24`} />
    </div>
  )
}
/* A page's opening (audit B4): one sentence worked out from the data, in the serif voice, and the page's explanation folded under
   "How to read this" */
export function Opening({
  sentence,
  how,
  className = '',
}: {
  sentence: ReactNode
  how?: ReactNode
  className?: string
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="max-w-[860px] font-serif text-md leading-snug text-fg2 [text-wrap:pretty]">{sentence}</p>
      {how && (
        <details className="group mt-1 max-w-[860px]">
          <summary className="tap inline-flex cursor-pointer items-center text-2xs text-fg3 underline decoration-line2 underline-offset-[3px] hover:text-fg2">
            How to read this
          </summary>
          <div className="mt-1 text-xs leading-normal text-fg2">{how}</div>
        </details>
      )}
    </div>
  )
}

export function Explain({
  k,
  asOf,
  children,
  className = '',
}: {
  k: TermKey
  asOf?: string
  children?: ReactNode
  className?: string
}) {
  const t = term(k),
    { prefs } = usePrefs()
  const [id] = useState(() => `xp-${++explainN}`)
  const btn = useRef<HTMLButtonElement>(null),
    tip = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState(false),
    [pinned, setPinned] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null)
  const open = hover || pinned
  /* on touch a tapped term opens as a sheet at the foot of the screen, with a close button (proposal 33) */
  const sheet = pinned && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const when = asOf ? fmtAsOf(asOf, prefs.tz) : ''
  useLayoutEffect(() => {
    if (!open || !btn.current || sheet) {
      setPos(null)
      return
    }
    const place = () => {
      const r = btn.current!.getBoundingClientRect(),
        w = Math.min(300, innerWidth - 32),
        h = tip.current?.offsetHeight || 120
      const up = r.bottom + 8 + h > innerHeight - 8 && r.top - 8 - h > 8
      setPos({ left: Math.max(16, Math.min(r.left, innerWidth - 16 - w)), top: up ? r.top - 8 - h : r.bottom + 8, up })
    }
    place()
    addEventListener('resize', place)
    addEventListener('scroll', place, true)
    return () => {
      removeEventListener('resize', place)
      removeEventListener('scroll', place, true)
    }
  }, [open])
  useEffect(() => {
    if (!pinned) return
    const away = (e: PointerEvent) => {
      if (!btn.current?.contains(e.target as Node) && !tip.current?.contains(e.target as Node)) {
        setPinned(false)
        setHover(false)
      }
    }
    addEventListener('pointerdown', away)
    return () => removeEventListener('pointerdown', away)
  }, [pinned])
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-describedby={id}
        onClick={() => {
          setPinned(p => !p)
          setHover(false)
        }}
        onFocus={e => {
          if (e.currentTarget.matches(':focus-visible')) setHover(true)
        }}
        onBlur={() => {
          setHover(false)
          setPinned(false)
        }}
        onPointerEnter={e => {
          if (e.pointerType === 'mouse') setHover(true)
        }}
        onPointerLeave={e => {
          if (e.pointerType === 'mouse') setHover(false)
        }}
        onKeyDown={e => {
          if (e.key === 'Escape' && open) {
            e.preventDefault()
            e.stopPropagation()
            setHover(false)
            setPinned(false)
          }
        }}
        className={`cursor-help text-left [text-transform:inherit] underline decoration-dotted decoration-[color-mix(in_oklab,currentColor_55%,transparent)] underline-offset-[3px] hover:decoration-current ${className}`}
      >
        {children ?? t.term}
      </button>
      <span id={id} hidden>
        {t.says} {t.from}
        {when ? ` Updated ${when}.` : ''}
      </span>
      <Popover variant="sheet" open={open && sheet} label={t.term} panelRef={tip}>
        <div className="flex items-start justify-between gap-3">
          <b className="pt-2 text-md font-semibold text-fg">{t.term}</b>
          <button
            type="button"
            onClick={() => {
              setPinned(false)
              setHover(false)
            }}
            className="tap grid h-10 w-10 shrink-0 place-items-center rounded-full border border-edge text-fg"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        <p className="mt-1">{t.says}</p>
        <p className="mt-1">{t.from}</p>
        {when && <p className="num mt-1 text-xs">Updated {when}</p>}
        <a
          href={routeHref({ v: 'glossary', term: k })}
          onClick={e => {
            e.preventDefault()
            setPinned(false)
            history.pushState(null, '', routeHref({ v: 'glossary', term: k }))
            dispatchEvent(new PopStateEvent('popstate'))
          }}
          className="lnk mt-2 inline-flex min-h-11 items-center text-sm"
        >
          In the glossary
        </a>
      </Popover>
      <Popover
        variant="card"
        open={open && !sheet}
        label={t.term}
        panelRef={tip}
        up={pos?.up}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        className="font-normal not-italic tracking-normal"
        style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
      >
        <b className="block font-sans font-medium text-fg">{t.term}</b>
        <span className="mt-0.5 block font-sans">{t.says}</span>
        <span className="mt-1 block font-sans">{t.from}</span>
        {when && <span className="num mt-1 block font-sans text-2xs text-fg2">Updated {when}</span>}
        {/* the term's place in the glossary; mousedown keeps the focus on the term, so the card stays open until the click lands */}
        <a
          href={routeHref({ v: 'glossary', term: k })}
          tabIndex={-1}
          onMouseDown={e => e.preventDefault()}
          onClick={e => {
            e.preventDefault()
            setPinned(false)
            setHover(false)
            history.pushState(null, '', routeHref({ v: 'glossary', term: k }))
            dispatchEvent(new PopStateEvent('popstate'))
          }}
          className="lnk mt-1 block font-sans text-2xs"
        >
          In the glossary
        </a>
      </Popover>
    </>
  )
}
/* "13 Nov, 15:14 UTC" for a run time, "2 Nov" for a day */
export function fmtAsOf(s: string, tz: 'utc' | 'local') {
  if (s.length <= 10) return shortDate(s)
  const d = parseGen(s)
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: tz === 'utc' ? 'UTC' : undefined })}, ${fmtTime(d, tz)}`
}

/* A part of the app that failed to load or to draw shows a short plain message and a Reload, and the rest keeps working. A part of
   the code that cannot be fetched is almost always a tab left open across an update: the old files are gone, so it says that. */
const CHUNK =
  /dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i
export const updatedSince = (e: unknown) => CHUNK.test(e instanceof Error ? `${e.name} ${e.message}` : String(e))
/* top: the boundary around the whole app, where nothing else is left to keep working */
type BoundaryProps = { what: string; children: ReactNode; float?: boolean; quiet?: boolean; at?: string; top?: boolean }
export class Boundary extends Component<BoundaryProps, { error: unknown }> {
  state: { error: unknown } = { error: null }
  static getDerivedStateFromError(error: unknown) {
    return { error }
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.warn(`WarWatch: ${this.props.what} failed`, error, info.componentStack?.split('\n').slice(0, 4).join('\n'))
  }
  render() {
    if (this.state.error == null) return this.props.children
    if (this.props.quiet) return null
    const updated = updatedSince(this.state.error)
    const body = (
      <>
        <p className="text-xs leading-normal text-fg">
          {updated
            ? `WarWatch was updated since this page was opened, so ${this.props.what} could not load.`
            : `Something went wrong while showing ${this.props.what}.`}
        </p>
        <p className="mt-0.5 text-xs leading-normal text-fg2">
          {updated
            ? 'Reload to get the new version.'
            : this.props.top
              ? 'Reloading usually fixes it.'
              : 'The rest of the page still works. Reloading usually fixes it.'}
        </p>
        <button
          type="button"
          onClick={() => location.reload()}
          className="tap mt-2 min-h-9 rounded-r2 border border-edge px-3 text-xs font-medium text-fg hover:border-fg3"
        >
          Reload
        </button>
      </>
    )
    return this.props.float ? (
      <div
        role="alert"
        className="fixed inset-x-3 bottom-[84px] z-top mx-auto max-w-[440px] rounded-r3 border border-line2 bg-s1 px-4 py-3 shadow-[var(--shadow)] min-[900px]:bottom-6"
      >
        {body}
      </div>
    ) : (
      <div role="alert" className={`${this.props.at ?? 'm-5'} rounded-r3 border border-line bg-s1 px-4 py-3`}>
        {body}
      </div>
    )
  }
}

/* When loading fails, say why and offer a way on (proposal 27): what did not load, the likely reason (offline, a file missing
   from this run, a server error), Try again, and a way back when there is somewhere to go back to. */
export function failReason(error: unknown): string {
  const m = error instanceof Error ? error.message : String(error ?? '')
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    return 'You are offline. It loads again when the connection returns.'
  const http = m.match(/HTTP (\d{3})/)
  if (http && http[1] === '404')
    return 'The file is missing from this run. The next run, within 30 minutes, usually brings it back.'
  if (http) return `The server answered with an error (HTTP ${http[1]}). That usually passes within a few minutes.`
  if (/Failed to fetch|NetworkError|Load failed|network|aborted|timed? ?out/i.test(m))
    return 'The connection dropped before it arrived, or you are offline.'
  if (/JSON|Unexpected (token|end)|not an object/i.test(m))
    return 'The file arrived incomplete. Trying again usually fixes it.'
  return 'Something went wrong while loading it.'
}
export function Failed({
  what,
  error,
  retry,
  back,
  className = 'm-5',
}: {
  what: string
  error: unknown
  retry?: () => void
  back?: [string, () => void]
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!busy) return
    const t = setTimeout(() => setBusy(false), 4000)
    return () => clearTimeout(t)
  }, [busy])
  return (
    <div role="alert" className={`${className} rounded-r3 border border-line bg-s2 px-4 py-3`}>
      <p className="text-sm font-medium leading-normal text-fg">Could not load {what}.</p>
      <p className="mt-0.5 text-xs leading-normal text-fg2">{failReason(error)}</p>
      {(retry || back) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {retry && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                retry()
              }}
              className="tap min-h-9 rounded-r2 bg-sel px-3 text-xs font-medium text-selink"
            >
              {busy ? 'Trying again…' : 'Try again'}
            </button>
          )}
          {back && (
            <button
              type="button"
              onClick={back[1]}
              className="tap min-h-9 rounded-r2 border border-edge px-3 text-xs text-fg hover:border-fg3"
            >
              {back[0]}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
/* the connection as the browser reports it */
export function useOnline() {
  const [on, setOn] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false)
  useEffect(() => {
    const up = () => setOn(true),
      down = () => setOn(false)
    addEventListener('online', up)
    addEventListener('offline', down)
    return () => {
      removeEventListener('online', up)
      removeEventListener('offline', down)
    }
  }, [])
  return on
}

/* The door at the end of a page (proposal 18, rule 5): reaching the bottom is never a stop */
export function Door({
  to,
  go,
  label,
  sub,
  className = '',
}: {
  to: Route
  go: (r: Route) => void
  label: ReactNode
  sub?: ReactNode
  className?: string
}) {
  return (
    <Lnk
      to={to}
      go={go}
      className={`group mt-4 flex min-h-14 items-center gap-3 rounded-r3 border border-line2 bg-s2 px-4 py-3 text-left transition-colors duration-hover hover:border-fg3 ${className}`}
    >
      <span className="min-w-0 flex-1">
        <span className="eyebrow block">Next</span>
        <span className="mt-1 block text-md font-medium leading-tight text-fg">{label}</span>
        {sub && <span className="mt-0.5 block text-2xs leading-snug text-fg2">{sub}</span>}
      </span>
      <ArrowRight
        size={18}
        aria-hidden
        className="shrink-0 text-fg2 transition-transform duration-hover group-hover:translate-x-0.5"
      />
    </Lnk>
  )
}

/* the Now answer as a mark and a word, in the ivory kept for things that happened; the mark reads without colour */
export function NowMark({
  now,
  word = true,
  className = '',
}: {
  now?: Now | null
  word?: boolean
  className?: string
}) {
  if (!now) return word ? <span className={`text-fg3 ${className}`}>–</span> : null
  const fill =
    now === 'war'
      ? 'var(--happened)'
      : now === 'strikes'
        ? 'linear-gradient(90deg, var(--happened) 50%, transparent 50%)'
        : 'transparent'
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-happened ${className}`}>
      <i
        aria-hidden
        className="block h-[8px] w-[8px] shrink-0 border-[1.5px] border-happened"
        style={{ background: fill }}
      />
      {word && NOW_WORD[now]}
    </span>
  )
}

/* The board and the map point at each other: resting on a theatre in one lights its twin in the other, in colour only, so nothing
   moves or changes size. A short delay keeps a pointer passing across the board from flickering the map. */
let hoverTimer = 0
export const hoverTheatre = (id: string | null) => {
  clearTimeout(hoverTimer)
  hoverTimer = window.setTimeout(
    () => dispatchEvent(new CustomEvent<string | null>('ww-hover', { detail: id })),
    id ? 90 : 0,
  )
}
export function useHoveredTheatre() {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    const f = (e: Event) => setId((e as CustomEvent<string | null>).detail)
    addEventListener('ww-hover', f)
    return () => removeEventListener('ww-hover', f)
  }, [])
  return id
}

/* The one key to the amber scale (how far from usual, in SD): the Signals page, its grid of where it is unusual, and a theatre's
   60-day group strips. brief: the four words only, with the SD steps read out and in the tooltip, for a chart's foot. */
export const AMBER_KEY: [string, string, string][] = [
  ['var(--z0)', 'usual', 'under 1'],
  ['var(--z1)', 'raised', '1 to 2'],
  ['var(--z2)', 'unusual', '2 to 3'],
  ['var(--z3)', 'strong', '3 or more'],
]
export function AmberKey({ className = '', brief = false }: { className?: string; brief?: boolean }) {
  return (
    <div
      role="group"
      aria-label="Key to the amber scale: how far from usual, in SD"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg3 ${className}`}
    >
      {!brief && <span className="font-medium text-fg2">From usual</span>}
      {AMBER_KEY.map(([c, w, sd]) => (
        <span key={w} className="inline-flex items-center gap-2" title={`${w}: ${sd} SD from usual`}>
          <i aria-hidden className="h-2.5 w-2.5 rounded-r1" style={{ background: c }} />
          {brief ? (
            <>
              {w}
              <span className="sr-only">, {sd} SD from usual</span>
            </>
          ) : (
            `${w}, ${sd}`
          )}
        </span>
      ))}
    </div>
  )
}
/* the same scale as a ramp, for a chart's header where a line of four words does not fit: the two ends in words, the four steps
   as swatches, each named in its tooltip; read out in full */
export function AmberRamp({ className = '' }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Key: usual, under 1 SD from usual; raised, 1 to 2; unusual, 2 to 3; strong, 3 or more"
      className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}
    >
      usual
      {AMBER_KEY.map(([c, w, sd]) => (
        <i key={w} title={`${w}: ${sd} SD from usual`} className="h-2.5 w-2.5 rounded-r1" style={{ background: c }} />
      ))}
      strong
    </span>
  )
}
