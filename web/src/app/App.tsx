import { useEffect, useMemo, useRef, useState, useCallback, lazy, Suspense } from 'react'
import { m, AnimatePresence, MotionConfig } from 'motion/react'
import {
  Globe,
  Activity,
  ClipboardCheck,
  Sun,
  Moon,
  Search,
  SlidersHorizontal,
  Link2,
  BookOpen,
  X,
  Map as MapIcon,
  MapPin,
  Ellipsis,
} from 'lucide-react'
import { usePrefs, SettingsSheet, useDialogFocus } from './settings'
import { sitePeers } from '../pages/ground'
import { inPanel, keyOf, layoutOf, LIST_TITLE, mapOf, navOf, pageOf, placeUnder, spec } from './routes'
import { stepsOf } from './steps'
import { useWalk } from './walk'
import { onePlace } from './pairs'
import { last30 } from '../data/events'
import { Timeline } from '../components/timeline'
import { Dispatch, Status, type Kind } from '../pages/watch'
import { Today } from '../pages/today'
import { mapNow, marksIn, sounding, useLiveLaneMap } from '../data/livelane'
import { Board, WorldTabs, useBoardOrder, type List } from '../pages/board'
import { byRegion, type CountryOrder, type Order } from '../data/list'
import { NotificationBell } from './bell'
import { HealthReadout } from './health'
import { ReplayProvider, replayWords, replayHead, replayLive } from './replay'
import { Popover, usePopover } from '../components/popover'
import { useNotifier, useFollow, keyRoute, normKey } from './follow'
import { FollowPrompt } from './settings'
import { useSinceLastVisit } from './since'
import { focusKey, goBack, restoreFocus, restoreScroll, scrollTop, titleWord } from './from'
import { isPlace, isTabName, pathFor, PLACE_TABS, plainQuery } from './address'
import { canMap } from '../map/can'
import { Wordmark, Mark, Failed, copyText, Boundary, Shape, MapHold, NoMap, useOnline } from '../components/ui'
import {
  DetailBar,
  ListBar,
  LOOK,
  PanelFull,
  PanelStep,
  SidePanel,
  useStepKeys,
  type Step,
} from '../components/panelbar'
import { Sheet } from '../components/sheet'
import * as P from './panels'
import { countsLine, oneLine } from './oneline'
import { inOrder, kindOfMark, marksOf } from '../data/marks'
import { CoachMark, EASE, EASE_EXIT, T, useBackCloses, overlayStack } from '../components/pane'
import { loadLayers, saveLayers, parseLayers, layersParam, isDefault, type Layers } from '../map/layers'
import { useQueryClient } from '@tanstack/react-query'
import {
  useAlerts,
  useBrief,
  useLiveMap,
  useShips,
  useCountries,
  usePlaces,
  currentRoute,
  legacyHash,
  hashIsLegacy,
  routeHref,
  shortDate,
  ROOT,
  type Brief,
  type Route,
} from '../data/data'
import { NAME } from '../data/brand'
import type { Gone } from '../pages/notfound'

/* The board paints from brief.json first; the map library (most of the download) and the pages other than World load after. */
const MapView = lazy(() => import('../map/MapView').then(m => ({ default: m.MapView })))
const CommandMenu = lazy(() => import('./command'))
const Wall = lazy(() => import('../pages/wall'))
const SignalPage = lazy(() => import('../place/signal').then(m => ({ default: m.SignalPage })))
const MarkPage = lazy(() => import('../place/mark').then(m => ({ default: m.MarkPage })))
const ListPage = lazy(() => import('../place/lists').then(m => ({ default: m.ListPage })))
const SignalDrawer = lazy(() => import('../pages/signaldrawer').then(m => ({ default: m.SignalDrawer })))

/* 900 px: the phone's layout gives way to the globe with its panels, whose own sizes are app/panels.ts */
const roomy = () => innerWidth >= 900
/* a phone on its side (proposal 31): under 500 px tall and wider than tall. It takes the phone's page with a rail and a map column,
   even when it is wider than 900 px (a 932 x 430 phone) */
const sideways = () => innerHeight < 500 && innerWidth > innerHeight && innerWidth < 1100
const useBreakpoint = () => {
  const [b, setB] = useState(() => [roomy(), sideways()] as const)
  useEffect(() => {
    const f = () =>
      setB(o => {
        const n = [roomy(), sideways()] as const
        return n.every((x, i) => x === o[i]) ? o : n
      })
    addEventListener('resize', f)
    return () => removeEventListener('resize', f)
  }, [])
  return b
}
/* the window's size, from which the panels and the phone's sheet take theirs */
const useWindow = () => {
  const [s, set] = useState(() => [innerWidth, innerHeight] as const)
  useEffect(() => {
    let id = 0
    const read = () => set(o => (o[0] === innerWidth && o[1] === innerHeight ? o : [innerWidth, innerHeight]))
    const f = () => {
      cancelAnimationFrame(id)
      id = requestAnimationFrame(read)
    }
    read()
    addEventListener('resize', f)
    return () => {
      cancelAnimationFrame(id)
      removeEventListener('resize', f)
    }
  }, [])
  return s
}
const keptPanels = () => {
  try {
    return P.read(localStorage.getItem(P.KEY))
  } catch {
    return P.NEW
  }
}
/* a page in World's panel comes from the right, or on the way back from the left; one beside the last (another theatre) fades in place.
   Each step in history keeps how many are under it (history.state.n), so that Back is told from Forward. */
type Way = -1 | 0 | 1
const depth = () => Number((history.state as { n?: unknown } | null)?.n) || 0
const PAGE_IN = {
  from: (w: Way) => ({ opacity: 0, x: 32 * w }),
  here: { opacity: 1, x: 0, transition: { duration: T.arrive, ease: EASE } },
  to: (w: Way) => ({ opacity: 0, x: -32 * w, transition: { duration: T.leave, ease: EASE_EXIT } }),
}
const NOTHING: P.Free = { left: 0, right: 0, top: 0, bottom: 0, w: 0, h: 0 }
/* what the phone's sheet shows on World: one of the lists, or Today */
type Front = List | 'today'
/* Ground: a diamond within a diamond (the prototype's mark; lucide has none like it) */
function GroundIcon({
  size = 19,
  strokeWidth = 1.6,
  className,
}: {
  size?: number | string
  strokeWidth?: number | string
  className?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M12 3l9 9-9 9-9-9z" />
      <path d="M12 9l3 3-3 3-3-3z" />
    </svg>
  )
}
type Nav = [Route['v'], string, (p: { size?: number; strokeWidth?: number }) => React.ReactNode][]
const NAV: Nav = [
  ['brief', 'World', Globe],
  ['places', 'Places', MapPin],
  ['signals', 'Signals', Activity],
  ['ground', 'Satellite', GroundIcon],
  ['record', 'Record', ClipboardCheck],
  ['glossary', 'Guide', BookOpen],
]

/* The view in the address, so a copied link reopens it: the theatre and its tab are the path; on World (the home, a theatre, a
   base, the map) the picked day is ?d=2026-11-10 and the map layers, when they differ from the usual set, ?l=bases.fires.
   The address changes in place (replaceState), so these never add steps to Back. */
const onWatch = (r: Route) => spec(r).watch
/* the views a picked day changes: every view of World, as the globe shows that day whatever is open over it */
const replays = (r: Route) => layoutOf(r) === 'world' || layoutOf(r) === 'dossier'
const query = () => {
  try {
    return new URLSearchParams(location.search)
  } catch {
    return new URLSearchParams()
  }
}
/* a ?d= the timeline does not keep (outside the 30 days, or not a date) is said in a toast, not dropped in silence (proposal 28) */
/* a real calendar day: 2020-02-30 is not one, though Date would roll it into March */
const realDay = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  const t = new Date(d + 'T00:00:00Z')
  return !isNaN(+t) && t.toISOString().slice(0, 10) === d
}
const badDay = (brief: Brief): string | null => {
  const d = query().get('d')
  return d && !dayFromAddress(brief) ? d : null
}
function dayFromAddress(brief: Brief): string | null {
  const d = query().get('d')
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null
  /* the timeline's own days but the last, which is today and live */
  return last30(brief).slice(0, -1).includes(d) ? d : null
}

const Kit = lazy(() => import('../pages/kit'))
export default function App() {
  if (new URLSearchParams(location.search).has('kit'))
    return (
      <Suspense fallback={null}>
        <Kit />
      </Suspense>
    )
  return <Main />
}
function Main() {
  const brief = useBrief()
  if (brief.isPending)
    return (
      <div className="grid h-full place-items-center text-fg3">
        <Mark size={40} />
      </div>
    )
  /* a failed refresh keeps the data it has (the late banner says how old it is); only a first load that fails shows the error */
  if (!brief.data)
    return (
      <div className="grid h-full place-items-center bg-bg px-4 text-fg">
        <div className="w-full max-w-[440px]">
          <Wordmark />
          <Failed what={`the latest ${NAME} run`} error={brief.error} retry={() => brief.refetch()} className="mt-4" />
        </div>
      </div>
    )
  return <Shell brief={brief.data} />
}

