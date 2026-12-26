/* A source's problem in plain words. The pipeline keeps what the source sent back ("HTTP Error 402: Payment Required"), which is
   for whoever repairs it; a reader wants to know what happened and whether anything stands in. The page says this first and
   folds the raw text under it (components/trouble.tsx). No DOM here (tests/facts.test.ts). */
export type Trouble = { name: string; says: string; instead: string | null; raw: string }

/* the pipeline's own short names, where one is not already a name */
const NAMES: Record<string, string> = {
  nga: 'NGA sea warnings',
  'msi.nga.mil': 'NGA sea warnings',
  pizza: 'Pizza places by the Pentagon',
  fires: 'NASA FIRMS heat',
  'fire caches': 'Stored heat reports',
  'attack counts': 'Weekly attack counts',
  'war markets': 'Betting markets on war',
  gdelt: 'GDELT news',
  gdelt_tr: 'GDELT news, other languages',
  gpsjam: 'GPSJam',
  adsb: 'adsb.lol aircraft',
  acled: 'ACLED attacks',
  ucdp: 'UCDP deaths',
  portwatch: 'IMF PortWatch',
  ooni: 'OONI internet tests',
  ioda: 'IODA internet outages',
  radar: 'Cloudflare Radar',
  gfw: 'Global Fishing Watch',
}
const WHY: [RegExp, string][] = [
  [/\b402\b|payment required/i, 'This source now asks for payment.'],
  [/\b(401|403|407)\b|forbidden|unauthori[sz]ed|access denied/i, 'This source turned the request away.'],
  [/\b(404|410)\b|not found|\bgone\b/i, 'The address this source was read from is gone.'],
  [/\b429\b|too many requests|rate.?limit/i, 'This source asked for fewer requests.'],
  [/\b5\d\d\b|service unavailable|bad gateway|internal server error/i, "This source's own server was down."],
  [/time[d ]*out|took over \d+|\bslow\b/i, 'This source did not answer in time.'],
  [/certificate|\bssl\b|\btls\b/i, 'A secure connection to this source could not be made.'],
  [/refused|reset|unreachable|name or service|resolve|remote end|connection/i, 'This source could not be reached.'],
  [/\bno rows\b|\bempty\b|no data/i, 'This source answered with nothing in it.'],
  [/expecting value|json|parse|decode|unexpected|invalid/i, 'This source answered in a form that could not be read.'],
]
export function trouble(x: { source: string; why: string }): Trouble {
  const key = x.source.trim()
  /* the pipeline's closing note in brackets says what stands in: "(map shows NAVAREA warnings via SeaLagom)" */
  const note = x.why.match(/\(([^()]*\b(?:shows?|via|uses?|using|kept|last good|instead)\b[^()]*)\)\.?\s*$/i)?.[1]
  const why = note ? x.why.slice(0, x.why.lastIndexOf(`(${note}`)) : x.why
  return {
    name: NAMES[key.toLowerCase()] ?? (key ? key.replace(/_/g, ' ') : 'Unnamed source'),
    says: WHY.find(([re]) => re.test(why))?.[1] ?? 'This source reported a problem.',
    instead: note ? `${note[0].toUpperCase()}${note.slice(1).replace(/\.$/, '')}.` : null,
    raw: x.why,
  }
}
