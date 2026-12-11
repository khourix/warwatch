import { useMemo, useState } from 'react'
import { Popover, usePopover } from '../components/popover'
import { Tabs } from '../components/ui'
import { Bell, Satellite, Flame, ShieldAlert, FileText, Plane, Anchor, TrendingUp } from 'lucide-react'
import {
  ago,
  daysBetween,
  parseGen,
  feedDetail,
  isKey,
  type Brief,
  type FeedItem,
  type LiveMap,
  type Route,
} from '../data/data'
import { toRoute } from '../pages/views'

/* The bell: the week's changes from the same stream as What changed (contract.tier), newest first, with live alerts on top
   (emergency squawks, incidents at sea). Only key changes and live alerts from the last 48 hours that have not been opened count on
   the badge, so it stays small enough to mean something; opening an item marks it read in this browser. */

type Kind = FeedItem['kind'] | 'air' | 'sea'
type Note = {
  id: string
  kind: Kind
  date: string
  theatre: string
  title: string
  detail: string
  to: Route
  live?: boolean
  key: boolean
}
/* each kind keeps the colour its mark has on the 30-day timeline and the map: tripwires and build-up amber, bases and heat orange,
   official steps grey, a report at sea ivory (what happened, as the map's Reports). An emergency squawk is an alarm, so red, always
   with its words. */
const KIND: Record<Kind, [typeof Bell, string, string]> = {
  tell: [ShieldAlert, 'var(--z2)', 'Tripwires'],
  base: [Satellite, 'var(--z3)', 'Bases'],
  fire: [Flame, 'var(--z3)', 'Heat'],
  official: [FileText, 'var(--fg2)', 'Official'],
  level: [TrendingUp, 'var(--z2)', 'Build-up'],
  air: [Plane, 'var(--crit)', 'Live'],
  sea: [Anchor, 'var(--happened)', 'Live'],
}
const TABS = ['Key', 'All'] as const
const KEY = 'ww-read'
const load = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) || '[]'))
  } catch {
    return new Set()
  }
}
const save = (s: Set<string>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify([...s].slice(-600)))
  } catch {
    /* private mode: nothing kept */
  }
}

function notes(brief: Brief, live?: LiveMap): Note[] {
  const now = parseGen(brief.generated)
  const out: Note[] = []
  for (const a of live?.squawks || [])
    out.push({
      id: `sq:${a.hex || a.call}:${a.sq}`,
      kind: 'air',
      date: brief.generated.slice(0, 10),
      theatre: a.th || '',
      live: true,
      title: `Emergency squawk ${a.sq}${a.call ? `: ${a.call}` : ''}`,
      detail: [a.t, a.o || a.ct].filter(Boolean).join(' · ') || 'Seen on ADS-B at the last run',
      to: a.th ? { v: 'theatre', id: a.th, tab: 'ground' } : { v: 'map' },
      key: true,
    })
  for (const x of live?.incidents || [])
    if (x.d && daysBetween(now, x.d) <= 7)
      out.push({
        id: `inc:${(x.t || '').slice(0, 60)}`,
        kind: 'sea',
        date: x.d.slice(0, 10),
        theatre: x.th || '',
        title: x.t || 'Incident at sea',
        detail: [x.src, x.loc].filter(Boolean).join(' · '),
        to: x.th ? { v: 'theatre', id: x.th, tab: 'ground' } : { v: 'map' },
        key: false,
      })
  for (const f of brief.feed)
    if (daysBetween(now, f.date) <= 7)
      out.push({
        id: `${f.date.slice(0, 10)}|${f.theatre}|${f.kind}|${f.title}`,
        kind: f.kind,
        date: f.date,
        theatre: f.theatre,
        title: f.title,
        detail: feedDetail(f.detail),
        to: toRoute(f.to),
        key: isKey(f),
      })
  return out.sort((a, b) => Number(!!b.live) - Number(!!a.live) || b.date.localeCompare(a.date))
}

/* onOpen: the bell opens What changed on World, showing only what is new since the last visit (proposal 12); the popover is kept
   for the kit and any page without World */
