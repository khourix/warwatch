import { gradeAll, gradeClass, GRADE_WORD, GRADE_SAYS } from '../data/grade'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useBackCloses } from '../components/pane'
import { Popover, usePopover } from '../components/popover'
import * as maplibregl from 'maplibre-gl'
import { Protocol, PMTiles } from 'pmtiles'
import {
  X,
  Layers as LayersIcon,
  Flame,
  Plane,
  Ship,
  TriangleAlert,
  Satellite,
  ExternalLink,
  ImageIcon,
  Maximize2,
  PlaneLanding,
  Radar,
  Anchor,
  Plus,
  Minus,
  Scan,
  Map as MapIcon,
  Globe,
  Newspaper,
} from 'lucide-react'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { feature } from 'topojson-client'
import type { FeatureCollection } from 'geojson'
import coarse from 'world-atlas/countries-110m.json'
import {
  levelVar,
  levelWord,
  short,
  asset,
  baseState,
  shortDate,
  useBase,
  emergency,
  heatColour,
  HEAT,
  NATURAL,
  type Brief,
  type LiveMap,
  type LonLat,
  type Route,
  type MapBase,
  type MapFire,
  type MapAircraft,
  type MapShip,
  type MapWarning,
  type MapAirport,
  type MapDiversion,
  type MapDark,
  type MapLoiter,
  type MapIncident,
  wholeScore,
} from '../data/data'
import { fireImages, baseImages, copernicusUrl, worldviewUrl, type SatImage, type Focus } from './sat'
import { baseWord, fireWord } from '../pages/ground'
import { reducedMotion as reduced, usePrefs, fmtAlt, fmtSpeed, useDialogFocus } from '../app/settings'
import { m, AnimatePresence } from 'motion/react'
import { LAYERS, LAYER_GROUPS, type Layer, type Layers } from './layers'
import { hoverTheatre, useHoveredTheatre } from '../components/ui'
// the map's own styles load with the map, not with the first paint
import 'maplibre-gl/dist/maplibre-gl.css'
import { EASE, T } from '../app/motion'

/* The globe: MapLibre with the Natural Earth countries as a GeoJSON source, so it needs no tile server. Theatres are
   coloured by level through feature state; labels are HTML laid over the map with a collision pass (highest level wins).
   Every mark follows one grammar, named in the legend chips: bases are diamonds (filled when they changed), heat is a dot, aircraft are
   arrowheads and warships short bars (cool slate), reports are ivory rings, dark-ship cells grey squares. */

maplibregl.setWorkerUrl(workerUrl) // MapLibre 6 ships its worker as a separate module; Vite copies it next to the app
const pmtiles = new Protocol()
maplibregl.addProtocol('pmtiles', pmtiles.tile)
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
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
/* meridians and parallels every 20°, drawn in short steps so the globe bends them */
const GRATICULE: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'MultiLineString',
        coordinates: [
          ...Array.from({ length: 18 }, (_, i) => Array.from({ length: 81 }, (_, k) => [-180 + i * 20, -80 + k * 2])),
          ...Array.from({ length: 9 }, (_, i) => Array.from({ length: 181 }, (_, k) => [-180 + k * 2, -80 + i * 20])),
        ],
      },
    },
  ],
}
export const HOME: LonLat = [42, 24] // decision 3: the world view is a globe centred on the Middle East
const RANK: Record<string, number> = { Normal: 0, Watch: 1, Elevated: 2, Critical: 3 }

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
function paints() {
  const land = css('--land')
  return {
    land: [
      'case',
      ['==', ['feature-state', 'lv'], 3],
      mix(css('--crit'), land, 0.55),
      ['==', ['feature-state', 'lv'], 2],
      mix(css('--z3'), land, 0.5),
      ['==', ['feature-state', 'lv'], 1],
      mix(css('--z2'), land, 0.42),
      ['boolean', ['feature-state', 'sel'], false],
      css('--land2'),
      land,
    ],
    border: css('--border'),
    ocean: css('--ocean'),
    grat: css('--grat'),
    fg2: css('--fg2'),
    fg3: css('--fg3'),
  }
}

function worldZoom(w: number, h: number, strip = false) {
  /* the phone's strip is a locator (audit V1): the whole globe fits in the strip under the header, so every theatre's side shows */
  if (strip) return Math.max(-2, Math.log2((2 * Math.PI * Math.max(36, (h - 56) / 2 - 4)) / 512))
  const R = Math.max(80, Math.min(w * 0.56, h * 0.5)) // globe radius in px: the globe spans the map, as in the prototype; never NaN on a zero-size first layout
  return Math.max(0, Math.log2((2 * Math.PI * R) / 512))
}
const dist = (a: LonLat, b: LonLat) => {
  // great-circle angle in degrees
  const r = Math.PI / 180,
    [l1, p1] = [a[0] * r, a[1] * r],
    [l2, p2] = [b[0] * r, b[1] * r]
  return Math.acos(Math.min(1, Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(l1 - l2))) / r
}

type Props = {
  brief: Brief
  live?: LiveMap
  route: Route
  theme: string
  wide: boolean
  padBottom: number
  onPick: (r: Route) => void
  flat?: boolean
  onFlat?: (flat: boolean) => void
  day?: string | null
  labels?: number
  layers: Layers
  onToggle: (k: Layer) => void
  /* wall: the wall screen's map, with no controls, moving slowly between theatres (a long camera flight; a cut under reduced motion) */
  wall?: boolean
  /* strip: the phone's strip of map above World or a theatre (audit V1): no controls, the theatre's name and two or three reference
     places on it, and the whole strip opens the full map (App lays a button over it) */
  strip?: boolean
}
type Peek =
  | { kind: 'base'; x: MapBase }
  | { kind: 'fire'; x: MapFire }
  | { kind: 'air'; x: MapAircraft }
  | { kind: 'ship'; x: MapShip }
  | { kind: 'warn'; x: MapWarning }
  | { kind: 'airport'; x: MapAirport }
  | { kind: 'divert'; x: MapDiversion }
  | { kind: 'dark'; x: MapDark }
  | { kind: 'loiter'; x: MapLoiter }
  | { kind: 'news'; x: MapIncident }
const PICKABLE = [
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
] as const
const PEEK_KIND: Record<string, Peek['kind']> = {
  bases: 'base',
  fires: 'fire',
  aircraft: 'air',
  ships: 'ship',
  warnings: 'warn',
  incidents: 'news',
  airports: 'airport',
  diversions: 'divert',
  dark: 'dark',
  loitering: 'loiter',
}
const BONUS: Record<string, number> = {
  bases: 4,
  'bases-q': 3,
  'bases-q-cluster': 0,
  fires: 3,
  incidents: 3,
  diversions: 3,
  'aircraft-cluster': 0,
  dark: -2,
} // px: on a tie, a base or a fire wins over a passing aircraft; a radar cell loses to anything
/* what each class of military aircraft does, in a line a reader without aviation knowledge can follow */
const ROLE: Record<string, [string, string]> = {
  tanker: [
    'Air-to-air refuelling',
    'A tanker: it refuels other aircraft in flight, so fighters and bombers can reach further. Tankers moving forward often come before air operations.',
  ],
  isr: [
    'Surveillance',
    'A surveillance aircraft: it watches, listens to radio and radar signals, or maps the ground from a distance. Where it flies shows where attention is.',
  ],
  fighter: [
    'Fighter or strike',
    'A fighter or strike jet. Most fly with their transponder off, so the few seen here are a small part of what is flying.',
  ],
  lift: [
    'Military transport',
    'A military transport: it carries troops, vehicles and supplies. A run of transports into a region is how forces are moved in.',
  ],
  bomber: [
    'Bomber',
    'A bomber: it carries long-range weapons. Bomber flights near a theatre are often a deliberate show of force.',
  ],
  uav: [
    'Drone',
    'A large military drone, flown remotely, for surveillance or strike. It can stay up for a day or more.',
  ],
  heli: ['Helicopter', 'A military helicopter: transport, rescue, anti-submarine patrol or attack.'],
  other: [
    'Military or government',
    'A military or government aircraft broadcasting its position: a trainer, VIP transport, utility or special-mission aircraft.',
  ],
}
const SHIFT: Record<string, number> = { diversions: 11 } // px a layer's icon sits up and right of its point (icon-offset × icon-size)
/* a theatre airport stands out when its departures fell well below usual, or flights were diverted away from it this week */
const airportState = (a: MapAirport) =>
  a.usual >= 10 && a.departures <= 0.6 * a.usual ? 2 : a.divertedAway > 0 || a.turnbacks > 0 ? 1 : 0
const utcTime = (t: number) => new Date(t * 1000).toISOString().slice(11, 16) + ' UTC'
const coarsePointer = () => matchMedia('(pointer: coarse)').matches
const glass = 'border border-line bg-[color-mix(in_oklab,var(--bg)_86%,transparent)] backdrop-blur-[10px]'

