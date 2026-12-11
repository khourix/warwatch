import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { m, AnimatePresence } from 'motion/react'
import { ChevronLeft, ChevronRight, ChevronUp, ChevronDown, X } from 'lucide-react'
import { wireName, type Tell } from '../data/data'

/* The one-screen kit (design proposal "One screen per question", 2 Dec 2026). The page never scrolls; going deeper is always one of
   three moves: pinned tabs, a pager or day stepper, or a drawer. A list of like things may scroll inside its own pane (version B of
   the rule), always with a count beside it. These are the parts every page is built from; ?kit shows each of them.

   Motion comes from motion.ts (audit D1): 120 ms hover, press, a switch; 180 ms a tab underline, chips, anything leaving; 240 ms
   a pane, a drawer, a sheet arriving; 400 ms re-rank, row to dossier, anything that travels. One easing curve. Nothing loops, and
   nothing moves unless you acted or the data changed. Reduced motion turns every move into a short cross-fade. */
export { EASE, EASE_EXIT, EASE_X, T } from '../app/motion'
import { EASE, EASE_EXIT, EASE_X, EASE_X_CSS, MS, T } from '../app/motion'

/* ---------------------------------------------------------------- Pane */
/* A fixed-height region: a title row (with an aside), optional pinned tabs, a body that fills the rest, and a foot line for the
   pager and key hints. scroll: the body may scroll inside itself (a list of like things, version B); otherwise it clips. */
export function Pane({
  title,
  aside,
  tabs,
  foot,
  children,
  className = '',
  bodyClass = '',
  scroll = false,
  label,
  id,
}: {
  title?: ReactNode
  aside?: ReactNode
  tabs?: ReactNode
  foot?: ReactNode
  children: ReactNode
  className?: string
  bodyClass?: string
  scroll?: boolean
  label?: string
  id?: string
}) {
  return (
    <section
      aria-label={label}
      aria-labelledby={!label && title ? id : undefined}
      className={`flex min-h-0 min-w-0 flex-col rounded-r3 border border-line bg-s1 ${className}`}
    >
      {(title || aside) && (
        <div className="flex min-w-0 shrink-0 items-baseline justify-between gap-x-3 px-4 pb-2 pt-3">
          {title && (
            <h2 id={id} className="eyebrow min-w-0 truncate">
              {title}
            </h2>
          )}
          {aside && <span className="min-w-0 shrink-0 text-right text-2xs text-fg3">{aside}</span>}
        </div>
      )}
      {tabs}
      <div
        data-pane-body
        className={`relative min-h-0 flex-1 ${scroll ? 'scroll-thin overflow-y-auto overflow-x-hidden' : 'overflow-hidden'} ${bodyClass}`}
      >
        {children}
      </div>
      {foot && (
        <div className="flex min-h-9 shrink-0 items-center gap-2 border-t border-line px-4 py-1 text-2xs text-fg3">
          {foot}
        </div>
      )}
    </section>
  )
}

/* ---------------------------------------------------------------- Pager and day stepper */
/* paging state for a list: the page, the page size and the slice. fit: a box whose height sets how many rows fit (rowH each). */
export function usePager<T>(items: T[], size: number, resetKey?: unknown) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(items.length / Math.max(1, size)))
  useEffect(() => {
    setPage(0)
  }, [resetKey])
  useEffect(() => {
    if (page > pages - 1) setPage(pages - 1)
  }, [page, pages])
  const p = Math.min(page, pages - 1)
  return {
    page: p,
    pages,
    setPage,
    from: p * size,
    to: Math.min(items.length, (p + 1) * size),
    slice: items.slice(p * size, (p + 1) * size),
    total: items.length,
    next: () => setPage(x => Math.min(pages - 1, x + 1)),
    prev: () => setPage(x => Math.max(0, x - 1)),
  }
}
/* how many rows of rowH fit in the box (at least min): a list pages by what the screen holds, never by a guess. Rows whose text
   wraps are taller than rowH: when the rows on screen average more, the count follows them, so the last row is not cut by the foot
   (click-through audit). It is worked out when the box changes size, not on every page, so the pages do not reshuffle. */
