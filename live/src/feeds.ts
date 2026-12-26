/* Every feed the collector reads: how often, from where, under whose name, and what turns its answer into a reading. */
import * as air from './air.ts'
import * as alarms from './alarms.ts'
import * as news from './news.ts'
import * as sea from './sea.ts'
import * as world from './world.ts'
import type { Odds, Reading, Ship } from './types.ts'
import { iso } from './util.ts'

export type Keys = {
  ALERTS_IN_UA_TOKEN?: string
  FIRMS_MAP_KEY?: string
  ADSBLOL_API_KEY?: string
  FAA_CLIENT_ID?: string
  FAA_CLIENT_SECRET?: string
  AISSTREAM_API_KEY?: string
}
export class Refused extends Error {
  status: number
  after?: number // seconds the source asked for
  constructor(status: number, after?: number) {
    super(`HTTP ${status}`)
    this.status = status
    if (after) this.after = after
  }
}
/* what a feed may use: the clock, the keys, a polite fetch, and a memory that a restart clears */
export type Ctx = {
  now: number
  env: Keys
  get: (url: string, init?: RequestInit) => Promise<Response>
  memo: Map<string, { v: unknown; until: number }>
  often: () => Set<string> // cells that burned on two or more earlier days
  cities: () => alarms.Cities | undefined
  keepCities: (c: alarms.Cities) => void
  since: (feed: string, sub?: string) => number | undefined // the last good read
  had: (sub: string) => Set<string> // the files of news events that are in the book already
}
export type Feed = {
  id: string
  label: string
  src: string
  url: string
  every: number
  keys?: (keyof Keys)[]
  subs?: string[] // read one by one, each on its own clock
  pace?: Record<string, number> // a part that is read at another pace than the feed
  burst?: number // how many parts may be read in one round (1)
  part?: string // the part of the live file it fills, when it fills one
  read: (c: Ctx, sub: string) => Promise<Reading & { cells?: Map<string, Set<string>> }>
}

const json = async <X>(c: Ctx, url: string, init?: RequestInit) => (await (await c.get(url, init)).json()) as X
const text = async (c: Ctx, url: string, init?: RequestInit) => (await c.get(url, init)).text()
/* kept until it runs out. Two parts of a feed read side by side share the one request */
function memo<X>(c: Ctx, key: string, ms: number, make: () => Promise<X>): Promise<X> {
  const m = c.memo.get(key)
  if (m && m.until > c.now) return m.v as Promise<X>
  const v = make()
  c.memo.set(key, { v, until: c.now + ms })
  v.catch(() => c.memo.delete(key))
  return v
}
const form = (o: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(o).toString(),
})

const HEAT_BOXES: Record<string, string> = { middleeast: '32,12,64,40', ukraine: '22,44,41,53', libya: '10,24,25,34' }
const SEARCHES = [
  'Iran war',
  'Iran strike',
  'Hormuz',
  'Ukraine ceasefire',
  'Russia NATO',
  'Israel Hezbollah',
  'Houthi',
  'Taiwan invasion',
  'nuclear',
  'North Korea',
  'India Pakistan',
  'Venezuela',
]
const NMS = 'https://api-nms.aim.faa.gov'

