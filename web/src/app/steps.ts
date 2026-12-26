/* The pages before and after the open one in World's right panel, in the order of the list it belongs to: the buttons in the panel's head
   and ↑ ↓ both go by this. A theatre and a country follow the list on the left as it is shown, a sea lane the lanes by name, a site
   its theatre's sites, and a signal, a mark or a site opened from a list that list (walk.ts). Rules only; tests/steps.test.ts. */
import type { PlaceRow, Route } from '../data/data'
import type { MarkKind } from './address'
import { COUNTRY_ORDER, findsPlace, type CountryOrder } from '../data/list'
import { countryOf } from './pairs'

export type Steps = { what: string; list: Route[]; at: number }
type Lists = {
  /* the list on the left, its order and what is typed in it */
  side: 'theatres' | 'countries'
  theatres: string[]
  by: CountryOrder
  find: string
  places: PlaceRow[]
  /* the watched sites of the open site's theatre */
  sites: string[]
  /* the signals, the marks or the sites of the list the open one came from */
  walk: string[]
  /* every mark of the open one's kind, where it came from no list */
  marks?: string[]
}

/* the countries as World's list shows them */
export const countriesIn = (places: PlaceRow[], by: CountryOrder, find: string) =>
  places.filter(p => p.k === 'c' && findsPlace(p, find)).sort(COUNTRY_ORDER[by])

/* "Next aircraft": what the buttons beside a mark's title lead to */
const STEP_WORD: Record<MarkKind, string> = {
  ship: 'report',
  air: 'aircraft',
  navy: 'ship',
  heat: 'place with heat',
  alert: 'alert',
  airport: 'airport',
  sea: 'warning',
  flight: 'flight',
  dark: 'place',
  loiter: 'ship',
  siren: 'alert',
  hot: 'place with heat',
  fight: 'place',
}

export function stepsOf(r: Route, l: Lists): Steps | null {
  const among = (what: string, ids: string[], here: string, to: (id: string) => Route): Steps | null => {
    const at = ids.indexOf(here)
    return at < 0 || ids.length < 2 ? null : { what, list: ids.map(to), at }
  }
  const country = (id: string, find: string) =>
    among(
      'country',
      countriesIn(l.places, l.by, find).map(p => p.id),
      id,
      id => ({ v: 'country', id }),
    )
  if (r.v === 'theatre') {
    const twin = l.side === 'countries' ? countryOf(r.id) : undefined
    return (twin && country(twin, l.find)) || among('theatre', l.theatres, r.id, id => ({ v: 'theatre', id }))
  }
  /* one that the list does not hold, found by the search or on a map, goes through all of them */
  if (r.v === 'country') return (l.side === 'countries' && country(r.id, l.find)) || country(r.id, '')
  if (r.v === 'site') {
    const to = (id: string): Route => ({ v: 'site', id })
    return among('site', l.walk, r.id, to) ?? among('site', l.sites, r.id, to)
  }
  if (r.v === 'lane')
    return among(
      'sea lane',
      l.places
        .filter(p => p.k === 'l')
        .sort((a, b) => a.n.localeCompare(b.n))
        .map(p => p.id),
      r.id,
      id => ({ v: 'lane', id }),
    )
  if (r.v === 'signal') return among('signal', l.walk, r.id, id => ({ v: 'signal', id }))
  if (r.v === 'mark') {
    const to = (id: string): Route => ({ v: 'mark', id, over: r.over }),
      what = STEP_WORD[r.id.slice(0, r.id.indexOf(':')) as MarkKind]
    return among(what, l.walk, r.id, to) ?? among(what, l.marks ?? [], r.id, to)
  }
  return null
}
