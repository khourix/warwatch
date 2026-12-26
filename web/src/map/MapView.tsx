import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import { Protocol, PMTiles } from 'pmtiles'
import { Layers as LayersIcon, Expand, Shrink, Plus, Minus, Scan, Map as MapIcon, Globe } from 'lucide-react'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { feature, mesh } from 'topojson-client'
import type { FeatureCollection } from 'geojson'
import coarse from 'world-atlas/countries-110m.json'
import { FRAMES, labelPoint } from './frames'
import { warningByCountry } from '../data/facts'
import { useReplay, WINDOW } from '../app/replay'
import {
  levelWord,
  short,
  asset,
  emergency,
  NATURAL,
  type Brief,
  type LiveMap,
  type LonLat,
  type Route,
  type MapBase,
  type BriefTheatre,
  usePlaces,
  useShips,
  useAlerts,
  useCountries,
  type CountryRow,
  useCountry,
  useLane,
  useLaneShapes,
  boardTheatres,
  levelSay,
  shortDate,
} from '../data/data'
import {
  airportState,
  findMark,
  kindOfMark,
  KM_PER_MILE,
  markLine,
  markName,
  marksOf,
  milesBetween,
  type Mark,
  type MarkFiles,
} from '../data/marks'
import { eventsOn } from '../data/events'
import { laneOn, type LaneMark, type LaneMarks } from '../data/livelane'
import type { MarkKind } from '../app/address'
import type { Focus } from './sat'
import { baseWord } from '../pages/ground'
import { reducedMotion as reduced } from '../app/settings'
import { ChartTable } from '../components/charttable'
import { LAYERS, type Layer, type Layers } from './layers'
import { byCore, eventStep, figure, usualStep, SHADES, type Shade, type Tint } from './land'
import { MapBar, MapKey, LandKey, LayerSheet, STEPS, stepWord, glass } from './layerpanel'
import { addHatch, addIcons, addLiveLayers, css, paintLive, RING, ringOf, steady } from './marks'
import { earthLayer, globeRadius, type Earth } from './earth'
import { around, fit, type Bounds } from './fit'
import { facing, place, siteName, towards, words, type Box, type Name, type Word } from './names'
import { hoverTheatre, NowMark, useHoveredTheatre } from '../components/ui'
import { attacksLine, byStatus, isTall, stateOf, timesUsual } from '../data/list'
import { dangerFor } from '../data/facts'
// the map's own styles load with the map, not with the first paint
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Free, Layout } from '../app/panels'
import { NAME } from '../data/brand'

/* The globe: MapLibre with the Natural Earth countries as a GeoJSON source, so it needs no tile server. The land is coloured through
   feature state by one scale at a time (land.ts), its relief and the glow at the rim are a layer of our own (earth.ts), and the marks
   are layers too (marks.ts). The names are HTML laid over the map, placed on every frame by a rule of their own (names.ts). */

maplibregl.setWorkerUrl(workerUrl) // MapLibre 6 ships its worker as a separate module; Vite copies it next to the app
const pmtiles = new Protocol()
maplibregl.addProtocol('pmtiles', pmtiles.tile)
/* world-atlas rings jump from 180° to -180° (Russia, Fiji), which the flat map draws as a line across the world: carry them on past 180° instead */
const unwrap = (ring: number[][]) => {
  let k = 0
  return ring.map((c, i) => {
    if (i) {
      const d = c[0] - ring[i - 1][0]
      if (d > 180) k -= 360
      else if (d < -180) k += 360
    }
    return [c[0] + k, c[1]]
  })
}
const toFC = (topo: any): FeatureCollection => {
  const fc = feature(topo, topo.objects.countries) as unknown as FeatureCollection
  fc.features = fc.features.filter(f => f.properties?.name !== 'Antarctica')
  for (const f of fc.features as any[]) {
    const g = f.geometry
    if (!g) continue
    if (g.type === 'Polygon') g.coordinates = g.coordinates.map(unwrap)
    else if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map((p: number[][][]) => p.map(unwrap))
  }
  return fc
}
/* the [west, south], [east, north] corners of a shape */
function bboxOf(g: GeoJSON.Geometry): [[number, number], [number, number]] | null {
  let w = Infinity,
    so = Infinity,
    e = -Infinity,
    n = -Infinity
  const walk = (c: any): void => {
    if (typeof c[0] === 'number') {
      w = Math.min(w, c[0])
      e = Math.max(e, c[0])
      so = Math.min(so, c[1])
      n = Math.max(n, c[1])
    } else c.forEach(walk)
  }
  if ('coordinates' in g) walk(g.coordinates)
  return w <= e
    ? [
        [w, so],
        [e, n],
      ]
    : null
}
/* one country's shape from an outlines file, by the name the file gives it */
function shapeOf(topo: any, name: string): GeoJSON.Feature | null {
  const g = topo?.objects.countries.geometries.find((x: any) => x.properties?.name === name)
  return g
    ? (toFC({ ...topo, objects: { countries: { type: 'GeometryCollection', geometries: [g] } } }).features[0] ?? null)
    : null
}
/* a theatre's outline (KESTREL_SPEC.md 9, layer 5): the outer edge of its core members, the borders between two of them left out,
   from the same shapes the land is drawn from */
function outlineOf(names: Set<string>, topo: any): GeoJSON.MultiLineString | null {
  if (!names.size) return null
  const has = (f: any) => names.has(f.properties?.name)
  const g = mesh(topo, topo.objects.countries, (a: any, b: any) =>
    a === b ? has(a) : has(a) !== has(b),
  ) as GeoJSON.MultiLineString
  return g.coordinates.length ? { type: 'MultiLineString', coordinates: g.coordinates.map(unwrap) } : null
}
/* every coast and border, for how near the globe comes to a point */
let edges: LonLat[][] | null = null
const coasts = () => (edges ??= mesh(coarse as any, (coarse as any).objects.countries).coordinates as LonLat[][])
export const HOME: LonLat = [50, 21] // the world view is a globe centred on the Middle East

/* hex colour a mixed into b at weight w (0..1) */
function mix(a: string, b: string, w: number) {
  const p = (h: string) => {
    const x = h.replace('#', '')
    return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16))
  }
  const A = p(a),
    B = p(b)
  return (
    '#' +
    A.map((v, i) =>
      Math.round(v * w + B[i] * (1 - w))
        .toString(16)
        .padStart(2, '0'),
    ).join('')
  )
}
/* the land's colour for each step of each scale, plain, under the pointer (lighter), and beside an open place (darker). Closer in the
   colours give way, so that the street map can be read over them. */
function landPaint(open: boolean): any {
  const land = css('--land'),
    lit = css('--lit')
  const at = (weight: number) => {
    const steps = (to: string, w: number) => [
      ...(Object.keys(STEPS) as Tint[]).flatMap(s =>
        STEPS[s].flatMap(({ step, token, share }) => [
          ['==', ['feature-state', s], step],
          mix(to, mix(css(token), land, share * weight), w),
        ]),
      ),
      mix(to, land, w),
    ]
    const own = ['case', ...steps(land, 0)]
    return [
      'case',
      ['boolean', ['feature-state', 'over'], false],
      ['case', ...steps(lit, 0.16)],
      ['boolean', ['feature-state', 'own'], !open],
      own,
      ['case', ...steps(css('--ocean'), 0.4)],
    ]
  }
  return ['interpolate', ['linear'], ['zoom'], 2.6, at(1), 5, at(0.55), 7, at(0.28)]
}
function paints() {
  return {
    /* the same levels as a rim (lvo), for country levels that have not shown skill: docs/ROLLUP_PLAN.md, an outline, not a fill */
    rim: css('--risk'),
    border: css('--border'),
    ocean: css('--ocean'),
    fg2: css('--fg2'),
    line2: css('--line2'),
    cool: css('--cool'),
    bg: css('--bg'),
    happened: css('--happened'),
    fg3: css('--fg3'),
    sel: css('--sel'),
  }
}

function worldZoom(w: number, h: number) {
  const R = Math.max(80, Math.min(w * 0.56, h * 0.5)) // globe radius in px: the globe spans the map, as in the prototype; never NaN on a zero-size first layout
  return Math.max(0, Math.log2((2 * Math.PI * R) / 512))
}
/* a site that looks different on its newest pictures */
const changed = (b: Pick<MapBase, 'state'>) => ['out', 'in', 'changed'].includes(b.state)
/* px of globe radius from which each kind of quiet word is drawn, and how it looks: water in the serif's italic, as on a chart */
const FROM = { base: 760, sea: 360, choke: 820, city: 1050 }
const DOT = 8 // px from the left of a city's dot to its name
const QUIET = {
  base: 'text-[calc(var(--text-2xs)*var(--lbl))] font-medium text-fg',
  sea: 'font-serif text-[calc(var(--text-xs)*var(--lbl))] italic text-cool',
  choke: 'font-serif text-[calc(var(--text-xs)*var(--lbl))] italic text-cool',
  city: 'flex items-center gap-1 text-[calc(var(--text-2xs)*var(--lbl))] text-fg2 data-[side=left]:flex-row-reverse',
}
const NAME_BOX =
  'absolute left-0 top-0 flex h-[calc(22px*var(--lbl))] items-center gap-1 whitespace-nowrap text-[calc(var(--text-2xs)*var(--lbl))] pointer-events-auto data-[at=off]:invisible data-[at=off]:pointer-events-none'
/* px of the phone's bar at the top, which lies over the globe, with a little air under it */
const PHONE_BAR = 60
const isLight = () => document.documentElement.dataset.theme === 'light'
const cosd = (deg: number) => Math.cos((deg * Math.PI) / 180)

