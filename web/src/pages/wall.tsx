import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  GROUPS,
  short,
  levelWord,
  groupTone,
  wholeScore,
  shortDate,
  parseGen,
  type Brief,
  type BriefTheatre,
  type LiveMap,
  type Route,
} from '../data/data'
import { usePrefs, fmtTime, reducedMotion } from '../app/settings'
import { DEFAULT_LAYERS } from '../map/layers'
import { useAge, ageWords, lateAfter } from '../app/health'
import { sentence } from './watch'
import { Mark, Boundary } from '../components/ui'
import { latestWires, isWave } from '../app/replay'

/* Wall: Watch on a spare screen, read from across a room (/wall/). Any tap, key or remote button shows a bar for four seconds (proposal
   29): Leave the wall, Full screen, and which theatre the globe shows. While it shows, a row opens its theatre. Escape returns to
   World (App), F switches the browser's full screen. Under 900 px wide the address opens World instead (App).
   It shows the status sentence and the time of the data, the theatres closest to Watch, the week's tripwires and how old the data
   is, and a globe that moves slowly from one of the closest theatres to the next: the one approved loop. Under reduced motion it
   holds still and changes theatre with a cut, once a minute. The brief is fetched again every 10 minutes (data.ts), and the screen
   is kept awake where the browser allows it. Below 900 px it is one readable column without the globe.
   The globe moves for 3 seconds every 30 and draws nothing in between (MapView asks for no frame while the camera is still), so a
   screen left on all day costs little. The smallest text never goes under 12 px. If the globe cannot load, the text side stays. */

const MapView = lazy(() => import('../map/MapView').then(m => ({ default: m.MapView })))
const RANK: Record<string, number> = { Normal: 0, Watch: 1, Elevated: 2, Critical: 3 }
const ROWS = 8,
  TOUR = 5,
  EVERY = 30_000,
  EVERY_STILL = 60_000
/* the smallest text on the wall: never under 12 px, whatever the screen */
const SMALL = 'text-[max(var(--text-2xs),.8em)]',
  LABEL = 'text-[max(var(--text-2xs),.85em)]'

/* above Watch first, highest level first, then the highest readings: the board's "closest to Watch" */
const closest = (b: Brief) =>
  [...b.theatres].sort((x, y) => RANK[y.level] - RANK[x.level] || (y.score ?? -1) - (x.score ?? -1))

