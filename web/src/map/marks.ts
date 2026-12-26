/* The marks on the map: their shapes, the layers that draw them and their colours. Every mark follows one grammar, told in the Layers
   panel (layerpanel.tsx): a ship attacked is an ivory ring, a site a diamond (filled when it looks different), an aircraft an arrow
   and a warship a hull (cool slate), heat a small square, an official alert a triangle. */
import type * as maplibregl from 'maplibre-gl'
import { HEAT } from '../data/data'

/* a colour of the theme. A hex colour always comes back with six digits: the build shortens #ffffff to #fff */
export const css = (n: string) =>
  getComputedStyle(document.documentElement)
    .getPropertyValue(n)
    .trim()
    .replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3')
const EMPTY = { type: 'FeatureCollection' as const, features: [] }

/* thin diagonals on a tile that repeats seamlessly, in one colour (a pattern cannot be an SDF icon, so a theme change draws it again):
   'hatch' where Kestrel sees little, 'war' where war is under way */
export function addHatch(m: maplibregl.Map, name: 'hatch' | 'war', color: string) {
  const war = name === 'war',
    s = war ? 14 : 12, // 7 and 6 px apart at pixel ratio 2 (KESTREL_SPEC.md 9)
    cv = document.createElement('canvas')
  cv.width = cv.height = s
  const c = cv.getContext('2d')!
  c.strokeStyle = color
  c.globalAlpha = war ? 0.24 : 0.35
  c.lineWidth = 1.5
  c.beginPath()
  for (const o of [-s, 0, s]) {
    /* the two lean opposite ways, so a country with both still shows both */
    c.moveTo(o, war ? 0 : s)
    c.lineTo(o + s, war ? s : 0)
  }
  c.stroke()
  const img = c.getImageData(0, 0, s, s)
  if (m.hasImage(name)) m.updateImage(name, img)
  else m.addImage(name, img, { pixelRatio: 2 })
}

/* Shapes drawn once on a canvas and registered as SDF icons, so one image takes any colour (and the theme can recolour it). */
export function addIcons(m: maplibregl.Map) {
  const make = (name: string, draw: (c: CanvasRenderingContext2D, s: number) => void) => {
    const s = 32,
      cv = document.createElement('canvas')
    cv.width = cv.height = s
    const c = cv.getContext('2d')!
    c.fillStyle = '#fff'
    c.strokeStyle = '#fff'
    draw(c, s)
    m.addImage(name, c.getImageData(0, 0, s, s), { sdf: true, pixelRatio: 2 })
  }
  const path = (c: CanvasRenderingContext2D, ...at: [number, number][]) => {
    c.beginPath()
    at.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
  }
  const diamond = (c: CanvasRenderingContext2D, s: number) =>
    path(c, [s / 2, 5], [s - 5, s / 2], [s / 2, s - 5], [5, s / 2])
  make('diamond', (c, s) => {
    c.lineWidth = 3.5
    diamond(c, s)
    c.stroke()
  })
  make('diamond-fill', (c, s) => {
    diamond(c, s)
    c.fill()
  })
  make('arrow', (c, s) => {
    path(c, [s / 2, 4], [s - 8, s - 5], [s / 2, s - 11], [8, s - 5])
    c.fill()
  })
  /* a warship from the side: a hull with a bridge on it */
  make('hull', (c, s) => {
    path(c, [3, 15], [s - 3, 15], [s - 8, 24], [8, 24])
    c.fill()
    c.fillRect(12, 8, 7, 7)
  })
  make('bar', (c, s) => {
    c.beginPath()
    c.roundRect(5, s / 2 - 4, s - 10, 8, [2, 4, 4, 2])
    c.fill()
  })
  make('square', (c, s) => c.fillRect(9, 9, s - 18, s - 18))
  make('box', (c, s) => {
    c.lineWidth = 3
    c.strokeRect(9, 9, s - 18, s - 18)
  })
  make('dot', (c, s) => {
    c.beginPath()
    c.arc(s / 2, s / 2, 7, 0, 7)
    c.fill()
  })
  make('triangle', (c, s) => {
    c.lineWidth = 3
    path(c, [s / 2, 5], [s - 5, s - 6], [5, s - 6])
    c.stroke()
  })
  make('cross', (c, s) => {
    c.lineWidth = 3.5
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(9, 9)
    c.lineTo(s - 9, s - 9)
    c.moveTo(s - 9, 9)
    c.lineTo(9, s - 9)
    c.stroke()
  })
  /* a sea warning: a circle in dashes, as charts draw an area to avoid */
  make('avoid', (c, s) => {
    c.lineWidth = 3
    c.setLineDash([6, 4.2])
    c.beginPath()
    c.arc(s / 2, s / 2, 11.35, 0, 7)
    c.stroke()
  })
  /* a diversion: an arrow bent off its line; a turnback: the same bent all the way round */
  make('divert', (c, s) => {
    c.lineWidth = 3.5
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(6, s - 6)
    c.lineTo(s / 2, s / 2)
    c.lineTo(s - 9, 9)
    c.stroke()
    path(c, [s - 5, 5], [s - 16, 7], [s - 7, 16])
    c.fill()
  })
  make('turnback', (c, s) => {
    c.lineWidth = 3.5
    c.lineCap = 'round'
    c.beginPath()
    c.arc(s / 2, s / 2, s / 2 - 8, Math.PI * 0.15, Math.PI * 1.75)
    c.stroke()
    path(c, [s - 4, s / 2 - 6], [s - 14, s / 2 - 9], [s - 9, s / 2 + 2])
    c.fill()
  })
  m.setMissingStyleImageResolver(async id => {
    if (NUMBER.test(id) && !m.hasImage(id)) m.addImage(id, numberImage(id), { pixelRatio: 2 })
  })
}
/* the number in a ring that stands for several marks. The map has no font of its own, so each number is drawn in the app's when it is
   first asked for, and again when the theme changes: 'n12' in the ink of the ship reports, 'q12' in the ink of the quiet sites. */
