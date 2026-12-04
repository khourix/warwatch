// The app's smoke check (audit proposal S1): open every route of a built site at laptop and phone size, in both themes, and fail on
// a console error, a laptop page that scrolls as a whole, a serious or critical accessibility issue, or a script over its budget.
//
//   node scripts/smoke.mjs <site> [--out <dir>] [--quick]
//
// <site> is a folder written by run.py --demo and then pages.py (the verify skill builds one). The script serves it at /warwatch/ on a
// local port, with 404.html for an address it does not hold, as GitHub Pages does. Chrome comes from $CHROME, the Playwright cache
// or the PATH. --out keeps a screenshot of each route and smoke.json. --quick opens the laptop dark set only.
// Exit 0 when nothing failed. Needs the devDependencies playwright-core and axe-core; no browser download.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'

const require = createRequire(import.meta.url)
const args = process.argv.slice(2)
const site = path.resolve(args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--out') || '')
const out = args.includes('--out') ? path.resolve(args[args.indexOf('--out') + 1]) : ''
const quick = args.includes('--quick')
if (!site || !fs.existsSync(path.join(site, 'index.html')) || !fs.existsSync(path.join(site, '404.html'))) {
  console.error('usage: node scripts/smoke.mjs <site written by run.py --demo and pages.py> [--out dir] [--quick]')
  process.exit(2)
}
if (out) fs.mkdirSync(out, { recursive: true })

/* Script budgets, gzip KB. The entry is what every page loads before it can draw; the map chunk loads only where a map shows. */
const BUDGET = { entry: 215, chunk: 140, map: 380 }

function chrome() {
  const home = os.homedir()
  const cands = [
    process.env.CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/opt/pw-browsers/chromium/chrome-linux/chrome',
  ]
  for (const dir of [
    path.join(home, 'Library/Caches/ms-playwright'),
    path.join(home, '.cache/ms-playwright'),
    '/opt/pw-browsers',
  ]) {
    try {
      for (const d of fs
        .readdirSync(dir)
        .filter(d => /^chromium-\d+$/.test(d))
        .sort()
        .reverse())
        cands.push(
          path.join(dir, d, 'chrome-linux/chrome'),
          path.join(dir, d, 'chrome-linux64/chrome'),
          ...['chrome-mac', 'chrome-mac-arm64'].map(m => path.join(dir, d, m, 'Chromium.app/Contents/MacOS/Chromium')),
        )
    } catch {
      /* not there */
    }
  }
  for (const p of (process.env.PATH || '').split(path.delimiter))
    cands.push(path.join(p, 'google-chrome'), path.join(p, 'chromium'), path.join(p, 'chromium-browser'))
  return cands.find(c => c && fs.existsSync(c))
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain',
  '.pmtiles': 'application/octet-stream',
}
function serve() {
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0])
    if (!u.startsWith('/warwatch/')) {
      res.writeHead(302, { location: '/warwatch/' })
      return res.end()
    }
    let f = path.join(site, u.slice('/warwatch/'.length))
    if (!f.startsWith(site)) {
      res.writeHead(403)
      return res.end()
    }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html')
    let status = 200
    if (!fs.existsSync(f)) {
      status = 404
      f = path.join(site, '404.html')
    }
    const body = fs.readFileSync(f)
    const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range)
    if (range && status === 200) {
      const a = +range[1],
        b = range[2] ? Math.min(+range[2], body.length - 1) : body.length - 1
      res.writeHead(206, {
        'content-type': TYPES[path.extname(f)] || 'application/octet-stream',
        'content-range': `bytes ${a}-${b}/${body.length}`,
        'accept-ranges': 'bytes',
      })
      return res.end(body.subarray(a, b + 1))
    }
    res.writeHead(status, {
      'content-type': TYPES[path.extname(f)] || 'application/octet-stream',
      'accept-ranges': 'bytes',
    })
    res.end(body)
  })
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)))
}

/* every route the app has, by kind; a base and a signal are taken from the data */
function routes() {
  const v1 = path.join(site, 'data/v1')
  const brief = JSON.parse(fs.readFileSync(path.join(v1, 'brief.json'), 'utf8'))
  let base = '',
    signal = ''
  try {
    base = JSON.parse(fs.readFileSync(path.join(v1, 'map/live.json'), 'utf8')).bases[0].id
  } catch {
    /* no bases in this run */
  }
  try {
    signal = JSON.parse(fs.readFileSync(path.join(v1, 'signals/index.json'), 'utf8')).signals[0].id
  } catch {
    /* no signals */
  }
  const th = (brief.theatres.find(t => t.id === 'iran') || brief.theatres[0]).id
  const guide = fs.existsSync(path.join(site, 'guide/index.html')) ? 'guide/' : 'glossary/'
  return [
    ['world', ''],
    ['theatre', `${th}/`],
    ['theatre-ground', `${th}/ground/`],
    ['theatre-signals', `${th}/signals/`],
    ['theatre-history', `${th}/history/`],
    ...(base ? [['base', `base/${base}/`]] : []),
    ['signals', 'signals/'],
    ...(signal ? [['signal', `signals/?s=${signal}`]] : []),
    ['ground', 'ground/'],
    ['record', 'record/'],
    ['guide', guide],
    ['map', 'map/'],
    ['wall', 'wall/'],
    ['notfound', 'no-such-page/'],
    ['kit', '?kit'],
  ]
}

