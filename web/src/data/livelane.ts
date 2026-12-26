/* The live lane (live/README.md): what happened in the last minutes, pushed by the collector while a page is open. It stands beside the
   30-minute data and never changes a level, a count or a chart of it. One setting turns it off: with no VITE_LIVE_URL at build time no
   line is opened and nothing of it is drawn. Down is never shown as quiet: a feed that stopped says so, and so does a line that fell. */
import { useSyncExternalStore } from 'react'
import type { Aircraft, FeedState, Item, Live, LonLat, Message, Parts, Raid, Siren } from '../../../live/src/types'
import type { LiveMap, MapShip } from './data'

export type { FeedState, Item, Parts }
export const LANE_URL = ((import.meta.env?.VITE_LIVE_URL as string | undefined) ?? '').replace(/\/+$/, '')
export const laneOn = /^https?:\/\//.test(LANE_URL)

export type Lane = {
  live: Live
  /* when the line last said anything, by this device's clock */
  heard: number
  /* the line itself has said nothing for LOST: every live mark goes, and the card says since when */
  lost: boolean
}
/* the collector says something at least every 15 seconds */
export const LOST = 90_000

/* one message onto what was known */
export function take(was: Live | null, m: Message): Live | null {
  if (m.m === 'all') return { v: 1, generated: m.generated, feeds: m.feeds, items: m.items, parts: m.parts }
  if (!was) return null
  if (m.m === 'beat') return { ...was, generated: m.generated }
  const feeds = new Map(was.feeds.map(f => [f.id, f])),
    items = new Map(was.items.map(i => [i.id, i]))
  for (const f of m.feeds) feeds.set(f.id, f)
  for (const i of m.items) items.set(i.id, i)
  /* the same object while nothing on the map changed, so that nothing is drawn again for it */
  const said = Object.entries(m.parts)
  const parts = (said.length ? { ...was.parts } : was.parts) as Record<string, unknown>
  for (const [k, v] of said) {
    if (v === null) delete parts[k]
    else parts[k] = v
  }
  return {
    v: 1,
    generated: m.generated,
    feeds: [...feeds.values()],
    items: m.items.length ? [...items.values()].sort((a, b) => b.t.localeCompare(a.t)).slice(0, 400) : was.items,
    parts: parts as Parts,
  }
}

/* what the map stands on: the state before, unless a part of the map, a feed's state or the line itself changed. A beat every 15 seconds
   would otherwise draw the whole page again */
export function steady(was: Lane | null, next: Lane | null): Lane | null {
  if (!was || !next || was.lost !== next.lost || was.live.parts !== next.live.parts) return next
  const states = (l: Lane) => l.live.feeds.map(f => f.id + f.status).join()
  return states(was) === states(next) ? was : next
}

/* ---------------------------------------------------------------- the line */
let state: Lane | null = null,
  still: Lane | null = null,
  ws: WebSocket | null = null,
  timer = 0,
  fails = 0,
  polled = 0,
  hidden = 0
