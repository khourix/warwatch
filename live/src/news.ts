/* Words from other people: headlines, embassy alerts, NetBlocks, ReliefWeb. Title, source and link only, never an article's text. */
import type { Item, Reading } from './types.ts'
import { hash, isWar, iso, rss, theatreIn, theatreOf } from './util.ts'

const DAY = 24 * 3600_000
/* a feed can stop and still answer (Xinhua's newest item was from 2018) or lead with an old story (the Jerusalem Post's first was
   18 months old): only what carries a time in the last day counts, and the feed's newest time says how old it is */
const fresh = (t: number | undefined, now: number): t is number =>
  t !== undefined && t > now - DAY && t < now + 10 * 60_000

/* a headline worth the live strip says that something is being done with force, or done because of it */
export const ACT =
  /\b(air ?strikes?|strikes?|struck|missiles?|rockets?|drones?|attack(s|ed)?|shell(s|ed|ing)|air raids?|sirens?|explosions?|blasts?|bomb(s|ed|ing|er|ers)?|troops|offensive|incursion|inva(de|des|ded|sion)|clash(es|ed)?|ceasefire|cease-fire|truce|evacuat\w+|mobili[sz]\w+|blockade|airspace|intercept\w*|sh(ot|oots?) down|warships?|carrier strike group|nuclear|artillery|seiz(e|es|ed|ure)|coup|martial law|hostages?|killed|wounded|jamming|live-fire|sanctions)\b/i

/* one story, one entry, whoever carries it */
export const storyId = (title: string) =>
  'hl-' +
  hash(
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim(),
  )

