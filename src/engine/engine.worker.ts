// The model build off the main thread (src/engine/engine): the page sends its league once, then asks for builds of it under
// its nudges and model settings, and gets each back packed (src/engine/engine pack). One build runs at a time; the page
// (src/engine/engineClient) keeps only the latest one waiting, so a superseded build is never started. A build made before,
// for exactly these inputs and this code, comes from IndexedDB instead (src/engine/engineCache).

import { createBuilder, pack } from './engine'
import type { EngineIn, EngineOut } from './engineClient'
import { cachedBuild, digest, keepBuild, leagueDigest } from './engineCache'
import type { LeagueData } from '@/data/useLeagueData'

const scope = self as unknown as { onmessage: ((e: MessageEvent<EngineIn>) => void) | null; postMessage: (m: EngineOut) => void; location: { href: string } }
const now = () => performance.now()
/** Development rebuilds this script under the same name, so a kept build could be an older engine's: none are kept. */
const KEEP = import.meta.env.PROD

let league: { key: number; data: LeagueData; digest: Promise<string | null> | null } | null = null
const run = createBuilder()

/** A build's key: the league, the nudges, the settings, and this script (its name changes with any model code). */
const keyOf = async (msg: Extract<EngineIn, { type: 'run' }>) => {
  const d = league?.digest && (await league.digest)
  return d ? digest(`${d}|${JSON.stringify(msg.live)}|${JSON.stringify(msg.model)}|${scope.location.href}`) : null
}

scope.onmessage = async (e) => {
  const t0 = now()
  // The message's copy is read here, on first touch.
  const msg = e.data
  const t1 = now()
  if (msg.type === 'league') {
    league = { key: msg.key, data: msg.data, digest: KEEP ? leagueDigest(msg.data) : null }
    scope.postMessage({ type: 'stat', what: 'league in', ms: t1 - t0 })
    return
  }
  // Still working: the page gives up on a worker only after a long silence (src/engine/engineClient).
  const alive = () => scope.postMessage({ type: 'alive' })
  try {
    if (!league || league.key !== msg.key) throw new Error('engine: no league')
    alive()
    const key = await keyOf(msg).catch(() => null)
    const t2 = now()
    const kept = key ? await cachedBuild(key) : null
    if (kept) {
      scope.postMessage({ type: 'done', id: msg.id, packed: kept, ms: { build: 0, pack: 0, key: t2 - t1, cache: now() - t2 } })
      return
    }
    const t3 = now()
    const { data, core, history, models } = run(league.data, msg.live, msg.model, alive)
    const t4 = now()
    const packed = pack({ core, history, models }, data)
    const t5 = now()
    scope.postMessage({ type: 'done', id: msg.id, packed, ms: { build: t4 - t3, pack: t5 - t4, key: t2 - t1, cache: t3 - t2 } })
    // Posting copies the build here; what that cost, for the page's measures.
    scope.postMessage({ type: 'stat', what: 'build out', ms: now() - t5 })
    if (key) void keepBuild(key, packed)
  } catch (err) {
    scope.postMessage({ type: 'error', id: msg.id, message: err instanceof Error ? err.message : String(err) })
  }
}
