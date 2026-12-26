/* Kestrel's addresses (audit S1: kept apart from the page so their rules have unit tests, tests/address.test.ts). No DOM here:
   the root and the current address are passed in by data.ts. */
export type Route =
  | { v: 'brief' }
  /* wire: the tripwire its Overview opens at. of: on the Signals tab of a page a theatre shares with its country (pairs.ts), the
     country's own signals */
  | ({ v: 'theatre'; id: string; tab?: string; wire?: string; of?: 'country' } & Wide)
  | ({ v: 'site'; id: string; tab?: 'history' } & Wide)
  | ({ v: 'lane'; id: string } & Wide)
  | { v: 'places'; q?: PlacesQuery }
  /* a signal opens in a drawer over the page it was opened from: over, kept in the history step, never in the address */
  | { v: 'signal'; id: string; over?: Route }
  /* one mark of the globe (data/marks.ts names them) and one of World's lists. Each stands on a place, World itself where none is
     named, and the place is the address's own path: /iran/?mark=ship:ukmto-261, /?list=ships&at=56.4,25.3&km=180 */
  | { v: 'mark'; id: string; over?: Under }
  | { v: 'list'; list: ListName; at?: [lon: number, lat: number]; km?: number; over?: Under }
  /* by: the page by country instead of by theatre */
  | { v: 'signals'; th?: string; by?: 'country'; place?: string; group?: string; show?: SignalsShow }
  | { v: 'record'; tab?: string }
  | { v: 'map' }
  | { v: 'ground'; show?: 'changed' }
  | { v: 'glossary'; term?: string }
  | { v: 'wall' }
  | ({ v: 'country'; id: string; tab?: string } & Wide)
  | { v: 'notfound'; kind: 'page' | 'theatre' | 'site' | 'lane' | 'signal' | 'country'; id?: string }

/* a place's page as its full briefing, over the whole of World: ?view=full */
type Wide = { full?: boolean }
export type Place = Extract<Route, { v: 'theatre' | 'country' | 'site' | 'lane' }>
export const isPlace = (r: Route): r is Place => ['theatre', 'country', 'site', 'lane'].includes(r.v)

/* the pages a mark or a list can stand on: World and the places that open in its right panel */
export type Under = Extract<Route, { v: 'brief' | 'theatre' | 'country' | 'site' | 'lane' }>
const STANDS_ON = ['brief', 'theatre', 'country', 'site', 'lane']
export const standsOn = (r: Route): r is Under => STANDS_ON.includes(r.v)
export const LISTS = ['tripwires', 'sites', 'signals', 'ships', 'health'] as const
export type ListName = (typeof LISTS)[number]
/* the kinds of mark a name can begin with */
export const MARKS = [
  'ship',
  'air',
  'navy',
  'heat',
  'alert',
  'airport',
  'sea',
  'flight',
  'dark',
  'loiter',
  'siren',
  'hot',
  'fight',
] as const
export type MarkKind = (typeof MARKS)[number]
const MARK_ID = new RegExp(`^(${MARKS.join('|')}):[\\w.,:/-]{1,120}$`)

/* which of the signals the list shows; all of them leaves the address bare */
export const SIGNALS_SHOW = ['unusual', 'strong', 'off', 'tripwires'] as const
export type SignalsShow = (typeof SIGNALS_SHOW)[number]

/* Places' filters (KESTREL_SPEC.md 4.4) and its order, in the address in this key order, empty keys left out. sort is a column, with a
   minus for the other way round; highest first is the usual order and is left out. */
