// The 'mock' provider: realistic, timed events built from the loaded league, with no model and no network. It is
// what the UI is built and screenshot-tested against (`?asgm=mock`). Every id it names is a real one from the league.
//
// A question that starts with "!quota", "!budget", "!rate", "!offline", "!provider", "!key" or "!aborted" ends in that error
// instead, so every error state can be drawn. "!cards" draws one card of every kind, compact; "!cards full" draws each
// whole. Any other question gets the cards the real picker would give it (./cards.ts): "Madagascar Cookies playoff
// path" one compact odds card, "show me everyone's playoff odds" the whole table.
import type { Deal } from '@/engine/deal'
import { pickCards, subjectOf, type CardCandidate } from './cards'
import { nameOf, teamName, type AsgmLeague } from './league'
import { readQuestion, type Intent } from './pack'
import { nflMatchup } from './resolve'
import { pronouns } from '@/shared/lib/pronoun'
import type { AsgmCard, AsgmContext, AsgmErrorCode, AsgmEvent } from './types'
import { ordinal } from '@/shared/lib/format'

const ERRORS: Record<AsgmErrorCode, string> = {
  quota: "That's today's free questions for this browser. They reset at midnight UTC, or add your own key in settings to keep going.",
  budget: 'The free model is out of budget for today across all users. It resets at midnight UTC; add your own key in settings to keep going now.',
  rate: 'Too many questions in a minute. Wait a moment and try again.',
  offline: "Can't reach the free model. Check your connection and try again.",
  provider: 'The model provider returned an error. Try again in a minute, or switch providers in settings.',
  key: 'Your key was rejected by the provider. Check it in settings.',
  aborted: 'Stopped.',
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    const t = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true },
    )
  })

const r1 = (x: number) => Math.round(x * 10) / 10

/** Who the mock talks about: the asking team's best starters and bench, a partner, the best free agents. */
export const mockCast = (lg: AsgmLeague) => {
  const { data, analysis } = lg
  const myId = lg.myRosterId ?? analysis.teams[0]?.rosterId ?? 1
  const mine = analysis.teamById[myId]?.players ?? []
  const perWeek = analysis.horizon.perActive ?? {}
  const pts = (id: string) => data.projections?.[id] ?? perWeek[id] ?? analysis.market[id] ?? 0
  const sorted = [...mine].filter((id) => data.players[id]).sort((a, b) => pts(b) - pts(a))
  const starters = new Set((analysis.needs[myId]?.slots ?? []).map((s) => s.starter).filter((x): x is string => !!x))
  const bench = sorted.filter((id) => !starters.has(id))
  const start = sorted.filter((id) => starters.has(id))
  const partner = analysis.teams.find((t) => t.rosterId !== myId)?.rosterId ?? myId
  const theirs = [...(analysis.teamById[partner]?.players ?? [])].filter((id) => data.players[id]).sort((a, b) => (analysis.tradeMarket[b] ?? 0) - (analysis.tradeMarket[a] ?? 0))
  const free = Object.keys(analysis.market)
    .filter((id) => analysis.rosteredBy[id] == null && data.players[id] && ['RB', 'WR', 'TE', 'QB'].includes(data.players[id].pos))
    .sort((a, b) => (analysis.market[b] ?? 0) - (analysis.market[a] ?? 0))
  return { myId, partner, start: start.length ? start : sorted, bench: bench.length ? bench : sorted.slice(-3), theirs, free, pts }
}

/** The mock's previews of every card: `!cards` draws one of each kind compact, `!cards full` draws each one whole. */
const PREVIEW = /^!cards\b(\s+full)?/i

