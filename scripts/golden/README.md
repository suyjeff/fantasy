# Golden check for the model

Proves that a cleanup changes nothing. It loads eight leagues offline through the app's own loader, runs the real build
(`src/engine/engine.ts`), then everything the pages compute from it, and compares the lot with a recorded copy. Any
changed number, name or order fails.

    npx vitest run --config scripts/golden/vitest.config.mts      # check (about 25-40 s, one process, 4 MB of baseline)
    node scripts/golden/compare.mjs                               # after a failure: which outputs moved, and by how much
    GOLDEN_ONLY=wk13,wk5 npx vitest run --config scripts/golden/vitest.config.mts     # some leagues only
    GOLDEN_RECORD=1 npx vitest run --config scripts/golden/vitest.config.mts          # accept an intended change

Install: copy this folder to `scripts/golden/` in the repo (it needs the `@/` alias and the two fixtures already
committed). `npm test` would also collect `golden.test.ts` unless `scripts/golden/**` is excluded in `vite.config.mts`.
The baseline in `base/` was recorded at commit f55d2f3. `out/` is scratch: do not commit it.

Working order for a cleanup: run it on the untouched tree first, make one change, run it again. Record a new baseline
only in the commit that means to change a number, and paste the output of `compare.mjs` into it.

## Leagues

| Name | What it is |
|---|---|
| asgm11 | the 10-team test fixture, week 11, props for the week, no history |
| wk13 | the 12-team recorded league, week 13: divisions, FAAB, props, expert ranks, draft, last season |
| wk5 | the same, rewound to week 5 |
| playoffs15 | the same in week 15; weeks 13-14 and the bracket are made up |
| preseason | the same before week 1, values from last season's matchups |
| superflex9 | the same turned into full PPR superflex with median games and two-week rounds; no FAAB, ranks, draft or history |
| results13 | the same with the projections feed down |
| nudged13 | wk13 with a user's player nudges on every roster |

## Outputs compared

Loader (horizon, injury context, availability, usage, props, ranks, draft), player values, standings, power, trade
prices and roles, Elo, backtest, manager behaviour, momentum, FAAB state, forecast and season odds, stakes, the worker's
pack/unpack round trip, trades for three managers with each read, the odds effect of the best trade, 774-946 hand-built
deals per league, waiver plan and bids, streamers, moves for every team, the week's slate, one-game lineups, playoff
paths, reach, bracket odds, the weekly recap and scouting reports.

## Not covered

- ESPN leagues, best ball, IDP, real keeper or dynasty leagues, three-team deals
- games in progress, the live store, and anything drawn on screen
- trade grades and their shared lessons, share links, saved settings
- a real winners or losers bracket from Sleeper (the bracket here is seeded by the app)
- preseason values taken from last year's stats, and weather or start/sit extras that need their own requests

A pass means "no number moved in these eight leagues", not "no bug". `npm test` still has to pass.
