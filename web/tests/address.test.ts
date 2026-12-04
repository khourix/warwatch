// Unit tests for the app's addresses (audit S1). Run: npm test (node --test with type stripping; no browser, no build).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePath, pathFor, legacyHash, isLegacyPath, type Route } from '../src/app/address.ts'

test('each page has its address', () => {
  assert.deepEqual(parsePath(''), { v: 'brief' })
  assert.deepEqual(parsePath('index.html'), { v: 'brief' })
  assert.deepEqual(parsePath('signals/'), { v: 'signals', th: undefined })
  assert.deepEqual(parsePath('signals/iran/'), { v: 'signals', th: 'iran' })
  assert.deepEqual(parsePath('record/'), { v: 'record' })
  assert.deepEqual(parsePath('ground/'), { v: 'ground' })
  assert.deepEqual(parsePath('map/'), { v: 'map' })
  assert.deepEqual(parsePath('wall/'), { v: 'wall' })
  assert.deepEqual(parsePath('base/al_udeid/'), { v: 'base', id: 'al_udeid' })
  assert.deepEqual(parsePath('signal/us_boots_awards/'), { v: 'signal', id: 'us_boots_awards' })
})

test('a theatre and its tabs', () => {
  assert.deepEqual(parsePath('iran/'), { v: 'theatre', id: 'iran', tab: undefined })
  assert.deepEqual(parsePath('iran/ground/'), { v: 'theatre', id: 'iran', tab: 'ground' })
  assert.deepEqual(parsePath('iran/signals/index.html'), { v: 'theatre', id: 'iran', tab: 'signals' })
  assert.deepEqual(parsePath('iran?d=2026-11-10'), { v: 'theatre', id: 'iran', tab: undefined })
})

test('the query and the anchor are not part of the path', () => {
  assert.deepEqual(parsePath('signals/?s=x#y'), { v: 'signals', th: undefined })
  assert.deepEqual(parsePath('base/a%20b/'), { v: 'base', id: 'a b' })
})

test('every route goes back to the address it came from', () => {
  const routes: Route[] = [
    { v: 'brief' },
    { v: 'theatre', id: 'iran' },
    { v: 'theatre', id: 'iran', tab: 'history' },
    { v: 'signals' },
    { v: 'signals', th: 'gulf' },
    { v: 'record' },
    { v: 'ground' },
    { v: 'map' },
    { v: 'wall' },
    { v: 'base', id: 'nsa_bahrain' },
    { v: 'signal', id: 'us_boots_awards' },
    { v: 'glossary' },
  ]
  for (const r of routes) {
    const back = parsePath(pathFor(r))
    assert.deepEqual(JSON.parse(JSON.stringify(back)), JSON.parse(JSON.stringify(r)), pathFor(r))
  }
  assert.equal(pathFor({ v: 'theatre', id: 'iran', tab: 'now' }), 'iran/')
  assert.equal(pathFor({ v: 'base', id: 'a b' }), 'base/a%20b/')
})

test('the Guide lives at guide/, and its old address glossary/ still opens it', () => {
  assert.deepEqual(parsePath('guide/'), { v: 'glossary' })
  assert.deepEqual(parsePath('glossary/'), { v: 'glossary' })
  assert.equal(pathFor({ v: 'glossary' }), 'guide/')
  assert.equal(pathFor({ v: 'glossary', term: 'sd' }), 'guide/#sd')
})

test('the not-found page keeps the address as typed', () => {
  assert.equal(pathFor({ v: 'notfound', kind: 'page' }, '/no/such/'), 'no/such/')
})

test('links from before the switch-over move to their page', () => {
  assert.equal(legacyHash(''), null)
  assert.deepEqual(legacyHash('#/theatre/iran/now'), { v: 'theatre', id: 'iran', tab: 'now' })
  assert.deepEqual(legacyHash('#iran'), { v: 'theatre', id: 'iran', tab: undefined })
  assert.deepEqual(legacyHash('#iran/signals'), { v: 'theatre', id: 'iran', tab: 'signals' })
  assert.deepEqual(legacyHash('#iran/markets'), { v: 'theatre', id: 'iran', tab: 'signals' })
  assert.deepEqual(legacyHash('#ukraine/alerts'), { v: 'theatre', id: 'ukraine', tab: 'history' })
  assert.deepEqual(legacyHash('#overview'), { v: 'brief' })
  assert.deepEqual(legacyHash('#region/mideast'), { v: 'brief' })
  assert.deepEqual(legacyHash('#signals?q=boots'), { v: 'signals' })
  assert.deepEqual(legacyHash('#activity'), { v: 'map' })
  assert.deepEqual(legacyHash('#settings/method'), { v: 'record' })
  assert.equal(legacyHash('#Not-A-Theatre!'), null)
})

test('old hash links are read only at the root and at next/', () => {
  assert.equal(isLegacyPath(''), true)
  assert.equal(isLegacyPath('index.html'), true)
  assert.equal(isLegacyPath('next/'), true)
  assert.equal(isLegacyPath('next/index.html'), true)
  assert.equal(isLegacyPath('glossary/'), false)
  assert.equal(isLegacyPath('iran/'), false)
})