export function NotificationBell({
  brief,
  live,
  go,
  phone = false,
  onOpen,
}: {
  brief: Brief
  live?: LiveMap
  go: (r: Route) => void
  phone?: boolean
  onOpen?: () => void
}) {
  const now = parseGen(brief.generated)
  const all = useMemo(() => notes(brief, live), [brief, live])
  const [read, setRead] = useState(load)
  const pop = usePopover(),
    { open, setOpen, box } = pop // Back closes the list first (proposal 26)
  const [tab, setTab] = useState<(typeof TABS)[number]>('Key')
  const fresh = (n: Note) => n.live || daysBetween(now, n.date) <= 1
  const unread = all.filter(n => n.key && fresh(n) && !read.has(n.id)).length
  const markAll = () => {
    const s = new Set(read)
    all.forEach(n => s.add(n.id))
    setRead(s)
    save(s)
  }
  const tabs = TABS
  const list = all.filter(n => tab === 'All' || n.key)
  const name = (id: string) => brief.theatres.find(t => t.id === id)?.name || ''
  const groups: [string, Note[]][] = [
    ['Last 48 hours', list.filter(fresh)],
    ['Earlier this week', list.filter(n => !fresh(n))],
  ]
  const btn = phone
    ? "relative grid h-9 w-9 place-items-center after:absolute after:-inset-[5px] after:content-[''] rounded-full border border-line bg-panel/80 backdrop-blur"
    : 'grid h-8 w-8 place-items-center rounded-full border border-line bg-panel/80 text-fg2 backdrop-blur-md hover:text-fg'
  return (
    <div ref={box} className={phone ? '' : 'pointer-events-auto relative'}>
      <button
        onClick={() => {
          if (onOpen) {
            markAll()
            onOpen()
          } else setOpen(o => !o)
        }}
        aria-expanded={onOpen ? undefined : open}
        aria-label={unread ? `What changed, ${unread} new` : 'What changed'}
        className={`${btn} relative`}
      >
        <Bell size={phone ? 16 : 15} />
        {unread > 0 && (
          <span className="num absolute -right-1 -top-1 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-sel px-1 text-2xs font-semibold leading-none text-selink">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <Popover open={open} label="What changed" phone={phone} width={440} dismiss={pop}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <div className="text-sm font-medium">What changed</div>
            <div className="text-2xs text-fg3">This week, newest first. The badge counts new key changes only.</div>
          </div>
          {unread > 0 ? (
            <button onClick={markAll} className="shrink-0 text-2xs lnk">
              Mark all as read
            </button>
          ) : (
            <span className="shrink-0 text-2xs text-fg3">All read</span>
          )}
        </div>
        <div className="shrink-0 border-b border-line px-3 py-2">
          <Tabs
            variant="chip"
            label="Show"
            value={tab}
            onChange={setTab}
            tabs={tabs.map(t => [t, t, t === 'All' ? all.length : all.filter(n => n.key).length] as const)}
          />
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto pb-2">
          {list.length === 0 && (
            <p className="px-4 py-6 text-xs text-fg3">
              {tab === 'Key'
                ? 'No key change this week: no tripwire, build-up change, base changed on two passes or raised advice.'
                : 'Nothing new this week: no tripwire, base change, unusual fire, official step or live alert.'}
            </p>
          )}
          {groups.map(
            ([g, L]) =>
              L.length > 0 && (
                <div key={g}>
                  <div className="eyebrow px-4 pb-1 pt-3">{g}</div>
                  <ul className="px-2">
                    {L.map(n => {
                      const [I, tone] = KIND[n.kind] ?? KIND.official,
                        isNew = fresh(n) && !read.has(n.id)
                      return (
                        <li key={n.id}>
                          <button
                            onClick={() => {
                              const s = new Set(read)
                              s.add(n.id)
                              setRead(s)
                              save(s)
                              setOpen(false)
                              go(n.to)
                            }}
                            className="flex w-full items-start gap-3 rounded-r3 px-2 py-2 text-left hover:bg-hover"
                          >
                            <span
                              className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-r2 border border-line"
                              style={{ color: tone }}
                            >
                              <I size={14} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs leading-snug text-fg">
                                {isNew && (
                                  <i
                                    className="mr-2 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-sel align-middle"
                                    aria-label="new"
                                  />
                                )}
                                {name(n.theatre) && <b className="font-medium">{name(n.theatre)} · </b>}
                                {n.title}
                              </span>
                              <span className="block text-2xs text-fg3">{n.detail}</span>
                            </span>
                            <span className="num shrink-0 pt-0.5 text-2xs text-fg3">
                              {n.live ? 'Now' : ago(now, n.date)}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ),
          )}
        </div>
      </Popover>
    </div>
  )
}
