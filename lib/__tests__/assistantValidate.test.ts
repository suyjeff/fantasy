import { describe, expect, it } from 'vitest'
import { addFacts, emptyFacts, type Facts } from '../assistant/judge'
import { allowsText, matchupText, nflMatchup, rankWords } from '../assistant/resolve'
import { runTool } from '../assistant/tools'
import { badNumbers, checkAnswer, claimsIn, corrections, repairNote, stance, ungrounded, type Issue } from '../assistant/validate'
import { fixtureLeague } from './assistantFixture'

// The check on an answer, against the fixture league (week 11 of 2026, asking as Waiver Wolves). Jameson Williams
// (10.3, vs TB: neutral) against Josh Downs (7.1, vs ARI: favorable, ARI allows the 5th-most WR pts) is this league's
// version of the reported Diggs-vs-Smith answer: the projection leader is not the one with the soft matchup.
const lg = fixtureLeague()
const id = (name: string) => Object.values(lg.data.players).find((p) => p.name === name)!.id

const factsOf = async (tool: string, args: Record<string, unknown>) => {
  const r = await runTool(tool, args, lg)
  expect(r.ok).toBe(true)
  return { facts: addFacts(emptyFacts(), r.facts), text: r.text }
}

let ss: { facts: Facts; text: string }
const check = async (answer: string, f?: { facts: Facts; text: string }) => {
  ss ??= await factsOf('start_sit', { players: ['Jameson Williams', 'Josh Downs'] })
  const use = f ?? ss
  return checkAnswer(lg, answer, use.facts, use.text)
}
const kinds = (xs: Issue[]) => xs.map((x) => x.kind)

