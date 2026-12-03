/* WarWatch's service worker (proposal 27): keeps the last run, so the installed app opened without a connection shows that run
   instead of a blank screen. Pages ask the network first and fall back to the kept app shell; the hashed build files are kept as
   they are fetched; data asks the network first and falls back to the last copy. It never serves an old run when the network
   answers, and the app's own offline bar says which run is shown. */
const SHELL = 'ww-shell-v1', FILES = 'ww-files-v1', DATA = 'ww-data-v1'
const KEEP = [SHELL, FILES, DATA]
const scope = new URL(self.registration.scope)

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.add(new Request(scope.href, { cache: 'reload' }))).catch(() => {}).then(() => self.skipWaiting()))
})
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => !KEEP.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})

const trim = async (name, max) => { const c = await caches.open(name), ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - max))) await c.delete(k) }
const put = (name, req, res) => { if (res.ok) { const copy = res.clone(); caches.open(name).then(c => c.put(req, copy)).then(() => trim(name, name === FILES ? 80 : 60)).catch(() => {}) } return res }

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return
  const rel = url.pathname.slice(scope.pathname.length)
  if (req.mode === 'navigate') {
    /* any address of the app: the network, else the kept shell (every address is the same app) */
    e.respondWith(fetch(req).then(res => { if (res.ok && rel === '') put(SHELL, scope.href, res); return res })
      .catch(() => caches.match(scope.href, { cacheName: SHELL }).then(r => r || Response.error())))
  } else if (rel.startsWith('assets/')) {
    e.respondWith(caches.match(req, { cacheName: FILES }).then(hit => hit || fetch(req).then(res => put(FILES, req, res))))
  } else if (rel.startsWith('data/v1/')) {
    e.respondWith(fetch(req).then(res => put(DATA, req, res)).catch(() => caches.match(req, { cacheName: DATA, ignoreSearch: true }).then(r => r || Response.error())))
  }
})