const readers = new Set<() => void>()
const say = (next: Lane | null) => {
  still = steady(still, next)
  state = next
  for (const f of readers) f()
}
function got(m: Message) {
  const live = take(state?.live ?? null, m)
  if (live) say({ live, heard: Date.now(), lost: false })
}
function open() {
  if (ws || document.hidden) return
  const s = new WebSocket(LANE_URL.replace(/^http/, 'ws') + '/ws')
  ws = s
  s.onmessage = e => {
    fails = 0
    try {
      got(JSON.parse(String(e.data)) as Message)
    } catch {
      s.close()
    }
  }
  s.onclose = () => {
    if (ws !== s) return
    ws = null
    fails++
  }
}
/* where a network lets no socket through, the same data as a file, once a minute */
async function poll() {
  polled = Date.now()
  try {
    const r = await fetch(LANE_URL + '/live.json')
    if (r.ok) got({ m: 'all', ...((await r.json()) as Live) })
  } catch {
    /* the card says how long ago the line last spoke */
  }
}
let next = 0
function tick() {
  const now = Date.now()
  if (document.hidden) {
    /* a tab left open in the background for five minutes lets go: every open line costs a part of the day's free allowance */
    hidden ||= now
    if (now - hidden > 5 * 60_000 && ws) {
      const s = ws
      ws = null
      s.close()
    }
    return
  }
  hidden = 0
  if (state && !state.lost && now - state.heard > LOST) {
    say({ ...state, lost: true })
    const s = ws
    ws = null
    fails++
    s?.close()
  }
  if (!ws && now >= next) {
    next = now + Math.min(5 * 60_000, 5000 * 2 ** Math.min(fails, 6))
    open()
  }
  if (fails >= 2 && now - polled > 60_000) void poll()
}
const seen = () => {
  if (!document.hidden) {
    next = 0
    tick()
  }
}
function read(f: () => void) {
  readers.add(f)
  if (readers.size === 1 && laneOn) {
    timer = window.setInterval(tick, 5000)
    document.addEventListener('visibilitychange', seen)
    tick()
  }
  return () => {
    readers.delete(f)
    if (readers.size) return
    clearInterval(timer)
    document.removeEventListener('visibilitychange', seen)
    const s = ws
    ws = null
    s?.close()
  }
}
/* null: switched off, or nothing heard yet */
export const useLiveLane = () => useSyncExternalStore(read, () => state)
/* the same for the map and its marks, which need no beat */
export const useLiveLaneMap = () => useSyncExternalStore(read, () => still)

/* ---------------------------------------------------------------- what it adds to the map */
/* a mark of the live lane: every kind has the same few facts, so one page draws them all */
export type LaneMark = {
  ll: LonLat
  id: string
  title: string
  line: string
  t: string
  src: string
  url?: string
  /* sounding or flying now, against one that has stood for days */
  now: boolean
  facts: [string, string][]
  note?: string
}
const OFFICIAL = 'This page can be late or wrong. Where you are, follow the official alert app first.'
const list = (xs: string[], most = 12) =>
  xs.length <= most ? xs.join(', ') : `${xs.slice(0, most).join(', ')} and ${xs.length - most} more`
const days = (from: string, now: number) => Math.floor((now - Date.parse(from)) / 864e5)
const sirenMark = (s: Siren): LaneMark | [] =>
  !s.ll
    ? []
    : {
        ll: s.ll,
        id: s.id,
        title: s.threat,
        line: list(
          s.places.map(p => p.n),
          3,
        ),
        t: s.t,
        src: 'Home Front Command, by Tzeva Adom',
        url: 'https://www.tzevaadom.co.il/en/',
        now: true,
        facts: [['Where', list(s.places.map(p => p.n))]],
        note: OFFICIAL,
      }
const raidMark = (r: Raid, now: number): LaneMark | [] =>
  !r.ll
    ? []
    : {
        /* one oblast can have a new alert and one that has stood for months: the old one stands a little apart */
        ll: r.standing ? [r.ll[0] + 0.45, r.ll[1] - 0.3] : r.ll,
        id: r.id,
        title: `${r.kind} alert, ${r.n}`,
        line: r.standing ? `Standing for ${days(r.since, now)} days` : r.whole ? 'The whole oblast' : list(r.places, 3),
        t: r.since,
        src: 'alerts.in.ua',
        url: 'https://alerts.in.ua/en',
        now: !r.standing,
        facts: [['Where', r.whole ? 'The whole oblast' : list(r.places)]],
        note: OFFICIAL,
      }
