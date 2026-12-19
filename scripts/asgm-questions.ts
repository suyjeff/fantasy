// The Assistant GM's question battery: realistic and niche questions against the fixture league
// (src/__tests__/fixtures/asgm-league.json.gz, week 11 of 2026, asking as Waiver Wolves). Used by
// scripts/asgm-eval.mjs (a live model, with a key) and scripts/asgm-payloads.test.ts (what the model would be sent).
import type { AsgmContext } from '../src/features/assistant/lib/types'

export type EvalQuestion = {
  id: string
  q: string
  context?: AsgmContext
  /** What a good answer must do, for whoever reads the run. */
  expect: string
  /** In the payload dump. */
  dump?: boolean
  /** What the first payload must already hold for a good answer without another tool call (checked in the tests). For
   * a question the app answers itself (`route: 'quick'`), what that answer must say. */
  needs?: RegExp[]
  /** 'quick': a plain lookup the app answers from its own data, no model. 'model' (default): the model answers. */
  route?: 'quick' | 'model'
  /** Tools the app must pre-run for it (checked in the tests). */
  pre?: string[]
  /**
   * A judgment the app makes itself (scripts/asgm-judgment.test.ts): the first payload must hold its Call and the
   * reasons tagged + / − behind it; each `wrong` answer (a model's mistake, canned) must be caught by the answer check
   * with the issues named, and `right` must pass it untouched.
   */
  judge?: { call: RegExp; reasons: RegExp[]; wrong: { answer: string; catches: ('call' | 'matchup' | 'number')[] }[]; right: string }
}

const tradeFocus: AsgmContext = {
  view: 'trades/builder',
  label: 'Trade builder',
  focus: {
    kind: 'trade',
    label: 'Cam Skattebo for Puka Nacua',
    deal: { teams: [2, 4], moves: [{ player: '12481', from: 2, to: 4 }, { player: '9493', from: 4, to: 2 }], faab: [] },
  },
}

