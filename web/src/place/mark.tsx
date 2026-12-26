/* One mark of the globe as a page in World's right panel (docs/DESIGN.md, "The right panel"): a report from a ship, an aircraft, a warship,
   unusual heat, an official alert, an airport, a sea warning and what radar or a transponder says of other ships. It stands on the place it
   was opened from, at an address of its own (data/marks.ts), and says first what it is, then where it was read and what is near it. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  dayYear,
  emergency,
  parseGen,
  short,
  shortDate,
  useAlerts,
  useLiveMap,
  usePlaces,
  useShips,
  type Brief,
  type LonLat,
  type MapDiversion,
  type Route,
} from '../data/data'
import {
  airportState,
  findMark,
  isLane,
  kindOfMark,
  markName,
  marksOf,
  navyWord,
  nearMark,
  placeOfShip,
  typeOf,
  type LaneKind,
  type Mark,
  type MarkFiles,
} from '../data/marks'
import type { MarkKind } from '../app/address'
import { laneOn, mapNow, marksIn, useLiveLaneMap } from '../data/livelane'
import { fmtAlt, fmtSpeed, fmtTime, usePrefs } from '../app/settings'
import { copernicusUrl, fireImages, worldviewUrl, type SatImage } from '../map/sat'
import { NAME } from '../data/brand'
import { fmtAsOf, Tabs } from '../components/ui'
import { plainDates } from '../pages/ground'
import { Card, CardNote, PlacePage, useHeadFocus } from './page'
import { apart, MarkRows, reach } from './markrows'
import { degrees, Inside, Outside, RowsCard, type Rows } from './rows'

type Go = (r: Route, replace?: boolean) => void
const KIND_WORD: { [K in MarkKind]: string } = {
  ship: 'Ship report',
  air: 'Military aircraft',
  navy: 'Navy or coast guard ship',
  heat: 'Unusual heat',
  alert: 'Official alert',
  airport: 'Airport',
  sea: 'Sea warning',
  flight: 'Airline flight',
  dark: 'Ships gone dark',
  loiter: 'Ship waiting at sea',
  siren: 'Siren or air raid, live',
  hot: 'Fresh heat, live',
  fight: 'Fighting in the news, live',
}
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const fullDate = (d: string) =>
  new Date(d.slice(0, 10) + 'T12:00Z')
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .replace(',', '')

export function MarkPage({
  id,
  brief,
  under,
  go,
  onName,
  onMissing,
  phone = false,
}: {
  id: string
  brief: Brief
  /* the page it stands on, by name, where Back leads when it was opened by a link */
  under: { name: string; to: Route }
  go: Go
  onName: (name: string) => void
  /* its file has no such mark: an aircraft that landed, a report older than 90 days */
  onMissing: () => void
  phone?: boolean
}) {
  const kind = kindOfMark(id)
  const onLane = isLane(kind),
    lane = useLiveLaneMap()
  const live = useLiveMap(!onLane && kind !== 'ship' && kind !== 'alert'),
    ships = useShips(kind === 'ship'),
    alerts = useAlerts(kind === 'alert')
  const q = kind === 'ship' ? ships : kind === 'alert' ? alerts : live
  const files: MarkFiles = {
    live: mapNow(live.data, lane),
    ships: ships.data?.reports,
    alerts: alerts.data?.alerts,
    lane: marksIn(lane),
  }
  /* with the live lane switched off, or its line down, none of its marks is there */
  const hit = findMark(id, files),
    found = hit === undefined && onLane && (!laneOn || lane?.lost) ? null : hit
  /* one that newer data no longer has stays as it was last known while its page is open */
  const known = useRef<Mark | null>(null)
  if (found) known.current = found
  const m = found ?? known.current,
    gone = found === null
  useEffect(() => {
    if (gone && !known.current) onMissing()
  }, [gone])
  const name = m ? markName(m) : KIND_WORD[kind]
  useEffect(() => {
    if (m) onName(name)
  }, [!!m, name])
  const focus = useHeadFocus('mark/' + id)
  return (
    <PlacePage
      data="mark"
      name={name}
      eyebrow={m ? eyebrow(m) : KIND_WORD[kind]}
      sub={m && when(m)}
      section="now"
      onSection={() => {}}
      back={under.to}
      trail={under.to.v === 'brief' ? undefined : [under.name, under.to]}
      go={go}
      phone={phone}
      state={m ? 'ready' : q.isError ? 'failed' : 'loading'}
      error={q.error}
      retry={() => q.refetch()}
      headRef={el => {
        focus.current = el
      }}
    >
      {m && (
        <div data-mark-open={id} className="contents">
          {gone && (
            <p role="status" className="px-1 text-2xs leading-normal text-fg3">
              The newest data no longer has it. This is the last that was known.
            </p>
          )}
          <Body m={m} files={files} brief={brief} go={go} />
        </div>
      )}
    </PlacePage>
  )
}
function eyebrow(m: Mark): string {
  const at =
    m.kind === 'ship'
      ? m.x.where.replace(/^The /, '')
      : m.kind === 'air'
        ? m.x.ct
        : m.kind === 'navy'
          ? (placeOfShip(m.x) ?? m.x.flag)
          : m.kind === 'alert'
            ? m.x.countries.length === 1 && m.x.countries[0].name
            : m.kind === 'airport'
              ? m.x.icao
              : null
  return [m.kind === 'navy' ? navyWord(m.x) : m.kind === 'alert' ? `Official alert` : KIND_WORD[m.kind], at]
    .filter(Boolean)
    .join(', ')
}
/* under the name: the day it is about. A position heard within the hour has its time in the card below. */
function when(m: Mark): ReactNode {
  switch (m.kind) {
    case 'ship':
      return fullDate(m.x.day)
    case 'heat':
      return `${fullDate(m.x.date)}${m.x.time ? `, ${m.x.time.slice(11, 16)} UTC` : ''}${m.x.night ? ', at night' : ''}`
    case 'alert':
      return m.x.date
        ? `${dayYear(m.x.date)}${m.x.until && m.x.until !== m.x.date ? ` to ${dayYear(m.x.until)}` : ''}`
        : null
    case 'airport':
    case 'dark':
      return fullDate(m.x.date)
    case 'flight':
      return `${fullDate(m.x.date)}, ${new Date(m.x.time * 1000).toISOString().slice(11, 16)} UTC`
    case 'sea':
      return m.x.issued && `Issued on ${fullDate(m.x.issued)}`
    case 'loiter':
      return `Since ${fullDate(m.x.start)}`
    default:
      return null
  }
}

