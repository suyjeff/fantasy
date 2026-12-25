// The model build off the main thread (src/engine/engine): the page sends its league once, then asks for builds of it under
// its nudges and model settings, and gets each back packed (src/engine/engine pack). One build runs at a time; the page
// (src/engine/engineClient) keeps only the latest one waiting, so a superseded build is never started. A build made before,
// for exactly these inputs and this code, comes from IndexedDB instead (src/engine/engineCache).
//
// The last build stays here, whole, for what the page works out from it next (`ask`: this week's stakes and the round
// odds, a trade search). Those run in slices, so a build asked for meanwhile does not wait for them to end, and the
// usual ones are kept with the build.

import { applyAdjustments } from './adjust'
import { createBuilder, pack, unpack, type Built } from './engine'
import type { EngineIn, EngineOut, Want } from './engineClient'
import { cachedBuild, cachedPart, digest, inputsOf, keepBuild, keepPart, leagueDigest } from './engineCache'
import { leverageSteps } from './forecast'
import { seasonSteps } from './seasonBank'
import { latestStrength } from './strength'
import { tradeSteps } from './tradeBase'
import { DEFAULT_TRADE_CONFIG, SUGGESTED_TRADE_CONFIG } from './trades'
import { newBody, saveLeague } from '@/data/savedLeague'
import type { LeagueData } from '@/data/useLeagueData'

const scope = self as unknown as { onmessage: ((e: MessageEvent<EngineIn>) => void) | null; postMessage: (m: EngineOut) => void; location: { href: string } }
const now = () => performance.now()
/** Development rebuilds this script under the same name, so a kept build could be an older engine's: none are kept. */
const KEEP = import.meta.env.PROD
/** An ask's share of the thread before a waiting message gets a turn, ms. */
const SLICE_MS = 40

let league: { key: number; data: LeagueData; digest: Promise<string | null> | null } | null = null
const run = createBuilder()
/** The last build, by the league and the inputs it was made from. */
let held: { key: number; inputs: string; data: LeagueData; built: Built } | null = null
/** The build last asked for, by its league and inputs (none yet for a league just sent). */
let latest: string | null = null
/** Asks under way that someone still waits for. */
const wanted = new Set<number>()

type Inputs = Pick<Extract<EngineIn, { type: 'run' }>, 'key' | 'live' | 'model'>

/** A build's key: the league, the nudges, the settings, and this script (its name changes with any model code). */
const buildKey = async (league: Promise<string | null>, { live, model }: Pick<Inputs, 'live' | 'model'>) => {
  const d = await league
  return d ? digest(`${d}|${inputsOf(live, model)}|${scope.location.href}`) : null
}
const keyOf = async (msg: Inputs) => (league?.key === msg.key && league.digest ? buildKey(league.digest, msg) : null)

/** Still working: the page gives up on a worker only after a long silence (src/engine/engineClient). */
const alive = () => scope.postMessage({ type: 'alive' })

/** The build for these inputs: the one held, or made (and held) now. */
const build = (msg: Inputs) => {
  if (!league || league.key !== msg.key) throw new Error('engine: no league')
  const inputs = inputsOf(msg.live, msg.model)
  if (held?.key !== msg.key || held.inputs !== inputs) {
    const { data, ...built } = run(league.data, msg.live, msg.model, alive)
    held = { key: msg.key, inputs, data, built: { ...built, strength: latestStrength(data, built.core, msg.model) } }
  }
  return held
}

const onRun = async (msg: Extract<EngineIn, { type: 'run' }>, t1: number) => {
  try {
    if (!league || league.key !== msg.key) throw new Error('engine: no league')
    alive()
    const key = await keyOf(msg).catch(() => null)
    const t2 = now()
    const kept = key ? await cachedBuild(key) : null
    if (kept) {
      scope.postMessage({ type: 'done', id: msg.id, packed: kept, kept: key, ms: { build: 0, pack: 0, key: t2 - t1, cache: now() - t2 } })
      // Posting copied it: this copy is made whole for what is asked of it next.
      if (league?.key === msg.key) {
        const data = applyAdjustments(league.data, msg.live)
        try {
          held = { key: msg.key, inputs: inputsOf(msg.live, msg.model), data, built: unpack(kept, data) }
        } catch {
          held = null
        }
      }
      return
    }
    const t3 = now()
    const { data, built } = build(msg)
    const t4 = now()
    const packed = pack(built, data)
    const t5 = now()
    scope.postMessage({ type: 'done', id: msg.id, packed, kept: key, ms: { build: t4 - t3, pack: t5 - t4, key: t2 - t1, cache: t3 - t2 } })
    // Posting copies the build here; what that cost, for the page's measures.
    scope.postMessage({ type: 'stat', what: 'build out', ms: now() - t5 })
    if (key) void keepBuild(key, packed)
  } catch (err) {
    scope.postMessage({ type: 'error', id: msg.id, message: err instanceof Error ? err.message : String(err) })
  }
}

