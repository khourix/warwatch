import { useEffect, useRef, useState, useCallback, lazy, Suspense } from 'react'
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
} from 'lucide-react'
import { usePrefs, SettingsSheet } from './settings'
import { TheatreView } from '../pages/views'
import { BaseView, BaseList } from '../pages/ground'
import { Dispatch, Board, Switcher, Feed, Timeline, Status, TIME_H, type Order, type Kind } from '../pages/watch'
import { NotificationBell } from './bell'
import { HealthReadout } from './health'
import { ReplayProvider, replayWords, replayHead, replayLive } from './replay'
import { Popover, usePopover } from '../components/popover'
import { useNotifier } from './follow'
import { FollowPrompt } from './settings'
import { useSinceLastVisit } from './since'
import { Tabs, Wordmark, Mark, Failed, copyText, Boundary, Shape, MapHold, useOnline, Door } from '../components/ui'
import { NotFound } from '../pages/notfound'
import { CoachMark, EASE, EASE_EXIT, T, useBackCloses, overlayStack, JumpChips } from '../components/pane'
import { loadLayers, saveLayers, parseLayers, layersParam, isDefault, type Layer, type Layers } from '../map/layers'
import { useQueryClient } from '@tanstack/react-query'
import {
  useBrief,
  useLiveMap,
  currentRoute,
  legacyHash,
  hashIsLegacy,
  routeHref,
  parseGen,
  shortDate,
  ROOT,
  type Brief,
  type Route,
} from '../data/data'

/* The board paints from brief.json first; the map library (most of the download) and the pages other than World load after. */
const MapView = lazy(() => import('../map/MapView').then(m => ({ default: m.MapView })))
const SignalsView = lazy(() => import('../pages/signals').then(m => ({ default: m.SignalsView })))
const RecordView = lazy(() => import('../pages/record').then(m => ({ default: m.RecordView })))
const GroundView = lazy(() => import('../pages/groundpage').then(m => ({ default: m.GroundView })))
const GlossaryView = lazy(() => import('../pages/glossarypage').then(m => ({ default: m.GlossaryView })))
const CommandMenu = lazy(() => import('./command'))
const Wall = lazy(() => import('../pages/wall'))

/* 0 phone, 1 wide (900 px: the phone layout gives way to columns), 2 roomy (1180 px, an 11-inch iPad on its side: World's "What
   changed" gets its own column), 3 (1200 px: an open theatre or base also keeps the theatre switcher beside it; under that the
   dossier and the map need the room). Only crossing a breakpoint re-renders; column widths follow the window in CSS. */
/* 4 huge (1800 px, audit V7): the type steps up one size (styles.css), the board widens and the map takes the rest */
const breakpoint = () =>
  innerWidth >= 1800 ? 4 : innerWidth >= 1200 ? 3 : innerWidth >= 1180 ? 2 : innerWidth >= 900 ? 1 : 0
/* a phone on its side (proposal 31): under 500 px tall and wider than tall. It takes the phone's page with a rail and a map column,
   even when it is wider than 900 px (a 932 x 430 phone) */
const sideways = () => innerHeight < 500 && innerWidth > innerHeight && innerWidth < 1100
/* an upright tablet (proposal 30): the phone's bars with two columns of tiles, and a few theatres beside a theatre's map strip */
const tablet = () => innerWidth >= 600 && innerWidth < 900 && !sideways()
const useBreakpoint = () => {
  const [b, setB] = useState(() => [breakpoint(), sideways(), tablet()] as const)
  useEffect(() => {
    const f = () =>
      setB(o => {
        const n = [breakpoint(), sideways(), tablet()] as const
        return n.every((x, i) => x === o[i]) ? o : n
      })
    addEventListener('resize', f)
    return () => removeEventListener('resize', f)
  }, [])
  return b
}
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
  ['signals', 'Signals', Activity],
  ['ground', 'Ground', GroundIcon],
  ['record', 'Record', ClipboardCheck],
  ['glossary', 'Guide', BookOpen],
]

/* The view in the address, so a copied link reopens it: the theatre and its tab are the path; on World (the home, a theatre, a
   base, the map) the picked day is ?d=2026-11-10 and the map layers, when they differ from the usual set, ?l=bases.fires.
   The address changes in place (replaceState), so these never add steps to Back. */