/* ---------------------------------------------------------------- the cards */
type BodyProps<K extends MarkKind = MarkKind> = { m: Mark<K>; files: MarkFiles; brief: Brief; go: Go }
export function Body({ m, ...p }: BodyProps) {
  switch (m.kind) {
    case 'ship':
      return <Report m={m} {...p} />
    case 'air':
      return <Aircraft m={m} {...p} />
    case 'navy':
      return <Warship m={m} {...p} />
    case 'heat':
      return <Heat m={m} {...p} />
    case 'alert':
      return <Alert m={m} {...p} />
    case 'airport':
      return <Airport m={m} {...p} />
    case 'sea':
      return <SeaWarning m={m} {...p} />
    case 'flight':
      return <Flight m={m} {...p} />
    case 'dark':
      return <Dark m={m} {...p} />
    case 'loiter':
      return <Loiter m={m} {...p} />
    default:
      return <Now m={m} {...p} />
  }
}
/* a mark of the live lane: what it is, when, where and who says so, and what it can't tell */
function Now({ m }: { m: Mark<LaneKind> }) {
  const { prefs } = usePrefs()
  const x = m.x
  return (
    <>
      <Says text={`${x.line}.`}>{x.note && <CardNote>{x.note}</CardNote>}</Says>
      <RowsCard
        title="Where this is from"
        rows={[
          [m.kind === 'siren' ? 'Since' : 'Time', <span className="num">{fmtAsOf(x.t, prefs.tz)}</span>],
          ...x.facts,
          position(x.ll, m.kind === 'siren' && !x.id.startsWith('tz-') ? 0 : 2),
          ['Source', x.url && /^https?:/.test(x.url) ? <Outside href={x.url}>{x.src}</Outside> : x.src],
        ]}
      />
    </>
  )
}
/* what it is, in a sentence, with anything else that belongs to it under that */
const Says = ({ text, children }: { text: ReactNode; children?: ReactNode }) => (
  <Card id="says">
    {text && <p className="font-serif text-md leading-snug text-fg [text-wrap:pretty]">{text}</p>}
    {children}
  </Card>
)
/* the name of the country whose flag a ship flies, which the sources give as three letters */
function useFlag(code: string | undefined): string | undefined {
  const places = usePlaces(!!code).data?.places
  return code && (places?.find(p => p.k === 'c' && p.id === code.toLowerCase())?.n ?? code)
}
/* "Nov. 30, 2026", as the fleet tracker writes it, in the app's own form */
const sayDate = (s: string) => {
  const t = new Date(`${s} 12:00 UTC`)
  return isNaN(+t) ? s : dayYear(t.toISOString().slice(0, 10))
}
const position = (ll: LonLat, places?: number) =>
  ['Position', <span className="num">{degrees(ll, places)}</span>] as const
