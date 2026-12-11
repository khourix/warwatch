/* The motion, corner and layer tokens: one source for both CSS and JavaScript (audit D1; docs/DESIGN.md).

   Four durations and three curves, IBM Carbon's (packages/motion/tokens/motion.tokens.json): EASE, productive entrance, for nearly
   everything (hover, arrive, colour); EASE_EXIT, productive exit, for what leaves; EASE_X, expressive standard, for what travels (a
   row re-ranking, the tour's spotlight, a line drawing on, a lamp lighting). None overshoots. 240 and 400 ms are Carbon's moderate-02
   and slow-01. hover 120 ms: hover, press, a switch. leave 180 ms: a tab's underline, chips, anything leaving.
   arrive 240 ms: a pane, a drawer or a sheet arriving. travel 400 ms: anything that travels (a row re-ranking, the tour's spotlight).
   Nothing loops. Reduced motion turns every move into a cut (styles.css). The map's camera flights (600 to 1200 ms by distance) are
   the map library's own and are marked where they are set.

   applyTokens() writes these onto the page's root as CSS variables (--t-hover, --t-leave, --t-arrive, --t-travel, --ease, --ease-exit,
   --ease-x, and the
   five layers --z-*) before the first render, so styles.css and the Tailwind utilities (duration-hover, z-overlay, the default
   transition curve) read the same numbers that motion code reads from T, MS and EASE. scripts/lint-tokens.mjs rejects a raw value
   anywhere else in src/. */
export const MS = { hover: 120, leave: 180, arrive: 240, travel: 400 } as const
export const T = {
  hover: MS.hover / 1000,
  leave: MS.leave / 1000,
  arrive: MS.arrive / 1000,
  travel: MS.travel / 1000,
} as const
export const EASE = [0, 0, 0.38, 0.9] as const
export const EASE_EXIT = [0.2, 0, 1, 0.9] as const
export const EASE_X = [0.4, 0.14, 0.3, 1] as const
const bezier = (e: readonly number[]) => `cubic-bezier(${e.join(',')})`
export const EASE_CSS = bezier(EASE)
export const EASE_EXIT_CSS = bezier(EASE_EXIT)
export const EASE_X_CSS = bezier(EASE_X)
/* Corners: 4, 8 and 12 px (rounded-r1, -r2, -r3) and the pill (rounded-full). Defined in styles.css @theme, the only CSS-only token. */
/* Five layers, low to high: raised (over the map or a pane), sticky (sticky bars inside a scroll), chrome (the header, the rail and the
   tab bar, a drawer), overlay (popovers, sheets, dialogs, toasts), top (the explainer, alerts, the tour) */
export const Z = { raised: 10, sticky: 20, chrome: 30, overlay: 50, top: 90 } as const

export function applyTokens(root: HTMLElement = document.documentElement) {
  for (const [k, v] of Object.entries(MS)) root.style.setProperty(`--t-${k}`, `${v}ms`)
  root.style.setProperty('--ease', EASE_CSS)
  root.style.setProperty('--ease-exit', EASE_EXIT_CSS)
  root.style.setProperty('--ease-x', EASE_X_CSS)
  for (const [k, v] of Object.entries(Z)) root.style.setProperty(`--z-${k}`, String(v))
}
