import { useQuery, useQueryClient } from '@tanstack/react-query'

/* The data contract (warwatch/contract.py, schema warwatch/v1). Positions are [lon, lat]. */
export type Level = 'Normal' | 'Watch' | 'Elevated' | 'Critical'
export type LonLat = [number, number]
export type { Route } from '../app/address'
import type { Route } from '../app/address'
import { parsePath, pathFor, isLegacyPath } from '../app/address'
export { parsePath, legacyHash } from '../app/address'
/* tier (added November 2026, contract.tier): 'key' for the few changes worth a notification, 'routine' for the rest; older data has
   none, and then a tripwire is key and everything else routine. kind 'level' (added November 2026) is a build-up level change. */
export type FeedItem = {
  date: string
  kind: 'tell' | 'base' | 'fire' | 'official' | 'level'
  theatre: string
  title: string
  detail: string
  to: { view: string; id: string; tab?: string }
  tier?: 'key' | 'routine'
}
/* the one way WarWatch says how many signals it reads (audit B2; share.signals_phrase says it the same way on the cards and previews) */
export const signalsPhrase = (signals: number, scored: number) =>
  `${signals.toLocaleString('en-GB')} public ${signals === 1 ? 'signal' : 'signals'}, ${scored.toLocaleString('en-GB')} scored`
export const isKey = (f: FeedItem) => (f.tier ? f.tier === 'key' : f.kind === 'tell' || f.kind === 'level')
/* the "Now" answer, set by hand with the context line (config.CONTEXT, added November 2026) */
export type Now = 'war' | 'strikes' | 'tension'
export type BriefTheatre = {
  id: string
  name: string
  region: string
  level: Level
  score: number | null
  standingRisk: number | null
  tellsOn: number
  tellsTotal: number
  strong: number
  context: string | null
  contextChecked: string | null
  spillover: boolean
  parents: string[]
  center: LonLat | null
  groups: Record<Group, number | null>
  lines?: Lines | null
  /* Added November 2026 (contract.day_levels): [day, level] for the last 30 days, the level the page showed at each day's first run,
     only for days the model was off. A day that is missing was not kept. Older data has none: the replay then shows no level. */
  levels?: [string, Level][]
  /* Added November 2026 (contract.day_wires): [day, tripwire ids] for the last 30 days, the tripwires lit at each day's first run.
     A day that is missing was not kept; an empty list is a day with nothing lit. Older data has none: the replay says not kept. */
  wires?: [string, string[]][]
  /* Added November 2026: the ids of the tripwires lit now, so a notification is sent when one turns on, not every day it stays lit */
  tellsLit?: string[]
  /* Added November 2026: what is happening now (set by hand), the reading over the last 30 days rebuilt from the group histories
     (contract.trend; the last value is on trendEnd) and its change over 7 days. Older data has none: the board then shows no change. */
  now?: Now | null
  trend?: (number | null)[]
  trendEnd?: string | null
  change7?: number | null
}
export type Brief = {
  generated: string
  demo: boolean
  eventsThrough: string
  headline: string
  counts: {
    tells: number
    bases: number
    theatres: number
    signals: number
    scored?: number
    strong: number
    basesWatched?: number
  }
  global: { level: Level; score: number | null; lead: string }
  regions: { id: string; name: string; theatres: string[]; level: Level; lead: string }[]
  theatres: BriefTheatre[]
  feed: FeedItem[]
  model: { version: string; fitted: string | null; active: boolean; gates: Gates | null }
  health?: Health
  /* Added November 2026 (contract.replay_keep): the first day heat is kept (fewer days than the feed), and tripwire id to name */
  replay?: { heatFrom: string; tripwires: Record<string, string> } | null
}
/* Added November 2026 (contract.health): signal statuses, the run's source problems with their reasons, and the run cadence the
   top bar judges the data's age by. Older data has none: the readout then shows the age alone. */
export type Health = {
  statuses: Record<string, number>
  sources: { source: string; why: string }[]
  everyMinutes: number
  lateAfterMinutes: number
}
/* Added November 2026 (contract.lines): where the Watch, Elevated and Critical lines sit on the 0 to 100 reading for one theatre.
   Watch is 50 and Critical 90 by construction; older data has no field, and then the app draws 50 and 90 and no Elevated line. */