export function useFit<E extends HTMLElement>(rowH: number, min = 3): [(el: E | null) => void, number] {
  /* a callback ref: the list may mount after the first render (while its data loads), and the count must follow it */
  const [el, setEl] = useState<E | null>(null),
    [n, setN] = useState(min)
  useLayoutEffect(() => {
    if (!el) return
    const f = () => {
      const kids = [...el.children] as HTMLElement[],
        avg = kids.length > 1 ? kids.reduce((a, k) => a + k.offsetHeight, 0) / kids.length : 0
      setN(Math.max(min, Math.floor(el.clientHeight / Math.max(rowH, avg))))
    }
    f()
    const ro = new ResizeObserver(f)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el, rowH, min])
  return [setEl, n]
}

/* a box that grows to hold its tallest page and does not shrink back while key stays the same (click-through audit): paging a grid
   whose names take one line on one page and two on the next no longer moves the tiles under it up and down. A new key (another
   theatre) starts again from the content's own height. */
export function useNoShrink<E extends HTMLElement>(key: unknown): [(el: E | null) => void, CSSProperties | undefined] {
  const [el, setEl] = useState<E | null>(null),
    [h, setH] = useState(0)
  useLayoutEffect(() => {
    setH(0)
    if (!el) return
    const f = () => setH(x => Math.max(x, el.offsetHeight))
    f()
    const ro = new ResizeObserver(f)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el, key])
  return [setEl, h ? { minHeight: h } : undefined]
}

/* a row that scrolls sideways says so: while more of it sits past the right edge, its end fades (click-through audit; on a tablet
   the scrollbar is hidden, so the last picture looked cut) */
export function useMoreRight<E extends HTMLElement>(): [(el: E | null) => void, boolean] {
  const [el, setEl] = useState<E | null>(null),
    [more, setMore] = useState(false)
  useLayoutEffect(() => {
    if (!el) return
    const f = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
    f()
    el.addEventListener('scroll', f, { passive: true })
    const ro = new ResizeObserver(f)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', f)
      ro.disconnect()
    }
  }, [el])
  return [setEl, more]
}

/* "1–6 of 980" with two arrows; vertical: arrows up and down (a list that pages down). Both answer ← → when keys is on. */
export function Pager({
  from,
  to,
  total,
  prev,
  next,
  page,
  pages,
  label = 'items',
  vertical = false,
  dots = false,
  keys = false,
  className = '',
}: {
  from: number
  to: number
  total: number
  prev: () => void
  next: () => void
  page: number
  pages: number
  label?: string
  vertical?: boolean
  dots?: boolean
  keys?: boolean
  className?: string
}) {
  useArrowKeys(keys && pages > 1, prev, next)
  if (total === 0) return null
  const btn =
    'tap grid h-7 w-7 place-items-center rounded-r1 border border-edge text-fg2 transition-colors duration-hover hover:border-fg3 hover:text-fg'
  const P = vertical ? ChevronUp : ChevronLeft,
    N = vertical ? ChevronDown : ChevronRight
  return (
    /* one height with or without its arrows (28 px), so a list that drops to one page does not move what sits under it */
    <span
      className={`inline-flex min-h-7 shrink-0 items-center gap-2 ${className}`}
      role="group"
      aria-label={`${label} pages`}
    >
      {dots && pages > 1 && pages <= 12 && (
        <span className="mr-1 flex gap-1" aria-hidden>
          {Array.from({ length: pages }, (_, i) => (
            <i key={i} className={`h-1.5 w-1.5 rounded-full ${i === page ? 'bg-fg' : 'bg-line2'}`} />
          ))}
        </span>
      )}
      <span className="num whitespace-nowrap text-2xs text-fg3" aria-live="polite">
        {total <= to - from
          ? `${total} ${total === 1 ? label.replace(/s$/, '') : label}`
          : `${from + 1}–${to} of ${total}`}
      </span>
      {pages > 1 && (
        <>
          <button type="button" onClick={prev} disabled={page === 0} aria-label={`Previous ${label}`} className={btn}>
            <P size={13} aria-hidden />
          </button>
          <button
            type="button"
            onClick={next}
            disabled={page >= pages - 1}
            aria-label={`Next ${label}`}
            className={btn}
          >
            <N size={13} aria-hidden />
          </button>
        </>
      )}
    </span>
  )
}

