import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import PlayoffOddsLink from '@/shared/ui/PlayoffOddsLink'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'
import { PlayoffStat } from '@/shared/ui/playoffs/Status'
import { ELO, LINEUP_PRIOR_GAMES, SIM } from '@/engine/forecast'
import { MARKET_WEIGHT, MEDIAN_TO_MEAN } from '@/data/lines'
import { useFantasy } from '@/shared/store/fantasy'
import { MONKE } from '@/shared/shell/brand'
import { Badge, N, OddsWord, Panel, Sentences, Stat, StatGrid, Table, cx, fmt, fmtSigned, simOdds, odds, pct, ChevronIcon } from '@/shared/ds'
import { ACCEPT, ODDS_SCALE, TIER_CAP } from '@/engine/behavior'
import { lastName } from '@/shared/lib/names'
import { REPUTATION, draftShare } from '@/engine/currency'
import { COLS, NODES, YOURS, mapEdges, type NodeId } from './modelMap'

/** A weight as the table writes it: two places, no sign. */
const f2 = (v: number) => Math.abs(v).toFixed(2)

// ---------- Overview ----------

/** What the engine does, in four steps with today's numbers, then what it says about you. */
export const OverviewTab = ({ open }: { open: (s: string) => void }) => {
  const { data, analysis, models } = useFantasy('data', 'analysis', 'models')
  const po = usePlayoffs()
  const f = models.forecast
  const me = analysis.myRosterId
  const top = useMemo(() => {
    const id = Object.keys(analysis.market).sort((a, b) => analysis.market[b] - analysis.market[a])[0]
    return id ? { name: data.players[id]?.name ?? id, v: analysis.market[id] } : null
  }, [analysis.market, data.players])
  const lineupRank = useMemo(() => {
    if (me == null) return null
    const xs = analysis.teams.map((t) => analysis.needs[t.rosterId]?.lineup ?? 0).sort((a, b) => b - a)
    return xs.indexOf(analysis.needs[me]?.lineup ?? 0) + 1
  }, [analysis, me])
  const games = data.regularWeeks.length * analysis.teams.length

  const steps = [
    {
      n: '01',
      verb: 'Projects',
      line: 'Points for every player, every week left.',
      fig: `${data.horizon.length} wks × ${Object.keys(analysis.market).length} players`,
      from: 'Sleeper projections, expert ranks, prop lines, injuries',
      tab: 'availability',
    },
    {
      n: '02',
      verb: 'Prices',
      line: 'Value is points over the replacement starter.',
      fig: top ? `top: ${lastName(top.name)} ${fmtSigned(top.v, 1)}/wk` : '–',
      from: 'your lineup slots and league size',
      tab: 'value',
    },
    {
      n: '03',
      verb: 'Simulates',
      line: `Plays the season out ${f ? f.sims.toLocaleString() : 'thousands of'} times.`,
      fig: f ? `σ ${fmt(f.sigma)} · τ ${fmt(f.tau)}` : 'off',
      from: 'ratings, the schedule, weekly noise',
      tab: 'forecast',
    },
    {
      n: '04',
      verb: 'Deals',
      line: 'Searches trades that improve both lineups.',
      fig: `${analysis.teams.length - 1} partners · ${models.behavior.trades.length} trades read`,
      from: 'values, needs, how each manager trades',
      tab: 'behavior',
    },
  ]

  return (
    <>
      <Panel
        title="What it does"
        pad={false}
        actions={
          <button onClick={() => open('system')} className="ff-hit inline-flex items-center gap-1 hover:text-ff-accent">
            wiring <ChevronIcon dir="right" size={9} />
          </button>
        }
      >
        <p className="border-b border-ff-line px-3 py-2 text-12.5 text-ff-text2">
          <span className="font-mono text-ff-text">{MONKE.name}</span> <span className="text-ff-muted">·</span> {MONKE.long}
        </p>
        <ol className="grid grid-cols-1 gap-px bg-ff-line sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((st) => (
            <li key={st.n} className="bg-ff-panel">
              <button onClick={() => open(st.tab)} className="group block size-full px-3 py-3 text-start hover:bg-ff-raised">
                <span className="flex items-baseline gap-2">
                  <span className="text-15 font-medium text-ff-text">{st.verb}</span>
                  <ChevronIcon dir="right" size={10} className="ms-auto self-center text-ff-muted group-hover:text-ff-accent" />
                </span>
                <span className="mt-1 block text-12.5 leading-snug text-ff-text2">{st.line}</span>
                <span className="mt-2 inline-block bg-ff-accent/10 px-1.5 py-0.5 font-mono text-11 text-ff-accent">{st.fig}</span>
                <span className="mt-2 block text-11 leading-snug text-ff-muted">from {st.from}</span>
              </button>
            </li>
          ))}
        </ol>
      </Panel>

      {f && me != null && f.sim[me] && (
        <Panel title="What it says about you" pad={false}>
          <StatGrid className="border-0">
            {po.set ? (
              <PlayoffStat rosterId={me} />
            ) : (
              <>
                <Stat label="Playoffs" value={<PlayoffOddsLink>{simOdds(f.sim[me], 'playoffs')}</PlayoffOddsLink>} meter={f.sim[me].playoffs} sub={`bye ${simOdds(f.sim[me], 'bye')}`} />
                <Stat label="Title" value={simOdds(f.sim[me], 'title')} sub={`final ${simOdds(f.sim[me], 'final')}`} />
              </>
            )}
            <Stat label="Lineup rank" value={lineupRank ? `#${lineupRank}` : '–'} unit={`of ${analysis.teams.length}`} hint="By projected lineup." />
            <Stat label="Biggest hole" value={analysis.needs[me]?.worstPos ?? '–'} tone="warn" hint="Your weakest slot against the league avg." />
          </StatGrid>
        </Panel>
      )}

      <Panel title="How far to trust it" pad={false}>
        <ul className="rule-y rule-ff-line text-12.5 leading-snug text-ff-text2">
          {f && (
            <li className="flex items-baseline justify-between gap-3 px-3 py-2">
              <span>
                A team-week strays <N>±{fmt(f.sigma)}</N> pts from its projection, so single games stay close to coin flips
              </span>
              <button onClick={() => open('forecast')} className="ff-hit inline-flex shrink-0 items-center gap-1 font-mono text-10.5 text-ff-muted hover:text-ff-accent">
                forecast <ChevronIcon dir="right" size={9} />
              </button>
            </li>
          )}
          <li className="flex items-baseline justify-between gap-3 px-3 py-2">
            <span>
              Built on <N>{games}</N> team-games this season{data.history ? (
                <>
                  {' '}
                  plus <N>{data.history.weeks.length}</N> weeks of last season
                </>
              ) : null}
            </span>
            <button onClick={() => open('data')} className="ff-hit inline-flex shrink-0 items-center gap-1 font-mono text-10.5 text-ff-muted hover:text-ff-accent">
              data <ChevronIcon dir="right" size={9} />
            </button>
          </li>
        </ul>
      </Panel>
    </>
  )
}