describe('matchup wording', () => {
  it('says which way a rank is good, and leads with the effect on the player', () => {
    expect(rankWords(1, 32)).toBe('the most')
    expect(rankWords(3, 32)).toBe('the 3rd-most')
    expect(rankWords(16, 32)).toBe('the 16th-most')
    expect(rankWords(17, 32)).toBe('the 16th-fewest')
    expect(rankWords(25, 32)).toBe('the 8th-fewest')
    expect(rankWords(32, 32)).toBe('the fewest')
    expect(matchupText(lg, id('Josh Downs'), 11)).toBe('vs ARI, favorable matchup (ARI allows the 5th-most WR pts, +12% vs avg)')
    expect(matchupText(lg, id('Chuba Hubbard'), 11)).toBe('vs BAL, unfavorable matchup (BAL allows the 8th-fewest RB pts, −8% vs avg)')
    expect(matchupText(lg, id('Blake Corum'), 11)).toBe('BYE')
    const m = nflMatchup(lg, id('Kyle Monangai'), 11)!
    expect(m).toMatchObject({ opp: 'NO', rank: 1, dir: 'favorable' })
    expect(allowsText(m)).toBe('NO allows the most RB pts (+26% vs avg)')
  })

  it('never prints a bare defense rank in any tool', async () => {
    const calls: [string, Record<string, unknown>][] = [
      ['lineup', {}],
      ['start_sit', { players: ['Jameson Williams', 'Josh Downs'] }],
      ['player', { player: 'CeeDee Lamb' }],
      ['compare_players', { players: ['Zay Flowers', 'Jameson Williams'], span: 'playoffs' }],
      ['waivers', {}],
      ['waivers', { position: 'WR' }],
      ['rankings', { position: 'RB' }],
      ['matchup', {}],
    ]
    for (const [t, a] of calls) {
      const r = await runTool(t, a, lg)
      expect(r.ok, t).toBe(true)
      expect(r.text, t).not.toMatch(/#\d+\/\d+|pts allowed to \w+, (soft|tough|neutral)\)|#\d+ = |rank #\d+ vs|\[1=softest\]/)
      for (const c of r.cards ?? []) expect(JSON.stringify(c), t).not.toMatch(/#\d+\/\d+/)
    }
  })
})

describe('the answer check: matchup words (b)', () => {
  it('catches the reported mistake: a soft defense called tough', async () => {
    const issues = await check("Start Jameson Williams. Josh Downs' matchup is tough (ARI WR defense #5) and he lags Williams by 3.2 projected points; benching him improves upside.")
    expect(kinds(issues)).toEqual(['matchup'])
    expect(issues[0]).toMatchObject({ id: id('Josh Downs'), said: 'tough' })
    expect(issues[0].note).toBe("You called Josh Downs's matchup tough. Wrong: ARI allows the 5th-most WR pts (+12% vs avg), a favorable matchup for Josh Downs (good for him).")
    expect(issues[0].fix).toBe("Correction: ARI allows the 5th-most WR points (+12% vs average); that's a favorable matchup for Josh Downs.")
  })

  it('reads the claim off the noun it modifies: a good matchup is soft, a good defense is tough', async () => {
    expect(kinds(await check('Josh Downs has a tough matchup.'))).toEqual(['matchup'])
    expect(kinds(await check('Downs faces a stingy ARI secondary.'))).toEqual(['matchup'])
    expect(kinds(await check('Josh Downs faces a good ARI defense.'))).toEqual(['matchup'])
    expect(kinds(await check('ARI is an elite defense against receivers, so expect little from Downs.'))).toEqual(['matchup'])
    expect(kinds(await check('A tough draw for Josh Downs this week.'))).toEqual(['matchup'])
    expect(await check('Josh Downs has a good matchup: ARI allows the 5th-most WR points.')).toEqual([])
    expect(await check('Josh Downs gets a soft ARI defense.')).toEqual([])
    expect(await check('ARI has a weak pass defense, good news for Downs.')).toEqual([])
    expect(await check("Downs' matchup is favorable (+12% vs average).")).toEqual([])
  })

  it('takes negations as negations, and lets a hedge go', async () => {
    expect(await check('Josh Downs is not facing a tough matchup.')).toEqual([])
    expect(await check("Downs' matchup isn't tough at all.")).toEqual([])
    expect(await check('It is no tough matchup for Downs.')).toEqual([])
    expect(kinds(await check("Downs' matchup isn't soft."))).toEqual(['matchup'])
    expect(await check("Downs' matchup is not as soft as it looks.")).toEqual([])
    expect(await check("Downs' matchup is not that tough.")).toEqual([])
  })

  it('leaves other players, other weeks, other defenses and other senses alone', async () => {
    // Williams is neutral: "tough" for a middling defense is a judgment, not a contradiction.
    expect(await check('Jameson Williams has a tough matchup with TB.')).toEqual([])
    // A player the tools did not show is not checked.
    expect(await check("Ja'Marr Chase has a tough matchup.")).toEqual([])
    expect(await check('Downs had a tough matchup last week.')).toEqual([])
    expect(await check('Downs struggled against a tough DEN defense.')).toEqual([])
    expect(await check('Downs is hard to trust in this matchup.')).toEqual([])
    expect(await check('This is a tough call: Downs has the better matchup.')).toEqual([])
    expect(await check('The tough part: Josh Downs projects 7.1.')).toEqual([])
    // His own game, not his opponent: a great game is not a soft defense.
    expect(await check('Chuba Hubbard is coming off a great game.', undefined)).toEqual([])
    // Two players in one clause, each with his own word.
    expect(await check('Williams has a neutral matchup while Downs has a soft one.')).toEqual([])
    expect(kinds(await check('Williams has a neutral matchup, but Downs has a brutal one.'))).toEqual(['matchup'])
  })

  it('checks comparisons between the two players weighed', async () => {
    expect(await check('Josh Downs has a softer matchup than Jameson Williams.')).toEqual([])
    expect(await check('Jameson Williams has the tougher matchup.')).toEqual([])
    expect(kinds(await check('Jameson Williams has a softer matchup than Josh Downs.'))).toEqual(['matchup'])
    expect(kinds(await check("Downs' matchup is tougher than Williams'."))).toEqual(['matchup'])
    expect(kinds(await check('Jameson Williams has the softer matchup.'))).toEqual(['matchup'])
  })

  it('checks a schedule claim against the schedule, not the week', async () => {
    const f = await factsOf('compare_players', { players: ['Jameson Williams', 'Josh Downs'], span: 'playoffs' })
    expect(f.text).toMatch(/^Call: Jameson Williams is the better bet for the playoffs, weeks 15–17 \(\+6\.7 expected pts over 3 weeks\), though Josh Downs has the softer schedule \(his opponents allow \+14% WR pts vs average, Jameson Williams's −4%\)\./)
    expect(await check('Josh Downs has the softer playoff schedule (+14% vs −4%), but Jameson Williams is the better bet.', f)).toEqual([])
    const wrong = await check('Jameson Williams has the softer playoff schedule.', f)
    expect(kinds(wrong)).toEqual(['matchup'])
    expect(wrong[0].fix).toBe("Correction: Josh Downs has the softer schedule (opponents allow +14% WR pts vs average); Jameson Williams's is tougher (opponents allow −4% WR pts vs average).")
    expect(kinds(await check("Josh Downs' playoff schedule is brutal.", f))).toEqual(['matchup'])
  })
})

describe('the answer check: regressions toward precision', () => {
  it('reads "opponent" and "spot" as no matchup noun', async () => {
    expect(await check('Josh Downs faces a tough opponent.')).toEqual([])
    expect(await check('Downs is in a tough spot.')).toEqual([])
  })

  it('takes "far from" as a negation, "by far" and "No. 1" as not', async () => {
    expect(await check('Josh Downs has by far the best matchup.')).toEqual([])
    expect(await check('Downs has by far the easiest matchup on your roster.')).toEqual([])
    expect(kinds(await check('That is far from a soft matchup for Downs.'))).toEqual(['matchup'])
    expect(claimsIn('the no. 1 soft matchup').map((c) => c.claim)).toEqual(['soft'])
    expect(claimsIn('no soft matchup').map((c) => c.claim)).toEqual(['not soft'])
  })

  it('skips a claim two names could own, unless a possessive ties it to one', async () => {
    expect(await check('Start Williams over Downs despite a tough matchup.')).toEqual([])
    expect(await check('Start Williams over Downs despite the tough matchup.')).toEqual([])
    expect(await check("Start Williams over Downs despite Downs' soft matchup.")).toEqual([])
    expect(kinds(await check("Start Williams over Downs despite Downs' tough matchup."))).toEqual(['matchup'])
  })

  it('checks a player seen only in a fantasy matchup only when his NFL opponent is named', async () => {
    const m = await factsOf('matchup', {})
    expect(m.facts.seen.every((x) => x.loose)).toBe(true)
    // McBride (TE, ARI) is at KC: favorable.
    expect(await check('Trey McBride has a tough matchup this week.', m)).toEqual([])
    expect(await check('Pocket Passers are a tough opponent, and McBride has a tough draw too.', m)).toEqual([])
    expect(kinds(await check('Trey McBride has a tough matchup at KC.', m))).toEqual(['matchup'])
  })
})

describe('the answer check: the call (a)', () => {
  const who = () => [
    { id: id('Jameson Williams'), seq: ['jameson', 'williams'] },
    { id: id('Josh Downs'), seq: ['josh', 'downs'] },
    { id: id('Jameson Williams'), seq: ['williams'] },
    { id: id('Josh Downs'), seq: ['downs'] },
  ]
  it('reads who a first line starts and sits', () => {
    const W = id('Jameson Williams')
    const D = id('Josh Downs')
    const read = (s: string) => {
      const r = stance(s, who())
      return r.unclear ? 'unclear' : Object.fromEntries(r.said)
    }
    expect(read('Start Jameson Williams over Josh Downs.')).toEqual({ [W]: 'start', [D]: 'sit' })
    expect(read('Bench Downs for Williams.')).toEqual({ [D]: 'sit', [W]: 'start' })
    expect(read('Williams over Downs.')).toEqual({ [W]: 'start', [D]: 'sit' })
    expect(read("Don't start Downs.")).toEqual({ [D]: 'sit' })
    expect(read("Don't overthink it: start Williams.")).toEqual({ [W]: 'start' })
    expect(read('Start Williams. Downs sits.')).toEqual({ [W]: 'start', [D]: 'sit' })
    // The call in plain words, as the prompt asks for it, and with the app's own label left on by mistake.
    expect(read('Start Jameson Williams. Bench Josh Downs.')).toEqual({ [W]: 'start', [D]: 'sit' })
    expect(read('Call for Waiver Wolves (you): start Williams over Downs.')).toEqual({ [W]: 'start', [D]: 'sit' })
    // The fallback is not the call.
    expect(read('Start Williams; if he is ruled out, start Downs.')).toEqual({ [W]: 'start' })
    expect(read('Start Williams, unless he is out: then Downs.')).toEqual({ [W]: 'start' })
    // Commas, dashes, brackets, "not", "rather than", "instead of", and benching by "keep … on the bench".
    expect(read('Start Williams, not Downs.')).toEqual({ [W]: 'start', [D]: 'sit' })
    expect(read('Start Williams rather than Downs.')).toEqual({ [W]: 'start', [D]: 'sit' })
    expect(read('Start Williams instead of Downs.')).toEqual({ [W]: 'start', [D]: 'sit' })
    expect(read('Bench Downs, not Williams.')).toEqual({ [D]: 'sit', [W]: 'start' })
    expect(read('Keep Downs on the bench.')).toEqual({ [D]: 'sit' })
    expect(read('Keep Williams in your lineup.')).toEqual({ [W]: 'start' })
    expect(read('Start Williams (Downs sits).')).toEqual({ [W]: 'start', [D]: 'sit' })
    // A name with no clear part makes the whole line unclear: no flag can come of it.
    expect(read('Start Williams — Downs is questionable.')).toBe('unclear')
    expect(read('Start Williams, Downs has the softer matchup.')).toBe('unclear')
    expect(read('Williams is the play over Downs.')).toBe('unclear')
  })

  it('catches a first line that turns the call around, and nothing else', async () => {
    expect(await check('Start Jameson Williams over Josh Downs.\n- 10.3 projected to 7.1.')).toEqual([])
    expect(await check('Start Williams.')).toEqual([])
    const wrong = await check('Start Josh Downs.\n- ARI allows the 5th-most WR points.')
    expect(kinds(wrong)).toEqual(['call'])
    expect(wrong[0].fix).toBe('Correction: Start Jameson Williams over Josh Downs (in the best week 11 lineup at WR; +3.2 projected).')
    expect(kinds(await check('Bench Jameson Williams for Josh Downs.'))).toEqual(['call'])
    expect(kinds(await check('Downs over Williams this week.'))).toEqual(['call'])
    // Only the first line is the call: a later "start Downs if Williams is ruled out" is not.
    expect(await check('Start Jameson Williams.\nRisk: if he is ruled out, start Josh Downs.')).toEqual([])
  })

  it('checks a trade verdict only on a plain verdict', async () => {
    const t = await factsOf('evaluate_trade', { give: ['Chuba Hubbard'], get: ['Puka Nacua'] })
    expect(kinds(await check('Make the offer. Puka Nacua is a WR1 when healthy.', t))).toEqual(['call'])
    expect(kinds(await check('Accept.', t))).toEqual(['call'])
    // The app's label left on the first line does not hide the verdict after it.
    expect(kinds(await check('Verdict: Make the offer.', t))).toEqual(['call'])
    expect(kinds(await check('Bottom line: accept.', t))).toEqual(['call'])
    expect(kinds(await check('Call for Waiver Wolves (you): make the offer.', t))).toEqual(['call'])
    expect(await check('Verdict: decline.', t)).toEqual([])
    expect(await check("Decline. It costs you 4.2 pts/wk and 8 points of playoff odds.", t)).toEqual([])
    expect(await check('Pass on this one.', t)).toEqual([])
    expect(await check("Don't make this trade.", t)).toEqual([])
    expect(await check("Yes, they'd take it, which is the problem: decline.", t)).toEqual([])
  })
})

describe('the answer check: numbers (c)', () => {
  it('reuses the eval’s grounding check and lets roundings and differences through', () => {
    expect(ungrounded('He projects 14.7 in week 11.', 'week 11 proj 10.3')).toEqual(['14.7'])
    expect(badNumbers('He projects 14.7.', 'proj 10.3 · 7.1')).toEqual(['14.7'])
    expect(badNumbers('About 10 points: 10.3 to 7.1, 3.2 more than Downs.', 'proj 10.3 · 7.1')).toEqual([])
    // Arithmetic counts only on numbers the answer states.
    expect(badNumbers('3.2 more than Downs.', 'proj 10.3 · 7.1')).toEqual(['3.2'])
    expect(badNumbers('Week 3, 2 of 4.', 'nothing')).toEqual([])
    expect(badNumbers('A 3 in 4 shot, 9 of them.', 'nothing')).toEqual([])
    expect(badNumbers('A 9 in 10 shot.', 'nothing')).toEqual(['10'])
  })

  it('flags a number the tools never gave', async () => {
    const issues = await check('Start Jameson Williams. He projects 14.7, a clear edge.')
    expect(kinds(issues)).toEqual(['number'])
    expect(issues[0].fix).toMatch(/^Correction: 14\.7 isn't in the data/)
  })
})

describe('repair and correction text', () => {
  it('names the exact error and the right fact, tersely', async () => {
    const issues = await check('Start Josh Downs. His matchup is tough.')
    expect(kinds(issues)).toEqual(['call', 'matchup'])
    const note = repairNote(issues)
    expect(note).toMatch(/^Your answer contradicts the app's data:\n- Your first line contradicts the app's call\. The call is: start Jameson Williams over Josh Downs/)
    expect(note).toMatch(/ARI allows the 5th-most WR pts \(\+12% vs avg\), a favorable matchup for Josh Downs/)
    expect(note).toMatch(/no tools, no apology/)
    expect(corrections(issues).split('\n')).toHaveLength(2)
  })

  it('reads claims in isolation', () => {
    expect(claimsIn('his matchup this week is tough').map((c) => c.claim)).toEqual(['tough'])
    expect(claimsIn('not a soft matchup').map((c) => c.claim)).toEqual(['not soft'])
    expect(claimsIn('a good defense').map((c) => c.claim)).toEqual(['tough'])
    expect(claimsIn('a bad matchup').map((c) => c.claim)).toEqual(['tough'])
    expect(claimsIn('a weak secondary').map((c) => c.claim)).toEqual(['soft'])
    expect(claimsIn('hard to start').map((c) => c.claim)).toEqual([])
    expect(claimsIn('a softer matchup than Smith')[0]).toMatchObject({ claim: 'soft', comparative: true })
  })
})
