import tables from './tables.json' with { type: 'json' }
import type { LonLat } from './types.ts'

export const T = tables
export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 19) + 'Z'
export const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const num = (x: unknown): number | undefined => {
  const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() ? Number(x) : NaN
  return Number.isFinite(n) ? n : undefined
}
/* a source's time, which may lack its zone (all of them mean UTC); undefined when it is not a time */
export function when(x: unknown): number | undefined {
  if (typeof x !== 'string' || !x) return undefined
  const s = x.trim()
  const bare = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)
  const ms = Date.parse(bare ? s + 'Z' : s)
  return Number.isFinite(ms) ? ms : undefined
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
}
export const unescape = (s: string) =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (all, e: string) => {
    if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? all
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
    return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : ' '
  })
/* a source's words as one line of plain text: the app sets it as text, never as markup */
export function plain(s: unknown, max = 200): string {
  if (typeof s !== 'string') return ''
  const cdata = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  const text = unescape(unescape(cdata).replace(/<[^>]{0,2000}>/g, ' '))
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length <= max ? text : text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…'
}
export function link(u: unknown): string | undefined {
  if (typeof u !== 'string') return undefined
  try {
    const x = new URL(plain(u, 2000))
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : undefined
  } catch {
    return undefined
  }
}

export type Entry = { title: string; url?: string; t?: number; id: string; text: string }
/* RSS 2, RSS 1 (RDF) and Atom, read with patterns: the runtime has no XML parser, and only four fields are wanted */
export function rss(xml: string, max = 100): Entry[] {
  const out: Entry[] = []
  const re = /<(item|entry)[\s>][\s\S]*?<\/\1>/g
  for (let m = re.exec(xml); m && out.length < max; m = re.exec(xml)) {
    const b = m[0]
    const tag = (n: string) => new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i').exec(b)?.[1]
    const url = link(tag('link')) ?? link(/<link[^>]*\shref="([^"]+)"/i.exec(b)?.[1])
    const t = when(plain(tag('pubDate') ?? tag('dc:date') ?? tag('published') ?? tag('updated')))
    const text = plain(tag('description') ?? tag('summary') ?? '', 400)
    out.push({ title: plain(tag('title')), url, t, id: plain(tag('guid') ?? tag('id'), 300) || url || '', text })
  }
  return out
}

export function theatreAt(lat: number, lon: number): string | undefined {
  for (const [t, la0, la1, lo0, lo1] of T.boxes as [string, number, number, number, number][])
    if (la0 <= lat && lat <= la1 && lo0 <= lon && lon <= lo1) return t
  return undefined
}
const WORDS = (T.words as [string, string][]).map(([t, p]) => [t, new RegExp(p, 'i')] as const)
export const theatreOf = (text: string) => WORDS.find(([, re]) => re.test(text))?.[0]
const WAR = new RegExp(T.war, 'i'),
  NOT_WAR = new RegExp(T.notWar, 'i')
export const isWar = (text: string) => WAR.test(text) && !NOT_WAR.test(text)
export const theatreIn = (cc: string | undefined) => (cc ? (T.theatre as Record<string, string>)[cc] : undefined)
export const country = (cc: string) => (T.country as Record<string, string>)[cc] ?? cc

export function km(a: LonLat, b: LonLat): number {
  const rad = Math.PI / 180
  const x = (b[0] - a[0]) * rad * Math.cos(((a[1] + b[1]) / 2) * rad)
  return 6371 * Math.hypot(x, (b[1] - a[1]) * rad)
}
export const at = (lon: number, lat: number): LonLat => [Math.round(lon * 1000) / 1000, Math.round(lat * 1000) / 1000]
export const list = (names: string[], max = 3) =>
  names.length <= max
    ? names.join(names.length === 2 ? ' and ' : ', ')
    : `${names.slice(0, max).join(', ')} and ${names.length - max} more`
/* a short stable name for a text, for ids (FNV-1a) */
export function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}