// ---------- System map ----------

const col = Object.fromEntries(NODES.map((n) => [n.id, n.col])) as Record<NodeId, number>

export const SystemTab = ({ onSub }: { onSub: (s: string) => void }) => {
  const { data, analysis, models, adjust, grades } = useFantasy('data', 'analysis', 'models', 'adjust', 'grades')
  const po = usePlayoffs()
  const f = models.forecast
  const me = analysis.myRosterId
  const removed = Object.values(data.context).reduce((a, c) => a + c.lost, 0)
  const week = data.projectionWeek
  const moved = week == null ? 0 : Object.entries(data.sleeperByWeek[week] ?? {}).filter(([id, x]) => Math.abs((data.projectionsByWeek[week]?.[id] ?? x) - x) >= 1).length
  const byModel = REPUTATION.model / (REPUTATION.model + (data.consensus ? REPUTATION.consensus : 0) + (data.draft ? draftShare(data.regularWeeks.length) : 0))
  const stats: Record<NodeId, string> = {
    proj: `${data.rawHorizon.length} wks ahead · ${Object.keys(data.pastProjections).length} past`,
    projected: `${moved} moved 1+ pt`,
    lines: data.market ? `${data.market.players} priced · wk ${data.market.week}` : 'none open',
    schedule: data.schedule ? `${data.schedule.weeks.length} wks` : 'missing',
    history: `${Object.keys(data.availability).length} players`,
    results: `${data.regularWeeks.length} wks`,
    last: data.history ? `${data.history.season} · ${data.history.weeks.length} wks` : 'none',
    tx: `${data.transactions.length} this season`,
    ecr: data.consensus ? `${data.consensus.matched} matched` : 'unavailable',
    draft: data.draft ? `${data.draft.picks} picks` : 'not used',
    live: `wk ${data.state.week ?? '–'}`,
    avail: `−${fmt(removed, 0)} pts/wk league`,
    nudges: `${Object.keys(adjust.all).length} set`,
    grades: `${grades.lessons.n} graded`,
    horizon: `${data.horizon.length} wks · ${data.horizonMode}`,
    market: `${Object.keys(analysis.market).length} priced`,
    lineup: `${analysis.slots.length} slots`,
    prices: `${pct(byModel)} model`,
    perceived: models.perceived ? 'ECR → pts/wk' : 'off',
    war: `σ ${fmt(analysis.sigma)}`,
    trades: `${analysis.teams.length - 1} partners`,
    momentum: `${Object.keys(models.momentum.form).length} players`,
    sim: f ? `${f.sims.toLocaleString()} × σ ${fmt(f.sigma)}` : 'off',
    rating: f ? `gap ${fmtSigned(f.leagueGap)}` : 'off',
    elo: `K ${ELO.k} · prior ${models.lastSeasonGames ? 'carried' : 'flat'}`,
    composite: 'win % vs avg',
    behavior: `${models.behavior.trades.length} trades seen`,
    faab: models.faab ? `$${fmt(models.faab.rate, 0)} per pt/wk` : 'not used',
    yes: 'index 0–100',
    cards: 'Δ odds · yes-odds',
    odds: me == null ? '–' : po.set ? `you ${odds(po.title(me))} title` : f ? `you ${simOdds(f.sim[me], 'playoffs')}` : '–',
    gameday: `σ ${fmt(f?.sigma ?? models.forecastInput.sigmaFallback)}`,
    startsit: 'each option simulated',
    power: '3 models',
    waivers: models.faab ? 'gain · bid' : 'gain',
  }
  // Once the bracket is set, the odds are the bracket's own.
  const nodes: { id: NodeId; col: number; label: string; tab?: string; note: string }[] = NODES.map((n) =>
    n.id === 'odds' && po.set ? { ...n, label: 'Bracket odds', note: 'Each game left played out from the bracket as it stands, live scores included.' } : n,
  )
  const edges = useMemo(() => mapEdges(po.set), [po.set])

  const wrap = useRef<HTMLDivElement>(null)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [paths, setPaths] = useState<{ from: NodeId; to: NodeId; d: string }[]>([])
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<NodeId | null>(null)

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => {
      const box = el.getBoundingClientRect()
      setSize({ w: box.width, h: box.height })
      if (window.innerWidth < 1024) return setPaths([])
      const rects = COLS.map((_, c) => NODES.filter((n) => n.col === c).map((n) => refs.current[n.id]!.getBoundingClientRect()))
      setPaths(
        edges.flatMap(([from, to]) => {
          const a = refs.current[from]?.getBoundingClientRect()
          const b = refs.current[to]?.getBoundingClientRect()
          if (!a || !b) return []
          const x1 = a.right - box.left
          const y1 = a.top + a.height / 2 - box.top
          const x2 = b.left - box.left
          const y2 = b.top + b.height / 2 - box.top
          if (col[from] === col[to]) {
            // Same column: a short elbow down the gutter, each box's in a lane of its own.
            const lane = NODES.filter((n) => n.col === col[from]).findIndex((n) => n.id === from) % 5
            const gx = a.right - box.left + 4 + lane * 3
            return [{ from, to, d: `M${x1},${y1} H${gx} V${y2} H${b.right - box.left}` }]
          }
          // A curve across each gutter. On the way past a column it runs between two boxes (or under the last), so it never
          // seems to enter one it does not feed.
          let d = `M${x1},${y1}`
          let [x, y] = [x1, y1]
          const curve = (tx: number, ty: number) => {
            d += ` C${(x + tx) / 2},${y} ${(x + tx) / 2},${ty} ${tx},${ty}`
            ;[x, y] = [tx, ty]
          }
          for (let c = col[from] + 1; c < col[to]; c++) {
            const want = y + (y2 - y) / (col[to] - c + 1)
            const gaps = rects[c].map((r) => r.bottom + 4 - box.top)
            const nearest = gaps.reduce((p, g) => (Math.abs(g - want) < Math.abs(p - want) ? g : p))
            curve(rects[c][0].left - box.left, want > gaps.at(-1)! ? want : nearest)
            d += ` H${(x = rects[c][0].right - box.left)}`
          }
          curve(x2, y2)
          return [{ from, to, d }]
        }),
      )
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [data, models, edges])

  const related = useMemo(() => {
    if (!hover) return null
    // Everything upstream and downstream of the hovered node.
    const up = new Set<NodeId>([hover])
    const down = new Set<NodeId>([hover])
    let grew = true
    while (grew) {
      grew = false
      for (const [a, b] of edges) {
        if (down.has(a) && !down.has(b)) (down.add(b), (grew = true))
        if (up.has(b) && !up.has(a)) (up.add(a), (grew = true))
      }
    }
    return new Set([...up, ...down])
  }, [hover, edges])

  const lit = (p: { from: NodeId; to: NodeId }) => !!related && related.has(p.from) && related.has(p.to)
  const feeds = (id: NodeId) => edges.filter(([a]) => a === id).map(([, b]) => nodes.find((n) => n.id === b)!.label)

  return (
    <div className="ff-stack">
      <Panel title="How the models feed each other" pad={false} actions={<span>hover to trace · click to open</span>}>
        <div ref={wrap} className="relative p-3">
          {paths.length > 0 && (
            <svg className="pointer-events-none absolute inset-0" width={size.w} height={size.h} aria-hidden>
              {/* The lit arrows last, over the dimmed ones they share a gap with. */}
              {(related ? [...paths].sort((a, b) => Number(lit(a)) - Number(lit(b))) : paths).map((p) => (
                <path
                  key={`${p.from}-${p.to}`}
                  d={p.d}
                  fill="none"
                  strokeWidth={lit(p) ? 1.5 : 1}
                  className={lit(p) ? 'stroke-ff-accent' : 'stroke-ff-line2'}
                  opacity={related && !lit(p) ? 0.25 : 1}
                />
              ))}
            </svg>
          )}
          <div className="relative grid grid-cols-1 gap-3 lg:grid-cols-5 lg:gap-x-10">
            {COLS.map((c, ci) => (
              <div key={c} className="min-w-0 space-y-2">
                <div className="ff-label">{c}</div>
                {nodes
                  .filter((n) => n.col === ci)
                  .map((n) => {
                    const dim = related && !related.has(n.id)
                    return (
                      <button
                        key={n.id}
                        ref={(el) => {
                          refs.current[n.id] = el
                        }}
                        onMouseEnter={() => setHover(n.id)}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover(n.id)}
                        onBlur={() => setHover(null)}
                        onClick={() => n.tab && onSub(n.tab)}
                        title={n.note}
                        className={cx(
                          'block w-full border bg-ff-panel px-2.5 py-1.5 text-start',
                          YOURS.has(n.id) && 'border-dashed',
                          hover === n.id ? 'border-ff-accent' : dim ? 'border-ff-line/30' : 'border-ff-line hover:border-ff-line2',
                          n.tab ? 'cursor-pointer' : 'cursor-default',
                        )}
                      >
                        {/* The contents fade, not the box: its ground still covers the lit arrows behind it. */}
                        <span className={cx('block transition-opacity', dim && 'opacity-30')}>
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-12.5 text-ff-text">{n.label}</span>
                            {n.tab && <ChevronIcon dir="right" size={10} className="self-center text-ff-muted" />}
                          </span>
                          <span className="num block truncate text-10.5 text-ff-text2">{stats[n.id]}</span>
                          <span className="block font-mono text-9.5 text-ff-muted lg:hidden">→ {feeds(n.id).join(', ') || 'shown'}</span>
                        </span>
                      </button>
                    )
                  })}
              </div>
            ))}
          </div>
        </div>
      </Panel>
      <div className="ff-grid-gap grid grid-cols-1 lg:grid-cols-3">
        <Panel title="Measured" pad={false}>
          <Sentences>
            <li>
              Weekly noise {f ? (
                <>
                  <N>σ {fmt(f.sigma)}</N>, from <N>{f.noiseN}</N> team-weeks
                </>
              ) : (
                'at its fallback'
              )}
            </li>
            <li>How often each player suits up, over two seasons</li>
            <li>Where an injured player&apos;s points go</li>
          </Sentences>
        </Panel>
        <Panel title="Assumed" pad={false}>
          <Sentences>
            <li>
              Next week: props <N>{Math.round(MARKET_WEIGHT * 100)}%</N>, corrected projection <N>{Math.round((1 - MARKET_WEIGHT) * 100)}%</N>
            </li>
            <li>
              Yardage lines are medians: rec <N>×{MEDIAN_TO_MEAN.rec_yd}</N> rush <N>×{MEDIAN_TO_MEAN.rush_yd}</N> pass <N>×{MEDIAN_TO_MEAN.pass_yd}</N>
            </li>
            <li>
              Season drift <N>τ = {SIM.tauShare}σ</N>, <N>{Math.round(SIM.persistence * 100)}%</N> of edges persist (fitted, 688 league-seasons)
            </li>
            <li>
              Elo <N>K={ELO.k}</N>, <N>⅓</N> regressed each summer (538)
            </li>
            <li>
              Lineup gap: the league counts as <N>{LINEUP_PRIOR_GAMES}</N> game of the team&apos;s own
            </li>
          </Sentences>
        </Panel>
        <Panel title="Settled by evidence" pad={false}>
          <Sentences>
            <li>
              Lineups set on the corrected projection beat Sleeper’s by <N>0.3</N> pts a week (2022–26, 650 leagues)
            </li>
            <li>
              Form is left out: it made next-week predictions worse
            </li>
            <li>
              On 25,225 games from 2025 the forecast picked <N>67%</N> of winners, Elo <N>64%</N>
            </li>
          </Sentences>
        </Panel>
      </div>
    </div>
  )
}

