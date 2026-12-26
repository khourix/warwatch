/* The map's layers: which marks it draws. The choice is kept in this browser and, when it differs from the usual set, in the
   address (?l=bases.fires), so a copied link reopens the map as it was. Kept apart from MapView so the shell can hold the choice
   before the map library has loaded. */

import { laneOn } from '../data/livelane'

export type Layer =
  | 'incidents'
  | 'bases'
  | 'quiet'
  | 'war'
  | 'aircraft'
  | 'ships'
  | 'dark'
  | 'fires'
  | 'alerts'
  | 'airports'
  | 'warnings'
  | 'blind'
  | 'names'
  | 'sirens'
  | 'hot'
  | 'fighting'
/* key, name, the map layers it switches, what its mark is, in the order the Layers panel lists them (layerpanel.tsx). Aircraft carry
   the diverted and turned-back flights, and dark ships the loitering carrier vessels (both from Global Fishing Watch). Official
   alerts (December 2026) cover every country, not only the theatres. Sees little (KESTREL_SPEC.md 9) hatches the countries live.json's
   sight names, poor or unknown (countrydata.overall: thin news, few aircraft heard, few internet tests), so silence there does not read
   as calm. */
/* the live lane's three (data/livelane.ts), at the end so that an address from before keeps its meaning. With the lane switched off they are
   not in the list, and nothing on the map or in the panel tells of them. */
const LANE_LAYERS: [Layer, string, string[], string][] = [
  [
    'sirens',
    'Sirens and air raids',
    ['sirens', 'sirens-glow'],
    'Live: red while sirens sound in Israel, orange for a new alert in Ukraine, hollow for one that has stood for days',
  ],
  ['hot', 'Heat in the last 6 hours', ['hot'], 'Live: seen from space every 10 minutes, cause unknown'],
  ['fighting', 'Fighting in the news', ['fighting'], 'Live: places that two or more articles name, read by a machine'],
]
export const LAYERS: [Layer, string, string[], string][] = [
  [
    'incidents',
    'Ships attacked',
    ['incidents', 'incidents-n', 'incidents-num'],
    'Reported to the UK Navy: filled for two days, and one ring with a number where several are close together',
  ],
  [
    'bases',
    'Sites that look different',
    ['bases', 'bases-halo'],
    'On radar pictures: orange after two passes, amber after one',
  ],
  [
    'quiet',
    'Every other site watched',
    ['bases-q', 'bases-q-cluster', 'bases-q-num'],
    'Sites that look as usual, from a closer view',
  ],
  ['war', 'Where war is under way', ['war'], 'Hatched, whatever the next four weeks say'],
  [
    'aircraft',
    'Military aircraft',
    ['aircraft', 'aircraft-cluster', 'diversions'],
    'Heard in the last hour, pointing along their course, and flights diverted or turned back',
  ],
  ['ships', 'Warships', ['ships', 'ship-trails'], 'From the weekly fleet tracker'],
  [
    'dark',
    'Ships gone dark',
    ['dark', 'loitering'],
    'Seen on radar with no transponder, and carriers loitering at sea',
  ],
  [
    'fires',
    'Heat',
    ['fires'],
    'Fires seen by NASA VIIRS: orange when unusual, faint when somewhat unusual, grey otherwise',
  ],
  [
    'alerts',
    'Official alerts',
    ['alerts'],
    'Disasters, earthquakes, outbreaks and internet outages, as GDACS, USGS, WHO and IODA report them',
  ],
  ['airports', 'Airports', ['airports'], 'Orange where departures fell under 60% of usual'],
  ['warnings', 'Sea warnings', ['warnings'], 'Areas that ships are told to avoid'],
  [
    'blind',
    'Sees little',
    ['blind'],
    'Hatched in grey: thin news, few aircraft heard and few internet tests, so quiet there is not calm',
  ],
  ['names', 'Names of seas and cities', [], 'Seas from the whole globe on, cities from closer in'],
  ...(laneOn ? LANE_LAYERS : []),
]
/* how many days back the ship reports go */
export const AGES = [7, 14, 30, 90] as const
type Age = (typeof AGES)[number]
export type Layers = Record<Layer, boolean> & { age: Age }
const KEYS = LAYERS.map(l => l[0])
/* what is new, and nothing else, starts on: the ships attacked, the sites that changed, and where war is under way. A map that starts
   with every mark on it (1,576 of heat, 750 dark ships) shows none of them (22 December 2026). */
export const DEFAULT_LAYERS: Layers = {
  incidents: true,
  bases: true,
  quiet: false,
  war: true,
  aircraft: false,
  ships: false,
  dark: false,
  fires: false,
  alerts: false,
  airports: false,
  warnings: false,
  blind: false,
  names: true,
  sirens: true,
  hot: false,
  fighting: false,
  age: 30,
}
const KEY = 'ww-layers'
/* the usual sets before this one, newest first, and the layer that each brought: a choice kept from then is read as what the reader had
   changed, on top of today's usual set */
const OF_22_DECEMBER: Partial<Layers> = {
  bases: true,
  quiet: false,
  fires: false,
  aircraft: false,
  ships: false,
  incidents: true,
  dark: false,
  airports: false,
  warnings: false,
  alerts: true,
  blind: false,
}
const BEFORE: Partial<Layers> = {
  bases: true,
  fires: true,
  aircraft: true,
  ships: true,
  incidents: true,
  dark: true,
  airports: false,
  warnings: false,
  alerts: true,
  blind: true,
}
export function readLayers(kept: Partial<Layers>): Layers {
  if ('war' in kept) return { ...DEFAULT_LAYERS, ...kept, age: AGES.find(a => a === kept.age) ?? DEFAULT_LAYERS.age }
  const then = 'quiet' in kept ? OF_22_DECEMBER : BEFORE
  const changed = Object.entries(kept).filter(([k, on]) => k in then && on !== then[k as Layer])
  return { ...DEFAULT_LAYERS, ...Object.fromEntries(changed) }
}

export function loadLayers(): Layers {
  try {
    return readLayers(JSON.parse(localStorage.getItem(KEY) || '{}'))
  } catch {
    return { ...DEFAULT_LAYERS }
  }
}
export function saveLayers(l: Layers) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l))
  } catch {
    /* private mode: the choice lasts this visit */
  }
}
/* the address form: the layers that are on, in a fixed order, joined by dots, and the days of ship reports where they are not 30
   (d7); "none" when every one is off */
export const layersParam = (l: Layers) =>
  [KEYS.filter(k => l[k]).join('.') || 'none', ...(l.age === DEFAULT_LAYERS.age ? [] : ['d' + l.age])].join('.')
export const isDefault = (l: Layers) => l.age === DEFAULT_LAYERS.age && KEYS.every(k => l[k] === DEFAULT_LAYERS[k])
export function parseLayers(s: string | null): Layers | null {
  if (s == null) return null
  const said = s.split('.')
  const on = said.filter(k => (KEYS as string[]).includes(k)),
    age = AGES.find(a => said.includes('d' + a)) ?? DEFAULT_LAYERS.age
  return on.length || said.includes('none')
    ? ({ ...Object.fromEntries(KEYS.map(k => [k, on.includes(k)])), age } as Layers)
    : null
}
