// Assistant GM: the one entry point the UI imports. The model explains; the app's engines decide. Tools run here in
// the browser on the league already loaded; the house worker only relays model calls (workers/grades/src/assistant.ts).
import { sharedUrl } from '@/data/sharedGrades'
import { clientId, keys } from './keys'
import { buildAsgmLeague, type AsgmLeague, type AsgmLeagueInput } from './league'
import { runModelTurn } from './loop'
import { runMock } from './mock'
import { listModels, testKey } from './providers'
import { suggestions } from './suggest'
import type { AsgmContext, AsgmEvent, AsgmHouseStatus, AsgmMessage, AsgmProvider, StoredKey } from './types'

export type { AsgmLeague, AsgmLeagueInput }
export type * from './types'
export { buildAsgmLeague, keys, listModels, testKey, suggestions }
export { KEY_PROVIDERS } from './keys'
export { PROVIDER_LABEL, PROVIDERS } from './providers'

/** True when the page was opened with `?asgm=mock`: every turn runs on the mock provider. */
export const mockForced = () => {
  try {
    return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('asgm') === 'mock'
  } catch {
    return false
  }
}

export type RunTurnArgs = {
  history: AsgmMessage[]
  text: string
  context?: AsgmContext
  league: AsgmLeague
  provider: AsgmProvider
  /** The BYOK key to use; read from this browser's storage when left out. */
  key?: StoredKey | null
}

/**
 * One question, answered. Events arrive in order: steps (tool calls, running then done) and actions as tools produce
 * them, then the answer as text deltas, then the cards cards.ts picks for the question, then `done`; or `error` at any
 * point (after the picked cards, where the tools had already run). Never throws.
 */
export const runTurn = async (args: RunTurnArgs, onEvent: (e: AsgmEvent) => void, signal: AbortSignal): Promise<void> => {
  try {
    if (args.provider === 'mock' || mockForced()) return await runMock(args.league, args.text, onEvent, signal, args.context)
    await runModelTurn(args, onEvent, signal)
  } catch (e) {
    if (signal.aborted) onEvent({ type: 'error', code: 'aborted', message: 'Stopped.' })
    else {
      // A bug of ours: the detail is for the console, the reader gets what to do.
      if (typeof console !== 'undefined') console.error('[asgm]', e)
      onEvent({ type: 'error', code: 'provider', message: "Couldn't get an answer. Ask again." })
    }
  }
}

/** The house worker's allowance for this browser today, or null when there is no house worker or it can't be reached. */
export const houseStatus = async (): Promise<AsgmHouseStatus | null> => {
  const base = sharedUrl()
  if (!base) return null
  try {
    const res = await fetch(`${base}/assistant/status?client=${encodeURIComponent(clientId())}`)
    if (!res.ok) return null
    const j = (await res.json()) as Partial<AsgmHouseStatus>
    if (typeof j.remaining !== 'number' || typeof j.limit !== 'number') return null
    return { remaining: j.remaining, limit: j.limit, resetsAt: Number(j.resetsAt) || 0 }
  } catch {
    return null
  }
}