/* the scripts in the build and their gzip sizes against the budget */
function budgets() {
  const assets = path.join(site, 'assets'),
    fails = [],
    sizes = {}
  const index = fs.readFileSync(path.join(site, 'index.html'), 'utf8')
  const entry = (/<script type="module"[^>]*src="\.?\/?(assets\/[^"]+\.js)"/.exec(index) || [])[1]
  for (const f of fs.readdirSync(assets).filter(f => f.endsWith('.js'))) {
    const kb = zlib.gzipSync(fs.readFileSync(path.join(assets, f)), { level: 9 }).length / 1024
    sizes[f] = Math.round(kb)
    const kind =
      entry && entry.endsWith(f) ? 'entry' : /^MapView-/.test(f) ? 'map' : /^countries-|worker/.test(f) ? null : 'chunk'
    if (kind && kb > BUDGET[kind])
      fails.push(`${f} is ${kb.toFixed(0)} KB gzip, over the ${kind} budget of ${BUDGET[kind]} KB`)
  }
  if (!entry) fails.push('no entry script found in index.html')
  return { fails, sizes, entry }
}

const SETS = [
  { name: 'laptop-dark', vp: { width: 1440, height: 900 }, theme: 'dark', laptop: true },
  { name: 'laptop-light', vp: { width: 1440, height: 900 }, theme: 'light', laptop: true },
  { name: 'phone-dark', vp: { width: 390, height: 844 }, theme: 'dark', mobile: true },
  { name: 'phone-light', vp: { width: 390, height: 844 }, theme: 'light', mobile: true },
]
/* what the run ignores: the map library's note when the browser draws WebGL in software, and a basemap a demo build does not have */
const NOISE = [
  /WebGL|GPU stall|GroupMarkerNotSet|swiftshader/i,
  /basemap\.pmtiles/,
  /Failed to load resource: the server responded with a status of 404/,
]

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')

const exe = chrome()
if (!exe) {
  console.error('FAIL no Chrome or Chromium found; set CHROME=/path/to/chrome')
  process.exit(1)
}
const srv = await serve()
const BASE = `http://127.0.0.1:${srv.address().port}/warwatch/`
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const failures = [],
  report = { routes: {}, budgets: null },
  seen = new Set()