export function MapView({
  brief,
  live,
  route,
  theme,
  wide,
  padBottom,
  onPick,
  flat = false,
  onFlat,
  day = null,
  labels = 1,
  layers,
  onToggle: toggle,
  wall = false,
  strip = false,
}: Props) {
  const box = useRef<HTMLDivElement>(null),
    ov = useRef<HTMLDivElement>(null),
    dock = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const [ready, setReady] = useState(false)
  const sel = route.v === 'theatre' ? route.id : null
  const th = useMemo(() => Object.fromEntries(brief.theatres.map(t => [t.id, t])), [brief])
  const countriesOf = (id: string) => live?.theatres[id]?.countries || []
  const primary = useMemo(() => {
    const m: Record<string, string> = {}
    if (live)
      for (const t of brief.theatres) {
        const c = live.theatres[t.id]?.countries?.[0]
        if (c) m[c] = t.id
      }
    return m
  }, [brief, live])
  const pick = useRef(onPick)
  pick.current = onPick
  const [peek, setPeek] = useState<Peek | null>(null)
  useBackCloses(!!peek, () => setPeek(null)) // Back closes a map card first (proposal 26)
  const [basemap, setBasemap] = useState(false)
  /* below tablet width the legend chips give way to a Layers button and a sheet of the same switches */
  const [sheet, setSheet] = useState(false)
  const hovered = useHoveredTheatre()
  const selBase = route.v === 'base' ? route.id : null
  const primaryRef = useRef(primary)
  primaryRef.current = primary
  const peekRef = useRef(peek)
  peekRef.current = peek
  const selRef = useRef(sel)
  selRef.current = sel
  const nameRef = useRef((id: string) => th[id]?.name || id)
  nameRef.current = (id: string) => th[id]?.name || id
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null)
  /* the legend chips wrap to one or two rows: labels, pictures and the camera keep clear of them */
  const [dockH, setDockH] = useState(0)
  useEffect(() => {
    const el = dock.current
    if (!el) return
    const o = new ResizeObserver(() => setDockH(el.offsetHeight))
    o.observe(el)
    return () => o.disconnect()
  }, [wide, live])
  /* what the camera keeps clear at the top: the chips on wide screens, the header on a phone. Read through a ref, so a chip
     switched on or off (and the chips rewrapping) never moves the camera. */
  const top = wide ? dockH + 28 : strip ? 56 : 60
  const topRef = useRef(top)
  topRef.current = top
  const padRef = useRef(padBottom)
  padRef.current = padBottom

  /* satellite pictures laid on the map: the open fire's (Sentinel-2 close-ups, that day's VIIRS pass) or the open base's */
  const baseQ = useBase(selBase || '', !!selBase)
  const fire = peek?.kind === 'fire' ? peek.x : null
  const focusKey = fire ? `fire:${fire.ll.join()}:${fire.time || fire.date}` : selBase ? `base:${selBase}` : ''
  const imgs = useMemo<SatImage[]>(
    () => (fire ? fireImages(fire) : selBase && baseQ.data ? baseImages(baseQ.data) : []),
    [focusKey, baseQ.data],
  )
  const [imgKey, setImgKey] = useState('') // '' the first picture, 'off' none
  useEffect(() => setImgKey(''), [focusKey])
  const shown = imgKey === 'off' ? null : imgs.find(i => i.key === imgKey) || imgs[0] || null
  const [big, setBig] = useState<SatImage | null>(null)
  /* the card sits bottom left, above the timeline; on a phone, just above the lowered sheet (the shell lowers it when a card opens) */
  const card = useRef<HTMLDivElement>(null)
  const cardBottom = wide ? padBottom + 12 : 208
  useEffect(() => {
    if (peek && !wide) dispatchEvent(new Event('ww-peek'))
  }, [peek])

  /* create once */
  useEffect(() => {
    const p = paints()
    const m = new maplibregl.Map({
      container: box.current!,
      attributionControl: false,
      renderWorldCopies: false,
      maxPitch: 0,
      dragRotate: false,
      center: HOME,
      zoom: worldZoom(box.current!.clientWidth, box.current!.clientHeight - padBottom, strip),
      minZoom: strip ? -2 : 0.6, // the strip's locator globe is smaller than the full map's smallest
      maxZoom: 16, // 16: a base's or a fire's satellite picture fills the screen
      style: {
        version: 8,
        projection: { type: flat ? 'mercator' : 'globe' },
        sources: {
          countries: { type: 'geojson', data: toFC(coarse), promoteId: 'name' },
          graticule: { type: 'geojson', data: GRATICULE },
        },
        layers: [
          { id: 'ocean', type: 'background', paint: { 'background-color': p.ocean } },
          { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': p.grat, 'line-width': 1 } },
          { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': p.land as any } },
          { id: 'borders', type: 'line', source: 'countries', paint: { 'line-color': p.border, 'line-width': 0.6 } },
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
      new maplibregl.AttributionControl({ compact: true, customAttribution: 'Natural Earth' }),
      'bottom-left',
    )
    m.on('load', () => {
      addIcons(m)
      addLiveLayers(m)
      /* the detailed country outlines (countries-50m, 243 KB) only when the basemap failed (audit P4): the basemap draws its own
         coastline and borders, and over it the coarse outlines are only the clickable land */
      tryBasemap(m).then(ok => {
        setBasemap(ok)
        if (!ok)
          import('world-atlas/countries-50m.json').then(fine =>
            (m.getSource('countries') as maplibregl.GeoJSONSource)?.setData(toFC(fine.default)),
          )
      })
      setReady(true)
    })
    /* One click handler, so the country under a dot never wins: the nearest base, fire, aircraft, ship or warning within a few
       pixels (more on touch) opens; a base opens its page. Only an empty click on a theatre's country, from the world view
       (zoom under 5), moves to that theatre; an empty click with a card open just closes the card. */
    const near = (pt: maplibregl.Point) => {
      const r = coarsePointer() ? 16 : 9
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
        const d = Math.hypot(q.x + o - pt.x, q.y - o - pt.y) - (BONUS[f.layer.id] || 0)
        if (d < bd) {
          bd = d
          best = f
        }
      }
      return best
    }
    const landTheatre = (pt: maplibregl.Point) => {
      if (m.getZoom() >= 5) return null
      const n = m.queryRenderedFeatures(pt, { layers: ['land'] })[0]?.properties?.name
      const t = n && primaryRef.current[n]
      return t && t !== selRef.current ? t : null
    }
    m.on('click', e => {
      const f = near(e.point)
      if (f) {
        const id = f.layer.id,
          c = (f.geometry as GeoJSON.Point).coordinates as [number, number]
        if (id === 'aircraft-cluster' || id === 'bases-q-cluster') {
          ;(m.getSource(id === 'aircraft-cluster' ? 'aircraft' : 'bases-q') as maplibregl.GeoJSONSource)
            .getClusterExpansionZoom(f.properties!.cluster_id)
            .then(z => m.easeTo({ center: c, zoom: z + 0.2, duration: reduced() ? 0 : 500 }))
          return
        }
        const x = JSON.parse(f.properties!.json)
        if (id === 'bases' || id === 'bases-q') {
          setPeek(null)
          pick.current({ v: 'base', id: x.id })
          return
        }
        setPeek({ kind: PEEK_KIND[id], x } as Peek)
        return
      }
      if (peekRef.current) {
        setPeek(null)
        return
      }
      const t = landTheatre(e.point)
      if (t) pick.current({ v: 'theatre', id: t })
    })
    /* hover, with a mouse: a pointer and a one-line label for what a click would open */
    let raf = 0
    m.on('mousemove', e => {
      if (coarsePointer()) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const f = near(e.point)
        let text = ''
        if (f) {
          const id = f.layer.id
          if (id === 'aircraft-cluster') text = `${f.properties!.point_count} aircraft · click to zoom in`
          else if (id === 'bases-q-cluster')
            text = `${f.properties!.point_count} bases, none changed · click to zoom in`
          else {
            const x = JSON.parse(f.properties!.json)
            text =
              id === 'bases' || id === 'bases-q'
                ? `${x.name.split(',')[0]} · ${baseWord(x.state, x.part)}`
                : id === 'fires'
                  ? `${x.site ? 'Heat near ' + x.site : fireWord(x.class)} · ${Math.round(x.mw)} MW · ${shortDate(x.date)}`
                  : id === 'aircraft'
                    ? [x.call || x.hex || 'Military aircraft', (x.d || '').replace(/\s*\(.*\)$/, '') || x.t]
                        .filter(Boolean)
                        .join(' · ')
                    : id === 'ships'
                      ? x.name
                      : id === 'airports'
                        ? `${x.name} · ${x.departures} departures, usually ${Math.round(x.usual)}`
                        : id === 'diversions'
                          ? `${x.call} ${x.kind === 'turnback' ? 'turned back' : 'diverted to ' + x.landed} · ${shortDate(x.date)}`
                          : id === 'dark'
                            ? `${x.count} ${x.count === 1 ? 'ship' : 'ships'} with no AIS on radar · ${shortDate(x.date)}`
                            : id === 'loitering'
                              ? `${x.name || 'A carrier vessel'} loitering · ${x.hours} h`
                              : id === 'incidents'
                                ? `Reported · ${x.loc || x.src || ''}`.replace(/ · $/, '')
                                : `Navigational warning ${x.id}`
          }
        } else if (!peekRef.current) {
          const t = landTheatre(e.point)
          if (t) text = `Open ${nameRef.current(t)}`
        }
        m.getCanvas().style.cursor = text ? 'pointer' : ''
        setTip(text ? { x: e.point.x, y: e.point.y, text } : null)
      })
    })
    m.on('mouseout', () => {
      cancelAnimationFrame(raf)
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
    m.setPaintProperty('graticule', 'line-color', p.grat)
    m.setPaintProperty('land', 'fill-color', p.land as any)
    m.setPaintProperty('borders', 'line-color', p.border)
    m.setPaintProperty('watched', 'line-color', p.fg3)
    m.setPaintProperty('selected', 'line-color', p.fg2)
    paintLive(m)
    if (basemap) paintBasemap(m)
  }, [theme, themeTick, ready, basemap])

  /* the legend chips switch their layers on and off; the choice is kept in this browser */
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    for (const [k, , ids] of LAYERS)
      for (const id of ids) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', layers[k] ? 'visible' : 'none')
  }, [layers, ready])

  /* live layers. A day picked on the timeline shows that day's fires, base passes, diversions and reports only. */
  useEffect(() => {
    const m = map.current
    if (!m || !ready || !live) return
    const pt = (ll: LonLat, x: object, extra: object = {}) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: ll },
      properties: { json: JSON.stringify(x), ...extra },
    })
    const fc = (f: any[]) => ({ type: 'FeatureCollection' as const, features: f })
    const set = (id: string, d: any) => (m.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(d)
    set(
      'fires',
      fc(
        live.fires
          .filter(f => !day || f.date === day)
          .map(f => pt(f.ll, f, { mw: f.mw, s: NATURAL.has(f.class) ? 0 : f.score })),
      ),
    )
    /* changed bases stand alone; the quiet ones cluster into a count where they overlap (audit V6) */
    const bs = live.bases.filter(b => !day || b.last === day),
      hi = (b: MapBase) => ['out', 'in', 'changed'].includes(b.state)
    set('bases', fc(bs.filter(hi).map(b => pt(b.ll, b, { id: b.id, st: b.state, hi: 1 }))))
    set('bases-q', fc(bs.filter(b => !hi(b)).map(b => pt(b.ll, b, { id: b.id, st: b.state, hi: 0 }))))
    set(
      'aircraft',
      fc(
        day
          ? []
          : [...live.aircraft, ...live.squawks].map(a =>
              pt(a.ll, a, {
                trk: a.trk ?? 0,
                em: emergency(a) ? 1 : 0,
                key: ['tanker', 'isr', 'lift'].includes(a.class) ? 1 : 0,
              }),
            ),
      ),
    )
    set('ships', fc(day ? [] : live.ships.map(x => pt(x.ll, x, { big: x.k && x.k !== 'navy' ? 1 : 0 }))))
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
    set('warnings', fc(day ? [] : live.warnings.map(x => pt(x.ll, x))))
    set('incidents', fc(live.incidents.filter(x => !day || x.d?.slice(0, 10) === day).map(x => pt(x.ll, x))))
    set('airports', fc(day ? [] : (live.airports || []).map(a => pt(a.ll, a, { st: airportState(a) }))))
    set(
      'diversions',
      fc(
        (live.diversions || [])
          .filter(d => !day || d.date === day)
          .map(d => pt(d.ll, d, { tb: d.kind === 'turnback' ? 1 : 0 })),
      ),
    )
    set('dark', fc(day ? [] : (live.darkShips || []).map(c => pt(c.ll, c, { n: c.count }))))
    set('loitering', fc(day ? [] : (live.loitering || []).map(x => pt(x.ll, x))))
  }, [live, ready, day])

  /* the open base is drawn larger */
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    m.setLayoutProperty('bases', 'icon-size', ['case', ['==', ['get', 'id'], selBase || ''], 1.5, 1])
    m.setLayoutProperty('bases-q', 'icon-size', ['case', ['==', ['get', 'id'], selBase || ''], 1.5, 0.8])
    if (selBase) setPeek(null)
  }, [selBase, ready])

  /* the picture on the ground, under the live layers, with a thin outline of what it covers */
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const edge = m.getSource('drape-edge') as maplibregl.GeoJSONSource | undefined
    if (!shown) {
      if (m.getLayer('drape')) m.setLayoutProperty('drape', 'visibility', 'none')
      edge?.setData(EMPTY)
      return
    }
    const [w, s, e, n] = shown.bounds,
      coordinates: [[number, number], [number, number], [number, number], [number, number]] = [
        [w, n],
        [e, n],
        [e, s],
        [w, s],
      ]
    const src = m.getSource('drape') as maplibregl.ImageSource | undefined
    if (src) src.updateImage({ url: shown.url, coordinates })
    else {
      m.addSource('drape', { type: 'image', url: shown.url, coordinates })
      m.addLayer({ id: 'drape', type: 'raster', source: 'drape', paint: { 'raster-fade-duration': 200 } }, 'drape-edge')
    }
    m.setLayoutProperty('drape', 'visibility', 'visible')
    edge?.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]]] },
        },
      ],
    })
  }, [shown?.url, ready])

  /* a fire opened (on the map or from a list): fly to its first picture */
  useEffect(() => {
    const m = map.current
    if (!m || !ready || !fire) return
    const b = fireImages(fire)[0].bounds
    const padding = wide
      ? { top: topRef.current + 52, bottom: padBottom + 20, left: 400, right: 60 }
      : { top: 116, bottom: cardBottom + (card.current?.offsetHeight || 260) + 12, left: 24, right: 24 }
    m.fitBounds(
      [
        [b[0], b[1]],
        [b[2], b[3]],
      ],
      { padding, maxZoom: 15, duration: reduced() ? 0 : 1200, essential: true },
    )
  }, [focusKey, ready])

  /* lists outside the map open a fire here (a theatre's fires, the Ground page), or centre a place (a chokepoint) */
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<Focus>).detail
      if (d?.kind === 'fire') setPeek({ kind: 'fire', x: d.x })
      else if (d?.kind === 'place') {
        setPeek(null)
        map.current?.flyTo({
          center: d.ll,
          zoom: d.zoom,
          padding: { top: topRef.current, bottom: padRef.current, left: 0, right: 0 },
          duration: reduced() ? 0 : 1200,
          essential: true,
        })
      }
    }
    addEventListener('ww-focus', f)
    return () => removeEventListener('ww-focus', f)
  }, [])

  /* flat or globe (the map's own button, or Settings) */
  useEffect(() => {
    const m = map.current
    if (m && ready) m.setProjection({ type: flat ? 'mercator' : 'globe' })
  }, [flat, ready])

  /* levels and the selected theatre, as feature state */
  useEffect(() => {
    const m = map.current
    if (!m || !ready || !live) return
    m.removeFeatureState({ source: 'countries' })
    for (const t of brief.theatres) {
      const cs = countriesOf(t.id)
      cs.forEach((c, i) => {
        const prev = m.getFeatureState({ source: 'countries', id: c }) as any
        m.setFeatureState(
          { source: 'countries', id: c },
          { th: true, lv: i === 0 ? Math.max(prev?.lv || 0, RANK[t.level] || 0) : prev?.lv || 0 },
        )
      })
    }
    if (sel)
      countriesOf(sel).forEach((c, i) =>
        m.setFeatureState({ source: 'countries', id: c }, i === 0 ? { sel: true } : { w: true }),
      )
  }, [brief, live, sel, ready])

  /* camera */
  const home = () => {
    const m = map.current
    if (!m) return
    const w = m.getContainer().clientWidth,
      h = m.getContainer().clientHeight - padBottom
    m.flyTo({
      center: HOME,
      zoom: worldZoom(w, h, strip),
      padding: { top: topRef.current, left: 0, bottom: padBottom, right: 0 },
      duration: reduced() ? 0 : 1200,
      essential: true,
    })
  }
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const pad = strip ? 8 : 40 // the strip is short: the theatre fills it, under the header and above the sheet's lip
    const padding = { top: topRef.current + pad, bottom: padBottom + pad + (strip ? 12 : 0), left: pad, right: pad }
    const duration = reduced() ? 0 : wall ? 3000 : undefined // the wall: a short move, then still (wall.tsx)
    const focus = route.v === 'theatre' ? route.id : route.v === 'signals' ? route.th : undefined // Signals filtered to a theatre shows that theatre
    const b = route.v === 'base' ? live?.bases.find(x => x.id === route.id) : undefined
    if (b?.bounds && b.thumb)
      m.fitBounds(
        [
          [b.bounds[0], b.bounds[1]],
          [b.bounds[2], b.bounds[3]],
        ],
        { padding, maxZoom: 15, duration: duration ?? 1400, essential: true },
      ) // its satellite picture fills the view
    else if (b)
      m.flyTo({ center: b.ll, zoom: basemap ? 10.5 : 8, padding, duration: duration ?? 1400, essential: true }) // without the basemap's coastline, closer than 8 shows nothing
    else if (focus) {
      const v = live?.theatres[focus]?.view,
        c = th[focus]?.center
      if (v) m.fitBounds([v[0], v[1]], { padding, maxZoom: 6, duration: duration ?? 1100, essential: true })
      else if (c) m.flyTo({ center: c, zoom: 4, padding, duration, essential: true })
    } else if (route.v !== 'base') home()
  }, [route, ready, padBottom, live, route.v === 'base' && basemap])

  /* labels: positioned every frame the camera moves */
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const place = () => {
      const els = Array.from(ov.current?.children || []) as HTMLElement[]
      const c = m.getCenter(),
        center: LonLat = [c.lng, c.lat],
        z = m.getZoom(),
        globe = !flat
      const placed: number[][] = [],
        W = m.getContainer().clientWidth,
        Ht = wide ? dockH + 20 : strip ? 58 : 64,
        Hb = m.getContainer().clientHeight - padBottom - (strip ? 14 : 0)
      /* the strip names its theatre's first three listed places, whatever the zoom */
      const refs =
        strip && sel
          ? new Set(
              (live?.cities || [])
                .filter(c => c.theatre === sel)
                .slice(0, 3)
                .map(c => c.name),
            )
          : null
      els
        .map(el => ({ el, pr: el.dataset.id === sel ? 1e3 : +(el.dataset.prio || 0) }))
        .sort((a, b) => b.pr - a.pr)
        .forEach(({ el }) => {
          const ll: LonLat = [+el.dataset.lon!, +el.dataset.lat!],
            kind = el.dataset.kind!
          const minZ = refs ? 0 : kind === 'city' ? 4.2 : kind === 'choke' || kind === 'base' ? 3.2 : 0
          const inStrip =
            !refs ||
            (kind === 'city' ? refs.has(el.dataset.name || '') : kind === 'theatre' ? el.dataset.id === sel : false)
          const show =
            inStrip &&
            (!globe || dist(ll, center) < 78) &&
            z >= minZ &&
            (kind !== 'theatre' || z < 6.5 || el.dataset.id === sel)
          /* a hidden label leaves the tab order too */
          const hide = () => {
            el.style.opacity = '0'
            el.style.pointerEvents = 'none'
            el.inert = true
          }
          if (!show) return hide()
          const p = m.project(ll)
          const w = el.offsetWidth || 60,
            h = el.offsetHeight || 18
          const x0 = kind === 'city' || kind === 'base' ? p.x : p.x - w / 2,
            y0 = p.y - h / 2,
            r = [x0 - 3, y0 - 2, x0 + w + 3, y0 + h + 2]
          const cut = (r[0] < 0 || r[2] > W || r[1] < Ht || r[3] > Hb) && el.dataset.id !== sel // a label running off the edge or under the chips reads as broken; the board lists it anyway
          if (cut || placed.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) return hide()
          placed.push(r)
          el.inert = false
          el.style.opacity = kind === 'theatre' && sel && el.dataset.id !== sel ? '.55' : '1'
          el.style.pointerEvents = kind === 'theatre' ? 'auto' : 'none' // city and strait names never take a click meant for the dot under them
          el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`
        })
    }
    place()
    m.on('move', place)
    m.on('resize', place)
    return () => {
      m.off('move', place)
      m.off('resize', place)
    }
  }, [ready, sel, brief, live, flat, padBottom, dockH, wide, labels, strip])

  /* the count on each cluster of quiet bases, laid over the map (the map has no font of its own); redrawn when the camera rests */
  const [counts, setCounts] = useState<{ k: number; x: number; y: number; n: number }[]>([])
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const draw = () =>
      setCounts(
        m.getLayer('bases-q-cluster') && m.getLayoutProperty('bases-q-cluster', 'visibility') !== 'none'
          ? m.queryRenderedFeatures({ layers: ['bases-q-cluster'] }).map(f => {
              const p = m.project((f.geometry as GeoJSON.Point).coordinates as [number, number])
              return { k: f.properties!.cluster_id, x: p.x, y: p.y, n: f.properties!.point_count }
            })
          : [],
      )
    const clear = () => setCounts([])
    m.on('moveend', draw)
    m.on('movestart', clear)
    m.on('sourcedata', e => {
      if (e.sourceId === 'bases-q' && e.isSourceLoaded) draw()
    })
    draw()
    return () => {
      m.off('moveend', draw)
      m.off('movestart', clear)
    }
  }, [ready, layers.bases])
  const zoom = (d: number) => map.current?.easeTo({ zoom: map.current.getZoom() + d, duration: reduced() ? 0 : 320 })
  const count: Record<Layer, number> = {
    bases: live?.bases.length || 0,
    fires: live?.fires.length || 0,
    aircraft: (live?.aircraft.length || 0) + (live?.squawks.length || 0) + (live?.diversions || []).length,
    ships: live?.ships.length || 0,
    incidents: live?.incidents.length || 0,
    dark: (live?.darkShips || []).length,
    airports: (live?.airports || []).length,
    warnings: live?.warnings.length || 0,
  }
  const ctl =
    'grid h-[30px] w-[30px] max-[899px]:h-11 max-[899px]:w-11 place-items-center text-fg2 transition-colors duration-hover hover:bg-s2 hover:text-fg'

  return (
    <div className={`absolute inset-0 select-none overflow-hidden bg-bg ${strip ? 'ww-strip' : ''}`}>
      <div
        ref={box}
        style={{ position: 'absolute', inset: 0 }}
        role="region"
        aria-label="Map of the watched theatres. Every theatre on it is also listed on the board."
      />
      {/* the strip is one button that opens the full map, so its credit is a line of text there, not MapLibre's control
          (which the button would cover and the sheet would clip); the full map shows the control with its links */}
      {strip && (
        <span className="pointer-events-none absolute left-2 top-[60px] z-raised text-2xs text-fg3">
          {basemap ? 'OpenStreetMap, Protomaps, Natural Earth' : 'Natural Earth'}
        </span>
      )}
      {/* on a phone the labels never draw under the header, even mid-flight while the collision pass catches up */}
      <div
        ref={ov}
        className="pointer-events-none absolute inset-0"
        style={{ ['--lbl' as string]: labels, clipPath: wide ? undefined : 'inset(60px 0 0 0)' }}
      >
        {brief.theatres
          .filter(t => t.center)
          .map(t => {
            const on = sel === t.id,
              lit = !on && hovered === t.id
            return (
              <button
                key={t.id}
                data-kind="theatre"
                data-id={t.id}
                data-prio={100 + (RANK[t.level] || 0) * 20 + t.tellsOn * 4 + (t.spillover ? 0 : 2)}
                data-lon={t.center![0]}
                data-lat={t.center![1]}
                onClick={() => onPick({ v: 'theatre', id: t.id })}
                aria-current={on ? 'true' : undefined}
                onPointerEnter={e => {
                  if (e.pointerType === 'mouse') hoverTheatre(t.id)
                }}
                onPointerLeave={() => hoverTheatre(null)}
                className="tap absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-arrive"
                style={{ opacity: 0 }}
              >
                <span
                  className={`flex h-[calc(22px*var(--lbl))] items-center gap-2 whitespace-nowrap rounded-full border px-2 text-[calc(var(--text-2xs)*var(--lbl))] font-medium backdrop-blur-[6px] transition-colors duration-hover ${on ? 'border-sel bg-sel text-selink' : lit ? 'border-fg bg-s3 text-fg' : 'border-line2 bg-[color-mix(in_oklab,var(--bg)_82%,transparent)] text-fg hover:border-fg2'}`}
                  style={!on && !lit && t.level !== 'Normal' ? { borderColor: levelVar(t.level) } : undefined}
                  aria-hidden
                >
                  {t.tellsOn > 0 && <i className="h-[5px] w-[5px] rounded-full bg-z2 shadow-[0_0_6px_var(--z2)]" />}
                  {short(t.name)}
                  {t.score != null && (
                    <span
                      className={`num font-mono text-[calc(var(--text-2xs)*var(--lbl))] font-normal ${on ? '' : 'text-fg3'}`}
                    >
                      {wholeScore(t.score)}
                    </span>
                  )}
                </span>
                <span className="sr-only">{`${t.name}, ${levelWord(t.level).toLowerCase()}${t.score != null ? `, reading ${wholeScore(t.score)}` : ''}${t.tellsOn ? `, ${t.tellsOn} ${t.tellsOn === 1 ? 'tripwire' : 'tripwires'} fired` : ''}`}</span>
              </button>
            )
          })}
        {(live?.chokepoints || []).map((c, i) => (
          <span
            key={'c' + i}
            data-kind="choke"
            data-prio={30}
            data-lon={c.ll[0]}
            data-lat={c.ll[1]}
            className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-serif text-[calc(var(--text-2xs)*var(--lbl))] italic text-fg3 transition-opacity"
            style={{ opacity: 0 }}
          >
            {c.name}
          </span>
        ))}
        {/* only a base that changed carries its name (audit V6); the quiet ones are named on hover and in their cards */}
        {(live?.bases || [])
          .filter(b => ['out', 'in', 'changed'].includes(b.state))
          .map(b => (
            <span
              key={'b' + b.id}
              data-kind="base"
              data-prio={40}
              data-lon={b.ll[0]}
              data-lat={b.ll[1]}
              className="absolute left-0 top-0 ml-3 -translate-y-1/2 whitespace-nowrap text-[calc(var(--text-2xs)*var(--lbl))] font-medium text-fg2 transition-opacity [text-shadow:0_0_3px_var(--bg)]"
              style={{ opacity: 0 }}
            >
              {/* the place, whole: "Bandar Abbas: 9th air base and naval base" is "Bandar Abbas", never "Bandar Abbas: 9th" */}
              {b.name.split(/:|,| air base| Air Base| missile base| naval base/)[0]}
            </span>
          ))}
        {(live?.cities || []).map((c, i) => (
          <span
            key={'ct' + i}
            data-kind="city"
            data-name={c.name}
            data-prio={10}
            data-lon={c.ll[0]}
            data-lat={c.ll[1]}
            className="absolute left-0 top-0 flex -translate-y-1/2 items-center gap-1 whitespace-nowrap text-[calc(var(--text-2xs)*var(--lbl))] text-fg3 transition-opacity"
            style={{ opacity: 0 }}
          >
            <i className="h-[2px] w-[2px] bg-fg3" />
            {c.name}
          </span>
        ))}
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {counts.map(c => (
          <span
            key={c.k}
            className="num absolute -translate-x-1/2 -translate-y-1/2 text-2xs font-medium leading-none text-fg2"
            style={{ left: c.x, top: c.y }}
          >
            {c.n}
          </span>
        ))}
      </div>
      {tip && (
        <div
          className="pointer-events-none absolute z-raised max-w-[280px] truncate rounded-r1 border border-line2 bg-[color-mix(in_oklab,var(--s1)_95%,transparent)] px-2 py-1 text-2xs text-fg shadow-[var(--shadow)]"
          style={{ left: tip.x + 14, top: tip.y + 14 }}
        >
          {tip.text}
        </div>
      )}
      {wide && live && !wall && (
        <div
          ref={dock}
          role="group"
          aria-label="Map layers and legend"
          className="absolute inset-x-3.5 top-3.5 z-raised flex flex-wrap content-start gap-1"
        >
          <LayerPanel layers={layers} toggle={toggle} count={count} />
          {/* the legend: only the marks now drawn, as plain labels on one flat strip. Square corners and no outline, unlike the Layers
            button beside it, so it never reads as something to press (the switches live in the panel) */}
          <span
            className="inline-flex min-h-[28px] max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-r1 bg-[color-mix(in_oklab,var(--bg)_74%,transparent)] px-3 py-1 text-2xs leading-snug text-fg2 backdrop-blur-[10px]"
            aria-label="Legend"
          >
            {LAYERS.filter(([k]) => count[k] > 0 && layers[k]).map(([k, name]) => (
              <span key={k} className="inline-flex items-center gap-1">
                <Swatch k={k} off={false} />
                {name}
              </span>
            ))}
            {/* the two base keys wrap together, so neither is left alone on a line */}
            {layers.bases && count.bases > 0 && (
              <span className="inline-flex items-center gap-3 whitespace-nowrap">
                <span className="inline-flex items-center gap-2">
                  <i className="h-[7px] w-[7px] rotate-45 bg-z2 ring-1 ring-black/70" aria-hidden />
                  Changed since the last image
                </span>
                <span className="inline-flex items-center gap-2">
                  <i className="h-[7px] w-[7px] rotate-45 bg-z3 ring-1 ring-black/70" aria-hidden />
                  Fewer or more aircraft than usual
                </span>
              </span>
            )}
          </span>
        </div>
      )}
      {!wide && live && !wall && !strip && (
        <button
          onClick={() => setSheet(true)}
          aria-label={`Map layers, ${LAYERS.filter(([k]) => layers[k] && count[k] > 0).length} of ${LAYERS.filter(([k]) => count[k] > 0).length} shown`}
          aria-haspopup="dialog"
          className={`absolute right-4 top-[66px] z-raised grid h-11 w-11 place-items-center rounded-full text-fg2 shadow-[var(--shadow)] ${glass}`}
        >
          <LayersIcon size={18} />
        </button>
      )}
      {!wide && (
        <LayerSheet open={sheet} onClose={() => setSheet(false)} layers={layers} toggle={toggle} count={count} />
      )}
      {imgs.length > 0 && !strip && (
        <div
          role="group"
          aria-label="Satellite picture on the map"
          className={`absolute z-raised flex items-center gap-0.5 overflow-x-auto rounded-r2 p-1 text-2xs shadow-[var(--shadow)] ${glass}`}
          style={{ left: wide ? 14 : 16, top: wide ? dockH + 22 : 66, maxWidth: 'calc(100% - 72px)' }}
        >
          <ImageIcon size={14} className="mx-2 shrink-0 text-fg3" />
          {imgs.map(i => (
            <button
              key={i.key}
              aria-pressed={shown?.key === i.key}
              onClick={() => setImgKey(i.key)}
              title={i.caption}
              className={`shrink-0 whitespace-nowrap rounded-r2 px-2 py-1 ${shown?.key === i.key ? 'bg-sel text-selink' : 'text-fg2 hover:bg-s2 hover:text-fg'}`}
            >
              {i.label}
            </button>
          ))}
          <button
            aria-pressed={!shown}
            onClick={() => setImgKey('off')}
            className={`shrink-0 rounded-r2 px-2 py-1 ${!shown ? 'bg-sel text-selink' : 'text-fg2 hover:bg-s2 hover:text-fg'}`}
          >
            Off
          </button>
          {shown && (
            <span className="num shrink-0 whitespace-nowrap px-2 font-mono text-2xs text-fg3">
              {shortDate(shown.date)}
            </span>
          )}
        </div>
      )}
      {peek && (
        <PeekCard
          p={peek}
          live={live}
          cardRef={card}
          onClose={() => setPeek(null)}
          onPick={r => {
            setPeek(null)
            onPick(r)
          }}
          brief={brief}
          shown={shown}
          onShow={setImgKey}
          onEnlarge={setBig}
          style={{
            left: wide ? 14 : 8,
            bottom: cardBottom,
            maxWidth: wide ? 'min(360px, calc(100% - 72px))' : 'calc(100% - 16px)',
            maxHeight: `calc(100% - ${cardBottom + (wide ? top + 12 : 116)}px)`,
          }}
        />
      )}
      {big && <Lightbox img={big} onClose={() => setBig(null)} />}
      {/* bottom right, above the timeline, so the legend chips can take the map's full width */}
      {(wide || !peek) && !wall && !strip && (
        <div
          className={`absolute z-raised flex flex-col overflow-hidden rounded-r2 ${glass.replace('border-line', 'border-edge')}`}
          style={{ right: wide ? 14 : 16, bottom: padBottom + (wide ? 12 : 16) }}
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
        </div>
      )}
    </div>
  )
}

/* below tablet width: the layer switches as a sheet from the foot of the screen, each row a switch tall enough for a thumb */
/* the layer switches, grouped (layers.ts LAYER_GROUPS). Each row has a fixed height and only its colours change, so nothing moves
   under the pointer. Used by the phone sheet and the desktop panel alike. */
function LayerList({
  layers,
  toggle,
  count,
  dense = false,
}: {
  layers: Layers
  toggle: (k: Layer) => void
  count: Record<Layer, number>
  dense?: boolean
}) {
  const by = Object.fromEntries(LAYERS.map(l => [l[0], l]))
  return (
    <div className={dense ? 'grid gap-3' : 'grid gap-3 pb-1'}>
      {LAYER_GROUPS.map(([g, ks]) => {
        const on = ks.filter(k => count[k] > 0)
        if (!on.length) return null
        return (
          <section key={g} aria-label={g}>
            <h3 className="eyebrow mb-1 !text-fg3">{g}</h3>
            <ul>
              {on.map(k => {
                const [, name, , hint] = by[k]
                return (
                  <li key={k}>
                    <button
                      role="switch"
                      aria-checked={layers[k]}
                      onClick={() => toggle(k)}
                      title={hint}
                      className={`flex w-full items-center gap-3 rounded-r1 text-left transition-colors duration-hover hover:bg-s2 ${dense ? 'h-9 px-2' : 'min-h-12 py-1'}`}
                    >
                      <Swatch k={k} off={!layers[k]} />
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block leading-tight ${dense ? 'text-xs' : 'text-sm'} ${layers[k] ? 'text-fg' : 'text-fg2'}`}
                        >
                          {name}
                        </span>
                        {!dense && <span className="block truncate text-2xs text-fg2">{hint}</span>}
                      </span>
                      <span className="num shrink-0 text-2xs text-fg2">{count[k].toLocaleString('en')}</span>
                      <span
                        aria-hidden
                        className={`relative h-5 w-[34px] shrink-0 rounded-full border transition-colors duration-hover ${layers[k] ? 'border-sel bg-sel' : 'border-line2 bg-s3'}`}
                      >
                        <i
                          className={`absolute top-[2px] h-3.5 w-3.5 rounded-full transition-[left] duration-hover ${layers[k] ? 'left-[16px] bg-selink' : 'left-[2px] bg-fg2'}`}
                        />
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/* the desktop layer panel: one button that opens the grouped switches; Escape or a click outside closes it */
function LayerPanel({
  layers,
  toggle,
  count,
}: {
  layers: Layers
  toggle: (k: Layer) => void
  count: Record<Layer, number>
}) {
  const pop = usePopover()
  const avail = LAYERS.filter(([k]) => count[k] > 0),
    shownN = avail.filter(([k]) => layers[k]).length
  return (
    <div ref={pop.box} className="relative">
      <button
        ref={pop.btn}
        onClick={pop.toggle}
        aria-expanded={pop.open}
        aria-haspopup="dialog"
        className={`inline-flex h-[28px] items-center gap-2 rounded-full pl-2 pr-3 text-2xs font-medium text-fg transition-colors duration-hover hover:border-line2 ${glass}`}
      >
        <LayersIcon size={14} aria-hidden />
        Layers
        <span className="num font-normal text-fg2">
          {shownN} of {avail.length}
        </span>
      </button>
      <Popover
        open={pop.open}
        label="Map layers"
        side="left"
        width={280}
        dismiss={pop}
        className="!top-[34px] !z-sticky !overflow-visible p-3"
      >
        <LayerList layers={layers} toggle={toggle} count={count} dense />
      </Popover>
    </div>
  )
}

function LayerSheet({
  open,
  onClose,
  layers,
  toggle,
  count,
}: {
  open: boolean
  onClose: () => void
  layers: Layers
  toggle: (k: Layer) => void
  count: Record<Layer, number>
}) {
  const box = useRef<HTMLDivElement>(null),
    close = useRef<HTMLButtonElement>(null)
  useDialogFocus(open, box)
  useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => close.current?.focus())
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        onClose()
      }
    }
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  }, [open])
  return (
    <AnimatePresence>
      {open && (
        <m.div
          className="fixed inset-0 z-overlay flex items-end bg-black/40"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: T.hover }}
          onClick={onClose}
        >
          <m.div
            ref={box}
            role="dialog"
            aria-modal="true"
            aria-labelledby="lay-h"
            onClick={e => e.stopPropagation()}
            initial={{ y: 40 }}
            animate={{ y: 0 }}
            exit={{ y: 40 }}
            transition={{ duration: T.arrive, ease: EASE }}
            className="w-full rounded-t-r3 border border-b-0 border-line2 bg-s1 px-4 pt-2 shadow-[var(--shadow)]"
            style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
          >
            <div className="flex items-center justify-between">
              <h2 id="lay-h" className="text-md font-semibold">
                Map layers
              </h2>
              <button
                ref={close}
                onClick={onClose}
                aria-label="Close map layers"
                className="-mr-2 grid h-11 w-11 place-items-center rounded-r2 text-fg2"
              >
                <X size={17} />
              </button>
            </div>
            <LayerList layers={layers} toggle={toggle} count={count} />
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  )
}

