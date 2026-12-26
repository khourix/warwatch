/* The map's tools: one bar with Layers and what colours the land, the key under it, and the Layers panel (on a phone a sheet) with every
   choice there is about the map. Nothing here knows the map itself: MapView hands over the choices and what is on the map now. */
import { useEffect, useRef } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { Layers as LayersIcon, X } from 'lucide-react'
import { useBackCloses } from '../components/pane'
import { Popover, usePopover } from '../components/popover'
import { NowMark } from '../components/ui'
import { useDialogFocus } from '../app/settings'
import { EASE, T } from '../app/motion'
import { levelWord, warnWord } from '../data/data'
import { AGES, LAYERS, type Layer, type Layers } from './layers'
import { MUCH, SHADES, type Shade, type Tint } from './land'

export const glass = 'border border-line bg-[color-mix(in_oklab,var(--bg)_92%,transparent)]'

/* each scale's steps, the strongest first: its word, its token and the token's share over the land. The map draws the same mixes. */
const LEVELS = ['', 'Watch', 'Elevated', 'Critical']
export const STEPS: Record<Tint, { step: number; word: string; token: string; share: number }[]> = {
  warning: [
    { step: 3, word: warnWord(LEVELS[3]), token: '--crit', share: 0.66 },
    { step: 2, word: warnWord(LEVELS[2]), token: '--z3-text', share: 0.56 },
    { step: 1, word: warnWord(LEVELS[1]), token: '--z2-text', share: 0.42 },
  ],
  usual: [
    { step: 2, word: 'Over twice usual', token: '--happened', share: 0.66 },
    { step: 1, word: 'Above usual', token: '--happened', share: 0.3 },
  ],
  danger: [
    { step: 3, word: levelWord(LEVELS[3]), token: '--risk', share: 0.7 },
    { step: 2, word: levelWord(LEVELS[2]), token: '--risk', share: 0.42 },
    { step: 1, word: levelWord(LEVELS[1]), token: '--risk', share: 0.22 },
  ],
  day: [
    { step: 2, word: `${MUCH} or more events that day`, token: '--happened', share: 0.66 },
    { step: 1, word: `Fewer than ${MUCH}`, token: '--happened', share: 0.3 },
  ],
}
export const stepWord = (s: Tint, step: number) => STEPS[s].find(x => x.step === step)?.word ?? '–'

/* what the map hands over */
type Choices = {
  layers: Layers
  set: (patch: Partial<Layers>) => void
  /* how many of each there are, said in a line */
  says: Partial<Record<Layer, string>>
  shade: Tint
  /* absent where the land has one scale only, and on a past day, which has its own */
  onShade?: (s: Shade) => void
  /* the same as the map, as a table for a screen reader and for reading */
  table?: React.ReactNode
}