/* the theatre it lies in, where it lies in one that is on the list */
const theatreRow = (id: string | undefined, brief: Brief, go: Go) => {
  const t = id && [...brief.theatres, ...(brief.newer ?? [])].find(t => t.id === id)
  return (
    t &&
    ([
      'Theatre',
      <Inside to={{ v: 'theatre', id: t.id }} go={go}>
        {short(t.name)}
      </Inside>,
    ] as const)
  )
}
/* the others of its kind around it, the closest first unless the page gives an order */
function Near<K extends MarkKind>({
  m,
  files,
  miles,
  title,
  none,
  all,
  sort,
  sub,
  note,
  go,
}: {
  m: Mark<K>
  files: MarkFiles
  miles: number
  title: (within: string) => string
  none: string
  all: (n: number) => string
  sort?: (a: [Mark<K>, number], b: [Mark<K>, number]) => number
  sub?: (m: Mark<K>) => string
  note?: ReactNode
  go: Go
}) {
  const { units } = usePrefs().prefs
  const rows = nearMark(m, marksOf(m.kind as K, files) ?? [], miles)
  if (sort) rows.sort(sort)
  return (
    <Card id="near" title={title(reach(miles, units))} figure={rows.length > 1 ? `${rows.length}` : undefined}>
      {rows.length ? (
        <MarkRows
          rows={rows.map(([o, d]) => ({ m: o as Mark, end: apart(d, units), sub: sub?.(o) }))}
          all={all(rows.length)}
          go={go}
        />
      ) : (
        <p className="text-xs text-fg2">{none}</p>
      )}
      {note && <CardNote>{note}</CardNote>}
    </Card>
  )
}

/* ---------------------------------------------------------------- a report from a ship */
function Report({ m, files, brief, go }: BodyProps<'ship'>) {
  const { x } = m
  return (
    <>
      <Says text={x.text}>
        <CardNote>In the words of UKMTO, the UK Navy's shipping office, which takes reports from ships.</CardNote>
      </Says>
      <RowsCard
        title="The report"
        rows={[
          ['Where', cap(x.where)],
          position(x.ll, x.approx ? 1 : 2),
          !!x.approx && [
            'Its place',
            'Approximate. The position given did not fit the words, so it stands where the words say.',
          ],
          theatreRow(x.theatre, brief, go),
          x.lane && [
            'Sea lane',
            <Inside to={{ v: 'lane', id: x.lane }} go={go}>
              Ships through it, and its other reports
            </Inside>,
          ],
          ['Number', `${x.n} of ${x.day.slice(0, 4)}`],
          ['Source', <Outside href={x.url}>UKMTO, recent incidents</Outside>],
        ]}
      />
      <Near
        m={m}
        files={files}
        miles={150}
        title={w => `Other reports within ${w}`}
        none="No other report from there in the last 90 days."
        all={n => `All ${n} reports`}
        sort={(a, b) => b[0].x.day.localeCompare(a[0].x.day)}
        note="The last 90 days, the newest first. Ivory is an attack, grey a threat or a warning."
        go={go}
      />
    </>
  )
}