export type PlacesQuery = {
  kind?: 'country' | 'theatre' | 'lane' | 'site' | 'all'
  cont?: string
  level?: 'watch' | 'elevated' | 'critical'
  now?: 'war' | 'strikes' | 'tension'
  sees?: 'poor'
  q?: string
  sort?: string
}
const PQ_KEYS = ['kind', 'cont', 'level', 'now', 'sees', 'q', 'sort'] as const
export const PLACES_SORT = ['name', 'kind', 'in', 'now', 'level', 'reading', 'tw', 'sees'] as const
const PQ_OK: { [K in keyof PlacesQuery]: (v: string) => boolean } = {
  kind: v => ['country', 'theatre', 'lane', 'site', 'all'].includes(v),
  cont: v => ['AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA'].includes(v),
  level: v => ['watch', 'elevated', 'critical'].includes(v),
  now: v => ['war', 'strikes', 'tension'].includes(v),
  sees: v => v === 'poor',
  q: v => v.trim().length > 0 && v.length <= 60,
  sort: v => (PLACES_SORT as readonly string[]).includes(v.replace(/^-/, '')),
}
/* a value a key does not allow is left out, so a hand-edited address still opens Places */
export function placesQuery(q: URLSearchParams): PlacesQuery | undefined {
  const out: Record<string, string> = {}
  for (const k of PQ_KEYS) {
    const v = q.get(k)
    if (v != null && PQ_OK[k]!(v)) out[k] = v
  }
  return Object.keys(out).length ? (out as PlacesQuery) : undefined
}
/* The kind Places lists. Opened with no filter it lists countries, highest first; a search or a filter that names no kind looks
   through every kind, so "hormuz" typed there finds the strait. */
export const placesKind = (q?: PlacesQuery): NonNullable<PlacesQuery['kind']> =>
  q?.kind ?? (q && Object.keys(q).some(k => k !== 'sort') ? 'all' : 'country')
/* the filtered list in words, for the page's title and the Back arrow of a place opened from it: "critical countries in Africa" */
const KIND_MANY = { country: 'countries', theatre: 'theatres', lane: 'sea lanes', site: 'sites', all: 'places' }
const LEVEL_SAY = { watch: 'at Watch or above', elevated: 'at Elevated or above' }
const NOW_SAY = { war: 'at war', strikes: 'under strikes', tension: 'under tension' }
export const CONTINENT: Record<string, string> = {
  AF: 'Africa',
  AS: 'Asia',
  EU: 'Europe',
  NA: 'North America',
  SA: 'South America',
  OC: 'Oceania',
  AN: 'Antarctica',
}
export function placesWords(q?: PlacesQuery): string {
  return [
    q?.level === 'critical' && 'critical',
    KIND_MANY[placesKind(q)],
    q?.level && q.level !== 'critical' && LEVEL_SAY[q.level],
    q?.now && NOW_SAY[q.now],
    q?.sees && 'with little data',
    q?.cont && `in ${CONTINENT[q.cont]}`,
    q?.q && `matching “${q.q.trim()}”`,
  ]
    .filter(Boolean)
    .join(' ')
}
export function placesSearch(q?: PlacesQuery) {
  const u = new URLSearchParams()
  for (const k of PQ_KEYS) if (q?.[k]) u.set(k, q[k]!)
  const s = u.toString()
  return s ? '?' + s : ''
}

/* The second word of a theatre's and a country's address, which opens the page at one of its sections (KESTREL_SPEC.md 8.3): `now` is
   the place's own address, the others a step below it. A section with nothing in it is left out, and its address opens the page at
   its top. */
export const PLACE_TABS = ['now', 'signals', 'ground', 'history', 'context']
/* The words after a place's name in the title of a window, which are the name of the section its address opens at. The addresses keep
   the words the tabs had, so an old link still opens; pages.py writes the same titles for readers that run no script. */
export const TAB_WORD: Record<'theatre' | 'country', Record<string, string>> = {
  theatre: { signals: 'Signals', ground: 'Sites', history: 'History', context: 'Who is involved' },
  country: { signals: 'Signals', ground: 'Places', history: 'History', context: 'Travel advice' },
}
/* ids (section 4.3): a country is its ISO3 code in lower case; a signal of a place is its family, a dot and the place's id, where a
   three-character place id is a country's code */
