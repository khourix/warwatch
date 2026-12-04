/* WarWatch's addresses (audit S1: kept apart from the page so their rules have unit tests, tests/address.test.ts). No DOM here:
   the root and the current address are passed in by data.ts. */
export type Route =
  | { v: 'brief' }
  | { v: 'theatre'; id: string; tab?: string }
  | { v: 'base'; id: string }
  | { v: 'signal'; id: string }
  | { v: 'signals'; th?: string }
  | { v: 'record' }
  | { v: 'map' }
  | { v: 'ground' }
  | { v: 'glossary'; term?: string }
  | { v: 'wall' }
  | { v: 'notfound'; kind: 'page' | 'theatre' | 'base' | 'signal'; id?: string }

/* Routes are real paths under the root, so each theatre can carry its own share card: /warwatch/iran/, /warwatch/iran/ground/,
   /warwatch/base/<id>/, /warwatch/signal/<id>/, /warwatch/signals/, /warwatch/ground/, /warwatch/record/, /warwatch/map/, /warwatch/guide/, /warwatch/wall/.
   The Guide's old address, /warwatch/glossary/, still opens it, and the app swaps the address bar to /guide/ (audit S5). */
const VIEWS = ['base', 'signal', 'signals', 'record', 'map', 'ground', 'guide', 'glossary', 'wall']
export function parsePath(rel: string): Route {
  const p = rel
    .split(/[?#]/)[0]
    .split('/')
    .filter(x => x && x !== 'index.html')
    .map(decodeURIComponent)
  if (p[0] === 'base' && p[1]) return { v: 'base', id: p[1] }
  if (p[0] === 'signal' && p[1]) return { v: 'signal', id: p[1] }
  if (p[0] === 'signals') return { v: 'signals', th: p[1] }
  if (p[0] === 'record') return { v: 'record' }
  if (p[0] === 'map') return { v: 'map' }
  if (p[0] === 'ground') return { v: 'ground' }
  if (p[0] === 'guide' || p[0] === 'glossary') return { v: 'glossary' }
  if (p[0] === 'wall') return { v: 'wall' }
  if (p[0] && !VIEWS.includes(p[0])) return { v: 'theatre', id: p[0], tab: p[1] }
  return { v: 'brief' }
}
export const pathFor = (r: Route, here = '') =>
  r.v === 'brief'
    ? ''
    : r.v === 'notfound'
      ? here.replace(/^\//, '')
      : r.v === 'theatre'
        ? `${r.id}/${r.tab && r.tab !== 'now' ? r.tab + '/' : ''}`
        : r.v === 'base' || r.v === 'signal'
          ? `${r.v}/${encodeURIComponent(r.id)}/`
          : r.v === 'signals'
            ? `signals/${r.th ? r.th + '/' : ''}`
            : r.v === 'glossary'
              ? `guide/${r.term ? '#' + r.term : ''}`
              : `${r.v}/`
/* old hash links are read only where they lived: the root (the old page) and /next/ (the preview); elsewhere a hash is an anchor.
   rel is the path under the root */
export const isLegacyPath = (rel: string) => /^(index\.html)?$/.test(rel) || /^next\/?(index\.html)?$/.test(rel)

/* Links from before the switch-over still work: the preview's #/theatre/iran/now and the old page's #iran/signals, #signals?q=…, #record */
export function legacyHash(h: string): Route | null {
  const raw = decodeURIComponent(h.replace(/^#/, ''))
  if (!raw) return null
  if (raw.startsWith('/')) {
    const p = raw.split('/').filter(Boolean)
    return p[0] === 'theatre' && p[1] ? { v: 'theatre', id: p[1], tab: p[2] } : parsePath(p.join('/'))
  }
  const [a, b] = raw.split('?')[0].split('/')
  if (a === 'overview' || a === 'region') return { v: 'brief' }
  if (a === 'signals') return { v: 'signals' }
  if (a === 'activity' || a === 'assets') return { v: 'map' }
  if (a === 'record' || a === 'settings' || a === 'system') return { v: 'record' }
  if (/^[a-z_]+$/.test(a))
    return {
      v: 'theatre',
      id: a,
      tab: b === 'signals' || b === 'markets' ? 'signals' : b === 'history' || b === 'alerts' ? 'history' : undefined,
    }
  return null
}