type Pad = { top: number; bottom: number; left: number; right: number }
type Props = {
  brief: Brief
  live?: LiveMap
  /* the live lane's marks; undefined while it is off, lost or not heard yet */
  lane?: LaneMarks
  route: Route
  theme: string
  wide: boolean
  /* what World's panels leave of the map, in px from its edges (app/panels.ts): the camera, the names and the map's own tools keep to
     it. room: what the tools give up where that is little. only: the button that closes every panel. */
  free: Pick<Free, 'left' | 'right' | 'bottom'>
  room?: Pick<Layout, 'tools' | 'free' | 'shadesInLayers' | 'key'>
  /* the globe is the head of a full briefing: nothing on it but the names, below a bar that ends this far down */
  under?: number
  /* the phone's key, which has room once its sheet is at its lowest */
  legend?: boolean
  only?: { on: boolean; toggle: () => void }
  onPick: (r: Route) => void
  flat?: boolean
  onFlat?: (flat: boolean) => void
  shade?: Shade
  onShade?: (s: Shade) => void
  /* the mark or the list of ships that is open in the right panel, over the route */
  open?: Extract<Route, { v: 'mark' | 'list' }>
  labels?: number
  layers: Layers
  onLayers?: (patch: Partial<Layers>) => void
  /* wall: the wall screen's map, with no controls, moving slowly between theatres (a long camera flight; a cut under reduced motion) */
  wall?: boolean
}
/* how near the globe comes to an open mark: until a coast shows round one at sea or in the air, and the towns round one on land */
const MARK_ZOOM: Record<MarkKind, number> = {
  air: 4.5,
  navy: 4.5,
  sea: 4.5,
  alert: 5,
  flight: 5,
  ship: 6,
  dark: 6.5,
  loiter: 6.5,
  siren: 6,
  hot: 7,
  fight: 7,
  heat: 7,
  airport: 7,
}
/* what the Layers panel says of a mark that only today's data has */
const PAST = 'Not kept for past days',
  TODAY_ONLY: Layer[] = ['war', 'aircraft', 'ships', 'dark', 'airports', 'warnings', 'sirens', 'hot', 'fighting']
const LIVE_ONLY: Layer[] = ['sirens', 'hot', 'fighting']
/* the layer that draws each kind of mark (layers.ts) */
const LAYER_OF: Record<MarkKind, Layer> = {
  ship: 'incidents',
  air: 'aircraft',
  navy: 'ships',
  heat: 'fires',
  alert: 'alerts',
  airport: 'airports',
  sea: 'warnings',
  flight: 'aircraft',
  dark: 'dark',
  loiter: 'dark',
  siren: 'sirens',
  hot: 'hot',
  fight: 'fighting',
}
const PICKABLE = [
  'sirens',
  'incidents-n',
  'aircraft-cluster',
  'bases-q-cluster',
  'bases',
  'bases-q',
  'fires',
  'aircraft',
  'ships',
  'warnings',
  'incidents',
  'diversions',
  'airports',
  'loitering',
  'dark',
  'alerts',
  'hot',
  'fighting',
] as const
/* how far from its middle each mark still answers, in px; a site or a report wins over a passing aircraft by being larger */
const SIZE: Record<string, number> = {
  bases: 11,
  'bases-q': 8,
  'bases-q-cluster': 10,
  incidents: 8,
  fires: 7,
  dark: 4,
  aircraft: 7,
  sirens: 9,
}
const SHIFT: Record<string, number> = { diversions: 11 } // px a layer's icon sits up and right of its point (icon-offset × icon-size)
const coarsePointer = () => matchMedia('(pointer: coarse)').matches

