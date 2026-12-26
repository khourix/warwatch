/* The marks and the lists on the ?kit page: what the page of each kind of mark holds, a list's rows, and the timeline in its states. Sample
   data, and links that go nowhere. */
import type { Brief, FeedItem, LiveMap, MapAlert, Route, ShipReport } from '../data/data'
import { laneMarks } from '../data/livelane'
import { marksOf } from '../data/marks'
import { MARKS } from '../app/address'
import { Timeline } from '../components/timeline'
import { SiteRows } from './lists'
import { LIVE_SAMPLE } from './livekit'
import { Body, Pictures } from './mark'
import { MarkRows } from './markrows'
import { Card } from './page'

const go = (_: Route) => {}
const DAY = '2026-12-22'
const report = (n: number, more = {}): ShipReport => ({
  id: `ukmto-2026-${n}`,
  n,
  ll: [48.735 + n / 10, 29.587 - n / 10],
  day: DAY,
  what: 'Attack on a tanker',
  attack: true,
  where: 'The northern Persian Gulf',
  text: 'A tanker reports that a projectile hit its starboard side. The crew are safe.',
  url: 'https://www.ukmto.org/recent-incidents',
  theatre: 'yemen',
  ...more,
})
const FILES = {
  lane: laneMarks(LIVE_SAMPLE.live, Date.parse(`${DAY}T11:00Z`)),
  ships: [
    report(4),
    report(3, { attack: false, what: 'Advisory about a cargo ship', text: '' }),
    report(2),
    report(1, { day: '2026-12-19' }),
  ],
  alerts: [
    {
      id: 'usgs-1',
      source: 'USGS',
      kind: 'earthquake',
      level: 'PAGER green',
      title: 'M 5.4 - 120 km S of Akureyri, Iceland',
      date: DAY,
      until: null,
      url: 'https://earthquake.usgs.gov/',
      ll: [-17.8, 64.6],
      at: 'event',
      countries: [{ id: 'isl', name: 'Iceland' }],
      lines: [],
    },
  ] as MapAlert[],
  live: {
    generated: `${DAY} 10:55 UTC`,
    aircraft: [
      {
        ll: [-9.2, 49],
        call: 'RCH1861',
        class: 'lift',
        t: 'C17',
        d: 'Boeing C-17 Globemaster III',
        r: '07-7189',
        trk: 91,
        hex: 'ae04c5',
        o: 'US Air Force',
        ct: 'United States',
        alt: 37000,
        gs: 516,
        sq: '1153',
        rt: 'heading towards Ramstein AB, Germany, about 620 nm ahead (inferred from track, not a flight plan)',
        emergency: false,
      },
    ],
    squawks: [],
    ships: [
      {
        ll: [16.5, 35.5],
        name: 'USS Bulkeley (DDG-84)',
        k: 'navy',
        loc: 'Mediterranean Sea',
        g: 'US Navy, as of Nov. 30, 2026',
        d: 'Nov. 30, 2026',
        tx: 'USS Bulkeley (DDG-84) is operating in the Mediterranean Sea.',
        u: 'https://news.usni.org/',
      },
      { ll: [10.6, 57.7], name: 'BP 82', k: 'navy', flag: 'Germany', g: 'Law enforcement vessel (AIS)', d: '5 h ago' },
    ],
    airports: [
      {
        ll: [24.8, 59.4],
        icao: 'EETN',
        name: 'Tallinn Airport',
        theatre: 'yemen',
        date: DAY,
        departures: 12,
        usual: 40,
        divertedAway: 3,
        divertedIn: 0,
        turnbacks: 1,
        holds: 3,
        bizjets: 14,
        bizjetsOut: 10,
      },
    ],
    warnings: [
      {
        ll: [-49.3, 8.1],
        id: '4-2028/26',
        text: 'NORTH ATLANTIC. HAZARDOUS OPERATIONS, ROCKET LAUNCHING 0844Z TO 1014Z DAILY 23 DEC THRU 22 JAN 27.',
        issued: '2026-12-18',
        theatre: '',
      },
    ],
    diversions: [
      {
        ll: [24, 59],
        kind: 'diverted',
        call: 'FIN45K',
        type: 'A320',
        from: 'EFHK',
        planned: 'EETN',
        landed: 'EVRA',
        time: 1797381857,
        date: '2026-12-16',
        theatre: 'yemen',
      },
    ],
    darkShips: [
      { ll: [53.2, 24.5], count: 11, date: '2026-12-19', theatre: 'yemen' },
      { ll: [53.3, 24.6], count: 1, date: '2026-12-19', theatre: 'yemen' },
    ],
    loitering: [
      {
        ll: [52.1, 26.4],
        name: 'ADNOC S11',
        flag: '',
        type: 'other_non_fishing',
        hours: 5,
        start: '2026-12-18T22:40',
        theatre: 'yemen',
      },
    ],
  } as unknown as LiveMap,
}
const item = (day: string, kind: FeedItem['kind'], title: string): FeedItem =>
  ({ date: day, kind, theatre: 'yemen', title, detail: '', to: { view: 'lane', id: title } }) as FeedItem