/* ---------------------------------------------------------------- an aircraft */
/* what each class of military aircraft does, in a line a reader without aviation knowledge can follow */
const ROLE: Record<string, [string, string]> = {
  tanker: [
    'Air-to-air refuelling',
    'A tanker: it refuels other aircraft in flight, so fighters and bombers can reach further. Tankers moving forward often come before air operations.',
  ],
  isr: [
    'Surveillance',
    'A surveillance aircraft: it watches, listens to radio and radar signals, or maps the ground from a distance. Where it flies shows where attention is.',
  ],
  fighter: [
    'Fighter or strike',
    'A fighter or strike jet. Most fly with their transponder off, so the few seen here are a small part of what is flying.',
  ],
  lift: [
    'Military transport',
    'A military transport: it carries troops, vehicles and supplies. A run of transports into a region is how forces are moved in.',
  ],
  bomber: [
    'Bomber',
    'A bomber: it carries long-range weapons. Bomber flights near a theatre are often a deliberate show of force.',
  ],
  uav: [
    'Drone',
    'A large military drone, flown remotely, for surveillance or strike. It can stay up for a day or more.',
  ],
  heli: ['Helicopter', 'A military helicopter: transport, rescue, anti-submarine patrol or attack.'],
  other: [
    'Military or government',
    'A military or government aircraft: a trainer, a transport for officials, or one with a special task.',
  ],
}
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
const heading = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
function Aircraft({ m, files, brief, go }: BodyProps<'air'>) {
  const { x } = m,
    { units, tz } = usePrefs().prefs,
    [role, says] = ROLE[x.class] || ROLE.other
  const at = files.live && fmtTime(parseGen(files.live.generated), tz)
  const type = typeOf(x)
  const flying = [
    typeof x.alt === 'number' && `at ${fmtAlt(x.alt, units)}`,
    x.gs != null && fmtSpeed(x.gs, units),
    x.trk != null && `heading ${heading(x.trk)}`,
  ].filter(Boolean)
  return (
    <>
      <Says text={says}>
        {emergency(x) && (
          <p className="mt-2 text-xs font-medium text-fg">It is sending an emergency code{x.sq ? `, ${x.sq}` : ''}.</p>
        )}
        {x.rt && <p className="mt-2 text-xs leading-snug text-fg2">{cap(x.rt)}.</p>}
      </Says>
      <RowsCard
        title="The aircraft"
        rows={[
          ['What it does', role],
          type && ['Type', x.t && x.t !== type ? `${type} (${x.t})` : type],
          x.o && ['Flown by', x.o],
          x.ct && !x.o?.startsWith(x.ct) && ['Registered', x.ct],
          x.r && ['Tail number', x.r],
          flying.length > 0 && ['Flying', cap(flying.join(', '))],
          position(x.ll, 2),
          at && ['Heard', `In the hour before ${at}`],
          theatreRow(x.th, brief, go),
          [
            'Source',
            x.hex ? (
              <Outside href={`https://globe.adsb.lol/?icao=${x.hex}`}>adsb.lol, where it can be followed</Outside>
            ) : (
              'adsb.lol'
            ),
          ],
        ]}
      />
      <Near
        m={m}
        files={files}
        miles={400}
        title={w => `Others within ${w}`}
        none="No other military aircraft heard near it."
        all={n => `All ${n} aircraft`}
        note="Volunteers' receivers hear only aircraft that say where they are, and have gaps over the sea and at war."
        go={go}
      />
    </>
  )
}

