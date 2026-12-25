import { isPlayoffMode } from '@/engine/playoffMode'
import React, { useEffect, useMemo, useState } from 'react'
import { pastProjection, type Analysis } from '@/engine/analysis'
import { applyTrade, makeHorizonEval } from '@/engine/trades'
import type { LeagueData } from '@/data/useLeagueData'
import type { PlayerContext } from '@/engine/context'
import { ContextNotes, PlayoffSchedule, contextReasons } from '@/shared/ui/ContextNotes'
import { useFantasy } from '@/shared/store/fantasy'
import PlayerName from '@/shared/ui/PlayerName'
import {
  ShowMore,
  Badge,
  FadeStrip,
  Num,
  PageHeader,
  Panel,
  Reasons,
  Segmented,
  Sparkline,
  Table,
  compact,
  cx,
  fmt,
  fmtSigned,
  pct,
  signedPct,
  PlayerAvatar,
  usePhone,
  useXl,
  type Column,
} from '@/shared/ds'
import { AvailabilityChip } from '@/shared/ui/AvailabilityChip'
import { availabilityText } from '@/shared/lib/labels'
import { useAvailability } from '@/shared/hooks/useAvailability'
import { filterPlayers, POS_FILTERS, type Availability, type OwnFilter, type PosFilter } from '@/engine/availability'

type Basis = 'ahead' | 'todate'
const PAGE = 60
/** The standing's tone, under the name on a phone; another team's name stays plain. */
const OWNER_TONE: Record<Availability['kind'], string | undefined> = { mine: 'text-ff-accent', team: undefined, waivers: 'text-ff-warn', fa: 'text-ff-pos' }

/**
 * A note worth reading without a click: he is back from injury, covering for an injured starter, likely out,
 * gaining a real share of an absent teammate's work, or his role just swung.
 */
const prominent = (notes: PlayerContext['notes'] | undefined) =>
  !!notes?.some(
    (n) =>
      n.kind === 'returns' ||
      n.kind === 'temporary' ||
      (n.kind === 'status' && n.play <= 0.5) ||
      (n.kind === 'bump' && n.pts >= 1.5) ||
      (n.kind === 'usage' && Math.abs(n.last - n.prior) >= 8),
  )

/**
 * Your reads on players (src/shared/ui/AdjustControl), each a way to the player and to clear it. It reads your nudges
 * itself, so a nudge re-renders this list and not the table beside it.
 */