/* map/live.json (about 900 KB) is not needed for the board: it is asked for once the board has painted, or at once on a page that
   draws from it (a base, Ground, the map address). Signals, Record and the Guide never ask for it (audit P1) unless search opens. */
const needsLive = () => spec(currentRoute()).live
/* the views that show the map: World, a theatre, a base, the map address, the wall (audit P1) */
const showsMap = (r: Route) => mapOf(r)
function Shell({ brief }: { brief: Brief }) {
  const [liveOn, setLiveOn] = useState(needsLive)
  const built = useLiveMap(liveOn).data
  /* the live lane (data/livelane.ts): the aircraft and ships where they are now, and marks of its own */
  const lane = useLiveLaneMap()
  const live = mapNow(built, lane),
    laneNow = marksIn(lane)
  const loadLive = useCallback(() => setLiveOn(true), [])
  const [big, land] = useBreakpoint(),
    wide = big && !land
  const [winW, winH] = useWindow()
  /* the phone's one scroller: tapping the open tab goes to the top; a new page starts at the top */
  const scroller = useRef<HTMLDivElement>(null)
  const toTop = useCallback(
    () =>
      scroller.current?.scrollTo({
        top: 0,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      }),
    [],
  )
  /* where the address points; a link from before the switch-over (#iran, #/theatre/iran) moves to its path, an unknown theatre to World */
  /* An address that names nothing (an unknown theatre, tab or page) opens the Not found page and keeps the address as typed
     (proposal 28). The wall under 900 px wide opens World (proposal 29). */
  /* places looked for and not there (NoSuch): the address goes straight to Not found the next time it is read */
  const gone = useRef(new Set<string>())
  const fromLocation = useCallback((): Route => {
    const old = hashIsLegacy() ? legacyHash(location.hash) : null
    const top = old || currentRoute(),
      over = top.v === 'mark' || top.v === 'list' ? top : null
    let r: Route = over ? pageOf(over) : top
    const rel = location.pathname.startsWith(new URL(ROOT).pathname)
      ? location.pathname.slice(new URL(ROOT).pathname.length)
      : location.pathname
    const known = (id: string) => brief.theatres.some(t => t.id === id)
    const listed = (id: string) => known(id) || !!brief.newer?.some(t => t.id === id)
    /* a country that shares its theatre's page opens there, at the same section (pairs.ts) */
    r = onePlace(r)
    /* a section no place has any more (Markets) opens the page at its top, not "no such theatre"; the page does the same for one that is
       empty on it */
    if (r.v === 'theatre' && isTabName(r.tab) && !PLACE_TABS.includes(r.tab!)) r = { v: 'theatre', id: r.id }
    if (!old && /^next(\/|$)/.test(rel))
      r = { v: 'brief' } // the old preview's address
    else if (r.v === 'theatre' && !listed(r.id)) {
      if (old) r = { v: 'brief' }
      /* a theatre with no early warning yet is in places.json alone: its page looks there, and says Not found for any other id */
      else if (!/^[a-z_]+$/.test(r.id) || (r.tab && !PLACE_TABS.includes(r.tab)))
        return { v: 'notfound', kind: 'theatre', id: r.id }
    } else if (r.v === 'theatre' && r.tab && !PLACE_TABS.includes(r.tab))
      return { v: 'notfound', kind: 'page', id: '/' + rel }
    else if (r.v === 'signals' && r.th && !known(r.th)) return { v: 'notfound', kind: 'theatre', id: r.th }
    if (r.v === 'wall' && innerWidth < 900) r = { v: 'brief' }
    /* a signal's drawer stands over the page kept in its step; the Signals page's old ?s=<id> is the signal's own address now */
    const s = new URLSearchParams(location.search).get('s')
    if (r.v === 'signal') r = { ...r, over: (history.state as { over?: Route } | null)?.over }
    else if (r.v === 'signals' && s && /^[a-z0-9_.]+$/i.test(s)) {
      r = { v: 'signal', id: s, over: r }
      history.replaceState(history.state, '', routeHref(r))
    }
    /* Places' filters are its own query, so an old /country/ becomes /places/?kind=country (KESTREL_SPEC.md 4.5) */
    const to = new URL(routeHref(r)),
      search = r.v === 'places' ? to.search : location.search || to.search
    if (old || to.pathname !== location.pathname || (r.v === 'places' && search !== location.search))
      history.replaceState(history.state, '', to.pathname + search + to.hash)
    if ('id' in r && r.id && gone.current.has(`${r.v}/${r.id}`))
      return { v: 'notfound', kind: r.v as Gone['kind'], id: r.id }
    return over ? { ...over, over: placeUnder(r) } : r
  }, [brief])
  /* at: where the address points. route: the page that is drawn, the same page while a signal, a mark or a list is open on it, so
     nothing under a signal's drawer starts again. held: World shows what is open on it itself, in its right panel (routes.tsx). */
  const [at, setAt] = useState<Route>(fromLocation)
  const drawn = useRef<Route>(at)
  if (JSON.stringify(pageOf(at)) !== JSON.stringify(drawn.current)) drawn.current = pageOf(at)
  const route = drawn.current
  const signal = at.v === 'signal' ? at.id : null,
    held = inPanel(at)
  const countries = useCountries(route.v === 'country').data
  /* a site no run watches, and a sea lane, take their name and theatre from places.json */
  const places = usePlaces(route.v === 'site' || route.v === 'lane').data
  const allPlaces = usePlaces(wide).data
  const ranked = useBoardOrder(brief)
  const routeNowMap = useRef(route)
  routeNowMap.current = route
  const atNow = useRef(at)
  atNow.current = at
  const { prefs, set, theme } = usePrefs()
  const [settings, setSettings] = useState(false)
  const [cmd, setCmd] = useState(false),
    [cmdSeen, setCmdSeen] = useState(false)
  /* letters typed after ⌘K before the search field is there (its code loads on the first open) are kept and handed to it */
  const early = useRef('')
  useEffect(() => {
    if (cmd) setCmdSeen(true)
  }, [cmd])
  const [day, setDay] = useState<string | null>(() => dayFromAddress(brief))
  const [layers, setLayers] = useState<Layers>(() => parseLayers(query().get('l')) ?? loadLayers())
  const changeLayers = useCallback(
    (patch: Partial<Layers>) =>
      setLayers(l => {
        const n = { ...l, ...patch }
        saveLayers(n)
        return n
      }),
    [],
  )
  /* the board's order and the feed's kind outlive the panels that show them */
  const [order, setOrder] = useState<Order>(prefs.order)
  useEffect(() => setOrder(prefs.order), [prefs.order])
  const [kind, setKind] = useState<Kind>('key')
  /* the list World's left panel shows: the theatres or the countries; the order of the countries, and what is typed to find one */
  const [side, setSide] = useState<List>('theatres')
  /* a phone's third tab, and how high its sheet stands; a link to a past day opens on Today, which has that day */
  const [onToday, setOnToday] = useState(!!day)
  const [rest, setRest] = useState<P.Rest>('middle'),
    [peek, setPeek] = useState(P.PEEK)
  const [by, setBy] = useState<CountryOrder>('danger')
  const [find, setFind] = useState('')
  const { since, dismiss: dismissSince } = useSinceLastVisit(brief)
  const [newOnly, setNewOnly] = useState(false)
  const dismiss = useCallback(() => {
    setNewOnly(false)
    dismissSince()
  }, [dismissSince])
  /* The map (its code, outlines, tiles and live data, about 1.2 MB) starts the first time a view that shows it is open, after that
     view has painted, and then stays mounted as before. Signals, Ground, Record and the Guide never show it, so a visit that starts
     there does not download it (audit P1). The command menu's code loads once the page has painted. */
  const [mapOn, setMapOn] = useState(false)
  const wantsMap = showsMap(route) || route.v === 'ground'
  useEffect(() => {
    if (!wantsMap || (mapOn && liveOn)) return
    const id = requestAnimationFrame(() =>
      setTimeout(() => {
        setLiveOn(true)
        if (showsMap(routeNowMap.current)) setMapOn(true)
      }, 0),
    )
    return () => cancelAnimationFrame(id)
  }, [wantsMap, mapOn, liveOn])
  useEffect(() => {
    if (cmd) setLiveOn(true)
  }, [cmd])
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      setTimeout(() => {
        import('./command').catch(() => {
          /* a failed fetch shows when the menu opens */
        })
      }, 0),
    )
    return () => cancelAnimationFrame(id)
  }, [])

  /* the section of the rail that is lit: a page's own, and for a place the section it was opened from, kept in the step (nav) */
  const section =
    layoutOf(route) === 'dossier' ? ((history.state as { nav?: Route['v'] } | null)?.nav ?? navOf(route)) : navOf(route)
  const sectionNow = useRef(section)
  sectionNow.current = section
  /* which way the next page in World's panel comes: from the right going deeper, from the left going back, in place for one beside it */
  const way = useRef<Way>(0)
  /* replace: change the address without a new history entry (a theatre's tabs, an unknown theatre) */
  const go = useCallback((r: Route, replace = false) => {
    const cur = atNow.current,
      under = pageOf(cur)
    way.current = replace || r.v === cur.v ? 0 : r.v === 'brief' || cur.v === 'signal' ? -1 : 1
    r = onePlace(r)
    /* a full briefing stays one while the page moves in place: to another of its sections, or to the place beside it in the list */
    if (isPlace(r)) {
      const full = r.full ?? (replace && isPlace(cur) && !!cur.full)
      r = { ...r, full }
      if (!full) delete r.full
    }
    /* a signal opened from a page goes with it; opened from another signal, it takes that one's place */
    if (r.v === 'signal') r = { ...r, over: cur.v === 'signal' ? cur.over : under.v === 'notfound' ? undefined : under }
    /* a mark or a list stands on the place that is open, unless it says another */
    if (r.v === 'mark' || r.v === 'list') r = { ...r, over: placeUnder(r.over ?? under) }
    /* Each page writes its own query (Places' filters, Signals' place and group: routeHref). Only what outlives a page is carried
       over: the picked day and the map layers between the views of World's map. Everything else in the old address
       (?kind=country&level=critical) belongs to the page being left. */
    const was = new URLSearchParams(location.search),
      u = new URL(routeHref(r)),
      keep = onWatch(r) ? ['d', 'l'] : []
    for (const k of [...keep, 'debug']) if (was.has(k)) u.searchParams.set(k, was.get(k)!)
    u.search = plainQuery(u.search)
    const href = u.href // a glossary term stays the anchor, after the query
    if (location.href !== href) {
      const { wwo, over, top, focus, ...kept } = (history.state || {}) as Record<string, unknown>
      void [wwo, over, top, focus]
      if (r.v === 'signal') {
        /* the step keeps what the page under it has, its section and where it was opened from; in World's panel the signal is a page,
           opened from that one */
        const next = {
          ...kept,
          ...(inPanel(r) && cur.v !== 'signal' ? { from: titleWord(document.title) } : {}),
          over: r.over,
        }
        if (cur.v === 'signal' || overlayStack().length || replace) history.replaceState(next, '', href)
        else {
          history.replaceState({ ...(history.state || {}), top: scrollTop(), focus: focusKey() }, '')
          history.pushState(next, '', href)
        }
      } else if (replace) history.replaceState(cur.v === 'signal' ? kept : history.state, '', href)
      else {
        /* the step remembers the page it was opened from (from.ts) and its section; and that page how far it was scrolled and what
           was pressed on it */
        const next = {
          ...(cur.v === 'notfound' ? {} : { from: titleWord(document.title) }),
          ...(layoutOf(r) === 'dossier' && under.v !== 'notfound' ? { nav: sectionNow.current } : {}),
          ...(isPlace(r) && r.full ? { full: true } : {}),
          n: depth() + 1,
        }
        /* from inside something open (search, a sheet), the new page takes that open thing's step in history, so Back returns to the
           page it was opened over, not to the open thing (proposal 26) */
        if (overlayStack().length) history.replaceState(next, '', href)
        else {
          history.replaceState({ ...(history.state || {}), top: scrollTop(), focus: focusKey() }, '')
          history.pushState(next, '', href)
        }
      }
    }
    setAt(r)
  }, [])
  /* the drawer's cross, Escape and Back all do the same: the page under it comes back as it was left. Opened by a link there is no
     step to go back to, and the address becomes that page's. */
  const closeSignal = useCallback(() => {
    if ((history.state as { over?: unknown } | null)?.over) history.back()
    else go(pageOf(atNow.current), true)
  }, [go])
  /* A full briefing is a step of its own, so Back closes it. Its button and Escape lead to the panel at the section the reader is in,
     which may not be the one it was opened from: that address waits for the step back (popstate). */
  const closing = useRef<Route | null>(null)
  const toggleFull = useCallback(() => {
    const r = pageOf(atNow.current)
    if (!isPlace(r)) return
    if (!r.full) return go({ ...r, full: true })
    if (!(history.state as { full?: boolean } | null)?.full) return go({ ...r, full: false }, true)
    const { full, ...place } = r
    void full
    closing.current = place
    history.back()
  }, [go])
  /* the name of the open signal or mark, once its page has read its file */
  const [named, setNamed] = useState<[string, string] | null>(null)
  const opened = named && 'id' in at && named[0] === at.id ? named[1] : undefined
  const walk = useWalk('id' in at ? (at.id ?? '') : '')
  /* followed theatres: a notification when fresh data shows a level rise or a new tripwire there (follow.ts); never from a replay */
  useNotifier(brief, go)
  /* Start on (Settings): the home address, opened bare, opens a followed place instead, in the same history step */
  const { keys: followed } = useFollow()
  useEffect(() => {
    if (route.v !== 'brief' || !prefs.start || prefs.start === 'world' || location.search || location.hash) return
    const k = normKey(prefs.start)
    if (!followed.includes(k)) return
    const to = keyRoute(k)
    if (to) go(to, true)
  }, [])
  /* keep the day and the layers in the address while World shows them */
  useEffect(() => {
    if (signal) return
    const sp = query(),
      w = onWatch(route)
    if (day && replays(route)) sp.set('d', day)
    else sp.delete('d')
    if (w && !isDefault(layers)) sp.set('l', layersParam(layers))
    else sp.delete('l')
    const qs = sp.toString(),
      next = location.pathname + (qs ? '?' + plainQuery(qs) : '') + location.hash
    if (next !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', next)
  }, [at, route, signal, day, layers])
  /* Copy link: the address, with the layers always named on World so the link opens the map as it is here */
  const [toast, setToast] = useState<string | null>(null)
  const copyLink = useCallback(async () => {
    const u = new URL(location.href)
    const w = onWatch(route) && !signal
    if (w) u.searchParams.set('l', layersParam(layers))
    u.search = plainQuery(u.search)
    const href = u.href
    /* what the link keeps, said for this page: the map layers and a replayed day on World, the term in the Guide */
    const keeps = w
      ? `, with the same map layers${day && replays(route) ? ` and ${shortDate(day)} replayed` : ''}`
      : route.v === 'glossary' && route.term && !signal
        ? ', at the same term'
        : ''
    setToast(
      (await copyText(href))
        ? `Link copied. It opens this ${signal ? 'signal' : 'page'}${keeps}.`
        : `This browser did not allow copying. The link is ${href}`,
    )
  }, [route, signal, layers, day])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.startsWith('Link copied') ? 3000 : 9000)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    const f = () => copyLink()
    addEventListener('ww-copy-link', f)
    return () => removeEventListener('ww-copy-link', f)
  }, [copyLink])
  const [bad] = useState(() => badDay(brief))
  useEffect(() => {
    const d = bad
    if (d)
      setToast(
        `No record for ${realDay(d) ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : `“${d}”`}. Showing today.`,
      )
  }, [bad])
  /* Back closes search and settings before it leaves the page (proposal 26); the hooks live here, not in the sheets, so each opens once */
  useBackCloses(cmd, () => {
    setCmd(false)
    early.current = ''
  })
  useBackCloses(settings, () => setSettings(false))
  /* the phone's More sheet (KESTREL_SPEC.md 10): Record, Guide and Settings, which the four-tab bottom bar leaves out */
  const [more, setMore] = useState(false)
  useBackCloses(more, () => setMore(false))
  useEffect(() => {
    const f = () => setCmd(true)
    addEventListener('ww-search', f)
    return () => removeEventListener('ww-search', f)
  }, [])
  /* offline: a thin bar, and every query asks again when the connection returns (proposal 27) */
  const online = useOnline(),
    qc = useQueryClient()
  /* back online after being offline: fetch again. Not on the first paint, which used to ask for brief.json twice (audit P7) */
  const wasOnline = useRef(online)
  useEffect(() => {
    if (online && !wasOnline.current) qc.invalidateQueries()
    wasOnline.current = online
  }, [online, qc])

  /* World's panels (app/panels.ts): the list, the details and the timeline over the globe, each closed and opened by the reader */
  const [panels, setPanels] = useState<P.State>(() => ({ saved: keptPanels(), one: 'auto', before: null }))
  const place = keyOf(at)
  const [placeWas, setPlaceWas] = useState(place)
  if (placeWas !== place) {
    setPlaceWas(place)
    setPanels(P.moved)
  }
  /* asked: the panels as they are on World, also at the map's own address, where all three are closed and a bar opens World */
  const alone = route.v === 'map'
  const full = isPlace(route) && !!route.full && !held && !land
  const asked = useMemo<P.View>(
    () => ({ w: winW, h: winH, home: !held && layoutOf(route) !== 'dossier', full }),
    [winW, winH, route, held, full],
  )
  const keep = useCallback((f: (s: P.State) => P.State) => {
    setPanels(s => {
      const n = f(s)
      try {
        localStorage.setItem(P.KEY, JSON.stringify(P.kept(n)))
      } catch {
        /* private mode */
      }
      return n
    })
  }, [])
  /* where the focus goes once a panel has opened or closed under it: to its bar, or back to the button that closes it */
  const focusNext = useRef<string | null>(null)
  const showPanel = useCallback(
    (p: P.Panel) => keep(s => (P.isOpen(s, p, asked) ? s : P.toggle(s, p, asked))),
    [keep, asked],
  )
  const pressPanel = useCallback(
    (p: P.Panel) => {
      const held = document.activeElement?.closest(`[data-panel="${p}"], [data-bar="${p}"]`)
      if (alone) {
        showPanel(p)
        go({ v: 'brief' })
      } else keep(s => P.toggle(s, p, asked))
      if (held && p !== 'time')
        focusNext.current = held.matches('[data-panel]') ? `[data-show=${p}]` : `[data-hide=${p}]`
    },
    [alone, asked, keep, showPanel, go],
  )
  const onlyMap = useCallback(() => {
    if (alone) goBack(() => go({ v: 'brief' }))
    else keep(s => P.onlyMap(s, asked))
  }, [alone, asked, keep, go])
  useEffect(() => {
    const to = focusNext.current
    focusNext.current = null
    if (!to) return
    /* a panel cannot take the focus until it is drawn as open, a frame or two later */
    let left = 10
    const go = () => {
      const e = document.querySelector<HTMLElement>(to)
      e?.focus({ preventScroll: true })
      if (left-- > 0 && (!e || document.activeElement !== e)) frame = requestAnimationFrame(go)
    }
    let frame = requestAnimationFrame(go)
    return () => cancelAnimationFrame(frame)
  }, [panels])

  /* from the bell's panel: World, What changed, only what is new since the last visit. On a phone that is the Today tab. */
  const openChanges = useCallback(() => {
    setDay(null)
    setKind('key')
    if (since?.fresh.size) setNewOnly(true)
    showPanel('detail')
    go({ v: 'brief' })
    setOnToday(true)
    setRest(r => (r === 'low' ? 'middle' : r))
  }, [since, go, showPanel])

  /* The tour: four steps, once, on the first visit; the Guide can start it again (ww-tour). It starts by itself only on World. A
     first visit through a link to any other page keeps that page and offers the tour in a card (proposal 25). When the tour ends or
     is skipped, the page it started from comes back. */
  const firstVisit = useState(() => {
    try {
      return !(localStorage.getItem('ww-toured') || localStorage.getItem('ww-hinted'))
    } catch {
      return false
    }
  })[0]
  const [tour, setTour] = useState<number | null>(() => (firstVisit && route.v === 'brief' ? 0 : null))
  const [offer, setOffer] = useState(() => firstVisit && route.v !== 'brief' && route.v !== 'wall')
  const tourFrom = useRef<Route | null>(firstVisit && route.v === 'brief' ? route : null)
  const routeNow = useRef(route)
  routeNow.current = route
  const startTour = useCallback(() => {
    tourFrom.current = routeNow.current
    setOffer(false)
    setTour(0)
  }, [])
  useEffect(() => {
    addEventListener('ww-tour', startTour)
    return () => removeEventListener('ww-tour', startTour)
  }, [startTour])
  const endTour = useCallback(() => {
    try {
      localStorage.setItem('ww-toured', '1')
    } catch {
      /* private mode */
    }
    setTour(null)
    setOffer(false)
    const from = tourFrom.current
    tourFrom.current = null
    if (from && JSON.stringify(from) !== JSON.stringify(routeNow.current)) go(from)
  }, [go])
  const notNow = useCallback(() => {
    try {
      localStorage.setItem('ww-hinted', '1')
    } catch {
      /* private mode */
    }
    setOffer(false)
  }, [])

  /* Back and Forward find the page scrolled as it was left; the effect that starts a new page at its top reads it */
  const topNow = useRef(0)
  const deep = useRef(depth())
  deep.current = depth()
  useEffect(() => {
    const f = () => {
      const was = atNow.current,
        place = closing.current
      let r = fromLocation()
      closing.current = null
      if (place && pathFor(r) !== pathFor(place)) {
        history.replaceState(history.state, '', routeHref(place))
        r = place
      }
      way.current = r.v === was.v ? 0 : was.v === 'signal' || depth() < deep.current ? -1 : 1
      topNow.current = keyOf(r) === keyOf(was) ? 0 : Number(history.state?.top) || 0
      restoreScroll(topNow.current)
      restoreFocus(history.state?.focus)
      setAt(r)
    }
    addEventListener('popstate', f)
    addEventListener('hashchange', f)
    return () => {
      removeEventListener('popstate', f)
      removeEventListener('hashchange', f)
    }
  }, [fromLocation])
  /* a place's page that finds there is no such place: the plain Not found page, at the address as typed */
  useEffect(() => {
    const f = (e: Event) => {
      const x = (e as CustomEvent<Gone>).detail
      gone.current.add(`${x.kind}/${x.id}`)
      setAt({ v: 'notfound', ...x })
    }
    addEventListener('ww-missing', f)
    return () => removeEventListener('ww-missing', f)
  }, [])
  /* the keys, the same on every page: ↑ ↓ rows or theatres, ← → days or pages (each pane's own), ? the Guide, ⌘K search, Esc back */
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      /* / and ? are single keys: they answer only while the setting is on (WCAG 2.1.4); Ctrl or ⌘ K always does */
      const single = prefs.keys !== 'off'
      if (
        (e.key === 'k' && (e.metaKey || e.ctrlKey)) ||
        (single && e.key === '/' && !(e.target as HTMLElement).closest('input,textarea,select'))
      ) {
        e.preventDefault()
        setCmd(c => !c)
      } else if (
        single &&
        e.key === '?' &&
        !cmd &&
        !e.metaKey &&
        !e.ctrlKey &&
        !(e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')
      ) {
        e.preventDefault()
        go({ v: 'glossary' })
      } else if (
        single &&
        wide &&
        !full &&
        mapOf(route) &&
        route.v !== 'wall' &&
        ['[', ']', '\\'].includes(e.key) &&
        !cmd &&
        !e.metaKey &&
        !e.ctrlKey &&
        !(e.target as HTMLElement).closest('input,textarea,select,[contenteditable]') &&
        !document.querySelector('[aria-modal="true"]')
      ) {
        e.preventDefault()
        if (e.key === '\\') onlyMap()
        else pressPanel(e.key === '[' ? 'list' : 'detail')
      }
      if (e.key === 'Escape' && cmd) {
        e.preventDefault()
        setCmd(false)
        early.current = ''
        return
      } // the search closes first
      if (
        cmd &&
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !(e.target as HTMLElement).closest('input,textarea')
      ) {
        const field = document.querySelector<HTMLInputElement>('[cmdk-input]')
        if (field) {
          field.focus()
          return
        } // the field is there but not focused yet: the key goes on to it
        early.current += e.key
        e.preventDefault()
        return
      }
      /* a page that used the Escape first (a drawer, a filter, an explainer) prevents it; an open dialog keeps it */
      if (e.key !== 'Escape' || e.defaultPrevented || cmd || document.querySelector('[aria-modal="true"]')) return
      if (full) {
        toggleFull()
        return
      }
      if (day && !held && replays(route)) {
        setDay(null)
        return
      } // a replay goes back to now first
      if (newOnly) {
        setNewOnly(false)
        return
      }
      /* something open over the page that has no Escape of its own (a card on the map) closes before the page is left */
      if (overlayStack().length) {
        e.preventDefault()
        history.back()
        return
      }
      /* back to the page this one was opened from (from.ts); opened by a link, up one level (routes.tsx): a base to its theatre,
         a signal to Signals, a theatre or page to World. World is where Escape stops. */
      const up = held ? route : spec(route).back(route, { brief, live, places })
      if (up) goBack(() => go(up))
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [cmd, route, held, go, day, newOnly, live, brief, places, prefs.keys, wide, onlyMap, pressPanel, full, toggleFull])
  /* each section with an address has its own browser title, as pages.py writes it: "Iran, Sites · Kestrel" (audit B2) */
  useEffect(() => {
    document.title = document.documentElement.dataset.nf
      ? `Not found · ${NAME}`
      : spec(at).title(at, { brief, live, countries, places, opened })
  }, [at, opened, brief, live, countries, places])

  const toggleTheme = () => set({ theme: theme === 'dark' ? 'light' : 'dark' })
  /* World is the home (brief), the map address and an open theatre or base; Signals, Ground, Record and the Guide are pages */
  const row = spec(route)
  const dossier = held || layoutOf(route) === 'dossier'
  const page = layoutOf(route) === 'page'
  /* the board marks the open theatre, or the theatre of the open base */
  const sel = row.mark(route, { brief, live, places })
  const navActive = (k: string) => section === k
  /* a theatre's tabs slide inside the dossier; changing theatre or page cross-fades here */
  const viewKey = held ? keyOf(at) : row.key(route)
  useEffect(() => {
    if (!wide && scroller.current) scroller.current.scrollTop = topNow.current
    topNow.current = 0
  }, [viewKey, wide])
  const noSignal = (id: string) => setAt({ v: 'notfound', kind: 'signal', id })
  /* a mark that has gone, such as an aircraft that landed, leaves the place it stood on */
  const noMark = () => {
    go(route, true)
    setToast(`That page is no longer here. This is ${route.v === 'brief' ? 'today' : under.name} instead.`)
  }
  const under = { name: oneLine(route, { brief, live, places: allPlaces, day }).name, to: route }
  /* a day chosen on the timeline opens that day in the panel: the theatre's own where one is open or stands under what is open, else
     the world's */
  const chooseDay = (d: string | null) => {
    setDay(d)
    if (d && at.v !== 'theatre' && at.v !== 'brief' && at.v !== 'map')
      go(route.v === 'theatre' ? { v: 'theatre', id: route.id } : { v: 'brief' })
  }
  const content = (
    <Boundary what={route.v === 'brief' || route.v === 'map' ? 'this view' : 'this page'}>
      <Suspense fallback={<Shape kind="page" />}>
        {held && at.v === 'signal' ? (
          <SignalPage
            key={at.id}
            id={at.id}
            brief={brief}
            under={under}
            go={go}
            onName={name => setNamed([at.id, name])}
            onMissing={noSignal}
            phone={!wide}
          />
        ) : at.v === 'mark' ? (
          <MarkPage
            key={at.id}
            id={at.id}
            brief={brief}
            under={under}
            go={go}
            onName={name => setNamed([at.id, name])}
            onMissing={noMark}
            phone={!wide}
          />
        ) : at.v === 'list' ? (
          <ListPage key={keyOf(at)} at={at} brief={brief} live={live} under={under} go={go} phone={!wide} />
        ) : (
          row.view(route, { brief, live, countries, go, phone: !wide, open: signal ?? undefined })
        )}
      </Suspense>
    </Boundary>
  )
  const view = (
    <AnimatePresence mode="popLayout" initial={false}>
      <m.div
        key={viewKey}
        className={wide ? 'h-full min-h-0' : ''}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: T.arrive, ease: EASE } }}
        exit={{ opacity: 0, transition: { duration: T.leave, ease: EASE_EXIT } }}
      >
        {content}
      </m.div>
    </AnimatePresence>
  )
  /* the tour shows the page as a first visit has it, so that each step has its part on the screen */
  const lay = P.layout(tour != null ? { saved: P.NEW, one: tour === 2 ? 'detail' : 'list', before: null } : panels, {
    ...asked,
    bare: alone,
  })
  /* the phone: the height between the top of the screen and the bar at its foot, and how high the sheet over the globe stands. The map's
     own address is World with the sheet at its lowest, and pulling it up leads there. */
  const stage = winH - P.NAV,
    sheet = tour != null ? 'middle' : alone ? 'low' : rest
  const settled = (r: P.Rest) => {
    setRest(r)
    if (alone && r !== 'low') go({ v: 'brief' })
  }
  const below = P.underSheet(sheet, winW, stage, full, peek)
  const fullOf = useMemo(
    () => (isPlace(route) && !held && !land ? { on: full, toggle: toggleFull } : null),
    [route, held, land, full, toggleFull],
  )
  const map = () =>
    !canMap() ? (
      <NoMap go={go} />
    ) : !mapOn ? (
      <MapHold />
    ) : (
      <Boundary what="the map" at={wide ? 'm-5' : 'mx-3 mt-17'}>
        {route.v === 'map' && <h1 className="sr-only">Map of the world</h1>}
        <Suspense fallback={<MapHold />}>
          <MapView
            brief={brief}
            live={live}
            lane={laneNow}
            route={route}
            onPick={go}
            theme={theme}
            open={at.v === 'mark' || at.v === 'list' ? at : undefined}
            flat={prefs.map === 'flat'}
            onFlat={f => set({ map: f ? 'flat' : 'globe' })}
            shade={prefs.shade}
            onShade={shade => set({ shade })}
            labels={prefs.labels}
            wide={wide}
            free={wide ? lay.free : land ? NOTHING : below}
            room={wide ? lay : undefined}
            under={full ? (wide ? lay.free : below).top : undefined}
            legend={land || sheet === 'low'}
            only={wide ? { on: !lay.open.list && !lay.open.detail && !lay.open.time, toggle: onlyMap } : undefined}
            layers={layers}
            onLayers={changeLayers}
          />
        </Suspense>
      </Boundary>
    )
  /* each part of World has its own boundary: one that fails to draw leaves the others working */
  const dispatch = (
    <Boundary what="the dispatch" at="m-4">
      <Dispatch brief={brief} heading={!dossier && !page} go={go} compact={!wide} handle={!wide && !land} />
    </Boundary>
  )
  /* on a laptop the list stays when a place is open: a theatre picked from it opens on the tab the open one is on, so one tab can be
     read down the list */
  const pick = (r: Route, replace?: boolean) =>
    go(r.v === 'theatre' && !r.tab && route.v === 'theatre' && route.tab ? { ...r, tab: route.tab } : r, replace)
  /* the page before and after the open one, in its list's order (steps.ts). A step adds nothing to Back, however many are looked
     through. */
  const siteTheatre =
    route.v === 'site'
      ? (live?.bases.find(b => b.id === route.id)?.theatres[0] ??
        allPlaces?.places.find(p => p.k === 's' && p.id === route.id)?.in?.[0])
      : undefined
  const peers = useMemo(() => sitePeers(live, siteTheatre).map(b => b.id), [live, siteTheatre])
  /* every mark of the open one's kind */
  const kindOpen = wide && at.v === 'mark' ? kindOfMark(at.id) : null
  const reports = useShips(kindOpen === 'ship').data?.reports,
    alerts = useAlerts(kindOpen === 'alert').data?.alerts
  const marks = useMemo(
    () =>
      kindOpen
        ? inOrder(kindOpen, marksOf(kindOpen, { live, ships: reports, alerts, lane: laneNow }) ?? []).map(m => m.id)
        : [],
    [kindOpen, live, reports, alerts, laneNow],
  )
  const around =
    wide && dossier
      ? stepsOf(held ? at : route, {
          side,
          theatres: (order === 'status' ? ranked : byRegion(brief, ranked).flatMap(r => r.rows)).map(t => t.id),
          by,
          find,
          places: allPlaces?.places ?? [],
          sites: peers,
          walk,
          marks,
        })
      : null
  const stepTo = (k: number) => {
    const to = around?.list[around.at + k]
    return to ? () => pick(to, true) : null
  }
  const steps: Step | null = around && { what: around.what, prev: stepTo(-1), next: stepTo(1) }
  useStepKeys(steps, wide && !cmd)
  const today = (
    <Boundary what="Today" at="m-4">
      <Today
        brief={brief}
        live={live}
        day={day}
        setDay={setDay}
        kind={kind}
        setKind={setKind}
        go={go}
        since={day ? null : since}
        dismiss={dismiss}
        newOnly={newOnly}
        setNewOnly={setNewOnly}
        flow={!wide}
        timeline={wide ? undefined : <Timeline brief={brief} day={day} setDay={setDay} inline />}
      />
    </Boundary>
  )
  const lists = (
    <Boundary what="World's lists" at="m-4">
      <WorldTabs
        brief={brief}
        value={!wide && onToday ? 'today' : side}
        onChange={(v: Front) => {
          setOnToday(v === 'today')
          if (v !== 'today') setSide(v)
        }}
        order={order}
        setOrder={setOrder}
        counts={wide && lay.list >= 392}
        phone={!wide}
      />
      {!wide && onToday ? (
        today
      ) : (
        <Board
          brief={brief}
          sel={sel}
          open={wide ? route : undefined}
          go={wide ? pick : go}
          list={side}
          setList={setSide}
          order={order}
          by={by}
          setBy={setBy}
          find={find}
          setFind={setFind}
          flow={!wide}
          keys={wide && !dossier && !page && !alone}
        />
      )}
    </Boundary>
  )
  const drawer = (width: string) => (
    <Boundary what="the signal" float>
      <Suspense fallback={null}>
        <SignalDrawer
          id={held ? null : signal}
          brief={brief}
          go={go}
          onClose={closeSignal}
          onName={name => signal && setNamed([signal, name])}
          onMissing={noSignal}
          width={width}
          phone={!wide}
        />
      </Suspense>
    </Boundary>
  )
  const overlays = (
    <>
      {!wide && drawer('100%')}
      {cmdSeen && (
        <Boundary what="the search" float>
          <Suspense fallback={null}>
            <CommandMenu
              open={cmd}
              setOpen={setCmd}
              early={early}
              go={go}
              toggleTheme={toggleTheme}
              openSettings={() => setSettings(true)}
              copyLink={copyLink}
              brief={brief}
              live={live}
            />
          </Suspense>
        </Boundary>
      )}
      <Boundary what="the settings" float>
        <SettingsSheet open={settings} onClose={() => setSettings(false)} go={go} />
      </Boundary>
      <Boundary what="the follow prompt" quiet>
        <FollowPrompt
          names={Object.fromEntries([...brief.theatres, ...(brief.newer ?? [])].map(t => [t.id, t.name]))}
        />
      </Boundary>
      {tour != null && (
        <Tour
          step={tour}
          setStep={setTour}
          end={endTour}
          go={go}
          phone={!wide}
          land={land}
          show={list => {
            setOnToday(!list)
            setSide('theatres')
          }}
        />
      )}
      {!online && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-top flex h-7 items-center justify-center gap-2 bg-s3 px-3 text-2xs text-fg shadow-[var(--shadow)]"
        >
          <i className="h-1.5 w-1.5 rounded-full bg-z2" aria-hidden />
          Offline. Showing the run of {brief.generated.slice(11, 16)} UTC
        </div>
      )}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[84px] z-overlay flex justify-center px-4 min-[900px]:bottom-6"
      >
        <AnimatePresence>
          {toast && (
            <m.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: T.leave, ease: EASE }}
              className="pointer-events-auto max-w-[min(560px,100%)] break-words rounded-r2 border border-line2 bg-s2 px-4 py-2 text-xs text-fg shadow-[var(--shadow)]"
            >
              {toast}
            </m.p>
          )}
        </AnimatePresence>
      </div>
    </>
  )

  /* replaying a day: what replays and what does not, and the way back (the timeline has the same button) */
  const replaying = !!day && replays(route)
  const back = (
    <button
      onClick={() => setDay(null)}
      className="tap min-h-8 shrink-0 rounded-r2 border border-edge bg-s2 px-3 text-2xs font-medium hover:border-fg3"
    >
      Today
    </button>
  )
  /* wide: the replay line lives in the top bar (52 px, always there), so picking a day moves nothing below it (stability rule) */
  const replayBar = replaying && <ReplayNote day={day!} />
  const mc = prefs.motion === 'reduced' ? 'always' : 'user'

  if (route.v === 'wall')
    return (
      <MotionConfig reducedMotion={mc}>
        <div className="h-full bg-bg">
          <Boundary what="the wall">
            <Suspense
              fallback={
                <div className="grid h-full place-items-center text-fg3">
                  <Mark size={40} />
                </div>
              }
            >
              <Wall brief={brief} live={live} go={go} />
            </Suspense>
          </Boundary>
        </div>
        {overlays}
      </MotionConfig>
    )

  /* ---------------------------------------------------------------- phone */
  /* The globe fills the screen between the bar at the top and the one at the foot, and one sheet lies over it with the list or the open
     page (components/sheet.tsx). Signals, Places and the other pages are one column that scrolls down, never sideways. */
  if (!wide) {
    const header = (fixed: boolean) => (
      <header
        className={`${fixed ? 'absolute inset-x-0 top-0' : 'sticky top-0'} z-chrome flex h-14 items-center gap-3 px-3 transition-colors duration-hover`}
        style={{
          background: fixed
            ? 'linear-gradient(var(--bg), color-mix(in oklab, var(--bg) 0%, transparent))'
            : 'var(--bg)',
        }}
      >
        <button onClick={() => go({ v: 'brief' })} aria-label={`${NAME}, back to World`} className="tap">
          <Wordmark size={16} compact tight={offer && tour == null} />
        </button>
        <div className="flex-1" />
        {offer && tour == null && <TourOffer start={startTour} later={notNow} phone />}
        <Boundary what="data health" float>
          <HealthReadout brief={brief} go={go} phone />
        </Boundary>
        <NotificationBell brief={brief} live={live} go={go} phone all={openChanges} needLive={loadLive} />
        <button onClick={() => setCmd(true)} aria-label="Search" className={ROUND}>
          <Search size={16} />
        </button>
        <button onClick={() => setSettings(true)} aria-label="Settings" className={ROUND}>
          <SlidersHorizontal size={16} />
        </button>
      </header>
    )
    const navBtn = ([k, label, I]: Nav[number]) => (
      <button
        key={k}
        onClick={() => (navActive(k) && route.v === k ? toTop() : go({ v: k } as Route))}
        aria-current={navActive(k) ? 'page' : undefined}
        className={`relative flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-2xs ${navActive(k) ? 'text-fg' : 'text-fg2'}`}
      >
        {navActive(k) && (
          <i className={`ww-fade absolute rounded-full bg-sel ${land ? 'left-0 h-8 w-[2px]' : 'top-0 h-[2px] w-8'}`} />
        )}
        <I size={19} strokeWidth={1.6} />
        {label}
      </button>
    )
    /* what a past day keeps, and the way back from it */
    const past = replaying && (
      <div
        role="status"
        className="z-sticky flex h-10 shrink-0 items-center gap-3 border-b border-line bg-s2 px-4 text-xs text-fg"
      >
        <b className="min-w-0 flex-1 truncate font-medium">{replayHead(day!)}</b>
        {back}
      </div>
    )
    /* World's own page: the sentence, and under it the lists or Today */
    const front = (
      <>
        {dispatch}
        {lists}
      </>
    )
    /* where the things that stay at the top of a scroll stand: under the bar of the open page, or under the row of World's tabs */
    const pin = `${dossier ? P.PAGE_BAR_PHONE : 44}px`

    /* a phone on its side: a 64 px rail, the map in a column with the header over it, the page scrolling beside it (proposal 31) */
    if (land) {
      const mapCol = route.v === 'map' || (mapOf(route) && canMap())
      const beside = dossier || page ? view : front
      return (
        <MotionConfig reducedMotion={mc}>
          <ReplayProvider brief={brief} day={replaying ? day : null}>
            <div
              className="grid h-full overflow-hidden bg-bg text-fg"
              style={{
                gridTemplateColumns:
                  route.v === 'map'
                    ? '64px minmax(0,1fr)'
                    : mapCol
                      ? '64px minmax(300px,42%) minmax(0,1fr)'
                      : '64px minmax(0,1fr)',
              }}
            >
              <nav
                aria-label="Pages"
                className="z-chrome flex flex-col border-r border-line bg-bg py-1"
                style={{ paddingLeft: 'env(safe-area-inset-left,0px)' }}
              >
                {NAV.map(navBtn)}
              </nav>
              {mapCol && (
                <div
                  role={route.v === 'map' ? 'main' : 'region'}
                  aria-label="Map"
                  data-tour="globe"
                  className="relative min-h-0 border-r border-line"
                >
                  {map()}
                  {header(true)}
                  {route.v !== 'map' && (
                    <button
                      onClick={() => go({ v: 'map' })}
                      className="absolute bottom-14 left-3 z-sticky flex h-9 items-center gap-2 rounded-full border border-edge bg-[color-mix(in_oklab,var(--s1)_92%,transparent)] px-3 text-2xs font-medium text-fg2"
                    >
                      <MapIcon size={13} aria-hidden />
                      Full map
                    </button>
                  )}
                </div>
              )}
              {route.v !== 'map' && (
                <div
                  ref={scroller}
                  data-phone-scroll
                  data-tour="sheet"
                  className="@container min-h-0 overflow-y-auto overflow-x-hidden bg-s1"
                  style={{ ['--ph' as string]: page ? '56px' : pin }}
                >
                  {page && header(false)}
                  <main>
                    {past}
                    {beside}
                  </main>
                </div>
              )}
              {overlays}
            </div>
          </ReplayProvider>
        </MotionConfig>
      )
    }
    return (
      <MotionConfig reducedMotion={mc}>
        <ReplayProvider brief={brief} day={replaying ? day : null}>
          <div className="relative h-full overflow-clip bg-bg text-fg">
            {/* the globe stays under a page, hidden, so it is built once and keeps its place */}
            <div
              inert={page}
              className={`absolute inset-x-0 top-0 ${page ? 'invisible' : ''}`}
              style={{ height: stage }}
            >
              <section
                aria-label="Map"
                inert={full}
                className={`absolute inset-0 isolate ${full ? '[&_.maplibregl-ctrl]:hidden' : ''}`}
                style={{ ['--free-bottom' as string]: `${below.bottom}px` }}
              >
                {map()}
              </section>
              {/* what the tour points at: the part of the globe that is in view */}
              {tour != null && (
                <i
                  aria-hidden
                  data-tour="globe"
                  className="pointer-events-none absolute inset-x-0"
                  style={{ top: below.top, bottom: below.bottom }}
                />
              )}
              {!page && (
                <>
                  {header(true)}
                  <main>
                    <Sheet at={sheet} onRest={settled} h={stage} peek={peek} onPeek={setPeek} full={full}>
                      {past}
                      <div
                        ref={scroller}
                        data-phone-scroll
                        className="@container min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
                        style={{ ['--ph' as string]: pin, ['--hero' as string]: `${P.heroOf(stage, true)}px` }}
                      >
                        <PanelFull.Provider value={fullOf}>{dossier ? view : front}</PanelFull.Provider>
                      </div>
                    </Sheet>
                  </main>
                </>
              )}
            </div>
            {page && (
              <div
                ref={scroller}
                data-phone-scroll
                className="@container absolute inset-x-0 bottom-16 top-0 overflow-y-auto overflow-x-hidden"
                style={{ ['--ph' as string]: '56px' }}
              >
                {header(false)}
                <main className="block min-h-[calc(100%-56px)] border-t border-line bg-s1">{view}</main>
              </div>
            )}
            <nav
              aria-label="Pages"
              className="absolute inset-x-0 bottom-0 z-chrome flex h-16 border-t border-line bg-bg px-2"
              style={{ paddingBottom: 'env(safe-area-inset-bottom,0px)' }}
            >
              {NAV.slice(0, 4).map(navBtn)}
              <button
                onClick={() => setMore(true)}
                aria-haspopup="dialog"
                aria-expanded={more}
                aria-current={navActive('record') || navActive('glossary') ? 'page' : undefined}
                className={`relative flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-2xs ${navActive('record') || navActive('glossary') ? 'text-fg' : 'text-fg2'}`}
              >
                {(navActive('record') || navActive('glossary')) && (
                  <i className="ww-fade absolute top-0 h-[2px] w-8 rounded-full bg-sel" />
                )}
                <Ellipsis size={19} strokeWidth={1.6} />
                More
              </button>
            </nav>
            <MoreSheet
              open={more}
              close={() => setMore(false)}
              items={[
                ...NAV.slice(4).map(
                  ([k, label, I]) =>
                    [
                      label,
                      <I key={k} size={17} strokeWidth={1.6} />,
                      () => go({ v: k } as Route),
                      navActive(k),
                    ] as const,
                ),
                [
                  'Settings',
                  <SlidersHorizontal key="s" size={17} strokeWidth={1.6} />,
                  () => setSettings(true),
                  false,
                ] as const,
              ]}
            />
            {overlays}
          </div>
        </ReplayProvider>
      </MotionConfig>
    )
  }

  /* ---------------------------------------------------------------- wide */
  /* The globe fills everything right of the rail and under the top bar. The list, the timeline and the details float over it, 12 px from
     the edges and from each other, and each closes to a bar in its corner (app/panels.ts). Panels slide and a width never eases, so no
     line of text reflows on the way. Nothing here scrolls as a page; lists scroll inside their own panel. */
  const { free, open: shown } = lay
  const icon =
    'grid h-8 w-8 shrink-0 place-items-center rounded-r2 text-fg2 transition-colors duration-hover hover:bg-s2 hover:text-fg'
  const up = held ? route : spec(route).back(route, { brief, live, places: allPlaces })
  return (
    <MotionConfig reducedMotion={mc}>
      <ReplayProvider brief={brief} day={replaying ? day : null}>
        <div
          className="ww-wide grid h-full overflow-hidden bg-bg text-fg"
          style={{ gridTemplateColumns: `${lay.rail}px minmax(0,1fr)` }}
        >
          <nav aria-label="Pages" className="z-sticky flex flex-col items-center gap-1 border-r border-line bg-bg py-3">
            <button
              onClick={() => go({ v: 'brief' })}
              aria-label={`${NAME}, back to World`}
              className="mb-2 grid h-9 w-10 place-items-center rounded-r2 text-fg"
            >
              <Mark size={24} />
            </button>
            {NAV.map(([k, label, I]) => (
              <RailButton key={k} label={label} on={navActive(k)} onClick={() => go({ v: k } as Route)}>
                <I size={19} strokeWidth={1.6} />
              </RailButton>
            ))}
            <div className="flex-1" />
            <RailButton
              label={theme === 'dark' ? 'Light' : 'Dark'}
              hint={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <Sun size={17} strokeWidth={1.6} /> : <Moon size={17} strokeWidth={1.6} />}
            </RailButton>
            <RailButton label="Settings" onClick={() => setSettings(true)}>
              <SlidersHorizontal size={17} strokeWidth={1.6} />
            </RailButton>
          </nav>
          <div className="grid min-h-0 min-w-0 grid-rows-[52px_minmax(0,1fr)]">
            <header className="flex min-w-0 items-center gap-3 border-b border-line px-4">
              <Wordmark mark={false} />
              {/* the rule stands only beside a status: with none it led nowhere */}
              <p
                className="min-w-0 flex-1 truncate text-xs leading-tight text-fg2 [&:not(:empty)]:border-l [&:not(:empty)]:border-line2 [&:not(:empty)]:pl-3"
                title={replaying ? replayWords(day!) : undefined}
              >
                <Boundary what="the status line" quiet>
                  <Status brief={brief} />
                </Boundary>
              </p>
              {replayBar}
              <button
                onClick={() => setCmd(true)}
                aria-keyshortcuts="Control+K Meta+K /"
                className="flex h-8 w-[min(300px,26vw)] shrink-0 items-center gap-2 rounded-r2 border border-edge bg-s1 px-3 text-xs text-fg2 transition-colors duration-hover hover:border-fg3"
              >
                <Search size={14} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-left">Search theatres, places, signals</span>
                <kbd className="rounded-r1 border border-line2 px-1 py-0.5 font-mono text-2xs leading-none">⌘K</kbd>
              </button>
              {offer && tour == null && <TourOffer start={startTour} later={notNow} phone={false} />}
              <button onClick={copyLink} aria-label="Copy link" title="Copy link to this page" className={icon}>
                <Link2 size={15} />
              </button>
              <NotificationBell brief={brief} live={live} go={go} all={openChanges} needLive={loadLive} />
              <Boundary what="data health" float>
                <HealthReadout brief={brief} go={go} />
              </Boundary>
            </header>
            <div className="relative min-h-0 min-w-0">
              {/* World stays mounted under a page, hidden, so the map is built once and keeps its place */}
              <div
                inert={page}
                aria-hidden={page || undefined}
                className={`absolute inset-0 isolate ${page ? 'invisible' : ''}`}
                style={{
                  ['--free-left' as string]: `${free.left}px`,
                  ['--free-right' as string]: `${free.right}px`,
                  ['--free-bottom' as string]: `${free.bottom}px`,
                  ['--hero' as string]: `${P.heroOf(winH - P.TOP, false)}px`,
                }}
              >
                <section
                  aria-label="Map"
                  inert={full}
                  className={`absolute inset-0 isolate overflow-hidden ${full ? '[&_.maplibregl-ctrl]:hidden' : ''}`}
                >
                  {map()}
                </section>
                {/* what the tour points at: the globe's own part of the window */}
                {tour != null && (
                  <i
                    aria-hidden
                    data-tour="globe"
                    className="pointer-events-none absolute"
                    style={{
                      left: free.left + P.GAP,
                      right: free.right + P.GAP,
                      top: P.GAP,
                      bottom: free.bottom + P.GAP,
                    }}
                  />
                )}
                <nav aria-label="Theatres">
                  <SidePanel side="list" open={shown.list} width={lay.list} hide={() => pressPanel('list')}>
                    {dispatch}
                    <div className="flex min-h-0 flex-1 flex-col">{lists}</div>
                  </SidePanel>
                  {!shown.list && !full && <ListBar line={countsLine(ranked)} show={() => pressPanel('list')} />}
                </nav>
                <section
                  aria-label="The last 30 days"
                  data-panel="time"
                  inert={full}
                  className={`absolute bottom-3 z-sticky rounded-r3 ${full ? 'invisible' : ''} ${LOOK}`}
                  style={{ left: free.left + P.GAP, right: free.right + P.GAP, height: lay.time }}
                >
                  <Boundary what="the 30-day timeline" at="p-3">
                    <Timeline
                      brief={brief}
                      day={day}
                      setDay={chooseDay}
                      th={route.v === 'theatre' ? route.id : null}
                      fold={{ open: shown.time, toggle: () => pressPanel('time'), days: lay.timeDays }}
                    />
                  </Boundary>
                </section>
                {/* what is open is the page's main part, also while its panel is closed to a bar */}
                <main>
                  <SidePanel
                    side="detail"
                    open={shown.detail}
                    width={lay.detail}
                    hide={() => pressPanel('detail')}
                    full={full}
                  >
                    <PanelFull.Provider value={fullOf}>
                      <PanelStep.Provider value={steps}>
                        <AnimatePresence mode="popLayout" initial={false} custom={way.current}>
                          <m.div
                            key={dossier ? viewKey : 'today'}
                            className="h-full min-h-0 w-full"
                            custom={way.current}
                            variants={PAGE_IN}
                            initial="from"
                            animate="here"
                            exit="to"
                          >
                            {!dossier ? (
                              today
                            ) : route.v === 'theatre' && !held ? (
                              content
                            ) : (
                              <ReplayProvider brief={brief} day={null}>
                                {content}
                              </ReplayProvider>
                            )}
                          </m.div>
                        </AnimatePresence>
                      </PanelStep.Provider>
                    </PanelFull.Provider>
                  </SidePanel>
                  {!shown.detail && (
                    <DetailBar
                      at={
                        held
                          ? {
                              name:
                                at.v === 'list' ? LIST_TITLE[at.list] : (opened ?? (signal ? 'Signal' : 'On the map')),
                              line: under.name,
                            }
                          : oneLine(route, {
                              brief,
                              live,
                              places: allPlaces,
                              day: replaying ? day : null,
                              sounding: sounding(lane),
                            })
                      }
                      width={P.barOf(winW)}
                      show={() => pressPanel('detail')}
                      back={dossier && up ? () => goBack(() => go(up)) : undefined}
                      step={steps ?? undefined}
                    />
                  )}
                </main>
              </div>
              {page && (
                <main className="absolute inset-0 z-raised overflow-hidden bg-bg short:overflow-y-auto">{view}</main>
              )}
              {/* over a page that is not World, a signal's drawer stands over the right side */}
              {drawer('min(540px, 42vw)')}
            </div>
          </div>
          {overlays}
        </div>
      </ReplayProvider>
    </MotionConfig>
  )
}