export type Lines = { watch: number; elevated: number; critical: number }
export type Gates = {
  bss: number
  auc: number
  auc_lo: number
  auc_hi: number
  shuffle_p_auc: number
  shuffle_p_bss?: number
  bss_positive: boolean
  auc_lo_above_half: boolean
  beats_shuffled: boolean
  pass: boolean
}
/* short: an optional label written by the contract (proposal 17); where it is missing the full name wraps, never cut */
export type Tell = {
  id: string
  name: string
  short?: string
  on: boolean
  date: string | null
  says: string
  cases: string
  record: TellRecord | null
}
/* a tripwire's past: fired `episodes` times since `first`, `hits` of them followed by an event; it fired before `caught` of `events` past events */
export type TellRecord = {
  hits?: number
  episodes?: number
  caught?: number
  events?: number
  first?: string
  last?: string
  theatres?: number
}
/* military aircraft broadcasting over a theatre, about every half hour for 48 hours: [time, count] */
export type AirKey = 'mil' | 'fighter' | 'isr' | 'lift' | 'tanker'
export type Air48 = Partial<Record<AirKey, [string, number | null][]>>
export type GroupDetail = {
  z: number | null
  fast: boolean
  history: (number | null)[]
  top: { id: string; label: string; z: number }[]
}
export type Theatre = {
  generated: string
  id: string
  name: string
  region: string
  level: Level
  score: number | null
  standingRisk: number | null
  signals: { scored: number; total: number; strong: number }
  chance: {
    p: number | null
    lo: number | null
    hi: number | null
    usual: number | null
    change: [number, number] | null
  }
  confidence: string
  context: string | null
  contextChecked: string | null
  spillover: boolean
  parents: string[]
  center: LonLat | null
  view: [LonLat, LonLat] | null
  countries: string[]
  tells: Tell[]
  groups: Record<Group, GroupDetail>
  official: { name: string; id: string; date: string; value: string }[]
  history: [string, number | null, number | null, string][]
  items: { date: string; kind: string; text: string; signal: string }[]
  events: { date: string; kind: string; text: string }[]
  aircraft48h?: Air48 | null
  lines?: Lines | null
  /* Added November 2026 (all optional): the Now answer, the rebuilt 30-day reading, each group's share of the reading, the page's
     question with its answer, and the context numbers of the Situation panel */
  now?: Now | null
  trend?: [string, number | null][]
  shares?: Partial<Record<Group, number>> | null
  question?: Question | null
  situation?: ContextNumber[]
}
export type Usual = { median: number; low: number; high: number; days: number }
export type Question = {
  q: string
  word: string
  say: string
  series: string
  label: string
  url: string
  last: string
  value: number
  usual: Usual | null
}
export type ContextNumber = {
  id: string
  label: string
  short?: string
  value: number
  last: string
  change7: number | null
  usual: Usual | null
  source: string
  licence: string
  url: string
  untested: boolean
}
export type Signal = {
  id: string
  label: string
  group: Group
  sub: string
  theatre: string
  z: number | null
  status: string
  stale: string
  last: string
  lagging: boolean
  kind: string
  why: string
  url: string
  event: string | null
  untested?: boolean
  spark: (number | null)[]
}
export type Signals = { generated: string; groups: Record<Group, string>; signals: Signal[] }
/* west, south, east, north: the ground a satellite chip covers, so the map can lay it in place */
export type Bounds = [number, number, number, number]
export type MapBase = {
  id: string
  name: string
  kind: string
  side: string
  theatres: string[]
  state: string
  z: number | null
  last: string
  ll: LonLat
  why: string
  radar: number[]
  thumb: string
  part: string
  bounds?: Bounds | null
}
/* the Sentinel-2 check of an unusual fire (firereview.py): before (b), after (a) and short-wave infrared (s) chips, their dates, and the verdict */
export type FireImages = { b: string; a: string; s: string; bd: string; ad: string; v: string; bb?: Bounds }
export type MapFire = {
  ll: LonLat
  mw: number
  date: string
  time: string
  class: string
  score: number
  why: string
  site: string
  theatre: string
  night: boolean
  images?: FireImages | null
}
export type MapAircraft = {
  ll: LonLat
  call: string
  class: string
  t?: string
  d?: string
  r?: string
  rt?: string
  trk?: number
  hex?: string
  th?: string
  o?: string
  ct?: string
  alt?: number
  gs?: number
  sq?: string
  emergency: boolean
}
export type MapShip = {
  ll: LonLat
  name: string
  k?: string
  loc?: string
  g?: string
  d?: string
  tx?: string
  u?: string
  flag?: string
  dest?: string
  spd?: number
  note?: string
  th?: string
  trail?: LonLat[]
}
/* Added October 2026 (docs/FLIGHTS.md, docs/SHIPS.md): theatre airports and diversions from the flight archive (a day behind),
   dark-ship radar cells and loitering ships from Global Fishing Watch (about five days behind). Optional in the file. */