export const runMock = async (lg: AsgmLeague, text: string, onEvent: (e: AsgmEvent) => void, signal: AbortSignal, context?: AsgmContext) => {
  const forced = /^!(quota|budget|rate|offline|provider|key|aborted)\b/i.exec(text.trim())
  const preview = PREVIEW.exec(text.trim())
  let n = 0
  const id = () => `m${++n}`
  const step = async (tool: string, label: string, ms: number, detail?: string) => {
    const sid = id()
    onEvent({ type: 'step', id: sid, tool, label, status: 'running' })
    await sleep(ms, signal)
    onEvent({ type: 'step', id: sid, tool, label, status: 'done', detail })
  }
  try {
    const { data, analysis, models } = lg
    const c = mockCast(lg)
    const week = data.projectionWeek ?? data.futureWeeks[0] ?? data.state.week
    if (forced) {
      await step('get_context', 'Reading your league', 250)
      const code = forced[1].toLowerCase() as AsgmErrorCode
      onEvent({ type: 'error', code, message: ERRORS[code] })
      return
    }

    // The start-or-sit page asks about exactly its players, for a short read: the call and the reason, from the
    // league's own numbers, as the real turn's start_sit tool would give them.
    if (context?.focus?.kind === 'startsit') {
      await step('start_sit', 'Reading projections, ranges and matchups', 420, `${context.focus.options.flat().length} players`)
      const words = startSitTake(lg, context.focus.week, context.focus.options.filter((o) => o.length)).split(/(?<=\s)/)
      for (let i = 0; i < words.length; i += 3) {
        onEvent({ type: 'text', delta: words.slice(i, i + 3).join('') })
        await sleep(35, signal)
      }
      onEvent({ type: 'done', provider: 'mock', model: 'mock-gm', remaining: 19 })
      return
    }

    // What the question is about decides what the mock looks up, as the real turn's pre-runs do; the cards it finds
    // are candidates, and the same picker as the real turn chooses which the answer shows (./cards.ts).
    const reading = readQuestion(lg, text, context)
    const has = (...xs: Intent[]) => !!preview || xs.some((x) => reading.intents.includes(x))
    const subject = subjectOf(lg, text, reading, context)
    const who = subject.teams[0] ?? c.myId
    const candidates: CardCandidate[] = []
    const card = (tool: string, cd: AsgmCard) => candidates.push({ card: cd, tool, from: 'question' })

    await step('get_context', `Reading ${teamName(lg, who)}'s roster`, 300, `${analysis.teamById[who]?.players.length ?? 0} players`)

    // Lineup: the best bench player in for the weakest starter.
    const out = c.start[c.start.length - 1]
    const inn = c.bench[0]
    const before = r1(c.start.reduce((s, p) => s + c.pts(p), 0))
    const gain = r1(Math.max(0.4, c.pts(inn) - c.pts(out)))
    const close = [c.start[c.start.length - 2], out, inn, c.start[0]].filter((x): x is string => !!x)
    if (has('lineup', 'compare', 'general', 'player')) {
      await step('optimize_lineup', `Optimizing week ${week} lineup`, 450, '1 change')
      if (out && inn) {
        const second = c.bench[1] && c.start[c.start.length - 2] ? [{ out: c.start[c.start.length - 2], in: c.bench[1], slot: 'FLEX', gain: r1(Math.max(0.2, gain / 3)) }] : []
        card('lineup', {
          kind: 'lineup',
          title: `Week ${week} lineup`,
          rosterId: c.myId,
          week,
          changes: [{ out, in: inn, slot: data.players[inn]?.pos === data.players[out]?.pos ? (data.players[out]?.pos ?? 'FLEX') : 'FLEX', gain }, ...(preview ? second : [])],
          total: { before, after: r1(before + gain) },
        })
      }
      await step('start_sit', 'Reading projections, ranges and matchups', 400)
      card('start_sit', {
        kind: 'players',
        title: 'Close calls',
        rows: close.map((p, i) => ({ id: p, value: `${r1(c.pts(p))} proj`, note: i === 2 ? 'Softer matchup, healthy' : i === 0 ? 'Safe floor' : i === 1 ? 'Questionable, tough defense' : 'Locked in', tone: i === 2 ? 'good' : i === 1 ? 'bad' : 'neutral' })),
      })
      if (out && inn) card('compare_players', { kind: 'compare', title: `${nameOf(lg, inn)} vs ${nameOf(lg, out)}`, ids: [inn, out] })
    }

    // A team's core, when the question is about a roster.
    if (has('roster', 'team')) {
      await step('team', `Scouting ${teamName(lg, who)}`, 350)
      const need = analysis.needs[who]
      const rows = (need?.slots ?? []).filter((x) => x.starter).slice(0, 6).map((x) => ({ id: x.starter!, value: `${r1(x.pts)}/wk`, tone: (x.gap >= 1 ? 'good' : x.gap <= -1 ? 'bad' : 'neutral') as 'good' | 'bad' | 'neutral', note: `${x.slot} ${x.gap >= 0 ? '+' : '−'}${r1(Math.abs(x.gap))} vs avg` }))
      if (rows.length) card('team', { kind: 'players', title: `${teamName(lg, who)} core`, team: who, rows })
    }

    // A trade with the first other team.
    const give = c.bench.slice(0, 2).filter(Boolean)
    const get = c.theirs.slice(2, 3)
    let deal: Deal | null = null
    if (has('trade', 'values') && give.length && get.length && c.partner !== c.myId) {
      await step('evaluate_trade', `Pricing a deal with ${teamName(lg, c.partner)}`, 500, 'likely to accept')
      deal = {
        teams: [c.myId, c.partner],
        moves: [...give.map((p) => ({ player: p, from: c.myId, to: c.partner })), ...get.map((p) => ({ player: p, from: c.partner, to: c.myId }))],
        faab: [],
      }
      card('evaluate_trade', { kind: 'trade', title: 'Trade to send', deal, verdict: 'Fair, and it fills your flex', odds: 64 })
      onEvent({ type: 'action', id: id(), action: { kind: 'openTrade', deal, label: 'Open in trade builder' } })
    }

    // Playoff odds: every team, best first, the asking team's after a win this week.
    const sim = models.forecast?.sim
    const race = [...analysis.teams].map((t) => ({ t, p: sim?.[t.rosterId]?.playoffs ?? 0.5 })).sort((a, b) => b.p - a.p)
    const cut = Number(data.league.settings?.playoff_teams ?? 0) || undefined
    if (has('playoffs')) {
      await step('playoff_odds', 'Simulating the playoff race', 650, `${Math.round((sim?.[who]?.playoffs ?? 0.5) * 100)}% playoffs`)
      const whatIf = /what if|win out|if i win/i.test(text)
      card('playoff_odds', {
        kind: 'odds',
        title: whatIf ? 'Playoff odds, what-if' : 'Playoff odds',
        rows: race.map(({ t, p }) => ({ label: `${t.name}${t.rosterId === lg.myRosterId ? ' (you)' : ''}`, rosterId: t.rosterId, after: whatIf && t.rosterId === who ? Math.min(1, p + 0.08) : p, ...(whatIf && t.rosterId === who ? { before: p } : {}) })),
        focus: [who],
        ...(cut && !whatIf ? { cut } : {}),
      })
    }

    // Waivers.
    if (has('waivers', 'faab')) {
      await step('waiver_targets', 'Scanning the wire', 350, `${Math.min(3, c.free.length)} targets`)
      if (c.free.length) {
        const budget = models.faab ? (models.faab.remaining[c.myId] ?? 0) : null
        card('waivers', {
          kind: 'waivers',
          title: 'Waiver plan',
          rows: c.free.slice(0, 4).map((p, i) => ({ add: p, drop: c.bench[c.bench.length - 1 - i], bid: budget != null ? Math.max(1, Math.round(budget * (0.18 - i * 0.04))) : undefined, note: i === 0 ? 'Starts for you this week' : 'Bench stash' })),
        })
      }
    }

    // The preview shows every kind (compact, or whole with "full"); a question shows what the picker chooses.
    const full = !!preview?.[1]
    const shown = preview ? candidates.filter((x, i, all) => all.findIndex((y) => y.card.kind === x.card.kind) === i).map((x) => (full ? { ...x.card, full: true } : x.card)) : pickCards(lg, text, reading, context, candidates)

    if (inn && has('lineup', 'player')) onEvent({ type: 'action', id: id(), action: { kind: 'openPlayer', id: inn, label: `Open ${nameOf(lg, inn)}` } })
    if (has('playoffs')) onEvent({ type: 'action', id: id(), action: { kind: 'goto', view: 'playoffs', label: 'Open the playoff simulator' } })
    if (has('waivers', 'faab')) onEvent({ type: 'action', id: id(), action: { kind: 'goto', view: 'waivers', label: 'Go to waivers' } })

    // The answer, led by what the question was about, streamed a few words at a time.
    const at = race.findIndex((x) => x.t.rosterId === who)
    const pctOf = (p: number) => `${Math.round(p * 100)}%`
    const lead = shown[0]?.kind ?? (has('playoffs') ? 'odds' : has('trade') ? 'trade' : has('waivers', 'faab') ? 'waivers' : 'lineup')
    // A name that ends in a period (Pitts Sr.) ends the sentence itself.
    const nm = (x: string) => nameOf(lg, x).replace(/\.$/, '')
    const lines =
      lead === 'odds' && at >= 0
        ? [
            `${teamName(lg, who)} ${who === lg.myRosterId ? 'are' : 'is'} at ${pctOf(race[at].p)} to make the playoffs, ${ordinal(at + 1)} in the race.`,
            cut ? `- The top ${cut} get in; ${at < cut ? `${race[cut]?.t.name ?? 'the next team'} is first out at ${pctOf(race[cut]?.p ?? 0)}` : `${race[cut - 1]?.t.name ?? 'the last team in'} holds the last spot at ${pctOf(race[cut - 1]?.p ?? 0)}`}.` : '',
            race[at + 1] ? `- ${race[at + 1].t.name} is right behind at ${pctOf(race[at + 1].p)}.` : '',
          ]
        : lead === 'trade' && deal
          ? ['Make the offer.', `- ${nameOf(lg, get[0])} fills your flex; you give ${give.map((p) => nameOf(lg, p)).join(' and ')}.`, `- ${teamName(lg, c.partner)} likely says yes.`]
          : lead === 'waivers' && c.free[0]
            ? [`Add ${nm(c.free[0])}.`, `- ${nameOf(lg, c.free[0])} is the best add on the wire.`]
            : lead === 'players' && shown[0]?.kind === 'players' && shown[0].team != null
              ? [`${teamName(lg, shown[0].team)}'s lineup runs through ${nameOf(lg, shown[0].rows[0]?.id ?? '')}.`, `- ${shown[0].rows.length} starters in the core.`]
              : [
                  out && inn ? `Start ${nm(inn)}. Bench ${nm(out)}.` : 'Your lineup is set. No changes.',
                  out && inn ? `- ${nameOf(lg, inn)} projects ${r1(c.pts(inn))} to ${r1(c.pts(out))}, a ${gain}-point edge this week.` : '',
                  `- ${nameOf(lg, c.start[0] ?? '')} stays locked in; nothing on your bench touches him.`,
                ]
    const words = [...lines.filter(Boolean), 'Risk: this is the mock assistant, so the numbers are illustrative.'].join('\n').split(/(?<=\s)/)
    for (let i = 0; i < words.length; i += 3) {
      onEvent({ type: 'text', delta: words.slice(i, i + 3).join('') })
      await sleep(35, signal)
    }
    // Cards land under the answer, once it is in.
    for (const cd of shown) onEvent({ type: 'card', id: id(), card: cd })
    onEvent({ type: 'done', provider: 'mock', model: 'mock-gm', remaining: 19 })
  } catch (e) {
    if (signal.aborted || (e as Error)?.name === 'AbortError') onEvent({ type: 'error', code: 'aborted', message: ERRORS.aborted })
    else onEvent({ type: 'error', code: 'provider', message: `Mock failed: ${(e as Error)?.message ?? e}` })
  }
}