/* ---------------------------------------------------------------- a warship */
function Warship({ m, files, brief, go }: BodyProps<'navy'>) {
  const { x } = m,
    { units } = usePrefs().prefs
  /* the US Navy's own list names a region; any other is heard over its transponder */
  const listed = !!x.tx,
    region = placeOfShip(x)
  const says = listed
    ? x.tx!.replace(/^US Navy photo\s*/, '')
    : `${/^law/i.test(x.g ?? '') ? 'A coast guard or police ship' : 'A navy ship'}${x.flag ? ` of ${x.flag}` : ''} that sends its position${x.dest ? `, bound for ${sentence(x.dest)}` : ''}.`
  return (
    <>
      <Says text={says}>
        <CardNote>
          {listed
            ? 'Its place is approximate: the US Navy names a region, not a position. The list is updated once a week.'
            : 'Most warships keep their transponder off, so the ones shown are few of those at sea.'}
        </CardNote>
      </Says>
      <RowsCard
        title="The ship"
        rows={[
          ['Kind', x.g && !listed ? x.g.replace(/\s*\(.*\)$/, '') : navyWord(x)],
          x.flag && ['Flag', x.flag],
          region && ['Region', region],
          !listed && position(x.ll, 2),
          !listed && x.spd != null && ['Speed', x.spd < 0.5 ? 'Not moving' : fmtSpeed(x.spd, units)],
          x.d && [
            'As of',
            listed ? sayDate(x.d) : x.d === 'live' ? 'The last half hour' : cap(x.d.replace(/\bh ago/, 'hours ago')),
          ],
          theatreRow(x.th, brief, go),
          [
            'Source',
            x.u ? (
              <Outside href={x.u}>USNI News, fleet tracker</Outside>
            ) : (
              (x.note ?? '')
                .replace(/^AIS (position )?from /, 'Transponders, from ')
                .replace(/, collected.*$|\.$/, '') || 'Transponders'
            ),
          ],
        ]}
      />
      <Near
        m={m}
        files={files}
        miles={400}
        title={w => `Others within ${w}`}
        none="No other navy or coast guard ship is shown near it."
        all={n => `All ${n} ships`}
        go={go}
      />
    </>
  )
}
const sentence = (s: string) => cap(s.toLowerCase())