/* ← and → (or ↑ ↓ with vertical) for the pager or stepper on screen, unless the focus is in a field, a slider, a tab list or a grid
   that uses the arrows itself */
const OWN_ARROWS =
  'input,textarea,select,[contenteditable],[role=slider],[role=tablist],[role=grid],[role=listbox],[role=tab]'
export function useArrowKeys(on: boolean, prev: () => void, next: () => void, axis: 'x' | 'y' = 'x') {
  const r = useRef({ prev, next })
  r.current = { prev, next }
  useEffect(() => {
    if (!on) return
    const k = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement)?.closest?.(OWN_ARROWS) ||
        document.querySelector('[aria-modal="true"]')
      )
        return
      const [a, b] = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
      if (e.key === a) {
        e.preventDefault()
        r.current.prev()
      } else if (e.key === b) {
        e.preventDefault()
        r.current.next()
      }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [on, axis])
}

/* ---------------------------------------------------------------- key hints */
/* the hint line at the foot of a pane: the same five keys work on every page, and each pane names the ones it answers */
export function Keys({ items, className = '' }: { items: [string[], string][]; className?: string }) {
  return (
    <span
      className={`flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg3 max-[899px]:hidden pointer-coarse:hidden ${className}`}
      aria-hidden
    >
      {items.map(([ks, what]) => (
        <span key={what} className="inline-flex items-center gap-1">
          {ks.map(k => (
            <kbd
              key={k}
              className="grid h-[18px] min-w-[18px] place-items-center rounded-r1 border border-line2 px-1 font-mono text-2xs leading-none text-fg2"
            >
              {k}
            </kbd>
          ))}
          <span className="ml-0.5">{what}</span>
        </span>
      ))}
    </span>
  )
}

/* ---------------------------------------------------------------- Drawer */
/* Full-height detail over the side of a pane. One at a time, closed by Esc or its ×. It slides in from the side it belongs to and
   leaves the same way; the list behind it does not move, and the row it was opened from stays marked. */
export function Drawer({
  open,
  onClose,
  label,
  children,
  side = 'right',
  width = 'min(600px, 46vw)',
  className = '',
}: {
  open: boolean
  onClose: () => void
  label: string
  children: ReactNode
  side?: 'right' | 'left'
  width?: string
  className?: string
}) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault()
        onClose()
      }
    }
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  }, [open, onClose])
  const dx = side === 'right' ? 40 : -40
  return (
    <AnimatePresence>
      {open && (
        <m.aside
          role="complementary"
          aria-label={label}
          initial={{ x: dx, opacity: 0 }}
          animate={{ x: 0, opacity: 1, transition: { duration: T.arrive, ease: EASE } }}
          exit={{ x: dx, opacity: 0, transition: { duration: T.leave, ease: EASE_EXIT } }}
          className={`absolute inset-y-0 z-chrome flex flex-col border-line bg-s1 shadow-[-18px_0_40px_-18px_rgba(0,0,0,.6)] ${side === 'right' ? 'right-0 border-l' : 'left-0 border-r'} ${className}`}
          style={{ width }}
        >
          {children}
        </m.aside>
      )}
    </AnimatePresence>
  )
}
export function DrawerClose({ onClose, label = 'Close' }: { onClose: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={label}
      className="tap grid h-8 w-8 shrink-0 place-items-center rounded-r1 text-fg3 hover:bg-s2 hover:text-fg"
    >
      <X size={16} />
    </button>
  )
}

/* ---------------------------------------------------------------- Light panel */
/* The 12 tripwires as lights with short names, always in the same order and place, so a lit one is found at a glance. A new firing
   pops and sends out one ring, then rests as a steady light; it never pulses again (amber: a tripwire is build-up data). */