/** The mock's start-or-sit read: two or three sentences on the options, best first by the model's week. */
export const startSitTake = (lg: AsgmLeague, week: number, options: string[][]) => {
  const h = lg.data.horizon.find((x) => x.week === week)?.pts
  const pts = (id: string) => h?.[id] ?? lg.data.projections?.[id] ?? 0
  const score = (o: string[]) => o.reduce((s, id) => s + pts(id), 0)
  const ranked = [...options].sort((a, b) => score(b) - score(a))
  const [a, b] = ranked
  if (!a || !b) return 'Add a second player and I’ll make the call.'
  const nm = (o: string[]) => o.map((id) => nameOf(lg, id).replace(/\.$/, '')).join(' and ')
  const d = score(a) - score(b)
  const close = d < 1.5
  const m = a.length === 1 ? nflMatchup(lg, a[0], week) : null
  return [
    `${close ? 'Lean' : 'Start'} ${nm(a)}${close ? ', but it’s close' : ''}.`,
    `${a.length > 1 ? 'They project' : `${pronouns(lg.data.players[a[0]]?.pos).He} projects`} ${r1(score(a))} to ${r1(score(b))} for ${nm(b)}${close ? '; injury news before kickoff should settle it' : ''}.`,
    m && m.dir !== 'neutral' ? `${m.opp} is a ${m.dir === 'favorable' ? 'soft' : 'tough'} draw for a ${m.pos}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export const MOCK_ERRORS = ERRORS
