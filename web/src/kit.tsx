import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { GroupBars } from './watch'
import { NowMark, Tag } from './ui'
import { GRADE_WORD, gradeClass, type Grade } from './grade'
import { StatusBar } from './health'
import { Pane, Pager, usePager, Drawer, DrawerClose, LightPanel, ScoreTile, StatusFilter, ContactSheet, CoachMark, Segs, Keys, type SheetTile } from './pane'
import type { Tell } from './data'

/* The component kit: the eight shared parts of "one screen per question", live, beside the small parts they are built from.
   Open any page with ?kit; the switch at the top shows every part in both themes. Each part here is the same component the pages use, fed sample data. */
const WIRES: [string, string][] = [['emb', 'Embassy drawdown'], ['adv', 'Advisories raised'], ['air', 'Airliners thin out'], ['tank', 'Tankers forward'],
  ['asp', 'Airspace closed'], ['sea', 'Sea firing warnings'], ['wave', 'Strike waves'], ['base', 'Bases emptying']]
const DAYS = ['Thu 26', 'Fri 27', 'Sat 28', 'Sun 29', 'Mon 30', 'Tue 1', 'Today']
const SHEET: { label: string; tiles: SheetTile[] }[] = [
  { label: 'Iran', tiles: Array.from({ length: 12 }, (_, i) => ({ id: `i${i}`, name: `Iran base ${i + 1}`, ring: i < 2 ? 'var(--crit)' : i < 4 ? 'var(--z2)' : undefined, dashed: i > 9 })) },
  { label: 'Ukraine', tiles: Array.from({ length: 8 }, (_, i) => ({ id: `u${i}`, name: `Ukraine base ${i + 1}`, ring: i === 0 ? 'var(--z3)' : undefined, dashed: i > 6 })) },
]