const COUNTRY_ID = /^[a-z]{3}$/
const PLACE_ID = /^[a-z0-9_]+$/
/* Every such word there has been. A place that has no section by it opens at its top (a sea lane has no `ground`) instead of saying
   there is no such place; any other word is still an address that is wrong. */
const TAB_NAMES = ['now', 'overview', 'signals', 'ground', 'history', 'context', 'markets', 'alerts']
export const isTabName = (t?: string) => !!t && TAB_NAMES.includes(t)
const okSignal = (id: string) => {
  const dot = id.indexOf('.')
  if (dot < 0) return true
  const [fam, place] = [id.slice(0, dot), id.slice(dot + 1)]
  return /^[a-z_]+$/.test(fam) && (place.length === 3 ? COUNTRY_ID.test(place) : /^[a-z0-9_]+$/.test(place))
}

/* Routes are real paths under the root, so each theatre can carry its own share card: /kestrel/iran/, /kestrel/iran/ground/,
   /kestrel/base/<id>/, /kestrel/signal/<id>/, /kestrel/signals/, /kestrel/ground/, /kestrel/record/, /kestrel/map/, /kestrel/guide/, /kestrel/wall/,
   /kestrel/places/ (with its filters in the query), /kestrel/site/<id>/, and /kestrel/country/<iso3>/ (a country's ISO3 code
   in lower case, which no theatre uses) with its tabs /kestrel/country/<iso3>/<tab>/. An id that breaks its kind's rule opens
   Not found for that kind. Old addresses still open their page, and the app swaps the address bar (KESTREL_SPEC.md 4.5): the
   Guide's /glossary/ to /guide/ (audit S5), /base/<id>/ to /site/<id>/, and /country/ to /places/?kind=country. */
