/* The book run through hours and days in a moment: what goes stale, what is news, what is filed. */
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Raid } from '../src/types.ts'
import { Book, empty } from '../src/book.ts'
import { FEEDS, type Feed } from '../src/feeds.ts'
import { iso } from '../src/util.ts'

const T0 = Date.parse('2026-12-24T12:10:00Z')
const S = 1000,
  MIN = 60 * S,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR
const KEYS = {
  ALERTS_IN_UA_TOKEN: 'x',
  FIRMS_MAP_KEY: 'x',
  ADSBLOL_API_KEY: 'x',
  FAA_CLIENT_ID: 'x',
  FAA_CLIENT_SECRET: 'x',
  AISSTREAM_API_KEY: 'x',
}
const feed = (id: string) => FEEDS.find(f => f.id === id)!
const book = (env = KEYS) => new Book(empty(), env)

test('every feed has a name, a source, a pace and a page to check it on', () => {
  assert.equal(new Set(FEEDS.map(f => f.id)).size, FEEDS.length)
  for (const f of FEEDS) {
    assert.ok(f.label && f.src && f.every >= 15, f.id)
    assert.ok(f.id === 'news' || /^https:\/\//.test(f.url), f.id)
    if (f.subs) assert.equal(new Set(f.subs).size, f.subs.length, f.id)
  }
})
test('a day of reads fits the free plan: rounds, requests and the sources’ own limits', () => {
  const perDay = (f: Feed) => (f.subs ?? ['']).reduce((n, s) => n + 86400 / (f.pace?.[s] ?? f.every), 0)
  assert.ok(perDay(feed('mil')) <= 1000, 'adsb.lol: 1,000 a day with a free key')
  /* a burst never asks for more than one round can hold: Cloudflare allows 50 requests in one go */
  const b = book()
  for (let t = T0; t < T0 + HOUR; t += 15 * S) {
    const due = b.due(t)
    assert.ok(due.length <= 12)
    for (const d of due) b.took(d.f, d.sub, { part: [] }, t)
  }
  for (const f of FEEDS) assert.equal(b.status(f, T0 + HOUR), 'live', `${f.id} keeps its pace`)
})
test('live, late, down: and down takes its part off the map', () => {
  const b = book(),
    f = feed('mil')
  assert.equal(b.status(f, T0), 'down', 'nothing read yet is not quiet')
  assert.equal(b.part('mil', T0), null)
  b.took(f, '', { at: T0, part: [] }, T0)
  assert.deepEqual([b.status(f, T0 + 60 * S), b.part('mil', T0)], ['live', []])
  assert.equal(b.status(f, T0 + 300 * S), 'late')
  assert.equal(b.status(f, T0 + 10 * MIN), 'down')
  assert.equal(b.part('mil', T0 + 10 * MIN), null)
  assert.ok(!('mil' in b.all(T0 + 10 * MIN).parts))
})
test('a feed without its key is off, and is not read', () => {
  const b = book({ ...KEYS, FAA_CLIENT_SECRET: '' })
  assert.equal(b.status(feed('airspace'), T0), 'off')
  b.failed(feed('airspace'), '', 'HTTP 403', T0)
  assert.equal(b.state(feed('airspace'), T0).err, undefined, 'an old error of a feed that is off says nothing')
  assert.ok(!b.due(T0, 999).some(d => d.f.id === 'airspace'))
})
test('a source that answers with old data is late, not live', () => {
  const b = book()
  b.took(feed('heat'), 'middleeast', { at: T0 - 5 * HOUR, part: [] }, T0)
  assert.equal(b.status(feed('heat'), T0), 'down', 'two of its three boxes were never read')
  for (const s of ['ukraine', 'libya']) b.took(feed('heat'), s, { at: T0 - 5 * HOUR, part: [] }, T0)
  assert.equal(b.status(feed('heat'), T0), 'late')
  assert.deepEqual(b.behind(feed('heat'), T0), ['middleeast', 'ukraine', 'libya'])
  b.took(feed('heat'), 'ukraine', { at: T0, part: [] }, T0)
  assert.equal(b.status(feed('heat'), T0), 'live', 'one instrument: nothing burned in Libya, and it is awake')
})
test('news in translation comes hours late, and a look that finds nothing new keeps what is known', () => {
  const b = book(),
    f = feed('events')
  const row = (t: number, n: string) => ({
    ll: [36, 50],
    n,
    root: '19',
    m: 1,
    th: 'ukraine',
    url: `https://x.org/${n}`,
    t: iso(t),
  })
  b.took(f, 'english', { at: T0, part: [row(T0, 'a')] }, T0)
  b.took(f, 'translated', { at: T0 - 2 * HOUR, part: [row(T0 - 2 * HOUR, 'b')] }, T0)
  assert.equal(b.status(f, T0), 'live')
  b.took(f, 'english', { at: T0, part: [row(T0 - 15 * MIN, 'c')] }, T0 + 15 * MIN)
  assert.deepEqual([...b.filesRead('english')], [iso(T0 - 15 * MIN), iso(T0)])
  b.took(f, 'english', { at: T0, part: [] }, T0 + 30 * MIN)
  assert.deepEqual(
    b.all(T0 + 30 * MIN).parts.events!.map(p => p.articles),
    [3],
  )
  b.took(f, 'english', { at: T0 - 2 * HOUR, part: [] }, T0 + 31 * MIN)
  assert.equal(b.status(f, T0 + 31 * MIN), 'late', 'the English file is never that late')
})
test('a feed that is no longer read leaves nothing behind', () => {
  const s = {
    ...empty(),
    marks: { 'gps/x': { fails: 9, next: 0 }, 'mil/': { fails: 0, next: 0 } },
    parts: { 'gps/x': 1, 'sirens/stream': [] },
  }
  const b = new Book(s, KEYS)
  assert.deepEqual([Object.keys(b.s.marks), Object.keys(b.s.parts)], [['mil/'], ['sirens/stream']])
})
test('a failing source is asked less and less, and never sooner than it says', () => {
  const b = book(),
    f = feed('mil'),
    next = () => (b.mark('mil', '').next - T0) / S
  const waits = [1, 2, 3, 4, 5, 6, 7, 8].map(() => (b.failed(f, '', 'HTTP 500', T0), next()))
  assert.deepEqual(waits, [90, 180, 360, 720, 1440, 2880, 3600, 3600])
  b.failed(f, '', 'HTTP 429', T0, 7200)
  assert.equal(next(), 7200)
  assert.match(b.state(f, T0).err!, /429/)
  b.took(f, '', { part: [] }, T0)
  assert.deepEqual([next(), b.state(f, T0).err], [90, undefined])
})

const raid = (id: string, since: number, standing = false): Raid => ({
  id,
  n: id,
  whole: true,
  places: [],
  kind: 'Air raid',
  since: iso(since),
  standing,
})
test('an air raid is told when it begins and closed when it ends, under one name', () => {
  const b = book(),
    f = feed('raids')
  assert.equal(b.took(f, '', { part: [raid('Kyiv', T0)] }, T0).length, 1)
  assert.equal(
    b.took(f, '', { part: [raid('Kyiv', T0 + 5 * MIN)] }, T0 + 6 * MIN).length,
    0,
    'the first district is clear, the next is not',
  )
  const [end] = b.took(f, '', { part: [] }, T0 + 20 * MIN)
  assert.deepEqual([end!.t, end!.end], [iso(T0), iso(T0 + 20 * MIN)])
  assert.equal(b.s.items.length, 1)
})
test('a place that burned on two earlier days is an old fire', () => {
  const b = book()
  const cells = (d: string, ...c: string[]) =>
    b.took(feed('heat'), 'libya', { part: [], cells: new Map([[d, new Set(c)]]) }, Date.parse(d + 'T12:00:00Z'))
  cells('2026-12-21', '1,1', '2,2')
  cells('2026-12-22', '1,1')
  cells('2026-12-23', '2,2', '3,3')
  assert.deepEqual([...b.often()], ['1,1'], 'today does not count')
})
test('one quake from two agencies is told once, and a headline stays with who had it first', () => {
  const b = book()
  const q = (feed: string, id: string, t: number) => ({
    id,
    feed,
    kind: 'quake' as const,
    t: iso(t),
    title: feed,
    src: feed,
    ll: [50, 30] as [number, number],
  })
  assert.equal(b.took(feed('quakes'), '', { items: [q('quakes', 'a', T0)] }, T0).length, 1)
  assert.equal(b.took(feed('emsc'), '', { items: [q('emsc', 'b', T0 + 3 * S)] }, T0).length, 0)
  const h = (src: string) => ({ id: 'hl-1', feed: 'news', kind: 'headline' as const, t: iso(T0), title: src, src })
  b.took(feed('news'), 'bbc', { items: [h('BBC')] }, T0)
  b.took(feed('news'), 'dw', { items: [h('DW')] }, T0)
  assert.deepEqual(
    b.s.items.filter(i => i.feed === 'news').map(i => i.src),
    ['BBC'],
  )
})
test('the log forgets: two days, eighty for each feed', () => {
  const b = book()
  const items = Array.from({ length: 120 }, (_, i) => ({
    id: `n${i}`,
    feed: 'news',
    kind: 'headline' as const,
    t: iso(T0 - i * MIN),
    title: `${i}`,
    src: 'x',
  }))
  b.took(feed('news'), 'bbc', { items: [...items, { ...items[0]!, id: 'old', t: iso(T0 - 3 * DAY) }] }, T0)
  b.tick(T0)
  assert.equal(b.s.items.length, 80)
  assert.equal(b.s.items[0]!.id, 'n0')
  b.tick(T0 + 3 * DAY)
  assert.equal(b.s.items.length, 0)
})
test('the day’s record: means, sums, and how long each feed was live', () => {
  const b = book()
  b.took(feed('mil'), '', { part: [], counts: [{ key: 'mil.iran', v: 2, how: 'mean' }] }, T0)
  b.took(feed('mil'), '', { part: [], counts: [{ key: 'mil.iran', v: 5, how: 'mean' }] }, T0 + MIN)
  b.took(feed('airspace'), '', { counts: [{ key: 'airspace.iran', v: 3, how: 'sum' }] }, T0)
  b.took(feed('airspace'), '', { counts: [{ key: 'airspace.iran', v: 4, how: 'sum' }] }, T0)
  b.tick(T0 + MIN)
  b.tick(T0 + HOUR)
  const t = b.totals('2026-12-24')!
  assert.deepEqual(t.nums['mil.iran'], { mean: 3.5, lo: 2, hi: 5, n: 2 })
  assert.deepEqual(t.nums['airspace.iran'], { sum: 7, n: 2 })
  assert.deepEqual([t.rounds, t.live.mil], [2, 0.5])
  assert.equal(b.totals('2026-12-23'), undefined)
})
test('the book survives being written down and read back', () => {
  const b = book()
  b.took(feed('raids'), '', { part: [raid('Kyiv', T0)] }, T0)
  const again = new Book(JSON.parse(JSON.stringify(b.s)), KEYS)
  assert.deepEqual(again.all(T0), b.all(T0))
  assert.equal(again.took(feed('raids'), '', { part: [raid('Kyiv', T0)] }, T0 + 30 * S).length, 0)
})
