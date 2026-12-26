/* The whole Worker in Cloudflare's own runtime (workerd), on this machine, with stand-ins for every source: no request leaves it.
   node tests/worker.mjs [seconds]. It builds nothing: `npm run test:worker` bundles first. */
import assert from 'node:assert/strict'
import { asked, down, lane, siren, sockets } from './standin.mjs'

const SECONDS = Number(process.argv[2] ?? 50)
const now = () => Date.now()
const mf = lane('https://khourix.github.io')
const get = async (p, init) => mf.dispatchFetch(`http://live.example${p}`, init)
const wait = ms => new Promise(r => setTimeout(r, ms))
try {
  assert.equal((await get('/')).status, 404)
  assert.equal((await get('/live.json', { method: 'POST' })).status, 405)
  assert.equal((await get('/ws', { headers: { Upgrade: 'websocket', Origin: 'https://else.example' } })).status, 403)
  const first = await (await get('/live.json')).json()
  assert.ok(
    first.feeds.every(f => f.status === 'down'),
    'before the first read every feed is down, none is quiet',
  )
  assert.deepEqual(first.parts, {})

  const up = await get('/ws', { headers: { Upgrade: 'websocket', Origin: 'https://khourix.github.io' } })
  assert.equal(up.status, 101)
  const heard = []
  up.webSocket.accept()
  up.webSocket.addEventListener('message', e => heard.push(JSON.parse(e.data)))

  const until = now() + SECONDS * 1000
  while (now() < until && !sockets['ws.tzevaadom.co.il']) await wait(200)
  /* a siren on the stream reaches the app at once, not at the next round */
  await wait(3000)
  const t = siren(['חניתה'])
  const sent = now()
  while (
    !heard.some(m =>
      m.items?.some(
        i => i.kind === 'siren' && i.sev === 3 && i.t.slice(0, 16) === new Date(t * 1000).toISOString().slice(0, 16),
      ),
    ) &&
    now() - sent < 5000
  )
    await wait(20)
  const lag = now() - sent
  assert.ok(lag < 1500, `the siren took ${lag} ms`)
  down.add('api.adsb.lol/v2/mil')
  await wait(Math.max(0, until - now()))
  while (!sockets['stream.aisstream.io'] && now() < until + 30_000) await wait(200)
  await wait(16_000) // the round after it: what the stream said is on the map

  const live = await (await get('/live.json')).json(),
    health = await (await get('/health')).json()
  const all = JSON.stringify(live) + JSON.stringify(health)
  for (const k of ['ua-key', 'firms-key', 'secret', 'ais-key', 'adsb-key', 'nms', 'Bearer'])
    assert.ok(!all.includes(k), `a key leaked: ${k}`)
  assert.equal(heard[0].m, 'all')
  assert.ok(heard.slice(1).every(m => m.m === 'patch' || m.m === 'beat'))
  assert.ok(live.parts.mil.length > 0 && live.parts.sirens.length === 1 && live.parts.raids.length > 0)
  const { said } = sockets['stream.aisstream.io']
  assert.equal(said.length, 1)
  assert.deepEqual(JSON.parse(said[0]).FiltersShipMMSI, ['338000001'])
  assert.deepEqual(
    [live.parts.ships[0].ll, live.parts.ships[0].spd],
    [[56.5, 26.5], 12],
    'a binary message moves the ship',
  )
  assert.deepEqual(
    [asked['ws.tzevaadom.co.il'], asked['stream.aisstream.io'], asked['www.tzevaadom.co.il']],
    [1, 1, 1],
    'a stream stays open',
  )
  const wrong = live.feeds.filter(f => f.err && !['mil'].includes(f.id))
  assert.deepEqual(wrong, [], 'every other feed read without an error')
  /* what the app built from the first message and every patch is what a fresh one gets */
  const mine = { feeds: new Map(), items: new Map(), parts: {} }
  for (const m of heard) {
    for (const f of m.feeds ?? []) mine.feeds.set(f.id, f)
    for (const i of m.items ?? []) mine.items.set(i.id, i)
    for (const [k, v] of Object.entries(m.parts ?? {})) mine.parts[k] = v
  }
  for (const i of live.items) assert.ok(mine.items.has(i.id), `the socket never sent ${i.id}`)
  assert.deepEqual(
    Object.keys(mine.parts)
      .filter(k => mine.parts[k] !== null)
      .sort(),
    Object.keys(live.parts).sort(),
  )
  const status = {}
  for (const f of live.feeds) (status[f.status] ??= []).push(f.id)
  console.log(
    JSON.stringify(
      {
        seconds: SECONDS,
        messages: heard.length,
        sirenMs: lag,
        bytes: JSON.stringify(live).length,
        status,
        asked,
        health: { ...health, feeds: undefined, days: undefined },
      },
      null,
      1,
    ),
  )
} finally {
  await mf.dispose()
}