export type MapAirport = {
  ll: LonLat
  icao: string
  name: string
  theatre: string
  date: string
  departures: number
  usual: number
  divertedAway: number
  divertedIn: number
  turnbacks: number
  holds: number
  bizjets: number
  bizjetsOut: number
}
export type MapDiversion = {
  ll: LonLat
  kind: 'diversion' | 'turnback'
  call: string
  type: string
  from: string
  planned: string
  landed: string
  time: number
  date: string
  theatre: string
}
export type MapDark = { ll: LonLat; count: number; date: string; theatre: string }
export type MapLoiter = {
  ll: LonLat
  name: string
  flag: string
  type: string
  hours: number
  start: string
  theatre: string
}
export type MapWarning = { ll: LonLat; id: string; text: string; issued: string; theatre: string }
export type MapIncident = {
  ll: LonLat
  t?: string
  d?: string
  src?: string
  u?: string
  loc?: string
  th?: string
  tx?: string
}
export type Pic = { src: string; date: string } | null
export type BasePart = {
  part: string
  what: string
  where: string
  state: string
  z: number | null
  dates: string
  note: string
  tested: boolean
  now: number | null
  usual: number | null
  low: number | null
  high: number | null
  history: [string, number, number | null, number | null, number | null][]
  marks: { date: string; before: string; objects: number; new: number | null; gone: number | null } | null
  images: { marked: Pic; before: Pic }
}
export type BaseFile = {
  generated: string
  id: string
  name: string
  type: string
  side: string
  theatres: string[]
  state: string
  z: number | null
  last: string
  previous: string
  ll: LonLat
  radar: number[]
  why: string
  about: string
  note: string
  mainPart: string
  bounds?: Bounds | null
  images: { radar: Pic; radarBefore: Pic; optical: Pic; opticalBefore: Pic }
  parts: BasePart[]
}
export type LiveMap = {
  generated: string
  theatres: Record<string, { center: LonLat | null; view: [LonLat, LonLat] | null; countries: string[] }>
  bases: MapBase[]
  fires: MapFire[]
  aircraft: MapAircraft[]
  squawks: MapAircraft[]
  ships: MapShip[]
  warnings: MapWarning[]
  incidents: MapIncident[]
  cities: { ll: LonLat; name: string; theatre: string }[]
  chokepoints: { ll: LonLat; name: string; theatre: string; id?: string; gfw?: boolean }[]
  airports?: MapAirport[]
  diversions?: MapDiversion[]
  darkShips?: MapDark[]
  loitering?: MapLoiter[]
}
/* forward_score.scorecard: one target's forward record. days: matured forecast days scored so far; need: days before the first
   interim report (FORWARD_DAYS); read: days before the full read (READ_DAYS; the planned harder test, which does not switch the model on today); final: that read is in */
export type Forward = {
  k: string
  name: string
  h?: number
  chain?: boolean
  first: string | null
  logged: number
  days: number
  need: number
  read?: number
  through: string
  ready: boolean
  pass: boolean
  final?: boolean
  bss?: number | null
  auc?: number | null
  auc_lo?: number | null
  shuffle_p?: number | null
  err?: string
}
/* contract.past_events (added November 2026): a past event, the tripwires watched there on its date and the ones that started in the
   week before, and each group's highest reading in that week (null where the 60-day strips do not reach) */