/* how many places the sirens of the last ten minutes named */
const townsIn = (p: Parts) => new Set((p.sirens ?? []).flatMap(s => s.places.map(x => x.n))).size
export function laneMarks({ parts: p, feeds }: Pick<Live, 'parts' | 'feeds'>, now = Date.now()) {
  /* what the Layers panel says of each; one whose feeds are down says that, never a nought */
  const says = (ids: string[], what: string) =>
    ids.every(id => ['down', 'off'].includes(feeds.find(f => f.id === id)?.status ?? 'down'))
      ? 'Not being read now'
      : what
  const n = (k: number, one: string, many = one + 's') => `${k} ${k === 1 ? one : many}`
  const fresh = (p.raids ?? []).filter(r => !r.standing).length,
    towns = townsIn(p)
  return {
    mil: !!p.mil,
    says: {
      sirens: says(
        ['sirens', 'raids'],
        `${towns ? `Sounding in ${n(towns, 'place')} in Israel` : 'None sounding in Israel'}, ${n(fresh, 'new alert')} in Ukraine`,
      ),
      hot: says(['heat'], `${n((p.heat ?? []).length, 'place')}, cause unknown`),
      fighting: says(['events'], `${n((p.events ?? []).length, 'place')} that two or more articles name`),
    },
    siren: [...(p.sirens ?? []).flatMap(sirenMark), ...(p.raids ?? []).flatMap(r => raidMark(r, now))],
    hot: (p.heat ?? []).map((h): LaneMark => ({
      ll: h.ll,
      id: `${h.ll[0]},${h.ll[1]},${h.first}`,
      title: 'Heat, cause unknown',
      line: `${h.frp} megawatts, seen ${h.n} times`,
      t: h.t,
      src: 'NASA FIRMS, from geostationary satellites',
      url: `https://firms.modaps.eosdis.nasa.gov/map/#d:24hrs;@${h.ll[0]},${h.ll[1]},9.0z`,
      now: true,
      facts: [
        ['Strongest', `${h.frp} megawatts`],
        ['Times seen', String(h.n)],
      ],
      note: 'A satellite saw something hot, away from known flares and plants. It cannot say whether it is a strike, a field or a factory, and the spot can be 5 km off.',
    })),
    fight: (p.events ?? []).map((e): LaneMark => ({
      ll: e.ll,
      id: `${e.ll[0]},${e.ll[1]}`,
      title: `${e.kind} in the news, ${e.n.split(',')[0]}`,
      line: `${e.articles} articles in six hours`,
      t: e.t,
      src: 'GDELT',
      url: e.url,
      now: true,
      facts: [['Articles', String(e.articles)]],
      note: 'A machine reads the news and guesses the place. It can take an old story, or the wrong town, for a new event.',
    })),
  }
}
export type LaneMarks = ReturnType<typeof laneMarks>
/* kept with the parts it was made from, so the map and an open page share one */
const made = new WeakMap<object, LaneMarks>()
export function marksIn(lane: Lane | null): LaneMarks | undefined {
  if (!lane || lane.lost) return undefined
  const kept = made.get(lane.live.parts) ?? laneMarks(lane.live)
  made.set(lane.live.parts, kept)
  return kept
}

/* the build's map with the aircraft and the ships where they are now. The build's own stay where the lane has none */
let last: { map: LiveMap; parts: Parts; out: LiveMap } | null = null
export function mapNow(map: LiveMap | undefined, lane: Lane | null): LiveMap | undefined {
  const parts = lane && !lane.lost ? lane.live.parts : null
  if (!map || !parts) return map
  if (last?.map !== map || last.parts !== parts) last = { map, parts, out: withLane(map, parts) }
  return last.out
}
export function withLane(map: LiveMap, p: Parts): LiveMap {
  if (!p.mil && !p.ships) return map
  const out = { ...map }
  if (p.mil) {
    const type = (a: Aircraft) => ({ ...a, hex: a.hex || undefined })
    const hex = new Set(p.mil.map(a => a.hex))
    out.aircraft = p.mil.filter(a => !a.emergency).map(type)
    out.squawks = [...p.mil.filter(a => a.emergency).map(type), ...map.squawks.filter(a => !a.hex || !hex.has(a.hex))]
  }
  if (p.ships) {
    const now = new Map(p.ships.map(s => [s.name.toUpperCase(), s]))
    const moved = map.ships.map((s): MapShip => {
      const x = now.get(s.name.toUpperCase())
      if (!x) return s
      now.delete(s.name.toUpperCase())
      return { ...s, ll: x.ll, spd: x.spd ?? s.spd }
    })
    out.ships = [...moved, ...[...now.values()].map(({ t: _, mmsi: __, ...s }): MapShip => s)]
  }
  return out
}

