import { useEffect, useRef, useState, type ReactNode, type RefObject, type CSSProperties } from 'react'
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
  variant?: 'panel' | 'card' | 'sheet'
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
    const c = (e: PointerEvent) => {
      if (dismiss.box.current && !dismiss.box.current.contains(e.target as Node)) dismiss.close()
    }
    const out = (e: FocusEvent) => {
      if (dismiss.box.current && !dismiss.box.current.contains(e.target as Node)) dismiss.close()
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
            className={`fixed z-top block w-[min(300px,calc(100vw-32px))] ${POP_SURFACE} rounded-r2 px-3 py-2.5 text-xs leading-normal text-fg2 ${className}`}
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
