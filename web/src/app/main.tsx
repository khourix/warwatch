import { StrictMode } from 'react'
import { LazyMotion } from 'motion/react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '../styles.css'
import App from './App'
import { PrefsProvider } from './settings'
import { Boundary } from '../components/ui'
import { ROOT } from '../data/data'
import { applyTokens } from './motion'

/* the motion and layer tokens onto the root, once, before anything draws (motion.ts, audit D1) */
applyTokens()

// The data is rebuilt every 30 minutes; refetch on focus after 5 so a tab left open catches the next run.
const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60_000, refetchOnWindowFocus: true, retry: 1 } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* motion's reduced feature set (audit P6), fetched after the first paint: animate and exit, no layout animation; strict refuses a full motion component */}
    <LazyMotion features={() => import('./motion-features').then(r => r.default)} strict>
      <QueryClientProvider client={qc}>
        <PrefsProvider>
          <Boundary what="WarWatch" top>
            <App />
          </Boundary>
        </PrefsProvider>
      </QueryClientProvider>
    </LazyMotion>
  </StrictMode>,
)

/* the installed app keeps the last run for when there is no connection (public/sw.js, proposal 27); the dev server has none */
if (import.meta.env.PROD && 'serviceWorker' in navigator && !new URLSearchParams(location.search).has('kit'))
  addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('sw.js', ROOT).href, { scope: new URL(ROOT).pathname }).catch(() => {
      /* not allowed here: the app works without it */
    })
  })
