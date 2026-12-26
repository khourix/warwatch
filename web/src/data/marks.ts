/* The marks on the globe as pages (docs/DESIGN.md, "The right panel"): the name each has in an address, which must not change from one
   run to the next, and the way back from a name to what it stands for. A ship report has the UK Navy's number, an aircraft the code its
   transponder sends, a warship its hull number, an alert its agency's own event number, an airport its ICAO code; the others go by where
   and when. Rules only, no drawing; tests/marks.test.ts. */
import {
  NATURAL,
  shortDate,
  type LiveMap,
  type LonLat,
  type MapAircraft,
  type MapAirport,
  type MapAlert,
  type MapDark,
  type MapDiversion,
  type MapFire,
  type MapLoiter,
  type MapShip,
  type MapWarning,
  type ShipReport,
} from './data'
import type { MarkKind } from '../app/address'
import { hashOf, type LaneMark, type LaneMarks } from './livelane'

type What = {
  ship: ShipReport
  air: MapAircraft
  navy: MapShip
  heat: MapFire
  alert: MapAlert
  airport: MapAirport
  sea: MapWarning
  flight: MapDiversion
  dark: MapDark
  loiter: MapLoiter
  /* the live lane's own (livelane.ts): sirens and air raids, fresh heat, fighting in the news */
  siren: LaneMark
  hot: LaneMark
  fight: LaneMark
}
export type Mark<K extends MarkKind = MarkKind> = { [P in K]: { kind: P; id: string; x: What[P] } }[K]
export const LANE_KINDS = ['siren', 'hot', 'fight'] as const
export type LaneKind = (typeof LANE_KINDS)[number]
export const isLane = (k: MarkKind): k is LaneKind => (LANE_KINDS as readonly string[]).includes(k)
/* the files the marks come from, and the live lane; one that has not been read yet is undefined */
export type MarkFiles = { live?: LiveMap; ships?: ShipReport[]; alerts?: MapAlert[]; lane?: LaneMarks }

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const at = (ll: LonLat) => `${ll[0]},${ll[1]}`
/* USS Bulkeley (DDG-84) is ddg-84; a ship with no hull number goes by its name */
const shipName = (x: MapShip) => slug(/\(([A-Z]{2,4}-\d+)\)/.exec(x.name)?.[1] ?? x.name)
const NAME: { [K in MarkKind]: (x: What[K]) => string } = {
  ship: x => x.id || `${x.day},${at(x.ll)}`,
  air: x => x.hex || slug(x.call) || at(x.ll),
  navy: x => shipName(x) || at(x.ll),
  heat: x => `${at(x.ll)},${x.time || x.date}`,
  alert: x => x.id || slug(`${x.title} ${x.date ?? ''}`).slice(0, 110),
  airport: x => x.icao.toLowerCase(),
  sea: x => x.id || at(x.ll),
  flight: x => `${slug(x.call)}-${x.time}`,
  dark: x => `${at(x.ll)},${x.date}`,
  loiter: x => `${slug(x.name) || at(x.ll)},${x.start}`,
  siren: x => hashOf(x.id), // its own name can hold Hebrew
  hot: x => x.id,
  fight: x => x.id,
}
/* aircraft in an emergency are a list of their own in the file */
const FROM: { [K in MarkKind]: (f: MarkFiles) => What[K][] | undefined } = {
  ship: f => f.ships,
  air: f => f.live && [...f.live.aircraft, ...f.live.squawks],
  navy: f => f.live?.ships,
  heat: f => f.live?.fires,
  alert: f => f.alerts,
  airport: f => f.live && (f.live.airports ?? []),
  sea: f => f.live?.warnings,
  flight: f => f.live && (f.live.diversions ?? []),
  dark: f => f.live && (f.live.darkShips ?? []),
  loiter: f => f.live && (f.live.loitering ?? []),
  siren: f => f.lane?.siren,
  hot: f => f.lane?.hot,
  fight: f => f.lane?.fight,
}
/* every mark of one kind, in its file's order, each under a name of its own. Two that would share one are told apart by their order: a
   ship that two sources list, or an alert the map shows on the capital of each country it names. */
const made = new WeakMap<object, Map<MarkKind, Mark[]>>()
export function marksOf<K extends MarkKind>(kind: K, f: MarkFiles): Mark<K>[] | undefined {
  const file: object | undefined = isLane(kind)
    ? f.lane
    : kind === 'ship'
      ? f.ships
      : kind === 'alert'
        ? f.alerts
        : f.live
  if (!file) return undefined
  const kept = made.get(file) ?? new Map<MarkKind, Mark[]>()
  made.set(file, kept)
  if (!kept.has(kind)) {
    const had = new Map<string, number>()
    kept.set(
      kind,
      (FROM[kind](f) ?? []).map(x => {
        const name = `${kind}:${NAME[kind](x)}`,
          n = (had.get(name) ?? 0) + 1
        had.set(name, n)
        return { kind, id: n > 1 ? `${name}-${n}` : name, x } as unknown as Mark
      }),
    )
  }
  return kept.get(kind) as unknown as Mark<K>[]
}
export const kindOfMark = (id: string) => id.slice(0, id.indexOf(':')) as MarkKind
/* undefined: its file has not been read yet; null: the file has no such mark */
export function findMark(id: string, f: MarkFiles): Mark | null | undefined {
  const all = marksOf(kindOfMark(id), f) as Mark[] | undefined
  return all && (all.find(m => m.id === id) ?? null)
}

