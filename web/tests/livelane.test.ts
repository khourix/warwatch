// Unit tests for the live lane in the app: how messages join, what a feed that is down says, and that nothing of it stands for the data.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ago,
  feedsSay,
  glance,
  laneMarks,
  laneOn,
  mapNow,
  marksIn,
  sounding,
  split,
  steady,
  storm,
  take,
  withLane,
  type FeedState,
  type Item,
  type Lane,
  type Parts,
} from '../src/data/livelane.ts'
import { hash } from '../../live/src/util.ts'
import { hashOf } from '../src/data/livelane.ts'
import type { LiveMap } from '../src/data/data.ts'

const NOW = Date.parse('2026-12-24T15:00:00Z')
const at = (min: number) => new Date(NOW - min * 60_000).toISOString()
const feed = (id: string, status: FeedState['status'], ok?: string): FeedState => ({
  id,
  label: id,
  src: id,
  url: 'https://a.example/',
  every: 60,
  status,
  ok,
})
const item = (id: string, min: number, more: Partial<Item> = {}): Item => ({
  id,
  feed: 'news',
  kind: 'headline',
  t: at(min),
  title: id,
  src: 'A paper',
  ...more,
})
const live = (parts: Parts = {}, feeds: FeedState[] = [], items: Item[] = []) => ({
  v: 1 as const,
  generated: at(0),
  feeds,
  items,
  parts,
})
const lane = (parts: Parts, feeds: FeedState[] = [], lost = false): Lane => ({
  live: live(parts, feeds),
  heard: NOW,
  lost,
})
const siren = {
  id: 's1',
  t: at(1),
  threat: 'Rocket and missile fire',
  places: [{ n: 'Hanita' }, { n: 'Eilat' }],
  ll: [35.1, 33] as [number, number],
}

test('without an address at build time the lane is off', () => {
  assert.equal(laneOn, false)
})

test('messages join into one state', () => {
  assert.equal(take(null, { m: 'beat', generated: at(0) }), null, 'a change to nothing is nothing')
  const a = take(null, { m: 'all', ...live({ sirens: [siren] }, [feed('sirens', 'live')], [item('a', 5)]) })!
  const beat = take(a, { m: 'beat', generated: at(0) })!
  assert.equal(beat.parts, a.parts, 'a beat draws nothing again')
  const b = take(a, {
    m: 'patch',
    generated: at(0),
    feeds: [feed('sirens', 'down')],
    items: [item('b', 2), item('a', 5, { end: at(1) })],
    parts: { sirens: null, kp: { t: at(0), kp: 5 } },
  })!
  assert.deepEqual(Object.keys(b.parts), ['kp'], 'a part that is no longer known goes')
  assert.deepEqual(Object.keys(a.parts), ['sirens'], 'and the state before stays as it was')
  assert.deepEqual(
    b.items.map(i => [i.id, !!i.end]),
    [
      ['b', false],
      ['a', true],
    ],
    'the newest first, and an item that changed takes its own place',
  )
  assert.equal(b.feeds[0]!.status, 'down')
})

test('the map is drawn again only when something on it changed', () => {
  const a = lane({ sirens: [siren] }, [feed('sirens', 'live', at(1)), feed('mil', 'live', at(2))])
  const later = { ...a, heard: NOW + 15_000, live: { ...a.live, generated: at(-1), items: [item('x', 0)] } }
  assert.equal(steady(a, later), a, 'a beat, or a headline')
  const read = { ...a, live: { ...a.live, feeds: [feed('sirens', 'live', at(0)), feed('mil', 'live', at(2))] } }
  assert.equal(steady(a, read), a, 'a feed read again')
  const down = { ...a, live: { ...a.live, feeds: [feed('sirens', 'down', at(1)), feed('mil', 'live', at(2))] } }
  for (const next of [down, { ...a, lost: true }, { ...a, live: { ...a.live, parts: {} } }, null])
    assert.equal(steady(a, next), next)
  assert.equal(steady(null, a), a)
})

test('down is never quiet', () => {
  const g = (status: FeedState['status'], ok?: string, parts: Parts = {}) =>
    glance(live(parts, [feed('sirens', status, ok)]), NOW).map(x => [x.says, x.hot])
  assert.deepEqual(g('live', at(0)), [['none sounding', false]])
  assert.deepEqual(g('down', at(12)), [['not read for 12 min', false]])
  assert.deepEqual(g('down'), [['not read yet', false]])
  assert.deepEqual(g('off'), [], 'a feed that is switched off has no row')
  assert.deepEqual(g('live', at(0), { sirens: [siren] }), [['2 places, last 10 min', true]])
  assert.equal(laneMarks(live({}, [feed('sirens', 'down'), feed('raids', 'down')])).says.sirens, 'Not being read now')
})

test('a solar storm is named while it lasts', () => {
  const said = (p: Parts) => storm(live(p))
  assert.equal(said({ kp: { t: at(0), kp: 6 } }), 'A solar storm is under way. It alone can make GPS poor.')
  assert.equal(said({ kp: { t: at(0), kp: 4 } }), undefined)
  assert.equal(said({}), undefined)
})