// ---------- Forecast ----------

export const ForecastTab = () => {
  const { models, analysis } = useFantasy('models', 'analysis')
  const f = models.forecast
  if (!f) return <Panel title="Forecast">Needs projections for the weeks ahead.</Panel>
  const rows = [...f.ratings].sort((a, b) => b.rating - a.rating)
  return (
    <div className="ff-stack">
      <StatGrid>
        <Stat label="Weekly σ" value={fmt(f.sigma)} sub={f.noiseN ? `measured, ${f.noiseN} team-weeks` : 'fallback'} />
        <Stat label="Season τ" value={fmt(f.tau)} sub={`${SIM.tauShare} × σ`} />
        <Stat label="League lineup gap" value={fmtSigned(f.leagueGap)} unit="pts/wk" hint="How far the starters managers set fall short of their projected best lineup." />
        <Stat label="Simulations" value={f.sims.toLocaleString()} hint="Seasons played out, playoffs included." />
        <Stat label="Elo K" value={ELO.k} sub={`regress ${Math.round(ELO.regress * 100)}% / summer`} />
      </StatGrid>
      <Panel title="Rating = best lineup + lineup gap, pts/wk" pad={false}>
        <Table
          rows={rows}
          rowKey={(r) => r.rosterId}
          rowClass={(r) => (r.rosterId === analysis.myRosterId ? 'ff-mine' : '')}
          columns={[
            { key: 't', label: 'Team', sticky: true, render: (r) => <span className={r.rosterId === analysis.myRosterId ? 'font-medium text-ff-accent' : 'text-ff-text'}>{analysis.teamById[r.rosterId].name}</span> },
            { key: 'p', label: 'Best lineup', align: 'right', title: 'Projected optimal lineup, pts/wk, horizon mean', sort: (r) => r.projected, render: (r) => fmt(r.projected) },
            { key: 'x', label: '+', align: 'center', render: () => <span className="text-ff-muted">+</span> },
            { key: 'e', label: 'Lineup gap', align: 'right', title: 'How far this manager’s starters usually fall short of the best lineup, pts/wk', sort: (r) => r.lineupGap, render: (r) => fmtSigned(r.lineupGap) },
            { key: 'eq', label: '=', align: 'center', render: () => <span className="text-ff-muted">=</span> },
            { key: 'r', label: 'Rating', align: 'right', sort: (r) => r.rating, render: (r) => <span className="text-ff-text">{fmt(r.rating)}</span> },
            { key: 'elo', label: 'Elo', align: 'right', sort: (r) => models.eloRated[r.rosterId], render: (r) => Math.round(models.eloRated[r.rosterId]) },
            { key: 'w', label: 'Proj W', align: 'right', sort: (r) => f.sim[r.rosterId].wins, render: (r) => fmt(f.sim[r.rosterId].wins) },
            { key: 'po', label: 'PO', align: 'right', sort: (r) => f.sim[r.rosterId].playoffs, render: (r) => simOdds(f.sim[r.rosterId], 'playoffs') },
            { key: 'ti', label: 'Title', align: 'right', sort: (r) => f.sim[r.rosterId].title, render: (r) => simOdds(f.sim[r.rosterId], 'title') },
          ]}
        />
      </Panel>
      <Panel title="Method · after ELWAY and 538 NFL Elo" pad={false}>
        {/* The rules run the full width; the text keeps its 90ch measure. */}
        <Sentences measure>
          <li>
            <N>rating = projected best lineup + lineup gap</N>, week by week, with injury odds and byes priced in.
          </li>
          <li>The gap is how far this manager&apos;s starters usually fall short of that lineup, by projection. Empty slots and starters on bye count.</li>
          <li>This week, starters whose game has kicked off count as set.</li>
          <li>
            Each simulated season draws one level per team (<N>τ</N>) on top of weekly noise (<N>σ</N>), so a misjudged team stays misjudged all year.
          </li>
          <li>
            On 25,225 games from 2025 that no setting was fitted to, it picked <N>67%</N> of winners; Elo picked <N>64%</N>.
          </li>
          <li>Elo judges each result against the two projected lineups and credits half of a lineup edge when read, as ELWAY adjusts NFL Elo for who plays. In fantasy the lineup is nearly everything, so the lineup model still leads.</li>
        </Sentences>
      </Panel>
    </div>
  )
}