/* ---------------------------------------------------------------- the bar */
const SCALES: Shade[] = ['warning', 'usual', 'danger']
/* bare: the colours are chosen inside Layers, where the free space is too narrow for them here */
export function MapBar({ bare, ...c }: Choices & { bare?: boolean }) {
  const pop = usePopover()
  const on = LAYERS.filter(([k]) => k !== 'names' && c.layers[k]).length
  return (
    <div data-map-part="bar" className={`flex h-9 items-center rounded-full p-0.5 text-xs ${glass}`}>
      <div ref={pop.box}>
        <button
          ref={pop.btn}
          type="button"
          onClick={pop.toggle}
          aria-expanded={pop.open}
          aria-haspopup="dialog"
          title={`Map layers, ${on} on`}
          className="inline-flex h-7 items-center gap-2 rounded-full pl-2 pr-3 font-medium text-fg transition-colors duration-hover hover:bg-s2 aria-expanded:bg-s2"
        >
          <LayersIcon size={15} aria-hidden />
          Layers
        </button>
        <Popover
          open={pop.open}
          label="Map layers"
          variant="anchor"
          side="left"
          width={340}
          height={760}
          dismiss={pop}
          className="overflow-y-auto overscroll-contain p-4"
        >
          <Everything {...c} />
        </Popover>
      </div>
      {!bare && c.onShade && (
        <div role="group" aria-label="What the colours on the map show" className="flex border-l border-line pl-1 ml-1">
          {SCALES.map(s => (
            <button
              key={s}
              type="button"
              aria-pressed={c.shade === s}
              title={SHADES[s].says}
              onClick={() => c.onShade!(s)}
              className={`h-7 whitespace-nowrap rounded-full px-3 transition-colors duration-hover ${c.shade === s ? 'bg-s3 text-fg' : 'text-fg2 hover:text-fg'}`}
            >
              {SHADES[s].name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- the key */
/* what the land's colours mean: every step always shows, whichever are on the map now */
export function LandKey({ shade, rim }: { shade: Tint; rim: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1" title={SHADES[shade].says}>
      {STEPS[shade].map(({ step, word, token, share }) => (
        <span key={step} className="inline-flex items-center gap-1">
          <i
            aria-hidden
            className="h-2.5 w-3.5 rounded-r1"
            style={
              rim
                ? { border: `1.5px solid var(${token})` }
                : { background: `color-mix(in srgb, var(${token}) ${share * 100}%, var(--land))` }
            }
          />
          {word}
        </span>
      ))}
    </span>
  )
}
/* a mark's name in the key, shorter than its name in the panel */
const BRIEF: Partial<Record<Layer, string>> = {
  incidents: 'Ship attack',
  bases: 'Site change',
  quiet: 'Site',
  war: 'War',
  aircraft: 'Aircraft',
  ships: 'Warship',
  dark: 'Dark ship',
  sirens: 'Siren',
  hot: 'Fresh heat',
  fighting: 'In the news',
}
/* the key, on one row under the bar: the land's colours, then the marks that are on the map now, as many as fit. It is words over the
   sky; closer in, where it would lie on the land, it gets a backing (soft). */
export function MapKey({ land, marks, soft }: { land: React.ReactNode; marks: Layer[]; soft: boolean }) {
  return (
    <div
      data-map-part="key"
      role="group"
      aria-label="Legend"
      className={`flex h-7 max-w-full flex-wrap items-center justify-center gap-x-3 overflow-hidden rounded-r2 px-3 text-2xs text-fg2 transition-colors duration-arrive [&>*]:h-7 ${soft ? 'bg-[color-mix(in_oklab,var(--bg)_80%,transparent)]' : ''}`}
    >
      {/* a mark that does not fit wraps to a second line, which is clipped */}
      {land}
      {marks.map(k => (
        <span key={k} className="inline-flex items-center gap-1 whitespace-nowrap">
          <Swatch k={k} />
          {BRIEF[k] ?? LAYERS.find(l => l[0] === k)![1]}
        </span>
      ))}
    </div>
  )
}

/* ---------------------------------------------------------------- the panel */
/* a row keeps its height and changes only its colours, so nothing moves under the pointer */
const row =
  'flex w-full min-h-10 cursor-pointer items-center gap-3 rounded-r1 px-2 py-1 text-left transition-colors duration-hover hover:bg-s2 max-[899px]:min-h-12'
const line = 'block text-2xs leading-snug text-fg2'
function Everything(c: Choices) {
  const { layers, set, says, shade, onShade, table } = c
  return (
    <div className="grid gap-4 text-xs text-fg">
      {onShade && (
        <fieldset>
          <legend className="eyebrow mb-1 !text-fg3">Colour the land by</legend>
          {SCALES.map(s => (
            <label key={s} className={row}>
              <input
                type="radio"
                name="ww-shade"
                checked={shade === s}
                onChange={() => onShade(s)}
                className="h-3.5 w-3.5 shrink-0 accent-[var(--sel)]"
              />
              <span>
                {SHADES[s].name}
                <span className={line}>{SHADES[s].says}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <section aria-label="On top of it">
        <h3 className="eyebrow mb-1 !text-fg3">On top of it</h3>
        <ul>
          {LAYERS.map(([k, name, , hint]) => (
            <li key={k}>
              <button
                type="button"
                role="switch"
                aria-checked={layers[k]}
                onClick={() => set({ [k]: !layers[k] })}
                title={hint}
                className={row}
              >
                <Swatch k={k} />
                <span className="min-w-0 flex-1">
                  {name}
                  <span className={line}>{says[k] ?? hint}</span>
                </span>
                <span
                  aria-hidden
                  className={`relative h-5 w-[34px] shrink-0 rounded-full border transition-colors duration-hover ${layers[k] ? 'border-sel bg-sel' : 'border-line2 bg-s3'}`}
                >
                  <i
                    className={`absolute top-[2px] h-3.5 w-3.5 rounded-full transition-[left] duration-hover ${layers[k] ? 'left-[16px] bg-selink' : 'left-[2px] bg-fg2'}`}
                  />
                </span>
              </button>
              {k === 'incidents' && (
                <div role="group" aria-label="How far back the ship reports go" className="mb-1 ml-8 flex gap-1">
                  {AGES.map(a => (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={layers.age === a}
                      onClick={() => set({ age: a, incidents: true })}
                      className={`num h-6 rounded-full border px-2 text-2xs transition-colors duration-hover max-[899px]:h-11 max-[899px]:px-3 ${layers.age === a ? 'border-line2 bg-s3 text-fg' : 'border-line text-fg2 hover:border-line2 hover:text-fg'}`}
                    >
                      {a} days
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="What the marks mean">
        <h3 className="eyebrow mb-1 !text-fg3">What the marks mean</h3>
        <ul className="grid gap-1 px-2 text-fg2">
          {(
            [
              [<NowMark key="w" now="war" word={false} />, 'War under way'],
              [<NowMark key="s" now="strikes" word={false} />, 'Strikes, short of war'],
              [<NowMark key="t" now="tension" word={false} />, 'Tension, with little fighting'],
              [<b key="x">×</b>, 'Attacks in four weeks over the usual four'],
              [<b key="p">%</b>, 'Chance of a jump in the next four weeks, or of an escalation by standing danger'],
            ] as const
          ).map(([sign, says], i) => (
            <li key={i} className="grid grid-cols-[14px_minmax(0,1fr)] items-baseline gap-3 leading-snug">
              <span aria-hidden className="text-center">
                {sign}
              </span>
              {says}
            </li>
          ))}
        </ul>
        {table && <div className="mt-2 px-2">{table}</div>}
        <p className="mt-2 px-2 text-2xs leading-snug text-fg3">
          Relief: NASA, from GEBCO’s heights. Night lights: NASA. Borders: Natural Earth.
        </p>
      </section>
    </div>
  )
}

/* below tablet width: the same choices as a sheet from the foot of the screen */
export function LayerSheet({ open, onClose, ...c }: Choices & { open: boolean; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null),
    close = useRef<HTMLButtonElement>(null)
  useDialogFocus(open, box)
  useBackCloses(open, onClose)
  useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => close.current?.focus())
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        onClose()
      }
    }
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  }, [open])
  return (
    <AnimatePresence>
      {open && (
        <m.div
          className="fixed inset-0 z-overlay flex items-end bg-black/40"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: T.hover }}
          onClick={onClose}
        >
          <m.div
            ref={box}
            role="dialog"
            aria-modal="true"
            aria-labelledby="lay-h"
            onClick={e => e.stopPropagation()}
            initial={{ y: 40 }}
            animate={{ y: 0 }}
            exit={{ y: 40 }}
            transition={{ duration: T.arrive, ease: EASE }}
            className="max-h-[80dvh] w-full overflow-y-auto overscroll-contain rounded-t-r3 border border-b-0 border-line2 bg-s1 px-4 pt-2 shadow-[var(--shadow)]"
            style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
          >
            <div className="flex items-center justify-between">
              <h2 id="lay-h" className="text-md font-semibold">
                Map layers
              </h2>
              <button
                ref={close}
                onClick={onClose}
                aria-label="Close map layers"
                className="-mr-2 grid h-11 w-11 place-items-center rounded-r2 text-fg2"
              >
                <X size={17} />
              </button>
            </div>
            <Everything {...c} />
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  )
}

/* the same mark as the map draws (marks.ts) */
const slate = { fill: 'none', stroke: 'var(--cool)', strokeWidth: 1.4 }
const lines = (d: string, token: string) => <path d={d} stroke={`var(${token})`} strokeWidth={1} />
const SWATCH: Record<Layer, React.ReactNode> = {
  incidents: <circle cx={7} cy={7} r={4} fill="none" stroke="var(--happened)" strokeWidth={1.8} />,
  bases: <path d="M7 2l5 5-5 5-5-5z" fill="var(--z3)" />,
  quiet: <path d="M7 2.5l4.5 4.5L7 11.5 2.5 7z" fill="none" stroke="var(--fg3)" strokeWidth={1.4} />,
  war: lines('M0 0l14 14M0 7l7 7M7 0l7 7', '--happened'),
  aircraft: <path d="M7 1.5l4 10.5-4-2.2-4 2.2z" fill="var(--cool)" />,
  ships: <path d="M1 7h12l-2.2 4H3.2zM5 3.5h3.2V7H5z" fill="var(--cool)" />,
  dark: <circle cx={7} cy={7} r={2} fill="var(--cool)" />,
  fires: <rect x={4.5} y={4.5} width={5} height={5} fill="var(--z3)" />,
  alerts: <path d="M7 2.5l5 9H2z" {...slate} />,
  airports: <rect x={3.5} y={3.5} width={7} height={7} {...slate} />,
  warnings: <circle cx={7} cy={7} r={5} {...slate} strokeDasharray="2.6 1.9" />,
  blind: lines('M0 14L14 0M0 7l7-7M7 14l7-7', '--fg3'),
  sirens: (
    <>
      <circle cx={7} cy={7} r={6} fill="var(--crit)" opacity={0.25} />
      <circle cx={7} cy={7} r={3.2} fill="var(--crit)" />
    </>
  ),
  hot: <rect x={4} y={4} width={6} height={6} fill="none" stroke="var(--z3)" strokeWidth={1.6} />,
  fighting: <path d="M3 3l8 8M11 3l-8 8" stroke="var(--happened)" strokeWidth={1.6} strokeLinecap="round" />,
  names: (
    <text x={7} y={11} textAnchor="middle" fontStyle="italic" fill="var(--fg2)" className="font-serif text-xs">
      a
    </text>
  ),
}
function Swatch({ k }: { k: Layer }) {
  return (
    <svg aria-hidden width={14} height={14} viewBox="0 0 14 14" className="shrink-0">
      {SWATCH[k]}
    </svg>
  )
}
