/* What the collector knows, with no Cloudflare in it, so a test can run a whole day in a moment: when each feed was last read, the
   last good answer of each, the log of what happened, and the day's numbers. A feed that stopped answering loses its part of the
   live file: an empty map must never be mistaken for a quiet one. */
import { SIREN_MS, raidNews } from './alarms.ts'
import { FEEDS, type Feed, type Keys } from './feeds.ts'
import type { Count, FeedState, Item, Message, Odds, Parts, Raid, Reading, Siren, Status } from './types.ts'
import { day, iso } from './util.ts'
import { EVENT_MS, type NewsRow, newsPlaces, sameQuake } from './world.ts'

const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR

type Mark = { ok?: number; at?: number; err?: string; fails: number; next: number }
type Sum = { n: number; sum: number; lo: number; hi: number }
type Tally = {
  ticks: number
  last?: number
  gap?: number // the longest silence between two rounds, in seconds
  live: Record<string, number>
  seen: Record<string, number>
  nums: Record<string, Sum & { how: Count['how'] }>
}
export type State = {
  v: 1
  marks: Record<string, Mark> // "feed/sub"
  parts: Record<string, unknown>
  items: Item[]
  days: Record<string, Tally>
  burn: Record<string, string[]> // the cells the satellites saw burning, by day
}
export const empty = (): State => ({ v: 1, marks: {}, parts: {}, items: [], days: {}, burn: {} })

const KEEP: Partial<Record<Item['feed'], number>> = { embassy: 7 * DAY, netblocks: 3 * DAY }
const PER_FEED = 80,
  MOST = 400
const KEEP_DAYS = 40,
  KEEP_BURN = 14
/* a feed the source itself lets go stale: how old its newest data may be before "live" would be a lie */
const STALE: Record<string, number> = {
  ships: 3 * HOUR,
  heat: 3 * HOUR,
  events: HOUR,
  'events/translated': 4 * HOUR, // it comes about an hour after the English one, and later on some days
  kp: HOUR,
  rial: HOUR,
}
/* the parts of these are one instrument: a part with nothing in it is not old while another has something new */
const ONE = new Set(['heat'])

export class Book {
  s: State
  feeds: Feed[]
  env: Keys
  constructor(s: State, env: Keys, feeds: Feed[] = FEEDS) {
    this.s = s
    this.env = env
    this.feeds = feeds
    /* what is kept of a feed that is no longer read */
    for (const o of [s.marks, s.parts])
      for (const k of Object.keys(o)) if (!feeds.some(f => k.startsWith(`${f.id}/`))) delete o[k]
  }

  subs = (f: Feed) => f.subs ?? ['']
  off = (f: Feed) => (f.keys ?? []).some(k => !this.env[k])
  mark = (f: string, sub: string): Mark => (this.s.marks[`${f}/${sub}`] ??= { fails: 0, next: 0 })

  /* what to read now: the quickest feeds first, and only a few parts of one feed at a time, so a start is not a burst */
  due(now: number, most = 12): { f: Feed; sub: string }[] {
    const out: { f: Feed; sub: string }[] = []
    for (const f of [...this.feeds].sort((a, b) => a.every - b.every)) {
      if (this.off(f)) continue
      const ready = this.subs(f)
        .map(sub => ({ f, sub, next: this.mark(f.id, sub).next }))
        .filter(x => x.next <= now)
        .sort((a, b) => a.next - b.next)
      out.push(...ready.slice(0, f.burst ?? 1))
    }
    return out.slice(0, most)
  }

  failed(f: Feed, sub: string, err: string, now: number, after = 0) {
    const m = this.mark(f.id, sub)
    m.fails++
    m.err = err.slice(0, 120)
    const wait = Math.min(pace(f, sub) * 2 ** Math.min(m.fails - 1, 6), Math.max(HOUR, pace(f, sub)))
    m.next = now + Math.max(wait, after * 1000)
  }