/* the replay line in the wide top bar: what replays and what stays live, one press away (the timeline under the map has the way
   back to today). It takes the place of a banner row that pushed every pane down 41 px when a day was picked (click-through
   audit). */
function ReplayNote({ day }: { day: string }) {
  const pop = usePopover()
  return (
    <span ref={pop.box} className="relative flex shrink-0 items-center gap-2">
      <span role="status" className="sr-only">
        {replayWords(day)}
      </span>
      <button
        ref={pop.btn}
        type="button"
        onClick={pop.toggle}
        aria-expanded={pop.open}
        className="tap h-8 rounded-r2 px-2 text-2xs text-fg2 underline decoration-dotted underline-offset-[3px] hover:text-fg"
      >
        What replays
      </button>
      <Popover open={pop.open} label="What replays" dismiss={pop} side="right" width={320}>
        <p className="px-4 py-3 text-xs leading-normal text-fg2">
          <b className="font-medium text-fg">{replayHead(day)}.</b> {replayLive}
        </p>
      </Popover>
    </span>
  )
}

/* the tour, offered on a first visit that did not start on World: docked in the header (audit U8), so it covers nothing on the
   page; it goes once taken or put off (proposal 25) */
function TourOffer({ start, later, phone }: { start: () => void; later: () => void; phone: boolean }) {
  return (
    <span
      role="group"
      aria-label={`A tour of ${NAME}`}
      className="flex shrink-0 items-center rounded-full border border-edge bg-s2 text-2xs"
    >
      <button
        onClick={start}
        className={`tap h-8 rounded-l-full pl-3 pr-2 font-medium text-fg ${phone ? '' : 'hover:bg-s3'}`}
      >
        {phone ? 'Tour' : 'New here? Take the tour'}
      </button>
      <button
        onClick={later}
        aria-label="Not now: hide the tour offer"
        className="tap grid h-8 w-8 place-items-center rounded-r-full text-fg2 hover:bg-s3 hover:text-fg"
      >
        <X size={13} aria-hidden />
      </button>
    </span>
  )
}
const ROUND =
  "relative grid h-9 w-9 shrink-0 place-items-center rounded-full after:absolute after:-inset-[5px] after:content-[''] border border-edge bg-[color-mix(in_oklab,var(--s1)_92%,transparent)] text-fg2"