export default function Wall({ brief, live, go }: { brief: Brief; live?: LiveMap; go: (r: Route) => void }) {
  const { prefs, theme } = usePrefs()
  const [wide, setWide] = useState(() => innerWidth >= 900)
  /* a short screen (under 800 px tall, as 1280 x 720) lists fewer rows, so nothing is cut off at the foot */
  const [short_, setShort] = useState(() => innerHeight < 800)
  useEffect(() => {
    const f = () => {
      setWide(innerWidth >= 900)
      setShort(innerHeight < 800)
    }
    addEventListener('resize', f)
    return () => removeEventListener('resize', f)
  }, [])
  const nRows = wide && short_ ? 6 : ROWS,
    nWires = wide && short_ ? 3 : 6
  const rows = useMemo(() => closest(brief).slice(0, nRows), [brief, nRows])
  const tour = useMemo(
    () =>
      closest(brief)
        .filter(t => t.center)
        .slice(0, TOUR)
        .map(t => t.id),
    [brief],
  )
  const [k, setK] = useState(0)
  const still = prefs.motion === 'reduced' || reducedMotion()
  useEffect(() => {
    if (!tour.length) return
    const i = setInterval(() => setK(n => (n + 1) % tour.length), still ? EVERY_STILL : EVERY)
    return () => clearInterval(i)
  }, [tour.length, still])
  /* a theatre picked in the bar holds the globe on it; "Closest, in turn" goes back to the slow tour */
  const [pin, setPin] = useState<string>('')
  const now = pin || tour[k % Math.max(1, tour.length)],
    nowT = brief.theatres.find(t => t.id === now)

  /* the bar: shown on arrival, gone after 4 seconds, back on any tap, pointer move, key or remote button */
  const [hint, setHint] = useState(true),
    hintRef = useRef(hint)
  hintRef.current = hint
  const timer = useRef(0),
    armed = useRef(false),
    keysOn = useRef(true) // F answers only while single-key shortcuts are on (Settings)
  keysOn.current = prefs.keys !== 'off'
  const wake = () => {
    setHint(true)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setHint(false), 4000)
  }
  const full = () => {
    try {
      if (document.fullscreenElement) document.exitFullscreen()
      else document.documentElement.requestFullscreen?.()
    } catch {
      /* not allowed: nothing happens */
    }
  }
  useEffect(() => {
    timer.current = window.setTimeout(() => setHint(false), 4000)
    const w = () => wake()
    const down = () => {
      armed.current = hintRef.current
      wake()
    } // was the bar up when this touch began?
    const key = (e: KeyboardEvent) => {
      w()
      if (
        keysOn.current &&
        (e.key === 'f' || e.key === 'F') &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(e.target as HTMLElement).closest?.('select')
      )
        full()
    }
    addEventListener('pointermove', w)
    addEventListener('pointerdown', down, true)
    addEventListener('keydown', key)
    return () => {
      clearTimeout(timer.current)
      removeEventListener('pointermove', w)
      removeEventListener('pointerdown', down, true)
      removeEventListener('keydown', key)
    }
  }, [])
  /* a row opens its theatre only while the bar shows, so a stray touch on a stand does not leave the wall */
  const openRow = (id: string) => {
    if (armed.current) go({ v: 'theatre', id })
  }

  /* keep the screen awake while the wall is open; a browser without the API, or one that refuses, is left alone */
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null,
      gone = false
    const ask = async () => {
      try {
        const w = (navigator as any).wakeLock
        if (w && document.visibilityState === 'visible') {
          lock = await w.request('screen')
          if (gone) lock?.release().catch(() => {})
        }
      } catch {
        /* refused: fine */
      }
    }
    const vis = () => {
      if (document.visibilityState === 'visible') ask()
    }
    ask()
    document.addEventListener('visibilitychange', vis)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', vis)
      lock?.release().catch(() => {})
    }
  }, [])
  useEffect(
    () => () => {
      try {
        if (document.fullscreenElement) document.exitFullscreen()
      } catch {
        /* already gone */
      }
    },
    [],
  )

  const age = useAge(brief),
    late = age > lateAfter(brief)
  const at = parseGen(brief.generated)
  const week = useMemo(() => {
    const from = new Date(at.getTime() - 6 * 864e5).toISOString().slice(0, 10)
    return latestWires(brief.feed.filter(f => f.kind === 'tell' && !isWave(f) && f.date.slice(0, 10) >= from))
  }, [brief]) // a strike wave is an event, not a tripwire
  const name = (id: string) => short(brief.theatres.find(t => t.id === id)?.name || id)
  const size = wide ? 'clamp(.8125rem, min(0.9vw, 1.6vh), 2.5rem)' : 'var(--text-md)'

  /* the bar: at the foot of the globe, right, clear of the map's credit on the left */
  const ctl = 'h-[2.6em] min-h-11 rounded-full border border-edge bg-s1 px-[1.1em] font-medium text-fg hover:border-fg3'
  const hintEl = (
    <div
      role="toolbar"
      aria-label="Wall controls"
      inert={!hint}
      onFocus={wake}
      className={`fixed bottom-[1.4em] right-[1.6em] z-sticky flex max-w-[calc(100vw-2em)] flex-wrap items-center gap-[.5em] rounded-full border border-line bg-s2 p-[.35em] ${SMALL} shadow-[var(--shadow)] transition-opacity duration-arrive ${hint ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
    >
      <button onClick={() => go({ v: 'brief' })} className={ctl}>
        Leave the wall
      </button>
      {document.fullscreenEnabled !== false && (
        <button onClick={full} className={ctl}>
          Full screen
        </button>
      )}
      <label className="flex items-center gap-[.4em] pr-[.6em] text-fg2">
        <span>Globe shows</span>
        <select
          value={pin}
          onChange={e => {
            setPin(e.target.value)
            wake()
          }}
          className={`${ctl} max-w-[14em] bg-s1 px-[.8em]`}
        >
          <option value="">Closest, in turn</option>
          {closest(brief).map(t => (
            <option key={t.id} value={t.id}>
              {short(t.name)}
            </option>
          ))}
        </select>
      </label>
      <span className="hidden pr-[.6em] text-fg3 pointer-fine:inline">Esc leaves</span>
    </div>
  )
  return (
    <div
      className={`bg-bg text-fg ${wide ? 'grid h-full grid-cols-[minmax(0,.92fr)_minmax(0,1.08fr)] overflow-hidden' : 'h-full overflow-y-auto'}`}
      style={{ fontSize: size }}
    >
      <main className={`flex min-h-0 min-w-0 flex-col ${wide ? 'overflow-hidden px-[2.4em] py-[1.8em]' : 'px-4 py-5'}`}>
        <div className="flex items-center justify-between gap-[1em] text-fg2">
          <span className="flex items-center gap-[.5em] font-semibold text-fg" style={{ fontSize: '1.15em' }}>
            <Mark size={22} />
            WarWatch
          </span>
          <span className="num text-right text-[.95em]">
            Updated {fmtTime(at, prefs.tz)}, {ageWords(age)}
          </span>
        </div>
        {late && (
          <p
            role="status"
            className="mt-[1em] rounded-r2 border border-line2 bg-s2 px-[1em] py-[.6em] text-[1em] leading-snug"
          >
            Late: this data is from {shortDate(brief.generated.slice(0, 10))}, {fmtTime(at, prefs.tz)}. WarWatch updates
            every {brief.health?.everyMinutes ?? 30} minutes, so what is shown may be out of date.
          </p>
        )}
        <h1 className="mt-[.9em] font-serif text-[1.85em] font-normal leading-tight tracking-tight [text-wrap:pretty]">
          {sentence(brief)}
        </h1>

        <section aria-label="Theatres closest to Watch" className="mt-[1.3em] min-h-0">
          <h2 className={`mb-[.4em] ${LABEL} font-medium uppercase tracking-wide text-fg2`}>Closest to Watch</h2>
          <div role="group" aria-label="Theatres closest to Watch">
            {rows.map(t => (
              <WallRow
                key={t.id}
                t={t}
                on={wide && t.id === now}
                open={() => openRow(t.id)}
                pick={() => go({ v: 'theatre', id: t.id })}
              />
            ))}
          </div>
          <p className={`mt-[.5em] ${SMALL} leading-snug text-fg2`}>
            Reading, 0 to 100, grey: not a chance of war. Five cells: Logistics, Markets, People, News, Physical.
          </p>
        </section>

        <section aria-label="Tripwires this week" className="mt-[1.2em] min-h-0 overflow-hidden">
          <h2 className={`mb-[.4em] ${LABEL} font-medium uppercase tracking-wide text-fg2`}>
            Tripwires this week{week.length ? `, ${week.length}` : ''}
          </h2>
          {week.length ? (
            <ul>
              {week.slice(0, nWires).map((f, i) => (
                <li key={i} className="flex items-baseline gap-[.6em] border-t border-line py-[.3em] text-[1em]">
                  <i className="h-[.5em] w-[.5em] shrink-0 translate-y-[-.1em] rounded-full bg-z2" aria-hidden />
                  <span className="num w-[4.2em] shrink-0 text-fg2">{shortDate(f.date.slice(0, 10))}</span>
                  <span className="min-w-0 truncate">
                    <b className="font-medium">{name(f.theatre)}</b> · {f.title}
                  </span>
                </li>
              ))}
              {week.length > nWires && (
                <li className={`pt-[.3em] ${LABEL} text-fg2`}>and {week.length - nWires} more</li>
              )}
            </ul>
          ) : (
            <p className="text-[1em] text-fg2">No tripwire fired this week.</p>
          )}
        </section>
      </main>

      {wide && (
        <div className="relative min-h-0 min-w-0 border-l border-line" inert>
          <Boundary what="the globe" at="m-[2em]">
            <Suspense fallback={null}>
              <MapView
                brief={brief}
                live={live}
                route={now ? { v: 'theatre', id: now } : { v: 'brief' }}
                onPick={() => {}}
                theme={theme}
                wide
                padBottom={0}
                flat={false}
                labels={1.35}
                layers={DEFAULT_LAYERS}
                onToggle={() => {}}
                wall
              />
            </Suspense>
            {/* the caption sits at the top of the globe, clear of the map's credit line at the foot; no blur, so a moving globe is not
            blurred again on every frame */}
            {nowT && (
              <div
                data-wall-caption
                className="pointer-events-none absolute inset-x-[1.6em] top-[1.4em] z-raised flex items-baseline justify-between gap-[1em] rounded-r3 border border-line bg-[color-mix(in_oklab,var(--bg)_92%,transparent)] px-[1.1em] py-[.7em]"
              >
                <span className="min-w-0 truncate text-[1.35em] font-medium">
                  {short(nowT.name)}
                  <span className="ml-[.5em] text-[.75em] font-normal text-fg2">{levelWord(nowT.level)}</span>
                </span>
                <span className="num shrink-0 text-fg2">
                  readings <b className="font-medium text-fg2">{nowT.score == null ? '–' : wholeScore(nowT.score)}</b>{' '}
                  of 100
                </span>
              </div>
            )}
          </Boundary>
        </div>
      )}
      <aside aria-label="Wall controls">{hintEl}</aside>
    </div>
  )
}

function WallRow({ t, on, open, pick }: { t: BriefTheatre; on: boolean; open: () => void; pick: () => void }) {
  const s = t.score == null ? null : Math.max(0, Math.min(100, t.score))
  return (
    /* a key or a remote's OK button is deliberate, so it opens the theatre at once */
    <div
      onClick={open}
      role="button"
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          pick()
        }
      }}
      className={`grid cursor-pointer outline-offset-[-2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-sel grid-cols-[minmax(0,1fr)_5.2em_7em_2em] items-center gap-[.8em] border-t border-line py-[.42em] ${on ? 'bg-s2' : ''}`}
    >
      <span className="flex min-w-0 items-baseline gap-[.5em]" aria-hidden>
        <b className="truncate text-[1.15em] font-medium">{short(t.name)}</b>
        {t.level !== 'Normal' && (
          <span
            className={`shrink-0 ${LABEL} font-medium`}
            style={{
              color:
                t.level === 'Critical' ? 'var(--crit)' : t.level === 'Elevated' ? 'var(--z3-text)' : 'var(--z2-text)',
            }}
          >
            {t.level}
          </span>
        )}
        {t.tellsOn > 0 && (
          <span className={`inline-flex shrink-0 items-center gap-[.25em] font-mono ${SMALL} text-fg2`}>
            <i className="h-[.45em] w-[.45em] rounded-full bg-z2" />
            {t.tellsOn}
          </span>
        )}
      </span>
      <span className="grid grid-cols-5 gap-[.15em]" aria-hidden>
        {GROUPS.map(g => (
          <i key={g} className="h-[1em] rounded-r1" style={{ background: groupTone(t.groups[g]) }} />
        ))}
      </span>
      <span className="relative h-[.4em] rounded-full bg-z0" aria-hidden>
        <i className="absolute inset-y-0 left-0 rounded-full bg-fg2" style={{ width: `${s ?? 0}%` }} />
      </span>
      <b className="num text-right text-[1.05em] font-medium text-fg2" aria-hidden>
        {s == null ? '–' : wholeScore(s)}
      </b>
      <span className="sr-only">{`${t.name}, ${levelWord(t.level).toLowerCase()}, reading ${s == null ? 'not available' : wholeScore(s)}${t.tellsOn ? `, ${t.tellsOn} ${t.tellsOn === 1 ? 'tripwire' : 'tripwires'} this week` : ''}`}</span>
    </div>
  )
}