/* a path the site holds: a file, or a folder with an index.html. A theatre's or a signal's address is written by pages.py. */
const localOk = p => {
  const f = path.join(site, decodeURIComponent(p).replace(/^\/warwatch\//, ''))
  return fs.existsSync(f) && (fs.statSync(f).isFile() || fs.existsSync(path.join(f, 'index.html')))
}
const b = budgets()
report.budgets = b.sizes
for (const f of b.fails) failures.push(`budget: ${f}`)
console.log(
  `budget  entry ${b.entry} ${b.sizes[path.basename(b.entry || '')] ?? '?'} KB gzip${b.fails.length ? '; ' + b.fails.join('; ') : ', all scripts within budget'}`,
)

for (const set of quick ? SETS.slice(0, 1) : SETS) {
  const ctx = await browser.newContext({
    viewport: set.vp,
    isMobile: !!set.mobile,
    hasTouch: !!set.mobile,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  await ctx.addInitScript(t => {
    try {
      localStorage.setItem('ww-toured', '1')
      localStorage.setItem('ww-hinted', '1')
      localStorage.setItem('ww-theme', t)
    } catch {
      /* private */
    }
  }, set.theme)
  for (const [name, rel] of routes()) {
    if (name === 'wall' && set.mobile) continue // the wall opens World under 900 px wide
    const page = await ctx.newPage(),
      errs = []
    page.on('console', m => {
      if (m.type() === 'error' && !NOISE.some(n => n.test(m.text()))) errs.push(m.text().slice(0, 240))
    })
    page.on('pageerror', e => errs.push('page error: ' + e.message.slice(0, 240)))
    const id = `${set.name}/${name}`,
      r = { errors: errs }
    try {
      const resp = await page.goto(BASE + rel, { waitUntil: 'load', timeout: 60000 })
      await page.waitForSelector('#root > *', { timeout: 30000 })
      await page.waitForTimeout(1500)
      r.status = resp?.status()
      if (out) await page.screenshot({ path: path.join(out, `${set.name}-${name}.png`) })
      if (set.laptop && name !== 'kit') {
        const doc = await page.evaluate(() => [
          document.scrollingElement.scrollHeight,
          innerHeight,
          document.scrollingElement.scrollWidth,
          innerWidth,
        ])
        r.doc = doc
        if (doc[0] > doc[1] + 1 || doc[2] > doc[3] + 1)
          failures.push(`${id}: the page scrolls as a whole (${doc[2]} x ${doc[0]} in a ${doc[3]} x ${doc[1]} window)`)
      }
      /* links: none empty or undefined, and every link inside WarWatch answers with a page (not the Not found page) */
      const hrefs = await page.evaluate(() => [...document.querySelectorAll('a')].map(a => a.getAttribute('href')))
      for (const h of hrefs) {
        if (h == null || !h.trim() || /undefined|null|\$\{/.test(h)) {
          failures.push(`${id}: a link with href=${JSON.stringify(h)}`)
          continue
        }
        const u = new URL(h, page.url())
        if (u.origin === new URL(BASE).origin && !seen.has(u.pathname)) {
          seen.add(u.pathname)
          if (!localOk(u.pathname)) failures.push(`${id}: link to ${u.pathname} has no page`)
        }
      }
      r.links = hrefs.length
      /* hit areas (audit U7): every control answers at least 24 px on a laptop and 44 px on a phone, counting the .tap helper's
         ::before, a field's label, and leaving out a link or term inside a sentence (the WCAG inline exception) */
      if (name !== 'kit') {
        const min = set.mobile ? 44 : 24
        const small = await page.evaluate(min => {
          const out = []
          for (const el of document.querySelectorAll(
            'button,a[href],input,select,summary,[role=button],[role=tab],[role=switch],[role=slider]',
          )) {
            const r = el.getBoundingClientRect(),
              cs = getComputedStyle(el)
            if (
              !r.width ||
              !r.height ||
              cs.visibility === 'hidden' ||
              el.closest('[inert],[aria-hidden=true]') ||
              r.bottom < 0 ||
              r.top > innerHeight * 3
            )
              continue
            if (
              (cs.display === 'inline' || cs.display === 'inline-block') &&
              el.parentElement &&
              el.parentElement.textContent.length > el.textContent.length + 20
            )
              continue
            let w = r.width,
              h = r.height
            for (const pe of ['::before', '::after']) {
              const a = getComputedStyle(el, pe)
              if (a.content !== 'none' && a.position === 'absolute') {
                w = Math.max(w, parseFloat(a.width) || 0)
                h = Math.max(h, parseFloat(a.height) || 0)
              }
            }
            const lab = el.tagName === 'INPUT' && el.closest('label')
            if (lab) {
              const q = lab.getBoundingClientRect()
              w = Math.max(w, q.width)
              h = Math.max(h, q.height)
            }
            if (w < min - 0.5 || h < min - 0.5)
              out.push(
                `${Math.round(w)}x${Math.round(h)} ${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}"`,
              )
          }
          return [...new Set(out)]
        }, min)
        r.small = small
        for (const x of small.slice(0, 5)) failures.push(`${id}: a control under ${min} px: ${x}`)
      }
      if (name !== 'kit') {
        await page.evaluate(AXE)
        const v = await page.evaluate(async () =>
          (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map(x => ({
            id: x.id,
            impact: x.impact,
            n: x.nodes.length,
            at: x.nodes.slice(0, 2).map(n => n.target.join(' ').slice(0, 90)),
          })),
        )
        r.axe = v
        for (const x of v.filter(x => x.impact === 'serious' || x.impact === 'critical'))
          failures.push(`${id}: accessibility ${x.impact} ${x.id} (${x.n}) at ${x.at.join(' | ')}`)
      }
    } catch (e) {
      failures.push(`${id}: did not open (${e.message.split('\n')[0].slice(0, 160)})`)
    }
    for (const e of errs) failures.push(`${id}: console error ${e}`)
    report.routes[id] = r
    await page.close()
  }
  await ctx.close()
  console.log(`${set.name.padEnd(12)} ${routes().length} routes opened`)
}
await browser.close()
srv.close()
if (out) fs.writeFileSync(path.join(out, 'smoke.json'), JSON.stringify({ failures, ...report }, null, 1))
for (const f of failures) console.log('FAIL ' + f)
console.log(failures.length ? `smoke: ${failures.length} failure(s)` : 'smoke: PASS')
process.exit(failures.length ? 1 : 0)