  /* one good read into the book; the items that are new or changed */
  took(f: Feed, sub: string, r: Reading & { cells?: Map<string, Set<string>> }, now: number): Item[] {
    const m = this.mark(f.id, sub)
    m.ok = now
    m.fails = 0
    m.next = now + pace(f, sub)
    delete m.err
    if (r.at !== undefined) m.at = r.at
    const key = `${f.id}/${sub}`,
      was = this.s.parts[key]
    const items = [...(r.items ?? [])]
    if (f.id === 'raids') {
      /* an alert keeps its first hour while any of its districts is still under it */
      for (const x of r.part as Raid[])
        x.since = [x.since, ((was as Raid[]) ?? []).find(o => o.id === x.id)?.since ?? x.since].sort()[0]!
      const { began, ended } = raidNews((was as Raid[]) ?? [], r.part as Raid[])
      items.push(...began, ...this.end(ended, now))
    }
    if (f.id === 'outages') {
      const is = new Set(items.map(i => i.id))
      const over = this.s.items.filter(i => i.feed === 'outages' && !i.end && !is.has(i.id)).map(i => i.id)
      items.push(...this.end(over, now))
    }
    for (const [d, cells] of r.cells ?? []) {
      const all = new Set([...(this.s.burn[d] ?? []), ...cells])
      this.s.burn[d] = [...all]
    }
    if (f.id === 'events') {
      const part = r.part as NewsRow[],
        is = new Set(part.map(e => e.t))
      const old = ((was as NewsRow[] | undefined) ?? []).filter(e => now - Date.parse(e.t) < EVENT_MS && !is.has(e.t))
      r.part = [...part, ...old].slice(0, 2000)
    }
    if (r.part !== undefined) this.s.parts[key] = r.part
    for (const c of r.counts ?? []) this.count(c, now)
    const fresh = this.log(items, now)
    for (const i of fresh)
      if (!i.end) this.count({ key: `items.${i.feed}${i.th ? `.${i.th}` : ''}`, v: 1, how: 'sum' }, now)
    return fresh
  }

  /* sirens from the stream: they stand beside the checked ones, and the same alert has the same id in both */
  streamed(r: Reading<Siren[]>, now: number): Item[] {
    const old = (this.s.parts['sirens/stream'] as Siren[] | undefined) ?? []
    this.s.parts['sirens/stream'] = [...old.filter(s => now - Date.parse(s.t) < SIREN_MS), ...(r.part ?? [])]
    return this.log(r.items ?? [], now)
  }

  private end(ids: string[], now: number): Item[] {
    const set = new Set(ids)
    return this.s.items.filter(i => set.has(i.id) && !i.end).map(i => ({ ...i, end: iso(now) }))
  }

  filesRead = (sub: string) => new Set(((this.s.parts[`events/${sub}`] as NewsRow[] | undefined) ?? []).map(e => e.t))
  often = (): Set<string> => {
    const days = Object.keys(this.s.burn).sort().slice(0, -1),
      n = new Map<string, number>()
    for (const d of days) for (const c of this.s.burn[d]!) n.set(c, (n.get(c) ?? 0) + 1)
    return new Set([...n].filter(([, k]) => k >= 2).map(([c]) => c))
  }

  private log(items: Item[], now: number): Item[] {
    const by = new Map(this.s.items.map(i => [i.id, i])),
      fresh: Item[] = []
    for (const i of items) {
      const old = by.get(i.id)
      if (now - Date.parse(i.t) > (KEEP[i.feed] ?? 2 * DAY)) continue
      if (old) {
        /* a source may correct itself, or say that it is over; a headline stays with the outlet that had it first */
        if (i.feed === 'news' || (old.title === i.title && old.end === i.end)) continue
      } else if (i.kind === 'quake' && this.s.items.some(o => o.feed !== i.feed && sameQuake(o, i))) continue
      const x = JSON.parse(JSON.stringify(i)) as Item
      by.set(i.id, x)
      fresh.push(x)
    }
    if (fresh.length) this.s.items = [...by.values()].sort((a, b) => b.t.localeCompare(a.t))
    return fresh
  }

  count(c: Count, now: number) {
    const t = this.tally(now),
      x = (t.nums[c.key] ??= { n: 0, sum: 0, lo: c.v, hi: c.v, how: c.how })
    x.n++
    x.sum = Math.round((x.sum + c.v) * 1000) / 1000
    x.lo = Math.min(x.lo, c.v)
    x.hi = Math.max(x.hi, c.v)
  }
  tally = (now: number): Tally => (this.s.days[day(now)] ??= { ticks: 0, live: {}, seen: {}, nums: {} })

  /* once a round: how long each feed was live today, and the old things put away */
  tick(now: number) {
    const t = this.tally(now)
    t.ticks++
    if (t.last) t.gap = Math.max(t.gap ?? 0, Math.round((now - t.last) / 1000))
    t.last = now
    for (const f of this.feeds) {
      const st = this.status(f, now)
      if (st === 'off') continue
      t.seen[f.id] = (t.seen[f.id] ?? 0) + 1
      if (st === 'live') t.live[f.id] = (t.live[f.id] ?? 0) + 1
    }
    const n: Record<string, number> = {}
    this.s.items = this.s.items
      .filter(i => now - Date.parse(i.t) <= (KEEP[i.feed] ?? 2 * DAY) && (n[i.feed] = (n[i.feed] ?? 0) + 1) <= PER_FEED)
      .slice(0, MOST)
    drop(this.s.days, day(now - KEEP_DAYS * DAY))
    drop(this.s.burn, day(now - KEEP_BURN * DAY))
  }