export const FEEDS: Feed[] = [
  {
    id: 'mil',
    label: 'Military aircraft',
    src: 'adsb.lol',
    url: 'https://adsb.lol/',
    every: 90, // its free key allows 1,000 requests a day. Without one, all of Cloudflare shares 500 for each address
    keys: ['ADSBLOL_API_KEY'],
    part: 'mil',
    read: async c =>
      air.military(
        await json(c, 'https://api.adsb.lol/v2/mil', { headers: { 'x-api-key': c.env.ADSBLOL_API_KEY! } }),
        c.now,
      ),
  },
  {
    id: 'sirens',
    label: 'Sirens in Israel',
    src: 'Tzeva Adom',
    url: 'https://www.tzevaadom.co.il/en/',
    every: 15,
    part: 'sirens',
    subs: ['now', 'history'],
    pace: { history: 300 }, // it catches what fell between two checks
    burst: 2,
    read: async (c, sub) => {
      let known = c.cities()
      if (!known) {
        const url = 'https://www.tzevaadom.co.il/static/cities.json?v=10'
        known = await memo(c, 'cities', 60_000, async () => alarms.cities(await json(c, url)))
        c.keepCities(known)
      }
      if (sub === 'now') return alarms.sirens(await json(c, 'https://api.tzevaadom.co.il/notifications'), known, c.now)
      const past = alarms
        .history(await json(c, 'https://api.tzevaadom.co.il/alerts-history'))
        .filter(a => (a.time ?? 0) * 1000 > c.now - 48 * 3600_000)
      return alarms.sirens(past, known, c.now)
    },
  },
  {
    id: 'raids',
    label: 'Air-raid alerts in Ukraine',
    src: 'alerts.in.ua',
    url: 'https://alerts.in.ua/en',
    every: 30,
    keys: ['ALERTS_IN_UA_TOKEN'],
    part: 'raids',
    read: async c =>
      alarms.raids(
        await json(c, 'https://api.alerts.in.ua/v1/alerts/active.json', {
          headers: { Authorization: `Bearer ${c.env.ALERTS_IN_UA_TOKEN}` },
        }),
        c.now,
      ),
  },
  {
    id: 'ships',
    label: 'Navy and coastguard ships',
    src: 'aisstream.io',
    url: 'https://aisstream.io/',
    every: 3600,
    keys: ['AISSTREAM_API_KEY'],
    part: 'ships',
    read: async c => ({ at: c.now, part: sea.follow(await json(c, sea.STATE_URL)) satisfies Ship[] }),
  },
  {
    id: 'outages',
    label: 'Internet outages',
    src: 'IODA, Georgia Tech',
    url: 'https://ioda.inetintel.cc.gatech.edu/',
    every: 300,
    part: 'outages',
    read: async c => {
      const t = Math.floor(c.now / 1000)
      return world.outages(
        await json(
          c,
          `https://api.ioda.inetintel.cc.gatech.edu/v2/outages/alerts?entityType=country&from=${t - 24 * 3600}&until=${t}&limit=2000`,
        ),
        c.now,
      )
    },
  },
  {
    id: 'airspace',
    label: 'Airspace notices',
    src: 'FAA NOTAM service',
    url: 'https://notams.aim.faa.gov/notamSearch/',
    every: 300,
    keys: ['FAA_CLIENT_ID', 'FAA_CLIENT_SECRET'],
    read: async c => {
      const auth = btoa(`${c.env.FAA_CLIENT_ID}:${c.env.FAA_CLIENT_SECRET}`)
      const tok = await memo(c, 'nms', 20 * 60_000, () => {
        const f = form({ grant_type: 'client_credentials' })
        return json<{ access_token: string }>(c, `${NMS}/v1/auth/token`, {
          ...f,
          headers: { ...f.headers, Authorization: `Basic ${auth}` },
        })
      })
      // since the last good read, with five minutes to spare; an hour at most, which is about a megabyte
      const from = Math.max(c.now - 3600_000, (c.since('airspace') ?? c.now - 1800_000) - 300_000)
      return world.notams(
        await json(
          c,
          `${NMS}/nmsapi/v1/notams?classification=INTERNATIONAL&lastUpdatedDate=${encodeURIComponent(iso(from))}`,
          { headers: { Authorization: `Bearer ${tok.access_token}`, nmsResponseFormat: 'GEOJSON' } },
        ),
        c.now,
      )
    },
  },
  {
    id: 'heat',
    label: 'Heat seen from space',
    src: 'NASA FIRMS, geostationary',
    url: 'https://firms.modaps.eosdis.nasa.gov/',
    every: 600,
    keys: ['FIRMS_MAP_KEY'],
    part: 'heat',
    subs: Object.keys(HEAT_BOXES),
    read: async (c, sub) =>
      world.heat(
        world.firms(
          await text(
            c,
            `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${c.env.FIRMS_MAP_KEY}/GOES_NRT/${HEAT_BOXES[sub]}/${c.now % 86400_000 < 6 * 3600_000 ? 2 : 1}`,
          ),
        ),
        c.now,
        c.often(),
      ),
  },
  {
    id: 'quakes',
    label: 'Earthquakes',
    src: 'USGS',
    url: 'https://earthquake.usgs.gov/',
    every: 60,
    read: async c =>
      world.usgs(await json(c, 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson')),
  },
  {
    id: 'emsc',
    label: 'Earthquakes, second source',
    src: 'EMSC',
    url: 'https://www.seismicportal.eu/',
    every: 60,
    read: async c =>
      world.emsc(await json(c, 'https://www.seismicportal.eu/fdsnws/event/1/query?limit=30&minmag=4&format=json')),
  },
  {
    id: 'gdacs',
    label: 'Disasters',
    src: 'GDACS',
    url: 'https://www.gdacs.org/',
    every: 300,
    read: async c => world.gdacs(await json(c, 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/EVENTS4APP')),
  },
  {
    id: 'events',
    label: 'Fighting in the news, by place',
    src: 'GDELT',
    url: 'https://www.gdeltproject.org/',
    every: 900,
    part: 'events',
    subs: ['english', 'translated'],
    read: async (c, sub) => {
      const list = await text(
        c,
        `http://data.gdeltproject.org/gdeltv2/lastupdate${sub === 'translated' ? '-translation' : ''}.txt`,
      )
      const file = async (url: string) => {
        try {
          return world.gdelt(await world.unzip(await (await c.get(url)).arrayBuffer()))
        } catch (e) {
          if (e instanceof Refused && e.status === 404) return undefined // listed, and not there yet
          throw e
        }
      }
      return world.eventsNew(world.gdeltFile(list), c.had(sub), file)
    },
  },
  {
    id: 'news',
    label: 'Newsrooms',
    src: `${news.OUTLETS.length} outlets`,
    url: '',
    every: 300,
    subs: news.OUTLETS.map(o => o.id),
    burst: 3,
    read: async (c, sub) => {
      const o = news.OUTLETS.find(x => x.id === sub)!
      return news.outlet(await text(c, o.url), o, c.now)
    },
  },
  {
    id: 'embassy',
    label: 'US embassy alerts',
    src: 'US Department of State',
    url: 'https://travel.state.gov/',
    every: 600,
    subs: news.POSTS.map(p => p.cc),
    read: async (c, sub) => {
      const p = news.POSTS.find(x => x.cc === sub)!
      return news.embassy(await text(c, p.url), p, c.now)
    },
  },
  {
    id: 'prices',
    label: 'Oil, gas and gold',
    src: 'Hyperliquid',
    url: 'https://app.hyperliquid.xyz/',
    every: 60,
    part: 'quotes',
    subs: ['perps'],
    read: async c =>
      world.prices(
        await json(c, 'https://api.hyperliquid.xyz/info', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"type":"metaAndAssetCtxs","dex":"xyz"}',
        }),
        c.now,
      ),
  },
  {
    id: 'rial',
    label: 'Dollar in Tehran',
    src: 'Bitpin',
    url: 'https://bitpin.ir/',
    every: 300,
    part: 'quotes',
    subs: ['rial'],
    read: async c => world.rial(await json(c, 'https://api.bitpin.ir/api/v1/mkt/tickers/'), c.now),
  },
  {
    id: 'odds',
    label: 'Prediction markets',
    src: 'Polymarket',
    url: 'https://polymarket.com/',
    every: 300,
    part: 'odds',
    subs: SEARCHES,
    read: async (c, sub) => {
      const part: Odds[] = world.odds(
        await json(
          c,
          `https://gamma-api.polymarket.com/public-search?${new URLSearchParams({ q: sub, limit_per_type: '6' })}`,
        ),
      )
      return { at: c.now, part, items: world.oddsNews(part, c.now) }
    },
  },
  {
    id: 'netblocks',
    label: 'Shutdowns confirmed',
    src: 'NetBlocks',
    url: 'https://mastodon.social/@netblocks',
    every: 900,
    read: async c => news.netblocks(await text(c, 'https://mastodon.social/@netblocks.rss'), c.now),
  },
  {
    id: 'relief',
    label: 'Relief reports',
    src: 'ReliefWeb',
    url: 'https://reliefweb.int/',
    every: 900,
    read: async c => news.relief(await text(c, 'https://reliefweb.int/updates/rss.xml'), c.now),
  },
  {
    id: 'kp',
    label: 'Space weather',
    src: 'NOAA',
    url: 'https://www.swpc.noaa.gov/',
    every: 900,
    part: 'kp',
    read: async c => world.kp(await json(c, 'https://services.swpc.noaa.gov/json/planetary_k_index_1m.json'), c.now),
  },
]
