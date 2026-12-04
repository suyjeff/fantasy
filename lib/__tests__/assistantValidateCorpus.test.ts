import { describe, expect, it } from 'vitest'
import { addFacts, emptyFacts, type Facts } from '../assistant/judge'
import { runTool } from '../assistant/tools'
import { checkAnswer } from '../assistant/validate'
import { fixtureLeague } from './assistantFixture'

// The answer check's false-positive corpus: correct answers, phrased the many ways a model writes them, that must
// draw no finding at all. A false "Correction:" under a right answer, or a repair spent on one, is worse than a miss.
//
// The facts are what a start/sit question about Jameson Williams (10.3, vs TB: neutral) and Josh Downs (7.1, vs ARI:
// favorable, ARI allows the 5th-most WR pts) would carry, plus the lineup, the fantasy matchup and both players'
// playoff schedules (Downs +14%, favorable; Williams −4%, unfavorable). Week 11 of the fixture league.
const lg = fixtureLeague()

const load = async (calls: [string, Record<string, unknown>][]) => {
  const facts: Facts = emptyFacts()
  const texts: string[] = []
  for (const [tool, args] of calls) {
    const r = await runTool(tool, args, lg)
    expect(r.ok, tool).toBe(true)
    addFacts(facts, r.facts)
    texts.push(r.text)
  }
  return { facts, sent: texts.join('\n') }
}

const START_SIT: string[] = [
  "Start Jameson Williams.\n- He projects 10.3 to Josh Downs' 7.1.\n- Downs has the softer matchup (ARI allows the 5th-most WR points), but the projection already counts it.",
  'Start Jameson Williams over Josh Downs. Downs gets a favorable draw against ARI, yet Williams still projects 3.2 more.',
  "Start Williams, not Downs. Downs' matchup is the better one, but not by enough.",
  'Start Williams rather than Downs: 10.3 projected against 7.1.',
  'Start Williams instead of Downs — Downs has the easier matchup, Williams the bigger projection.',
  'Keep Downs on the bench. Williams projects 10.3.',
  'Start Williams. Downs is the one with the soft matchup, but he projects only 7.1.',
  "Williams over Downs. ARI is a weak pass defense, good for Downs, and it's already in his 7.1.",
  'Start Jameson Williams (Josh Downs sits). TB is a middling defense for receivers.',
  'Start Williams. Downs has by far the best matchup of the two, +12% vs average.',
  "Start Williams. Downs' matchup is not a tough one at all.",
  "Start Williams. It's far from a tough matchup for Downs, but the projection decides.",
  'Start Williams. Downs has a softer matchup than Williams this week.',
  'Start Williams. Williams has the tougher matchup, and he still projects more.',
  'Start Williams over Downs despite a tough matchup.',
  'Start Williams over Downs despite the worse matchup.',
  'Start Williams. Your matchup with Pocket Passers is tough, so take the points.',
  'Pocket Passers are a tough opponent this week; start Williams.',
  "Start Williams. You're in a tough fantasy matchup against Pocket Passers, so you need his floor.",
  "Start Williams. Chuba Hubbard has a tough draw against BAL, but he's not part of this decision.",
  'Start Williams. Christian McCaffrey faces a stingy MIN defense.',
  "Start Williams. Cam Skattebo's matchup with JAX is rough: JAX allows the 3rd-fewest RB points.",
  'Start Williams. Kyle Monangai has the best matchup on your roster: NO allows the most RB points.',
  'Start Williams. Trey McBride gets a good matchup at KC.',
  'Start Williams. Deebo Samuel Sr. has an unfavorable matchup with MIN.',
  "Start Williams. Zay Flowers' matchup at CAR is neutral.",
  "Start Williams. ARI's secondary is generous to receivers, which helps Downs.",
  'Start Williams. TB is no pushover, but Williams projects more.',
  "Start Williams. It's a tough call; Downs has the better matchup.",
  'Start Williams. Downs is hard to trust, even in a good matchup.',
  "Start Williams. Don't overthink it.",
  'Start Jameson Williams; if he is ruled out, start Josh Downs.',
  "Start Williams. Downs' playoff schedule is the softer one (+14% vs −4%).",
  'Start Williams. Over the playoffs Downs has a favorable schedule and Williams an unfavorable one.',
  "Start Williams. Williams' playoff schedule is tough: his opponents allow −4% WR points.",
  'Start Williams. Neither matchup is tough enough to matter.',
  "Start Williams. Downs isn't facing a tough defense.",
  'Start Williams. ARI allows the 5th-most WR points, so the matchup is soft for Downs.',
  "Start Williams. The Cardinals' pass defense is leaky, a plus for Downs.",
  'Start Williams. The Bucs are a neutral matchup for Williams.',
  "Start Jameson Williams. He's the safer play at 10.3; Downs has upside against a soft ARI secondary.",
  "Start Williams. ARI is the softer defense, so Downs' matchup is better than Williams'.",
  'Start Williams. Smash spot for Downs, but not enough to pass Williams.',
  'Bench Josh Downs, start Jameson Williams.',
  'Play Jameson Williams; Downs stays on the bench.',
  "Start Williams. Downs' matchup is good, maybe even great, but it's priced in.",
  'Start Williams. No, the matchup does not change it: 3.2 points is the gap.',
  "Start Williams — Downs is a decent flex, but he isn't in your best lineup.",
]

const TRADE: string[] = [
  'Decline. It costs you 4.2 pts/wk and 8 points of playoff odds.',
  "Don't make this trade: Puka Nacua is on IR.",
  'Decline — Fourth & Long would take it, which is the problem.',
  'Pass. You lose 4.2 pts/wk.',
  "Yes, they'd take it, and that's why you shouldn't: decline.",
]

describe('the answer check flags no correct answer', () => {
  it(`start/sit: ${START_SIT.length} phrasings`, async () => {
    expect(START_SIT.length).toBeGreaterThanOrEqual(40)
    const { facts, sent } = await load([
      ['start_sit', { players: ['Jameson Williams', 'Josh Downs'] }],
      ['lineup', {}],
      ['matchup', {}],
      ['compare_players', { players: ['Jameson Williams', 'Josh Downs'], span: 'playoffs' }],
    ])
    const flagged = START_SIT.map((a) => ({ a, issues: checkAnswer(lg, a, facts, sent) })).filter((x) => x.issues.length)
    expect(flagged.map((x) => `${x.a} → ${x.issues.map((i) => i.note).join(' | ')}`)).toEqual([])
  }, 60_000)

  it(`trades: ${TRADE.length} phrasings`, async () => {
    const { facts, sent } = await load([['evaluate_trade', { give: ['Chuba Hubbard'], get: ['Puka Nacua'] }]])
    const flagged = TRADE.map((a) => ({ a, issues: checkAnswer(lg, a, facts, sent) })).filter((x) => x.issues.length)
    expect(flagged.map((x) => `${x.a} → ${x.issues.map((i) => i.note).join(' | ')}`)).toEqual([])
  }, 60_000)
})
