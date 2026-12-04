/* A long list that scrolls (audit U1): Signals (about 980 rows) and Record's past events used to page a handful at a time. Only the
   rows in view are in the page. On a laptop the list scrolls inside its own pane; on a phone it scrolls with the page, so the
   virtualizer reads the page's scroller and the list's offset in it. */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'

export function VList<T>({
  items,
  rowH,
  phone,
  label,
  head,
  row,
  keyOf,
  measure = false,
  className = '',
  at,
}: {
  items: T[]
  rowH: number
  phone: boolean
  label: string
  /* the column header: it sticks at the top of the list as it scrolls */
  head?: ReactNode
  row: (item: T, i: number) => ReactNode
  keyOf: (item: T, i: number) => string
  /* rows of different heights are measured once drawn */
  measure?: boolean
  className?: string
  /* the index to keep in view, such as the open row as the arrow keys move it */
  at?: number
}) {
  const own = useRef<HTMLDivElement>(null),
    list = useRef<HTMLUListElement>(null)
  const [margin, setMargin] = useState(0)
  const scroller = () => (phone ? (list.current?.closest('[data-phone-scroll]') as HTMLElement | null) : own.current)
  useLayoutEffect(() => {
    if (!phone) return
    const sc = scroller(),
      el = list.current
    if (!sc || !el) return
    const f = () => setMargin(el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop)
    f()
    const ro = new ResizeObserver(f)
    ro.observe(sc)
    if (sc.firstElementChild) ro.observe(sc.firstElementChild)
    return () => ro.disconnect()
  }, [phone])
  const v = useVirtualizer({
    count: items.length,
    getScrollElement: scroller,
    estimateSize: () => rowH,
    overscan: 8,
    scrollMargin: phone ? margin : 0,
    getItemKey: i => keyOf(items[i], i),
  })
  useLayoutEffect(() => {
    if (at != null && at >= 0) v.scrollToIndex(at, { align: 'auto' })
  }, [at])
  const body = (
    <ul ref={list} aria-label={label} className="relative" style={{ height: v.getTotalSize() }}>
      {v.getVirtualItems().map(it => {
        const style: CSSProperties = {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          transform: `translateY(${it.start - v.options.scrollMargin}px)`,
          height: measure ? undefined : it.size,
        }
        return (
          <li
            key={it.key}
            data-index={it.index}
            ref={measure ? v.measureElement : undefined}
            aria-setsize={items.length}
            aria-posinset={it.index + 1}
            style={style}
          >
            {row(items[it.index], it.index)}
          </li>
        )
      })}
    </ul>
  )
  if (phone)
    return (
      <div className={className}>
        {head && <div className="sticky top-[var(--ph,56px)] z-sticky bg-s1">{head}</div>}
        {body}
      </div>
    )
  return (
    <div ref={own} className={`scroll-thin min-h-0 flex-1 overflow-y-auto ${className}`}>
      {head && <div className="sticky top-0 z-sticky bg-s1">{head}</div>}
      {body}
    </div>
  )
}
