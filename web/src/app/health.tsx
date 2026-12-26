import { useEffect, useState } from 'react'
import { Popover, usePopover } from '../components/popover'
import { parseGen, type Brief, type Route } from '../data/data'
import { feedsSay, laneOn, useLiveLane } from '../data/livelane'
import { usePrefs, fmtTime } from './settings'
import { fmtAsOf, Lnk } from '../components/ui'

/* Data health in view: the top bar's readout says how old the data is and how many sources reported a problem; opening it counts the
   signals scoring, collecting and failed, and leads to the page with each source's problem (place/lists.tsx). Read from brief.health
   (contract.health, added November 2026); older data has none, and then the readout shows the age alone.
   The data is late when it is older than lateAfterMinutes (90, the live freshness check's limit: by then the two half-hourly runs due
   after it have not come through, and a third is due). "Reported a problem" is the honest count: some of those sources fell back to
   another feed that worked, and some are Kestrel's own caches. No warning colour here: a problem is an ink ring, all well the ok dot. */

const LATE = 90,
  EVERY = 30
export const lateAfter = (b: Brief) => b.health?.lateAfterMinutes ?? LATE
/* minutes since the run, kept current while the page stays open; below zero when the run's time is ahead of this device's clock */
export function useAge(b: Brief) {
  const at = parseGen(b.generated).getTime(),
    [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    const i = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(i)
  }, [at])
  return Math.round((now - at) / 6e4)
}
/* a run timed more than 5 minutes ahead says so, rather than "just now": this device's clock, or the run's, is off */
export const AHEAD = -5
export const ageWords = (m: number) =>
  m < AHEAD
    ? "timed ahead of this device's clock"
    : m < 2
      ? 'just now'
      : m < 60
        ? `${m} minutes ago`
        : m < 120
          ? 'an hour ago'
          : m < 48 * 60
            ? `${Math.round(m / 60)} hours ago`
            : `${Math.round(m / 1440)} days ago`
const ageShort = (m: number) =>
  m < AHEAD
    ? 'ahead'
    : m < 60
      ? `${Math.max(1, m)} min`
      : m < 48 * 60
        ? `${Math.round(m / 60)} h`
        : `${Math.round(m / 1440)} d`