export type Outlet = { id: string; name: string; url: string; party?: string }
export const OUTLETS: Outlet[] = [
  { id: 'bbc', name: 'BBC', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { id: 'aj', name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', party: 'Qatari state-funded' },
  { id: 'dw', name: 'DW', url: 'https://rss.dw.com/rdf/rss-en-world' },
  { id: 'guardian', name: 'The Guardian', url: 'https://www.theguardian.com/world/rss' },
  { id: 'nyt', name: 'The New York Times', url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml' },
  { id: 'kyiv', name: 'Kyiv Independent', url: 'https://kyivindependent.com/news-archive/rss/' },
  {
    id: 'ukrinform',
    name: 'Ukrinform',
    url: 'https://www.ukrinform.net/rss/block-lastnews',
    party: 'Ukrainian state media',
  },
  { id: 'interfax', name: 'Interfax-Ukraine', url: 'https://en.interfax.com.ua/news/last.rss' },
  { id: 'jpost', name: 'The Jerusalem Post', url: 'https://www.jpost.com/rss/rssfeedsheadlines.aspx' },
  { id: 'irna', name: 'IRNA', url: 'https://en.irna.ir/rss', party: 'Iranian state media' },
  { id: 'mehr', name: 'Mehr', url: 'https://en.mehrnews.com/rss', party: 'Iranian state media' },
  { id: 'yonhap', name: 'Yonhap', url: 'https://en.yna.co.kr/RSS/news.xml' },
  { id: 'focus', name: 'Focus Taiwan', url: 'https://feeds.feedburner.com/rsscna/engnews' },
  { id: 'dawn', name: 'Dawn', url: 'https://www.dawn.com/feeds/home' },
  {
    id: 'anadolu',
    name: 'Anadolu',
    url: 'https://www.aa.com.tr/en/rss/default?cat=world',
    party: 'Turkish state media',
  },
  { id: 'rferl', name: 'RFE/RL', url: 'https://www.rferl.org/api/', party: 'US-funded' },
  { id: 'scmp', name: 'South China Morning Post', url: 'https://www.scmp.com/rss/91/feed' },
  { id: 'mee', name: 'Middle East Eye', url: 'https://www.middleeasteye.net/rss' },
  { id: 'libya', name: 'Libya Herald', url: 'https://libyaherald.com/feed/' },
  { id: 'usni', name: 'USNI News', url: 'https://news.usni.org/feed' },
]
const newest = (xml: { t?: number }[], now: number) =>
  Math.max(0, ...xml.map(e => (e.t !== undefined && e.t < now + 10 * 60_000 ? e.t : 0))) || undefined

export function outlet(xml: string, o: Outlet, now: number): Reading {
  const all = rss(xml)
  if (!all.length) throw new Error('no items in the feed')
  const items: Item[] = all.flatMap(e => {
    const th = theatreOf(e.title)
    if (!fresh(e.t, now) || !e.url || !th || !ACT.test(e.title) || !isWar(e.title)) return []
    return [
      {
        id: storyId(e.title),
        feed: 'news',
        kind: 'headline' as const,
        t: iso(e.t),
        title: e.title,
        src: o.name,
        url: e.url,
        th,
        ...(o.party ? { party: o.party } : {}),
      },
    ]
  })
  return { at: newest(all, now), items }
}
export type Post = { cc: string; name: string; url: string }
const post = (cc: string, name: string, host = `${cc.toLowerCase()}.usembassy.gov`): Post => ({
  cc,
  name,
  url: `https://${host}/category/alert/feed/`,
})
export const POSTS: Post[] = [
  post('IL', 'US Embassy Jerusalem'),
  post('UA', 'US Embassy Kyiv'),
  post('IQ', 'US Embassy Baghdad'),
  post('LB', 'US Embassy Beirut'),
  post('QA', 'US Embassy Doha'),
  post('VE', 'US Embassy Caracas'),
  post('PK', 'US Embassy Islamabad'),
  post('IR', 'US Virtual Embassy Tehran'),
  post('KR', 'US Embassy Seoul'),
  post('YE', 'US Embassy Yemen'),
  post('SA', 'US Mission Saudi Arabia'),
  post('AE', 'US Mission UAE'),
  post('JO', 'US Embassy Amman'),
  post('EG', 'US Embassy Cairo'),
  post('KW', 'US Embassy Kuwait'),
  post('BH', 'US Embassy Bahrain'),
  post('SD', 'US Embassy Khartoum'),
  post('LY', 'US Embassy Libya'),
  post('CD', 'US Embassy Kinshasa'),
  post('IN', 'US Mission India'),
  post('PL', 'US Mission Poland'),
  post('RU', 'US Embassy Moscow'),
  post('TW', 'American Institute in Taiwan', 'www.ait.org.tw'),
]
const ROUTINE = /^routine message|holiday hours|town hall/i
/* words that mean more than a street protest or a storm */
const LEAVE =
  /depart|evacuat|leave now|shelter|ordered|do not travel|suspend|airspace|missile|drone|attack|imminent|closed/i
export function embassy(xml: string, p: Post, now: number): Reading {
  const all = rss(xml)
  if (!all.length) throw new Error('no items in the feed')
  const items: Item[] = all.flatMap(e => {
    if (
      e.t === undefined ||
      e.t < now - 7 * DAY ||
      e.t > now + 10 * 60_000 ||
      !e.url ||
      !e.title ||
      ROUTINE.test(e.title)
    )
      return []
    return [
      {
        id: `emb-${p.cc}-${hash(e.id || e.url)}`,
        feed: 'embassy',
        kind: 'embassy' as const,
        t: iso(e.t),
        title: e.title,
        src: p.name,
        url: e.url,
        cc: p.cc,
        th: theatreIn(p.cc),
        sev: LEAVE.test(e.title) ? (2 as const) : (1 as const),
      },
    ]
  })
  return { at: newest(all, now), items }
}

export function netblocks(xml: string, now: number): Reading {
  const all = rss(xml)
  if (!all.length) throw new Error('no items in the feed')
  const items: Item[] = all.flatMap(e => {
    const text = (e.title || e.text).replace(/^[^\p{L}\p{N}]+/u, '')
    if (e.t === undefined || e.t < now - 3 * DAY || !e.url || !text) return []
    const first = text.length > 160 ? text.slice(0, 159).replace(/\s+\S*$/, '') + '…' : text
    return [
      {
        id: `nb-${hash(e.url)}`,
        feed: 'netblocks',
        kind: 'outage' as const,
        t: iso(e.t),
        title: first,
        src: 'NetBlocks',
        url: e.url,
        th: theatreOf(text),
        sev: 1 as const,
      },
    ]
  })
  return { at: newest(all, now), items }
}
const RELIEF =
  /flash update|situation (report|update)|displace|emergency|humanitarian|conflict|attack|hostilit|protection|evacuat/i
export function relief(xml: string, now: number): Reading {
  const all = rss(xml)
  if (!all.length) throw new Error('no items in the feed')
  const items: Item[] = all.flatMap(e => {
    const th = theatreOf(e.title)
    if (!fresh(e.t, now) || !e.url || !th || !RELIEF.test(e.title)) return []
    return [
      {
        id: `rw-${hash(e.url)}`,
        feed: 'relief',
        kind: 'report' as const,
        t: iso(e.t),
        title: e.title,
        src: 'ReliefWeb',
        url: e.url,
        th,
      },
    ]
  })
  return { at: newest(all, now), items }
}