const onWatch = (r: Route) => r.v === 'brief' || r.v === 'map' || r.v === 'theatre' || r.v === 'base'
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
  /* the timeline's own days (watch.tsx Timeline): the 29 before today; today is live */
  const end = parseGen(brief.generated).getTime()
  return Array.from({ length: 29 }, (_, i) => new Date(end - (29 - i) * 864e5).toISOString().slice(0, 10)).includes(d)
    ? d
    : null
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
          <Failed what="the latest WarWatch run" error={brief.error} retry={() => brief.refetch()} className="mt-4" />
        </div>
      </div>
    )
  return <Shell brief={brief.data} />
}

/* map/live.json (about 900 KB) is not needed for the board: it is asked for once the board has painted, or at once on a page that
   draws from it (a base, Ground, the map address). Signals, Record and the Guide never ask for it (audit P1) unless search opens. */
const needsLive = () => {
  const r = currentRoute()
  return r.v === 'base' || r.v === 'ground' || r.v === 'map'
}
/* the views that show the map: World, a theatre, a base, the map address, the wall (audit P1) */
const showsMap = (r: Route) => r.v === 'brief' || r.v === 'map' || r.v === 'theatre' || r.v === 'base' || r.v === 'wall'
type Side = 'theatres' | 'changes' | 'days'
function Shell({ brief }: { brief: Brief }) {
  const [liveOn, setLiveOn] = useState(needsLive)
  const live = useLiveMap(liveOn).data
  const [bp, land, tab] = useBreakpoint(),
    wide = bp >= 1 && !land,
    roomy = bp >= 2 && !land,
    switcher = bp >= 3 && !land,
    huge = bp >= 4 && !land
  /* the phone's one scroller: tapping the open tab goes to the top; a new page starts at the top */
  const scroller = useRef<HTMLDivElement>(null),
    [scrolled, setScrolled] = useState(false)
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
  const fromLocation = useCallback((): Route => {
    const old = hashIsLegacy() ? legacyHash(location.hash) : null
    let r = old || currentRoute()
    const rel = location.pathname.startsWith(new URL(ROOT).pathname)
      ? location.pathname.slice(new URL(ROOT).pathname.length)
      : location.pathname
    const known = (id: string) => brief.theatres.some(t => t.id === id)
    if (!old && /^next(\/|$)/.test(rel))
      r = { v: 'brief' } // the old preview's address
    else if (r.v === 'theatre' && !known(r.id)) {
      if (old) r = { v: 'brief' }
      else return { v: 'notfound', kind: 'theatre', id: r.id }
    } else if (r.v === 'theatre' && r.tab && !THEATRE_TABS.includes(r.tab))
      return { v: 'notfound', kind: 'page', id: '/' + rel }
    else if (r.v === 'signals' && r.th && !known(r.th)) return { v: 'notfound', kind: 'theatre', id: r.th }
    if (r.v === 'wall' && innerWidth < 900) r = { v: 'brief' }
    const sp = new URLSearchParams(location.search)
    if (r.v === 'brief') sp.delete('s')
    if (old || new URL(routeHref(r)).pathname !== location.pathname)
      history.replaceState(
        history.state,
        '',
        new URL(routeHref(r)).pathname + location.search + new URL(routeHref(r)).hash,
      )
    return r
  }, [brief])
  const [route, setRoute] = useState<Route>(fromLocation)
  const routeNowMap = useRef(route)
  routeNowMap.current = route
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
  const toggleLayer = useCallback(
    (k: Layer) =>
      setLayers(l => {
        const n = { ...l, [k]: !l[k] }
        saveLayers(n)
        return n
      }),
    [],
  )
  /* the board's order and the feed's kind outlive the columns that show them (the feed moves between columns at 1180 px) */
  const [order, setOrder] = useState<Order>(prefs.order)
  useEffect(() => setOrder(prefs.order), [prefs.order])
  const [kind, setKind] = useState<Kind>('key')
  /* below 1180 px (and on a phone) the board and What changed share a column behind a switch; the phone adds the 30 days */
  const [side, setSide] = useState<Side>('theatres')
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

  /* replace: change the address without a new history entry (a theatre's tabs, an unknown theatre) */
  const go = useCallback((r: Route, replace = false) => {
    /* ?s=<id> is the signal open on the Signals page: it stays while the page does, and goes when the page is left */
    const sp = new URLSearchParams(location.search)
    if (r.v !== 'signals') sp.delete('s')
    const qs = sp.toString(),
      u = new URL(routeHref(r))
    u.search = qs ? '?' + qs : ''
    const href = u.href // a glossary term stays the anchor, after the query
    /* from inside something open (search, a signal, a sheet), the new page takes that open thing's step in history, so Back
       returns to the page it was opened over, not to the open thing (proposal 26) */
    if (location.href !== href) {
      if (replace) history.replaceState(history.state, '', href)
      else if (overlayStack().length) history.replaceState(null, '', href)
      else history.pushState(null, '', href)
    }
    setRoute(r)
  }, [])
  /* followed theatres: a notification when fresh data shows a level rise or a new tripwire there (follow.ts); never from a replay */
  useNotifier(brief, go)
  /* keep the day and the layers in the address while World shows them */
  useEffect(() => {
    const sp = query(),
      w = onWatch(route)
    if (w && day) sp.set('d', day)
    else sp.delete('d')
    if (w && !isDefault(layers)) sp.set('l', layersParam(layers))
    else sp.delete('l')
    const qs = sp.toString(),
      next = location.pathname + (qs ? '?' + qs.replace(/%2E/g, '.') : '') + location.hash
    if (next !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', next)
  }, [route, day, layers])
  /* Copy link: the address, with the layers always named on World so the link opens the map as it is here */
  const [toast, setToast] = useState<string | null>(null)
  const copyLink = useCallback(async () => {
    const u = new URL(location.href)
    if (onWatch(route)) u.searchParams.set('l', layersParam(layers))
    const href = u.href.replace(/%2E/g, '.')
    /* what the link keeps, said for this page: the map layers and a replayed day on World, the open signal on Signals */
    const keeps = onWatch(route)
      ? `, with the same map layers${day ? ` and ${shortDate(day)} replayed` : ''}`
      : route.v === 'signals' && u.searchParams.get('s')
        ? ', with the same signal open'
        : route.v === 'glossary' && route.term
          ? ', at the same term'
          : ''
    setToast(
      (await copyText(href))
        ? `Link copied. It opens this ${onWatch(route) ? 'view' : 'page'}${keeps}.`
        : `This browser did not allow copying. The link is ${href}`,
    )
  }, [route, layers, day])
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

  /* the bell: World, What changed, only what is new since the last visit */
  const openChanges = useCallback(() => {
    setDay(null)
    setKind('key')
    if (since?.fresh.size) setNewOnly(true)
    setSide('changes')
    go({ v: 'brief' })
  }, [since, go])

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
    setSide('theatres')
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

  useEffect(() => {
    const f = () => setRoute(fromLocation())
    addEventListener('popstate', f)
    addEventListener('hashchange', f)
    return () => {
      removeEventListener('popstate', f)
      removeEventListener('hashchange', f)
    }
  }, [fromLocation])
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
      if (day && onWatch(route)) {
        setDay(null)
        return
      } // a replay goes back to now first
      if (newOnly) {
        setNewOnly(false)
        return
      }
      /* back one level: a base to its theatre, a theatre or page to World */
      if (route.v === 'base') {
        const th = live?.bases.find(b => b.id === route.id)?.theatres[0]
        go(th ? { v: 'theatre', id: th, tab: 'ground' } : { v: 'brief' })
        return
      }
      if (route.v === 'signal') {
        go({ v: 'signals' })
        return
      }
      if (route.v !== 'brief') go({ v: 'brief' })
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [cmd, route, go, day, newOnly, live, prefs.keys])
  /* each theatre tab has its own browser title, as pages.py writes it: "Iran, Ground · WarWatch" (audit B2) */
  useEffect(() => {
    document.title = document.documentElement.dataset.nf
      ? 'Not found · WarWatch'
      : route.v === 'theatre'
        ? `${brief.theatres.find(t => t.id === route.id)?.name || route.id}${route.tab && route.tab !== 'now' ? `, ${TAB_WORD[route.tab] || route.tab}` : ''} · WarWatch`
        : route.v === 'base'
          ? `${live?.bases.find(b => b.id === route.id)?.name.split(',')[0] || 'Base'} · WarWatch`
          : route.v === 'brief'
            ? 'WarWatch'
            : `${{ signal: 'Signal', signals: 'Signals', ground: 'Ground', record: 'Record', map: 'Map', glossary: 'Guide', wall: 'Wall', notfound: 'Not found' }[route.v]} · WarWatch`
  }, [route, brief, live])

  const toggleTheme = () => set({ theme: theme === 'dark' ? 'light' : 'dark' })
  /* World is the home (brief), the map address and an open theatre or base; Signals, Ground, Record and the Guide are pages */
  const dossier = route.v === 'theatre' || route.v === 'base'
  const page =
    route.v === 'signals' ||
    route.v === 'signal' ||
    route.v === 'record' ||
    route.v === 'ground' ||
    route.v === 'glossary' ||
    route.v === 'notfound'
  /* the board marks the open theatre, or the theatre of the open base */
  const sel =
    route.v === 'theatre'
      ? route.id
      : route.v === 'base'
        ? (live?.bases.find(b => b.id === route.id)?.theatres[0] ?? null)
        : null
  const navActive = (k: string) =>
    route.v === k || (k === 'brief' && (route.v === 'map' || dossier)) || (k === 'signals' && route.v === 'signal')
  /* a theatre's tabs slide inside the dossier; changing theatre or page cross-fades here */
  const viewKey =
    route.v === 'theatre'
      ? 'theatre/' + route.id
      : route.v === 'signals' || route.v === 'signal'
        ? 'signals'
        : route.v === 'glossary'
          ? 'glossary'
          : JSON.stringify(route)
  useEffect(() => {
    if (!wide && scroller.current) scroller.current.scrollTop = 0
  }, [viewKey, wide])
  const view = (
    <AnimatePresence mode="popLayout" initial={false}>
      <m.div
        key={viewKey}
        className={wide ? 'h-full min-h-0' : ''}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: T.arrive, ease: EASE } }}
        exit={{ opacity: 0, transition: { duration: T.leave, ease: EASE_EXIT } }}
      >
        <Boundary what={route.v === 'brief' || route.v === 'map' ? 'this view' : 'this page'}>
          <Suspense fallback={<Shape kind="page" />}>
            {route.v === 'theatre' && (
              <TheatreView
                key={route.id}
                id={route.id}
                tab={route.tab}
                brief={brief}
                live={live}
                go={go}
                phone={!wide}
              />
            )}
            {route.v === 'base' && (
              <BaseView key={route.id} id={route.id} brief={brief} live={live} go={go} phone={!wide} />
            )}
            {(route.v === 'signals' || route.v === 'signal') && (
              <SignalsView
                th={route.v === 'signals' ? route.th : undefined}
                open={route.v === 'signal' ? route.id : undefined}
                brief={brief}
                go={go}
                phone={!wide}
              />
            )}
            {route.v === 'ground' && <GroundView brief={brief} live={live} go={go} phone={!wide} />}
            {route.v === 'record' && <RecordView brief={brief} go={go} phone={!wide} />}
            {route.v === 'glossary' && <GlossaryView go={go} term={route.term} brief={brief} phone={!wide} />}
            {route.v === 'notfound' && <NotFound kind={route.kind} id={route.id} go={go} phone={!wide} />}
          </Suspense>
        </Boundary>
      </m.div>
    </AnimatePresence>
  )
  const map = (padBottom: number, strip = false) =>
    !mapOn ? (
      <MapHold />
    ) : (
      <Boundary what="the map" at={wide ? 'm-5' : 'mx-3 mt-17'}>
        <Suspense fallback={<MapHold />}>
          <MapView
            brief={brief}
            live={live}
            route={route}
            onPick={go}
            theme={theme}
            day={null}
            flat={prefs.map === 'flat'}
            onFlat={f => set({ map: f ? 'flat' : 'globe' })}
            labels={prefs.labels}
            wide={wide}
            padBottom={padBottom}
            layers={layers}
            onToggle={toggleLayer}
            strip={strip}
          />
        </Suspense>
      </Boundary>
    )
  /* each part of World has its own boundary: one that fails to draw leaves the others working */
  const dispatch = (
    <Boundary what="the dispatch" at="m-4">
      <Dispatch brief={brief} heading={!dossier && !page} go={go} compact={!wide} />
    </Boundary>
  )
  /* the phone shows all 17 in the page (proposal 19), rows 48 px tall */
  const board = (
    <Boundary what="the theatre board" at="m-4">
      <Board
        brief={brief}
        sel={sel}
        go={go}
        order={order}
        setOrder={setOrder}
        flow={!wide}
        keys={wide && !dossier && !page && (roomy || side === 'theatres')}
      />
    </Boundary>
  )
  const feedKeys = !dossier && !page && (roomy ? true : side === 'changes')
  const feed = (
    <Boundary what="What changed" at="m-4">
      <Feed
        brief={brief}
        day={day}
        setDay={setDay}
        kind={kind}
        setKind={setKind}
        go={go}
        since={day ? null : since}
        dismiss={dismiss}
        newOnly={newOnly}
        setNewOnly={setNewOnly}
        keys={feedKeys && wide}
        flow={!wide}
      />
    </Boundary>
  )
  const overlays = (
    <>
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
        <FollowPrompt names={Object.fromEntries(brief.theatres.map(t => [t.id, t.name]))} />
      </Boundary>
      {tour != null && (
        <Tour step={tour} setStep={setTour} end={endTour} brief={brief} go={go} phone={!wide} setSide={setSide} />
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
  const replaying = !!day && onWatch(route)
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
  /* The phone rule (proposal 18): one column that scrolls down, never sideways. The header sticks at the top, the tab bar at the
     foot; a strip of map sits in the flow on World (128 px) and a theatre (96 px), and the whole strip opens the full map. A base
     has no strip: its picture is the map. The full map keeps one fixed screen. */
  if (!wide) {
    /* the strip of map: World 128 px, a theatre 96 px (176 on a tablet, beside four other theatres), a base none */
    const STRIP = route.v === 'brief' ? 128 : route.v === 'theatre' ? (tab ? 176 : 96) : 0
    const phoneBody =
      dossier || page ? (
        view
      ) : (
        <PhoneWorld dispatch={dispatch} board={board} feed={feed} brief={brief} day={day} setDay={setDay} go={go} />
      )
    const header = (fixed: boolean) => (
      <header
        className={`${fixed ? 'absolute inset-x-0 top-0' : 'sticky top-0'} z-chrome flex h-14 items-center gap-3 px-3 transition-colors duration-hover`}
        style={{
          background:
            fixed || (STRIP && !scrolled && !land)
              ? 'linear-gradient(var(--bg), color-mix(in oklab, var(--bg) 0%, transparent))'
              : 'var(--bg)',
        }}
      >
        <button onClick={() => go({ v: 'brief' })} aria-label="WarWatch, back to World" className="tap">
          <Wordmark size={16} compact />
        </button>
        <div className="flex-1" />
        {offer && tour == null && <TourOffer start={startTour} later={notNow} phone />}
        <Boundary what="data health" float>
          <HealthReadout brief={brief} go={go} phone />
        </Boundary>
        <NotificationBell brief={brief} live={live} go={go} phone onOpen={openChanges} />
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
        onClick={() =>
          navActive(k) && (route.v === k || (k === 'brief' && route.v === 'brief')) ? toTop() : go({ v: k } as Route)
        }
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
    /* a tablet: four other theatres beside a theatre's map strip, so switching does not need World */
    const others =
      tab && route.v === 'theatre'
        ? [...brief.theatres]
            .filter(t => t.id !== route.id)
            .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
            .slice(0, 4)
        : []
    const strip = STRIP > 0 && (
      <div className="relative -mt-14" style={{ height: 56 + STRIP }}>
        {map(0, true)}
        {/* the whole strip is one button: a thumb scrolling the page is never caught by the map */}
        <button
          onClick={() => go({ v: 'map' })}
          aria-label="Open the full map"
          className={`absolute bottom-0 left-0 z-sticky ${others.length ? 'right-[240px]' : 'right-0'}`}
          style={{ top: 56 }}
        >
          <span className="absolute bottom-6 right-3 flex h-8 items-center gap-2 rounded-full border border-line bg-[color-mix(in_oklab,var(--s1)_88%,transparent)] px-3 text-2xs font-medium text-fg2 backdrop-blur">
            <MapIcon size={13} aria-hidden />
            Full map
          </span>
        </button>
        {others.length > 0 && (
          <nav
            aria-label="Other theatres"
            className="absolute bottom-3 right-3 z-sticky w-[228px] overflow-hidden rounded-r2 border border-line bg-[color-mix(in_oklab,var(--s1)_92%,transparent)] backdrop-blur"
            style={{ top: 64 }}
          >
            {others.map(t => (
              <button
                key={t.id}
                onClick={() => go({ v: 'theatre', id: t.id, tab: route.v === 'theatre' ? route.tab : undefined })}
                className="flex h-[calc((100%)/4)] min-h-9 w-full items-center justify-between gap-2 border-b border-line px-3 text-left text-xs last:border-0 hover:bg-s2"
              >
                <span className="truncate">{brief.theatres.find(x => x.id === t.id)?.name.split(' (')[0]}</span>
                <span className="num text-2xs text-fg2">{t.score == null ? '–' : Math.round(t.score)}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    )
    const body = (
      <section
        className={`relative z-raised min-h-[calc(100%-56px)] border-t border-line bg-s1 ${STRIP && !land ? '-mt-3 rounded-t-r3' : ''}`}
      >
        {replaying && (
          <div
            role="status"
            className="sticky top-[var(--ph,56px)] z-sticky flex h-10 items-center gap-3 border-b border-line bg-s2 px-4 text-xs text-fg"
          >
            <b className="min-w-0 flex-1 truncate font-medium">{replayHead(day!)}</b>
            {back}
          </div>
        )}
        {phoneBody}
      </section>
    )

    /* a phone on its side: a 64 px rail, the map in a column with the header over it, the page scrolling beside it (proposal 31) */
    if (land) {
      const mapCol = route.v === 'map' || onWatch(route)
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
                  className="relative min-h-0 border-r border-line"
                >
                  {map(0)}
                  {header(true)}
                  {route.v !== 'map' && (
                    <button
                      onClick={() => go({ v: 'map' })}
                      className="absolute bottom-3 right-3 z-sticky flex h-9 items-center gap-2 rounded-full border border-edge bg-[color-mix(in_oklab,var(--s1)_88%,transparent)] px-3 text-2xs font-medium text-fg2 backdrop-blur"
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
                  onScroll={e => setScrolled(e.currentTarget.scrollTop > 8)}
                  className="@container min-h-0 overflow-y-auto overflow-x-hidden"
                  style={{ ['--ph' as string]: mapCol ? '0px' : '56px' }}
                >
                  {!mapCol && header(false)}
                  <main className="contents">{body}</main>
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
          <div className="relative h-full overflow-hidden bg-bg text-fg">
            {route.v === 'map' ? (
              <>
                <main aria-label="Map" className="absolute inset-x-0 top-0" style={{ height: 'calc(100% - 64px)' }}>
                  {map(0)}
                </main>
                {header(true)}
              </>
            ) : (
              <div
                ref={scroller}
                data-phone-scroll
                onScroll={e => setScrolled(e.currentTarget.scrollTop > 8)}
                className="@container absolute inset-x-0 bottom-16 top-0 overflow-y-auto overflow-x-hidden"
                style={{ ['--ph' as string]: '56px' }}
              >
                {header(false)}
                {/* the page's main landmark; display:contents keeps the strip and the sheet laid out against the scroller */}
                <main className="contents">
                  {strip}
                  {body}
                </main>
              </div>
            )}
            <nav
              aria-label="Pages"
              className="absolute inset-x-0 bottom-0 z-chrome flex h-16 border-t border-line bg-bg px-2"
              style={{ paddingBottom: 'env(safe-area-inset-bottom,0px)' }}
            >
              {NAV.map(navBtn)}
            </nav>
            {overlays}
          </div>
        </ReplayProvider>
      </MotionConfig>
    )
  }

  /* ---------------------------------------------------------------- wide */
  /* Columns: on World the dispatch and the board on the left, the map, and What changed on the right (below 1180 px it shares the
     left column behind a switch). With a theatre or base open, the board narrows to a switcher and the dossier takes the right at
     632 px. The tracks switch in one step, never easing, so no line of text reflows on the way. Nothing here scrolls as a page;
     lists scroll inside their own pane. */
  const L = dossier
    ? huge
      ? '248px'
      : switcher
        ? '216px'
        : '0px'
    : huge
      ? 'clamp(460px, 24vw, 540px)'
      : roomy
        ? 'clamp(360px, 29vw, 420px)'
        : 'clamp(360px, 42vw, 420px)'
  const R = dossier
    ? huge
      ? '700px'
      : switcher
        ? 'clamp(540px, 44vw, 632px)'
        : 'clamp(440px, 54vw, 560px)'
    : roomy
      ? 'clamp(300px, 25vw, 380px)'
      : '0px'
  const icon =
    'grid h-8 w-8 shrink-0 place-items-center rounded-r2 text-fg2 transition-colors duration-hover hover:bg-s2 hover:text-fg'
  const thName = sel ? (brief.theatres.find(t => t.id === sel)?.id ?? null) : null
  return (
    <MotionConfig reducedMotion={mc}>
      <ReplayProvider brief={brief} day={replaying ? day : null}>
        <div className="ww-wide grid h-full grid-cols-[72px_minmax(0,1fr)] overflow-hidden bg-bg text-fg">
          <nav aria-label="Pages" className="z-sticky flex flex-col items-center gap-1 border-r border-line bg-bg py-3">
            <button
              onClick={() => go({ v: 'brief' })}
              aria-label="WarWatch, back to World"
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
              <i className="h-4 w-px shrink-0 bg-line2" aria-hidden />
              <p className="min-w-0 flex-1 truncate text-xs text-fg2" title={replaying ? replayWords(day!) : undefined}>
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
              <button
                onClick={copyLink}
                aria-label="Copy link to this view"
                title="Copy link to this view"
                className={icon}
              >
                <Link2 size={15} />
              </button>
              <NotificationBell brief={brief} live={live} go={go} onOpen={openChanges} />
              <Boundary what="data health" float>
                <HealthReadout brief={brief} go={go} />
              </Boundary>
            </header>
            <div className="relative min-h-0 min-w-0">
              {/* World stays mounted under a page, hidden, so the map is built once and keeps its place */}
              <div
                inert={page}
                aria-hidden={page || undefined}
                role={page ? undefined : 'main'}
                className={`absolute inset-0 isolate grid ${page ? 'invisible' : ''}`}
                /* the columns switch in one step: an eased width reflowed every line of the dossier on each frame, and the tabs slid
                   under the pointer while it ran (click-through audit). The view itself fades in. */
                style={{ gridTemplateColumns: `${L} minmax(0,1fr) ${R}` }}
              >
                <aside
                  aria-label={dossier ? 'Theatres' : 'Dispatch and theatres'}
                  className="flex min-h-0 min-w-0 flex-col overflow-hidden border-r border-line bg-s1"
                >
                  {dossier ? (
                    switcher &&
                    (route.v === 'base' ? (
                      <BaseList id={route.id} brief={brief} live={live} go={go} />
                    ) : (
                      <Switcher brief={brief} sel={sel} go={go} keys={route.v === 'theatre'} />
                    ))
                  ) : (
                    <>
                      {dispatch}
                      {!roomy && (
                        <div className="shrink-0 px-4 pb-1">
                          <Tabs
                            variant="seg"
                            label="Show"
                            value={side === 'days' ? 'theatres' : side}
                            onChange={setSide}
                            tabs={[
                              ['theatres', 'Theatres'],
                              ['changes', 'What changed'],
                            ]}
                            className="w-full"
                          />
                        </div>
                      )}
                      <div className="flex min-h-0 flex-1 flex-col border-t border-line">
                        {roomy || side !== 'changes' ? board : feed}
                      </div>
                    </>
                  )}
                </aside>
                <div
                  className="relative min-h-0 min-w-0 overflow-hidden"
                  style={{ ['--time-h' as string]: `${TIME_H + 4}px` }}
                >
                  {map(TIME_H)}
                  <Boundary what="the 30-day timeline" at="absolute inset-x-3.5 bottom-3.5 z-raised">
                    <Timeline brief={brief} day={day} setDay={setDay} th={dossier ? thName : null} />
                  </Boundary>
                </div>
                <aside
                  aria-label={dossier ? 'Details' : 'What changed'}
                  className={`min-h-0 min-w-0 overflow-hidden bg-s1 ${dossier || roomy ? 'border-l border-line' : ''}`}
                >
                  {(dossier || roomy) && <div className="h-full overflow-hidden">{dossier ? view : feed}</div>}
                </aside>
              </div>
              {page && (
                <main className="absolute inset-0 z-raised overflow-hidden bg-bg short:overflow-y-auto">{view}</main>
              )}
            </div>
          </div>
          {overlays}
        </div>
      </ReplayProvider>
    </MotionConfig>
  )
}
const THEATRE_TABS = ['now', 'ground', 'signals', 'history']
const TAB_WORD: Record<string, string> = { ground: 'Ground', signals: 'Signals', history: 'History' }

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
      aria-label="A tour of WarWatch"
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
  "relative grid h-9 w-9 shrink-0 place-items-center rounded-full after:absolute after:-inset-[5px] after:content-[''] border border-edge bg-[color-mix(in_oklab,var(--s1)_85%,transparent)] text-fg2 backdrop-blur"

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
      className={`relative flex h-[50px] w-[60px] flex-col items-center justify-center gap-1 rounded-r2 transition-colors duration-hover ${on ? 'bg-s3 text-fg' : 'text-fg2 hover:bg-s2 hover:text-fg'}`}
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

/* ---------------------------------------------------------------- phone: World */
/* One page (proposal 19): the dispatch and its doors, three pinned chips that jump down the page, all 17 theatres, What changed
   for the day with a button for each earlier day, the 30 days, and a door to Signals. Nothing is behind a switch or a drawer. */
function PhoneWorld({
  dispatch,
  board,
  feed,
  brief,
  day,
  setDay,
  go,
}: {
  dispatch: React.ReactNode
  board: React.ReactNode
  feed: React.ReactNode
  brief: Brief
  day: string | null
  setDay: (d: string | null) => void
  go: (r: Route) => void
}) {
  return (
    <div className="pb-4">
      {dispatch}
      <JumpChips
        label="Parts of World"
        items={[
          ['pw-theatres', `Theatres ${brief.theatres.length}`],
          ['pw-changes', 'What changed'],
          ['pw-days', '30 days'],
        ]}
      />
      {/* an upright tablet sets the board and What changed side by side (proposal 30) */}
      <div className="@min-[600px]:grid @min-[600px]:grid-cols-2 @min-[600px]:items-start">
        <div id="pw-theatres" className="@min-[600px]:border-r @min-[600px]:border-line">
          {board}
        </div>
        <div id="pw-changes" className="border-t border-line @min-[600px]:border-t-0">
          {feed}
        </div>
      </div>
      <div id="pw-days" className="px-3 pt-3">
        <Timeline brief={brief} day={day} setDay={setDay} inline />
      </div>
      <div className="px-3">
        <Door
          to={{ v: 'signals' }}
          go={go}
          label="Signals"
          sub="Every public signal WarWatch reads: where it is unusual and what is building up"
        />
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- the tour */
/* Four steps on the first visit: the dispatch, the board, the map with its 30-day strip, a theatre's tabs. Skip at any step; the
   Guide can play it again. It replaces the old first-visit tip. */
function Tour({
  step,
  setStep,
  end,
  brief,
  go,
  phone,
  setSide,
}: {
  step: number
  setStep: (n: number) => void
  end: () => void
  brief: Brief
  go: (r: Route) => void
  phone: boolean
  setSide: (s: Side) => void
}) {
  const top = [...brief.theatres].sort((a, b) => (b.score ?? -1) - (a.score ?? -1))[0]
  const steps: [string, string, React.ReactNode, () => void][] = [
    [
      '[data-tour="dispatch"]',
      'The dispatch',
      'Three lines on the state of the world at the last run. Each figure is a door: it opens the page that lists what it counts.',
      () => {
        setSide('theatres')
        go({ v: 'brief' })
      },
    ],
    [
      '[data-tour="board"]',
      'The board',
      'Every theatre on one line. A level word shows only when a theatre is not steady. The bars are the five signal groups; the line is the last 30 days.',
      () => {
        setSide('theatres')
        go({ v: 'brief' })
      },
    ],
    [
      phone ? '[data-tour="timeline"]' : '[data-tour="timeline"]',
      'The map and 30 days',
      'Pick a day on the strip to replay the board as it was, or press play to watch the month go by. Today is live.',
      () => {
        if (phone) setSide('days')
        go({ v: 'brief' })
      },
    ],
    [
      '[data-tour="tabs"]',
      "A theatre's tabs",
      'Open a theatre for its reading, tripwires and figures. Ground, Signals and History sit on pinned tabs, so nothing is below the fold.',
      () => go({ v: 'theatre', id: top.id }),
    ],
  ]
  useEffect(() => {
    steps[step]?.[3]()
  }, [step])
  const s = steps[step]
  if (!s) return null
  return (
    <CoachMark
      target={s[0]}
      step={step + 1}
      of={steps.length}
      title={s[1]}
      body={s[2]}
      onBack={step ? () => setStep(step - 1) : undefined}
      onNext={() => (step === steps.length - 1 ? end() : setStep(step + 1))}
      onClose={end}
      last={step === steps.length - 1}
    />
  )
}
