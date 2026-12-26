/* The live lane on the ?kit page: the Live card in each of its states, fed sample data. The lane itself is not opened here. */
import type { Brief } from '../data/data'
import type { FeedState, Item, Lane } from '../data/livelane'
import { LiveBox } from '../pages/livecard'

const NOW = Date.parse('2026-12-22T11:00:00Z')
const at = (min: number) => new Date(NOW - min * 60_000).toISOString()
const feed = (id: string, label: string, status: FeedState['status'], min?: number): FeedState => ({
  id,
  label,
  src: label,
  url: 'https://example.org/',
  every: 60,
  status,
  ok: min === undefined ? undefined : at(min),
})
const item = (
  id: string,
  kind: Item['kind'],
  min: number,
  title: string,
  src: string,
  more: Partial<Item> = {},
): Item => ({
  id,
  feed: kind,
  kind,
  t: at(min),
  title,
  src,
  url: 'https://example.org/',
  ...more,
})
const FEEDS = [
  feed('sirens', 'Sirens in Israel', 'live', 0),
  feed('raids', 'Air-raid alerts in Ukraine', 'live', 0),
  feed('mil', 'Military aircraft', 'down', 14),
  feed('prices', 'Oil and gold', 'live', 1),
  feed('kp', 'Space weather', 'late', 50),
]
export const LIVE_SAMPLE: Lane = {
  heard: NOW - 4000,
  lost: false,
  live: {
    v: 1,
    generated: at(0),
    feeds: FEEDS,
    items: [
      item('1', 'siren', 1, 'Rocket sirens: Hanita and Even Menachem', 'Home Front Command, by Tzeva Adom', { sev: 3 }),
      item('2', 'raid', 26, 'Air raid alert: Kharkiv Oblast', 'alerts.in.ua', { sev: 2, th: 'yemen' }),
      item('3', 'raid', 90, 'Air raid alert: Sumy Oblast', 'alerts.in.ua', { sev: 2, end: at(40) }),
      item('4', 'quake', 200, 'Magnitude 5.6 earthquake, Mindanao, Philippines', 'EMSC', { sev: 1, url: undefined }),
      item('5', 'headline', 8, 'Foreign minister says talks go on', 'IRNA', { party: 'Iranian state media' }),
    ],
    parts: {
      sirens: [
        {
          id: 's',
          t: at(1),
          threat: 'Rocket sirens',
          ll: [35.2, 33.1],
          places: [{ n: 'Hanita' }, { n: 'Even Menachem' }],
        },
      ],
      raids: [
        {
          id: 'r',
          n: 'Kharkiv Oblast',
          ll: [36.3, 49.9],
          whole: true,
          places: [],
          kind: 'Air raid',
          since: at(26),
          standing: false,
        },
      ],
      heat: [{ ll: [48.7, 31.2], t: at(20), first: at(80), n: 5, frp: 210, sat: 'Meteosat' }],
      events: [
        {
          ll: [36.3, 49.9],
          n: 'Kharkiv, Ukraine',
          events: 3,
          articles: 7,
          kind: 'Bombing',
          url: 'https://example.org/',
          t: at(45),
        },
      ],
      kp: { t: at(50), kp: 5.3 },
      quotes: [{ id: 'brent', n: 'Brent oil', px: 87.8, unit: '$', day: -0.5, t: at(1) }],
    },
  },
}
const S = LIVE_SAMPLE
const STATES: [string, Lane | null, string?][] = [
  ['sirens sound, one feed is down', S],
  ['quiet, and every feed is live', { ...S, live: { ...S.live, items: [], parts: {}, feeds: FEEDS.slice(0, 2) } }],
  ['the line has fallen', { ...S, heard: NOW - 9 * 60_000, lost: true }],
  ['nothing heard yet', null],
  ["a theatre's own", S, 'yemen'],
]
export function LiveKit({ part, h, brief }: { part: string; h: string; brief: Brief }) {
  return (
    <section className={part} aria-label="The Live card">
      <h2 className={h}>R10 · The Live card, state by state</h2>
      {STATES.map(([what, lane, th]) => (
        <div key={what} data-live-kit={what} className="grid gap-1">
          <p className="text-2xs text-fg2">{what[0]!.toUpperCase() + what.slice(1)}</p>
          <LiveBox lane={lane} now={NOW} brief={brief} th={th} />
        </div>
      ))}
    </section>
  )
}
