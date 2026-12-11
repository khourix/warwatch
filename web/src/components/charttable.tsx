import type { ReactNode } from 'react'
import { Popover, usePopover } from './popover'
import { DrawerClose } from './pane'

/* A chart's values as a table (docs/DESIGN.md, charts): a small "Table" button in the chart's header opens the numbers the chart
   draws but does not print, for a screen reader or anyone who wants them. A popover, so the page stays one screen. Escape, a press
   outside or the close button shut it, and the focus goes back to the button. A cell that is null was not kept: it says so. */
export type TableCell = string | number | null
export function ChartTable({
  label,
  head,
  rows,
  note,
  phone = false,
  width = 380,
  flat = false,
}: {
  label: string
  head: string[]
  rows: [string, ...TableCell[]][]
  note?: ReactNode
  phone?: boolean
  width?: number
  /* flat: drawn at the text's own height, in a row of labels (its hit area still reaches 24 px, 44 on touch) */
  flat?: boolean
}) {
  const pop = usePopover()
  return (
    <span ref={pop.box} className="inline-flex">
      <button
        ref={pop.btn}
        type="button"
        aria-expanded={pop.open}
        aria-haspopup="dialog"
        aria-label={`${label}: show as a table`}
        onClick={pop.toggle}
        className={`tap inline-flex items-center rounded-r1 text-2xs text-fg3 underline decoration-line2 underline-offset-[3px] transition-colors duration-hover hover:text-fg ${flat ? 'leading-none' : 'h-7 px-1'}`}
      >
        Table
      </button>
      <Popover open={pop.open} label={label} variant="anchor" phone={phone} width={width} dismiss={pop} focusPanel>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-2 pl-4 pr-2">
          <span className="text-sm font-medium text-fg">{label}</span>
          <DrawerClose
            onClose={() => {
              pop.close()
              pop.btn.current?.focus()
            }}
          />
        </div>
        <div className="scroll-thin min-h-0 overflow-auto px-4 pb-3">
          <table className="w-full border-collapse text-2xs">
            <caption className="sr-only">{label}</caption>
            <thead className="sticky top-0 bg-s1">
              <tr>
                {head.map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`py-2 font-medium text-fg3 ${i ? 'pl-3 text-right' : 'text-left'}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, ...cells]) => (
                <tr key={name} className="border-t border-line">
                  <th scope="row" className="py-1 text-left font-normal text-fg2">
                    {name}
                  </th>
                  {cells.map((c, i) => (
                    <td key={i} className={`num py-1 pl-3 text-right ${c == null ? 'text-fg3' : 'text-fg'}`}>
                      {c ?? 'not kept'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {note && <p className="mt-2 text-2xs leading-snug text-fg3">{note}</p>}
        </div>
      </Popover>
    </span>
  )
}
