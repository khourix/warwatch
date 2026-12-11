// The token lint (audit B1, D1 and D3; docs/DESIGN.md): the app's type, space, motion, corners and layers come from named tokens in src/styles.css and src/app/motion.ts,
// and nothing in src/ may set a raw value beside them. Run: npm run lint:tokens (also part of npm test and verify.sh full).
// A line may opt out with a trailing comment `// tokens: <reason>` (or /* tokens: <reason> */) when a raw value is the point.
import fs from 'node:fs'
import path from 'node:path'

const SRC = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'src')
const RULES = [
  // type (B1): seven steps, named line heights and letter spacing
  [
    /\btext-\[(?:\d|calc\(\d|max\(\d)[^\]]*px/,
    'a raw font size: use text-2xs, text-xs, text-sm, text-md, text-lg, text-xl or text-2xl',
  ],
  [
    /\btext-\[[\d.]+(?:em|rem)\]/,
    'an em font size: use a step (the wall, which scales in em by design, is the one exception)',
  ],
  [/\bfontSize[=:]\s*\{?\s*[\d.]+/, 'a raw font size: use var(--text-*)'],
  [/\bleading-\[/, 'a raw line height: use leading-none, -tight, -snug or -normal'],
  [/\btracking-\[/, 'a raw letter spacing: use tracking-tighter, -tight, -normal or -wide'],
  // motion (D1): four durations and one curve
  [/\bduration-\[/, 'a raw duration: use duration-hover, -leave, -arrive or -travel'],
  [
    /\b(?:duration|delay):\s*\.?\d/,
    'a raw duration in a transition: use T.hover, T.leave, T.arrive or T.travel from motion.ts',
  ],
  [
    /\b\d+(?:\.\d+)?m?s\s+(?:cubic-bezier|ease|linear)|\btransition:\s*[`'"][^`'"]*\d+(?:\.\d+)?m?s/,
    'a raw duration in CSS: use var(--t-hover) and the other motion tokens',
  ],
  [/cubic-bezier\(/, 'a raw curve: use EASE (motion.ts) or var(--ease)'],
  [/\b(?:Timing|timing)=\{\{\s*duration:\s*\d/, 'a raw duration: use the motion tokens'],
  // motion that lays the page out again on every frame (D3): a meter grows by scaling from its edge
  [
    /\b(?:initial|animate|exit)=\{\{[^}]*\b(?:width|height):/,
    'an animated width or height: animate transform (scaleX or scaleY from its edge) instead',
  ],
  // nothing loops (D4)
  [
    /\banimate-(?:pulse|ping|spin|bounce)\b|\brepeat:\s*Infinity|\binfinite\b/,
    'a looping animation: nothing loops; a placeholder fades in once (.ww-hold)',
  ],
  // space (docs/DESIGN.md): one 4 px scale, 2 4 8 12 16 20 24 32 40 48 (steps 0.5 1 2 3 4 5 6 8 10 12) and larger whole steps for layout
  // offsets; no half steps above 0.5, no 28 or 36 px, no raw px or em (the wall, which scales in em by design, is the one exception)
  [
    /(?<![\w[-])-?(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y)-(?:(?:1|2|3)\.5|7|9|11)(?![\w.-])/,
    'an off-scale space: use 0.5, 1, 2, 3, 4, 5, 6, 8, 10 or 12 (2 to 48 px)',
  ],
  [
    /(?<![\w[-])-?(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y)-\[[\d.]+(?:px|em|rem)\]/,
    'a raw space: use a spacing step (0.5 to 12, 2 to 48 px)',
  ],
  // shape (D1): corners 4, 8, 12 and pill; five named layers
  [/\brounded-\[/, 'a raw corner: use rounded-r1, rounded-r2, rounded-r3 or rounded-full'],
  [/\bz-\[|\bz-\d+\b|zIndex:\s*\d/, 'a raw stacking level: use z-base, z-raised, z-sticky, z-overlay or z-top'],
]
const CSS_RULES = [
  [/font(?:-size)?:\s*(?:\d+ )?[\d.]+px/, 'a raw font size in CSS: use var(--text-*)'],
  [/\b\d+(?:\.\d+)?m?s\b(?![^;]*var\()/, null], // reported only outside the token definitions (below)
]
const files = fs
  .readdirSync(SRC, { recursive: true })
  .map(String)
  .filter(f => /\.(tsx?|css)$/.test(f) && !/fonts\//.test(f))
const bad = []
for (const f of files) {
  const lines = fs.readFileSync(path.join(SRC, f), 'utf8').split('\n')
  const css = f.endsWith('.css')
  lines.forEach((l, i) => {
    if (/tokens:/.test(l)) return
    if (css) {
      if (/^\s*(\/\*|\*|--|@theme|:root\s*\{\s*--)/.test(l) || /^\s*:root[^{]*\{\s*--/.test(l)) return // the token definitions themselves
      if (CSS_RULES[0][0].test(l)) bad.push(`${f}:${i + 1}: ${CSS_RULES[0][1]}`)
      if (
        /\b\d+(?:\.\d+)?m?s\b/.test(
          l
            .replace(/var\([^)]*\)/g, '')
            .replace(/\.\d+ms\s*!important/g, '')
            .replace(/(?<![\d.])0m?s\b/g, '')
            .replace(/\*\s*\d+ms\b/g, ''),
        ) &&
        /(transition|animation)/.test(l) &&
        !/\.01ms/.test(l)
      )
        bad.push(
          `${f}:${i + 1}: a raw duration in CSS: use var(--t-hover), var(--t-leave), var(--t-arrive) or var(--t-travel)`,
        )
      if (/cubic-bezier\(/.test(l)) bad.push(`${f}:${i + 1}: a raw curve: use var(--ease)`)
      if (/z-index:\s*\d/.test(l)) bad.push(`${f}:${i + 1}: a raw stacking level: use var(--z-*)`)
      return
    }
    if (path.basename(f) === 'motion.ts') return // the motion tokens are defined there
    for (const [rx, why] of RULES)
      if (rx.test(l) && !(path.basename(f) === 'wall.tsx' && /em\]/.test(l) && /space|em font/.test(why)))
        bad.push(`${f}:${i + 1}: ${why}`)
  })
}
for (const b of bad) console.log(b)
console.log(
  bad.length
    ? `lint-tokens: ${bad.length} raw value(s)`
    : `lint-tokens: ${files.length} files, every size, space, duration, curve, corner and layer is a token`,
)
process.exit(bad.length ? 1 : 0)
