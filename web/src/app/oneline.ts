/* The bar that closed details leave on World says what is open and one line about it, so a place can be read without opening it
   (components/panelbar.tsx). Words only; tests/oneline.test.ts. */
import {
  NOW_WORD,
  boardTheatres,
  baseState,
  chanceWord,
  dayWord,
  shortDate,
  short,
  theatreWord,
  warnChance,
  type Brief,
  type BriefTheatre,
  type LiveMap,
  type PlacesFile,
  type Route,
} from '../data/data'
import { perDay } from '../data/events'
import { stateOf, timesUsual, timesWord } from '../data/list'

/* sounding: what the live lane says of sirens in Israel now, which takes the place of Today's own line */
type Data = { brief: Brief; live?: LiveMap; places?: PlacesFile; day: string | null; sounding?: string }
export type OneLine = { name: string; line: string | null }
const some = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

function theatreLine(t: BriefTheatre, { brief, day }: Data): string {
  if (day) {
    const lv = t.levels?.find(x => x[0] === day)?.[1]
    return lv ? `${dayWord(lv, day, brief.warningSince)} on ${shortDate(day)}` : `Not kept for ${shortDate(day)}`
  }
  const p = warnChance(t.warning)
  const state = p ? `${theatreWord(t)} ${p}` : theatreWord(t)
  return timesUsual(t.warning) == null ? state : `${state}, ${timesWord(t.warning)} usual`
}

export function oneLine(r: Route, d: Data): OneLine {
  const { brief, live, places, day, sounding } = d
  if (r.v === 'theatre') {
    const t = boardTheatres(brief).find(t => t.id === r.id)
    return t ? { name: short(t.name), line: theatreLine(t, d) } : { name: 'Theatre', line: null }
  }
  if (r.v === 'country') {
    const p = places?.places.find(p => p.k === 'c' && p.id === r.id)
    if (!p) return { name: 'Country', line: null }
    const danger = p.ch != null ? `tanding danger ${chanceWord(p.ch)}` : null
    return {
      name: p.s ?? p.n,
      line: p.now
        ? `${NOW_WORD[p.now]}${danger ? `, s${danger}` : ''}`
        : danger
          ? `S${danger}`
          : 'Standing danger not rated',
    }
  }
  if (r.v === 'site') {
    const b = live?.bases.find(b => b.id === r.id)
    const p = places?.places.find(p => p.k === 's' && p.id === r.id)
    return {
      name: (b?.name ?? p?.n ?? 'Site').split(/,|:/)[0],
      line: b ? baseState(b.state)[0] : p ? 'No satellite passes read yet' : null,
    }
  }
  if (r.v === 'lane') {
    const p = places?.places.find(p => p.k === 'l' && p.id === r.id)
    return { name: p?.n ?? 'Sea lane', line: 'Sea lane' }
  }
  if (sounding && !day) return { name: 'Today', line: sounding }
  const at = day ?? brief.generated.slice(0, 10),
    days = Array.from({ length: 7 }, (_, i) =>
      new Date(Date.parse(at + 'T12:00Z') - i * 864e5).toISOString().slice(0, 10),
    ),
    n = perDay(brief.feed, 'attack', days).reduce((a, b) => a + b, 0)
  return { name: day ? shortDate(day) : 'Today', line: `${some(n, 'ship')} attacked in 7 days` }
}

/* the closed list's bar: how many theatres stand out, "2 flaring up, 3 warnings" */
export function countsLine(theatres: BriefTheatre[]): string {
  const n = { flaring: 0, warning: 0, watch: 0, steady: 0 }
  for (const t of theatres) n[stateOf(t)] += 1
  const parts = [n.flaring && `${n.flaring} flaring up`, n.warning && some(n.warning, 'warning')].filter(Boolean)
  return parts.length ? parts.join(', ') : n.watch ? `${n.watch} on watch` : 'All steady'
}