/* A rail entry: icon over a short label, so nothing on the rail has to be guessed. The box never changes size; only colour moves. */
function RailButton({
  label,
  hint,
  on,
  onClick,
  children,
}: {
  label: string
  hint?: string
  on?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-label={hint ?? label}
      title={hint}
      aria-current={on ? 'page' : undefined}
      className={`relative flex h-[50px] w-[60px] flex-col max-[1100px]:w-14 items-center justify-center gap-1 rounded-r2 transition-colors duration-hover ${on ? 'bg-s3 text-fg' : 'text-fg2 hover:bg-s2 hover:text-fg'}`}
    >
      {on && <i className="ww-fade absolute -left-1.5 bottom-3 top-3 w-[2px] rounded-r1 bg-sel" />}
      <span className="grid h-5 place-items-center" aria-hidden>
        {children}
      </span>
      <span className="text-2xs font-medium leading-none" aria-hidden>
        {label}
      </span>
    </button>
  )
}

/* ---------------------------------------------------------------- the tour */
/* Four steps on the first visit: the list, the globe, the right panel, and closing the panels. On a phone the last two are its sheet and
   Today. Skip at any step; the Guide can play it again. */
type TourStep = { at: string; title: string; says: string; list?: false }
const TOUR: TourStep[] = [
  {
    at: '[data-panel="list"]',
    title: 'The list',
    says: 'Every theatre, from the one where attacks have jumped the most to the steadiest. A row gives 18 months of attacks, the last four weeks against the usual, and the chance of a jump in the next four. Countries is the tab beside it.',
  },
  {
    at: '[data-tour="globe"]',
    title: 'The globe',
    says: 'Its colour is the early warning. The bar over it changes the colour and adds sites, ships and aircraft. Press a country or a mark to open it, or a day in the last 30 to see how it was.',
  },
  {
    at: '[data-panel="detail"]',
    title: 'The right panel',
    says: 'Whatever you open, from a theatre to one ship report, opens here. The arrow at its top leads back to where you were. With nothing open, it shows today and what changed.',
  },
  {
    at: '[data-hide="list"]',
    title: 'Closing a panel',
    says: 'Each panel has a button like this one. A closed panel leaves a small bar that opens it again. The keys [ and ] do the same, and \\ leaves only the map.',
  },
]
const HANDLE = '[data-handle]'
const TOUR_PHONE: TourStep[] = [
  {
    at: '[data-tour="sheet"]',
    title: 'The list',
    says: 'Every theatre, from the one where attacks have jumped the most to the steadiest. A row gives 18 months of attacks and the chance of a jump in the next four weeks. Countries is the tab beside it.',
  },
  {
    at: '[data-tour="globe"]',
    title: 'The globe',
    says: 'Its colour is the early warning. The round button on it changes the colour and adds sites, ships and aircraft. Press a country or a mark to open it.',
  },
  {
    at: HANDLE,
    title: 'The sheet',
    says: 'Pull it up to read and down to see the globe. Whatever you open takes the place of the list, and the arrow at its top brings the list back.',
  },
  {
    at: '[data-tour="sheet"]',
    title: 'Today',
    says: 'Four counts, the last 30 days and what changed. Press a day to see how it was.',
    list: false,
  },
]
function Tour({
  step,
  setStep,
  end,
  go,
  phone,
  land,
  show,
}: {
  step: number
  setStep: (n: number) => void
  end: () => void
  go: (r: Route) => void
  phone: boolean
  land: boolean
  /* a phone's sheet: the list, or Today */
  show: (list: boolean) => void
}) {
  /* a phone on its side has its list beside the globe, and no sheet to pull */
  const steps = !phone ? TOUR : TOUR_PHONE.filter(s => !land || s.at !== HANDLE),
    s = steps[step]
  useEffect(() => {
    go({ v: 'brief' })
    show(s?.list ?? true)
  }, [step])
  if (!s) return null
  return (
    <CoachMark
      target={s.at}
      step={step + 1}
      of={steps.length}
      title={s.title}
      body={s.says}
      onBack={step ? () => setStep(step - 1) : undefined}
      onNext={() => (step === steps.length - 1 ? end() : setStep(step + 1))}
      onClose={end}
      last={step === steps.length - 1}
    />
  )
}

