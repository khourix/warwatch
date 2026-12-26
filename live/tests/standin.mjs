/* Stand-ins for every source of the live lane: real answers saved on 24 December 2026, a made-up sky, and streams this machine
   plays. The Worker's own test uses them, and so does work on the app: run alone, this serves the lane at http://localhost:8787
   for an app on localhost, with a siren every two minutes.
     npm run bundle && npm run standin      then, in web/:  VITE_LIVE_URL=http://localhost:8787 npm run dev
   No request leaves the machine. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { Miniflare, Response, WebSocketPair, convertV4MiniflareOptions } from 'miniflare'

const sample = f => readFileSync(new URL(`./samples/${f}`, import.meta.url))
const now = () => Date.now()
export const asked = {}
export const sockets = {}
export const down = new Set() // parts of an address that answers 503
const json = x => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json' } })
const rss = (titles, ago = 60_000) =>
  new Response(
    `<rss><channel>${titles.map((t, i) => `<item><title>${t}</title><link>https://news.example/${i}</link><guid>${t}</guid><pubDate>${new Date(now() - ago).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`,
  )
const cities = {
  ...JSON.parse(sample('tzeva_cities.json')).cities,
  ...Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`x${i}`, { en: `Town ${i}`, lat: 32, lng: 35 }])),
}
const pad = n => String(n).padStart(2, '0')
const quarter = () => {
  const d = new Date(Math.floor(now() / 900_000) * 900_000)
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00`
}
/* what each source would say */
function answer(url, req) {
  const u = new URL(url)
  if ([...down].some(d => url.includes(d))) return new Response('no', { status: 503 })
  switch (u.hostname) {
    case 'api.adsb.lol':
      assert.equal(req.headers.get('x-api-key'), 'adsb-key')
      return json(JSON.parse(sample('mil.json')))
    case 'www.tzevaadom.co.il':
      return json({ cities })
    case 'api.tzevaadom.co.il':
      return json(u.pathname === '/notifications' ? [] : JSON.parse(sample('tzeva_history.json')))
    case 'api.alerts.in.ua':
      assert.equal(req.headers.get('Authorization'), 'Bearer ua-key')
      return json(JSON.parse(sample('ua.json')))
    case 'raw.githubusercontent.com':
      return json({ ships: { 338000001: { t: 35, la: 26, lo: 56, ts: now() / 1000 - 600, n: 'NAVY ONE' } } })
    case 'api.ioda.inetintel.cc.gatech.edu':
      return json(JSON.parse(sample('ioda.json')))
    case 'api-nms.aim.faa.gov':
      return json(u.pathname.endsWith('/token') ? { access_token: 'nms' } : JSON.parse(sample('notam.json')))
    case 'firms.modaps.eosdis.nasa.gov':
      return new Response(sample('goes.csv'))
    case 'earthquake.usgs.gov':
      return json(JSON.parse(sample('usgs.json')))
    case 'www.seismicportal.eu':
      return json(JSON.parse(sample('emsc.json')))
    case 'www.gdacs.org':
      return json(JSON.parse(sample('gdacs.json')))
    case 'data.gdeltproject.org':
      if (!u.pathname.endsWith('.zip')) {
        const name = u.pathname.includes('translation') ? 'translation.export' : 'export'
        return new Response(`1 a http://data.gdeltproject.org/gdeltv2/${quarter()}.${name}.CSV.zip\n`)
      }
      /* the newest translated file is listed before it is there */
      return u.pathname.includes(`${quarter()}.translation`)
        ? new Response('not yet', { status: 404 })
        : new Response(sample('gdelt.zip'))
    case 'api.hyperliquid.xyz':
      return json(JSON.parse(sample('hyper.json')))
    case 'api.bitpin.ir':
      return json(JSON.parse(sample('rial.json')))
    case 'gamma-api.polymarket.com':
      return json(JSON.parse(sample('poly.json')))
    case 'services.swpc.noaa.gov':
      return json([{ time_tag: new Date().toISOString().slice(0, 19), estimated_kp: 3 }])
    case 'reliefweb.int':
      return new Response(sample('reliefweb.xml'))
    case 'mastodon.social':
      return rss(['Metrics show an outage that is long over'], 4 * 864e5)
    case 'feeds.bbci.co.uk':
      return new Response(sample('news_bbc.xml'))
    case 'rss.dw.com':
      return new Response(sample('news_dw.xml'))
    case 'www.jpost.com':
      return new Response(sample('news_jpost.xml'))
    case 'kyivindependent.com':
      return new Response(sample('news_kyiv.xml'))
    default:
      if (u.hostname.endsWith('.usembassy.gov')) {
        const cc = u.hostname.slice(0, 2)
        return new Response(sample(`embassy_${['iq', 'eg'].includes(cc) ? cc : 'kr'}.xml`))
      }
      return rss(['Local bakery wins a prize - The Paper'])
  }
}
/* the ship moves as soon as it is asked for. aisstream sends its JSON as binary messages */
const moved = () =>
  new TextEncoder().encode(
    JSON.stringify({
      MessageType: 'PositionReport',
      MetaData: { MMSI: 338000001, latitude: 26.5, longitude: 56.5, time_utc: '' },
      Message: { PositionReport: { Sog: 12 } },
    }),
  )
function stream(name) {
  const { 0: theirs, 1: ours } = new WebSocketPair()
  ours.accept()
  sockets[name] = { ws: ours, said: [] }
  ours.addEventListener('message', e => {
    sockets[name].said.push(e.data)
    if (name === 'stream.aisstream.io') ours.send(moved())
  })
  return new Response(null, { status: 101, webSocket: theirs })
}

const options = origins => ({
  modules: true,
  scriptPath: process.env.KESTREL_LIVE_BUNDLE ?? 'dist/index.js',
  compatibilityDate: /"compatibility_date": "([\d-]+)"/.exec(
    readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'),
  )[1],
  durableObjects: { LIVE: { className: 'Collector', useSQLite: true } },
  bindings: {
    LANE: 'on',
    APP_ORIGINS: origins,
    ALERTS_IN_UA_TOKEN: 'ua-key',
    FIRMS_MAP_KEY: 'firms-key',
    ADSBLOL_API_KEY: 'adsb-key',
    FAA_CLIENT_ID: 'id',
    FAA_CLIENT_SECRET: 'secret',
    AISSTREAM_API_KEY: 'ais-key',
  },
  outboundService(req) {
    const h = new URL(req.url).hostname
    asked[h] = (asked[h] ?? 0) + 1
    if (req.headers.get('Upgrade') === 'websocket') return stream(h)
    return answer(req.url, req)
  },
})

export function lane(origins, more = {}) {
  const o = options(origins)
  return new Miniflare({ ...(convertV4MiniflareOptions ? convertV4MiniflareOptions(o) : o), ...more })
}
export function siren(cities, ago = 0) {
  const time = Math.floor(now() / 1000) - ago
  sockets['ws.tzevaadom.co.il']?.ws.send(
    JSON.stringify({ type: 'ALERT', data: { time, cities, threat: 0, isDrill: false } }),
  )
  return time
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787)
  const mf = lane(process.env.APP_ORIGINS ?? 'http://localhost:5173 http://localhost:4173', { host: '127.0.0.1', port })
  console.log(`the live lane, with stand-in sources: ${await mf.ready}`)
  const sound = () => siren(['חניתה', 'אבן מנחם'])
  setTimeout(sound, 40_000)
  setInterval(sound, 120_000)
}