export function LightPanel({
  tells,
  unknown = false,
  cols = 4,
  onPick,
  picked,
  className = '',
  small = false,
}: {
  tells: Tell[]
  unknown?: boolean
  cols?: number
  onPick?: (id: string) => void
  picked?: string | null
  className?: string
  small?: boolean
}) {
  const seen = useRef<Set<string> | null>(null)
  const fresh = (id: string) => {
    const s = seen.current
    return !!s && !s.has(id)
  }
  useEffect(() => {
    seen.current = new Set(tells.filter(x => x.on).map(x => x.id))
  })
  /* the first paint lights every lit one once; later paints light only the ones that turned on since */
  const first = seen.current == null
  return (
    <ul
      className={`grid gap-2 ${className}`}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      aria-label="Tripwires"
    >
      {tells.map(x => {
        const on = x.on,
          pop = on && (first || fresh(x.id)),
          Tag = onPick ? 'button' : 'span'
        return (
          <li key={x.id} className="min-w-0">
            <Tag
              {...(onPick
                ? { type: 'button' as const, onClick: () => onPick(x.id), 'aria-pressed': picked === x.id }
                : {})}
              title={`${x.name}${on ? ', lit' : ''}`}
              className={`flex h-full w-full min-w-0 items-start rounded-r2 border text-left leading-tight transition-colors duration-hover flex-col ${small ? 'gap-0.5 px-2 py-1 text-2xs' : 'gap-1 px-3 py-2 text-2xs'}
              ${on ? 'border-[color-mix(in_srgb,var(--z2)_55%,transparent)] bg-[color-mix(in_srgb,var(--z2)_10%,transparent)] font-medium text-fg' : 'border-line text-fg3'} ${picked === x.id ? 'outline outline-1 outline-sel' : ''} ${onPick ? 'hover:border-line2' : ''}`}
            >
              <i
                aria-hidden
                className={`relative block h-2.5 w-2.5 shrink-0 rounded-full border-[1.5px] ${on ? `border-z2 bg-z2 ${pop ? 'lamp-pop' : ''}` : unknown ? 'border-dashed border-line2' : 'border-line2'}`}
              />
              <span className="min-w-0 break-normal">{wireName(x)}</span>
              <span className="sr-only">{unknown ? ', not kept' : on ? ', lit' : ', not lit'}</span>
            </Tag>
          </li>
        )
      })}
    </ul>
  )
}