/* the phone's More sheet: a short list over the bottom bar; a choice, Escape, Back or a press outside closes it */
function MoreSheet({
  open,
  close,
  items,
}: {
  open: boolean
  close: () => void
  items: (readonly [string, React.ReactNode, () => void, boolean])[]
}) {
  const box = useRef<HTMLDivElement>(null)
  useDialogFocus(open, box)
  useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('button')?.focus())
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [open])
  return (
    <AnimatePresence>
      {open && (
        <m.div
          className="fixed inset-0 z-overlay bg-black/50"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: T.hover }}
          onClick={close}
        >
          <m.div
            ref={box}
            role="dialog"
            aria-modal="true"
            aria-label="More pages"
            data-more
            initial={{ y: 12 }}
            animate={{ y: 0 }}
            exit={{ y: 12 }}
            transition={{ duration: T.leave, ease: EASE }}
            onClick={e => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 rounded-t-r3 border-t border-line2 bg-s1 px-2 pt-2 shadow-[var(--shadow)]"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom,0px) + 8px)' }}
          >
            {items.map(([label, icon, on, cur]) => (
              <button
                key={label}
                onClick={() => {
                  close()
                  on()
                }}
                aria-current={cur ? 'page' : undefined}
                className={`flex min-h-11 w-full items-center gap-3 rounded-r2 px-3 text-sm ${cur ? 'bg-s3 text-fg' : 'text-fg2 hover:bg-s2 hover:text-fg'}`}
              >
                {icon}
                {label}
              </button>
            ))}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  )
}