/* the legend swatch: the same mark the layer draws */
function Swatch({ k, off }: { k: Layer; off: boolean }) {
  const mark: Record<Layer, React.ReactNode> = {
    bases: <i className="h-[7px] w-[7px] rotate-45 border-[1.5px] border-fg3" />,
    fires: <i className="h-1.5 w-1.5 rounded-full bg-z3" />,
    aircraft: <i className="h-0 w-0 -translate-y-0.5 border-x-4 border-b-8 border-x-transparent border-b-cool" />,
    ships: <i className="h-1 w-[9px] rounded-r1 bg-cool" />,
    incidents: <i className="h-2 w-2 rounded-full border-[1.5px] border-happened" />,
    dark: <i className="h-1.5 w-1.5 bg-fg3" />,
    airports: <i className="h-2 w-2 rounded-full border-[1.5px] border-fg3" />,
    warnings: (
      <i className="h-0 w-0 -translate-y-0.5 border-x-4 border-b-[7px] border-x-transparent border-b-happened" />
    ),
  }
  return (
    <span aria-hidden className={`grid h-3.5 w-3.5 place-items-center ${off ? 'opacity-25' : ''}`}>
      {mark[k]}
    </span>
  )
}

/* ---------------------------------------------------------------- live layers */
/* Shapes drawn once on a canvas and registered as SDF icons, so one image takes any colour (and the theme can recolour it). */
function addIcons(m: maplibregl.Map) {
  const make = (name: string, size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = size
    const c = cv.getContext('2d')!
    c.fillStyle = '#fff'
    c.strokeStyle = '#fff'
    draw(c, size)
    m.addImage(name, c.getImageData(0, 0, size, size), { sdf: true, pixelRatio: 2 })
  }
  make('diamond', 32, (c, s) => {
    c.lineWidth = 3.5
    c.beginPath()
    c.moveTo(s / 2, 5)
    c.lineTo(s - 5, s / 2)
    c.lineTo(s / 2, s - 5)
    c.lineTo(5, s / 2)
    c.closePath()
    c.stroke()
  })
  make('diamond-fill', 32, (c, s) => {
    c.beginPath()
    c.moveTo(s / 2, 5)
    c.lineTo(s - 5, s / 2)
    c.lineTo(s / 2, s - 5)
    c.lineTo(5, s / 2)
    c.closePath()
    c.fill()
  })
  make('arrow', 32, (c, s) => {
    c.beginPath()
    c.moveTo(s / 2, 4)
    c.lineTo(s - 8, s - 5)
    c.lineTo(s / 2, s - 11)
    c.lineTo(8, s - 5)
    c.closePath()
    c.fill()
  })
  make('bar', 32, (c, s) => {
    c.beginPath()
    c.roundRect(5, s / 2 - 4, s - 10, 8, [2, 4, 4, 2])
    c.fill()
  })
  make('square', 32, (c, s) => {
    c.fillRect(9, 9, s - 18, s - 18)
  })
  make('warn', 32, (c, s) => {
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(s / 2, 5)
    c.lineTo(s - 5, s - 6)
    c.lineTo(5, s - 6)
    c.closePath()
    c.stroke()
  })
  /* a diversion: an arrow bent off its line; a turnback: the same bent all the way round */
  make('divert', 32, (c, s) => {
    c.lineWidth = 3.5
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(6, s - 6)
    c.lineTo(s / 2, s / 2)
    c.lineTo(s - 9, 9)
    c.stroke()
    c.beginPath()
    c.moveTo(s - 5, 5)
    c.lineTo(s - 16, 7)
    c.lineTo(s - 7, 16)
    c.closePath()
    c.fill()
  })
  make('turnback', 32, (c, s) => {
    c.lineWidth = 3.5
    c.lineCap = 'round'
    c.beginPath()
    c.arc(s / 2, s / 2, s / 2 - 8, Math.PI * 0.15, Math.PI * 1.75)
    c.stroke()
    c.beginPath()
    c.moveTo(s - 4, s / 2 - 6)
    c.lineTo(s - 14, s / 2 - 9)
    c.lineTo(s - 9, s / 2 + 2)
    c.closePath()
    c.fill()
  })
}
const EMPTY = { type: 'FeatureCollection' as const, features: [] }
/* marks grow a little as the camera closes in, as in the prototype */
const zoomed = (r: any): any => ['interpolate', ['linear'], ['zoom'], 1, r, 6, ['*', r, 1.55]]
function addLiveLayers(m: maplibregl.Map) {
  for (const id of [
    'fires',
    'bases',
    'ships',
    'ship-trails',
    'warnings',
    'incidents',
    'drape-edge',
    'airports',
    'diversions',
    'dark',
    'loitering',
  ])
    m.addSource(id, { type: 'geojson', data: EMPTY })
  m.addLayer({
    id: 'drape-edge',
    type: 'line',
    source: 'drape-edge',
    paint: { 'line-width': 1, 'line-dasharray': [3, 2] },
  })
  m.addSource('aircraft', { type: 'geojson', data: EMPTY, cluster: true, clusterMaxZoom: 4, clusterRadius: 6 })
  // radar cells of ships sending no AIS sit under everything: a faint field of grey squares that thickens where many went dark
  m.addLayer({
    id: 'dark',
    type: 'symbol',
    source: 'dark',
    minzoom: 2.5,
    layout: {
      'icon-image': 'square',
      'icon-size': ['interpolate', ['linear'], ['get', 'n'], 1, 0.45, 10, 0.9],
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  // diversions sit just up and right of the airport they landed at, so the airport's ring stays visible and clickable
  // theatre airports: quiet ones from zoom 4.5, ones with fewer departures than usual or diversions this week from the world view
  m.addLayer({
    id: 'airports',
    type: 'circle',
    source: 'airports',
    filter: ['any', ['>', ['get', 'st'], 0], ['>=', ['zoom'], 4.5]],
    paint: {},
  })
  m.addLayer({ id: 'fires', type: 'circle', source: 'fires', layout: { 'circle-sort-key': ['get', 's'] }, paint: {} })
  m.addLayer({
    id: 'warnings',
    type: 'symbol',
    source: 'warnings',
    minzoom: 3,
    layout: { 'icon-image': 'warn', 'icon-size': 0.7, 'icon-allow-overlap': true },
    paint: {},
  })
  m.addLayer({
    id: 'ship-trails',
    type: 'line',
    source: 'ship-trails',
    minzoom: 4,
    layout: { 'line-cap': 'round' },
    paint: { 'line-width': 1.2, 'line-dasharray': [1, 2] },
  })
  m.addLayer({
    id: 'loitering',
    type: 'symbol',
    source: 'loitering',
    minzoom: 3.5,
    layout: { 'icon-image': 'bar', 'icon-size': 0.5, 'icon-allow-overlap': true },
    paint: {},
  })
  m.addLayer({
    id: 'ships',
    type: 'symbol',
    source: 'ships',
    minzoom: 1.5,
    layout: {
      'icon-image': 'bar',
      'icon-size': ['case', ['==', ['get', 'big'], 1], 0.8, 0.6],
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  m.addLayer({
    id: 'diversions',
    type: 'symbol',
    source: 'diversions',
    minzoom: 2.5,
    layout: {
      'icon-image': ['case', ['==', ['get', 'tb'], 1], 'turnback', 'divert'],
      'icon-size': 0.8,
      'icon-offset': [14, -14],
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  m.addLayer({ id: 'aircraft-cluster', type: 'circle', source: 'aircraft', filter: ['has', 'point_count'], paint: {} })
  m.addLayer({
    id: 'aircraft',
    type: 'symbol',
    source: 'aircraft',
    filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': 'arrow',
      'icon-size': ['case', ['==', ['get', 'key'], 1], 0.62, 0.48],
      'icon-rotate': ['get', 'trk'],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  m.addLayer({ id: 'incidents', type: 'circle', source: 'incidents', paint: {} })
  // a base that changed carries a soft halo under its diamond
  m.addLayer({ id: 'bases-halo', type: 'circle', source: 'bases', filter: ['==', ['get', 'hi'], 1], paint: {} })
  // the other 150 from zoom 3.5, hollow, and where they overlap a ring with a count (audit V6), so the globe is not a field of diamonds
  m.addSource('bases-q', { type: 'geojson', data: EMPTY, cluster: true, clusterMaxZoom: 6, clusterRadius: 18 })
  m.addLayer({
    id: 'bases-q-cluster',
    type: 'circle',
    source: 'bases-q',
    minzoom: 3.5,
    filter: ['has', 'point_count'],
    paint: {},
  })
  m.addLayer({
    id: 'bases-q',
    type: 'symbol',
    source: 'bases-q',
    minzoom: 3.5,
    filter: ['!', ['has', 'point_count']],
    layout: { 'icon-image': 'diamond', 'icon-size': 0.8, 'icon-allow-overlap': true },
    paint: {},
  })
  // changed bases show from the world view, filled, over everything
  m.addLayer({
    id: 'bases',
    type: 'symbol',
    source: 'bases',
    layout: { 'icon-image': 'diamond-fill', 'icon-size': 1, 'icon-allow-overlap': true },
    paint: {},
  })
  paintLive(m)
}
function paintLive(m: maplibregl.Map) {
  const z2 = css('--z2'),
    z3 = css('--z3'),
    crit = css('--crit'),
    fg3 = css('--fg3'),
    cool = css('--cool'),
    happened = css('--happened'),
    sel = css('--sel'),
    bg = css('--bg')
  // heat: orange only when the fire score is strong, faint when it is faint, grey below (HEAT in data.ts)
  const strong: any = ['>=', ['get', 's'], HEAT.strong],
    faint: any = ['>=', ['get', 's'], HEAT.faint]
  m.setPaintProperty(
    'fires',
    'circle-radius',
    zoomed([
      'case',
      strong,
      ['interpolate', ['linear'], ['sqrt', ['get', 'mw']], 1, 1.8, 10, 2.8, 30, 4],
      faint,
      1.4,
      1.1,
    ]),
  )
  m.setPaintProperty('fires', 'circle-color', ['case', faint, z3, fg3])
  m.setPaintProperty('fires', 'circle-opacity', ['case', strong, 0.95, faint, 0.35, 0.3])
  // a changed base: amber or orange, filled, with a rim in the page colour that keeps it off the land; a quiet one: a grey outline
  m.setPaintProperty('bases', 'icon-color', ['match', ['get', 'st'], ['out', 'in'], z3, 'changed', z2, fg3])
  m.setPaintProperty('bases', 'icon-halo-color', bg)
  m.setPaintProperty('bases', 'icon-halo-width', ['case', ['==', ['get', 'hi'], 1], 1.2, 0])
  m.setPaintProperty('bases-q', 'icon-color', fg3)
  m.setPaintProperty('bases-q-cluster', 'circle-color', bg)
  m.setPaintProperty('bases-q-cluster', 'circle-opacity', 0.85)
  m.setPaintProperty('bases-q-cluster', 'circle-stroke-color', fg3)
  m.setPaintProperty('bases-q-cluster', 'circle-stroke-width', 1)
  m.setPaintProperty('bases-q-cluster', 'circle-radius', 10)
  m.setPaintProperty('bases-halo', 'circle-radius', zoomed(8))
  m.setPaintProperty('bases-halo', 'circle-color', ['match', ['get', 'st'], ['out', 'in'], z3, z2])
  m.setPaintProperty('bases-halo', 'circle-opacity', 0.18)
  m.setPaintProperty('aircraft', 'icon-color', ['case', ['==', ['get', 'em'], 1], crit, cool])
  m.setPaintProperty('aircraft', 'icon-opacity', [
    'case',
    ['any', ['==', ['get', 'key'], 1], ['==', ['get', 'em'], 1]],
    1,
    0.6,
  ])
  m.setPaintProperty('aircraft-cluster', 'circle-color', cool)
  m.setPaintProperty('aircraft-cluster', 'circle-opacity', 0.3)
  m.setPaintProperty('aircraft-cluster', 'circle-radius', [
    'interpolate',
    ['linear'],
    ['get', 'point_count'],
    2,
    4,
    50,
    11,
  ])
  m.setPaintProperty('ships', 'icon-color', cool)
  m.setPaintProperty('ship-trails', 'line-color', cool)
  m.setPaintProperty('ship-trails', 'line-opacity', 0.45)
  m.setPaintProperty('incidents', 'circle-radius', zoomed(4.5))
  m.setPaintProperty('incidents', 'circle-color', bg)
  m.setPaintProperty('incidents', 'circle-opacity', 0)
  m.setPaintProperty('incidents', 'circle-stroke-color', happened)
  m.setPaintProperty('incidents', 'circle-stroke-width', 1.5)
  m.setPaintProperty('warnings', 'icon-color', happened)
  m.setPaintProperty('loitering', 'icon-color', fg3)
  m.setPaintProperty('diversions', 'icon-color', z2)
  m.setPaintProperty('dark', 'icon-color', fg3)
  m.setPaintProperty('dark', 'icon-opacity', 0.55)
  m.setPaintProperty('airports', 'circle-radius', ['case', ['>', ['get', 'st'], 0], 4, 3])
  m.setPaintProperty('airports', 'circle-color', bg)
  m.setPaintProperty('airports', 'circle-opacity', 0)
  m.setPaintProperty('airports', 'circle-stroke-width', 1.3)
  m.setPaintProperty('airports', 'circle-stroke-color', ['match', ['get', 'st'], 2, z3, 1, z2, fg3])
  m.setPaintProperty('drape-edge', 'line-color', sel)
}

/* ---------------------------------------------------------------- basemap (optional) */
/* basemap.pmtiles is cut monthly by the workflow from the Protomaps world build (OpenStreetMap, z0 to 6). When it is there,
   its water draws over the coarse Natural Earth coastline and its roads and towns show from zoom 6. When it is not, the map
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
      'borders',
    )
    m.addLayer({ id: 'bm-water', type: 'fill', source: 'bm', 'source-layer': 'water', paint: {} }, 'borders')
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

/* ---------------------------------------------------------------- peek cards */
function PeekCard({
  p,
  live,
  cardRef,
  onClose,
  onPick,
  brief,
  style,
  shown,
  onShow,
  onEnlarge,
}: {
  p: Peek
  live?: LiveMap
  cardRef: React.RefObject<HTMLDivElement | null>
  onClose: () => void
  onPick: (r: Route) => void
  brief: Brief
  style: React.CSSProperties
  shown: SatImage | null
  onShow: (key: string) => void
  onEnlarge: (i: SatImage) => void
}) {
  const name = (id?: string) => brief.theatres.find(t => t.id === id)?.name || ''
  const { units } = usePrefs().prefs
  const row = 'mt-1 text-xs leading-snug text-fg2'
  let icon,
    title: string,
    sub: string,
    body: React.ReactNode,
    action: [string, Route] | null = null
  if (p.kind === 'base') {
    const b = p.x,
      [, col] = baseState(b.state)
    icon = <Satellite size={15} style={{ color: col }} />
    title = b.name
    sub = `${baseWord(b.state, b.part)}${b.last ? ` · last pass ${shortDate(b.last)}` : ''}`
    body = (
      <div className="mt-2 flex gap-3">
        {b.thumb && <img src={asset(b.thumb)} alt="" className="h-16 w-16 shrink-0 rounded-r3 object-cover" />}
        <p className={row}>{b.why}</p>
      </div>
    )
    action = ['Open base', { v: 'base', id: b.id }]
  } else if (p.kind === 'fire') {
    const f = p.x,
      imgs = fireImages(f),
      v = f.images?.v
    icon = <Flame size={15} style={{ color: heatColour(f.score, f.class) }} />
    title = f.site ? `Heat near ${f.site}` : fireWord(f.class)
    sub = `${Math.round(f.mw)} MW · ${shortDate(f.date)}${f.time ? ' ' + f.time.slice(11, 16) + ' UTC' : ''}${f.night ? ', night' : ''} · NASA VIIRS`
    const link =
      'inline-flex items-center gap-1 rounded-r1 border border-line px-2 py-1 text-2xs text-fg2 hover:bg-s2 hover:text-fg'
    body = (
      <>
        <p className={`${row} line-clamp-3`}>{f.why || fireWord(f.class)}</p>
        <div className="mt-2 text-2xs text-fg3">
          {f.images
            ? `Sentinel-2 close-up${v === 'scar' ? ': burn scar seen' : v === 'none' ? ': no burn scar seen' : ''}, and that day's VIIRS pass`
            : "That day's satellite pass"}
        </div>
        <div className="mt-1 grid grid-cols-4 gap-2">
          {imgs.map(i => (
            <SatThumb
              key={i.key}
              i={i}
              on={shown?.key === i.key}
              onShow={() => (shown?.key === i.key ? onEnlarge(i) : onShow(i.key))}
              ring={i.key === 'viirs' ? 6 : 12}
            />
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <a className={link} href={copernicusUrl(f.ll, f.date)} target="_blank" rel="noreferrer">
            Sentinel-2 <ExternalLink size={11} />
          </a>
          <a className={link} href={copernicusUrl(f.ll, f.date, '6-SWIR')} target="_blank" rel="noreferrer">
            Infrared <ExternalLink size={11} />
          </a>
          <a className={link} href={worldviewUrl(f.ll, f.date)} target="_blank" rel="noreferrer">
            NASA Worldview <ExternalLink size={11} />
          </a>
        </div>
        <p className="mt-1 text-2xs leading-snug text-fg3">
          Tap a picture to lay it on the map, again to enlarge. {f.images ? 'Close-ups 2.5 km across; ' : ''}VIIRS 26 km
          across, NASA GIBS.{f.images ? ' Contains modified Copernicus Sentinel data.' : ''}
        </p>
      </>
    )
    if (f.theatre) action = [`Open ${name(f.theatre)}`, { v: 'theatre', id: f.theatre, tab: 'ground' }]
  } else if (p.kind === 'air') {
    const a = p.x,
      model = (a.d || '').replace(/\s*\(.*\)$/, ''),
      role = ROLE[a.class] || ROLE.other
    icon = <Plane size={15} className="text-cool" />
    title = a.call || a.hex || 'Military aircraft'
    sub = [model || a.t, a.o || a.ct].filter(Boolean).join(' · ')
    const alt = typeof a.alt === 'number' ? fmtAlt(a.alt, units) : ''
    const facts: [string, string][] = (
      [
        ['Role', role[0]],
        ['Type', [model, a.t && `(${a.t})`].filter(Boolean).join(' ')],
        ['Operator', a.o || ''],
        ['Registered in', a.ct || ''],
        ['Tail number', a.r || ''],
        [
          'Flying',
          [alt, a.gs != null && fmtSpeed(a.gs, units), a.trk != null && `track ${Math.round(a.trk)}°`]
            .filter(Boolean)
            .join(', '),
        ],
        ['Squawk', a.sq ? a.sq + (emergency(a) ? ' (emergency)' : '') : ''],
      ] as [string, string][]
    ).filter(f => f[1])
    const link =
      'inline-flex items-center gap-1 rounded-r1 border border-line px-2 py-1 text-2xs text-fg2 hover:bg-s2 hover:text-fg'
    body = (
      <>
        <p className={row}>{role[1]}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-2xs leading-snug">
          {facts.map(([k, v]) => (
            <Fragment key={k}>
              <dt className="text-fg3">{k}</dt>
              <dd className="min-w-0 text-fg2">{v}</dd>
            </Fragment>
          ))}
        </dl>
        {a.rt && <p className="mt-1 text-2xs leading-snug text-fg3">{a.rt[0].toUpperCase() + a.rt.slice(1)}.</p>}
        {a.hex && (
          <div className="mt-2 flex flex-wrap gap-2">
            <a className={link} href={`https://globe.adsb.lol/?icao=${a.hex}`} target="_blank" rel="noreferrer">
              Track on adsb.lol <ExternalLink size={11} />
            </a>
          </div>
        )}
      </>
    )
    if (a.th && name(a.th)) action = [`Open ${name(a.th)}`, { v: 'theatre', id: a.th, tab: 'ground' }]
  } else if (p.kind === 'ship') {
    const x = p.x
    icon = <Ship size={15} className="text-cool" />
    title = x.name
    sub = [x.k, x.flag, x.loc].filter(Boolean).join(' · ')
    body = <p className={row}>{x.note || x.tx || (x.dest ? `Bound for ${x.dest}` : '')}</p>
    if (x.th && name(x.th)) action = [`Open ${name(x.th)}`, { v: 'theatre', id: x.th, tab: 'ground' }]
  } else if (p.kind === 'airport') {
    const a = p.x,
      low = airportState(a) === 2
    icon = (
      <PlaneLanding size={15} style={{ color: low ? 'var(--z3)' : airportState(a) ? 'var(--z2)' : 'var(--fg3)' }} />
    )
    title = a.name
    sub = `${a.icao} · airline flights, ${shortDate(a.date)} · adsb.lol archive`
    const week = [
      a.divertedAway && `${a.divertedAway} diverted away`,
      a.divertedIn && `${a.divertedIn} diverted in`,
      a.turnbacks && `${a.turnbacks} turned back`,
      a.holds && `${a.holds} held before landing`,
      a.bizjets && `${a.bizjets} business-jet departures${a.bizjetsOut ? `, ${a.bizjetsOut} abroad` : ''}`,
    ].filter(Boolean)
    body = (
      <>
        <p className={row}>
          <span className="num font-medium" style={{ color: low ? 'var(--z3-text)' : undefined }}>
            {a.departures}
          </span>{' '}
          departures, against a usual {Math.round(a.usual)} a day over the four weeks before.
        </p>
        <p className={row}>Last 7 days: {week.length ? week.join(', ') : 'no diversions, turnbacks or holds'}.</p>
        <p className="mt-1 text-2xs leading-snug text-fg3">
          Not tested yet: shown on the map and in the tripwires, kept out of the score until a test on past events
          passes.
        </p>
      </>
    )
    if (a.theatre && name(a.theatre))
      action = [`Open ${name(a.theatre)}`, { v: 'theatre', id: a.theatre, tab: 'ground' }]
  } else if (p.kind === 'divert') {
    const d = p.x,
      tb = d.kind === 'turnback'
    icon = <Plane size={15} style={{ color: 'var(--z2)' }} />
    title = tb ? `${d.call} turned back` : `${d.call} diverted to ${d.landed}`
    sub = [d.type, `${shortDate(d.date)} ${utcTime(d.time)}`].filter(Boolean).join(' · ')
    body = (
      <p className={row}>
        {tb
          ? `Took off from ${d.from} and landed back there.`
          : `Flying ${d.from} to ${d.planned}, it came down towards ${d.planned} and landed at ${d.landed} instead.`}{' '}
        Airline flights seen in the adsb.lol archive, a day behind.
      </p>
    )
    if (d.theatre && name(d.theatre))
      action = [`Open ${name(d.theatre)}`, { v: 'theatre', id: d.theatre, tab: 'ground' }]
  } else if (p.kind === 'dark') {
    const c = p.x
    icon = <Radar size={15} className="text-fg2" />
    title = `${c.count} ${c.count === 1 ? 'ship' : 'ships'} with no AIS`
    sub = `Sentinel-1 radar, ${shortDate(c.date)} · Global Fishing Watch`
    body = (
      <p className={row}>
        Radar saw {c.count === 1 ? 'a vessel' : 'vessels'} in this 10 km square that sent no AIS signal: a ship hiding
        where it goes, or one too small to carry AIS. The latest pass, about five days behind.
      </p>
    )
    if (c.theatre && name(c.theatre))
      action = [`Open ${name(c.theatre)}`, { v: 'theatre', id: c.theatre, tab: 'ground' }]
  } else if (p.kind === 'loiter') {
    const x = p.x
    icon = <Anchor size={15} className="text-fg2" />
    title = x.name || 'A carrier vessel loitering'
    sub = [x.type.replace(/_/g, ' '), x.flag, `from ${shortDate(x.start.slice(0, 10))}`].filter(Boolean).join(' · ')
    body = (
      <p className={row}>
        Slowed or drifted at sea for {x.hours} {x.hours === 1 ? 'hour' : 'hours'}: how ship-to-ship transfers, and
        waiting out a threat, look on AIS. Global Fishing Watch, about five days behind.
      </p>
    )
    if (x.theatre && name(x.theatre))
      action = [`Open ${name(x.theatre)}`, { v: 'theatre', id: x.theatre, tab: 'ground' }]
  } else if (p.kind === 'news') {
    const x = p.x
    icon = <Newspaper size={15} className="text-happened" />
    title = (x.t || 'Reported incident').replace(/ - [^-]*$/, '')
    sub = [x.loc, x.d && shortDate(x.d.slice(0, 10))].filter(Boolean).join(' · ')
    body = (
      <>
        {(() => {
          const g = (live ? gradeAll(live.incidents).get(x) : null) || 'single'
          return (
            <p className={`${row} flex items-start gap-2`}>
              <span className={gradeClass(g)}>{GRADE_WORD[g]}</span>
              <span>{GRADE_SAYS[g]}</span>
            </p>
          )
        })()}
        <p className={row}>
          Reported{x.src ? ` by ${x.src.replace(/^https?:\/\//, '').replace(/\/$/, '')}` : ' in the news'}. Not checked
          by WarWatch.
        </p>
        {x.u && (
          <a
            className="mt-2 inline-flex items-center gap-1 rounded-r1 border border-line px-2 py-1 text-2xs text-fg2 hover:bg-s2 hover:text-fg"
            href={x.u}
            target="_blank"
            rel="noreferrer"
          >
            Read the report <ExternalLink size={11} />
          </a>
        )}
      </>
    )
    if (x.th && name(x.th)) action = [`Open ${name(x.th)}`, { v: 'theatre', id: x.th, tab: 'ground' }]
  } else {
    const w = p.x
    icon = <TriangleAlert size={15} className="text-happened" />
    title = `Navigational warning ${w.id}`
    sub = w.issued ? `Issued ${w.issued}` : 'NGA'
    body = <p className={`${row} line-clamp-5`}>{w.text}</p>
    if (w.theatre && name(w.theatre))
      action = [`Open ${name(w.theatre)}`, { v: 'theatre', id: w.theatre, tab: 'ground' }]
  }
  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={title}
      className="scroll-thin absolute z-raised w-[360px] overflow-y-auto rounded-r3 border border-line2 bg-[color-mix(in_oklab,var(--s1)_95%,transparent)] p-3 shadow-[var(--shadow)] backdrop-blur-[14px]"
      style={style}
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{title}</div>
          <div className="truncate text-2xs text-fg3">{sub}</div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="-mr-1 -mt-1 grid h-7 w-7 place-items-center rounded-r1 text-fg3 hover:bg-s2 hover:text-fg"
        >
          <X size={14} />
        </button>
      </div>
      {body}
      {action && (
        <button
          onClick={() => onPick(action![1])}
          className="mt-2 rounded-r2 bg-sel px-3 py-1 text-xs font-medium text-selink"
        >
          {action[0]}
        </button>
      )}
    </div>
  )
}

/* a picture in a card: the one on the map is ringed; tapping it again opens it full size */
function SatThumb({ i, on, onShow, ring }: { i: SatImage; on: boolean; onShow: () => void; ring: number }) {
  const [bad, setBad] = useState(false)
  return (
    <button
      onClick={onShow}
      title={on ? `${i.caption}. Tap again to enlarge` : i.caption}
      aria-pressed={on}
      className={`group relative overflow-hidden rounded-r3 border text-left ${on ? 'border-sel ring-1 ring-sel' : 'border-line hover:border-line2'}`}
    >
      <span className="relative block aspect-square bg-raised">
        {bad ? (
          <span className="grid h-full place-items-center px-1 text-center text-2xs text-fg3">No image</span>
        ) : (
          <img
            src={i.url}
            alt={i.caption}
            loading="lazy"
            onError={() => setBad(true)}
            className="h-full w-full object-cover"
          />
        )}
        {!bad && (
          <span
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 shadow-[0_0_0_1px_rgba(0,0,0,.35)]"
            style={{ width: `${ring * 2}%`, height: `${ring * 2}%` }}
          />
        )}
        {on && <Maximize2 size={11} className="absolute right-1 top-1 text-white drop-shadow" />}
      </span>
      <span className="block truncate px-1 py-0.5 text-2xs text-fg2">{i.label}</span>
    </button>
  )
}

function Lightbox({ img, onClose }: { img: SatImage; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  }, [onClose])
  return (
    <div
      role="dialog"
      aria-label={img.caption}
      onClick={onClose}
      className="fixed inset-0 z-overlay grid place-items-center bg-black/75 p-4 backdrop-blur-[2px]"
    >
      <figure onClick={e => e.stopPropagation()} className="relative max-h-full max-w-[min(92vw,900px)]">
        <img src={img.url} alt={img.caption} className="max-h-[80vh] w-auto rounded-r3" />
        <figcaption className="mt-2 text-center text-xs text-white/85">{img.caption}</figcaption>
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-white text-black shadow"
        >
          <X size={15} />
        </button>
      </figure>
    </div>
  )
}
