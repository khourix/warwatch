// Cuts JetBrains Mono down to the characters WarWatch draws in it (audit P5): printable ASCII, Latin-1 (place names and the
// degree sign), and every other character the app's own source uses (arrows, the command key, dashes, quotes). The variable
// weight axis is kept. Run by hand after the font or the app's characters change: npm run fonts:subset
// The OFL lets a font be subset; Switzer and Sentient are not cut here because their licence (ITF FFL) forbids it (fonts/README.md).
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import subsetFont from 'subset-font'

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = path.join(web, 'src')
const chars = new Set()
for (let c = 0x20; c <= 0x7e; c++) chars.add(String.fromCodePoint(c))
for (let c = 0xa0; c <= 0xff; c++) chars.add(String.fromCodePoint(c))
const walk = async d => {
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) await walk(p)
    else if (/\.(tsx?|css)$/.test(e.name))
      for (const ch of await readFile(p, 'utf8')) if (ch.codePointAt(0) > 0x7f && !/\s/.test(ch)) chars.add(ch)
  }
}
await walk(src)
const text = [...chars].join('')
const from = path.join(src, 'fonts', 'jet-brains-mono-normal.woff2'),
  to = path.join(src, 'fonts', 'jet-brains-mono-subset.woff2')
const full = await readFile(from)
const cut = await subsetFont(full, text, { targetFormat: 'woff2' })
await writeFile(to, cut)
console.log(
  `fonts: JetBrains Mono ${Math.round(full.length / 1024)} KB -> ${Math.round(cut.length / 1024)} KB, ${chars.size} characters`,
)