/* a short stable name for a text (FNV-1a), the same as the collector's */
export function hashOf(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

/* ---------------------------------------------------------------- in words */
/* "just now", "4 min", "3 h", "2 d" */
export function ago(t: string, now: number): string {
  const m = Math.max(0, Math.floor((now - Date.parse(t)) / 60_000))
  return m < 1
    ? 'just now'
    : m < 60
      ? `${m} min`
      : m < 48 * 60
        ? `${Math.floor(m / 60)} h`
        : `${Math.floor(m / 1440)} d`
}
export const WORDS = new Set<Item['kind']>(['headline', 'report'])
/* what instruments and authorities say, and what the newspapers say, each with the newest first; of one theatre when it is named */
export function split(items: Item[], th?: string): { told: Item[]; written: Item[] } {
  const mine = th ? items.filter(i => i.th === th) : items
  return { told: mine.filter(i => !WORDS.has(i.kind)), written: mine.filter(i => WORDS.has(i.kind)) }
}
export type Glance = { id: string; name: string; says: string; hot: boolean }
/* the four things to know at a glance. A feed that is late or down says since when, in place of a number */
export function glance(live: Live, now: number): Glance[] {
  const feed = (id: string) => live.feeds.find(f => f.id === id)
  const of = (id: string, name: string, value: () => [string, boolean]): Glance[] => {
    const f = feed(id)
    if (!f || f.status === 'off') return []
    if (f.status === 'down')
      return [
        {
          id,
          name,
          says: f.ok ? `not read for ${ago(f.ok, now).replace('just now', 'a moment')}` : 'not read yet',
          hot: false,
        },
      ]
    const [says, hot] = value()
    return [{ id, name, says, hot }]
  }
  const p = live.parts
  return [
    ...of('sirens', 'Sirens in Israel', () => {
      const n = townsIn(p)
      return n ? [`${n} ${n === 1 ? 'place' : 'places'}, last 10 min`, true] : ['none sounding', false]
    }),
    ...of('raids', 'Air raids in Ukraine', () => {
      const n = new Set((p.raids ?? []).filter(r => !r.standing && r.kind === 'Air raid').map(r => r.n)).size
      return [n ? `${n} ${n === 1 ? 'oblast' : 'oblasts'} under alert` : 'no new alert', n > 0]
    }),
    ...of('mil', 'Military aircraft', () => [
      `${(p.mil ?? []).filter(a => a.alt !== 0).length} heard in the air`,
      false,
    ]),
    ...of('prices', 'Brent oil', () => {
      const q = p.quotes?.find(x => x.id === 'brent')
      return [
        q
          ? `$${q.px.toFixed(1)}${q.day != null ? `, ${q.day > 0 ? '+' : q.day < 0 ? '−' : ''}${Math.abs(q.day)}% in a day` : ''}`
          : 'no price',
        Math.abs(q?.day ?? 0) >= 5,
      ]
    }),
  ]
}
/* what makes the build's own GPS numbers mislead while it lasts */
export const storm = ({ parts: p }: Pick<Live, 'parts'>): string | undefined =>
  (p.kp?.kp ?? 0) >= 5 ? 'A solar storm is under way. It alone can make GPS poor.' : undefined
/* the one thing a closed panel's bar says of the lane: sirens that sound now */
export function sounding(lane: Lane | null, now = Date.now()): string | undefined {
  const g = lane && !lane.lost ? glance(lane.live, now).find(g => g.id === 'sirens' && g.hot) : null
  return g ? `Sirens in Israel: ${g.says}` : undefined
}
/* "22 of 24 feeds live", and the ones that are not */
export function feedsSay(feeds: FeedState[]): { live: number; of: number; not: FeedState[] } {
  const on = feeds.filter(f => f.status !== 'off')
  return { live: on.filter(f => f.status === 'live').length, of: on.length, not: on.filter(f => f.status !== 'live') }
}