/* ---------------------------------------------------------------- Scorecard tile */
/* One question, one large figure, one small scale, one line of meaning */
export function ScoreTile({
  q,
  figure,
  unit,
  scale,
  meaning,
  mark,
  className = '',
}: {
  q: ReactNode
  figure: ReactNode
  unit?: ReactNode
  scale?: ReactNode
  meaning?: ReactNode
  mark?: ReactNode
  className?: string
}) {
  return (
    <div className={`flex min-w-0 flex-col rounded-r3 border border-line bg-s2 px-4 pb-3 pt-3 ${className}`}>
      {mark && <div className="mb-1 flex items-center gap-2 text-2xs text-fg2">{mark}</div>}
      <h2 className="text-sm font-medium leading-snug text-fg">{q}</h2>
      <p className="num mt-2 text-xl font-medium leading-none tracking-tighter text-fg">{figure}</p>
      {unit && <p className="mt-1 text-2xs leading-snug text-fg3">{unit}</p>}
      {scale && <div className="mt-2">{scale}</div>}
      <span className="flex-1" />
      {meaning && (
        <p data-meaning className="mt-2 text-2xs leading-normal text-fg2">
          {meaning}
        </p>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- Status bar filter */
/* A bar split by count that filters the page when you pick a part of it; picking the part again clears it */
export function StatusFilter({
  parts,
  value,
  onChange,
  label,
}: {
  parts: { k: string; n: number; word: string; tone: string; open?: boolean }[]
  value: string | null
  onChange: (k: string | null) => void
  label: string
}) {
  const total = parts.reduce((a, p) => a + p.n, 0) || 1
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <div className="flex h-2.5 gap-1" aria-hidden>
        {parts
          .filter(p => p.n > 0)
          .map(p => (
            <button
              key={p.k}
              type="button"
              tabIndex={-1}
              onClick={() => onChange(value === p.k ? null : p.k)}
              className={`h-full rounded-r1 transition-opacity duration-hover ${value && value !== p.k ? 'opacity-30' : ''}`}
              style={{
                flexGrow: p.n,
                flexBasis: 0,
                minWidth: 8,
                background: p.open ? 'transparent' : p.tone,
                boxShadow: p.open ? 'inset 0 0 0 1px var(--line2)' : undefined,
              }}
            />
          ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {parts.map(p => (
          <button
            key={p.k}
            type="button"
            aria-pressed={value === p.k}
            disabled={!p.n}
            onClick={() => onChange(value === p.k ? null : p.k)}
            className={`tap inline-flex items-center gap-2 rounded-r1 text-xs transition-colors duration-hover ${value === p.k ? 'text-fg underline decoration-line2 underline-offset-4' : value ? 'text-fg3 hover:text-fg2' : 'text-fg2 hover:text-fg'}`}
          >
            <i
              aria-hidden
              className="h-2 w-2 rounded-full"
              style={{
                background: p.open ? 'transparent' : p.tone,
                boxShadow: p.open ? 'inset 0 0 0 1px var(--fg3)' : undefined,
              }}
            />
            <b className="num font-medium text-fg">{p.n}</b>
            {p.word}
          </button>
        ))}
      </div>
      <span className="sr-only">{Math.round(total)} in all.</span>
    </div>
  )
}

/* ---------------------------------------------------------------- Contact sheet */
/* Many small image tiles grouped under a label, with a ring for state. A dashed tile has no recent picture. */
export type SheetTile = { id: string; img?: string | null; ring?: string; name: string; dashed?: boolean }
/* bases with a picture come first; the rest of a row (dashed: no pass yet) fold into one line that opens on a tap (audit V3) */
export function ContactSheet({
  groups,
  picked,
  onPick,
  size = 26,
}: {
  groups: { label: string; tiles: SheetTile[] }[]
  picked?: string | null
  onPick: (id: string) => void
  size?: number
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const tile = (t: SheetTile) => (
    <button
      key={t.id}
      type="button"
      onClick={() => onPick(t.id)}
      aria-pressed={picked === t.id}
      aria-label={t.name}
      title={t.name}
      className={`relative shrink-0 overflow-hidden rounded-r1 transition-transform duration-hover hover:scale-110 ${t.dashed ? 'border border-dashed border-line2' : 'bg-s3'} ${picked === t.id ? 'outline outline-2 outline-offset-1 outline-sel' : ''}`}
      style={{ width: size, height: size, boxShadow: t.ring ? `0 0 0 2px ${t.ring}` : undefined }}
    >
      {t.img && !t.dashed && (
        <img
          src={t.img}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover opacity-90"
          onError={e => {
            e.currentTarget.style.visibility = 'hidden'
          }}
        />
      )}
    </button>
  )
  return (
    <div
      role="list"
      className="grid gap-y-1"
      style={{ gridTemplateColumns: 'minmax(84px, 128px) 26px minmax(0, 1fr)' }}
    >
      {groups.map(g => {
        const seen = g.tiles.filter(t => !t.dashed),
          rest = g.tiles.filter(t => t.dashed),
          on = open.has(g.label) || rest.some(t => t.id === picked)
        return (
          <div key={g.label} role="listitem" className="contents">
            <span className="truncate pt-0.5 text-xs text-fg2">{g.label}</span>
            <span className="num pt-1 text-right text-2xs text-fg3">{g.tiles.length}</span>
            <span className="ml-3 flex flex-wrap items-center gap-1">
              {seen.map(tile)}
              {rest.length > 0 &&
                (on ? (
                  rest.map(tile)
                ) : (
                  <button
                    type="button"
                    onClick={() => setOpen(o => new Set(o).add(g.label))}
                    className="tap ml-1 text-2xs text-fg3 underline decoration-line2 underline-offset-[3px] hover:text-fg"
                    style={{ height: size }}
                  >
                    {rest.length} more {rest.length === 1 ? 'base' : 'bases'}, no pass yet
                  </button>
                ))}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/* ---------------------------------------------------------------- tab panes that slide */
/* Content moves 24 px in the direction of the tab you picked; the pane keeps its height, so nothing below it jumps */
export function useDirection(value: string, order: string[]) {
  const prev = useRef(value),
    dir = useRef(1)
  if (prev.current !== value) {
    dir.current = order.indexOf(value) >= order.indexOf(prev.current) ? 1 : -1
    prev.current = value
  }
  return dir.current
}
export function Slide({
  k,
  dir,
  children,
  className = '',
}: {
  k: string
  dir: number
  children: ReactNode
  className?: string
}) {
  return (
    <AnimatePresence mode="popLayout" initial={false} custom={dir}>
      <m.div
        key={k}
        custom={dir}
        className={className}
        variants={{
          in: (d: number) => ({ x: 24 * d, opacity: 0 }),
          at: { x: 0, opacity: 1, transition: { duration: T.arrive, ease: EASE } },
          out: (d: number) => ({ x: -24 * d, opacity: 0, transition: { duration: T.leave, ease: EASE_EXIT } }),
        }}
        initial="in"
        animate="at"
        exit="out"
      >
        {children}
      </m.div>
    </AnimatePresence>
  )
}

/* ---------------------------------------------------------------- Coach mark */
/* A spotlight on one part of the real screen and a card beside it, for the tour. The spotlight follows the part if it moves. */
export function CoachMark({
  target,
  step,
  of,
  title,
  body,
  onBack,
  onNext,
  onClose,
  last = false,
}: {
  target: string
  step: number
  of: number
  title: ReactNode
  body: ReactNode
  onBack?: () => void
  onNext: () => void
  onClose: () => void
  last?: boolean
}) {
  const [r, setR] = useState<DOMRect | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const measure = useCallback(() => {
    const el = document.querySelector(target)
    setR(el ? el.getBoundingClientRect() : null)
  }, [target])
  useEffect(() => {
    let n = 0,
      id = 0
    /* on a page that scrolls (a phone), the step's target is brought into view first */
    let shown = false
    const tick = () => {
      if (!shown) {
        const el = document.querySelector(target)
        if (el) {
          shown = true
          el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
        }
      }
      measure()
      if (n++ < 30) id = requestAnimationFrame(tick)
    }
    tick()
    addEventListener('resize', measure)
    addEventListener('scroll', measure, true)
    return () => {
      cancelAnimationFrame(id)
      removeEventListener('resize', measure)
      removeEventListener('scroll', measure, true)
    }
  }, [measure, target])
  useEffect(() => {
    card.current?.querySelector<HTMLElement>('[data-next]')?.focus()
  }, [step])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        onNext()
      } else if (e.key === 'ArrowLeft' && onBack) {
        e.preventDefault()
        onBack()
      }
    }
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  }, [onClose, onNext, onBack])
  const W = Math.min(380, innerWidth - 32),
    pad = 6
  const pos = (() => {
    if (!r) return { left: (innerWidth - W) / 2, top: innerHeight / 2 - 120 }
    const right = r.right + 18 + W < innerWidth - 16,
      left = r.left - 18 - W > 16
    if (innerWidth >= 900 && right)
      return { left: r.right + 18, top: Math.max(16, Math.min(innerHeight - 300, r.top + r.height / 2 - 140)) }
    if (innerWidth >= 900 && left)
      return { left: r.left - 18 - W, top: Math.max(16, Math.min(innerHeight - 300, r.top + r.height / 2 - 140)) }
    const below = r.bottom + 12 + 240 < innerHeight
    return {
      left: Math.max(16, Math.min(innerWidth - W - 16, r.left)),
      top: below ? r.bottom + 12 : Math.max(16, r.top - 252),
    }
  })()
  return (
    <div className="fixed inset-0 z-top" role="dialog" aria-modal="true" aria-label={`Tour, step ${step} of ${of}`}>
      <m.div
        className="absolute rounded-r3 border-2 border-sel"
        initial={false}
        animate={
          r
            ? { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2, opacity: 1 }
            : { opacity: 0 }
        }
        transition={{ duration: T.travel, ease: EASE_X }}
        style={{ boxShadow: '0 0 0 9999px color-mix(in oklab, var(--bg) 72%, transparent)' }}
      />
      <m.div
        ref={card}
        key={step}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: T.arrive, ease: EASE }}
        className="absolute rounded-r3 border border-line2 bg-s1 px-5 pb-4 pt-4 shadow-[var(--shadow)]"
        style={{ width: W, ...pos }}
      >
        <div className="flex items-center justify-between">
          <span className="eyebrow">
            Tour · {step} of {of}
          </span>
          <DrawerClose onClose={onClose} label="Skip the tour" />
        </div>
        <h2 className="mt-1 text-lg font-semibold leading-tight tracking-tighter text-fg [text-wrap:pretty]">
          {title}
        </h2>
        <p className="mt-2 text-xs leading-normal text-fg2">{body}</p>
        <div className="mt-4 flex items-center gap-2">
          <span className="flex flex-1 gap-1" aria-hidden>
            {Array.from({ length: of }, (_, i) => (
              <i key={i} className={`h-1.5 w-1.5 rounded-full ${i + 1 === step ? 'bg-fg' : 'bg-line2'}`} />
            ))}
          </span>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="tap h-9 rounded-full border border-edge px-4 text-xs text-fg2 hover:text-fg"
            >
              Back
            </button>
          )}
          <button
            type="button"
            data-next
            onClick={onNext}
            className="tap h-9 rounded-full bg-sel px-4 text-xs font-medium text-selink"
          >
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </m.div>
    </div>
  )
}

/* ---------------------------------------------------------------- doors */
/* a door (a figure on the dispatch, a link in a pane) can open a page already filtered: it leaves the filter here and the page takes
   it once, on opening. Keys: ground (changed), only (strong, unusual), record (a tab), signalsTab (phone switch). */
const intents: Record<string, string> = {}
export const leaveIntent = (k: string, v: string) => {
  intents[k] = v
}
export const takeIntent = (k: string): string | undefined => {
  const v = intents[k]
  delete intents[k]
  return v
}

/* ---------------------------------------------------------------- Back closes what is open (proposal 26) */
/* Anything that covers the page (settings, search, a signal, a map card, the notifications, a sheet) takes one step in the
   browser's history while it is open, so Back, the Android back gesture and the iPhone edge swipe close it instead of leaving the
   page. The entry carries the open ones' ids (history.state.wwo); closing it any other way (its button, Esc) takes the step back.
   A page opened from inside it replaces the step (App's go), so Back from there returns to the page under it, not to it again.
   base: the address to leave under it (the signal's list without ?s=); href: the address while it is open. */
let overlayN = 0
export const overlayStack = (): string[] => {
  const s = history.state as { wwo?: unknown } | null
  return Array.isArray(s?.wwo) ? (s!.wwo as string[]) : []
}
export function useBackCloses(open: boolean, close: () => void, opts?: { href?: () => string; base?: () => string }) {
  const [id] = useState(() => `o${++overlayN}`)
  const c = useRef(close)
  c.current = close
  const o = useRef(opts)
  o.current = opts
  useEffect(() => {
    if (!open) return
    const b = o.current?.base?.()
    if (b && b !== location.href) history.replaceState(history.state, '', b)
    history.pushState(
      { ...(history.state || {}), wwo: [...overlayStack(), id] },
      '',
      o.current?.href?.() ?? location.href,
    )
    const pop = () => {
      if (!overlayStack().includes(id)) c.current()
    }
    addEventListener('popstate', pop)
    return () => {
      removeEventListener('popstate', pop)
      const st = overlayStack()
      if (st[st.length - 1] === id) history.back()
    }
  }, [open, id])
}

/* ---------------------------------------------------------------- the phone page (proposal 18) */
/* Lists grow, they do not page: the first rows, then "Show 20 more" */
export function useGrow<T>(items: T[], first = 8, step = 20, reset?: unknown) {
  const [n, setN] = useState(first)
  useEffect(() => {
    setN(first)
  }, [reset, first])
  return {
    shown: items.slice(0, n),
    more: Math.max(0, items.length - n),
    grow: () => setN(x => x + step),
    total: items.length,
    step,
  }
}
export function More({
  more,
  step = 20,
  onClick,
  label = 'more',
  className = '',
}: {
  more: number
  step?: number
  onClick: () => void
  label?: string
  className?: string
}) {
  if (more <= 0) return null
  return (
    <button
      type="button"
      onClick={onClick}
      className={`tap mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-r2 border border-edge text-xs font-medium text-fg hover:border-fg3 ${className}`}
    >
      Show {Math.min(step, more)} {label}
      <span className="num font-normal text-fg3">· {more} left</span>
    </button>
  )
}
/* The pinned chips of a phone page: each jumps down to its section (sections carry the id and a scroll margin), and the chip of
   the section under the chips is marked as you scroll. They wrap; they never slide sideways. top: where they pin (under the header). */
/* where things pin in the phone's scroller: under its 56 px header, or at its top when the header sits over the map column (a phone
   on its side); the scroller carries it as --ph */
export const pinTop = (sc: Element | null) => {
  if (!sc) return 56
  const v = parseFloat(getComputedStyle(sc).getPropertyValue('--ph'))
  return Number.isFinite(v) ? v : 56
}
export function JumpChips({ items, label }: { items: [string, ReactNode][]; label: string }) {
  const [at, setAt] = useState(items[0]?.[0])
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const sc = ref.current?.closest('[data-phone-scroll]') as HTMLElement | null
    if (!sc) return
    const f = () => {
      const line = sc.getBoundingClientRect().top + pinTop(sc) + (ref.current?.offsetHeight || 44) + 24
      let cur = items[0]?.[0]
      for (const [id] of items) {
        const el = document.getElementById(id)
        if (el && el.getBoundingClientRect().top <= line) cur = id
      }
      if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) cur = items[items.length - 1]?.[0]
      setAt(cur)
    }
    f()
    sc.addEventListener('scroll', f, { passive: true })
    return () => sc.removeEventListener('scroll', f)
  }, [items.map(i => i[0]).join('|')])
  const jump = (id: string) => {
    const el = document.getElementById(id),
      sc = ref.current?.closest('[data-phone-scroll]') as HTMLElement | null
    if (!el || !sc) return
    const y =
      el.getBoundingClientRect().top -
      sc.getBoundingClientRect().top +
      sc.scrollTop -
      pinTop(sc) -
      (ref.current?.offsetHeight || 44) -
      4
    sc.scrollTo({
      top: Math.max(0, y),
      behavior:
        matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced'
          ? 'auto'
          : 'smooth',
    })
    setAt(id)
  }
  return (
    <nav
      ref={ref}
      aria-label={label}
      className="sticky top-[var(--ph,56px)] z-sticky -mx-px flex flex-wrap gap-2 border-b border-line bg-bg px-3 py-2"
    >
      {items.map(([id, l]) => (
        <button
          key={id}
          type="button"
          onClick={() => jump(id)}
          aria-current={at === id ? 'true' : undefined}
          className={`tap h-8 rounded-full border px-3 text-xs transition-colors duration-hover ${at === id ? 'border-sel bg-sel font-medium text-selink' : 'border-edge text-fg2 hover:text-fg'}`}
        >
          {l}
        </button>
      ))}
    </nav>
  )
}

/* ---------------------------------------------------------------- travel */
/* A theatre's name travels from the row it was picked in to the dossier's title (400 ms, the travel token), so you see where the
   panel came from. The row notes where its name sat; the title, on mounting, starts there and moves home. */
let travel: { id: string; r: DOMRect; at: number } | null = null
export const markTravel = (id: string, el: Element | null) => {
  if (el) travel = { id, r: el.getBoundingClientRect(), at: performance.now() }
}
export function useTravel<E extends HTMLElement>(id: string, off: boolean) {
  /* a callback ref: the title that stays (not the loading one) takes the move, whenever it attaches within 3 s of the pick. The panes
     clip what leaves them, so a copy of the title flies above the page from the row to the title's place, and the title shows on landing. */
  return useCallback(
    (el: E | null) => {
      const t = travel
      if (off || !el || !t || t.id !== id || performance.now() - t.at > 3000) return
      travel = null
      requestAnimationFrame(() => {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) return
        const cs = getComputedStyle(el),
          ghost = document.createElement('span')
        ghost.textContent = el.textContent
        Object.assign(ghost.style, {
          position: 'fixed',
          left: `${r.left}px`,
          top: `${r.top}px`,
          margin: '0',
          zIndex: 'var(--z-top)',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
          font: cs.font,
          letterSpacing: cs.letterSpacing,
          color: cs.color,
          transformOrigin: 'left top',
          lineHeight: cs.lineHeight,
        })
        document.body.appendChild(ghost)
        el.style.opacity = '0'
        const s = t.r.height / r.height
        const a = ghost.animate(
          [{ transform: `translate(${t.r.left - r.left}px, ${t.r.top - r.top}px) scale(${s})` }, { transform: 'none' }],
          { duration: MS.travel, easing: EASE_X_CSS },
        )
        const done = () => {
          ghost.remove()
          el.style.opacity = ''
        }
        a.onfinish = done
        a.oncancel = done
      })
    },
    [id, off],
  )
}
