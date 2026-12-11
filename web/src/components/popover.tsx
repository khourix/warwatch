import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { m, AnimatePresence } from 'motion/react'
import { useBackCloses } from './pane'
import { EASE, T } from '../app/motion'

/* The one popover (audit D2): a panel that opens from a button and floats over the page. Every popover in the app is this:
   the map's layer panel, the data health readout, the What changed list, and a glossary term's card.

   Variants:
   panel  (default) opens under its button, at the side given; on a phone it spans the screen under the top bar.
   card   a small floating card placed by its owner (style.left / style.top), in a portal; it is read out through the term's
          description, so it is hidden from screen readers and takes no focus.
   sheet  on touch, the same card as a dialog at the foot of the screen, in a portal; its owner gives it a close button.
   anchor the panel, in a portal and fixed beside its button (dismiss.btn), opening downwards or upwards, whichever has more room:
          for a button inside a pane that clips or scrolls (a chart's Table).

   With dismiss, Escape, a press outside the box, Back (and, with focusOut, Tab past the last link) close it; Escape puts the
   focus back on the button. The open state is the owner's: usePopover() gives it, with the refs it needs. */
export function usePopover() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null),
    btn = useRef<HTMLButtonElement>(null)
  return { open, setOpen, toggle: () => setOpen(o => !o), close: () => setOpen(false), box, btn }
}
type Pop = ReturnType<typeof usePopover>

export const POP_SURFACE = 'rounded-r3 border border-line2 bg-s1 text-left shadow-[var(--shadow)] outline-none'

export function Popover({
  open,
  label,
  children,
  variant = 'panel',
  side = 'right',
  phone = false,
  width = 420,
  className = '',
  style,
  dismiss,
  focusOut,
  focusPanel,
  panelRef,
  onPointerEnter,
  onPointerLeave,
  up,
}: {
  open: boolean
  label: string
  children: ReactNode
  variant?: 'panel' | 'card' | 'sheet' | 'anchor'
  side?: 'left' | 'right'
  phone?: boolean
  width?: number
  className?: string
  style?: CSSProperties
  dismiss?: Pop
  focusOut?: boolean
  focusPanel?: boolean
  panelRef?: RefObject<HTMLDivElement | null>
  onPointerEnter?: () => void
  onPointerLeave?: () => void
  up?: boolean
}) {
  const own = useRef<HTMLDivElement>(null),
    panel = panelRef ?? own
  useBackCloses(!!dismiss && open, () => dismiss?.close())
  useEffect(() => {
    if (!open || !dismiss) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        dismiss.close()
        dismiss.btn.current?.focus()
      }
    }
    /* outside: neither the owner's box nor the panel (an anchored panel sits in a portal, outside the box) */
    const outside = (t: EventTarget | null) =>
      !!dismiss.box.current && !dismiss.box.current.contains(t as Node) && !panel.current?.contains(t as Node)
    const c = (e: PointerEvent) => {
      if (outside(e.target)) dismiss.close()
    }
    const out = (e: FocusEvent) => {
      if (outside(e.target)) dismiss.close()
    }
    addEventListener('keydown', k, true)
    addEventListener('pointerdown', c, true)
    if (focusOut) document.addEventListener('focusin', out)
    if (focusPanel) requestAnimationFrame(() => panel.current?.focus())
    return () => {
      removeEventListener('keydown', k, true)
      removeEventListener('pointerdown', c, true)
      document.removeEventListener('focusin', out)
    }
  }, [open])
  if (variant === 'anchor')
    return createPortal(
      <AnimatePresence>
        {open && (
          <Anchored btn={dismiss?.btn} width={width} phone={phone}>
            {(place, up) => (
              <m.div
                ref={panel}
                tabIndex={focusPanel ? -1 : undefined}
                role="dialog"
                aria-label={label}
                initial={{ opacity: 0, y: up ? 6 : -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: up ? 4 : -4 }}
                transition={{ duration: T.hover, ease: EASE }}
                className={`fixed z-top flex flex-col overflow-hidden ${POP_SURFACE} ${className}`}
                style={{ ...place, ...style }}
              >
                {children}
              </m.div>
            )}
          </Anchored>
        )}
      </AnimatePresence>,
      document.body,
    )
  if (variant === 'sheet')
    return createPortal(
      <AnimatePresence>
        {open && (
          <m.div
            ref={panel}
            role="dialog"
            aria-label={label}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: T.arrive, ease: EASE }}
            onPointerDown={e => e.preventDefault()}
            className={`fixed inset-x-0 bottom-0 z-top rounded-t-r3 border-t border-line2 bg-s2 px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] text-left text-sm leading-normal text-fg2 shadow-[var(--shadow)] ${className}`}
            style={style}
          >
            {children}
          </m.div>
        )}
      </AnimatePresence>,
      document.body,
    )
  if (variant === 'card')
    return createPortal(
      <AnimatePresence>
        {open && (
          <m.div
            ref={panel}
            aria-hidden
            initial={{ opacity: 0, y: up ? 3 : -3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: T.hover, ease: EASE }}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            className={`fixed z-top block w-[min(300px,calc(100vw-32px))] ${POP_SURFACE} rounded-r2 px-3 py-2 text-xs leading-normal text-fg2 ${className}`}
            style={style}
          >
            {children}
          </m.div>
        )}
      </AnimatePresence>,
      document.body,
    )
  return (
    <AnimatePresence>
      {open && (
        <m.div
          ref={panel}
          tabIndex={focusPanel ? -1 : undefined}
          role="dialog"
          aria-label={label}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: T.hover, ease: EASE }}
          className={`z-overlay flex flex-col overflow-hidden ${POP_SURFACE} ${phone ? 'fixed inset-x-2 top-[60px] max-h-[74dvh]' : `absolute ${side === 'right' ? 'right-0' : 'left-0'} top-10 max-h-[min(640px,calc(100vh-90px))]`} ${className}`}
          style={phone ? style : { width, ...style }}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  )
}

/* where an anchored panel goes: under its button, or over it when there is more room above; its right edge on the button's,
   kept 8 px inside the window; its height whatever room that side has. On a phone it spans the screen like the panel. */
function Anchored({
  btn,
  width,
  phone,
  children,
}: {
  btn?: RefObject<HTMLButtonElement | null>
  width: number
  phone: boolean
  children: (place: CSSProperties, up: boolean) => ReactNode
}) {
  const [at, setAt] = useState<{ place: CSSProperties; up: boolean } | null>(null)
  useLayoutEffect(() => {
    const r = btn?.current?.getBoundingClientRect()
    if (!r) return
    const below = innerHeight - r.bottom,
      above = r.top,
      up = below < 320 && above > below,
      w = phone ? innerWidth - 16 : Math.min(width, innerWidth - 16),
      left = phone ? 8 : Math.max(8, Math.min(r.right - w, innerWidth - w - 8))
    setAt({
      up,
      place: {
        left,
        width: w,
        ...(up ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
        maxHeight: Math.min(560, (up ? above : below) - 16),
      },
    })
  }, [])
  return at ? children(at.place, at.up) : null
}