export const VIEWS = [
  'base',
  'site',
  'places',
  'lane',
  'watchlist',
  'signal',
  'signals',
  'record',
  'map',
  'ground',
  'guide',
  'glossary',
  'wall',
  'country',
]
export function parsePath(rel: string): Route {
  const q = new URLSearchParams(rel.split('#')[0].split('?')[1] || '')
  const place = pathOf(rel, q),
    r: Route = isPlace(place) && q.get('view') === 'full' ? { ...place, full: true } : place
  return standsOn(r) ? (markOrList(q, r) ?? r) : r.v === 'map' ? (markOrList(q) ?? r) : r
}
/* what stands on a place: a mark, or a list. A value it does not know is dropped, and the place opens without it. */
function markOrList(q: URLSearchParams, under?: Under): Route | null {
  const over = under && under.v !== 'brief' ? { over: under } : {}
  const mark = q.get('mark')
  if (mark && MARK_ID.test(mark)) return { v: 'mark', id: mark, ...over }
  const list = LISTS.find(x => x === q.get('list'))
  if (!list) return null
  const at = list === 'ships' ? pointOf(q.get('at')) : null,
    km = Number(q.get('km'))
  return { v: 'list', list, ...(at ? { at, km: km > 0 && km <= 2000 ? Math.round(km) : NEAR_KM } : {}), ...over }
}
/* how far around a point a group of ships reaches when the address does not say */
const NEAR_KM = 180
/* "56.4,25.3": longitude first, as in every file */
function pointOf(v: string | null): [number, number] | null {
  const [lon, lat, more] = (v ?? '').split(',').map(x => (x.trim() ? Number(x) : NaN))
  return more === undefined && Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? [lon, lat] : null
}
function pathOf(rel: string, q: URLSearchParams): Route {
  const p = rel
    .split(/[?#]/)[0]
    .split('/')
    .filter(x => x && x !== 'index.html')
    .map(decodeURIComponent)
  /* a place with no tabs: its address, or a tab it does not have, which opens the place itself */
  const noTab = !p[2] || (isTabName(p[2]) && !p[3])
  if ((p[0] === 'site' || p[0] === 'base') && p[1])
    return PLACE_ID.test(p[1]) && noTab
      ? {
          v: 'site',
          id: p[1],
          ...(q.get('tab') === 'history' ? { tab: 'history' as const } : {}),
        }
      : { v: 'notfound', kind: 'site', id: p[1] }
  if (p[0] === 'places') {
    if (p[1]) return { v: 'notfound', kind: 'page', id: `/${p.join('/')}/` }
    const pq = placesQuery(q)
    return pq ? { v: 'places', q: pq } : { v: 'places' }
  }
  if (p[0] === 'signal' && p[1])
    return okSignal(p[1]) ? { v: 'signal', id: p[1] } : { v: 'notfound', kind: 'signal', id: p[1] }
  /* a page with no pages under it: anything after its name is an address that is wrong, and says so */
  const wrong: Route = { v: 'notfound', kind: 'page', id: `/${p.join('/')}/` }
  if (p[0] === 'signals') {
    if (p[2]) return wrong
    const place = q.get('place'),
      group = q.get('group'),
      show = SIGNALS_SHOW.find(x => x === q.get('show'))
    return {
      v: 'signals',
      th: p[1],
      ...(!p[1] && q.get('by') === 'country' ? { by: 'country' as const } : {}),
      ...(place ? { place } : {}),
      ...(group ? { group } : {}),
      ...(show ? { show } : {}),
    }
  }
  if (['record', 'map', 'ground', 'guide', 'glossary', 'wall'].includes(p[0])) {
    if (p[1]) return wrong
    const tab = q.get('tab')
    if (p[0] === 'record') return { v: 'record', ...(tab ? { tab } : {}) }
    if (p[0] === 'ground') return { v: 'ground', ...(q.get('show') === 'changed' ? { show: 'changed' as const } : {}) }
    if (p[0] === 'guide' || p[0] === 'glossary') return { v: 'glossary' }
    return { v: p[0] as 'map' | 'wall' }
  }
  if (p[0] === 'country') {
    if (!p[1]) return { v: 'places', q: { kind: 'country' } }
    if (!COUNTRY_ID.test(p[1])) return { v: 'notfound', kind: 'country', id: p[1] }
    if (!p[2]) return { v: 'country', id: p[1] }
    if (p[2] !== 'now' && PLACE_TABS.includes(p[2]) && !p[3]) return { v: 'country', id: p[1], tab: p[2] }
    return noTab ? { v: 'country', id: p[1] } : { v: 'notfound', kind: 'page', id: `/${p.join('/')}/` }
  }
  /* a sea lane (K8, 8.6): /lane/<id>/, one page with no tabs */
  if (p[0] === 'lane' && p[1])
    return PLACE_ID.test(p[1]) && noTab ? { v: 'lane', id: p[1] } : { v: 'notfound', kind: 'lane', id: p[1] }
  /* the watchlist comes later: until then its address opens Not found */
  if (p[0] === 'lane' || p[0] === 'watchlist') return { v: 'notfound', kind: 'page', id: `/${p.join('/')}/` }
  if (p[0] && !VIEWS.includes(p[0])) {
    const wire = p[1] ? null : q.get('wire')
    return {
      v: 'theatre',
      id: p[0],
      tab: p[1],
      ...(wire && /^[a-z_]+$/.test(wire) ? { wire } : {}),
      ...(p[1] === 'signals' && q.get('of') === 'country' ? { of: 'country' as const } : {}),
    }
  }
  return { v: 'brief' }
}
/* a query as people read it: the marks a query may hold as they are stay as they are */
export const plainQuery = (s: string) =>
  s.replace(/%2E/gi, '.').replace(/%3A/gi, ':').replace(/%2C/gi, ',').replace(/%2F/gi, '/')
export const pathFor = (r: Route, here = ''): string =>
  r.v === 'mark' || r.v === 'list'
    ? withQuery(pathFor(r.over ?? { v: 'brief' }), ownQuery(r))
    : isPlace(r) && r.full
      ? withQuery(placePath(r, here), { view: 'full' })
      : placePath(r, here)
const withQuery = (path: string, q: Record<string, string>) => {
  const [p, had] = path.split('?'),
    u = new URLSearchParams(had)
  for (const [k, v] of Object.entries(q)) u.set(k, v)
  return `${p}?${plainQuery(u.toString())}`
}
const ownQuery = (r: Extract<Route, { v: 'mark' | 'list' }>): Record<string, string> =>
  r.v === 'mark'
    ? { mark: r.id }
    : { list: r.list, ...(r.at ? { at: r.at.join(','), km: String(r.km ?? NEAR_KM) } : {}) }
const placePath = (r: Exclude<Route, { v: 'mark' | 'list' }>, here: string) =>
  r.v === 'brief'
    ? ''
    : r.v === 'notfound'
      ? here.replace(/^\//, '')
      : r.v === 'theatre'
        ? `${r.id}/${r.tab && r.tab !== 'now' ? r.tab + '/' + (r.of && r.tab === 'signals' ? '?of=country' : '') : r.wire ? `?wire=${r.wire}` : ''}`
        : r.v === 'site' && r.tab
          ? `site/${encodeURIComponent(r.id)}/?tab=${r.tab}`
          : r.v === 'record' && r.tab
            ? `record/?tab=${encodeURIComponent(r.tab)}`
            : r.v === 'ground' && r.show
              ? `ground/?show=${r.show}`
              : r.v === 'site' || r.v === 'signal' || r.v === 'lane'
                ? `${r.v}/${encodeURIComponent(r.id)}/`
                : r.v === 'places'
                  ? `places/${placesSearch(r.q)}`
                  : r.v === 'signals'
                    ? `signals/${r.th ? r.th + '/' : ''}${signalsQuery(r)}`
                    : r.v === 'glossary'
                      ? `guide/${r.term ? '#' + r.term : ''}`
                      : r.v === 'country'
                        ? `country/${r.id}/${r.tab && r.tab !== 'now' ? r.tab + '/' : ''}`
                        : `${r.v}/`
function signalsQuery(r: { by?: string; place?: string; group?: string; show?: string }) {
  const q = new URLSearchParams()
  if (r.by) q.set('by', r.by)
  if (r.place) q.set('place', r.place)
  if (r.group) q.set('group', r.group)
  if (r.show) q.set('show', r.show)
  const s = q.toString()
  return s ? '?' + s : ''
}
/* old hash links are read only where they lived: the root (the old page) and /next/ (the preview); elsewhere a hash is an anchor.
   rel is the path under the root */
export const isLegacyPath = (rel: string) => /^(index\.html)?$/.test(rel) || /^next\/?(index\.html)?$/.test(rel)

/* Links from before the switch-over still work: the preview's #/theatre/iran/now and the old page's #iran/signals, #signals?q=…, #record */
export function legacyHash(h: string): Route | null {
  const raw = decodeURIComponent(h.replace(/^#/, ''))
  if (!raw) return null
  if (raw.startsWith('/')) {
    const p = raw.split('/').filter(Boolean)
    return p[0] === 'theatre' && p[1] ? { v: 'theatre', id: p[1], tab: p[2] } : parsePath(p.join('/'))
  }
  const [a, b] = raw.split('?')[0].split('/')
  if (a === 'overview' || a === 'region') return { v: 'brief' }
  if (a === 'signals') return { v: 'signals' }
  if (a === 'activity' || a === 'assets') return { v: 'map' }
  if (a === 'record' || a === 'settings' || a === 'system') return { v: 'record' }
  if (/^[a-z_]+$/.test(a))
    return {
      v: 'theatre',
      id: a,
      tab: b === 'signals' || b === 'markets' ? 'signals' : b === 'history' || b === 'alerts' ? 'history' : undefined,
    }
  return null
}
