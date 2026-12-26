/* The live card (docs/DESIGN.md, "The live lane"): what happened in the last minutes, above the counts of the week. Four things at a
   glance, then what instruments and authorities said, and what the newspapers wrote, each with its source and its age. It says how old
   it is, which feeds are down, and that official alert apps come first. With the lane switched off it is not drawn at all. */
import { useEffect, useMemo, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import {
  ago,
  feedsSay,
  glance,
  laneOn,
  split,
  storm,
  useLiveLane,
  type FeedState,
  type Item,
  type Lane,
} from '../data/livelane'
import { fmtTime, usePrefs } from '../app/settings'
import { short, type Brief } from '../data/data'
import { Tabs } from '../components/ui'
import { Card, CardNote, Fold } from '../place/page'
import { Outside } from '../place/rows'

/* the ages on the card move while it is open */
function useNow(every: number) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(i)
  }, [every])
  return now
}
/* the card stands over Today's counts, so it says little until it is asked for more */
const FIRST = 3
type Tab = 'told' | 'written'
const TABS = [
  ['told', 'Events'],
  ['written', 'Headlines'],
] as const

export function LiveCard({ brief, th }: { brief: Brief; th?: string }) {
  const lane = useLiveLane(),
    now = Math.max(useNow(10_000), lane?.heard ?? 0)
  return laneOn ? <LiveBox lane={lane} now={now} brief={brief} th={th} /> : null
}
export function LiveBox({ lane, now, brief, th }: { lane: Lane | null; now: number; brief: Brief; th?: string }) {
  const [tab, setTab] = useState<Tab>('told')
  const both = useMemo(() => lane && split(lane.live.items, th), [lane, th])
  /* a theatre with nothing to tell has no card: World's says how the feeds do */
  if (th && !both?.told.length && !both?.written.length) return null
  const rows = both?.[tab] ?? []
  const name = (id?: string) => {
    const t = !th && id ? [...brief.theatres, ...(brief.newer ?? [])].find(t => t.id === id) : null
    return t ? short(t.name) : ''
  }
  return (
    <Card id="live">
      <Head lane={lane} now={now} />
      {lane && !th && !lane.lost && (
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
          {glance(lane.live, now).map(g => (
            <div key={g.id} data-glance={g.id} className="min-w-0">
              <dt className="text-2xs text-fg3">{g.name}</dt>
              <dd className={`text-xs leading-snug ${g.hot ? 'font-medium text-fg' : 'text-fg2'}`}>
                {g.hot && g.id === 'sirens' && (
                  <i aria-hidden className="mr-1 inline-block h-2 w-2 rounded-full bg-crit align-baseline" />
                )}
                {g.says}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {lane && !th && !lane.lost && storm(lane.live) && (
        <p data-storm className="mt-2 text-xs leading-snug text-fg2">
          {storm(lane.live)}
        </p>
      )}
      {lane && (
        <div className="mt-3 border-t border-line pt-2">
          <Tabs tabs={TABS} value={tab} onChange={setTab} label="What the live list shows" variant="seg" size="sm" />
          {rows.length ? (
            <>
              <Rows items={rows.slice(0, FIRST)} now={now} lost={!!lane.lost} name={name} />
              {rows.length > FIRST && (
                <Fold name="live" closed={`All ${rows.length}, from two days`} open={`Show only the newest ${FIRST}`}>
                  {() => <Rows items={rows.slice(FIRST)} now={now} lost={!!lane.lost} name={name} />}
                </Fold>
              )}
            </>
          ) : (
            <p className="mt-2 text-xs text-fg2">
              {tab === 'told' ? 'No event told in two days.' : 'No headline about a war in the last day.'}
            </p>
          )}
        </div>
      )}
      {!th && <Foot lane={lane} now={now} />}
    </Card>
  )
}
function Head({ lane, now }: { lane: Lane | null; now: number }) {
  const { prefs } = usePrefs()
  const s = lane ? Math.round((now - lane.heard) / 1000) : 0
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="flex items-center gap-2 text-sm font-medium leading-tight text-fg">
        <i
          aria-hidden
          className={`h-[7px] w-[7px] rounded-full ${lane && !lane.lost ? 'bg-ok' : 'border-[1.5px] border-fg3'}`}
        />
        Live
      </h2>
      <span className="num shrink-0 whitespace-nowrap text-2xs text-fg3" role="status">
        {!lane
          ? 'Connecting'
          : lane.lost
            ? `Line down since ${fmtTime(new Date(lane.heard), prefs.tz)}`
            : s < 60
              ? 'Heard within a minute'
              : `Heard ${ago(new Date(lane.heard).toISOString(), now)} ago`}
      </span>
    </div>
  )
}
function Rows(p: { items: Item[]; now: number; lost: boolean; name: (th?: string) => string }) {
  return (
    <ul className="mt-1">
      {p.items.map(i => (
        <Row key={i.id} i={i} now={p.now} lost={p.lost} where={p.name(i.th)} />
      ))}
    </ul>
  )
}
const DOT = { 3: 'bg-crit', 2: 'bg-z3', 1: 'bg-fg3' } as const
function Row({ i, now, lost, where }: { i: Item; now: number; lost: boolean; where: string }) {
  const words = i.kind === 'headline' || i.kind === 'report'
  /* a full dot is for now: ten minutes for a siren, an hour for the rest, and nothing once the line has fallen */
  const old = lost || i.end || now - Date.parse(i.t) > (i.kind === 'siren' ? 6e5 : 36e5)
  const said = [
      where,
      i.src + (i.party ? `, ${i.party}` : ''),
      i.end && `ended ${ago(i.end, now)}${ago(i.end, now) === 'just now' ? '' : ' ago'}`,
    ]
      .filter(Boolean)
      .join(' · '),
    cut = said.lastIndexOf(' ') + 1
  const url = i.url && /^https?:\/\//.test(i.url) ? i.url : undefined
  const body = (
    <>
      {!words && (
        <i
          aria-hidden
          className={`mt-2 h-2 w-2 justify-self-center rounded-full ${old ? 'border border-fg3' : DOT[i.sev ?? 1]}`}
        />
      )}
      <span className="min-w-0">
        <span className="block leading-snug text-fg [overflow-wrap:anywhere]">{i.title}</span>
        <span className="block text-2xs leading-snug text-fg3">
          {said.slice(0, cut)}
          {/* the arrow stays with the last word */}
          <span className="whitespace-nowrap">
            {said.slice(cut)}
            {url && <ExternalLink size={10} className="ml-1 inline" aria-hidden />}
          </span>
        </span>
      </span>
      <time dateTime={i.t} className="num whitespace-nowrap text-2xs leading-5 text-fg3">
        {ago(i.t, now)}
      </time>
    </>
  )
  const grid = `-mx-2 grid min-h-8 items-start gap-2 rounded-r2 px-2 py-1 text-xs pointer-coarse:min-h-11 ${words ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-[10px_minmax(0,1fr)_auto]'}`
  return (
    <li data-live={i.kind} className="border-t border-line first:border-0">
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className={`${grid} transition-colors duration-hover hover:bg-s3`}
        >
          {body}
        </a>
      ) : (
        <div className={grid}>{body}</div>
      )}
    </li>
  )
}
/* one feed: its name, when it was last read and, on Data health, who it is from */
const FeedRow = ({ f, now, from }: { f: FeedState; now: number; from?: boolean }) => {
  const a = f.ok && ago(f.ok, now)
  return (
    <li className="flex justify-between gap-3 text-2xs text-fg2">
      <span className="min-w-0">
        {f.label}
        {from && f.url && (
          <span className="block">
            <Outside href={f.url}>{f.src}</Outside>
          </span>
        )}
      </span>
      <span className="num shrink-0 text-fg3">
        {f.status === 'down' && a === 'just now'
          ? 'only partly read'
          : `${f.status}, ${a ? `read ${a}${a === 'just now' ? '' : ' ago'}` : 'not read yet'}`}
      </span>
    </li>
  )
}
function Foot({ lane, now }: { lane: Lane | null; now: number }) {
  const f = lane && !lane.lost ? feedsSay(lane.live.feeds) : null
  return (
    <div className="mt-2 border-t border-line pt-2">
      {f && f.not.length > 0 && (
        <Fold
          name="live-feeds"
          closed={`${f.live} of ${f.of} feeds live. What is late or down`}
          open={`${f.live} of ${f.of} feeds live. Hide the others`}
        >
          {() => (
            <ul className="mt-1 grid gap-1">
              {f.not.map(x => (
                <FeedRow key={x.id} f={x} now={now} />
              ))}
            </ul>
          )}
        </Fold>
      )}
      <CardNote className="mt-1">
        {f && !f.not.length && `All ${f.of} feeds live. `}It can be late or wrong, and it moves no level. In danger,
        follow the official alert app first.
      </CardNote>
    </div>
  )
}

/* every live feed on Data health, as a source of its own */
export function LiveFeeds() {
  const lane = useLiveLane(),
    now = Math.max(useNow(10_000), lane?.heard ?? 0)
  if (!laneOn) return null
  const f = lane && feedsSay(lane.live.feeds)
  return (
    <Card id="live-feeds" title="Live feeds" figure={f && !lane.lost ? `${f.live} of ${f.of} live` : undefined}>
      {!lane ? (
        <p className="text-xs text-fg2">Connecting to the live lane.</p>
      ) : lane.lost ? (
        <p className="text-xs text-fg2">
          The live lane has said nothing for {ago(new Date(lane.heard).toISOString(), now)}.
        </p>
      ) : (
        <ul className="grid gap-2">
          {lane.live.feeds
            .filter(x => x.status !== 'off')
            .map(x => (
              <FeedRow key={x.id} f={x} now={now} from />
            ))}
        </ul>
      )}
      <CardNote>These run beside the half-hourly data and move no level.</CardNote>
    </Card>
  )
}
