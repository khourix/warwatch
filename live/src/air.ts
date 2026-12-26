/* Military aircraft, by position (adsb.lol). */
import type { Aircraft, Count, Item, Reading } from './types.ts'
import { T, at, iso, num, theatreAt } from './util.ts'

type Raw = Record<string, unknown>
const CLASS = Object.entries(T.classes as Record<string, string[]>)
const HEX = T.hex as [number, number, string][]
const CALLS = T.calls as [string, string][]

/* the same rules as kestrel/osint.py classify, hex_country and call_operator, on the same tables */
export function classify(a: Raw): string {
  const t = String(a.t ?? '')
  for (const [k, types] of CLASS) if (types.includes(t)) return k
  return a.category === 'A7' || /^H\d+$/.test(t) || t === 'V22' ? 'heli' : 'other'
}
export function hexCountry(hex: string): string {
  const n = parseInt(hex, 16)
  return HEX.find(([lo, hi]) => lo <= n && n <= hi)?.[2] ?? ''
}
export function operator(call: string): string {
  const c = call.trim().toUpperCase()
  return (
    CALLS.find(
      ([p]) => c.startsWith(p) && (c.length === p.length || /\d/.test(c[p.length]!) || T.callAny.includes(p)),
    )?.[1] ?? ''
  )
}

export function military(body: { ac?: Raw[]; now?: number }, now: number): Reading<Aircraft[]> {
  if (!Array.isArray(body?.ac)) throw new Error('no aircraft list')
  const part: Aircraft[] = [],
    items: Item[] = [],
    n: Record<string, number> = {}
  for (const t of T.boxes) n[t[0] as string] = 0
  for (const a of body.ac) {
    const lat = num(a.lat),
      lon = num(a.lon)
    if (lat === undefined || lon === undefined || a.t === 'TWR') continue
    const hex = String(a.hex ?? ''),
      call = String(a.flight ?? '').trim(),
      ct = hexCountry(hex),
      sq = String(a.squawk ?? '')
    const known = (T.squawks as Record<string, string[]>)[sq]
    const emergency = !!known || (typeof a.emergency === 'string' && a.emergency !== 'none')
    const x: Aircraft = { ll: at(lon, lat), call, class: classify(a), hex, emergency }
    const th = theatreAt(lat, lon),
      type = String(a.t ?? ''),
      op = operator(call) || (ct && a.dbFlags === 1 ? `${ct} armed forces` : ''),
      alt = num(a.alt_baro),
      gs = num(a.gs),
      trk = num(a.track)
    if (type) x.t = type
    const d = (T.types as Record<string, string>)[type]
    if (d) x.d = d
    if (a.r) x.r = String(a.r)
    if (th) x.th = th
    if (op) x.o = op
    if (ct) x.ct = ct
    if (a.alt_baro === 'ground') x.alt = 0
    else if (alt !== undefined) x.alt = Math.round(alt)
    if (gs !== undefined) x.gs = Math.round(gs)
    if (trk !== undefined) x.trk = Math.round(trk)
    if (sq) x.sq = sq
    part.push(x)
    if (th) n[th] = (n[th] ?? 0) + 1
    if (known)
      items.push({
        id: `sq-${hex}-${sq}-${iso(now).slice(0, 10)}`,
        feed: 'mil',
        kind: 'aircraft',
        t: iso(now),
        title: `${d ?? (type || 'Military aircraft')}${call ? `, call sign ${call},` : ''} signals ${sq}: ${known[0]!.toLowerCase()}`,
        src: 'adsb.lol',
        ll: x.ll,
        th,
        sev: 2,
      })
  }
  const counts: Count[] = Object.entries(n).map(([t, v]) => ({ key: `mil.${t}`, v, how: 'mean' }))
  return { at: now, part, items, counts }
}
