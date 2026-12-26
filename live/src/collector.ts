/* The one object that is awake all day: every 15 seconds it reads the feeds that are due, keeps what it learned and tells every
   open app what changed. Nothing here is Kestrel's score: the levels come from the build alone. */
import { DurableObject } from 'cloudflare:workers'
import * as alarms from './alarms.ts'
import { Book, type State, empty } from './book.ts'
import { type Ctx, type Feed, type Keys, Refused } from './feeds.ts'
import * as sea from './sea.ts'
import type { Item, Message, Parts, Ship } from './types.ts'
import { iso } from './util.ts'

export type Env = Keys & {
  LIVE: DurableObjectNamespace<Collector>
  /* "trial": only /health answers. "on": the app may read it. Anything else: the lane is off and nothing is read */
  LANE?: string
  APP_ORIGINS?: string
}
const ROUND = 15_000,
  TIMEOUT = 10_000,
  SAVE = 60_000
const AGENT = 'Mozilla/5.0 (compatible; live-map-collector/1.0)'
const MB = 1_000_000

/* one outgoing stream: opened again when it falls, waiting longer each time */
type Stream = {
  ws?: WebSocket
  next: number
  fails: number
  opened?: number
  heard: number
  last?: number
  err?: string
  falls: number
  lasted?: number // seconds the last one stayed open
}