const NUMBER = /^([nq])(\d+)$/
function numberImage(id: string) {
  const [, kind, n] = NUMBER.exec(id)!,
    s = 44,
    cv = document.createElement('canvas')
  cv.width = cv.height = s
  const c = cv.getContext('2d')!
  c.font = `500 ${n.length > 2 ? 20 : 23}px ${css('--font-sans')}`
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = css(kind === 'n' ? '--happened' : '--fg2')
  c.fillText(n, s / 2, s / 2 + 1)
  return c.getImageData(0, 0, s, s)
}

/* a ring that stands for several ship reports, in px: larger with more of them */
export const ringOf = (n: number) => 7 + Math.min(9, Math.sqrt(n) * 2)
export const RING = 4.8 // px, one ship report
/* px between two ship reports under which they become one ring with a number */
const TOUCH = 24

/* marks grow a little as the camera closes in, and shrink with the small globe at the top of the phone's page */
const SMALL = 0.55
const zoomed = (r: any): any => ['interpolate', ['linear'], ['zoom'], -1, ['*', r, SMALL], 1, r, 6, ['*', r, 1.55]]
export const steady = (r: any): any => ['interpolate', ['linear'], ['zoom'], -1, ['*', r, SMALL], 1, r]
const many: any = ['has', 'point_count']
const one: any = ['!', many]
export function addLiveLayers(m: maplibregl.Map) {
  for (const id of [
    'fires',
    'bases',
    'ships',
    'ship-trails',
    'warnings',
    'airports',
    'diversions',
    'dark',
    'loitering',
    'alerts',
    'sirens',
    'hot',
    'fighting',
  ])
    m.addSource(id, { type: 'geojson', data: EMPTY })
  m.addSource('aircraft', { type: 'geojson', data: EMPTY, cluster: true, clusterMaxZoom: 4, clusterRadius: 6 })
  // radar cells of ships sending no AIS sit under everything: a faint field of dots that thickens where many went dark
  m.addLayer({
    id: 'dark',
    type: 'symbol',
    source: 'dark',
    layout: {
      'icon-image': 'dot',
      'icon-size': ['interpolate', ['linear'], ['get', 'n'], 1, 0.4, 10, 0.85],
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  // theatre airports: quiet ones from zoom 4.5, ones with fewer departures than usual or diversions this week from the world view
  m.addLayer({
    id: 'airports',
    type: 'symbol',
    source: 'airports',
    filter: ['any', ['>', ['get', 'st'], 0], ['>=', ['zoom'], 4.5]],
    layout: {
      'icon-image': ['case', ['==', ['get', 'st'], 2], 'square', 'box'],
      'icon-size': 0.95,
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  m.addLayer({
    id: 'fires',
    type: 'symbol',
    source: 'fires',
    layout: {
      'icon-image': 'square',
      'icon-size': zoomed([
        'case',
        ['>=', ['get', 's'], HEAT.strong],
        ['interpolate', ['linear'], ['sqrt', ['get', 'mw']], 1, 0.5, 10, 0.75, 30, 1],
        0.36,
      ]),
      'icon-allow-overlap': true,
      'symbol-sort-key': ['get', 's'],
    },
    paint: {},
  })
  /* official alerts (December 2026): every country's, above the heat and under the other marks */
  m.addLayer({
    id: 'alerts',
    type: 'symbol',
    source: 'alerts',
    layout: {
      'icon-image': 'triangle',
      'icon-size': zoomed(0.8),
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'o'],
    },
    paint: {},
  })
  m.addLayer({
    id: 'warnings',
    type: 'symbol',
    source: 'warnings',
    layout: { 'icon-image': 'avoid', 'icon-size': 1, 'icon-allow-overlap': true },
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
    layout: {
      'icon-image': 'hull',
      'icon-size': ['case', ['==', ['get', 'big'], 1], 0.9, 0.72],
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  // diversions sit just up and right of the airport they landed at, so the airport's mark stays visible and clickable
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
  m.addLayer({ id: 'aircraft-cluster', type: 'circle', source: 'aircraft', filter: many, paint: {} })
  m.addLayer({
    id: 'aircraft',
    type: 'symbol',
    source: 'aircraft',
    filter: one,
    layout: {
      'icon-image': 'arrow',
      'icon-size': ['case', ['==', ['get', 'key'], 1], 0.72, 0.58],
      'icon-rotate': ['get', 'trk'],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  // a site that looks different carries a soft halo under its diamond
  m.addLayer({ id: 'bases-halo', type: 'circle', source: 'bases', filter: ['==', ['get', 'hi'], 1], paint: {} })
  // the other 150 from zoom 3.5, hollow, and where they overlap a ring with a count (audit V6), so the globe is not a field of diamonds
  m.addSource('bases-q', { type: 'geojson', data: EMPTY, cluster: true, clusterMaxZoom: 6, clusterRadius: 18 })
  m.addLayer({ id: 'bases-q-cluster', type: 'circle', source: 'bases-q', minzoom: 3.5, filter: many, paint: {} })
  m.addLayer({
    id: 'bases-q',
    type: 'symbol',
    source: 'bases-q',
    minzoom: 3.5,
    filter: one,
    layout: { 'icon-image': 'diamond', 'icon-size': 0.8, 'icon-allow-overlap': true },
    paint: {},
  })
  const counted = (id: string, source: string, kind: 'n' | 'q', minzoom: number) =>
    m.addLayer({
      id,
      type: 'symbol',
      source,
      minzoom,
      filter: many,
      layout: {
        'icon-image': ['concat', kind, ['to-string', ['get', 'point_count']]],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: {},
    })
  counted('bases-q-num', 'bases-q', 'q', 3.5)
  // changed bases show from the world view, filled, over everything
  m.addLayer({
    id: 'bases',
    type: 'symbol',
    source: 'bases',
    layout: {
      'icon-image': ['case', ['==', ['get', 'hi'], 1], 'diamond-fill', 'diamond'],
      'icon-size': steady(1),
      'icon-allow-overlap': true,
    },
    paint: {},
  })
  /* the UK Navy's reports on ships: rings that would touch are one ring with a number. on: the newest of them is under two days old */
  m.addSource('incidents', {
    type: 'geojson',
    data: EMPTY,
    cluster: true,
    clusterMaxZoom: 12,
    clusterRadius: TOUCH,
    clusterProperties: { on: ['max', ['get', 'on']] },
  })
  m.addLayer({ id: 'incidents-n', type: 'circle', source: 'incidents', filter: many, paint: {} })
  counted('incidents-num', 'incidents', 'n', 0)
  m.addLayer({
    id: 'incidents',
    type: 'circle',
    source: 'incidents',
    filter: one,
    layout: { 'circle-sort-key': ['-', ['get', 'age']] },
    paint: {},
  })
  /* the live lane's marks (data/livelane.ts). Sirens lie over everything: a red point while they sound, an orange one for a new alert in
     Ukraine, a hollow one where an alert has stood for days */
  for (const [id, icon, size] of [
    ['hot', 'box', 0.7],
    ['fighting', 'cross', 0.62],
  ] as const)
    m.addLayer({
      id,
      type: 'symbol',
      source: id,
      layout: { 'icon-image': icon, 'icon-size': zoomed(size), 'icon-allow-overlap': true },
      paint: {},
    })
  m.addLayer({ id: 'sirens-glow', type: 'circle', source: 'sirens', filter: ['==', ['get', 'now'], 1], paint: {} })
  m.addLayer({ id: 'sirens', type: 'circle', source: 'sirens', paint: {} })
  paintLive(m)
}
export function paintLive(m: maplibregl.Map) {
  const z2 = css('--z2'),
    z3 = css('--z3'),
    crit = css('--crit'),
    fg3 = css('--fg3'),
    cool = css('--cool'),
    happened = css('--happened'),
    bg = css('--bg')
  const paint = (layer: string, p: Record<string, any>) => {
    for (const [k, v] of Object.entries(p)) m.setPaintProperty(layer, k as 'icon-color', v)
  }
  // heat: orange only when the fire score is strong, faint when it is faint, grey below (HEAT in data.ts)
  const strong: any = ['>=', ['get', 's'], HEAT.strong],
    faint: any = ['>=', ['get', 's'], HEAT.faint]
  paint('fires', {
    'icon-color': ['case', faint, z3, fg3],
    'icon-opacity': ['case', strong, 0.95, faint, 0.45, 0.35],
  })
  // a changed base: amber or orange, filled, with a rim in the page colour that keeps it off the land; a quiet one: a grey outline
  paint('bases', {
    'icon-color': ['match', ['get', 'st'], ['out', 'in'], z3, 'changed', z2, fg3],
    'icon-halo-color': bg,
    'icon-halo-width': ['case', ['==', ['get', 'hi'], 1], 1.2, 0],
  })
  paint('bases-halo', {
    'circle-radius': zoomed(8),
    'circle-color': ['match', ['get', 'st'], ['out', 'in'], z3, z2],
    'circle-opacity': 0.18,
  })
  paint('bases-q', { 'icon-color': fg3 })
  paint('bases-q-cluster', {
    'circle-color': bg,
    'circle-opacity': 0.85,
    'circle-stroke-color': fg3,
    'circle-stroke-width': 1,
    'circle-radius': 10,
  })
  paint('aircraft', {
    'icon-color': ['case', ['==', ['get', 'em'], 1], crit, cool],
    'icon-opacity': ['case', ['any', ['==', ['get', 'key'], 1], ['==', ['get', 'em'], 1]], 1, 0.7],
  })
  paint('aircraft-cluster', {
    'circle-color': cool,
    'circle-opacity': 0.3,
    'circle-radius': ['interpolate', ['linear'], ['get', 'point_count'], 2, 4, 50, 11],
  })
  paint('ships', { 'icon-color': cool, 'icon-halo-color': bg, 'icon-halo-width': 1 })
  paint('ship-trails', { 'line-color': cool, 'line-opacity': 0.45 })
  /* a report fades with its age, but never so far that it is lost on the sea */
  const age: any = ['interpolate', ['linear'], ['get', 'age'], 0, 1, 17, 0.62]
  paint('incidents', {
    'circle-radius': zoomed(RING),
    'circle-color': ['case', ['==', ['get', 'on'], 1], happened, bg],
    'circle-opacity': ['case', ['==', ['get', 'on'], 1], 0.9, 0.5],
    'circle-stroke-color': happened,
    'circle-stroke-width': 1.8,
    'circle-stroke-opacity': age,
  })
  paint('incidents-n', {
    'circle-radius': ['+', 7, ['min', 9, ['*', 2, ['sqrt', ['get', 'point_count']]]]],
    'circle-color': bg,
    'circle-opacity': 0.86,
    'circle-stroke-color': happened,
    'circle-stroke-width': 1.7,
    'circle-stroke-opacity': ['case', ['==', ['get', 'on'], 1], 1, 0.75],
  })
  const siren: any = ['case', ['==', ['get', 'il'], 1], crit, z3],
    now: any = ['==', ['get', 'now'], 1]
  paint('sirens-glow', { 'circle-radius': zoomed(11), 'circle-color': siren, 'circle-opacity': 0.24 })
  paint('sirens', {
    'circle-radius': zoomed(['case', now, 5, 3.6]),
    'circle-color': ['case', now, siren, bg],
    'circle-opacity': ['case', now, 1, 0.6],
    'circle-stroke-color': ['case', now, bg, z3],
    'circle-stroke-width': 1.4,
  })
  paint('hot', { 'icon-color': z3, 'icon-halo-color': bg, 'icon-halo-width': 1 })
  paint('fighting', { 'icon-color': happened, 'icon-halo-color': bg, 'icon-halo-width': 1 })
  paint('warnings', { 'icon-color': cool })
  paint('alerts', { 'icon-color': cool, 'icon-halo-color': bg, 'icon-halo-width': 1.2 })
  paint('loitering', { 'icon-color': cool })
  paint('diversions', { 'icon-color': z2 })
  paint('dark', { 'icon-color': cool, 'icon-opacity': 0.55 })
  paint('airports', {
    'icon-color': ['match', ['get', 'st'], 2, z3, cool],
    'icon-halo-color': bg,
    'icon-halo-width': 1,
  })
  for (const id of m.listImages()) if (NUMBER.test(id)) m.updateImage(id, numberImage(id))
}