/* ---------------------------------------------------------------- unusual heat */
function Heat({ m, files, brief, go }: BodyProps<'heat'>) {
  const { x } = m
  return (
    <>
      <Says text={plainDates(x.why)}>
        <p className="mt-3 flex items-baseline gap-2">
          <b className="num text-xl font-medium leading-none tracking-tighter text-fg">
            {x.mw < 10 ? x.mw.toFixed(1).replace(/\.0$/, '') : Math.round(x.mw)}
          </b>
          <span className="text-2xs text-fg3">megawatts of heat, as the satellite measured it</span>
        </p>
      </Says>
      <Pictures key={m.id} images={fireImages(x)} seen={x.images?.v} />
      <RowsCard
        title="Where and when"
        rows={[
          x.site && ['Near', x.site],
          position(x.ll),
          theatreRow(x.theatre, brief, go),
          ['Stands out', `${x.score} of 100`],
          ['Source', <Outside href={worldviewUrl(x.ll, x.date)}>NASA, the satellite's own view</Outside>],
          [
            'Look closer',
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              <Outside href={copernicusUrl(x.ll, x.date)}>Sentinel-2</Outside>
              <Outside href={copernicusUrl(x.ll, x.date, '6-SWIR')}>Infrared, for burnt ground</Outside>
            </span>,
          ],
        ]}
      />
      <Near
        m={m}
        files={files}
        miles={50}
        title={w => `Other heat within ${w}`}
        none="No other heat near it in the days kept."
        all={n => `All ${n} places`}
        sort={(a, b) => b[0].x.date.localeCompare(a[0].x.date) || b[0].x.mw - a[0].x.mw}
        go={go}
      />
    </>
  )
}
const SCAR: Record<string, string> = {
  scar: 'Sentinel-2 shows burnt ground here afterwards.',
  none: 'Sentinel-2 shows no burnt ground here afterwards.',
}
/* one picture at a time, with a ring round the place; the close-ups come first where the imagery check made them */
export function Pictures({ images, seen }: { images: SatImage[]; seen?: string }) {
  const [key, setKey] = useState(images[0].key),
    [bad, setBad] = useState<string[]>([])
  const i = images.find(x => x.key === key) ?? images[0],
    wide = i.key === 'viirs'
  return (
    <Card id="picture">
      <figure>
        <div className="relative aspect-square overflow-hidden rounded-r2 bg-s3">
          {bad.includes(i.key) ? (
            <p className="grid h-full place-items-center px-6 text-center text-xs text-fg2">
              This picture did not load. The links below open the same place.
            </p>
          ) : (
            <>
              <img
                key={i.key}
                src={i.url}
                alt={i.caption}
                onError={() => setBad(b => [...b, i.key])}
                className="ww-fade h-full w-full object-cover"
              />
              <i
                aria-hidden
                className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sel ${wide ? 'h-8 w-8' : 'h-16 w-16'}`}
              />
            </>
          )}
        </div>
        {images.length > 1 && (
          <div className="mt-2">
            <Tabs
              variant="seg"
              size="sm"
              label="Which picture"
              value={i.key}
              onChange={setKey}
              tabs={images.map(x => [x.key, x.label === 'VIIRS' ? 'That day' : x.label] as const)}
            />
          </div>
        )}
        <figcaption>
          <CardNote>
            {i.caption}. {wide ? '26 km' : '2.5 km'} across, the place in the middle.{' '}
            {seen && SCAR[seen] ? `${SCAR[seen]} ` : ''}
            {wide ? 'From NASA GIBS.' : 'Contains modified Copernicus Sentinel data.'}
          </CardNote>
        </figcaption>
      </figure>
    </Card>
  )
}

/* ---------------------------------------------------------------- an official alert */
function Alert({ m, files, go }: BodyProps<'alert'>) {
  const { x } = m
  /* one notice about several countries is a mark on the capital of each */
  const same = x.id ? (files.alerts ?? []).filter(a => a.id === x.id) : [],
    lands = [...new Map([x, ...same].flatMap(a => a.countries).map(c => [c.id, c])).values()]
  const Agency = AGENCY[x.source] ?? x.source
  return (
    <>
      <Says
        text={
          x.lines.length
            ? x.lines.map(l => cap(l.replace(/\.$/, ''))).join('. ') + '.'
            : `${ALERT_SAYS[x.kind] ?? cap(x.kind)}${x.level ? `, rated ${levelSay(x.level)} by ${x.source}` : ''}.`
        }
      >
        <CardNote>
          The agency's own report, not a {NAME} judgement.{' '}
          {x.at === 'country'
            ? 'It names a country, not a place, so the mark stands on the capital.'
            : `The mark stands where ${x.source} puts it.`}
        </CardNote>
      </Says>
      <RowsCard
        title="Who says so"
        rows={[
          ['Kind', cap(x.kind)],
          x.level && ['Its level', cap(levelSay(x.level))],
          lands.length > 0 && [
            lands.length === 1 ? 'Country' : 'Countries',
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              {lands.map(c => (
                <Inside key={c.id} to={{ v: 'country', id: c.id }} go={go}>
                  {c.name}
                </Inside>
              ))}
            </span>,
          ],
          x.at === 'event' && position(x.ll, 2),
          ['Agency', Agency],
          ['Source', <Outside href={x.url}>Read {x.source}'s report</Outside>],
        ]}
      />
    </>
  )
}
const AGENCY: Record<string, string> = {
  USGS: 'US Geological Survey',
  GDACS: 'Global Disaster Alert and Coordination System, of the UN and the EU',
  WHO: 'World Health Organization',
  IODA: 'Internet Outage Detection and Analysis, at Georgia Tech',
}
const ALERT_SAYS: Record<string, string> = {
  earthquake: 'An earthquake',
  flood: 'A flood',
  'tropical cyclone': 'A tropical cyclone',
  wildfire: 'A wildfire',
  volcano: 'Volcanic activity',
  drought: 'A drought',
  outbreak: 'An outbreak of disease that WHO has published a notice on',
  'internet outage': 'An internet outage',
}
/* "PAGER green" is the USGS's estimate of harm; GDACS has a colour alone */
const levelSay = (l: string) => (l.startsWith('PAGER ') ? `${l.slice(6)} for likely harm` : l.toLowerCase())

/* ---------------------------------------------------------------- an airport */
function Airport({ m, files, brief, go }: BodyProps<'airport'>) {
  const { x } = m,
    usual = Math.round(x.usual),
    low = airportState(x) === 2
  const share = usual ? x.departures / usual : 1
  const here = (d: MapDiversion) => [d.from, d.planned, d.landed].includes(x.icao)
  const flights = (marksOf('flight', files) ?? []).filter(f => here(f.x)).sort((a, b) => b.x.time - a.x.time)
  const bar = (label: string, n: number, colour: string) => (
    <div className="grid grid-cols-[84px_minmax(0,1fr)_36px] items-center gap-3 text-xs">
      <span className="text-fg3">{label}</span>
      <span aria-hidden className="h-2 overflow-hidden rounded-full bg-z0">
        <i
          className={`block h-full rounded-full ${colour}`}
          style={{ width: `${(100 * n) / Math.max(1, usual, x.departures)}%` }}
        />
      </span>
      <b className="num text-right font-medium text-fg">{n}</b>
    </div>
  )
  return (
    <>
      <Says
        text={
          low
            ? `Far fewer flights left than usual: ${Math.round(100 * share)} in every 100.`
            : share < 0.85
              ? 'Fewer flights left than usual.'
              : share > 1.15
                ? 'More flights left than usual.'
                : 'About as many flights left as usual.'
        }
      >
        <div data-departures className="mt-3 grid gap-2">
          {bar(shortDate(x.date), x.departures, low ? 'bg-z3' : 'bg-fg2')}
          {bar('Usually', usual, 'bg-edge')}
        </div>
        <CardNote className="mt-3">
          Airline departures heard on that day, against a day of the four weeks before. Not yet tested on past events,
          so it stays out of every score.
        </CardNote>
      </Says>
      <RowsCard
        id="week"
        title="The seven days to then"
        rows={[
          ['Turned away', x.divertedAway ? `${plural(x.divertedAway, 'flight')} landed elsewhere instead` : 'None'],
          ['Taken in', x.divertedIn ? `${plural(x.divertedIn, 'flight')} meant for another airport` : 'None'],
          ['Turned back', x.turnbacks ? `${plural(x.turnbacks, 'flight')} came back after taking off` : 'None'],
          ['Held', x.holds ? `${plural(x.holds, 'flight')} circled before landing` : 'None'],
          x.bizjets > 0 && [
            'Private jets',
            `${x.bizjets} left${x.bizjetsOut ? `, ${x.bizjetsOut} of them abroad` : ''}`,
          ],
        ]}
      />
      {flights.length > 0 && (
        <Card id="flights" title="Flights that did not go to plan" figure={`${flights.length}`}>
          <MarkRows
            rows={flights.map(f => ({ m: f, sub: route(f.x), end: shortDate(f.x.date) }))}
            all={`All ${flights.length} flights`}
            go={go}
          />
        </Card>
      )}
      <RowsCard
        id="where"
        title="Where it is"
        rows={[
          position(x.ll),
          theatreRow(x.theatre, brief, go),
          ['Source', <Outside href="https://adsb.lol/">adsb.lol, a day behind</Outside>],
        ]}
      />
    </>
  )
}
const route = (d: MapDiversion) =>
  d.kind === 'turnback' ? `From ${d.from}` : `From ${d.from} to ${d.planned || 'another airport'}`

/* ---------------------------------------------------------------- a flight that did not go to plan */
function Flight({ m, files, brief, go }: BodyProps<'flight'>) {
  const { x } = m
  const airports = marksOf('airport', files) ?? []
  const airport = (icao: string) => airports.find(a => a.x.icao === icao),
    called = (icao: string) => airport(icao)?.x.name ?? icao
  const at = (icao: string) => {
    const a = airport(icao)
    return a ? (
      <Inside to={{ v: 'mark', id: a.id }} go={go}>
        {a.x.name}
      </Inside>
    ) : (
      icao
    )
  }
  return (
    <>
      <Says
        text={
          x.kind === 'turnback'
            ? `It took off from ${called(x.from)} and landed back there.`
            : `Flying from ${called(x.from)}${x.planned ? ` to ${called(x.planned)}` : ''}, it came down towards ${x.planned ? 'it' : 'its airport'} and landed at ${called(x.landed)} instead.`
        }
      >
        <CardNote>
          One flight that turns back is often a fault or the weather. Several on one day are worth a look.
        </CardNote>
      </Says>
      <RowsCard
        title="The flight"
        rows={[
          ['Call sign', x.call],
          x.type && ['Type', x.type],
          ['From', at(x.from)],
          x.kind !== 'turnback' && x.planned && ['Bound for', at(x.planned)],
          ['Landed at', at(x.landed)],
          theatreRow(x.theatre, brief, go),
          ['Source', <Outside href="https://adsb.lol/">adsb.lol, a day behind</Outside>],
        ]}
      />
    </>
  )
}

/* ---------------------------------------------------------------- a sea warning */
function SeaWarning({ m, files, brief, go }: BodyProps<'sea'>) {
  const { x } = m
  return (
    <>
      <Card id="says" title="The warning, in full">
        <p className="text-xs leading-normal text-fg [overflow-wrap:anywhere]">{x.text}</p>
        <CardNote>
          Sent to ships at sea, in the form they read it in. It marks where firing, launches or other danger is
          expected, not that it has happened.
        </CardNote>
      </Card>
      <RowsCard
        title="Where and when"
        rows={[
          ['Number', x.id],
          x.issued && ['Issued', dayYear(x.issued)],
          position(x.ll, 2),
          theatreRow(x.theatre, brief, go),
          ['Source', <Outside href="https://msi.nga.mil/NavWarnings">US sea warnings (NGA)</Outside>],
        ]}
      />
      <Near
        m={m}
        files={files}
        miles={400}
        title={w => `Other warnings within ${w}`}
        none="No other warning is in force near it."
        all={n => `All ${n} warnings`}
        go={go}
      />
    </>
  )
}

/* ---------------------------------------------------------------- ships that hide, and ships that wait */
const gfw = [
  'Source',
  <Outside href="https://globalfishingwatch.org/map">Global Fishing Watch, about five days behind</Outside>,
] as const
function Dark({ m, files, brief, go }: BodyProps<'dark'>) {
  const { x } = m
  return (
    <>
      <Says
        text={`Radar saw ${x.count === 1 ? 'a ship' : 'ships'} in this square, 10 km across, that sent no position.`}
      >
        <CardNote>
          Ships that hide where they go look like this, and so do boats too small to need a transponder. One radar pass,
          not a watch over the day.
        </CardNote>
      </Says>
      <RowsCard
        title="Where and when"
        rows={[['Seen', dayYear(x.date)], position(x.ll, 1), theatreRow(x.theatre, brief, go), gfw] satisfies Rows}
      />
      <Near
        m={m}
        files={files}
        miles={100}
        title={w => `Others within ${w}`}
        none="No other ship without a transponder was seen near it."
        all={n => `All ${n} squares`}
        go={go}
      />
    </>
  )
}
/* Global Fishing Watch's kinds of vessel, in words */
const WAITING: Record<string, string> = {
  other_non_fishing: 'Not a fishing or cargo ship',
  gear: 'Fishing gear with a transponder',
  seismic_vessel: 'Survey ship',
  insufficient_data: 'Not known',
  inactive: 'Not known',
}
function Loiter({ m, files, brief, go }: BodyProps<'loiter'>) {
  const { x } = m
  const flag = useFlag(x.flag)
  return (
    <>
      <Says text={`It slowed or drifted at sea for ${plural(x.hours, 'hour')}.`}>
        <CardNote>
          Ships that pass cargo to one another, or wait out a threat, look like this. So does one that waits for a place
          in port.
        </CardNote>
      </Says>
      <RowsCard
        title="The ship"
        rows={[
          ['Kind', WAITING[x.type] ?? cap(x.type.replace(/_/g, ' '))],
          flag && ['Flag', flag],
          ['Began', `${dayYear(x.start.slice(0, 10))}, ${x.start.slice(11, 16)} UTC`],
          position(x.ll, 2),
          theatreRow(x.theatre, brief, go),
          gfw,
        ]}
      />
      <Near
        m={m}
        files={files}
        miles={50}
        title={w => `Others within ${w}`}
        none="No other ship waited near it."
        all={n => `All ${n} ships`}
        go={go}
      />
    </>
  )
}