export class Collector extends DurableObject<Env> {
  private book!: Book
  private cities?: alarms.Cities
  private memo: Ctx['memo'] = new Map()
  private saved: Record<string, string> = {}
  private savedAt = 0
  private rows = 0
  private load = { rows: 0, asked: 0, heard: 0, calls: 0 } // since the last round, for the day's record
  private born = Date.now()
  private lastRound = 0
  private ships = new Map<string, Ship>()
  private moved = false
  private streams: Record<'sirens' | 'ships', Stream> = {
    sirens: { next: 0, fails: 0, heard: 0, falls: 0 },
    ships: { next: 0, fails: 0, heard: 0, falls: 0 },
  }
  private awake?: ReturnType<typeof setTimeout>

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    void ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS kept (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID')
      const kept: Record<string, string> = {}
      for (const r of ctx.storage.sql.exec<{ k: string; v: string }>('SELECT k, v FROM kept')) kept[r.k] = r.v
      const s = empty() as unknown as Record<string, unknown>
      for (const k of Object.keys(s)) if (kept[k]) s[k] = JSON.parse(kept[k])
      this.saved = kept
      this.book = new Book(s as unknown as State, env)
      if (kept.cities) this.cities = JSON.parse(kept.cities) as alarms.Cities
      for (const x of (this.book.s.parts['ships/'] as Ship[] | undefined) ?? []) this.ships.set(x.mmsi, x)
      const run = JSON.parse(kept.run ?? '{"starts":0}') as { starts: number }
      this.keep('run', JSON.stringify({ starts: run.starts + 1, since: iso(this.born) }))
    })
  }

  // ---- storage: a few rows, written only when they changed. The free plan allows 100,000 a day ----
  private keep(k: string, v: string) {
    if (this.saved[k] === v) return
    if (v.length > 1.9 * MB) return void console.error(`${k} is too large to keep`)
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO kept (k, v) VALUES (?, ?)', k, v)
    this.saved[k] = v
    this.rows++
    this.load.rows++
  }
  private save(now: number, force = false) {
    if (!force && now - this.savedAt < SAVE) return
    this.savedAt = now
    for (const [k, v] of Object.entries(this.book.s)) this.keep(k, JSON.stringify(v))
  }

  // ---- the round ----
  async poke() {
    if (this.lane() === 'off') return
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now())
  }
  private lane = () => (this.env.LANE === 'on' || this.env.LANE === 'trial' ? this.env.LANE : 'off')

  async alarm() {
    if (this.lane() === 'off') return
    const began = Date.now()
    /* the next round is booked first, so an error in this one can't end the day */
    await this.ctx.storage.setAlarm(began + ROUND)
    this.rows++
    this.load.rows++
    this.load.calls++
    clearTimeout(this.awake)
    this.awake = setTimeout(() => {}, 2 * ROUND) // keeps the memory between rounds
    this.lastRound = began
    const before = this.shown(began)
    const due = this.book.due(began)
    const fresh = (await Promise.all([this.listen(), ...due.map(d => this.read(d.f, d.sub))])).flat()
    const now = Date.now()
    if (this.moved) {
      this.moved = false
      this.book.s.parts['ships/'] = [...this.ships.values()]
    }
    this.book.tick(now)
    for (const [k, v] of Object.entries(this.load)) this.book.count({ key: `load.${k}`, v, how: 'sum' }, now)
    this.load = { rows: 0, asked: 0, heard: 0, calls: 0 }
    this.save(now)
    this.tell(before, fresh, new Set(due.map(d => d.f.id)), now)
  }

  private ctxFor(): Ctx {
    return {
      now: Date.now(),
      env: this.env,
      memo: this.memo,
      often: this.book.often,
      cities: () => this.cities,
      keepCities: c => {
        this.cities = c
        this.keep('cities', JSON.stringify(c))
      },
      since: (feed, sub = '') => this.book.mark(feed, sub).ok,
      had: this.book.filesRead,
      get: async (url, init) => {
        this.load.asked++
        const r = await fetch(url, {
          ...init,
          headers: { 'User-Agent': AGENT, ...(init?.headers as Record<string, string>) },
          signal: AbortSignal.timeout(TIMEOUT),
        })
        if (!r.ok) {
          await r.body?.cancel()
          throw new Refused(r.status, Number(r.headers.get('Retry-After')) || undefined)
        }
        return r
      },
    }
  }
  private async read(f: Feed, sub: string): Promise<Item[]> {
    try {
      const r = await f.read(this.ctxFor(), sub)
      if (f.id === 'ships') r.part = this.fleet(r.part as Ship[])
      return this.book.took(f, sub, r, Date.now())
    } catch (e) {
      /* an address can hold a key (FIRMS), so an error is told by its kind and never with the address */
      const err =
        e instanceof Refused
          ? e.message
          : e instanceof Error
            ? e.name === 'TimeoutError'
              ? 'no answer in 10 s'
              : e.message.replace(/https?:\/\/\S+/g, 'the address')
            : 'failed'
      if (e instanceof Refused && (e.status === 401 || e.status === 403)) this.memo.clear()
      this.book.failed(f, sub, err, Date.now(), e instanceof Refused ? e.after : 0)
      return []
    }
  }

  // ---- the streams ----
  private async listen(): Promise<Item[]> {
    await Promise.all([
      this.open('sirens', 'https://ws.tzevaadom.co.il/socket?platform=WEB', { Origin: 'https://www.tzevaadom.co.il' }),
      this.env.AISSTREAM_API_KEY && this.ships.size
        ? this.open(
            'ships',
            'https://stream.aisstream.io/v0/stream',
            {},
            sea.subscription(this.env.AISSTREAM_API_KEY, [...this.ships.values()]),
          )
        : undefined,
    ])
    return []
  }
  private async open(id: 'sirens' | 'ships', url: string, headers: Record<string, string>, hello?: string) {
    const s = this.streams[id],
      now = Date.now()
    if (s.ws || now < s.next) return
    const fell = (why: string) => {
      if (s.ws) {
        s.falls++
        s.lasted = Math.round((Date.now() - s.opened!) / 1000)
        if (s.lasted > 60) s.fails = -1 // it worked, so it is called back in the next round
      }
      delete s.ws
      s.err = why
      s.fails++
      s.next = Date.now() + Math.min(30 * 60_000, ROUND * 2 ** Math.min(s.fails, 7))
    }
    /* the clock is for opening only: a signal that fires later would close the open socket */
    const give = new AbortController(),
      clock = setTimeout(() => give.abort(), TIMEOUT)
    try {
      const r = await fetch(url, {
        headers: { Upgrade: 'websocket', 'User-Agent': AGENT, ...headers },
        signal: give.signal,
      })
      clearTimeout(clock)
      const ws = r.webSocket
      if (!ws) {
        await r.body?.cancel()
        return fell(`HTTP ${r.status}`)
      }
      ws.binaryType = 'arraybuffer' // or a binary message, as aisstream sends, comes as a Blob that can't be read at once
      ws.accept()
      s.ws = ws
      s.opened = now
      delete s.err
      ws.addEventListener('message', e => {
        s.heard++
        this.load.heard++
        s.last = Date.now()
        const text = typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data as ArrayBuffer)
        if (id === 'sirens') this.sirenHeard(text)
        else {
          const x = sea.heard(text, this.ships, Date.now())
          if (x) {
            this.ships.set(x.mmsi, x)
            this.moved = true
          }
        }
      })
      ws.addEventListener('close', e => s.ws === ws && fell(`closed (${e.code})`))
      ws.addEventListener('error', () => s.ws === ws && fell('error'))
      if (hello) ws.send(hello)
    } catch (e) {
      clearTimeout(clock)
      fell(give.signal.aborted ? 'no answer in 10 s' : 'could not open')
    }
  }
  /* a siren goes out the moment it is heard, not at the next round */
  private sirenHeard(text: string) {
    const found = alarms.streamed(text)
    if (!found.length || !this.cities) return
    const now = Date.now(),
      before = this.shown(now)
    this.tell(before, this.book.streamed(alarms.sirens(found, this.cities, now), now), new Set(['sirens']), now)
  }
  /* the hourly list of ships to follow: a position heard since then stands, and a changed list is asked for anew */
  private fleet(list: Ship[]): Ship[] {
    const next = new Map(
      list
        .map(s => [s.mmsi, s] as const)
        .map(([m, s]) => [m, (this.ships.get(m)?.t ?? '') > s.t ? this.ships.get(m)! : s]),
    )
    const changed = next.size !== this.ships.size || [...next.keys()].some(m => !this.ships.has(m))
    this.ships = next
    const s = this.streams.ships
    if (changed && s.ws) {
      const ws = s.ws
      delete s.ws
      s.next = 0
      s.fails = -1
      ws.close(1000)
    }
    return [...next.values()]
  }

  // ---- the open apps ----
  private last: Record<string, string> = {}
  private shown = (now: number) => {
    const feeds = Object.fromEntries(this.book.feeds.map(f => [f.id, this.book.status(f, now)]))
    return feeds
  }
  private tell(before: Record<string, string>, items: Item[], read: Set<string>, now: number) {
    const parts: Record<string, unknown> = {}
    for (const name of new Set(this.book.feeds.flatMap(f => f.part ?? []))) {
      const p = this.book.part(name, now),
        text = JSON.stringify(p)
      if (this.last[name] === text) continue
      this.last[name] = text
      parts[name] = p
    }
    const socks = this.ctx.getWebSockets()
    if (!socks.length) return
    const feeds = this.book.feeds
      .filter(f => read.has(f.id) || this.book.status(f, now) !== before[f.id])
      .map(f => this.book.state(f, now))
    const m: Message =
      feeds.length || items.length || Object.keys(parts).length
        ? { m: 'patch', generated: iso(now), feeds, items, parts: parts as Parts }
        : { m: 'beat', generated: iso(now) }
    const text = JSON.stringify(m)
    for (const ws of socks) {
      try {
        ws.send(text)
      } catch {
        ws.close(1011)
      }
    }
  }

  async fetch(req: Request): Promise<Response> {
    this.load.calls++
    await this.poke()
    const url = new URL(req.url),
      now = Date.now()
    const json = (x: unknown, age = 0) =>
      Response.json(x, { headers: { 'Cache-Control': age ? `public, max-age=${age}` : 'no-store' } })
    if (url.pathname === '/health') return json(this.health(now))
    if (url.pathname === '/live.json') {
      const { m: _, ...live } = this.book.all(now)
      return json(live, 15)
    }
    if (url.pathname === '/totals.json') {
      const t = this.book.totals(url.searchParams.get('day') ?? '')
      return t ? json(t, 300) : Response.json({ error: 'no such day' }, { status: 404 })
    }
    if (url.pathname === '/ws') {
      if (this.ctx.getWebSockets().length >= 1000) return new Response('Full, read /live.json', { status: 503 })
      const pair = new WebSocketPair()
      this.ctx.acceptWebSocket(pair[1])
      pair[1].send(JSON.stringify(this.book.all(now)))
      return new Response(null, { status: 101, webSocket: pair[0] })
    }
    return new Response('Not found', { status: 404 })
  }
  /* an app has nothing to say: a message costs a part of the day's allowance, so one that talks is hung up on */
  webSocketMessage(ws: WebSocket) {
    ws.close(1008, 'read only')
  }
  webSocketClose(ws: WebSocket, code: number) {
    ws.close(code === 1005 || code === 1006 ? 1000 : code)
  }

  private health(now: number) {
    const run = JSON.parse(this.saved.run ?? '{}') as { starts?: number }
    const days = Object.fromEntries(
      Object.keys(this.book.s.days)
        .sort()
        .slice(-3)
        .map(d => {
          const t = this.book.totals(d)!
          const load = Object.fromEntries(
            Object.entries(t.nums).flatMap(([k, x]) => (k.startsWith('load.') ? [[k.slice(5), x.sum]] : [])),
          )
          return [d, { rounds: t.rounds, gap: t.gap, live: t.live, load }]
        }),
    )
    const streams = Object.fromEntries(
      Object.entries(this.streams).map(([k, s]) => [
        k,
        {
          open: !!s.ws,
          heard: s.heard,
          falls: s.falls,
          lasted: s.lasted,
          last: s.last ? iso(s.last) : undefined,
          err: s.err,
        },
      ]),
    )
    const sizes = Object.fromEntries(Object.entries(this.saved).map(([k, v]) => [k, v.length]))
    return {
      ok: now - this.lastRound < 4 * ROUND,
      lane: this.lane(),
      now: iso(now),
      round: this.lastRound ? iso(this.lastRound) : null,
      awake: iso(this.born),
      starts: run.starts,
      rows: this.rows,
      apps: this.ctx.getWebSockets().length,
      feeds: this.book.feeds
        .map(f => [this.book.state(f, now), this.book.behind(f, now)] as const)
        .map(([{ id, status, ok, at, err }, not]) => ({ id, status, ok, at, err, ...(not.length ? { not } : {}) })),
      streams,
      items: this.book.s.items.length,
      days,
      sizes,
    }
  }
}
