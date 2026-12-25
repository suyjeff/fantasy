import { useMemo } from 'react'
import { pastProjection, type Analysis } from '@/engine/analysis'
import { blankEmpty, rosterRows, type RosterRow } from '@/engine/roster'
import { makeHorizonEval } from '@/engine/trades'
import type { LeagueData } from '@/data/useLeagueData'
import { ContextNotes, PlayoffSchedule, contextReasons } from './ContextNotes'
import { InsightMark } from './InsightMark'
import PlayerName from './PlayerName'
import { Num, Reasons, Segmented, Sparkline, Table, cx, fmt, fmtSigned, pct, type Column } from '@/shared/ds'

export type Basis = 'ahead' | 'todate'
export const BasisSwitch = ({ value, onChange }: { value: Basis; onChange: (b: Basis) => void }) => (
  <Segmented
    size="sm"
    value={value}
    onChange={onChange}
    options={[
      { key: 'ahead', label: 'Ahead', title: 'Rest of season' },
      { key: 'todate', label: 'To date', title: 'Season to date' },
    ]}
  />
)

type Row = RosterRow

/**
 * A roster as Sleeper has it set: starters in slot order, then bench, IR and
 * taxi. "Ahead" prices each player over the horizon; "to date" shows what he
 * has done. `marked` holds the players an insight on the page names; their rows carry its mark.
 */