export function HealthReadout({ brief, go, phone = false }: { brief: Brief; go: (r: Route) => void; phone?: boolean }) {
  const { prefs } = usePrefs()
  const age = useAge(brief),
    late = age > lateAfter(brief)
  const sources = brief.health?.sources || []
  const pop = usePopover(),
    { open, setOpen, box, btn } = pop // Back closes the readout first (proposal 26)
  const at = parseGen(brief.generated)
  const say = `Data updated ${fmtTime(at, prefs.tz)}, ${ageWords(age)}${late ? ', later than expected' : ''}.${sources.length ? ` ${sources.length} ${sources.length === 1 ? 'source' : 'sources'} reported a problem.` : ''} Show data health.`
  const trouble = late || sources.length > 0
  const st = brief.health?.statuses
  return (
    <div ref={box} className="relative">
      <button
        ref={btn}
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className={
          phone
            ? "relative flex h-9 items-center gap-2 rounded-full after:absolute after:-inset-[5px] after:content-[''] border border-line bg-[color-mix(in_oklab,var(--s1)_92%,transparent)] px-3 text-2xs text-fg2"
            : 'flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-r2 px-2 text-2xs text-fg2 transition-colors duration-hover hover:bg-s2 hover:text-fg'
        }
      >
        <span
          className={`relative h-[7px] w-[7px] shrink-0 rounded-full ${trouble ? 'border-[1.5px] border-fg' : 'bg-ok'}`}
          aria-hidden
        />
        <span className="sr-only">{say}</span>
        {phone ? (
          <span className="num whitespace-nowrap" aria-hidden>
            {ageShort(age)}
          </span>
        ) : (
          <span className="num" aria-hidden>
            Updated {fmtTime(at, prefs.tz)}
            {late && <b className="font-medium text-fg">, {ageShort(age)} old</b>}
            {sources.length ? (
              <span className="text-fg2">
                {' '}
                · {sources.length}{' '}
                <span className="max-[1279px]:hidden">
                  {sources.length === 1 ? 'source' : 'sources'} reported a problem
                </span>
                <span className="min-[1280px]:hidden">{sources.length === 1 ? 'problem' : 'problems'}</span>
              </span>
            ) : null}
          </span>
        )}
      </button>
      <Popover open={open} label="Data health" phone={phone} width={320} dismiss={pop} focusOut focusPanel>
        <div className="px-4 py-3">
          <h2 className="text-sm font-medium text-fg">Data health</h2>
          <p className="mt-0.5 text-2xs leading-normal text-fg2">
            Updated {fmtAsOf(brief.generated, prefs.tz)}, {ageWords(age)}. A new run is due every{' '}
            {brief.health?.everyMinutes ?? EVERY} minutes{late ? ', so the next one is late' : ''}.
          </p>
          {st ? (
            <div className="mt-3">
              <StatusBar st={st} />
              <StatusRows st={st} />
            </div>
          ) : (
            <p className="mt-3 text-xs text-fg2">This data run does not say how its sources did.</p>
          )}
          {brief.health && (
            <p className="mt-1 flex justify-between gap-3 border-t border-line pt-2 text-xs">
              <span className="text-fg2">Sources with a problem</span>
              <span className="num text-fg">{sources.length}</span>
            </p>
          )}
          {laneOn && open && <LiveLine />}
        </div>
        <div className="shrink-0 border-t border-line px-4 py-2 text-xs">
          <Lnk
            to={{ v: 'list', list: 'health' }}
            go={r => {
              setOpen(false)
              go(r)
            }}
            className="tap lnk"
          >
            {sources.length ? 'What failed, and what each source covers' : 'Every source, and what it covers'}
          </Lnk>
        </div>
      </Popover>
    </div>
  )
}

/* the live lane's feeds (data/livelane.ts), which run beside the 30-minute data */
function LiveLine() {
  const lane = useLiveLane(),
    f = lane && feedsSay(lane.live.feeds)
  return (
    <p className="flex justify-between gap-3 py-1 text-xs">
      <span className="text-fg2">Live feeds being read</span>
      <span className="num text-fg">{!f ? 'connecting' : lane.lost ? 'line down' : `${f.live} of ${f.of}`}</span>
    </p>
  )
}

/* signal statuses as a bar (scoring, collecting, waiting for a key, failed) and as rows */
const STATUS: [string, string, string][] = [
  ['ok', 'Scoring', 'var(--ok)'],
  ['collecting', 'Collecting history, not scored yet', 'var(--fg3)'],
  ['awaiting_key', 'Waiting for a free key', 'var(--fg3)'],
  ['error', 'Failed this run', 'ring'],
]
export function StatusBar({ st }: { st: Record<string, number> }) {
  const total = Object.values(st).reduce((a, b) => a + b, 0) || 1
  return (
    <span className="flex h-2 gap-px overflow-hidden rounded-full bg-z0" aria-hidden>
      {STATUS.map(([k, , c]) =>
        st[k] ? (
          <i
            key={k}
            style={
              c === 'ring'
                ? { width: `${(st[k] / total) * 100}%`, boxShadow: 'inset 0 0 0 1px var(--fg)', borderRadius: 999 }
                : { width: `${(st[k] / total) * 100}%`, background: c }
            }
          />
        ) : null,
      )}
    </span>
  )
}
export const StatusRows = ({ st }: { st: Record<string, number> }) => (
  <dl className="mt-2">
    {STATUS.filter(([k]) => st[k] || k === 'ok' || k === 'error').map(([k, label]) => (
      <div key={k} className="flex justify-between gap-3 py-1 text-xs">
        <dt className="text-fg2">{label}</dt>
        <dd className="num text-fg">{(st[k] || 0).toLocaleString('en-GB')}</dd>
      </div>
    ))}
  </dl>
)