export default function Kit() {
  const [lit, setLit] = useState<string[]>(['air'])
  const tells: Tell[] = WIRES.map(([id, name]) => ({ id, name, on: lit.includes(id), date: null, says: '', cases: '', record: null }))
  const rows = Array.from({ length: 23 }, (_, i) => `Row ${i + 1}`)
  const p = usePager(rows, 5)
  const [day, setDay] = useState(DAYS.length - 1)
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<string | null>(null)
  const [pick, setPick] = useState<string | null>('i0')
  const [coach, setCoach] = useState(false)
  const [seg, setSeg] = useState<'a' | 'b'>('a')
  const [theme, setTheme] = useState<'dark' | 'light'>(() => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
  const part = 'flex min-h-[220px] flex-col gap-2 rounded-r3 border border-line bg-s1 p-3.5'
  const h = 'eyebrow'
  return (
    <div className="h-full overflow-y-auto bg-bg p-6 text-fg">
      <div className="mx-auto max-w-[1180px]">
        <div className="mb-4 flex items-baseline justify-between gap-4"><h1 className="text-[20px] font-semibold">Component kit</h1><span className="flex items-center gap-4"><Segs label="Theme" value={theme} onChange={k => { setTheme(k); document.documentElement.dataset.theme = k }} items={[['dark', 'Dark'], ['light', 'Light']]} /><a href="./" className="lnk text-[12.5px]">Back to WarWatch</a></span></div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-3">
          <section className={part} aria-label="Pane"><h2 className={h}>1 · Pane</h2>
            <Pane title="Watched bases" aside="changed first" foot={<Keys items={[[['←', '→'], 'page']]} />} className="h-[170px]"><p className="text-[12.5px] text-fg2">A titled box with an aside and a foot. Its body fills the rest and never grows the page.</p></Pane></section>

          <section className={part} aria-label="Pager and day stepper"><h2 className={h}>2 · Pager and day stepper</h2>
            <ul className="grid gap-1">{p.slice.map(r => <li key={r} className="rounded-r1 bg-s2 px-2 py-1 text-[12.5px]">{r}</li>)}</ul>
            <Pager {...p} label="rows" dots keys />
            <div className="mt-1 flex items-center gap-2 text-[12.5px]"><button aria-label="Day before" disabled={day === 0} onClick={() => setDay(d => d - 1)} className="tap grid h-7 w-7 place-items-center rounded-r1 border border-line disabled:opacity-40"><ChevronLeft size={14} /></button>
              <span className="w-16 text-center">{DAYS[day]}</span>
              <button aria-label="Day after" disabled={day === DAYS.length - 1} onClick={() => setDay(d => d + 1)} className="tap grid h-7 w-7 place-items-center rounded-r1 border border-line disabled:opacity-40"><ChevronRight size={14} /></button></div></section>

          <section className={part} aria-label="Drawer"><h2 className={h}>3 · Drawer</h2>
            <p className="text-[12.5px] text-fg2">Detail slides over the page from the side; Esc or the cross closes it and focus returns.</p>
            <button onClick={() => setOpen(true)} className="inline-flex h-8 self-start items-center rounded-r2 border border-line px-3 text-[12.5px] text-fg2 hover:bg-s2 hover:text-fg">Open the drawer</button>
            <Drawer open={open} onClose={() => setOpen(false)} label="Sample signal"><div className="p-5"><div className="flex items-start justify-between"><h2 className="text-[18px] font-semibold">A sample signal</h2><DrawerClose onClose={() => setOpen(false)} /></div><p className="mt-2 text-[13px] text-fg2">The signal's history and source sit here.</p></div></Drawer></section>

          <section className={part} aria-label="Light panel"><h2 className={h}>4 · Light panel</h2>
            <LightPanel tells={tells} small onPick={id => setLit(l => l.includes(id) ? l.filter(x => x !== id) : [...l, id])} />
            <p className="text-[11.5px] text-fg3">Press a lamp to light it: a newly lit lamp pops once.</p></section>

          <section className={part} aria-label="Contact sheet"><h2 className={h}>5 · Contact sheet</h2>
            <ContactSheet groups={SHEET} picked={pick} onPick={setPick} />
            <p className="text-[11.5px] text-fg3">Picked: {pick}. Ring is the state; dashed has no recent picture.</p></section>

          <section className={part} aria-label="Scorecard tile"><h2 className={h}>6 · Scorecard tile</h2>
            <ScoreTile q="When a tripwire fired, did an event follow?" figure="39" unit="of 773" meaning="Firings followed by an event within 7 days." /></section>

          <section className={part} aria-label="Status bar filter"><h2 className={h}>7 · Status bar filter</h2>
            <StatusFilter label="Base state" value={state} onChange={setState} parts={[{ k: 'fewer', n: 3, word: 'far fewer', tone: 'var(--crit)' }, { k: 'more', n: 2, word: 'far more', tone: 'var(--z3)' }, { k: 'once', n: 6, word: 'one pass differed', tone: 'var(--z2)' }, { k: 'usual', n: 72, word: 'as usual', tone: 'var(--fg3)' }, { k: 'none', n: 69, word: 'no recent pass', tone: 'var(--line2)', open: true }]} />
            <p className="text-[11.5px] text-fg3">Filter: {state || 'all'}</p>
            <StatusBar st={{ ok: 30, collecting: 4, error: 2 }} /></section>

          <section className={part} aria-label="Coach mark"><h2 className={h}>8 · Coach mark</h2>
            <p className="text-[12.5px] text-fg2">The tour points at one part at a time, with Back, Next and a close.</p>
            <button data-kit-coach onClick={() => setCoach(true)} className="inline-flex h-8 self-start items-center rounded-r2 bg-sel px-3 text-[12.5px] font-medium text-selink">Show a coach mark</button>
            {coach && <CoachMark target="[data-kit-coach]" step={1} of={1} title="This button" body="A coach mark names what it points at in one line." onNext={() => setCoach(false)} onClose={() => setCoach(false)} last />}</section>
        </div>

        <h2 className="mb-2 mt-6 eyebrow">Small parts</h2>
        <div className="max-w-[720px] rounded-r3 border border-line bg-s1 px-4 [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:gap-3 [&>div]:border-t [&>div]:border-line [&>div]:py-3 [&>div:first-child]:border-0 [&_.k]:w-[120px] [&_.k]:shrink-0 [&_.k]:text-[12px] [&_.k]:text-fg3">
          <div><span className="k">Type scale</span>{[11, 12.5, 13.5, 16, 20, 27].map(s => <span key={s} style={{ fontSize: s }}>{s}</span>)}</div>
          <div><span className="k">Ink</span>{['fg', 'fg2', 'fg3'].map(c => <span key={c} className={`text-${c}`}>{c}</span>)}<span className="text-happened">happened</span></div>
          <div><span className="k">Build-up</span>{['z1', 'z2', 'z3', 'crit'].map(c => <i key={c} className="h-4 w-8 rounded-[3px]" style={{ background: `var(--${c})` }} title={c} />)}</div>
          <div><span className="k">Now</span><NowMark now="war" /><NowMark now="strikes" /><NowMark now="tension" /><NowMark now={null} /></div>
          <div><span className="k">Group bars</span><GroupBars g={{ Logistics: 0.2, Markets: 0.2, People: 0.2, News: 0.2, Physical: 0.2 }} /><GroupBars g={{ Logistics: 0.5, Markets: 1.5, People: 2.5, News: 3.5, Physical: null }} /><GroupBars g={null} /></div>
          <div><span className="k">Evidence</span>{(['official', 'corroborated', 'single', 'claim'] as Grade[]).map(g => <span key={g} className={gradeClass(g)}>{GRADE_WORD[g]}</span>)}</div>
          <div><span className="k">Tags</span><Tag>Plain</Tag><Tag mark="var(--z2)">Watch</Tag><Tag mark="var(--z3)">Elevated</Tag></div>
          <div><span className="k">Segments</span><Segs label="Sample" value={seg} onChange={setSeg} items={[['a', 'Closest to Watch'], ['b', 'By region']]} /></div>
          <div><span className="k">Motion</span><span className="text-[12px] text-fg2">hover 120 ms · leave 180 · arrive 240 · travel 400 · one curve (.2,.8,.2,1)</span></div>
        </div>
      </div>
    </div>
  )
}
