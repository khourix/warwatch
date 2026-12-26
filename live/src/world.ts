/* The rest of the world's instruments: quakes and disasters, outages, airspace notices, heat from space, news events, prices,
   space weather. */
import type { Count, Heat, Item, LonLat, NewsPlace, Odds, Outage, Quote, Reading } from './types.ts'
import {
  T,
  at,
  country,
  day,
  hash,
  isWar,
  iso,
  km,
  link,
  num,
  plain,
  theatreAt,
  theatreIn,
  theatreOf,
  when,
} from './util.ts'

// ---- quakes and disasters ----
type Geo = { features?: { id?: string; geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }[] }
const shown = (mag: number, th?: string) => mag >= 5.5 || (!!th && mag >= 4)
const quakeItem = (
  feed: string,
  src: string,
  id: string,
  mag: number,
  place: string,
  t: number,
  lon: number,
  lat: number,
  url?: string,
): Item => ({
  id: `eq-${id}`,
  feed,
  kind: 'quake',
  t: iso(t),
  title: `Magnitude ${mag.toFixed(1)} earthquake, ${place}`,
  src,
  url,
  ll: at(lon, lat),
  th: theatreAt(lat, lon),
  sev: mag >= 6.5 ? 2 : 1,
})
export function usgs(body: Geo): Reading {
  if (!Array.isArray(body?.features)) throw new Error('no features')
  const items: Item[] = []
  let newest = 0
  for (const f of body.features) {
    const p = f.properties ?? {},
      c = f.geometry?.coordinates as number[] | undefined,
      mag = num(p.mag),
      t = num(p.time)
    if (!c || mag === undefined || t === undefined || p.type !== 'earthquake') continue
    newest = Math.max(newest, t)
    if (shown(mag, theatreAt(c[1]!, c[0]!)))
      items.push(quakeItem('quakes', 'USGS', String(f.id), mag, plain(p.place, 80), t, c[0]!, c[1]!, link(p.url)))
  }
  return { at: newest || undefined, items }
}
export function emsc(body: Geo): Reading {
  if (!Array.isArray(body?.features)) throw new Error('no features')
  const items: Item[] = []
  let newest = 0
  for (const f of body.features) {
    const p = f.properties ?? {},
      lat = num(p.lat),
      lon = num(p.lon),
      mag = num(p.mag),
      t = when(p.time)
    if (lat === undefined || lon === undefined || mag === undefined || t === undefined) continue
    newest = Math.max(newest, t)
    const place = plain(p.flynn_region, 80)
      .toLowerCase()
      .replace(/(^|[\s(-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
    if (shown(mag, theatreAt(lat, lon)))
      items.push(
        quakeItem(
          'emsc',
          'EMSC',
          String(p.unid ?? f.id),
          mag,
          place,
          t,
          lon,
          lat,
          `https://www.seismicportal.eu/eventdetails.html?unid=${encodeURIComponent(String(p.unid ?? ''))}`,
        ),
      )
  }
  return { at: newest || undefined, items }
}
/* two agencies report one quake: the same within a minute and 100 km */
export const sameQuake = (a: Item, b: Item) =>
  a.kind === 'quake' &&
  b.kind === 'quake' &&
  Math.abs(Date.parse(a.t) - Date.parse(b.t)) < 60_000 &&
  !!a.ll &&
  !!b.ll &&
  km(a.ll, b.ll) < 100

export function gdacs(body: Geo): Reading {
  if (!Array.isArray(body?.features)) throw new Error('no features')
  const items: Item[] = []
  let newest = 0
  for (const f of body.features) {
    const p = f.properties ?? {},
      c = f.geometry?.coordinates as number[] | undefined,
      level = String(p.alertlevel ?? ''),
      t = when(p.fromdate)
    newest = Math.max(newest, when(p.datemodified) ?? 0)
    if (!c || t === undefined || (level !== 'Orange' && level !== 'Red')) continue
    items.push({
      id: `gdacs-${p.eventtype}-${p.eventid}-${level}`,
      feed: 'gdacs',
      kind: 'disaster',
      t: iso(t),
      title: `${plain(p.name, 120)} (GDACS ${level.toLowerCase()} alert)`,
      src: 'GDACS',
      url: link((p.url as { report?: string })?.report),
      ll: at(c[0]!, c[1]!),
      th: theatreAt(c[1]!, c[0]!),
      sev: level === 'Red' ? 2 : 1,
    })
  }
  return { at: newest || undefined, items }
}

// ---- internet outages (IODA) ----
/* IODA's third signal, background traffic at a telescope, is left out: on 24 Dec 2026 it "fell" for Taiwan, Egypt, Mexico, Algeria and
   Kazakhstan in the same minute, which is the telescope's own gap. Kestrel's build reads the same two */
const BY: Record<string, string> = { bgp: 'routing', 'ping-slash24': 'probes' }
const DOWN_TO = 85 // percent of usual. IODA calls 98.6% of Zimbabwe's routes critical; that is no outage
type IodaAlert = {
  datasource?: string
  entity?: { code?: string; type?: string }
  time?: number
  level?: string
  value?: number
  historyValue?: number
}
/* IODA posts an alert when a signal leaves its usual range and another when it is back: a country is out while its last word in
   the window is critical */
export function outages(body: { data?: IodaAlert[] }, now: number): Reading<Outage[]> {
  if (!Array.isArray(body?.data)) throw new Error('no alerts list')
  const last = new Map<string, IodaAlert>(),
    began = new Map<string, number>()
  let newest = 0
  for (const a of [...body.data].sort((x, y) => (x.time ?? 0) - (y.time ?? 0))) {
    const cc = a.entity?.code
    if (!cc || !a.time || !a.datasource || !(a.datasource in BY)) continue
    const k = `${cc}-${a.datasource}`
    if (a.level === 'critical' && last.get(k)?.level !== 'critical') began.set(k, a.time)
    last.set(k, a)
    newest = Math.max(newest, a.time * 1000)
  }
  const part: Outage[] = []
  for (const [k, a] of last) {
    if (a.level !== 'critical' || !a.historyValue || a.historyValue <= 0) continue
    const cc = a.entity!.code!,
      pct = Math.round((100 * (a.value ?? 0)) / a.historyValue)
    if (pct > DOWN_TO) continue
    part.push({
      cc,
      n: country(cc),
      by: BY[a.datasource!]!,
      pct,
      since: iso(began.get(k)! * 1000),
      th: theatreIn(cc),
    })
  }
  part.sort((a, b) => a.pct - b.pct)
  const items: Item[] = part.map(o => ({
    id: `ioda-${o.cc}-${o.by}-${o.since}`,
    feed: 'outages',
    kind: 'outage',
    t: o.since,
    title: `Internet in ${o.n}: ${o.by} at ${o.pct}% of usual`,
    src: 'IODA, Georgia Tech',
    url: `https://ioda.inetintel.cc.gatech.edu/country/${o.cc}`,
    cc: o.cc,
    th: o.th,
    sev: o.th && o.pct < 50 ? 2 : 1,
  }))
  const counts: Count[] = [{ key: 'outages.countries', v: new Set(part.map(o => o.cc)).size, how: 'mean' }]
  return { at: newest || now, part, items, counts }
}

// ---- airspace notices (FAA NOTAM service, changes only) ----
const NOTAM = new RegExp(T.notam, 'i')
/* the notices that matter beside a war: airspace restricted, dangerous or closed, weapons, jamming. Runway and lamp notices are not */
const HARD =
  /AIRSPACE (?:CLOSED|CLSD|SAFETY|SECURITY|WARNING)|NOT TO ENTER|DO NOT ENTER|MISSILE|ROCKET|LIVE FIRING|GNSS|JAMM|SPOOF|FIR CLOSED|FIR CLSD|ANTI-?AIRCRAFT|WEAPON/i
type Notam = {
  id?: string
  number?: string
  type?: string
  issued?: string
  affectedFir?: string
  selectionCode?: string
  text?: string
  icaoLocation?: string
  lastUpdated?: string
  coordinates?: string
  effectiveStart?: string
}
type NotamGeo = { type?: string; coordinates?: unknown; geometries?: NotamGeo[] }
function firstPoint(g: NotamGeo | undefined): LonLat | undefined {
  if (!g) return undefined
  if (g.geometries) for (const x of g.geometries) if (firstPoint(x)) return firstPoint(x)
  let c = g.coordinates
  while (Array.isArray(c) && Array.isArray(c[0])) c = c[0]
  return Array.isArray(c) && num(c[0]) !== undefined && num(c[1]) !== undefined
    ? at(c[0] as number, c[1] as number)
    : undefined
}
/* the middle of the notice's Q line, "4737N05245W" */
export function qPoint(s: string | undefined): LonLat | undefined {
  const m = /^(\d\d)(\d\d)([NS])(\d{3})(\d\d)([EW])$/.exec(s ?? '')
  if (!m) return undefined
  return at((+m[4]! + +m[5]! / 60) * (m[6] === 'W' ? -1 : 1), (+m[1]! + +m[2]! / 60) * (m[3] === 'S' ? -1 : 1))
}
export function notams(
  body: { data?: { geojson?: { properties?: { coreNOTAMData?: { notam?: Notam } }; geometry?: NotamGeo }[] } },
  now: number,
): Reading {
  const rows = body?.data?.geojson
  if (!Array.isArray(rows)) throw new Error('no notices list')
  const items: Item[] = [],
    counts = new Map<string, number>()
  let newest = 0
  for (const f of rows) {
    const n = f.properties?.coreNOTAMData?.notam
    if (!n?.id) continue
    newest = Math.max(newest, when(n.lastUpdated) ?? 0)
    const t = when(n.issued),
      text = n.text ?? '',
      code = n.selectionCode ?? ''
    if (n.type === 'C' || t === undefined || now - t > 24 * 3600_000) continue
    const zone = /^Q[RW]/.test(code)
    const ll = qPoint(n.coordinates) ?? firstPoint(f.geometry),
      th = ll && theatreAt(ll[1], ll[0])
    if (!th || !(zone || NOTAM.test(text))) continue
    counts.set(th, (counts.get(th) ?? 0) + 1)
    if (!(zone || HARD.test(text)) || /^Q(?:MR|LL|FA|MX|LP|ST|OB)/.test(code)) continue
    items.push({
      id: `notam-${n.id}`,
      feed: 'airspace',
      kind: 'airspace',
      t: iso(t),
      title: `Airspace notice ${plain(n.number, 20)} (${plain(n.affectedFir ?? n.icaoLocation, 12)}): ${plain(text, 140)}`,
      src: 'FAA NOTAM service',
      ll,
      th,
      sev: 1,
    })
  }
  return { at: newest || now, items, counts: [...counts].map(([t, v]) => ({ key: `airspace.${t}`, v, how: 'sum' })) }
}

// ---- heat seen by the geostationary satellites (NASA FIRMS) ----
const CELL = T.heatCell
const cellOf = (lat: number, lon: number) => [Math.round(lat / CELL), Math.round(lon / CELL)] as const
const FLARES = new Set<string>()
for (const runs of Object.values(T.flares as unknown as Record<string, [number, number, number][]>))
  for (const [r, a, b] of runs) for (let c = a; c <= b; c++) FLARES.add(`${r},${c}`)
/* a place that burns as a matter of course, or next to one: these pixels are 3 to 5 km wide and can sit a pixel off */
export function flare(lat: number, lon: number): boolean {
  const [r, c] = cellOf(lat, lon)
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (FLARES.has(`${r + i},${c + j}`)) return true
  return false
}
export type Hot = { lat: number; lon: number; t: number; frp: number; sat: string }
export function firms(csv: string): Hot[] {
  const lines = csv.split('\n')
  const head = lines[0]?.trim().split(',') ?? []
  const col = (n: string) => head.indexOf(n)
  const [la, lo, d, h, f, s] = [
    col('latitude'),
    col('longitude'),
    col('acq_date'),
    col('acq_time'),
    col('frp'),
    col('satellite'),
  ]
  if (la! < 0 || d! < 0) throw new Error(plain(csv, 80) || 'empty answer')
  const out: Hot[] = []
  for (const line of lines.slice(1)) {
    const v = line.split(',')
    const hm = (v[h!] ?? '').padStart(4, '0'),
      t = Date.parse(`${v[d!]}T${hm.slice(0, 2)}:${hm.slice(2)}:00Z`),
      lat = num(v[la!]),
      lon = num(v[lo!])
    if (lat !== undefined && lon !== undefined && Number.isFinite(t))
      out.push({ lat, lon, t, frp: num(v[f!]) ?? 0, sat: v[s!] ?? '' })
  }
  return out
}
export const HEAT_MS = 6 * 3600_000
/* Heat worth a mark: seen in the last six hours, away from every known flare and plant, not a place these satellites also saw
   burning on two or more of the last days (often: cells, by "row,col"), and seen at least three times, because one warm pixel is
   often a glint. It is heat, not a strike: the app says so. */
export function heat(
  rows: Hot[],
  now: number,
  often: Set<string> = new Set(),
): Reading<Heat[]> & { cells: Map<string, Set<string>> } {
  const cells = new Map<string, Set<string>>(),
    by = new Map<string, Hot[]>()
  let newest = 0
  for (const p of rows) {
    newest = Math.max(newest, p.t)
    const [r, c] = cellOf(p.lat, p.lon)
    const d = day(p.t)
    if (!cells.has(d)) cells.set(d, new Set())
    cells.get(d)!.add(`${r},${c}`)
    if (now - p.t > HEAT_MS || often.has(`${r},${c}`) || flare(p.lat, p.lon)) continue
    const k = `${Math.round(p.lat / 0.1)},${Math.round(p.lon / 0.1)}`
    by.set(k, [...(by.get(k) ?? []), p])
  }
  const part: Heat[] = []
  for (const g of by.values()) {
    const seen = new Set(g.map(p => p.t))
    if (seen.size < 3) continue
    const top = g.reduce((a, b) => (b.frp > a.frp ? b : a)),
      ts = [...seen].sort((a, b) => a - b)
    const x: Heat = {
      ll: at(top.lon, top.lat),
      t: iso(ts[ts.length - 1]!),
      first: iso(ts[0]!),
      n: seen.size,
      frp: Math.round(top.frp),
      sat: [...new Set(g.map(p => p.sat))].join(', '),
    }
    const th = theatreAt(top.lat, top.lon)
    if (th) x.th = th
    part.push(x)
  }
  part.sort((a, b) => b.frp - a.frp)
  const per: Record<string, number> = {}
  for (const h of part) if (h.th) per[h.th] = (per[h.th] ?? 0) + 1
  return {
    at: newest || undefined,
    part: part.slice(0, 200),
    cells,
    counts: Object.entries(per).map(([t, v]) => ({ key: `heat.${t}`, v, how: 'mean' })),
  }
}

// ---- news events (GDELT, every 15 minutes) ----
const ROOT: Record<string, string> = { '18': 'Assault', '19': 'Fighting', '20': 'Mass violence' }
export const gdeltFile = (list: string) =>
  list.split('\n').flatMap(l => /\shttps?:\/\/\S+\.export\.CSV\.zip$/i.exec(l.trim())?.[0].trim() ?? [])[0]
/* the first file of a zip, inflated by the runtime */
export async function unzip(buf: ArrayBuffer): Promise<string> {
  const v = new DataView(buf)
  if (v.getUint32(0, true) !== 0x04034b50) throw new Error('not a zip')
  /* the size may stand only in the central directory, so it is read from there */
  let e = buf.byteLength - 22
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw new Error('zip cut short')
  const dir = v.getUint32(e + 16, true)
  const method = v.getUint16(dir + 10, true),
    size = v.getUint32(dir + 20, true),
    start = v.getUint32(dir + 42, true)
  const from = start + 30 + v.getUint16(start + 26, true) + v.getUint16(start + 28, true)
  const body = new Uint8Array(buf, from, size)
  if (method === 0) return new TextDecoder().decode(body)
  return new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
}
export type NewsEvent = {
  id: string
  root: string
  mentions: number
  lat: number
  lon: number
  n: string
  url?: string
}
/* events of force at a named town or landmark: GDELT files an event it can only place in a country at that country's middle */
export function gdelt(tsv: string): NewsEvent[] {
  const out: NewsEvent[] = []
  for (const line of tsv.split('\n')) {
    const f = line.split('\t')
    if (f.length < 61 || !((f[28] ?? '') in ROOT) || !['3', '4'].includes(f[51]!)) continue
    const lat = num(f[56]),
      lon = num(f[57])
    if (lat === undefined || lon === undefined) continue
    out.push({ id: f[0]!, root: f[28]!, mentions: num(f[31]) ?? 1, lat, lon, n: plain(f[52], 80), url: link(f[60]) })
  }
  return out
}
/* one file's events inside the theatres; the book keeps six hours of them */
export function events(rows: NewsEvent[], t: number): Reading<NewsRow[]> {
  const part: NewsRow[] = [],
    per: Record<string, number> = {}
  for (const e of rows) {
    const th = theatreAt(e.lat, e.lon)
    if (!th || !e.url) continue
    per[th] = (per[th] ?? 0) + 1
    part.push({ ll: at(e.lon, e.lat), n: e.n, root: e.root, m: e.mentions, th, url: e.url, t: iso(t) })
  }
  return { at: t, part, counts: Object.entries(per).map(([k, v]) => ({ key: `events.${k}`, v, how: 'sum' })) }
}
/* The files of the last two hours that were not read yet, newest first. A translated file is listed about an hour before it can be
   fetched, and a later one may be there before it, so each is asked for until it comes. had: the times of the files that were read */
const QUARTER = 15 * 60_000,
  BACK = 8
export async function eventsNew(
  listed: string | undefined,
  had: Set<string>,
  file: (url: string) => Promise<NewsEvent[] | undefined>,
): Promise<Reading<NewsRow[]>> {
  const m = /^(.*\/)(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)00(\..*)$/.exec(listed ?? '')
  if (!m) throw new Error('no file listed')
  const top = Date.UTC(+m[2]!, +m[3]! - 1, +m[4]!, +m[5]!, +m[6]!)
  const got: Reading<NewsRow[]>[] = []
  for (let i = 0; i < BACK; i++) {
    const t = top - i * QUARTER
    if (had.has(iso(t))) continue
    const rows = await file(`${m[1]}${iso(t).replace(/\D/g, '').slice(0, 12)}00${m[7]}`)
    if (rows) got.push(events(rows, t))
  }
  const at = Math.max(...got.map(r => r.at!), ...[...had].map(t => Date.parse(t)))
  if (!Number.isFinite(at)) throw new Error('no file is there yet')
  return { at, part: got.flatMap(r => r.part!), counts: got.flatMap(r => r.counts!) }
}
export type NewsRow = { ll: LonLat; n: string; root: string; m: number; th: string; url: string; t: string }
export const EVENT_MS = 6 * 3600_000
/* A place is shown once two different articles in six hours put force there. A machine reads the articles, and one alone is too
   often an obituary or an anniversary (a Bogota painter's, on 24 Dec 2026) */
export function newsPlaces(rows: NewsRow[], now: number): NewsPlace[] {
  const by = new Map<string, NewsRow[]>()
  for (const r of rows) {
    if (now - Date.parse(r.t) > EVENT_MS) continue
    const k = r.ll.map(x => x.toFixed(1)).join()
    by.set(k, [...(by.get(k) ?? []), r])
  }
  const out: NewsPlace[] = []
  for (const g of by.values()) {
    const articles = new Set(g.map(r => r.url)).size
    if (articles < 2) continue
    const top = g.reduce((a, b) => (b.m > a.m ? b : a)),
      kinds: Record<string, number> = {}
    for (const r of g) kinds[r.root] = (kinds[r.root] ?? 0) + 1
    const kind = ROOT[Object.entries(kinds).sort((a, b) => b[1] - a[1])[0]![0]]!
    out.push({
      ll: top.ll,
      n: top.n,
      events: g.length,
      articles,
      kind,
      th: top.th,
      url: top.url,
      t: g
        .map(r => r.t)
        .sort()
        .at(-1)!,
    })
  }
  return out.sort((a, b) => b.articles - a.articles || b.events - a.events).slice(0, 150)
}

// ---- prices ----
const PERP: [string, string, string, string][] = [
  ['xyz:BRENTOIL', 'brent', 'Brent oil', 'USD a barrel'],
  ['xyz:CL', 'wti', 'US oil', 'USD a barrel'],
  ['xyz:TTF', 'ttf', 'European gas', 'EUR per MWh'],
  ['xyz:GOLD', 'gold', 'Gold', 'USD an ounce'],
]
export function prices(
  body: [{ universe?: { name?: string }[] }, { markPx?: string; prevDayPx?: string }[]],
  now: number,
): Reading<Quote[]> {
  const names = body?.[0]?.universe?.map(u => u.name),
    ctx = body?.[1]
  if (!names || !Array.isArray(ctx)) throw new Error('no prices')
  const part: Quote[] = []
  for (const [key, id, n, unit] of PERP) {
    const c = ctx[names.indexOf(key)],
      px = num(c?.markPx),
      was = num(c?.prevDayPx)
    if (names.indexOf(key) < 0 || !px) continue
    const q: Quote = { id, n, px, unit, t: iso(now) }
    if (was) q.day = Math.round(((px - was) / was) * 1000) / 10
    part.push(q)
  }
  if (!part.length) throw new Error('none of the contracts is listed')
  return { at: now, part, counts: part.map(q => ({ key: `price.${q.id}`, v: q.px, how: 'mean' })) }
}
export function rial(body: unknown, now: number): Reading<Quote[]> {
  const rows = (Array.isArray(body) ? body : ((body as { results?: unknown[] })?.results ?? [])) as {
    symbol?: string
    price?: string
    daily_change_price?: number
    timestamp?: number
  }[]
  const r = rows.find(x => x.symbol === 'USDT_IRT'),
    px = num(r?.price)
  if (!r || !px) throw new Error('no dollar price')
  const t = (r.timestamp ?? now / 1000) * 1000
  const q: Quote = { id: 'rial', n: 'Dollar in Tehran', px, unit: 'toman', t: iso(t) }
  if (num(r.daily_change_price) !== undefined) q.day = Math.round(r.daily_change_price! * 10) / 10
  return { at: t, part: [q], counts: [{ key: 'price.rial', v: px, how: 'mean' }] }
}

type Market = {
  question?: string
  outcomes?: string
  outcomePrices?: string
  volume?: string | number
  volumeNum?: number
  oneHourPriceChange?: number
  closed?: boolean
  active?: boolean
}
/* the war markets of one search; the same words and the same smallest volume as extras.parse_poly */
export function odds(body: { events?: { slug?: string; markets?: Market[] }[] }): Odds[] {
  if (!body || typeof body !== 'object') throw new Error('no events')
  const out: Odds[] = []
  for (const e of body.events ?? []) {
    for (const m of e.markets ?? []) {
      const q = plain(m.question, 160),
        vol = num(m.volumeNum) ?? num(m.volume) ?? 0
      if (!q || m.closed || vol < 50000 || !isWar(q)) continue
      let p: number | undefined
      try {
        const names = JSON.parse(m.outcomes ?? '[]') as string[],
          px = JSON.parse(m.outcomePrices ?? '[]') as string[]
        p = num(px[names.indexOf('Yes')])
      } catch {
        continue
      }
      const th = theatreOf(q)
      if (p === undefined || p <= 0.005 || p >= 0.995 || !th) continue
      const x: Odds = {
        q,
        p,
        vol: Math.round(vol),
        th,
        url: `https://polymarket.com/event/${encodeURIComponent(e.slug ?? '')}`,
      }
      const h = num(m.oneHourPriceChange)
      if (h !== undefined) x.h1 = Math.round(h * 1000) / 1000
      out.push(x)
    }
  }
  return out
}
/* a market that moved ten points or more within the hour */
export const oddsNews = (rows: Odds[], now: number): Item[] =>
  rows
    .filter(o => Math.abs(o.h1 ?? 0) >= 0.1)
    .map(o => ({
      id: `odds-${hash(o.q)}-${iso(now).slice(0, 13)}`,
      feed: 'odds',
      kind: 'odds',
      t: iso(now),
      title: `${o.q} ${Math.round(o.p * 100)}%, ${o.h1! > 0 ? 'up' : 'down'} ${Math.round(Math.abs(o.h1!) * 100)} points in an hour`,
      src: 'Polymarket',
      url: o.url,
      th: o.th,
      sev: 1,
    }))

// ---- false alarms: a solar storm reads like jamming ----
export function kp(
  body: { time_tag?: string; estimated_kp?: number; kp_index?: number }[],
  now: number,
): Reading<{ t: string; kp: number }> {
  const last = Array.isArray(body) ? body[body.length - 1] : undefined
  const v = num(last?.estimated_kp) ?? num(last?.kp_index),
    t = when(last?.time_tag)
  if (v === undefined || t === undefined) throw new Error('no reading')
  const items: Item[] =
    v >= 5
      ? [
          {
            id: `kp-${iso(now).slice(0, 10)}-${Math.floor(v)}`,
            feed: 'kp',
            kind: 'space',
            t: iso(t),
            title: `Solar storm, Kp ${v.toFixed(1)}: it can blur GPS on its own`,
            src: 'NOAA',
            url: 'https://www.swpc.noaa.gov/',
            sev: 1,
          },
        ]
      : []
  return {
    at: t,
    part: { t: iso(t), kp: Math.round(v * 10) / 10 },
    items,
    counts: [{ key: 'space.kp', v, how: 'mean' }],
  }
}