export type PastEvent = {
  date: string
  theatre: string
  site: string
  kind: string
  text: string
  window: number
  tripwires: { watched: number; started: { id: string; name: string }[] }
  groups: Partial<Record<Group, number | null>>
}
export type RecordFile = {
  generated: string
  forward: Forward[] | null
  model: { v: string; fitted: string; active: boolean; gates: Gates } | null
  health: {
    statuses: Record<string, number>
    errors: unknown[]
    unavailable: { n: string; w: string }[]
    updates: { s: string; e: string; l: string }[]
  }
  past?: PastEvent[]
}

export const GROUPS = ['Logistics', 'Markets', 'People', 'News', 'Physical'] as const
export type Group = (typeof GROUPS)[number]
export const GROUP_HINT: Record<Group, string> = {
  Logistics: 'Contracts, tenders, trade. Moves months ahead, arrives late.',
  Markets: 'Defence stocks, oil, shipping, prediction markets. Moves days ahead.',
  People: 'Advisories, evacuations, sirens, flights cancelled. Days to hours.',
  News: 'Warning language and military-posture events. Hours to days.',
  Physical: 'Aircraft, ships, fires, bases, jamming. Hours.',
}

/* The app is served from the site root (/warwatch/). Every page the build writes (/warwatch/iran/, the 404 page) carries
   <base href> pointing there, so data, images and routes resolve from the root at any path. Without one (dev), the root is /. */