const RosterTable = ({ data, analysis, rosterId, basis, marked }: { data: LeagueData; analysis: Analysis; rosterId: number; basis: Basis; marked?: Set<string> }) => {
  const team = analysis.teamById[rosterId]
  const players = data.players
  const { values, posRanks } = analysis

  const rows = useMemo(() => rosterRows(team, data.league.roster_positions), [team, data.league.roster_positions])

  // What the lineup loses without each player, over the horizon.
  const loss = useMemo(() => {
    if (basis !== 'ahead' || !data.horizon.length) return {}
    const ev = makeHorizonEval(analysis.slots, players, data.horizon, analysis.horizonReplacement)
    const base = ev.total(team.players)
    const out: Record<string, number> = {}
    for (const id of team.players) out[id] = base - ev.total(team.players.filter((x) => x !== id))
    return out
  }, [basis, data.horizon, analysis.slots, analysis.horizonReplacement, players, team.players])

  const slotCol: Column<Row> = {
    key: 'slot',
    label: 'Slot',
    render: (r) => <span className={cx('font-mono text-11', r.starter ? 'text-ff-text2' : 'text-ff-muted')}>{r.slot}</span>,
  }
  const playerCol: Column<Row> = {
    key: 'player',
    label: 'Player',
    sticky: true,
    sort: (r) => players[r.id]?.name ?? r.id,
    render: (r) =>
      r.empty ? (
        <span className="text-ff-muted">empty</span>
      ) : marked?.has(r.id) ? (
        <span className="flex min-w-0 items-center gap-1.5">
          <PlayerName player={players[r.id]} id={r.id} className="min-w-0" />
          <InsightMark />
        </span>
      ) : (
        <PlayerName player={players[r.id]} id={r.id} />
      ),
  }

  const ahead: Column<Row>[] = [
    slotCol,
    playerCol,
    { key: 'exp', label: 'Proj/wk', align: 'right', title: 'Projected points a week, rest of season, after injury odds and teammates’ absences', sort: (r) => analysis.horizon.perWeek[r.id] ?? 0, render: (r) => <span className="text-ff-text">{fmt(analysis.horizon.perWeek[r.id])}</span> },
    { key: 'raw', label: 'Base', align: 'right', hideBelow: 'sm', title: 'Projected points a week before injuries and role changes', sort: (r) => data.context[r.id]?.raw ?? 0, render: (r) => fmt(data.context[r.id]?.raw) },
    { key: 'play', label: 'Plays', align: 'right', hideBelow: 'sm', sort: (r) => data.context[r.id]?.play ?? 1, render: (r) => <span className={(data.context[r.id]?.play ?? 1) < 0.8 ? 'text-ff-neg' : ''}>{pct(data.context[r.id]?.play)}</span> },
    { key: 'loss', label: 'If gone', align: 'right', title: 'Points a week your best lineup loses without him', sort: (r) => loss[r.id] ?? 0, render: (r) => <Num value={loss[r.id] != null ? -loss[r.id] : null} signed digits={2} /> },
    { key: 'mkt', label: 'Value', align: 'right', hideBelow: 'md', title: 'Points a week over a waiver pickup at his position', sort: (r) => analysis.market[r.id] ?? -99, render: (r) => fmt(analysis.market[r.id]) },
    ...(data.playoffWeeks.length
      ? [{ key: 'po', label: 'Playoffs', hideBelow: 'lg' as const, render: (r: Row) => <PlayoffSchedule context={data.context[r.id]} weeks={data.playoffWeeks} /> }]
      : []),
    { key: 'why', label: 'Notes', hideBelow: 'md', render: (r) => <ContextNotes context={data.context[r.id]} players={players} max={2} /> },
  ]

  const todate: Column<Row>[] = [
    slotCol,
    playerCol,
    { key: 'g', label: 'G', align: 'right', sort: (r) => values[r.id]?.games ?? 0, render: (r) => values[r.id]?.games ?? 0 },
    { key: 'ppg', label: 'PPG', align: 'right', sort: (r) => values[r.id]?.ppg ?? -99, render: (r) => <span className="text-ff-text">{fmt(values[r.id]?.ppg)}</span> },
    { key: 'range', label: 'Range', align: 'right', hideBelow: 'md', title: 'Floor to ceiling: a bad week to a good week', render: (r) => (values[r.id] ? `${fmt(values[r.id].floor)}–${fmt(values[r.id].ceiling)}` : '–') },
    { key: 'par', label: '+Pts/g', align: 'right', hideBelow: 'sm', title: 'Points a game over a waiver pickup', sort: (r) => values[r.id]?.parPerGame ?? -99, render: (r) => fmtSigned(values[r.id]?.parPerGame) },
    { key: 'war', label: '+Wins', align: 'right', title: 'Wins added over a waiver pickup, season so far', sort: (r) => values[r.id]?.war ?? -99, render: (r) => <Num value={values[r.id]?.war} signed digits={2} /> },
    { key: 'now', label: 'Now', align: 'right', hideBelow: 'md', title: 'Wins added a game, recent games counting most', sort: (r) => values[r.id]?.recentWarPerGame ?? -99, render: (r) => fmtSigned(values[r.id]?.recentWarPerGame, 3) },
    { key: 'rk', label: 'Pos rk', align: 'right', hideBelow: 'sm', sort: (r) => -(posRanks[r.id] ?? 999), render: (r) => (posRanks[r.id] ? `${players[r.id]?.pos}${posRanks[r.id]}` : '–') },
    {
      key: 'spark',
      label: 'Weekly',
      hideBelow: 'sm',
      render: (r) => (
        <Sparkline
          points={values[r.id]?.weekly.map((w) => w.pts) ?? []}
          projected={pastProjection(data, r.id, values[r.id]?.weekly.map((w) => w.week) ?? [])}
          labels={values[r.id]?.weekly.map((w) => `Wk ${w.week}`)}
          width={84}
        />
      ),
    },
  ]

  return (
    <Table
      rows={rows}
      columns={blankEmpty(basis === 'ahead' ? ahead : todate)}
      rowKey={(r) => r.id}
      rowClass={(r) => (r.starter ? '' : 'bg-ff-sunken/40')}
      canExpand={(r) => !!data.context[r.id]?.notes.length}
      expand={(r) => {
        const items = contextReasons(data.context[r.id], players)
        return items.length ? <Reasons items={items} /> : null
      }}
    />
  )
}

export default RosterTable