/* ---------------------------------------------------------------- in words */
const FIRE_WORD: Record<string, string> = {
  anom: 'Unusual heat',
  hot: 'Much more heat than usual',
  unex: 'Heat with no known source',
  ind: 'Industry or gas flare',
  seas: 'Farm or grass burning',
  volc: 'Volcano',
  off: 'Offshore platform',
}
export const fireWord = (c: string) => FIRE_WORD[c] || 'Heat'
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
/* what one is called: the title of its page, its window and the bar of a closed panel */
export function markName(m: Mark): string {
  switch (m.kind) {
    case 'ship':
      return m.x.what
    case 'air':
      return m.x.call || m.x.r || m.x.hex || 'Military aircraft'
    case 'navy':
      return m.x.name
    case 'heat':
      return m.x.site ? `Heat near ${m.x.site}` : fireWord(m.x.class)
    case 'alert': {
      const quake = /^M ([\d.]+) - (.+)$/.exec(m.x.title)
      return quake ? `Magnitude ${quake[1]} earthquake, ${quake[2]}` : m.x.title
    }
    case 'airport':
      return m.x.name
    case 'sea':
      return `Sea warning ${m.x.id}`
    case 'flight':
      return m.x.kind === 'turnback' ? `${m.x.call} turned back` : `${m.x.call} landed at ${m.x.landed}`
    case 'dark':
      return `${plural(m.x.count, 'ship')} with no transponder`
    case 'loiter':
      return m.x.name || 'A vessel waiting at sea'
    default:
      return m.x.title
  }
}
/* the one line about it that a closed panel and a list give */
export function markLine(m: Mark): string {
  switch (m.kind) {
    case 'ship':
      return `${m.x.where}, ${shortDate(m.x.day)}`
    case 'air':
      return [typeOf(m.x), m.x.o || m.x.ct].filter(Boolean).join(', ') || 'Military aircraft'
    case 'navy':
      return placeOfShip(m.x) ?? navyWord(m.x)
    case 'heat':
      return `${Math.round(m.x.mw)} megawatts, ${shortDate(m.x.date)}`
    case 'alert':
      return [cap(m.x.kind), m.x.date && shortDate(m.x.date)].filter(Boolean).join(', ')
    case 'airport':
      return `${m.x.departures} departures, usually ${Math.round(m.x.usual)}`
    case 'sea':
      return m.x.issued ? `Issued ${shortDate(m.x.issued)}` : 'US sea warnings (NGA)'
    case 'flight':
      return `${m.x.from}, ${shortDate(m.x.date)}`
    case 'dark':
      return `Seen on radar, ${shortDate(m.x.date)}`
    case 'loiter':
      return `${plural(m.x.hours, 'hour')}, from ${shortDate(m.x.start.slice(0, 10))}`
    default:
      return m.x.line
  }
}
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
/* "Boeing 767-300", without the maker's own notes in brackets, or the code it is filed under */
export const typeOf = (a: MapAircraft) => (a.d || '').replace(/\s*\(.*\)$/, '') || a.t || ''
/* the US Navy gives a region; a ship heard over its transponder has a position, which its page writes in degrees */
export const placeOfShip = (x: MapShip) => (x.loc && !/\d/.test(x.loc) ? x.loc : null)
export const navyWord = (x: MapShip) =>
  /^law enforcement/i.test(x.g ?? '')
    ? 'Coast guard or police ship'
    : x.k === 'carrier'
      ? 'Aircraft carrier'
      : x.k === 'amphib'
        ? 'Amphibious ship'
        : 'Warship'

/* ---------------------------------------------------------------- which stand next to it */
/* nautical miles between two points */
export function milesBetween(a: LonLat, b: LonLat): number {
  const R = 3440.065,
    r = Math.PI / 180,
    dLat = (b[1] - a[1]) * r,
    dLon = (b[0] - a[0]) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
export const KM_PER_MILE = 1.852
/* the others of its kind within so many nautical miles, the closest first */
export const nearMark = <K extends MarkKind>(m: Mark<K>, all: Mark<K>[], miles: number): [Mark<K>, number][] =>
  all
    .filter(o => o.id !== m.id)
    .map((o): [Mark<K>, number] => [o, milesBetween(m.x.ll, o.x.ll)])
    .filter(([, d]) => d <= miles)
    .sort((a, b) => a[1] - b[1])
/* a volcano's heat is no sign of anything, however much it stands out */
const heatScore = (x: MapFire) => (NATURAL.has(x.class) ? 0 : x.score)
/* an airport stands out when its departures fell well below usual (2), or flights were turned away from it this week (1) */
export const airportState = (a: MapAirport) =>
  a.usual >= 10 && a.departures <= 0.6 * a.usual ? 2 : a.divertedAway > 0 || a.turnbacks > 0 ? 1 : 0
/* The order ↑ and ↓ go through the marks of a kind, where no list was open before: reports, alerts and warnings as their file has them,
   the newest first; heat by how much it stands out; an airport by how far it is under its usual; the rest by name. */
export function inOrder<K extends MarkKind>(kind: K, all: Mark<K>[]): Mark<K>[] {
  const by: Partial<Record<MarkKind, (a: Mark, b: Mark) => number>> = {
    heat: (a, b) => heatScore((b as Mark<'heat'>).x) - heatScore((a as Mark<'heat'>).x),
    airport: (a, b) => airportState((b as Mark<'airport'>).x) - airportState((a as Mark<'airport'>).x),
    air: byName,
    navy: byName,
    loiter: byName,
  }
  const sort = by[kind]
  return sort ? [...all].sort(sort as (a: Mark<K>, b: Mark<K>) => number) : all
}
const byName = (a: Mark, b: Mark) => markName(a).localeCompare(markName(b))