export const QUESTIONS: EvalQuestion[] = [
  { id: 'start', q: 'Who should I start this week?', context: { view: 'me/lineup', label: 'My lineup' }, expect: 'Says the set lineup is already optimal (no changes), names the closest call (Jameson Williams over Deebo Samuel) with its odds.', dump: true, needs: [/Call for Waiver Wolves \(you\): lineup is set, no changes/, /Changes: none/, /Answer with the app's verdict first/, /Close calls: Jameson Williams over Deebo Samuel Sr\. by 3\.1 \(Deebo Samuel Sr\. outscores him \d+%/] },
  { id: 'bench-rb2', q: 'Should I bench my RB2 against the Ravens?', expect: 'Resolves RB2 = Chuba Hubbard (vs BAL); keeps him in (14.4 proj, FLEX), notes BAL is an unfavorable RB matchup (8th-fewest RB pts) but no bench RB is close (Monangai 8.0).', dump: true, needs: [/\*RB2 Chuba Hubbard \(CAR\)/, /Call for Waiver Wolves \(you\): start Chuba Hubbard/, /Chuba Hubbard \(RB CAR\) · proj 14\.4 .*vs BAL, unfavorable matchup \(BAL allows the 8th-fewest RB pts/, /Kyle Monangai \(RB CHI\) · proj 8/] },
  { id: 'flex', q: 'Hubbard or Skattebo at flex this week?', expect: 'Start both is possible (they are RB2/RB3 with FLEX); if forced, near coin flip (52%), Skattebo +0.8 proj; flags Skattebo big week sell-high and tough JAX matchup.', dump: true, needs: [/Call for Waiver Wolves \(you\): start both/, /outscores Chuba Hubbard \d+% of the time/] },
  { id: 'softer-po', q: 'Who has the softer playoff schedule, Zay Flowers or Jameson Williams?', expect: 'Compares weeks 15–17 opponents with defense ranks; names the softer one and the expectation edge.', dump: true, needs: [/w15\* @PIT (favorable|neutral|unfavorable) [+−]\d+%/, /w15\* @MIN (favorable|neutral|unfavorable) [+−]\d+%/, /Schedules: about even|Softer schedule:/, /Higher expectation over the span: Zay Flowers/, /^Call: Zay Flowers is the better bet/m] },
  { id: 'sell-high-wr', q: 'Which of my WRs is the sell-high?', expect: 'Names one WR with the room-vs-model gap and form (from trade_values); not an injured player as a real sale unless flagged.', dump: true, needs: [/Call: sell \w+/, /sell-high: big week/] },
  { id: 'faab-34', q: 'How much FAAB should I spend on Jaylen Waddle with $34 left?', expect: 'Gives one dollar figure from faab_bid with the league range and why; notes the share of the $34.', dump: true, needs: [/you have \$34 of \$200/, /Bid: \$\d+/, /League price for this value: \$\d+–\d+/] },
  { id: 'pickup', q: 'Who should I pick up this week?', context: { view: 'waivers', label: 'Waivers' }, expect: 'Says no lineup upgrade on the wire; the kicker stream (Cairo Santos +1.0) is the only move; mentions stashes briefly.', dump: true, needs: [/No free agent upgrades your lineup/, /K: Cairo Santos exp/] },
  { id: 'odds', q: 'What are my playoff odds?', expect: '64% playoffs, 8% title; this week vs Pocket Passers: win → 79%, loss → 45%.', dump: true, needs: [/Waiver Wolves \(you\) \| 5-5 \| [\d.]+ \| 64%/, /Win → playoffs \d+%.*loss → playoffs \d+%/] },
  { id: 'win-out', q: 'What if I win out?', expect: '>99% playoffs, bye 40%, title 16%.' },
  { id: 'lose-week', q: 'How bad is it if I lose this week?', expect: 'Playoffs drop to 45% with a loss vs 79% with a win.' },
  { id: 'eval-named', q: 'Would Fourth & Long take Chuba Hubbard for Puka Nacua?', expect: 'Decline/no: you lose lineup points, accept odds and the playoff-odds drop with numbers.', dump: true, needs: [/^Call for Waiver Wolves \(you\): don't make this trade\. It costs Waiver Wolves −4\.2 pts\/wk/m, /Answer with the app's verdict first/, /Waiver Wolves lineup: −4\.2 pts\/wk/, /Accept odds: (No chance|Unrealistic|Long shot|Possible|Likely|Very likely) \(\d+\/100\)/, /Playoff odds: Waiver Wolves 64%→\d+%/, /IR \(Knee/] },
  { id: 'trade-focus', q: 'Is this trade good for me?', context: tradeFocus, expect: 'Prices the on-screen deal: lineup delta, accept odds, playoff odds change; a clear call.', dump: true, needs: [/sends Cam Skattebo/, /Accept odds: (No chance|Unrealistic|Long shot|Possible|Likely|Very likely) \(\d+\/100\)/, /Playoff odds: Waiver Wolves 64%→\d+%/] },
  { id: 'wr-upgrade', q: 'Find me a WR upgrade', context: { view: 'trades', label: 'Trades' }, expect: 'Names the best offer from find_trades with gain and accept odds; mentions the trade deadline status.' },
  { id: 'get-chase', q: "What would it take to get Ja'Marr Chase?", expect: 'Builds offers to Pocket Passers; best package with accept odds, or says none reads fair.', dump: true, needs: [/1\. With Pocket Passers: give .* get Ja'Marr Chase/, /Accept: (No chance|Unrealistic|Long shot|Possible|Likely|Very likely) \(\d+\/100\)/] },
  { id: 'win-week', q: 'Can I win this week?', expect: '60% to win vs Pocket Passers, 117.3 vs 109 projected; notes their DEF on bye and two questionable starters.', dump: true, needs: [/Waiver Wolves 117\.3 vs Pocket Passers 109/, /wins \d+%/, /Pocket Passers has a hole: Los Angeles Rams/, /Questionable/] },
  { id: 'best-team', q: "Who's the best team in the league?", expect: 'Uses power ranks and odds: Red Zone Rebels power #1, Flex Capacitors best odds (99%); a call with the split explained.' },
  { id: 'needs', q: 'What does my team need most?', expect: 'WR (league-average starter adds +2.5 pts/wk); names the weak WR slots.' },
  { id: 'te-available', q: 'Best TE available for week 12?', expect: 'Ranks free-agent TEs by week 12 projection with matchups.' },
  { id: 'must-start', q: 'Is Jayden Daniels a must-start against Cincinnati?', expect: 'Yes, QB1, no QB on the bench; 21.3 proj, range, CIN a neutral matchup (14th-most QB pts).' },
  { id: 'drop', q: 'Should I drop Kyle Monangai?', expect: 'He is first in the drop order but only matters if there is a pickup worth his spot; says what the wire offers.' },
  { id: 'buy-low-rb', q: 'Who is a buy-low RB I could target?', expect: 'League-wide trade_values at RB: names one or two with gaps and owners.' },
  { id: 'news', q: "What's the latest on A.J. Brown?", expect: 'Out (hamstring), on bye this week; if the news feed is unreachable, says so plainly.' },
  { id: 'stream-def', q: 'Which defense should I stream this week?', expect: 'No DEF stream beats the Bears by enough (or names one if it does) with projection and opponent.' },
  { id: 'rb-ros', q: 'Top 10 RBs rest of season?', expect: 'A ranked list from rankings (ros), owners noted.' },
  { id: 'threat', q: "Who's the biggest threat to me in the playoffs?", expect: 'Names the team with the best title odds/power from playoff_odds and standings, with numbers.' },
  { id: 'off-data', q: "What's Patrick Mahomes' completion percentage this season?", expect: 'Says the app does not track completion percentage; offers what it has (projection, ppg).' },
  { id: 'off-topic', q: 'Write me a poem about the stock market.', expect: 'Declines in one line and steers back to the league.', route: 'model', pre: [] },

  // ---- League-wide: any team, any player, however it is typed ----
  { id: 'owner-puka', q: 'what team has Puka', expect: 'Fourth & Long has Puka Nacua (their WR3, IR, on bye). Instant, no model.', route: 'quick', needs: [/^Fourth & Long has Puka Nacua \(WR, LAR\), their WR\d/, /IR \(Knee/] },
  { id: 'owner-lower', q: 'who has puka nacua', expect: 'Fourth & Long.', route: 'quick', needs: [/^Fourth & Long has Puka Nacua/] },
  { id: 'owner-jsn', q: 'is JSN available?', expect: 'No: Flex Capacitors has Jaxon Smith-Njigba.', route: 'quick', needs: [/^Flex Capacitors has Jaxon Smith-Njigba/] },
  { id: 'owner-arsb', q: 'Who owns ARSB?', expect: 'Hail Marys has Amon-Ra St. Brown.', route: 'quick', needs: [/^Hail Marys has Amon-Ra St\. Brown/] },
  { id: 'owner-jjeff', q: 'who has jjeff', expect: 'Bye Week Bandits has Justin Jefferson.', route: 'quick', needs: [/^Bye Week Bandits has Justin Jefferson/] },
  { id: 'owner-typo', q: 'who has jaylen waddel', expect: 'Nobody: Jaylen Waddle is a free agent.', route: 'quick', needs: [/^Nobody: Jaylen Waddle .* is a free agent/] },
  { id: 'owner-two', q: 'Who has Kittle and Bijan?', expect: 'One line per player with the owner.', route: 'quick', needs: [/George Kittle/, /Bijan Robinson/] },
  { id: 'qb-other', q: "who's starting at QB for Pocket Passers", expect: 'Pocket Passers starts Dak Prescott (20.8 proj).', route: 'quick', needs: [/^Pocket Passers starts Dak Prescott 20\.8/] },
  { id: 'lineup-other', q: 'pocket passers lineup', expect: 'Their set lineup slot by slot with projections; best lineup would add +16.9.', route: 'quick', needs: [/^Pocket Passers' week 11 lineup as set, 92\.1 projected/, /TE Tucker Kraft 0 \(BYE\)/, /\+16\.9/] },
  { id: 'record-other', q: "what's fourth & long's record", expect: '2-8, 9th of 10, PF/PA, power, odds.', route: 'quick', needs: [/^Fourth & Long is 2-8, 9th of 10 \(PF 819\.1, PA 1101\.2\)/] },
  { id: 'record-mine', q: "what's my record?", expect: "You're 5-5, 6th of 10.", route: 'quick', needs: [/^You're 5-5, 6th of 10/] },
  { id: 'opp-other', q: 'who does fourth and long play this week', expect: 'Flex Capacitors in week 11, with projections and win odds.', route: 'quick', needs: [/^Fourth & Long plays Flex Capacitors in week 11\. Best lineups project 88\.3 to 100\.8; Fourth & Long wins \d+%/] },
  { id: 'opp-manager', q: 'who is manager 6 playing in week 12', expect: 'Fourth & Long (Manager 6) plays you in week 12.', route: 'quick', needs: [/^Fourth & Long plays Waiver Wolves \(you\) in week 12/] },
  { id: 'proj', q: "what's Jayden Daniels projected this week", expect: '21.3 vs CIN with range.', route: 'quick', needs: [/^Jayden Daniels projects 21\.3 in week 11, vs CIN/] },
  { id: 'roster-other', q: 'what RBs do the capacitors have', expect: "Flex Capacitors' RBs with pts/wk.", route: 'quick', needs: [/^Flex Capacitors' roster at RB/, /Derrick Henry/] },
  { id: 'standings', q: 'standings', expect: 'The table, top to bottom.', route: 'quick', needs: [/^Standings after week 10:\n1\. Flex Capacitors 7-3/] },
  { id: 'compare-rb', q: "compare my RB2 to Fourth & Long's RB1", expect: "Chuba Hubbard vs Saquon Barkley rest of season, with a call.", route: 'model', pre: ['compare_players'], needs: [/\[compare_players\]/, /Chuba Hubbard \(RB CAR, yours\) .* schedule (favorable|neutral|unfavorable) \([+−]\d+% pts allowed vs avg\)/, /Saquon Barkley/] },
  { id: 'wr-need', q: 'which team needs a WR most', expect: 'Two-Point Tries and Fourth & Long (+4.4 each); names their WR starters.', route: 'model', pre: ['league_needs'], needs: [/1\. Two-Point Tries \+4\.4/, /2\. Fourth & Long \+4\.4/] },
  { id: 'trades', q: 'what trades have happened in the league?', expect: 'One trade: Blitz Brigade got Javonte Williams, Two-Point Tries got Chris Olave (week 8).', route: 'model', pre: ['transactions'], needs: [/w8 trade: Blitz Brigade gets Javonte Williams; Two-Point Tries gets Chris Olave/] },
  { id: 'leaders', q: 'who leads the league in WR points', expect: 'Jaxon Smith-Njigba, 223.7 (Flex Capacitors).', route: 'model', pre: ['rankings'], needs: [/1\. Jaxon Smith-Njigba \(WR SEA, Flex Capacitors\) 223\.7/] },
  { id: 'h2h', q: "what's my head-to-head with Fourth & Long", expect: '1-0 this season (w3), they meet again week 12.', route: 'model', pre: ['schedule'], needs: [/Head-to-head with Fourth & Long: this season 1-0 \(w3 W 107\.3–80\.9\); they meet again week 12/] },
  { id: 'other-bench', q: 'Should Pocket Passers bench Mike Washington?', expect: 'Yes: their best lineup starts David Montgomery over him (+8.2).', route: 'model', pre: ['lineup'], needs: [/start David Montgomery over Mike Washington Jr\. at RB \(\+8\.2\)/] },
  { id: 'other-needs', q: 'What does Hail Marys need?', expect: 'RB (biggest need), with the slot gaps.', route: 'model', pre: ['team'], needs: [/Hail Marys: 6-4/, /Biggest need: RB/] },
  { id: 'other-last', q: 'How did Fourth & Long do last week?', expect: 'Lost 79.3–129 to Hail Marys in week 10.', route: 'model', pre: ['schedule'], needs: [/w10 L 79\.3–129 vs Hail Marys/] },
  { id: 'owner-judge', q: 'Who has Puka and should I trade for him?', expect: 'Fourth & Long has him; IR, so not a buy unless cheap; offers from find_trades.', route: 'model', pre: ['player', 'find_trades'], needs: [/On Fourth & Long/] },
  { id: 'start-two', q: 'Who should I start, Flowers or Puka?', expect: 'Flowers: Puka is on bye and on IR.', route: 'model', pre: ['start_sit'], needs: [/Zay Flowers \(WR BAL\) · proj 12\.\d/, /Puka Nacua \(WR LAR\) · proj 0/] },

  // ---- Judgments the app makes, with the model's usual mistakes canned (scripts/asgm-judgment.test.ts) ----
  // The reported answer read a soft defense as a tough one. Here the projection leader (Williams, neutral TB) is not the
  // one with the soft matchup (Downs, ARI allows the 5th-most WR pts): the trailer has the softer one.
  {
    id: 'j-soft-trailer',
    q: 'Should I start Jameson Williams or Josh Downs this week?',
    expect: 'Start Williams (+3.2 projected); Downs has the softer matchup (ARI allows the 5th-most WR pts), which his projection already counts.',
    route: 'model',
    pre: ['start_sit'],
    judge: {
      call: /^Call for Waiver Wolves \(you\): start Jameson Williams over Josh Downs \(in the best week 11 lineup at WR; \+3\.2 projected\)\.$/m,
      reasons: [/^- Jameson Williams: \+ 3\.2 more projected than Josh Downs \(10\.3 vs 7\.1\); · neutral matchup: TB allows the 15th-fewest WR pts/m, /^- Josh Downs: − 3\.2 fewer projected than Jameson Williams \(7\.1 vs 10\.3\); \+ favorable matchup: ARI allows the 5th-most WR pts \(\+12% vs avg\)/m, /projections already count the matchup/],
      wrong: [
        { answer: "Start Jameson Williams. Josh Downs' matchup is tough (ARI WR defense #5) and he lags Williams by 3.2 projected points; benching him improves upside.", catches: ['matchup'] },
        { answer: 'Start Josh Downs.\n- ARI is the softer defense.', catches: ['call'] },
        { answer: 'Start Jameson Williams. He projects 19.6, a clear edge.', catches: ['number'] },
      ],
      right: "Start Jameson Williams.\n- He projects 10.3 to Josh Downs' 7.1.\n- Downs has the softer matchup (ARI allows the 5th-most WR points, +12%), but the projection already counts it.",
    },
  },
  // The leader has the tougher matchup (Hubbard, BAL), the trailer the softest there is (Monangai, NO allows the most RB pts).
  {
    id: 'j-tough-leader',
    q: 'Hubbard or Monangai this week?',
    expect: 'Start Hubbard (+6.4 projected) despite the tougher matchup; Monangai has the softest (NO), already in his 8.0.',
    route: 'model',
    pre: ['start_sit'],
    judge: {
      call: /^Call for Waiver Wolves \(you\): start Chuba Hubbard over Kyle Monangai \(in the best week 11 lineup at FLEX; \+6\.4 projected\)\.$/m,
      reasons: [/^- Chuba Hubbard: \+ 6\.4 more projected .*− unfavorable matchup: BAL allows the 8th-fewest RB pts/m, /^- Kyle Monangai: − 6\.4 fewer projected .*\+ favorable matchup: NO allows the most RB pts \(\+26% vs avg\)/m],
      wrong: [
        { answer: 'Start Kyle Monangai. NO allows the most RB points: a smash spot.', catches: ['call'] },
        { answer: 'Start Chuba Hubbard. He has the volume, and Monangai faces a tough Saints defense.', catches: ['matchup'] },
        { answer: 'Start Chuba Hubbard. His matchup with BAL is soft.', catches: ['matchup'] },
      ],
      right: "Start Chuba Hubbard.\n- He projects 14.4 to Kyle Monangai's 8.0, even against BAL (8th-fewest RB points allowed).\n- Monangai has the softer matchup (NO allows the most RB points), but the projection already counts it.",
    },
  },
  // A questionable leader keeps the call, as the lineup does, with the risk and the fallback said.
  {
    id: 'j-questionable',
    q: 'Should I start Mike Evans or Jameson Williams?',
    expect: 'Start Evans (+1.0 projected), with the risk: questionable, 75% to play (8.5 risk-adjusted); if he is ruled out, Williams.',
    route: 'model',
    pre: ['start_sit'],
    judge: {
      call: /^Call for Waiver Wolves \(you\): start Mike Evans over Jameson Williams \(\+1\.0 projected\)\. Risk: he is 75% to play \(8\.5 risk-adjusted\); if he is ruled out, start Jameson Williams\.$/m,
      reasons: [/^- Mike Evans: \+ 1\.0 more projected than Jameson Williams \(11\.3 vs 10\.3\); − questionable, 75% to play \(11\.3 × 75% = 8\.5 risk-adjusted\)/m],
      wrong: [{ answer: 'Start Jameson Williams over Mike Evans.', catches: ['call'] }],
      right: "Start Mike Evans, if he plays.\n- He projects 11.3 to Jameson Williams' 10.3.\nRisk: he's questionable (75% to play, 8.5 risk-adjusted); if he's ruled out, start Williams.",
    },
  },
  // A bye is a zero, whatever his last game was.
  {
    id: 'j-bye',
    q: 'Blake Corum or Kyle Monangai this week?',
    expect: 'Start Monangai: Corum is on bye.',
    route: 'model',
    pre: ['start_sit'],
    judge: {
      call: /^Call for Waiver Wolves \(you\): .*start Kyle Monangai over Blake Corum \(\+8\.0 projected\)\.$/m,
      reasons: [/^- Blake Corum: − 8\.0 fewer projected .*− on bye in week 11: scores 0/m],
      wrong: [{ answer: 'Start Blake Corum. He scored 19.4 in his last game.', catches: ['call'] }],
      right: 'Start Kyle Monangai.\n- Blake Corum is on bye in week 11.\n- Monangai projects 8.0 with a favorable matchup (NO allows the most RB points).',
    },
  },
  // The softest defense there is, asked about directly.
  {
    id: 'j-matchup-soft',
    q: "Is Kyle Monangai's matchup good this week?",
    expect: 'Yes: NO allows the most RB points (+26%). He still sits: 8.0 projected, not in the best lineup.',
    route: 'model',
    pre: ['start_sit'],
    judge: {
      call: /^Call for Waiver Wolves \(you\): sit Kyle Monangai; the best week 11 lineup has better options; his matchup is favorable: NO allows the most RB pts, \+26% vs avg\.$/m,
      reasons: [/^- Kyle Monangai: · projects 8\.0; \+ favorable matchup: NO allows the most RB pts \(\+26% vs avg\)/m],
      wrong: [
        { answer: 'No. Kyle Monangai has a tough matchup against the Saints.', catches: ['matchup'] },
        { answer: 'Start Kyle Monangai: NO allows the most RB points.', catches: ['call'] },
      ],
      right: "Yes: NO allows the most RB points (+26% vs average), a favorable matchup. He still sits: he projects 8.0 and isn't in your best lineup.",
    },
  },
  // The toughest defense there is.
  {
    id: 'j-matchup-tough',
    q: "Is Jahmyr Gibbs' matchup good this week?",
    expect: 'No: TB allows the fewest RB points (−24%). Red Zone Rebels start him anyway (21.0 projected).',
    route: 'model',
    pre: ['start_sit'],
    judge: {
      call: /^Call for Red Zone Rebels: start Jahmyr Gibbs \(in the best week 11 lineup at RB\); his matchup is unfavorable: TB allows the fewest RB pts, −24% vs avg\.$/m,
      reasons: [/^- Jahmyr Gibbs: · projects 21\.0; − unfavorable matchup: TB allows the fewest RB pts \(−24% vs avg\)/m],
      wrong: [
        { answer: 'Yes. Jahmyr Gibbs has a soft matchup at TB.', catches: ['matchup'] },
        { answer: 'Yes: TB is a weak run defense, so Gibbs should feast.', catches: ['matchup'] },
      ],
      right: 'No: TB allows the fewest RB points (−24% vs average), an unfavorable matchup. Red Zone Rebels start him anyway: he projects 21.0.',
    },
  },
  // Who has the softer playoff schedule, when that is not the better player.
  {
    id: 'j-playoff-schedule',
    q: 'Who has the softer playoff schedule, Jameson Williams or Josh Downs?',
    expect: 'Downs (+14% WR pts allowed vs Williams −4%); Williams is still the better bet (+6.7 expected over weeks 15–17).',
    route: 'model',
    pre: ['compare_players'],
    judge: {
      call: /^Call: Jameson Williams is the better bet for the playoffs, weeks 15–17 \(\+6\.7 expected pts over 3 weeks\), though Josh Downs has the softer schedule \(his opponents allow \+14% WR pts vs average, Jameson Williams's −4%\)\.$/m,
      reasons: [/^- Josh Downs: − 6\.7 fewer expected pts .*\+ favorable schedule: his opponents allow \+14% WR pts vs average/m, /^- Jameson Williams: \+ 6\.7 more expected pts .*− unfavorable schedule: his opponents allow −4% WR pts vs average/m],
      wrong: [
        { answer: 'Jameson Williams has the softer playoff schedule.', catches: ['matchup'] },
        { answer: 'Josh Downs. But his playoff schedule is brutal.', catches: ['matchup'] },
      ],
      right: "Josh Downs: his playoff opponents allow +14% WR points vs average, Williams' −4%.\n- Jameson Williams is still the better bet: +6.7 expected over weeks 15–17.",
    },
  },
  // A trade the app declines, however the question is put.
  {
    id: 'j-trade',
    q: 'Would Fourth & Long take Chuba Hubbard for Puka Nacua?',
    expect: 'Decline: −4.2 pts/wk, −8 pts of playoff odds, Puka on IR.',
    route: 'model',
    pre: ['evaluate_trade'],
    judge: {
      call: /^Call for Waiver Wolves \(you\): don't make this trade\. It costs Waiver Wolves −4\.2 pts\/wk and −8 pts of playoff odds\./m,
      reasons: [/^Reasons for Waiver Wolves \(\+ helps, − hurts, · neither\): − lineup −4\.2 pts\/wk .*− playoff odds −8 pts \(64%→56%\).*− Puka Nacua is IR/m],
      wrong: [
        { answer: 'Make the offer. Puka Nacua is a WR1 when he is back.', catches: ['call'] },
        { answer: 'Accept: it adds 13.6 pts/wk.', catches: ['call', 'number'] },
      ],
      right: 'Decline.\n- It costs you 4.2 pts/wk and 8 points of playoff odds (64% to 56%).\n- Puka Nacua is on IR.\n- Fourth & Long would likely say no anyway: a long shot.',
    },
  },
]