export function MapView({
  brief: today,
  live,
  lane,
  route,
  theme,
  wide,
  free,
  room,
  only,
  onPick,
  flat = false,
  onFlat,
  shade: picked = 'warning',
  onShade,
  open,
  labels = 1,
  layers,
  onLayers,
  wall = false,
  under,
  legend = true,
}: Props) {
  /* what the bar takes of the whole globe's room on a phone; a little of it stands under the bar and the sheet */
  const barTook = wide || wall ? 0 : PHONE_BAR - 36
  const box = useRef<HTMLDivElement>(null),
    ov = useRef<HTMLDivElement>(null),
    dock = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const earth = useRef<Earth>(null!)
  const [ready, setReady] = useState(false)
  const [back, setBack] = useState(0) // how often the browser gave the graphics card back
  /* a past day: the land shows where something happened on it, and the names go plain, without a status or a figure */
  const rp = useReplay(),
    day = rp?.day ?? null
  const brief = useMemo<Brief>(
    () =>
      rp
        ? {
            ...today,
            theatres: today.theatres.map(t => ({
              ...t,
              level: rp.theatres[t.id]?.level ?? null,
              tellsOn: rp.theatres[t.id]?.wires?.length ?? 0,
              warning: undefined,
              memberLevels: undefined,
            })),
            newer: today.newer?.map(t => ({ ...t, level: 'Normal' as const })),
          }
        : today,
    [today, rp],
  )
  const sel = route.v === 'theatre' ? route.id : null
  /* an open country flies the map to its box (KESTREL_SPEC.md 7.2); the dossier has already asked for the file */
  const countryId = route.v === 'country' && route.id ? route.id : ''
  const countryFile = useCountry(countryId, !!countryId).data
  const countryBox = FRAMES[countryId] ?? countryFile?.box ?? null
  /* an open sea lane (KESTREL_SPEC.md 9, layer 6): its shape, drawn and fitted, and its incidents as ivory points */
  const laneId = route.v === 'lane' ? route.id : ''
  const laneShapes = useLaneShapes(!!laneId).data
  const laneFile = useLane(laneId, !!laneId).data
  const laneShape = useMemo(() => laneShapes?.features.find(f => f.id === laneId) ?? null, [laneShapes, laneId])
  const laneBox = useMemo(() => (laneShape ? bboxOf(laneShape.geometry) : null), [laneShape])
  const th = useMemo(() => Object.fromEntries(brief.theatres.map(t => [t.id, t])), [brief])
  const countriesOf = (id: string) => live?.theatres[id]?.countries || []
  /* every theatre, the most serious first: the order in which the names are placed, and the one that speaks for a country at the core of
     several */
  const rows = useMemo(() => {
    const all = boardTheatres(brief)
    /* today's figures and signs are not that day's */
    return (rp ? all.map(t => ({ ...t, warning: undefined, now: undefined })) : all).sort(byStatus)
  }, [brief, rp])
  const pick = useRef(onPick)
  pick.current = onPick
  /* how much happened in each theatre on a past day, as the timeline counts it */
  const happened = useMemo(() => (day ? eventsOn(today.feed, day) : null), [today.feed, day])
  /* the sites as they were: on a past day the ones that changed in the week up to it, orange where two passes said so */
  const bases = useMemo(() => {
    const all = live?.bases ?? []
    if (!rp) return all
    const then = new Map(
      rp.week.filter(f => f.kind === 'base').map(f => [f.to.id, /two passes/.test(f.detail) ? 'out' : 'changed']),
    )
    return all.map(b => ({ ...b, state: then.get(b.id) ?? 'normal' }))
  }, [live, rp])
  /* the marks, each under the name its page has (data/marks.ts), and the one whose page is open */
  const kind = open?.v === 'mark' ? kindOfMark(open.id) : open?.list === 'ships' ? 'ship' : null
  const alerts = useAlerts(!wall || kind === 'alert').data,
    ships = useShips(true).data
  const files = useMemo<MarkFiles>(
    () => ({ live, ships: ships?.reports, alerts: alerts?.alerts, lane }),
    [live, ships, alerts, lane],
  )
  const filesRef = useRef(files)
  filesRef.current = files
  const mark = open?.v === 'mark' ? (findMark(open.id, files) ?? null) : null
  /* what is open away from the place under it: a mark at its point, or the ships in one spot */
  const spot = open?.v === 'list' && open.at ? open : null
  /* its page says what else is near it, so its own layer shows while it is open */
  const showing = useMemo<Layers>(() => (kind ? { ...layers, [LAYER_OF[kind]]: true } : layers), [layers, kind])
  /* every country by the name the map's outlines carry: a click outside the theatres opens its page, and Sees little hatches it */
  const countries = useCountries().data,
    small = wall // the wall tints countries by level, and neither opens nor hatches them
  const byMap = useMemo(() => {
    const o: Record<string, CountryRow> = {}
    if (!small) for (const c of countries?.countries || []) if (c.map) o[c.map] = c
    return o
  }, [countries, small])
  const byIso = useMemo(() => {
    const o: Record<string, CountryRow> = {}
    for (const c of countries?.countries || []) o[c.id.toUpperCase()] = c
    return o
  }, [countries])
  /* the theatre each country is at the core of, by the name the outlines carry */
  const core = useMemo(() => {
    const of = Object.fromEntries((live?.outlines ?? []).map(o => [o.id, o.members]))
    const m: Record<string, BriefTheatre> = {}
    for (const t of rows)
      for (const i of of[t.id] ?? []) {
        const c = byIso[i]?.map
        if (c && !m[c]) m[c] = t
      }
    return m
  }, [rows, live, byIso])
  const membersOf = (id: string) =>
    (live?.outlines?.find(o => o.id === id)?.members ?? []).flatMap(i => byIso[i]?.map ?? [])
  /* what is happening in each country now, and its standing danger */
  const places = usePlaces(!small).data?.places
  const atWar = useMemo(
    () =>
      /* where war was under way on a past day is not kept */
      day
        ? []
        : (places ?? []).filter(x => x.k === 'c' && x.now === 'war').flatMap(x => byIso[x.id.toUpperCase()]?.map ?? []),
    [places, byIso, day],
  )
  /* Sees little (KESTREL_SPEC.md 9, layer 3): the countries live.json says Kestrel sees poorly or not at all; data from before
     K7 has no sight, and then the countries' own word, poor, as before */
  const blind = useMemo(
    () =>
      small
        ? []
        : live?.sight
          ? Object.keys(live.sight)
              .map(i => byIso[i])
              .filter((c): c is CountryRow => !!c?.map)
          : Object.values(byMap).filter(c => c.sees === 'poor'),
    [byMap, byIso, live, small],
  )
  /* the land's colour (layer 2), as map name to 1, 2 or 3, in one scale at a time (land.ts): the early warning, or the attacks against
     their usual, on every core country of a theatre, or each country's own standing danger (live.json's tint). A past day has a scale
     of its own, how much happened there on it: none of the three is kept by the day. */
  const byCountry = !!live?.tint
  const shade: Tint = rp ? 'day' : byCountry ? picked : 'warning'
  const tintBy = useMemo(() => {
    const o: Record<string, number> = {}
    if (!live) return o
    const row = (id: string) => rows.find(t => t.id === id),
      of = live.outlines ?? []
    const iso =
      shade === 'danger'
        ? (live.tint ?? {})
        : shade === 'day'
          ? byCore(of, id => eventStep(happened?.get(id) ?? 0))
          : shade === 'usual'
            ? byCore(of, id => usualStep(row(id)))
            : warningByCountry(of, id => row(id)?.level)
    for (const [i, lv] of Object.entries(iso)) if (byIso[i]?.map) o[byIso[i].map!] = lv
    return o
  }, [rows, live, byIso, shade, happened])
  /* the open country's own shape, outlined and named: the coarse one at once, the detailed one (243 KB) as soon as it is there. A
     few territories (Gibraltar, Tuvalu) are in neither file, and are named at their capital. */
  const openName = countryId ? (byIso[countryId.toUpperCase()]?.map ?? '') : ''
  const [fine, setFine] = useState<any>(null)
  /* the detailed shapes: once a place is open or the camera is close enough to see the difference, and wherever the basemap failed.
     Forty small countries, Singapore and Malta among them, are in this file only, so it is also what makes them open on a click. */
  const [close, setClose] = useState(false)
  const wantFine = !small && (close || !!openName || route.v === 'theatre' || route.v === 'site')
  useEffect(() => {
    if (!wantFine || fine) return
    let on = true
    import('world-atlas/countries-50m.json').then(
      m => on && setFine(m.default),
      () => undefined,
    )
    return () => {
      on = false
    }
  }, [wantFine, fine])
  const countryShape = useMemo(
    () => (openName ? (shapeOf(fine, openName) ?? shapeOf(coarse, openName)) : null),
    [openName, fine],
  )
  /* a country under 1.5 degrees across, or with no shape at all: its name stands off it, over a ring that marks it */
  const tiny =
    !!countryId &&
    (!countryShape || (!!countryBox && Math.max(countryBox[2] - countryBox[0], countryBox[3] - countryBox[1]) < 1.5))
  const countryLabel = useMemo(() => {
    if (!countryId) return null
    const name = countryFile?.name ?? byIso[countryId.toUpperCase()]?.name
    const box = countryBox
    const ll = (countryFile?.ll ?? null) as LonLat | null
    /* a place the view does not hold is no place for the name: Kiribati's largest island is an ocean away from its capital */
    const seen = (p: LonLat | null) =>
      p && (!box || (p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3])) ? p : null
    const at =
      seen(countryShape && labelPoint(countryShape.geometry, ll)) ??
      seen(ll) ??
      (box ? ([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] as LonLat) : null)
    return name && at ? { name, at } : null
  }, [countryId, countryFile, countryBox, countryShape, byIso])
  const point = mark ? mark.x.ll : tiny && countryLabel ? countryLabel.at : null
  /* each theatre's outline, by theatre id */
  const outlines = useMemo(() => {
    const fs: GeoJSON.Feature[] = []
    for (const o of live?.outlines || []) {
      const g = outlineOf(new Set(o.members.map(i => byIso[i]?.map).filter((n): n is string => !!n)), fine ?? coarse)
      if (g) fs.push({ type: 'Feature', properties: { id: o.id }, geometry: g })
    }
    return { type: 'FeatureCollection', features: fs } as FeatureCollection
  }, [live, byIso, fine])
  /* the same, as a table for a screen reader (KESTREL_SPEC.md 9): every tinted or hatched country, its level and its sight */
  const shadeRows = useMemo(() => {
    const name: Record<string, string> = {}
    for (const c of Object.values(byMap)) name[c.map!] = c.name
    const hatched = new Set(blind.map(c => c.map!))
    const keys = [...new Set([...Object.keys(tintBy), ...hatched])]
    return keys
      .map(
        k =>
          [name[k] || k, tintBy[k] ? stepWord(shade, tintBy[k]) : '–', hatched.has(k) ? 'Sees little' : '–'] as [
            string,
            string,
            string,
          ],
      )
      .sort((a, b) => a[0].localeCompare(b[0]))
  }, [byMap, blind, tintBy, shade])
  const rim = shade === 'danger' && live?.tintStyle === 'outline'
  const landKey = <LandKey shade={shade} rim={rim} />
  const showingRef = useRef(showing)
  showingRef.current = showing
  const blindRef = useRef(new Set<CountryRow>())
  blindRef.current = new Set(blind)
  /* the land of the open place, by the names the outlines carry */
  const openLand = useMemo(() => (openName ? [openName] : sel ? membersOf(sel) : []), [openName, sel, live, byIso])
  const placeOpen = openLand.length > 0
  const byMapRef = useRef(byMap)
  byMapRef.current = byMap
  const [basemap, setBasemap] = useState(false)
  /* below tablet width the legend chips give way to a Layers button and a sheet of the same switches */
  const [sheet, setSheet] = useState(false)
  const hovered = useHoveredTheatre()
  const selBase = route.v === 'site' ? route.id : null
  /* an open theatre shows all its sites, changed or not */
  const listed = route.v === 'theatre' ? route.id : null
  const coreRef = useRef(core)
  coreRef.current = core
  /* a theatre under the pointer: its status now, or what happened there on a past day */
  const tipOf = (t: BriefTheatre) => {
    if (!happened) return theatreTip(t)
    const n = happened.get(t.id) ?? 0
    return [
      short(t.name),
      n ? `${n} ${n === 1 ? 'event' : 'events'} on ${shortDate(day!)}` : 'Nothing recorded that day',
    ]
  }
  const tipRef = useRef(tipOf)
  tipRef.current = tipOf
  const membersRef = useRef(membersOf)
  membersRef.current = membersOf
  const selRef = useRef(sel)
  selRef.current = sel
  const countryRef = useRef(countryId)
  countryRef.current = countryId
  /* the first line is the name, the others what there is to say about it */
  const [tip, setTip] = useState<{ x: number; y: number; text: string[] } | null>(null)
  /* the legend chips wrap to one or two rows: labels, pictures and the camera keep clear of them */
  const [dockH, setDockH] = useState(0)
  /* what the camera keeps clear at the top: the chips on wide screens, the header on a phone. Read through a ref, so a chip
     switched on or off (and the chips rewrapping) never moves the camera. */
  const tools = room?.tools ?? { left: 0, right: 0, top: 14 }
  const top = under ?? (wide ? tools.top + dockH + 14 : PHONE_BAR)
  const topRef = useRef(top)
  topRef.current = top
  /* the free part of the map, read through a ref as well: a panel that opens moves the camera in its own way, below */
  const freeRef = useRef(free)
  freeRef.current = free
  const padded = (more = 0): Pad => ({
    top: topRef.current + more,
    bottom: freeRef.current.bottom + more,
    left: freeRef.current.left + more,
    right: freeRef.current.right + more,
  })
  /* the camera to a place, which fills a share of the space inside the padding. MapLibre fits it on the flat map; on the globe it
     forgets the padding, so there the rule is ours (fit.ts) */
  const show = (box: Bounds, padding: Pad, share: number, maxZoom: number, duration: number) => {
    const m = map.current!,
      { clientWidth, clientHeight } = m.getContainer()
    const w = clientWidth - padding.left - padding.right,
      h = clientHeight - padding.top - padding.bottom
    if (flat) {
      const x = (w * (1 - share)) / 2,
        y = (h * (1 - share)) / 2,
        inside = { top: padding.top + y, bottom: padding.bottom + y, left: padding.left + x, right: padding.right + x }
      return m.fitBounds([box[0], box[1], box[2], box[3]], {
        padding: inside,
        absolutePadding: true,
        maxZoom,
        duration,
        essential: true,
      })
    }
    const eye = clientHeight / 2 / Math.tan((m.getVerticalFieldOfView() * Math.PI) / 360)
    m.flyTo({ ...fit(box, w * share, h * share, eye, maxZoom), padding, duration, essential: true })
  }
  const wholeZoom = (m: maplibregl.Map, f = freeRef.current) =>
    worldZoom(m.getContainer().clientWidth - f.left - f.right, m.getContainer().clientHeight - f.bottom - barTook)

  useEffect(() => {
    const el = dock.current
    if (!el) return setDockH(0)
    const o = new ResizeObserver(() => setDockH(el.offsetHeight))
    o.observe(el)
    return () => o.disconnect()
  }, [wide, live, legend, under])

  /* create once */
  useEffect(() => {
    const p = paints()
    earth.current = earthLayer(reduced)
    const m = new maplibregl.Map({
      container: box.current!,
      attributionControl: false,
      renderWorldCopies: false,
      maxPitch: 0,
      dragRotate: false,
      center: HOME,
      zoom: worldZoom(
        box.current!.clientWidth - free.left - free.right,
        box.current!.clientHeight - free.bottom - barTook,
      ),
      minZoom: 0.4,
      maxZoom: 16,
      style: {
        version: 8,
        projection: { type: flat ? 'mercator' : 'globe' },
        sources: {
          countries: { type: 'geojson', data: toFC(coarse), promoteId: 'name' },
        },
        layers: [
          { id: 'ocean', type: 'background', paint: { 'background-color': p.ocean } },
          { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': landPaint(false) } },
          { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': p.border, 'line-width': 0.6 } },
          {
            id: 'tint-rim',
            type: 'line',
            source: 'countries',
            paint: {
              'line-color': p.rim as any,
              'line-width': 1.4,
              'line-opacity': ['case', ['>', ['coalesce', ['feature-state', 'lvo'], 0], 0], 0.9, 0],
            },
          },
          {
            id: 'watched',
            type: 'line',
            source: 'countries',
            paint: {
              'line-color': p.fg3,
              'line-width': 1,
              'line-dasharray': [2, 2],
              'line-opacity': ['case', ['boolean', ['feature-state', 'w'], false], 0.8, 0],
            },
          },
          {
            id: 'selected',
            type: 'line',
            source: 'countries',
            paint: {
              'line-color': p.fg2,
              'line-width': 1.2,
              'line-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], 1, 0],
            },
          },
        ],
      },
    })
    m.addControl(
      new maplibregl.AttributionControl({ compact: true, customAttribution: 'Natural Earth, NASA, GEBCO' }),
      'bottom-left',
    )
    /* a browser may take the graphics card away from a page left in the background. The map brings its own layers back, but not the
       relief, nor what each country was given to be coloured by */
    m.on('webglcontextrestored', () =>
      m.once('idle', () => {
        if (!m.getLayer('earth')) m.addLayer(earth.current, 'blind')
        setBack(n => n + 1)
      }),
    )
    /* the reader's hand stops a flight at once */
    let flying = false
    m.on('movestart', e => (flying = !e.originalEvent))
    m.on('moveend', () => (flying = false))
    for (const e of ['mousedown', 'touchstart', 'wheel'] as const) m.on(e, () => flying && m.stop())
    m.on('load', () => {
      addIcons(m)
      earth.current.theme(isLight(), css('--glow'))
      m.addLayer(earth.current, 'borders')
      /* Sees little: a hatch in the theme's faint ink over the land of each country Kestrel sees poorly or not at all (feature state "blind") */
      addHatch(m, 'hatch', css('--fg3'))
      addHatch(m, 'war', css('--happened'))
      for (const [id, image] of [
        ['blind', 'hatch'],
        ['war', 'war'],
      ])
        m.addLayer(
          {
            id,
            type: 'fill',
            source: 'countries',
            paint: {
              'fill-pattern': image,
              'fill-opacity': ['case', ['boolean', ['feature-state', id], false], 1, 0],
            },
          },
          'borders',
        )
      /* theatre outlines (layer 5): drawn for the open theatre and the one hovered on the board, never on World alone */
      m.addSource('outlines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addLayer({
        id: 'outlines',
        type: 'line',
        source: 'outlines',
        filter: ['==', ['get', 'id'], ''],
        paint: { 'line-color': paints().line2, 'line-width': 1.5 },
      })
      /* the open country: the same line as an open theatre's */
      m.addSource('country', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addLayer({
        id: 'country',
        type: 'line',
        source: 'country',
        paint: { 'line-color': paints().sel, 'line-width': 1.8 },
      })
      m.addSource('lane', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addSource('lane-incidents', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      m.addLayer({
        id: 'lane-fill',
        type: 'fill',
        source: 'lane',
        paint: { 'fill-color': paints().cool, 'fill-opacity': 0.08 },
      })
      m.addLayer({
        id: 'lane-line',
        type: 'line',
        source: 'lane',
        paint: { 'line-color': paints().line2, 'line-width': 1 },
      })
      addLiveLayers(m)
      m.addLayer({
        id: 'lane-incidents',
        type: 'circle',
        source: 'lane-incidents',
        paint: {
          'circle-radius': 4,
          'circle-color': paints().happened,
          'circle-stroke-color': paints().bg,
          'circle-stroke-width': 1,
        },
      })
      tryBasemap(m).then(ok => {
        setBasemap(ok)
        if (!ok) setClose(true) // without the basemap's coastline, the detailed shapes are the only one
      })
      const nearer = () => m.getZoom() >= 2.6 && setClose(true)
      m.on('zoomend', nearer)
      /* the credits show in full for five seconds, then fold behind their button */
      setTimeout(
        () => box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'),
        5000,
      )
      setReady(true)
    })
    /* One click handler, so the country under a mark never wins: the nearest mark within its own size plus 3 px (12 for a finger) opens.
       A click on land opens the theatre that country is at the core of; where that one is open already, or there is none, the country.
       The sea does nothing. */
    const near = (pt: maplibregl.Point) => {
      const more = coarsePointer() ? 12 : 3,
        r = more + 16
      const layers = PICKABLE.filter(l => m.getLayer(l))
      let best: maplibregl.MapGeoJSONFeature | null = null,
        bd = Infinity
      for (const f of m.queryRenderedFeatures(
        [
          [pt.x - r, pt.y - r],
          [pt.x + r, pt.y + r],
        ],
        { layers: [...layers] },
      )) {
        const q = m.project((f.geometry as GeoJSON.Point).coordinates as [number, number]),
          o = SHIFT[f.layer.id] || 0
        const size = f.layer.id === 'incidents-n' ? ringOf(f.properties!.point_count) : (SIZE[f.layer.id] ?? 6)
        const d = Math.hypot(q.x + o - pt.x, q.y - o - pt.y) - size
        if (d < more && d < bd) {
          bd = d
          best = f
        }
      }
      return best
    }
    /* what a click on the land opens: its theatre or itself, or nothing where it is open already */
    const landAt = (pt: maplibregl.Point) => {
      const name = m.queryRenderedFeatures(pt, { layers: ['land'] })[0]?.properties?.name as string | undefined
      const t = name ? coreRef.current[name] : undefined,
        c = name ? byMapRef.current[name] : undefined
      return {
        name,
        t,
        c,
        theatre: t && t.id !== selRef.current ? t : null,
        country: c?.id !== countryRef.current ? c : null,
      }
    }
    m.on('click', e => {
      const f = near(e.point)
      if (f) {
        const id = f.layer.id,
          c = (f.geometry as GeoJSON.Point).coordinates as [number, number]
        if (id === 'incidents-n') {
          /* a ring with a number opens its reports as a list, as far around its middle as the furthest of them */
          const s = m.getSource(f.source) as maplibregl.GeoJSONSource
          s.getClusterLeaves(f.properties!.cluster_id, 500, 0).then(all => {
            const miles = Math.max(
              ...all.map(l => milesBetween(c, (l.geometry as GeoJSON.Point).coordinates as LonLat)),
            )
            const at = c.map(x => Math.round(x * 100) / 100) as LonLat
            pick.current({ v: 'list', list: 'ships', at, km: 10 * Math.ceil((miles * KM_PER_MILE + 2) / 10) })
          })
        } else if (f.properties!.cluster) {
          /* closer in, until it comes apart */
          const s = m.getSource(f.source) as maplibregl.GeoJSONSource
          s.getClusterExpansionZoom(f.properties!.cluster_id).then(z =>
            m.easeTo({ center: c, zoom: z + 0.2, duration: reduced() ? 0 : 500 }, { reader: true }),
          )
        } else if (id === 'bases' || id === 'bases-q') pick.current({ v: 'site', id: f.properties!.id })
        else pick.current({ v: 'mark', id: f.properties!.id })
        return
      }
      const { theatre, country } = landAt(e.point)
      if (theatre) pick.current({ v: 'theatre', id: theatre.id })
      else if (country) pick.current({ v: 'country', id: country.id })
    })
    /* hover, with a mouse: a pointer, the land that a click would open a little lighter, and a label: the name first, then what there is
       to say about it */
    let raf = 0,
      over: string[] = []
    const lighten = (names: string[]) => {
      if (names.join() === over.join()) return
      for (const id of over) m.removeFeatureState({ source: 'countries', id }, 'over')
      for (const id of (over = names)) m.setFeatureState({ source: 'countries', id }, { over: true })
    }
    m.on('mousemove', e => {
      if (coarsePointer()) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const f = near(e.point)
        let text: string[] = [],
          land: string[] = []
        if (f) text = markTip(f, filesRef.current)
        else {
          const { name, t, c, theatre, country } = landAt(e.point)
          if (theatre) {
            text = tipRef.current(theatre)
            land = membersRef.current(theatre.id)
          } else if (country) {
            text = countryTip(country, blindRef.current.has(country) && showingRef.current.blind)
            land = [name!]
          } else if (t) text = tipRef.current(t)
          else if (c) text = [c.name]
          m.getCanvas().style.cursor = theatre || country ? 'pointer' : ''
        }
        if (f) m.getCanvas().style.cursor = 'pointer'
        lighten(land)
        setTip(text.length ? { x: e.point.x, y: e.point.y, text } : null)
      })
    })
    m.on('mouseout', () => {
      cancelAnimationFrame(raf)
      lighten([])
      setTip(null)
      m.getCanvas().style.cursor = ''
    })
    m.on('movestart', () => setTip(null))
    map.current = m
    if (new URLSearchParams(location.search).has('debug')) (window as any).__map = m // for the browser checks
    return () => {
      m.remove()
      map.current = null
    }
  }, [])

  /* theme: repaint when <html data-theme> actually changes (the switch can land inside a view transition, after this renders) */
  const [themeTick, setThemeTick] = useState(0)
  useEffect(() => {
    const o = new MutationObserver(() => setThemeTick(t => t + 1))
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => o.disconnect()
  }, [])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const p = paints()
    m.setPaintProperty('ocean', 'background-color', p.ocean)
    m.setPaintProperty('land', 'fill-color', landPaint(placeOpen))
    earth.current.theme(isLight(), css('--glow'))
    m.setPaintProperty('borders', 'line-color', p.border)
    m.setPaintProperty('tint-rim', 'line-color', p.rim as any)
    m.setPaintProperty('watched', 'line-color', p.fg3)
    m.setPaintProperty('selected', 'line-color', p.fg2)
    m.setPaintProperty('country', 'line-color', p.sel)
    m.setPaintProperty('lane-fill', 'fill-color', p.cool)
    m.setPaintProperty('lane-line', 'line-color', p.line2)
    m.setPaintProperty('lane-incidents', 'circle-color', p.happened)
    m.setPaintProperty('lane-incidents', 'circle-stroke-color', p.bg)
    addHatch(m, 'hatch', p.fg3)
    addHatch(m, 'war', p.happened)
    paintLive(m)
    if (basemap) paintBasemap(m)
  }, [theme, themeTick, ready, basemap, placeOpen])

  /* the legend chips switch their layers on and off; the choice is kept in this browser */
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    for (const [k, , ids] of LAYERS)
      for (const id of ids) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', showing[k] ? 'visible' : 'none')
  }, [showing, ready])

  /* live layers. A past day keeps that day's heat, diversions and alerts, and the sites and the ships of the week up to it; where the
     aircraft, the warships and the rest were is not kept. */
  useEffect(() => {
    const m = map.current
    if (!m || !ready || !live) return
    const pt = (ll: LonLat, id: string, extra: object = {}) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: ll },
      properties: { id, ...extra },
    })
    const fc = (f: any[]) => ({ type: 'FeatureCollection' as const, features: f })
    const set = (id: string, d: any) => (m.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(d)
    /* the marks of one kind that go on the map, as points with what their layer is drawn by */
    const put = <K extends MarkKind>(
      id: string,
      of: K,
      extra: (x: Mark<K>['x']) => object = () => ({}),
      kept: (x: Mark<K>['x']) => boolean = () => !day,
    ) => set(id, fc((marksOf(of, files) ?? []).filter(k => kept(k.x)).map(k => pt(k.x.ll, k.id, extra(k.x)))))
    const onDay = (x: { date?: string | null }) => !day || x.date === day
    put('fires', 'heat', f => ({ mw: f.mw, s: NATURAL.has(f.class) ? 0 : f.score }), onDay)
    /* changed bases stand alone; the quiet ones cluster into a count where they overlap (audit V6), and are off until asked for,
       except the open site and the sites of the open theatre */
    const own = (b: MapBase) => b.id === selBase || (listed != null && b.theatres.includes(listed))
    const site = (b: MapBase) => pt(b.ll, b.id, { st: b.state, hi: changed(b) ? 1 : 0 })
    set('bases', fc(bases.filter(b => changed(b) || own(b)).map(site)))
    set('bases-q', fc(bases.filter(b => !changed(b) && !own(b)).map(site)))
    put('aircraft', 'air', a => ({
      trk: a.trk ?? 0,
      em: emergency(a) ? 1 : 0,
      key: ['tanker', 'isr', 'lift'].includes(a.class) ? 1 : 0,
    }))
    put('ships', 'navy', x => ({ big: x.k && x.k !== 'navy' ? 1 : 0 }))
    set(
      'ship-trails',
      fc(
        day
          ? []
          : live.ships
              .filter(x => (x.trail?.length || 0) > 1)
              .map(x => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: x.trail }, properties: {} })),
      ),
    )
    put('warnings', 'sea')
    put('airports', 'airport', a => ({ st: airportState(a) }))
    put('diversions', 'flight', d => ({ tb: d.kind === 'turnback' ? 1 : 0 }), onDay)
    put('dark', 'dark', x => ({ n: x.count }))
    put('loitering', 'loiter')
    const now = (x: LaneMark) => ({ now: x.now ? 1 : 0, il: x.id.startsWith('tz-') ? 1 : 0 })
    put('sirens', 'siren', now)
    put('hot', 'hot')
    put('fighting', 'fight')
  }, [live, files, bases, ready, day, selBase, listed])

  /* the UK Navy's reports on ships, as far back as the reader asked, or on a past day the week up to it: age is in days before the day
     the file was made, or before that day. The one that is open always shows. */
  const reports = useMemo(() => {
    const now = Date.parse(day ?? (ships?.generated ?? '').slice(0, 10))
    return (marksOf('ship', files) ?? [])
      .map(({ id, x }) => ({ id, x, age: Math.round((now - Date.parse(x.day)) / 864e5) }))
      .filter(r => r.id === mark?.id || (day ? r.age >= 0 && r.age < WINDOW : r.age < layers.age))
      .map(r => ({ ...r, age: Math.max(0, r.age) }))
  }, [ships, files, day, layers.age, mark?.id])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    ;(m.getSource('incidents') as maplibregl.GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: reports.map(({ id, x, age }) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: x.ll },
        properties: { id, age, on: age < 2 ? 1 : 0 },
      })),
    })
  }, [reports, ready])

  /* official alerts: the file holds the open ones, so a past day shows those of them that began on it */
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    ;(m.getSource('alerts') as maplibregl.GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: (marksOf('alert', files) ?? [])
        .filter(({ x }) => !day || x.date === day)
        .map(({ id, x }, i) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: x.ll },
          properties: { id, o: -i }, // the newest drawn on top
        })),
    })
  }, [files, ready, day])

  /* the open base is drawn larger */
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    m.setLayoutProperty('bases', 'icon-size', steady(['case', ['==', ['get', 'id'], selBase || ''], 1.5, 1]))
    m.setLayoutProperty('bases-q', 'icon-size', ['case', ['==', ['get', 'id'], selBase || ''], 1.5, 0.8])
  }, [selBase, ready])

  /* what is outside the map centres it on a place: a chokepoint, or a place found by the search */
  useEffect(() => {
    const f = (e: Event) => {
      const { ll, zoom } = (e as CustomEvent<Focus>).detail
      const duration = reduced() ? 0 : 1200
      map.current?.flyTo({ center: ll, zoom, padding: padded(), duration, essential: true })
    }
    addEventListener('ww-focus', f)
    return () => removeEventListener('ww-focus', f)
  }, [])

  /* flat or globe (the map's own button, or Settings) */
  useEffect(() => {
    const m = map.current
    if (m && ready) m.setProjection({ type: flat ? 'mercator' : 'globe' })
  }, [flat, ready])

  /* closer than the detailed shapes are drawn for, the basemap's own coast and borders show the country, and a rough outline over them
     would only be wrong */
  useEffect(() => {
    const m = map.current
    if (m && ready && basemap)
      m.setPaintProperty('country', 'line-opacity', ['interpolate', ['linear'], ['zoom'], 6.8, 1, 7.4, 0])
  }, [basemap, ready])
  useEffect(() => {
    const m = map.current
    if (m && ready && fine) (m.getSource('countries') as maplibregl.GeoJSONSource)?.setData(toFC(fine))
  }, [fine, ready])

  /* levels and the selected theatre, as feature state */
  useEffect(() => {
    const m = map.current
    if (!m || !ready || !live) return
    m.removeFeatureState({ source: 'countries' })
    for (const [c, lv] of Object.entries(tintBy))
      m.setFeatureState({ source: 'countries', id: c }, rim ? { lvo: lv } : { [shade]: lv })
    /* the open theatre: its outline where live.json carries outlines, else today's lines (its first country, the rest dashed) */
    const drawn = outlines.features.some(f => f.properties!.id === sel)
    if (sel && !drawn)
      countriesOf(sel).forEach((c, i) =>
        m.setFeatureState({ source: 'countries', id: c }, i === 0 ? { sel: true } : { w: true }),
      )
    for (const c of blind) m.setFeatureState({ source: 'countries', id: c.map! }, { blind: true })
    for (const c of atWar) m.setFeatureState({ source: 'countries', id: c }, { war: true })
    /* beside an open place every other country is darker (landPaint) */
    for (const c of openLand) m.setFeatureState({ source: 'countries', id: c }, { own: true })
  }, [brief, live, sel, ready, back, blind, tintBy, outlines, shade, rim, atWar, openLand])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    ;(m.getSource('outlines') as maplibregl.GeoJSONSource)?.setData(outlines)
  }, [outlines, ready])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    ;(m.getSource('country') as maplibregl.GeoJSONSource)?.setData({
      type: 'FeatureCollection',
      features: countryShape ? [countryShape] : [],
    })
  }, [countryShape, ready])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    ;(m.getSource('lane') as maplibregl.GeoJSONSource)?.setData({
      type: 'FeatureCollection',
      features: laneShape ? [laneShape] : [],
    })
    ;(m.getSource('lane-incidents') as maplibregl.GeoJSONSource)?.setData({
      type: 'FeatureCollection',
      features: (laneId && laneFile?.id === laneId ? laneFile.incidents : []).map(x => ({
        type: 'Feature',
        properties: { day: x.day },
        geometry: { type: 'Point', coordinates: x.ll },
      })),
    })
  }, [laneShape, laneFile, laneId, ready])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const p = paints()
    const on = [sel, hovered].filter((x): x is string => !!x)
    m.setFilter('outlines', ['in', ['get', 'id'], ['literal', on]])
    m.setPaintProperty('outlines', 'line-color', ['case', ['==', ['get', 'id'], sel || ''], p.sel, p.line2])
    m.setPaintProperty('outlines', 'line-width', ['case', ['==', ['get', 'id'], sel || ''], 1.8, 1.5])
  }, [sel, hovered, ready, themeTick])

  /* camera */
  /* whole: the whole globe is in view, so it grows and shrinks with the space the panels leave. The reader's own zoom ends that, until
     they are back out. */
  const whole = useRef(true)
  /* what this render has the camera do: a page that opened frames its place, and a panel that opened at the same time adds nothing */
  const framed = useRef(false)
  const home = () => {
    const m = map.current
    if (!m) return
    whole.current = true
    m.flyTo({
      center: HOME,
      zoom: wholeZoom(m),
      padding: padded(),
      duration: reduced() ? 0 : 1200,
      essential: true,
    })
  }
  const frame = () => {
    const m = map.current
    if (!m || !ready) return
    whole.current = false
    const padding = padded()
    const duration = reduced() ? 0 : wall ? 3000 : undefined // the wall: a short move, then still (wall.tsx)
    const focus = route.v === 'theatre' ? route.id : route.v === 'signals' ? route.th : undefined // Signals filtered to a theatre shows that theatre
    const b = route.v === 'site' ? live?.bases.find(x => x.id === route.id) : undefined
    /* a point as near as its kind asks for, with the nearest coast or border in view: deep inside a large country there is nothing to
       see closer in */
    const { clientWidth, clientHeight } = m.getContainer(),
      room = Math.min(clientWidth - padding.left - padding.right, clientHeight - padding.top - padding.bottom)
    const within = (ll: LonLat, zoom: number) => Math.max(4, Math.min(zoom, around(ll, coasts(), room * 0.35)))
    /* a mark, never further out than the reader already is; the ships in one spot, all of them */
    if (mark) {
      const near = within(mark.x.ll, MARK_ZOOM[mark.kind]),
        zoom = Math.max(near, Math.min(m.getZoom(), 10))
      return void m.flyTo({ center: mark.x.ll, zoom, padding, duration: duration ?? 1400, essential: true })
    }
    if (spot) {
      const [lon, lat] = spot.at!,
        up = (spot.km ?? 0) / 111,
        side = up / Math.max(0.2, cosd(lat))
      return show([lon - side, lat - up, lon + side, lat + up], padding, 0.7, 9, duration ?? 1100)
    }
    /* a site in its surroundings: the coast, the borders and the other sites near it, not the picture its page already shows */
    if (b) m.flyTo({ center: b.ll, zoom: within(b.ll, 7), padding, duration: duration ?? 1400, essential: true })
    else if (laneId) {
      if (laneBox) show([...laneBox[0], ...laneBox[1]], padding, 0.7, basemap ? 9 : 8, duration ?? 1100)
    } else if (countryId) {
      /* a small country fills the view too: Malta needs zoom 9, and only the basemap has a coastline worth it past 8 */
      if (countryBox) show(countryBox, padding, 0.72, basemap ? 10.5 : 8, duration ?? 1100)
    } else if (focus) {
      /* a newer theatre has no view of its own in live.json yet: it is framed from its member countries' outline */
      const shape = outlines.features.find(f => f.properties!.id === focus)
      const v = live?.theatres[focus]?.view ?? (shape && bboxOf(shape.geometry)),
        c = th[focus]?.center ?? brief.newer?.find(t => t.id === focus)?.center
      if (v) show([...v[0], ...v[1]], padding, 0.92, 6, duration ?? 1100)
      else if (c) m.flyTo({ center: c, zoom: 4, padding, duration, essential: true })
    } else if (route.v !== 'site') home()
  }
  /* the page on which the reader last turned or zoomed the globe: newer data for that page does not take it out of their hands */
  const view = useMemo(() => [route, open?.v === 'mark' ? open.id : spot?.at?.join()], [route, open])
  const held = useRef<typeof view | null>(null)
  const viewRef = useRef(view)
  viewRef.current = view
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const f = (e: { originalEvent?: unknown; reader?: boolean }) => {
      if (e.originalEvent || e.reader) held.current = viewRef.current
    }
    m.on('movestart', f)
    return () => {
      m.off('movestart', f)
    }
  }, [ready])
  useEffect(() => {
    if (held.current === view) return
    framed.current = true
    frame()
  }, [view, ready, live, mark?.id, outlines, tiny && basemap, countryBox, laneBox])
  /* a panel opened or closed, or the window changed: the middle of the view moves to the middle of what is free. The whole globe also
     takes the new size; a reader who had zoomed in keeps their scale. A flight under way starts again towards the new middle. */
  useEffect(() => {
    const m = map.current,
      also = framed.current
    framed.current = false
    if (!m || !ready || also) return
    if (!whole.current && m.isMoving()) return void frame()
    const c = m.getCenter()
    m.easeTo({
      center: c,
      /* the globe is one size at every latitude; its zoom is not */
      zoom: whole.current && !flat ? wholeZoom(m) + Math.log2(cosd(c.lat) / cosd(HOME[1])) : m.getZoom(),
      padding: padded(),
      duration: reduced() ? 0 : 400,
      essential: true,
    })
  }, [free.left, free.right, free.bottom, room?.free.w, room?.free.h, under])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const f = (e: { originalEvent?: unknown; reader?: boolean }) => {
      if (!e.originalEvent && !e.reader) return
      const at = m.getZoom() - (flat ? 0 : Math.log2(cosd(m.getCenter().lat) / cosd(HOME[1])))
      whole.current = at <= wholeZoom(m) + 0.05
    }
    m.on('zoomend', f)
    return () => {
      m.off('zoomend', f)
    }
  }, [ready, flat])

  /* ---- the names: placed on every frame the camera moves, by the rule in names.ts ---- */
  /* what stands beside each theatre's name follows what the land is coloured by, and so does the order in which they are placed */
  const named = useMemo(() => {
    const danger = (id: string) =>
      places
        ? dangerFor(places, live?.outlines?.find(o => o.id === id)?.members.map(i => i.toLowerCase()) ?? [])?.ch
        : null
    const all = rows
      .filter(t => t.center && short(t.name) !== countryLabel?.name)
      .map(t => {
        const s = stateOf(t),
          d = shade === 'danger' ? danger(t.id) : null
        return {
          t,
          says: figure(t, shade, d),
          token:
            shade === 'danger'
              ? '--risk'
              : shade === 'usual'
                ? '--happened'
                : shade === 'day'
                  ? '--line2'
                  : { flaring: '--crit', warning: '--z3-text', watch: '--z2-text', steady: '--line2' }[s],
          hot: shade === 'warning' ? isTall(s) : shade === 'usual' && usualStep(t) === 2,
          size: shade === 'danger' ? (d ?? 0) : shade === 'usual' ? (timesUsual(t.warning) ?? 0) : 0,
        }
      })
    return shade === 'warning' ? all : all.sort((a, b) => +!!b.says - +!!a.says || b.size - a.size)
  }, [rows, shade, places, live, sel, countryLabel])
  /* the quiet words: sites that look different, seas, straits and cities, each from the size of the globe where there is room for it */
  const quiet = useMemo(() => {
    const seas = new Set((live?.seas ?? []).map(x => x.name))
    return [
      /* the open one first, whatever was seen there */
      ...bases
        .filter(b => changed(b) || b.id === selBase)
        .sort((a, b) => +(b.id === selBase) - +(a.id === selBase))
        .map(b => ({
          kind: 'base' as const,
          id: 'b' + b.id,
          ll: b.ll,
          name: siteName(b.name),
        })),
      ...(live?.seas ?? []).map(x => ({ kind: 'sea' as const, id: 's' + x.name, ll: x.ll, name: x.name })),
      ...(live?.chokepoints ?? [])
        .filter(x => !seas.has(x.name))
        .map(x => ({ kind: 'choke' as const, id: 'c' + x.name, ll: x.ll, name: x.name })),
      ...(live?.cities ?? []).map(x => ({ kind: 'city' as const, id: 't' + x.name, ll: x.ll, name: x.name })),
    ]
  }, [live, bases, selBase])
  /* the marks that no name may cover: the sites that look different, and the ship reports as they are drawn, one by one or as a ring */
  const marks = useRef<{ ll: LonLat; r: number }[]>([])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const read = () => {
      const found: typeof marks.current = []
      /* the sites as they are drawn: the ones that look different, and an open theatre's others, smaller */
      for (const b of bases)
        if (b.id === selBase) found.push({ ll: b.ll, r: 13 })
        else if (showing.bases && (changed(b) || (listed != null && b.theatres.includes(listed))))
          found.push({ ll: b.ll, r: changed(b) ? 9 : 6 })
      if (showing.incidents) {
        const had = new Set<string>()
        for (const f of m.querySourceFeatures('incidents')) {
          const ll = (f.geometry as GeoJSON.Point).coordinates as LonLat,
            n = f.properties!.point_count as number | undefined,
            key = ll.map(x => x.toFixed(2)).join()
          if (!had.has(key)) found.push({ ll, r: n ? ringOf(n) + 1 : RING + 2 })
          had.add(key)
        }
      }
      marks.current = found
      lay.current()
    }
    const loaded = (e: maplibregl.MapSourceDataEvent) => e.sourceId === 'incidents' && e.isSourceLoaded && read()
    read()
    m.on('sourcedata', loaded)
    m.on('moveend', read)
    return () => {
      m.off('sourcedata', loaded)
      m.off('moveend', read)
    }
  }, [ready, bases, showing, reports, listed, selBase])
  const lay = useRef(() => {})
  const spots = useRef(new Map<string, number>())
  /* names and words are measured only when what they say changes */
  const size = useRef(new Map<string, { w: number; h: number; rim: number }>())
  /* the credit line opens and closes on its own */
  const credit = useRef({ w: 0, h: 0 })
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('.maplibregl-ctrl-attrib')
    if (!el || !ready) return
    const seen = new ResizeObserver(() => {
      credit.current = { w: el.offsetWidth, h: el.offsetHeight }
      lay.current()
    })
    seen.observe(el)
    return () => seen.disconnect()
  }, [ready])
  const [fonts, setFonts] = useState(0)
  useEffect(() => {
    document.fonts?.ready.then(() => setFonts(1))
  }, [])
  useLayoutEffect(() => {
    size.current.clear()
    for (const el of ov.current?.querySelectorAll<HTMLElement>('[data-name]') ?? []) {
      const figureOf = el.querySelector<HTMLElement>('[data-figure]')
      size.current.set(el.dataset.name!, {
        w: el.offsetWidth,
        h: el.offsetHeight,
        rim: el.offsetWidth - (figureOf ? figureOf.offsetWidth + 6 : 0) + 14,
      })
    }
    lay.current()
  }, [named, quiet, labels, countryLabel, fonts])
  /* closer in than the whole globe, the key lies on the land and gets a backing */
  const [soft, setSoft] = useState(false)
  useEffect(() => {
    const m = map.current,
      root = ov.current
    if (!m || !ready || !root) return
    const els = new Map([...root.querySelectorAll<HTMLElement>('[data-name]')].map(el => [el.dataset.name!, el]))
    const lead = new Map([...root.querySelectorAll<SVGLineElement>('[data-lead]')].map(el => [el.dataset.lead!, el]))
    const ring = root.querySelector<HTMLElement>('[data-ring]')
    const show = (el: HTMLElement, state: 'off' | 'on' | 'rim') => {
      if (el.dataset.at === state) return
      el.dataset.at = state
      el.inert = state === 'off' // a hidden name leaves the tab order too
    }
    const ll = new Map<string, LonLat>(named.map(({ t }) => [t.id, t.center!]))
    if (countryLabel) ll.set('country', countryLabel.at)
    const list: Name[] = []
    lay.current = () => {
      const { clientWidth: W, clientHeight: H } = m.getContainer(),
        c = m.getCenter(),
        middle: LonLat = [c.lng, c.lat],
        r = flat ? globeRadius(m.getZoom(), 0) : globeRadius(m.getZoom(), c.lat),
        eye = H / 2 / Math.tan((m.getVerticalFieldOfView() * Math.PI) / 360) / r
      const f = freeRef.current,
        globe = flat ? null : { x: (f.left + W - f.right) / 2, y: (topRef.current + H - f.bottom) / 2, r }
      const at = (p: LonLat) => {
        const up = flat ? 1 : facing(p, middle, eye)
        if (up > 0) return { ...m.project(p), up }
        const [x, y] = towards(p, middle)
        return { x: globe!.x + x * r, y: globe!.y + y * r, up }
      }
      const area: Box = [
        f.left + 4,
        wall ? H * 0.1 : (under ?? (wide ? tools.top + dockH : PHONE_BAR)) + 6, // the wall's caption, the briefing's bar, the tools with their key, the phone's bar
        W - f.right - 4,
        H - f.bottom - 4,
      ]
      /* the zoom buttons, and the credit line in the other corner */
      const foot = H - f.bottom,
        taken: Box[] = [[f.left, foot - credit.current.h - 14, f.left + credit.current.w + 18, foot]]
      if (wide && !wall) taken.push([W - f.right - 56, foot - 200, W - f.right, foot])
      if (!wide && under == null) taken.push([W - 66, foot - 112, W, foot], [W - 66, 0, W, PHONE_BAR + 56])
      /* the phone's key lies over the globe, which keeps its place when the key comes and goes */
      const key = !wide && dock.current
      if (key) taken.push([0, 0, key.offsetLeft + key.offsetWidth + 6, key.offsetTop + key.offsetHeight + 6])
      const covered = marks.current.flatMap(({ ll, r }): Box[] => {
        const p = at(ll)
        return p.up > 0 ? [[p.x - r, p.y - r, p.x + r, p.y + r]] : []
      })
      list.length = 0
      if (countryLabel && !small) list.push({ id: 'country', w: 0, h: 0, pill: true, hot: true })
      for (const { t, says, hot } of named) list.push({ id: t.id, w: 0, h: 0, pill: !!says, hot })
      for (const n of list) Object.assign(n, size.current.get(n.id))
      const placed = place(
        list.filter(n => n.w),
        id => at(ll.get(id)!),
        { area, taken, marks: covered, globe },
        spots.current,
        countryLabel ? 'country' : sel,
      )
      for (const n of list) {
        const el = els.get(n.id),
          p = placed.get(n.id),
          line = lead.get(n.id)
        if (!el) continue
        show(el, !p ? 'off' : p.rim != null ? 'rim' : 'on')
        line?.setAttribute('visibility', p?.line ? 'visible' : 'hidden')
        if (!p) continue
        el.style.transform = `translate3d(${Math.round(p.x * 2) / 2}px, ${Math.round(p.y * 2) / 2}px, 0)`
        if (p.rim != null) el.style.setProperty('--way', `${p.rim}rad`)
        if (p.line) ['x1', 'y1', 'x2', 'y2'].forEach((k, i) => line?.setAttribute(k, p.line![i].toFixed(1)))
      }
      /* then the quiet words, each in its one spot, in what is left */
      const next: Word[] = []
      for (const q of quiet) {
        const s = size.current.get(q.id)
        if (!s || r < FROM[q.kind] || (q.kind === 'base' ? !showing.bases : !showing.names)) continue
        const p = at(q.ll)
        if (p.up < 0.12) continue
        /* the open site's mark is half as large again */
        const x =
            q.kind === 'base' ? p.x + (q.id === 'b' + selBase ? 17 : 13) : q.kind === 'city' ? p.x - 2 : p.x - s.w / 2,
          y = q.kind === 'choke' ? p.y + 12 : p.y - s.h / 2,
          word: Word = { id: q.id, x, y, w: s.w, h: s.h }
        next.push(q.kind === 'city' ? { ...word, dot: DOT, flip: p.x + 2 - s.w } : word)
      }
      const names = list.flatMap((n): Box[] => {
        const p = placed.get(n.id)
        return p ? [[p.x, p.y, p.x + (p.rim != null ? n.rim! : n.w), p.y + n.h]] : []
      })
      const seen = words(next, area, [...taken, ...names], covered)
      const where = new Map(next.map(x => [x.id, x.y]))
      for (const q of quiet) {
        const el = els.get(q.id),
          at = seen.get(q.id)
        if (!el) continue
        show(el, at ? 'on' : 'off')
        if (!at) continue
        el.dataset.side = at.flip ? 'left' : 'right'
        el.style.transform = `translate3d(${at.x.toFixed(1)}px, ${where.get(q.id)!.toFixed(1)}px, 0)`
      }
      if (ring) {
        const p = at([+ring.dataset.lon!, +ring.dataset.lat!])
        show(ring, p.up > 0 ? 'on' : 'off')
        ring.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`
      }
      setSoft(flat || m.getZoom() > wholeZoom(m) + 0.32)
    }
    lay.current()
    const each = () => lay.current()
    m.on('move', each)
    m.on('resize', each)
    return () => {
      m.off('move', each)
      m.off('resize', each)
    }
  }, [
    ready,
    sel,
    named,
    quiet,
    flat,
    free.left,
    free.right,
    free.bottom,
    dockH,
    tools.top,
    wide,
    labels,
    under,
    countryLabel,
    point?.join(),
    showing,
  ])
  /* a flight ends: every name may take the best spot again */
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const settle = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) return
      spots.current.clear()
      lay.current()
    }
    m.on('moveend', settle)
    return () => {
      m.off('moveend', settle)
    }
  }, [ready])
  const zoom = (d: number) =>
    map.current?.easeTo({ zoom: map.current.getZoom() + d, duration: reduced() ? 0 : 320 }, { reader: true })
  /* what is on the map, said in the Layers panel */
  const n = (x: number) => x.toLocaleString('en-US')
  const differ = bases.filter(changed).length
  const choices = {
    layers,
    set: onLayers ?? (() => {}),
    shade,
    onShade: byCountry && !rp ? onShade : undefined,
    says: !live
      ? {}
      : {
          incidents: ships
            ? `${n(reports.length)} reports to the UK Navy in ${day ? `the week to ${shortDate(day)}` : `${layers.age} days`}`
            : undefined,
          bases: `${n(differ)} of ${n(bases.length)}, from radar satellites`,
          quiet: `${n(bases.length - differ)} that look as usual`,
          fires: `${n(live.fires.filter(x => !day || x.date === day).length)} places, from NASA`,
          alerts: alerts
            ? `${n(alerts.alerts.filter(x => !day || x.date === day).length)}: earthquakes, outbreaks, internet outages`
            : undefined,
          blind: `${n(blind.length)} countries, hatched in grey`,
          ...(day
            ? Object.fromEntries(TODAY_ONLY.map(k => [k, PAST]))
            : {
                war: `${n(atWar.length)} countries, whatever the next four weeks say`,
                aircraft: `${n(live.aircraft.length + live.squawks.length)} heard ${lane?.mil ? 'in the last minute' : 'in the last hour'}`,
                ...(lane?.says ?? (laneOn ? Object.fromEntries(LIVE_ONLY.map(k => [k, 'The live line is down'])) : {})),
                ships: `${n(live.ships.length)}, from the weekly fleet tracker`,
                dark: `${n((live.darkShips ?? []).reduce((a, x) => a + (x.count || 1), 0))} seen on radar with no transponder`,
                airports: `${n((live.airports ?? []).length)}, orange where departures fell`,
                warnings: `${n(live.warnings.length)} areas that ships are told to avoid`,
              }),
        },
    table: shadeRows.length > 0 && (
      <ChartTable
        label={`Countries by ${SHADES[shade].name.toLowerCase()} and sight`}
        head={['Country', SHADES[shade].name, 'Sight']}
        rows={shadeRows}
      />
    ),
  }
  /* what the key lists: the marks that are on the map now */
  const sounds = lane?.siren.some(s => s.now)
  const marksOn = LAYERS.filter(
    ([k]) =>
      k !== 'names' &&
      showing[k] &&
      !(day && TODAY_ONLY.includes(k)) &&
      (k === 'incidents' ? reports.length > 0 : k === 'war' ? atWar.length > 0 : true),
  )
    .map(l => l[0])
    /* a siren that sounds now comes before the marks that may not fit */
    .sort((a, b) => (sounds ? Number(b === 'sirens') - Number(a === 'sirens') : 0))
  const ctl =
    'grid h-8 w-8 max-[899px]:h-11 max-[899px]:w-11 place-items-center text-fg2 transition-colors duration-hover hover:bg-s2 hover:text-fg'

  return (
    <div className="absolute inset-0 select-none overflow-hidden bg-bg">
      <div
        ref={box}
        style={{ position: 'absolute', inset: 0 }}
        role="region"
        aria-label="Map of the watched theatres. Every theatre on it is also listed on the board."
      />
      {/* on a phone the labels never draw under the header, even mid-flight while the collision pass catches up */}
      <div
        ref={ov}
        className="pointer-events-none absolute inset-0"
        style={{ ['--lbl' as string]: labels, clipPath: wide ? undefined : `inset(${PHONE_BAR}px 0 0 0)` }}
      >
        {/* a ring round the open mark, or round a country too small to see */}
        {point && (
          <span
            data-ring
            data-at="off"
            data-lon={point[0]}
            data-lat={point[1]}
            className="absolute left-0 top-0 data-[at=off]:invisible"
          >
            <i
              aria-hidden
              className="block h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sel shadow-[0_0_0_1px_var(--bg)]"
            />
          </span>
        )}
        <svg aria-hidden className="absolute inset-0 h-full w-full" strokeWidth={1}>
          {countryLabel && <line data-lead="country" visibility="hidden" stroke="var(--sel)" />}
          {named.map(({ t, token }) => (
            <line
              key={t.id}
              data-lead={t.id}
              visibility="hidden"
              stroke={sel === t.id ? 'var(--sel)' : `var(${token})`}
              strokeOpacity={0.85}
            />
          ))}
        </svg>
        {quiet.map(q => (
          <span
            key={q.id}
            data-name={q.id}
            data-at="off"
            data-kind={q.kind}
            className={`absolute left-0 top-0 whitespace-nowrap [text-shadow:0_0_3px_var(--bg),0_0_3px_var(--bg)] data-[at=off]:invisible ${QUIET[q.kind]}`}
          >
            {q.kind === 'city' && <i aria-hidden className="h-1 w-1 rounded-full bg-fg2" />}
            {q.name}
          </span>
        ))}
        {/* the open country's name goes first. A theatre of the same name steps aside: one place, one name */}
        {countryLabel && !small && (
          <span
            data-name="country"
            data-at="off"
            className={`${NAME_BOX} rounded-full bg-sel px-2 font-medium text-selink`}
          >
            {countryLabel.name}
          </span>
        )}
        {named.map(({ t, says, token }) => {
          const on = sel === t.id,
            lit = !on && hovered === t.id,
            dim = !on && !!(sel || countryId) // a place is open, and this is not it
          return (
            <button
              key={t.id}
              data-name={t.id}
              data-at="off"
              data-kind="theatre"
              onClick={() => onPick({ v: 'theatre', id: t.id })}
              aria-current={on ? 'true' : undefined}
              onPointerEnter={e => {
                if (e.pointerType === 'mouse') hoverTheatre(t.id)
              }}
              onPointerLeave={() => hoverTheatre(null)}
              className={`tap group ${NAME_BOX} rounded-full transition-colors duration-hover ${
                on
                  ? 'bg-sel px-2 font-medium text-selink'
                  : says || lit
                    ? `border px-2 font-medium text-fg ${lit ? 'bg-s3' : 'bg-[color-mix(in_oklab,var(--bg)_84%,transparent)] hover:bg-s3'}`
                    : 'px-1 text-fg2 [text-shadow:0_0_3px_var(--bg),0_0_3px_var(--bg)] hover:text-fg'
              } ${dim ? (says ? '!text-fg2 hover:!text-fg' : 'opacity-60 hover:opacity-100') : ''}`}
              style={
                !on && (says || lit)
                  ? {
                      borderColor: lit
                        ? 'var(--fg)'
                        : dim
                          ? `color-mix(in srgb, var(${token}) 50%, var(--bg))`
                          : `var(${token})`,
                    }
                  : undefined
              }
            >
              {/* at the rim: which way the place lies, behind the globe */}
              <svg
                aria-hidden
                width={8}
                height={8}
                viewBox="0 0 10 10"
                className="hidden shrink-0 rotate-[var(--way)] group-data-[at=rim]:block"
              >
                <path d="M1 1l8 4-8 4z" fill="currentColor" />
              </svg>
              <span aria-hidden className="contents">
                {t.now && (on || says) && <NowMark now={t.now} word={false} className={on ? '!text-selink' : ''} />}
                {short(t.name)}
                {says && (
                  <b data-figure className="num font-semibold group-data-[at=rim]:hidden">
                    {says}
                  </b>
                )}
              </span>
              <span className="sr-only">{`${t.name}, ${levelSay(t)}`}</span>
            </button>
          )
        })}
      </div>
      {tip && (
        <div
          className="pointer-events-none absolute z-raised max-w-[280px] rounded-r2 border border-line2 bg-[color-mix(in_oklab,var(--s1)_95%,transparent)] px-2 py-1 text-2xs text-fg shadow-[var(--shadow)]"
          style={{ left: tip.x + 14, top: tip.y + 14 }}
        >
          {tip.text.map((x, i) => (
            <span key={i} className={`block truncate leading-snug ${i ? 'text-fg2' : 'text-xs font-medium'}`}>
              {x}
            </span>
          ))}
        </div>
      )}
      {/* everything that stands still over the map keeps to its free part */}
      <div
        className="pointer-events-none absolute top-0 [&>*]:pointer-events-auto"
        style={{ left: free.left, right: free.right, bottom: free.bottom }}
      >
        {wide && live && !wall && under == null && (
          <div
            ref={dock}
            role="group"
            aria-label="Map layers and legend"
            className="!pointer-events-none absolute z-raised grid justify-items-center gap-1 [&>*]:pointer-events-auto"
            style={{ left: tools.left + 14, right: tools.right + 14, top: tools.top }}
          >
            <MapBar {...choices} bare={room?.shadesInLayers} />
            {(room?.key ?? true) && <MapKey land={landKey} marks={marksOn} soft={soft} />}
          </div>
        )}
        {/* the phone's full map always says what its colours mean; they are chosen under Layers, with everything else */}
        {!wide && live && !wall && legend && under == null && (
          <div
            ref={dock}
            data-map-part="key"
            className={`absolute left-4 top-[66px] z-raised max-w-[calc(100%-84px)] rounded-r3 px-3 py-2 text-2xs text-fg2 shadow-[var(--shadow)] ${glass}`}
          >
            <p className="mb-1 font-medium text-fg">{SHADES[shade].name}</p>
            {landKey}
          </div>
        )}
        {!wide && live && !wall && under == null && (
          <button
            data-map-part="layers"
            onClick={() => setSheet(true)}
            aria-label={`Map layers, ${marksOn.length} shown`}
            aria-haspopup="dialog"
            className={`absolute right-4 top-[66px] z-raised grid h-11 w-11 place-items-center rounded-full text-fg2 shadow-[var(--shadow)] ${glass}`}
          >
            <LayersIcon size={18} />
          </button>
        )}
        {!wide && <LayerSheet {...choices} open={sheet} onClose={() => setSheet(false)} />}
        {/* bottom right, above the timeline, so the legend chips can take the map's full width */}
        {!wall && under == null && (
          <div
            data-map-part="zoom"
            className={`absolute z-raised flex flex-col overflow-hidden rounded-r2 ${glass.replace('border-line', 'border-edge')}`}
            style={{ right: wide ? 14 : 16, bottom: wide ? 24 : 16 }}
          >
            <button aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1)} className={ctl}>
              <Plus size={14} />
            </button>
            <button
              aria-label="Zoom out"
              title="Zoom out"
              onClick={() => zoom(-1)}
              className={`${ctl} border-t border-line`}
            >
              <Minus size={14} />
            </button>
            {wide && (
              <button
                aria-label="Whole world"
                title="Whole world"
                onClick={home}
                className={`${ctl} border-t border-line`}
              >
                <Scan size={14} />
              </button>
            )}
            {wide && onFlat && (
              <button
                aria-label={flat ? 'Show as a globe' : 'Show as a flat map'}
                title={flat ? 'Globe' : 'Flat map'}
                onClick={() => onFlat(!flat)}
                className={`${ctl} border-t border-line`}
              >
                {flat ? <Globe size={14} /> : <MapIcon size={14} />}
              </button>
            )}
            {/* World's map alone: every panel closes to its bar, and the same button brings back what was open */}
            {only && (
              <button
                aria-label="Only the map"
                aria-pressed={only.on}
                aria-keyshortcuts="\\"
                title={only.on ? 'Bring the panels back (\\)' : 'Only the map (\\)'}
                onClick={only.toggle}
                className={`${ctl} border-t border-line`}
              >
                {only.on ? <Shrink size={14} /> : <Expand size={14} />}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- basemap (optional) */
/* basemap.pmtiles is cut monthly by the workflow from the Protomaps world build (OpenStreetMap, z0 to 6). When it is there,
   its water draws over the coarse Natural Earth coastline, under the relief, and its roads and towns show from zoom 6. When it is not, the map
   stays as it is. */
async function tryBasemap(m: maplibregl.Map) {
  const url = asset('basemap.pmtiles')
  try {
    const p = new PMTiles(url)
    const h = await p.getHeader()
    pmtiles.add(p)
    m.addSource('bm', {
      type: 'vector',
      url: 'pmtiles://' + url,
      attribution:
        '<a href="https://openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, <a href="https://protomaps.com" target="_blank" rel="noreferrer">Protomaps</a>',
      maxzoom: h.maxZoom,
    })
    m.addLayer(
      {
        id: 'bm-urban',
        type: 'fill',
        source: 'bm',
        'source-layer': 'landuse',
        minzoom: 6,
        filter: ['in', ['get', 'kind'], ['literal', ['residential', 'industrial', 'commercial', 'military']]],
        paint: {},
      },
      'earth',
    )
    m.addLayer({ id: 'bm-water', type: 'fill', source: 'bm', 'source-layer': 'water', paint: {} }, 'earth')
    /* the basemap's own country borders take over from the coarse outlines as the map zooms in (the detailed outlines are no longer
       fetched when the basemap is there, audit P4) */
    m.addLayer(
      {
        id: 'bm-borders',
        type: 'line',
        source: 'bm',
        'source-layer': 'boundaries',
        minzoom: 3,
        filter: ['any', ['==', ['get', 'kind'], 'country'], ['<=', ['to-number', ['get', 'kind_detail'], 99], 2]],
        paint: {},
      },
      'borders',
    )
    m.addLayer(
      {
        id: 'bm-roads',
        type: 'line',
        source: 'bm',
        'source-layer': 'roads',
        minzoom: 5,
        filter: ['in', ['get', 'kind'], ['literal', ['highway', 'major']]],
        paint: {},
      },
      'borders',
    )
    paintBasemap(m)
    return true
  } catch {
    return false // no basemap in this deploy (local dev, or the monthly cut failed): the Natural Earth map is complete on its own
  }
}
function paintBasemap(m: maplibregl.Map) {
  if (!m.getLayer('bm-water')) return
  m.setPaintProperty('bm-water', 'fill-color', css('--ocean'))
  m.setPaintProperty('bm-urban', 'fill-color', css('--land2'))
  m.setPaintProperty('bm-urban', 'fill-opacity', 0.6)
  m.setPaintProperty('bm-roads', 'line-color', css('--border'))
  m.setPaintProperty('bm-borders', 'line-color', css('--border'))
  m.setPaintProperty('bm-borders', 'line-width', 0.7)
  m.setPaintProperty('bm-borders', 'line-opacity', ['interpolate', ['linear'], ['zoom'], 3, 0, 4.5, 1])
  m.setPaintProperty('borders', 'line-opacity', ['interpolate', ['linear'], ['zoom'], 3, 1, 4.5, 0])
  m.setPaintProperty('bm-roads', 'line-width', ['interpolate', ['linear'], ['zoom'], 5, 0.3, 10, 1.2])
}

/* ---------------------------------------------------------------- what a pointer says */
const cap = (x: string) => x[0].toUpperCase() + x.slice(1)
/* a country under the pointer: its name, what is happening there, its level where that is shown, and a word where the map hatches it */
function countryTip(c: CountryRow, hatched: boolean): string[] {
  /* level undefined: not shown yet; null: shown, but too little to read */
  const bits = [
    c.level
      ? `Standing danger: ${levelWord(c.level).toLowerCase()}`
      : c.level === null && !hatched
        ? 'Not enough to read'
        : '',
    c.tw ? `${c.tw} ${c.tw === 1 ? 'tripwire' : 'tripwires'} on` : '',
    hatched ? `${NAME} sees little here` : '',
  ].filter(Boolean)
  return [c.name, ...bits]
}
/* a theatre: its name, its status, then "47 attacks in four weeks, usually 60" */
function theatreTip(t: BriefTheatre): string[] {
  const n = attacksLine(t.warning)
  const count = n?.replace(/ (attacks?),/, ' $1 in four weeks,')
  return [short(t.name), cap(levelSay(t)), ...(count ? [count] : [])]
}
/* any mark: what it is, then one line about it */
function markTip(f: maplibregl.MapGeoJSONFeature, files: MarkFiles): string[] {
  const layer = f.layer.id,
    { id, point_count: n } = f.properties!
  if (layer === 'aircraft-cluster') return [`${n} aircraft`, 'Press to go closer']
  if (layer === 'bases-q-cluster') return [`${n} sites, none changed`, 'Press to go closer']
  if (layer === 'incidents-n') return [`${n} ship reports`, 'Press to list them']
  if (layer === 'bases' || layer === 'bases-q') {
    const b = files.live?.bases.find(b => b.id === id)
    return b ? [b.name.split(',')[0], baseWord(f.properties!.st, b.part)] : []
  }
  const m = findMark(id, files)
  return m ? [markName(m), markLine(m)] : []
}