const BRIEF = {
  generated: `${DAY} 10:55 UTC`,
  theatres: [
    { id: 'yemen', name: 'Yemen' },
    { id: 'libya', name: 'Libya' },
  ],
  replay: { heatFrom: '2026-12-02' },
  feed: [
    ...['2026-11-25', '2026-12-04', '2026-12-05', '2026-12-18', '2026-12-21'].map(d =>
      item(d, 'attack', 'Ship attacked'),
    ),
    item('2026-12-19', 'attack', '9 ships attacked'),
    ...['2026-12-01', '2026-12-19', DAY].map(d => item(d, 'base', 'A site: Far fewer bright objects than usual')),
    ...['2026-12-08', '2026-12-19'].map(d => item(d, 'tell', 'Ships go dark')),
    ...['2026-12-03', '2026-12-11', '2026-12-19'].map(d => item(d, 'fire', '19 unusual fires')),
    item('2026-12-15', 'alert', 'Flood'),
  ],
} as unknown as Brief
const square = (fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path fill="${fill}" d="M0 0h8v8H0z"/></svg>`)}`
const picture = (key: string, label: string, url: string) => ({
  key,
  label,
  url,
  bounds: [0, 0, 0, 0] as never,
  date: DAY,
  caption: key === 'viirs' ? 'VIIRS, NOAA-20, 22 Dec' : `Sentinel-2 ${label.toLowerCase()} the fire, 20 Dec`,
})

export function MarkKit({ part, h }: { part: string; h: string }) {
  const kinds = MARKS.filter(k => k !== 'heat')
  return (
    <>
      <h2 className="mb-2 mt-6 eyebrow">Marks, lists and the timeline</h2>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        {[kinds.slice(0, 4), kinds.slice(4)].map((ks, i) => (
          <section key={i} className={part} aria-label={`The pages of marks, ${i + 1}`}>
            <h2 className={h}>M{i + 1} · What a mark's page holds, by kind</h2>
            {ks.map(k => (
              <div key={k} data-mark-kit={k} className="grid gap-3">
                <p className="eyebrow">{k}</p>
                <Body m={marksOf(k, FILES)![0]} files={FILES} brief={BRIEF} go={go} />
              </div>
            ))}
          </section>
        ))}
        <section className={part} aria-label="Pictures and rows of a list">
          <h2 className={h}>M3 · Pictures of heat, rows of a list</h2>
          <Pictures
            images={[picture('a', 'After', square('#7a5a3a')), picture('b', 'Before', square('#5a7a3a'))]}
            seen="scar"
          />
          <Pictures images={[picture('viirs', 'VIIRS', 'data:image/png;base64,')]} />
          <Card title="Reports from ships">
            <MarkRows rows={marksOf('ship', FILES)!.map(m => ({ m }))} first={2} go={go} />
          </Card>
          <Card title="Sites">
            <SiteRows
              rows={
                [
                  {
                    id: 'iran_yazd_missile',
                    name: 'Yazd missile base',
                    kind: 'missile',
                    state: 'out',
                    theatres: ['yemen'],
                    last: DAY,
                  },
                  {
                    id: 'lipetsk',
                    name: 'Lipetsk-2 air base',
                    kind: 'air',
                    state: 'changed',
                    theatres: ['yemen'],
                    last: DAY,
                  },
                ] as never
              }
              brief={BRIEF}
              go={go}
            />
          </Card>
        </section>
        <section className={`${part} lg:col-span-3`} aria-label="The timeline">
          <h2 className={h}>
            M4 · The timeline: open, on a past day of one theatre, folded to a row, and folded with nothing recorded
          </h2>
          {[
            { day: null, th: null, open: true },
            { day: '2026-12-08', th: 'yemen', open: true },
            { day: null, th: null, open: false },
            { day: null, th: 'libya', open: false },
          ].map((s, i) => (
            <div key={i} className={`rounded-r3 border border-line bg-s1 ${s.open ? 'h-[148px]' : 'h-[50px]'}`}>
              <Timeline
                brief={BRIEF}
                day={s.day}
                th={s.th}
                setDay={() => {}}
                fold={{ open: s.open, toggle: () => {}, days: true }}
              />
            </div>
          ))}
        </section>
      </div>
    </>
  )
}