// ---------- Behaviour ----------

export const BehaviorTab = () => {
  const { models, analysis, data } = useFantasy('models', 'analysis', 'data')
  const b = models.behavior
  const teams = [...analysis.teams].sort((x, y) => b.teams[y.rosterId].engagement - b.teams[x.rosterId].engagement)
  const name = (id: string) => data.players[id]?.name ?? id
  return (
    <div className="ff-stack">
      <div className="ff-grid-gap grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Managers" pad={false}>
          <Table
            rows={teams}
            rowKey={(t) => t.rosterId}
            rowClass={(t) => (t.rosterId === analysis.myRosterId ? 'ff-mine' : '')}
            columns={[
              {
                key: 't',
                label: 'Team',
                sticky: true,
                render: (t) => (
                  <span className="text-ff-text">
                    {t.name}
                    {b.teams[t.rosterId].dormant && (
                      <Badge tone="neg" title="Next to no roster moves, or none in weeks: the yes-odds count them as checked out" className="ms-1.5">
                        checked out
                      </Badge>
                    )}
                  </span>
                ),
              },
              { key: 'm', label: 'Moves', align: 'right', sort: (t) => b.teams[t.rosterId].moves, render: (t) => b.teams[t.rosterId].moves },
              {
                key: 'e',
                label: 'Engagement',
                align: 'right',
                sort: (t) => b.teams[t.rosterId].engagement,
                render: (t) => (
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-block h-1.5 w-14 bg-ff-sunken">
                      <span className="block h-full bg-ff-s1" style={{ width: `${b.teams[t.rosterId].engagement * 100}%` }} />
                    </span>
                    {pct(b.teams[t.rosterId].engagement)}
                  </span>
                ),
              },
              { key: 'tr', label: 'Trades', align: 'right', sort: (t) => b.teams[t.rosterId].trades + b.teams[t.rosterId].tradesLast, render: (t) => `${b.teams[t.rosterId].trades}+${b.teams[t.rosterId].tradesLast}` },
              {
                key: 'bt',
                label: 'Bought',
                hideBelow: 'md',
                render: (t) => (
                  <span className="font-mono text-11 text-ff-text2">
                    {Object.entries(b.teams[t.rosterId].bought)
                      .map(([p, n]) => `${p}${n > 1 ? `×${n}` : ''}`)
                      .join(' ') || '–'}
                  </span>
                ),
              },
            ]}
          />
        </Panel>
        <Panel title="Trade log" pad={false} actions={<span>{b.trades.length} {data.history ? `incl. ${data.history.season}` : 'this season'}</span>}>
          {b.trades.length === 0 ? (
            <p className="px-3 py-6 text-center text-12 text-ff-muted">No trades yet. Yes-odds lean on engagement and consensus.</p>
          ) : (
            <div className="ff-scroll max-h-[420px] overflow-auto">
              {b.trades.map((t, i) => (
                <div key={i} className="border-b border-ff-line/60 px-3 py-2 text-12 last:border-0">
                  <div className="flex items-center gap-2 font-mono text-10.5 text-ff-muted">
                    <span>
                      {t.season} wk {t.week}
                    </span>
                    <Badge>{t.shape}</Badge>
                    {t.gap != null && <span>gap {t.gap.toFixed(1)}</span>}
                    {t.picks > 0 && <span>{t.picks} picks</span>}
                  </div>
                  {t.sides.map((side) => (
                    <div key={side.rosterId} className="mt-0.5 truncate">
                      <span className="text-ff-text">{analysis.teamById[side.rosterId]?.name ?? `#${side.rosterId}`}</span>
                      <span className="text-ff-muted"> got </span>
                      <span className="text-ff-text2">{side.got.map(name).join(', ') || 'picks'}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <Panel title="Yes-odds weights · judgement, not fit">
        <div className="grid grid-cols-1 gap-x-6 gap-y-1 font-mono text-11.5 text-ff-text2 sm:grid-cols-2">
          {[
            ['their lineup gain', `+${f2(ACCEPT.gain.per)} per pt/wk, cap ${ACCEPT.gain.max}`],
            ['their lineup loss', `−${f2(ACCEPT.loss.per)} per pt/wk, cap ${ACCEPT.loss.max}`],
            ['perceived overpay (consensus)', `−${f2(ACCEPT.give)} per pt/wk`],
            ['perceived bargain for them', `+${f2(ACCEPT.win.per)} per pt/wk, cap ${ACCEPT.win.max}`],
            ['clear overpay (tier)', `−${f2(ACCEPT.overpay.step)}, −${f2(ACCEPT.overpay.per)} per pt/wk past`],
            ['engagement (least → most)', `−${f2(ACCEPT.engagement / 2)} → +${f2(ACCEPT.engagement / 2)}`],
            ['checked out (by the log)', `−${f2(ACCEPT.dormant)}`],
            ['trades on record', `+${f2(ACCEPT.history.per)} each, cap ${ACCEPT.history.max}; none −${f2(-ACCEPT.history.none)}`],
            ['has traded with you', `+${f2(ACCEPT.partner)}`],
            ['each player past 1-for-1', `−${f2(ACCEPT.body)}`],
            ['most an index reads', `fair ${Math.round(ACCEPT.ceiling * 100)} · overpay ${Math.round(TIER_CAP.overpay * 100)} · lopsided ${Math.round(TIER_CAP.lopsided * 100)} · nonsense ${Math.round(TIER_CAP.nonsense * 100)}`],
            ['index', 'logistic → 0–100'],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-dotted border-ff-line py-1">
              <span className="text-ff-muted">{k}</span>
              <span className="text-end">{v}</span>
            </div>
          ))}
        </div>
        {/* How the index is said everywhere: the band's word in its colour. */}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-12">
          {ODDS_SCALE.map((b, i) => (
            <span key={b.band} className="whitespace-nowrap">
              <OddsWord index={b.min} title={null} />
              <span className="num ms-1 text-ff-muted">
                {b.min}
                {i < ODDS_SCALE.length - 1 ? `–${ODDS_SCALE[i + 1].min - 1}` : '+'}
              </span>
            </span>
          ))}
        </div>
        <p className="mt-2 text-12 leading-relaxed text-ff-text2">
          One league has too few trades to fit, so these are set by hand and kept small, and tuned so the words above mean what they say on the offers the app makes. The index sorts offers; every card says it as a word. Consensus weighs heavily because managers judge offers by public rankings.
        </p>
      </Panel>
    </div>
  )
}
