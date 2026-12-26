/* What the live lane sends to the app (GET /live.json and the socket). The scored build never reads any of it back as a level. */
export type LonLat = [number, number]

/* one thing that happened. title is plain text, never markup; url is http(s) or absent */
export type Item = {
  id: string
  feed: string
  kind: Kind
  t: string // when it happened, or when the source says so (ISO, UTC)
  title: string
  src: string // who says so
  url?: string
  ll?: LonLat
  th?: string // theatre
  cc?: string // ISO2
  sev?: 1 | 2 | 3 // 3: act now (a siren); 2: serious; 1 or absent: worth knowing
  end?: string // when it was over
  party?: string // the side of a war the source belongs to
}
export type Kind =
  | 'siren'
  | 'raid'
  | 'aircraft'
  | 'airspace'
  | 'outage'
  | 'heat'
  | 'quake'
  | 'disaster'
  | 'embassy'
  | 'headline'
  | 'report'
  | 'price'
  | 'odds'
  | 'space'

/* live: read on time. late: missed about two reads. down: nothing good for longer. off: no key, or switched off. Down is never shown as quiet */
export type Status = 'live' | 'late' | 'down' | 'off'
export type FeedState = {
  id: string
  label: string
  src: string
  url: string
  every: number // seconds between reads
  status: Status
  ok?: string // last good read
  at?: string // the newest data in it
  err?: string
}

export type Aircraft = {
  ll: LonLat
  call: string
  class: string
  hex: string
  t?: string
  d?: string
  r?: string
  trk?: number
  th?: string
  o?: string
  ct?: string
  alt?: number
  gs?: number
  sq?: string
  emergency: boolean
}
export type Ship = {
  ll: LonLat
  name: string
  k: string
  g: string
  flag?: string
  dest?: string
  spd?: number
  th?: string
  t: string
  mmsi: string
}
export type Siren = { id: string; t: string; threat: string; places: { n: string; ll?: LonLat }[]; ll?: LonLat }
export type Raid = {
  id: string
  n: string
  ll?: LonLat
  whole: boolean
  places: string[]
  kind: string
  since: string
  standing: boolean
}
export type Outage = { cc: string; n: string; by: string; pct: number; since: string; th?: string }
export type Heat = { ll: LonLat; t: string; first: string; n: number; frp: number; th?: string; sat: string }
export type Quote = { id: string; n: string; px: number; unit: string; day?: number; t: string }
export type Odds = { q: string; p: number; h1?: number; vol: number; th?: string; url: string }
export type NewsPlace = {
  ll: LonLat
  n: string
  events: number
  articles: number
  kind: string
  th?: string
  url?: string
  t: string
}

export type Parts = {
  mil?: Aircraft[]
  ships?: Ship[]
  sirens?: Siren[]
  raids?: Raid[]
  outages?: Outage[]
  heat?: Heat[]
  events?: NewsPlace[]
  quotes?: Quote[]
  odds?: Odds[]
  kp?: { t: string; kp: number }
}
export type Live = { v: 1; generated: string; feeds: FeedState[]; items: Item[]; parts: Parts }
/* what the socket sends: everything once, then only what changed (a part that is null is no longer known); a beat when nothing did, so the app knows the line is open */
export type Message =
  | ({ m: 'all' } & Live)
  | {
      m: 'patch'
      generated: string
      feeds: FeedState[]
      items: Item[]
      parts: { [K in keyof Parts]?: Parts[K] | null }
    }
  | { m: 'beat'; generated: string }

/* one number for the day's record. How the day's readings of a key are joined: added up, or kept as mean, low and high */
export type Count = { key: string; v: number; how: 'sum' | 'mean' }
/* what one read of a feed gives. at: the newest data in it (ms) */
export type Reading<P = unknown> = { at?: number; part?: P; items?: Item[]; counts?: Count[] }