/** Lets a waiting message in. */
const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Worth keeping with the build: what every visit asks for, not a search with its filters moved. */
const USUAL: Want[] = [{ what: 'season' }, { what: 'trades', config: { ...DEFAULT_TRADE_CONFIG, ...SUGGESTED_TRADE_CONFIG } }]
const usual = (want: Want) => USUAL.some((u) => JSON.stringify(u) === JSON.stringify(want))

/** The work behind an ask, a step at a time; null when the build has no forecast to answer from. */
const stepsFor = (want: Want, data: LeagueData, { core, models }: Built): Generator<void, unknown> | null => {
  if (want.what === 'trades') return tradeSteps(data, core, want.config)
  if (!models.forecast) return null
  return want.what === 'season' ? seasonSteps(models.forecast) : leverageSteps(models.forecastInput, models.forecast, want.trade)
}

type Ask = Extract<EngineIn, { type: 'ask' }>
/**
 * Asks are answered one at a time in the order they came, so a list of trades fills in from the top; the trades' own odds
 * give way to the rest (a search someone has just changed).
 */
const waiting: Ask[] = []
let answering = false
const answerAll = async () => {
  if (answering) return
  answering = true
  while (waiting.length) {
    const first = waiting.findIndex((a) => a.want.what !== 'leverage')
    await onAsk(waiting.splice(Math.max(0, first), 1)[0])
  }
  answering = false
}

const onAsk = async ({ id, want, ...msg }: Ask) => {
  let ms = 0
  let value: unknown
  try {
    const key = usual(want) ? await keyOf(msg).catch(() => null) : null
    value = (key && (await cachedPart(key, want))) || undefined
    // One about a build since replaced is not worth making that build again for: the page works it out, if it still cares.
    const mine = `${msg.key}|${inputsOf(msg.live, msg.model)}`
    const gone = latest !== null && latest !== mine && `${held?.key}|${held?.inputs}` !== mine
    if (value === undefined && wanted.has(id) && !gone) {
      const { data, built } = build(msg)
      const steps = stepsFor(want, data, built)
      let t0 = now()
      while (steps && wanted.has(id)) {
        const r = steps.next()
        const t = now()
        if (r.done) {
          ms += t - t0
          value = r.value
          break
        }
        if (t - t0 < SLICE_MS) continue
        ms += t - t0
        alive()
        await turn()
        t0 = now()
      }
      if (key && value !== undefined) void keepPart(key, want, value)
    }
  } catch {
    // The page works it out itself, and reports what went wrong there.
    value = undefined
  }
  if (wanted.delete(id)) scope.postMessage({ type: 'answer', id, value, ms })
}

/** The next visit's league, built apart from the one being drawn and kept with its build and what every visit asks of it. */
const onReady = async (msg: Extract<EngineIn, { type: 'ready' }>) => {
  try {
    const key = await buildKey(leagueDigest(msg.data), msg)
    if (!key) return
    if (!(await cachedBuild(key))) {
      const { data, ...built } = createBuilder()(msg.data, msg.live, msg.model)
      const whole = { ...built, strength: latestStrength(data, built.core, msg.model) }
      await keepBuild(key, pack(whole, data))
      for (const want of USUAL) {
        const steps = stepsFor(want, data, built)
        let t0 = now()
        for (let r = steps?.next(); r; r = steps!.next()) {
          if (r.done) {
            await keepPart(key, want, r.value)
            break
          }
          if (now() - t0 < SLICE_MS) continue
          await turn()
          t0 = now()
        }
      }
    }
    await saveLeague(msg.league, { v: msg.v, at: Date.now(), uses: msg.uses, build: { inputs: inputsOf(msg.live, msg.model), key }, body: newBody() }, msg.data, null)
  } catch {
    // The next visit puts its league together.
  }
}

scope.onmessage = (e) => {
  const t0 = now()
  // The message's copy is read here, on first touch.
  const msg = e.data
  const t1 = now()
  if (msg.type === 'league') {
    league = { key: msg.key, data: msg.data, digest: KEEP ? leagueDigest(msg.data) : null }
    held = null
    latest = null
    scope.postMessage({ type: 'stat', what: 'league in', ms: t1 - t0 })
  } else if (msg.type === 'run') {
    latest = `${msg.key}|${inputsOf(msg.live, msg.model)}`
    void onRun(msg, t1)
  }
  else if (msg.type === 'ask') {
    wanted.add(msg.id)
    waiting.push(msg)
    void answerAll()
  } else if (msg.type === 'drop') wanted.delete(msg.id)
  else if (msg.type === 'save') {
    // Only the league it names: one sent since is another's.
    if (typeof msg.from === 'string') void saveLeague(msg.league, msg.about, msg.from, msg.patch)
    else if (league?.key === msg.from) void saveLeague(msg.league, msg.about, league.data, msg.patch)
  } else void onReady(msg)
}