const YourReads = ({ players }: { players: LeagueData['players'] }) => {
  const { adjust, openPlayer } = useFantasy('adjust', 'openPlayer')
  const adjusted = Object.entries(adjust.all)
  if (!adjusted.length) return null
  return (
    <section aria-label="Your reads" className="flex flex-col gap-2 border border-ff-line bg-ff-panel px-3 py-2.5 sm:flex-row sm:items-start">
      <div className="shrink-0 sm:w-28 sm:pt-1.5">
        <div className="ff-label text-ff-text2">Your reads</div>
        <div className="text-11 text-ff-muted">{adjusted.length} saved</div>
      </div>
      <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {adjusted.map(([id, a]) => (
          <li key={id} className="flex h-9 items-center gap-2 border border-ff-line bg-ff-bg ps-1.5 pe-0.5">
            <button type="button" onClick={() => openPlayer(id)} className="flex min-w-0 items-center gap-1.5 [&>span]:hover:underline">
              <PlayerAvatar id={id} player={players[id]} size={22} />
              <span className="max-w-[140px] truncate text-12.5 text-ff-text underline-offset-2">{players[id]?.name ?? id}</span>
            </button>
            <span
              className={cx('num px-1.5 py-0.5 text-12.5 font-semibold leading-none', a.pct >= 0 ? 'text-ff-pos' : 'bg-ff-neg/10 text-ff-neg')}
              title={`Your read: ${signedPct(a.pct)} on his projection`}
            >
              {signedPct(a.pct)}
            </span>
            <span className="font-mono text-10 text-ff-muted">{a.scope === 'week' ? `wk ${a.week}` : 'season'}</span>
            <button
              type="button"
              onClick={() => adjust.set(id, null)}
              aria-label={`Clear your read on ${players[id]?.name ?? id}`}
              className="flex h-8 w-7 items-center justify-center font-mono text-12 text-ff-muted hover:bg-ff-raised hover:text-ff-neg"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const PlayersView = ({ data, analysis, sub, onSub }: { data: LeagueData; analysis: Analysis; sub: string | null; onSub: (s: string) => void }) => {
  const basis: Basis = sub === 'todate' ? 'todate' : 'ahead'
  // In the playoffs the weeks ahead are the playoff weeks still to play; the schedule column keeps only those.
  const inPlayoffs = isPlayoffMode(data)
  const poLeft = inPlayoffs ? data.playoffWeeks.filter((w) => w >= (data.projectionWeek ?? data.state.week)) : data.playoffWeeks
  const [pos, setPos] = useState<PosFilter>('ALL')
  const [own, setOwn] = useState<OwnFilter>('all')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const { values, rosteredBy, myRosterId, teamById, posRanks, market } = analysis
  const players = data.players
  const perWeek = analysis.horizon.perWeek
  const trending = useMemo(() => Object.fromEntries(data.trending.map((t) => [t.player_id, t.count])), [data.trending])
  useEffect(() => setLimit(PAGE), [pos, own, query, basis])
  const { openPlayer } = useFantasy('openPlayer')
  const phone = usePhone()
  const xl = useXl()
  const { status } = useAvailability(data, analysis)
  const positions = useMemo(() => [...new Set(analysis.slots.flatMap((s) => s.eligible))], [analysis.slots])
  const flex = useMemo(() => analysis.slots.find((s) => s.name === 'FLEX')?.eligible ?? ['RB', 'WR', 'TE'], [analysis.slots])

  // Everyone at a position this league starts: every rostered player (injured ones included), every free agent with a
  // projection or a following, and anyone else a search names. Season to date lists those who have played.
  const ids = useMemo(() => {
    const relevant = (id: string) => (perWeek[id] ?? 0) > 0 || values[id] != null || (trending[id] ?? 0) > 0
    const pool = basis === 'ahead' ? undefined : Object.keys(values)
    // A player released since stays on the list his numbers belong to: his season so far, or a projection.
    const keep = (id: string) => (basis === 'ahead' ? (perWeek[id] ?? 0) > 0 : values[id] != null)
    return filterPlayers({ players, pool, pos, own, query, flex, positions, relevant, keep, status }).sort((a, b) =>
      basis === 'ahead' ? (market[b] ?? -99) - (market[a] ?? -99) || (perWeek[b] ?? 0) - (perWeek[a] ?? 0) : (values[b]?.war ?? -99) - (values[a]?.war ?? -99),
    )
  }, [basis, perWeek, values, players, pos, own, query, flex, positions, status, trending, market])

  // Positional rank on the forward-looking number.
  const aheadRank = useMemo(() => {
    const byPos: Record<string, string[]> = {}
    for (const id of Object.keys(perWeek)) {
      const p = players[id]?.pos
      if (p) (byPos[p] ??= []).push(id)
    }
    const out: Record<string, number> = {}
    for (const p of Object.keys(byPos)) byPos[p].sort((a, b) => (market[b] ?? 0) - (market[a] ?? 0)).forEach((id, i) => (out[id] = i + 1))
    return out
  }, [perWeek, players, market])

  const visible = ids.slice(0, limit)
  const toYou = useMemo(() => {
    if (basis !== 'ahead' || myRosterId == null || !data.horizon.length) return {}
    const mine = teamById[myRosterId].players
    const ev = makeHorizonEval(analysis.slots, players, data.horizon, analysis.horizonReplacement)
    const base = ev.total(mine)
    const out: Record<string, number> = {}
    for (const id of visible) if (rosteredBy[id] !== myRosterId) out[id] = base === 0 ? 0 : ev.total(applyTrade(mine, [], [id], analysis.capacity, perWeek)) - base
    return out
  }, [basis, myRosterId, data.horizon, teamById, analysis, players, visible.join(','), rosteredBy, perWeek]) // eslint-disable-line react-hooks/exhaustive-deps

  const teamName = (r: number) => teamById[r]?.name
  // On a phone the standing rides under the name, in words; wider screens give it a column of its own.
  const ownerText = (a: Availability) => <span className={OWNER_TONE[a.kind]}>{availabilityText(a, teamName)}</span>
  const owner = (id: string) => (phone ? ownerText(status(id)) : undefined)
  const availCol: Column<string> = {
    key: 'own',
    label: 'Availability',
    hideBelow: 'md',
    title: 'Free agent, on waivers, your team, or the team that has him',
    sort: (id) => {
      const a = status(id)
      return a.kind === 'fa' ? 3 : a.kind === 'waivers' ? 2 : a.kind === 'mine' ? 1 : 0
    },
    render: (id) => <AvailabilityChip a={status(id)} teamName={teamName} />,
  }

  const ahead: Column<string>[] = [
    {
      key: 'rk',
      label: 'Rk',
      sort: (id) => -(aheadRank[id] ?? 999),
      render: (id) => (
        <span className="font-mono text-11 text-ff-muted">
          {players[id].pos}
          {aheadRank[id]}
        </span>
      ),
    },
    { key: 'p', label: 'Player', sticky: true, sort: (id) => players[id].name, render: (id) => <PlayerName player={players[id]} id={id} sub={owner(id)} /> },
    availCol,
    {
      key: 'hot',
      label: '',
      hideBelow: 'md',
      render: (id) =>
        trending[id] ? (
          <Badge tone="pos" title={`${trending[id].toLocaleString()} Sleeper adds in the last 24 hours`}>
            ↑{compact(trending[id])}
          </Badge>
        ) : null,
    },
    {
      key: 'exp',
      label: 'Proj/wk',
      align: 'right',
      title: 'Projected points a week, rest of season',
      sort: (id) => perWeek[id] ?? 0,
      render: (id) => <span className="text-ff-text">{fmt(perWeek[id])}</span>,
    },
    // From xl; below it, in the row's fold-out (see the table's expand).
    { key: 'raw', label: 'Base', align: 'right', hideBelow: 'xl', title: 'Projected points a week before injuries and role changes', sort: (id) => data.context[id]?.raw ?? perWeek[id] ?? 0, render: (id) => fmt(data.context[id]?.raw ?? perWeek[id]) },
    ...(data.market
      ? [
          {
            key: 'lines',
            label: `Wk${data.market.week} lines`,
            align: 'right' as const,
            hideBelow: 'md' as const,
            title: `Points this week's betting lines point to, next to Sleeper's week ${data.market.week} projection`,
            sort: (id: string) => data.market!.byId[id]?.pts ?? -1,
            render: (id: string) => {
              const m = data.market!.byId[id]
              if (!m) return <span className="text-ff-muted">–</span>
              const gap = m.pts - m.sleeper
              return (
                <span title={`Lines ${fmt(m.pts)}, Sleeper ${fmt(m.sleeper)}`}>
                  <span className="text-ff-text">{fmt(m.pts)}</span>
                  <span className={cx('ms-1 text-10.5', Math.abs(gap) < 0.5 ? 'text-ff-muted' : gap > 0 ? 'text-ff-pos' : 'text-ff-neg')}>{fmtSigned(gap)}</span>
                </span>
              )
            },
          },
        ]
      : []),
    {
      key: 'play',
      label: 'Plays',
      align: 'right',
      hideBelow: 'sm',
      sort: (id) => data.context[id]?.play ?? 1,
      render: (id) => <span className={(data.context[id]?.play ?? 1) < 0.8 ? 'text-ff-neg' : ''}>{pct(data.context[id]?.play)}</span>,
    },
    { key: 'val', label: 'Value', align: 'right', title: 'Points a week over a waiver pickup at his position', sort: (id) => market[id] ?? -99, render: (id) => <Num value={market[id]} /> },
    ...(data.consensus
      ? [
          {
            key: 'ecr',
            label: 'Experts',
            align: 'right' as const,
            title: 'Experts’ rank at his position, rest of season',
            sort: (id: string) => -(data.consensus!.byId[id]?.posRank ?? 999),
            render: (id: string) => {
              const e = data.consensus!.byId[id]
              return e?.posRank ? (
                <span className="text-ff-text2" title={e.sd != null ? `overall ${e.rank ?? '–'}; experts range from ${e.best} to ${e.worst}` : undefined}>
                  {players[id].pos}
                  {Math.round(e.posRank)}
                </span>
              ) : (
                <span className="text-ff-muted">–</span>
              )
            },
          },
          {
            key: 'gap',
            label: 'vs experts',
            align: 'right' as const,
            // From xl, beside ECR itself; below it, in the row's fold-out, so the row fits without a sideways scroll.
            hideBelow: 'xl' as const,
            title: 'Experts’ rank minus ours. Positive means we like him more than the experts do.',
            sort: (id: string) => (data.consensus!.byId[id]?.posRank != null && aheadRank[id] ? data.consensus!.byId[id].posRank! - aheadRank[id] : -999),
            render: (id: string) => {
              const e = data.consensus!.byId[id]?.posRank
              return e != null && aheadRank[id] ? <Num value={e - aheadRank[id]} signed digits={0} /> : <span className="text-ff-muted">–</span>
            },
          },
        ]
      : []),
    ...(myRosterId != null
      ? [
          {
            key: 'you',
            label: 'To you',
            align: 'right' as const,
            title: 'Points a week he adds to your best lineup, after dropping your least useful player',
            sort: (id: string) => toYou[id] ?? -99,
            render: (id: string) => (rosteredBy[id] === myRosterId ? <span className="text-ff-muted">yours</span> : <Num value={toYou[id]} signed digits={2} />),
          },
        ]
      : []),
    ...(data.playoffWeeks.length
      ? // From xl, as Context below: the player's sheet has his schedule, playoff weeks marked, at any width.
        [{ key: 'po', label: 'Playoffs', hideBelow: 'xl' as const, render: (id: string) => <PlayoffSchedule context={data.context[id]} weeks={poLeft} /> }]
      : []),
    // The wordy column from xl, so the figures fit without a sideways scroll on a narrower page (or beside a docked
    // Assistant GM); each row's fold-out still has the notes.
    { key: 'why', label: 'Notes', hideBelow: 'xl', render: (id) => <ContextNotes context={data.context[id]} players={players} max={2} /> },
  ]

  const todate: Column<string>[] = [
    {
      key: 'rk',
      label: 'Rk',
      sort: (id) => -(posRanks[id] ?? 999),
      render: (id) => (
        <span className="font-mono text-11 text-ff-muted">
          {players[id].pos}
          {posRanks[id]}
        </span>
      ),
    },
    { key: 'p', label: 'Player', sticky: true, sort: (id) => players[id].name, render: (id) => <PlayerName player={players[id]} id={id} sub={owner(id)} /> },
    availCol,
    { key: 'g', label: 'G', align: 'right', sort: (id) => values[id].games, render: (id) => values[id].games },
    { key: 'ppg', label: 'PPG', align: 'right', sort: (id) => values[id].ppg, render: (id) => <span className="text-ff-text">{fmt(values[id].ppg)}</span> },
    {
      key: 'risk',
      label: 'Risk-adj',
      align: 'right',
      hideBelow: 'md',
      title: 'PPG minus a penalty for week-to-week variance (Model)',
      sort: (id) => values[id].riskAdjPpg,
      render: (id) => fmt(values[id].riskAdjPpg),
    },
    { key: 'range', label: 'Range', align: 'right', hideBelow: 'lg', title: 'Floor to ceiling: a bad week to a good week', render: (id) => `${fmt(values[id].floor)}–${fmt(values[id].ceiling)}` },
    { key: 'par', label: '+Pts/g', align: 'right', hideBelow: 'sm', title: 'Points a game over a waiver pickup', sort: (id) => values[id].parPerGame, render: (id) => fmtSigned(values[id].parPerGame) },
    { key: 'war', label: '+Wins', align: 'right', title: 'Wins added over a waiver pickup, season so far', sort: (id) => values[id].war, render: (id) => <Num value={values[id].war} signed digits={2} className="font-medium" /> },
    {
      key: 'now',
      label: 'Now',
      align: 'right',
      hideBelow: 'md',
      title: 'Wins added a game, recent games counting most',
      sort: (id) => values[id].recentWarPerGame,
      render: (id) => fmtSigned(values[id].recentWarPerGame, 3),
    },
    { key: 'spark', label: 'Weekly', hideBelow: 'sm', render: (id) => <Sparkline points={values[id].weekly.map((w) => w.pts)} projected={pastProjection(data, id, values[id].weekly.map((w) => w.week))} labels={values[id].weekly.map((w) => `Wk ${w.week}`)} width={84} /> },
  ]

  return (
    <>
      <PageHeader
        title="Players"
        // Empty, for the edge it pins: on a phone it is what keeps focus clear of the top bar (--ff-stick).
        tabs={<div />}
      />
      <div className="ff-page-body ff-stack">
        <div className="flex flex-col gap-(--ff-gl) md:flex-row md:flex-wrap md:items-center">
          <FadeStrip className="no-scrollbar ff-bleed ff-gutter flex gap-(--ff-gl) overflow-x-auto md:mx-0! md:flex-wrap md:overflow-visible md:px-0!">
            <Segmented<Basis>
              label="Basis"
              value={basis}
              onChange={(b) => onSub(b)}
              options={[
                { key: 'ahead', label: inPlayoffs ? 'Playoff weeks left' : 'Rest of season' },
                { key: 'todate', label: 'Season to date' },
              ]}
            />
            <Segmented<PosFilter>
              label="Position"
              value={pos}
              onChange={setPos}
              options={POS_FILTERS.filter((p) => p === 'ALL' || (p === 'FLEX' ? flex.length > 1 : positions.includes(p))).map((p) => ({ key: p, label: p === 'ALL' ? 'All' : p }))}
            />
            <Segmented<OwnFilter>
              label="Availability"
              value={own}
              onChange={setOwn}
              options={[
                { key: 'all', label: 'All' },
                { key: 'available', label: 'Available', title: 'Free agents and players on waivers' },
                { key: 'rostered', label: 'Rostered' },
                ...(myRosterId != null ? [{ key: 'mine' as const, label: 'Mine' }] : []),
              ]}
            />
          </FadeStrip>
          <input
            type="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or team"
            aria-label="Search players"
            className="h-ctl-md min-w-40 md:max-w-[260px] md:flex-1 border border-ff-line bg-ff-panel px-2.5 text-13 text-ff-text outline-hidden placeholder:text-ff-muted focus-visible:border-ff-accent focus-visible:ring-1 focus-visible:ring-ff-accent"
          />
        </div>
        <YourReads players={players} />
        <Panel pad={false}>
          <Table
            rows={visible}
            rowKey={(id) => id}
            columns={basis === 'ahead' ? ahead : todate}
            defaultSort={basis === 'ahead' ? 'val' : 'war'}
            rowClass={(id) => cx(rosteredBy[id] === myRosterId && 'ff-mine')}
            onRowClick={(id) => openPlayer(id)}
            // Below xl the Base and vs ECR columns are hidden (so the row fits), and every row folds out to them.
            canExpand={(id) => !!data.context[id]?.notes.length || (basis === 'ahead' && !xl)}
            // On a phone the notes stay closed until asked for: a few open ones push the list a screen apart.
            defaultOpen={(id) => !phone && prominent(data.context[id]?.notes)}
            expand={(id) => {
              const items = contextReasons(data.context[id], players)
              const ecr = data.consensus?.byId[id]?.posRank
              const figures =
                basis === 'ahead' && !xl ? (
                  // On the name's edge, as the notes below line their text up with it.
                  <dl className="flex flex-wrap gap-x-5 gap-y-1 ps-[calc(var(--ff-reason-pl,0.75rem)+30px)] pe-3 pt-2 font-mono text-11 text-ff-muted">
                    <div className="flex items-baseline gap-1.5" title="Projected points a week before injuries and role changes">
                      <dt>Base</dt>
                      <dd className="num text-ff-text2">{fmt(data.context[id]?.raw ?? perWeek[id])}</dd>
                    </div>
                    {data.consensus && (
                      <div className="flex items-baseline gap-1.5" title="Experts’ rank minus ours. Positive means we like him more than the experts do.">
                        <dt>vs experts</dt>
                        <dd>{ecr != null && aheadRank[id] ? <Num value={ecr - aheadRank[id]} signed digits={0} /> : <span>–</span>}</dd>
                      </div>
                    )}
                  </dl>
                ) : null
              if (!figures && !items.length) return null
              return (
                <div className="space-y-1.5">
                  {figures}
                  {items.length > 0 && <Reasons items={items} />}
                </div>
              )
            }}
            empty="No players match."
          />
        </Panel>
        {ids.length > limit && (
          <ShowMore step={PAGE} left={ids.length - limit} onMore={() => setLimit((l) => l + PAGE)} rows="tbody > tr:not([id])" />
        )}
      </div>
    </>
  )
}

export default PlayersView