export const ROOT = document.querySelector('base') ? document.baseURI : new URL('/', location.href).href
const DATA = new URL('data/v1/', ROOT).href
async function get<T>(rel: string): Promise<T> {
  const r = await fetch(DATA + rel, { cache: 'no-cache' })
  if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`)
  return r.json()
}
/* a feed item or theatre row that is not whole (a date that is not a string, a row with no id) is left out on arrival, so one bad
   row cannot stop the parts of the page that read every row (the timeline, since-you-last-looked, the bell) */
const str = (x: unknown) => typeof x === 'string'
function wholeBrief(b: Brief): Brief {
  if (!b || typeof b !== 'object') throw new Error('brief.json: not an object')
  return {
    ...b,
    theatres: (Array.isArray(b.theatres) ? b.theatres : []).filter(t => t && str(t.id) && str(t.name)),
    feed: (Array.isArray(b.feed) ? b.feed : []).filter(
      f => f && str(f.date) && str(f.kind) && str(f.theatre) && str(f.title) && f.to && typeof f.to === 'object',
    ),
  }
}
/* the brief the build wrote into the page (pages.py inline_brief, audit P8): the first paint needs no fetch; it counts as stale at
   once, so brief.json is still asked for right after and replaces it */
const inlined: Brief | undefined = (() => {
  try {
    const el = document.getElementById('ww-brief')
    return el?.textContent ? wholeBrief(JSON.parse(el.textContent)) : undefined
  } catch {
    return undefined
  }
})()
export const useBrief = () =>
  useQuery({
    queryKey: ['brief'],
    queryFn: () => get<Brief>('brief.json').then(wholeBrief),
    initialData: inlined,
    initialDataUpdatedAt: inlined ? 0 : undefined,
    refetchInterval: 10 * 60_000,
    refetchIntervalInBackground: true,
  })
const theatreQuery = (id: string) => ({ queryKey: ['theatre', id], queryFn: () => get<Theatre>(`theatres/${id}.json`) })
export const useTheatre = (id: string) => useQuery(theatreQuery(id))
/* ask for a theatre's file as the pointer comes onto its row (or a finger goes down on it), so the dossier usually opens whole
   instead of in its loading shape (click-through audit); the query's own cache keeps it from being asked twice */
export function usePrefetchTheatre() {
  const qc = useQueryClient()
  return (id: string) => void qc.prefetchQuery(theatreQuery(id))
}
export const useSignals = (on = true) =>
  useQuery({ queryKey: ['signals'], queryFn: () => get<Signals>('signals/index.json'), enabled: on })
export const useLiveMap = (on = true) =>
  useQuery({
    queryKey: ['map'],
    queryFn: () => get<LiveMap>('map/live.json'),
    refetchInterval: 30 * 60_000,
    enabled: on,
  })
export const useBase = (id: string, on = true) =>
  useQuery({ queryKey: ['base', id], queryFn: () => get<BaseFile>(`bases/${id}.json`), enabled: on && !!id })
export type SeriesFile = {
  generated: string
  id: string
  points: [string, number | null][]
  zHistory: [string, number | null][]
}
export const useSeries = (id: string, on = true) =>
  useQuery({
    queryKey: ['series', id],
    queryFn: () => get<SeriesFile>(`signals/series/${id}.json`),
    enabled: on && !!id,
    retry: 1,
  })
/* Added November 2026: the build-up wall's file, every theatre's five group histories over the last 60 days (contract.buildup) */
export type Buildup = {
  generated: string
  dates: string[]
  theatres: { id: string; name: string; region?: string; groups: Partial<Record<Group, (number | null)[]>> }[]
}
export const useBuildup = (on = true) =>
  useQuery({ queryKey: ['buildup'], queryFn: () => get<Buildup>('signals/buildup.json'), retry: 1, enabled: on })
export const useRecord = (on = true) =>
  useQuery({ queryKey: ['record'], queryFn: () => get<RecordFile>('record.json'), enabled: on })

/* Images and tiles sit at the site root: img/bases/…, basemap.pmtiles */
export const asset = (src: string) => new URL(src, ROOT).href

/* Base states as basewatch.py writes them */
export const BASE_STATE: Record<string, [string, string]> = {
  out: ['Far fewer bright objects than usual', 'var(--z3-text)'],
  in: ['Far more bright objects than usual', 'var(--z3-text)'],
  changed: ['One pass differed', 'var(--z2-text)'],
  normal: ['Usual on the latest pass', 'var(--fg3)'],
  optical: ['Optical images only', 'var(--fg3)'],
  nodata: ['No recent pass', 'var(--fg3)'],
}
export const baseState = (s: string) => BASE_STATE[s] || [s, 'var(--fg3)']

/* an aircraft in an emergency: flagged so by the source, or squawking hijack (7500), radio failure (7600) or emergency (7700) */
export const emergency = (a: MapAircraft) => a.emergency || ['7500', '7600', '7700'].includes(a.sq || '')
/* heat follows the fire score everywhere (map, lists, cards): orange from 70, faint orange from 40, grey below */
export const HEAT = { faint: 40, strong: 70 }
/* natural heat (a volcano) is drawn grey whatever its score: it is not a sign of anything people did */
export const NATURAL = new Set(['volc'])
export const heatColour = (score: number, cls?: string) =>
  cls && NATURAL.has(cls)
    ? 'var(--fg3)'
    : score >= HEAT.strong
      ? 'var(--z3)'
      : score >= HEAT.faint
        ? 'color-mix(in oklab, var(--z3) 45%, var(--fg3))'
        : 'var(--fg3)'

/* Words and colours (text colours: the level word and base state are read as text) */
export const LEVELS: Level[] = ['Normal', 'Watch', 'Elevated', 'Critical']
/* the level word's colour; Steady takes `steady` (grey by default, ink where the word sits in a sentence) */
export const levelVar = (l: string | null | undefined, steady = 'var(--fg3)') =>
  l === 'Critical' ? 'var(--crit)' : l === 'Elevated' ? 'var(--z3-text)' : l === 'Watch' ? 'var(--z2-text)' : steady
export const levelWord = (l: string) => (l === 'Normal' ? 'Steady' : l)
export const NOW_WORD: Record<Now, string> = { war: 'War', strikes: 'Strikes', tension: 'Tension' }
/* the 7-day change of a reading, signed, to a whole number; "0" when it held */
export const fmtChange = (d: number | null | undefined) =>
  d == null ? '–' : Math.round(d) === 0 ? '0' : (d > 0 ? '+' : '−') + Math.abs(Math.round(d))
/* "South Asia (India-Pakistan)" reads "South Asia" on the board, the map and in sentences */
export const short = (name: string) => name.replace(/\s*\(.*\)/, '')
/* a signal group's cell on the board: below 1 SD plain, then three steps of warmth */
export const groupTone = (z: number | null | undefined) =>
  z == null || z < 1 ? 'var(--z0)' : z < 2 ? 'var(--z1)' : z < 3 ? 'var(--z2)' : 'var(--z3)'
/* feed details written before the rename still say "Timing tell" */
export const feedDetail = (d: string) => d.replace(/^Timing tell/, 'Tripwire')
export const zColor = (z: number | null | undefined) =>
  z == null
    ? 'transparent'
    : Math.abs(z) >= 3
      ? 'var(--z3)'
      : Math.abs(z) >= 2
        ? 'var(--z2)'
        : Math.abs(z) >= 1
          ? 'color-mix(in oklab, var(--z2) 38%, transparent)'
          : 'color-mix(in oklab, var(--fg3) 22%, transparent)'
/* the 0 to 100 reading as a whole number; just under a line it stays under it (49.6 reads 49, 89.7 reads 89), so a number never reads as reaching a line it has not */
export const wholeScore = (s: number) =>
  s < 50 ? Math.min(49, Math.round(s)) : s < 90 ? Math.min(89, Math.round(s)) : Math.round(s)
/* the same rule against a theatre's own lines: a line prints as the whole number at or above it (66.4 prints 67), a reading under a
   line prints below that number and a reading at or past it prints at least that number, so the two always compare as they should */
export const lineWhole = (l: number) => Math.ceil(l - 1e-9)
export function wholeAt(s: number, lines: number[]): number {
  let r = Math.round(s)
  for (const l of lines) r = s < l ? Math.min(r, lineWhole(l) - 1) : Math.max(r, lineWhole(l))
  return r
}
/* a reading to one decimal that never rounds up onto a step it has not reached (1.99 prints 1.9, not 2.0), so the number agrees
   with the colour the steps at 1, 2 and 3 give it (groupTone) */
export const stepFixed = (z: number) => {
  const r = Math.round(z * 10) / 10
  for (const k of [1, 2, 3]) if (z < k && r >= k) return (k - 0.1).toFixed(1)
  return r.toFixed(1)
}
export const fmtZ = (z: number | null | undefined) =>
  z == null ? 'n/a' : (z > 0 ? '+' : z < 0 ? '−' : '') + Math.abs(z).toFixed(1)
export const parseGen = (g: string) => new Date(g.replace(' UTC', 'Z').replace(' ', 'T'))
export const shortDate = (d: string) => {
  const x = new Date(d + (d.length === 7 ? '-01' : '') + 'T00:00Z')
  return x
    .toLocaleDateString('en-GB', { day: d.length === 7 ? undefined : 'numeric', month: 'short', timeZone: 'UTC' })
    .replace('Sept', 'Sep')
}
export const daysBetween = (now: Date, d: string) =>
  Math.round((now.getTime() - new Date(d.slice(0, 10) + 'T12:00Z').getTime()) / 864e5)
export const ago = (now: Date, d: string) => {
  const n = daysBetween(now, d)
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? `${n} days ago` : shortDate(d.slice(0, 10))
}

/* Tripwires by their short names (the feed and the prototype's), falling back to the name the data carries */
const WIRE: Record<string, string> = {
  departure: 'Embassy drawdown',
  leave: 'Advisories raised',
  airlines: 'Airliners thin out',
  tankers: 'Tankers forward',
  airspace: 'Airspace closed',
  sea: 'Sea firing warnings',
  wave: 'Strike waves',
  bases: 'Bases emptying',
  diverted: 'Flights diverted',
  bizjets: 'Bizjets fly out',
  dark: 'Ships go dark',
  civil: 'Civil defence',
}
export const wireName = (x: { id: string; name: string; short?: string }) => x.short || WIRE[x.id] || x.name
/* the twelve tripwires as the brief already knows them (which are lit, from tellsLit), drawn while a theatre's own file is on its way,
   so a panel arrives in its final shape (click-through audit) */
export const briefTells = (lit: string[] = []): Tell[] =>
  Object.keys(WIRE).map(id => ({
    id,
    name: WIRE[id],
    on: lit.includes(id),
    date: null,
    says: '',
    cases: '',
    record: null,
  }))
/* a situation figure's label: its short label, else the label without its trailing source in brackets (never cut) */
export const figName = (c: { label: string; short?: string }) => c.short || c.label.replace(/\s*\([^)]*\)\s*$/, '')
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
export const countWord = (n: number) => NUM[n] ?? String(n)

/* The theatre's summary, from its data. The line of 50 is named only while the model is off and the reading is under it
   (then it sets the level); a reading under 50 never prints as 50 (wholeScore). Otherwise the sentence gives the reading alone. */
export function summary(t: Theatre, modelActive: boolean): string {
  const s = t.score
  let a: string
  if (s == null) a = 'There is no reading for this theatre today.'
  else if (!modelActive && s < 50) {
    const gap = 50 - wholeScore(s)
    a = `The reading stands at ${wholeScore(s)} of 100, ${gap < 10 ? `${gap} ${gap === 1 ? 'point' : 'points'} below Watch` : 'far below Watch'}.`
  } else a = `The reading stands at ${wholeScore(s)} of 100.`
  const on = t.tells.filter(x => x.on)
  const b = on.length
    ? ` ${countWord(on.length)} ${on.length === 1 ? 'tripwire' : 'tripwires'} fired this week: ${on.map(x => wireName(x).toLowerCase()).join(', ')}.`
    : ' No tripwire has fired this week.'
  const top = GROUPS.map(g => [g, t.groups[g]?.z ?? 0] as const).sort((x, y) => y[1] - x[1])[0]
  const c = top && top[1] >= 2 ? ` Most of the pressure is in ${top[0]}.` : ''
  return a + b + c
}

/* Routes are real paths under the root (src/app/address.ts holds the rules and their tests); these read the root and the address */
export const routePath = (r: Route) => pathFor(r, location.pathname.slice(new URL(ROOT).pathname.length))
export const routeHref = (r: Route) => new URL(routePath(r), ROOT).href
export function currentRoute(): Route {
  const root = new URL(ROOT).pathname,
    path = location.pathname
  const r = parsePath(path.startsWith(root) ? path.slice(root.length) : '')
  /* a glossary term is the page's anchor: /warwatch/guide/#sd */
  if (r.v === 'glossary' && /^#[A-Za-z]+$/.test(location.hash)) return { v: 'glossary', term: location.hash.slice(1) }
  return r
}
/* old hash links are read only where they lived: the root (the old page) and /next/ (the preview); elsewhere a hash is an anchor */
export const hashIsLegacy = () => {
  const root = new URL(ROOT).pathname
  return isLegacyPath(location.pathname.startsWith(root) ? location.pathname.slice(root.length) : '')
}

export const gatesPassed = (g: Gates) =>
  [g.auc_lo_above_half, g.bss_positive, g.beats_shuffled].filter(x => x === true).length
/* The model's three checks (record.tsx lists them) in one plain sentence, from brief.model.gates: which it has passed and which not */
export function gatesSentence(g: Gates | null, active: boolean): string {
  if (!g) return active ? 'It sets the level.' : 'Its checks have not been run yet, so it does not set the level.'
  /* a check whose result is not a true or false in this data has not been run: said as such, never counted as passed or failed */
  const checks: [boolean | undefined, string][] = [
    [g.auc_lo_above_half, 'ranks past theatre-days better than a coin flip'],
    [g.bss_positive, "beats each theatre's usual rate"],
    [g.beats_shuffled, 'beats the same signals with their timing shuffled'],
  ]
  const known = checks.filter(c => typeof c[0] === 'boolean'),
    notRun = checks.length - known.length
  const yes = known.filter(c => c[0]).map(c => c[1]),
    no = known.filter(c => !c[0]).map(c => c[1])
  const list = (a: string[]) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1])
  const passed = !known.length
    ? 'None of its three checks has been run in this data'
    : !no.length
      ? notRun
        ? `It ${list(yes)}`
        : `It passes all three of its checks: it ${list(yes)}`
      : !yes.length
        ? `It has not shown that it ${list(no)}`
        : `It ${list(yes)}, but it has not shown that it ${list(no)}`
  const rest = notRun ? `; ${notRun === 1 ? 'one check has' : `${notRun} checks have`} not been run` : ''
  return active
    ? `${passed}${rest}. It sets the level.`
    : `${passed}${rest}, so it stays here and does not set the level.`
}