test('a closed Today says only what sounds now', () => {
  const on = [feed('sirens', 'live', at(0))]
  assert.equal(sounding(lane({ sirens: [siren] }, on), NOW), 'Sirens in Israel: 2 places, last 10 min')
  assert.equal(sounding(lane({}, on), NOW), undefined)
  assert.equal(sounding(lane({ sirens: [siren] }, on, true), NOW), undefined, 'not when the line is lost')
  assert.equal(sounding(null, NOW), undefined)
})

test('the map keeps what the build gave where the lane has nothing, and the lane never stays once it is lost', () => {
  const map = {
    aircraft: [{ hex: 'old', call: 'OLD', ll: [1, 1] }],
    squawks: [{ hex: 'sq', call: 'SQ', ll: [2, 2] }],
    ships: [{ name: 'USS One', ll: [3, 3], spd: 4, d: 'DDG-1' }],
    fires: [],
  } as unknown as LiveMap
  assert.equal(withLane(map, {}), map)
  const mil = [
    { ll: [5, 5], call: 'NEW', class: 'Tanker', hex: 'new', emergency: false },
    { ll: [6, 6], call: 'SOS', class: 'Other', hex: 'sos', emergency: true },
  ] as Parts['mil']
  const ships = [{ name: 'USS ONE', ll: [4, 4], k: 'navy', g: 'US', t: at(3), mmsi: '1' }] as Parts['ships']
  const out = withLane(map, { mil, ships })
  assert.deepEqual(
    [out.aircraft.map(a => a.call), out.squawks.map(a => a.call)],
    [['NEW'], ['SOS', 'SQ']],
    'aircraft from the lane, and an emergency the build knew of stays',
  )
  assert.deepEqual(
    [out.ships.length, out.ships[0]!.ll, out.ships[0]!.name, out.ships[0]!.spd],
    [1, [4, 4], 'USS One', 4],
  )
  assert.deepEqual(map.ships[0]!.ll, [3, 3], "the build's own data is not touched")
  const l = lane({ mil })
  assert.equal(mapNow(map, l), mapNow(map, l), 'the same object while nothing changed')
  assert.equal(mapNow(map, { ...l, lost: true }), map)
  assert.equal(marksIn({ ...l, lost: true }), undefined)
  assert.equal(mapNow(undefined, l), undefined)
})

test('marks say what they are and where they come from', () => {
  const m = laneMarks(
    live(
      {
        sirens: [siren, { ...siren, id: 'nowhere', ll: undefined }],
        raids: [
          {
            id: 'r1',
            n: 'Kharkiv Oblast',
            ll: [36, 50],
            whole: false,
            places: ['Izium district'],
            kind: 'Air raid',
            since: at(9),
            standing: false,
          },
          {
            id: 'r2',
            n: 'Luhansk Oblast',
            ll: [39, 49],
            whole: true,
            places: [],
            kind: 'Air raid',
            since: at(60 * 24 * 900),
            standing: true,
          },
        ],
      },
      [feed('sirens', 'live', at(0)), feed('raids', 'live', at(0))],
    ),
    NOW,
  )
  assert.deepEqual(
    m.siren.map(s => [s.id, s.now]),
    [
      ['s1', true],
      ['r1', true],
      ['r2', false],
    ],
    'one with no place is not put anywhere, and one that stands for years is not new',
  )
  assert.equal(m.siren[2]!.line, 'Standing for 900 days')
  assert.equal(m.says.sirens, 'Sounding in 2 places in Israel, 1 new alert in Ukraine')
  assert.ok(m.siren.every(s => s.src && s.note?.includes('official alert app')))
})

test('events and headlines apart, of one theatre when it is named', () => {
  const all = [
    item('h', 1, { th: 'iran' }),
    item('q', 2, { kind: 'quake', th: 'iran' }),
    item('r', 3, { kind: 'report', th: 'sudan' }),
  ]
  const ids = (x: Item[]) => x.map(i => i.id).join()
  assert.deepEqual(Object.values(split(all)).map(ids), ['q', 'h,r'])
  assert.deepEqual(Object.values(split(all, 'iran')).map(ids), ['q', 'h'])
})

test('words for time and for how many feeds are read', () => {
  assert.deepEqual(
    [0.5, 1, 59, 60, 47 * 60, 48 * 60, -3].map(m => ago(at(m), NOW)),
    ['just now', '1 min', '59 min', '1 h', '47 h', '2 d', 'just now'],
  )
  const f = feedsSay([feed('a', 'live'), feed('b', 'late'), feed('c', 'off'), feed('d', 'down')])
  assert.deepEqual([f.live, f.of, f.not.map(x => x.id)], [1, 3, ['b', 'd']])
})

test("the app and the collector name a place's mark the same way", () => {
  for (const s of ['', 'Hanita', 'אילת', '35.1,33,2026-12-24T15:00:00Z']) assert.equal(hashOf(s), hash(s))
})