  private subStatus(f: Feed, sub: string, now: number): Status {
    const m = this.mark(f.id, sub),
      every = pace(f, sub)
    if (m.ok === undefined) return 'down'
    const age = now - m.ok
    if (age > Math.max(6 * every, 5 * MIN)) return 'down'
    if (age > 2.5 * every + 30_000) return 'late'
    const old = STALE[`${f.id}/${sub}`] ?? STALE[f.id],
      at = ONE.has(f.id) ? this.newest(f) : m.at
    return old && at && now - at > old ? 'late' : 'live'
  }
  private newest = (f: Feed) => Math.max(0, ...this.subs(f).map(s => this.mark(f.id, s).at ?? 0))
  /* the parts that keep a feed from being whole, for whoever looks after it */
  behind = (f: Feed, now: number): string[] =>
    this.off(f) ? [] : this.subs(f).filter(s => s && this.subStatus(f, s, now) !== 'live')
  /* a feed read in parts is live while four fifths of the parts are, and down when more than half are */
  status(f: Feed, now: number): Status {
    if (this.off(f)) return 'off'
    const all = this.subs(f).map(s => this.subStatus(f, s, now))
    const n = (s: Status) => all.filter(x => x === s).length / all.length
    return n('live') >= 0.8 ? 'live' : n('down') > 0.5 || n('down') === 1 ? 'down' : 'late'
  }
  state(f: Feed, now: number): FeedState {
    const ms = this.subs(f).map(s => this.mark(f.id, s))
    const ok = Math.max(0, ...ms.map(m => m.ok ?? 0)),
      at = this.newest(f)
    const x: FeedState = {
      id: f.id,
      label: f.label,
      src: f.src,
      url: f.url,
      every: f.every,
      status: this.status(f, now),
    }
    if (ok) x.ok = iso(ok)
    if (at) x.at = iso(at)
    const bad = x.status === 'off' ? [] : ms.filter(m => m.err)
    if (bad.length) x.err = ms.length > 1 ? `${bad.length} of ${ms.length}: ${bad[0]!.err}` : bad[0]!.err
    return x
  }

  part(name: string, now: number): Parts[keyof Parts] | null {
    const from = this.feeds.filter(f => f.part === name && !['down', 'off'].includes(this.status(f, now)))
    const all = from.flatMap(f =>
      this.subs(f)
        .filter(s => this.subStatus(f, s, now) !== 'down')
        .flatMap(s => (this.s.parts[`${f.id}/${s}`] === undefined ? [] : [this.s.parts[`${f.id}/${s}`]])),
    )
    if (name === 'sirens' && from.length) all.push((this.s.parts['sirens/stream'] as Siren[] | undefined) ?? [])
    if (!all.length) return null
    if (!Array.isArray(all[0])) return all[0] as Parts['kp']
    const rows = all.flat() as unknown[]
    if (name === 'sirens') {
      const by = new Map((rows as Siren[]).filter(s => now - Date.parse(s.t) < SIREN_MS).map(s => [s.id, s]))
      return [...by.values()].sort((a, b) => b.t.localeCompare(a.t))
    }
    if (name === 'odds')
      return [...new Map((rows as Odds[]).map(o => [o.q, o])).values()].sort((a, b) => b.vol - a.vol).slice(0, 40)
    if (name === 'events') return newsPlaces(rows as NewsRow[], now)
    return rows as Parts['mil']
  }
  parts(now: number): Parts {
    const out: Record<string, unknown> = {}
    for (const n of new Set(this.feeds.flatMap(f => f.part ?? []))) {
      const p = this.part(n, now)
      if (p !== null) out[n] = p
    }
    return out as Parts
  }
  all = (now: number): Message & { m: 'all' } => ({
    m: 'all',
    v: 1,
    generated: iso(now),
    feeds: this.feeds.map(f => this.state(f, now)),
    items: this.s.items,
    parts: this.parts(now),
  })

  /* one day's numbers for the build to file. They are a record, not a level */
  totals(d: string) {
    const t = this.s.days[d]
    if (!t) return undefined
    const r = (x: number) => Math.round(x * 1000) / 1000
    return {
      day: d,
      rounds: t.ticks,
      gap: t.gap ?? 0,
      live: Object.fromEntries(Object.entries(t.seen).map(([f, n]) => [f, r((t.live[f] ?? 0) / n)])),
      nums: Object.fromEntries(
        Object.entries(t.nums).map(([k, x]) => [
          k,
          x.how === 'sum' ? { sum: x.sum, n: x.n } : { mean: r(x.sum / x.n), lo: x.lo, hi: x.hi, n: x.n },
        ]),
      ),
    }
  }
}
export const pace = (f: Feed, sub: string) => (f.pace?.[sub] ?? f.every) * 1000
function drop(o: Record<string, unknown>, before: string) {
  for (const d of Object.keys(o)) if (d < before) delete o[d]
}
