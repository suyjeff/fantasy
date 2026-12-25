import { gameIsFinal } from '@/engine/gameTime'
import PlayoffOddsLink from '@/shared/ui/PlayoffOddsLink'
import React, { useMemo, useState } from 'react'
import { seedOrder } from '@/engine/forecast'
import { pastProjection } from '@/engine/analysis'
import { deadStarters } from '@/engine/lineup'
import { not, type SlateSide } from '@/engine/slate'
import { isWaiverFill, makeLineupEval, type TradeIdea } from '@/engine/trades'
import { waiverTargets } from '@/engine/search'
import { useTradeSearch } from '@/features/trades/useTradeSearch'
import AdjustControl from '@/shared/ui/AdjustControl'
import LinesBlock from '@/shared/ui/LinesBlock'
import { ContextNotes, describeNote, weekRange } from '@/shared/ui/ContextNotes'
import { NewsBlurb } from '@/shared/ui/PlayerNews'
import ScheduleStrip from '@/shared/ui/ScheduleStrip'
import { useFantasy, useTradeRead } from '@/shared/store/fantasy'
import { useNews } from '@/shared/hooks/useNews'
import { useOneGame } from '@/shared/hooks/useOneGame'
import { usePlayoffs, type Playoffs } from '@/shared/hooks/usePlayoffs'
import { bowlName, onPath } from '@/engine/bracket'
import { isPlayoffMode, tradeWindow } from '@/engine/playoffMode'
import { PlayoffStatus, gameStakes } from '@/shared/ui/playoffs/Status'
import { placeName } from '@/shared/ui/playoffs/BracketBoard'
import { LineupDuel, useMatchups, type MatchupHead, type SlotSource } from '@/shared/ui/matchup'
import FreeAgentPick, { FreeAgentName } from '@/shared/ui/FreeAgentPick'
import TeamName from '@/shared/ui/TeamName'
import { MoveList, useMoves } from '@/shared/ui/Moves'
import { ruledOutBy } from '@/engine/grades'
import { oddsTitle } from '@/engine/behavior'
import PlayerName from '@/shared/ui/PlayerName'
import {
  ChevronIcon,
  Avatar,
  CenterMeter,
  Stat,
  OddsWord,
  RowCover,
  WinBar,
  Empty,
  Num,
  PlayerAvatar,
  PosTag,
  Pts,
  ScoreState,
  Segmented,
  Sparkline,
  ago,
  compact,
  cx,
  fmt,
  fmtSigned,
  odds,
  ownerLabel,
  simOdds,
  pct,
  usePhone,
  TextButton,
} from '@/shared/ds'
import { useAvailability } from '@/shared/hooks/useAvailability'
import { FREE_AGENT, YOU } from '@/shared/lib/labels'
import { lastName } from '@/shared/lib/names'
import { InjuryTag } from '@/shared/ui/AvailabilityChip'

/** A widget reads and writes the selection on its channel: a team, a player, or both. */
export type Selection = { team?: number; player?: string }
export type WidgetProps = { sel: Selection; select: (s: Selection) => void; w: number; h: number }

export type WidgetKind =
  | 'matchup'
  | 'odds'
  | 'scoreboard'
  | 'trades'
  | 'lineup'
  | 'power'
  | 'standings'
  | 'injuries'
  | 'waivers'
  | 'player'
  | 'team'
  | 'consensus'
  | 'activity'
  | 'props'
  | 'gameday'
  | 'moves'

type Meta = { title: string; /** The title in playoff mode, where the widget reads the bracket. */ poTitle?: string; blurb: string; w: number; h: number; Body: (p: WidgetProps) => React.JSX.Element; reads?: 'team' | 'player' }

// ---------- Shared bits ----------

/**
 * A list row. When it selects something, a full-row button sits behind the content, so the row is
 * one click target without wrapping the player names (themselves buttons) in another button.
 */
const Row = ({ children, onClick, active, className, label }: { children: React.ReactNode; onClick?: () => void; active?: boolean; className?: string; label?: string }) => (
  <div className={cx('relative flex h-8 items-center gap-2 border-b border-ff-line/60 px-3 text-12.5 last:border-0', onClick && 'hover:bg-ff-raised', active && 'bg-ff-raised', className)}>
    {onClick && <RowCover label={label ?? 'Select'} onClick={onClick} pressed={active ?? false} />}
    {children}
  </div>
)

const Th = ({ children }: { children: React.ReactNode }) => <div className="ff-label sticky top-0 z-10 flex h-7 items-center gap-2 border-b border-ff-line bg-ff-panel px-3">{children}</div>

/** A bar inside a cell: hairline track, solid fill, square ends. */
const Bar = ({ value, max = 1, slot = 'accent', width = 48 }: { value: number; max?: number; slot?: string; width?: number }) => (
  <span className="inline-block h-1.5 bg-ff-sunken align-middle" style={{ width }}>
    <span className="block h-full" style={{ width: `${Math.max(0, Math.min(1, value / max)) * 100}%`, background: `rgb(var(--ff-${slot}))` }} />
  </span>
)

/** A manager in a widget row: the app's one team name, small. `plain` inside another control. */
const TeamTag = ({ id, plain }: { id: number; plain?: boolean }) => <TeamName id={id} size={16} plain={plain} />

const NoForecast = () => <Empty title="No forecast">Needs Sleeper projections for the weeks ahead.</Empty>

// ---------- Widgets ----------

/**
 * Teams whose lineup in Sleeper has a starter who cannot score this week (bye,
 * out, or an empty slot), with what that lineup projects as set. The forecast
 * already assumes the best lineup, so this only explains a gap with Sleeper.
 */
const useUnsetLineups = (week: number | null) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  return useMemo(() => {
    const out: Record<number, { names: string[]; asSet: number }> = {}
    // Sleeper's projection for the week, as the lineup is set: who scores nothing, and the total as it stands.
    const pts = week != null ? (data.projectionsByWeek[week] ?? data.horizon.find((x) => x.week === week)?.pts) : null
    if (!pts) return out
    for (const m of data.matchupsByWeek[week!] ?? []) {
      const dead = deadStarters(analysis.slots, m.starters ?? undefined, pts)
      if (!dead.length) continue
      const asSet = (m.starters ?? []).reduce((a, id) => a + (id && id !== '0' ? (pts[id] ?? 0) : 0), 0)
      out[m.roster_id] = { names: dead.map((d) => (d.id ? (data.players[d.id]?.name ?? d.id) : `empty ${d.slot.name}`)), asSet }
    }
    return out
  }, [week, data, analysis.slots])
}

const unsetNote = (u: { names: string[]; asSet: number }, asSet = false) =>
  asSet
    ? `${u.names.join(', ')} can't score this week. Shown as set.`
    : `${u.names.join(', ')} can't score this week. As set: ${fmt(u.asSet)}. This assumes a swap.`

/** This week's pairings with each side's expectation and win probability. */
const Scoreboard = ({ sel, select }: WidgetProps) => {
  const { models, data, analysis } = useFantasy('models', 'data', 'analysis')
  const f = models.forecast
  const { read, week: slateWeek, slate } = useMatchups()
  // In the playoffs the week's games are the bracket's (the slate pairs them so), grouped by what each is for: the
  // title round, the placement games, the toilet bowl.
  const po = usePlayoffs()
  type G = { week: number; a: number; b: number; pA: number | null; muA: number; muB: number; group?: string }
  const groupOf = (t: number) => {
    const st = po.status(t)
    const g = st?.game
    if (!st || !g) return ''
    if (st.kind === 'bowl') return bowlName(po.losers)
    return g.place != null && g.place !== 1 && po.winners ? placeName(po.winners, g.place) : (po.winners?.rounds[g.round]?.name ?? '')
  }
  const order = (x: string) => (x === bowlName(po.losers) ? 2 : / place$/.test(x) ? 1 : 0)
  const next: G[] = po.set
    ? slate.matchups
        .map((m) => {
          const r = read(m.a.rosterId, m.b.rosterId)
          return { week: slateWeek, a: m.a.rosterId, b: m.b.rosterId, pA: r?.p ?? null, muA: r?.a.mu ?? 0, muB: r?.b.mu ?? 0, group: groupOf(m.a.rosterId) }
        })
        .sort((x, y) => order(x.group) - order(y.group) || x.group.localeCompare(y.group))
    : (f?.nextWeek ?? [])
  const unset = useUnsetLineups(next[0]?.week ?? null)
  if (po.set && !next.length) return <Empty title="No games this week">{po.winners?.champion != null ? 'The season is over.' : 'The next round is not set yet.'}</Empty>
  if (!f && !po.set) return <NoForecast />
  if (!next.length) return <NoForecast />
  const week = next[0].week
  const live = data.matchupsByWeek[week] ?? []
  const pts = (rid: number) => live.find((m) => m.roster_id === rid)?.points ?? 0
  const slateGames = slateWeek === week ? slate.games : null
  // Once the week has started, every row shows points scored; before, every row shows expectations. Never a mix. The
  // slate decides when it is this week (it reads the games live); else points on the page's copy.
  const started = slateGames ? slateGames.some((g) => g.final || g.live) : live.some((m) => (m.points ?? 0) > 0)
  // Final once every NFL game of the week is: the slate's own reading when it is this week (ESPN's feed, then Sleeper,
  // then the Eastern calendar), else Sleeper's status and the calendar.
  const weekGames = (data.schedule?.games ?? []).filter((x) => x.week === week && x.status !== 'canceled')
  const done = slateGames ? slateGames.length > 0 && slateGames.every((x) => x.final) : weekGames.length > 0 && weekGames.every((x) => gameIsFinal(x, undefined))
  const kind = !started ? 'proj' : done ? 'final' : 'live'
  // Each side as the slate reads it (shared with every other view; each pairing read once): before kickoff, the lineup
  // as set at Sleeper's projections, the same total as the matchup itself; once the week is on, points banked and
  // starters still to play. The model's own expectation stands in only when there is no slate for the week.
  const reads = new Map(next.map((g) => [g, slateWeek === week ? read(g.a, g.b) : null]))
  const sideOf = (g: G, k: 'a' | 'b') => {
    const r = reads.get(g)
    if (!r) return null
    const c = k === 'a' ? r.countA : r.countB
    if (!started) return { value: k === 'a' ? r.a.mu : r.b.mu, kind: 'proj' as const, toGo: null }
    return { value: k === 'a' ? r.a.banked : r.b.banked, kind: k === 'a' ? r.kindA : r.kindB, toGo: c.left + c.live }
  }
  const oddsOf = (g: G) => (reads.get(g) ?? { p: g.pA }).p
  const fromSlate = next.some((g) => reads.get(g))
  const score = (g: G, k: 'a' | 'b') => {
    const sd = sideOf(g, k)
    if (!sd) return <Pts value={started ? pts(k === 'a' ? g.a : g.b) : k === 'a' ? g.muA : g.muB} kind={kind} />
    if (sd.toGo == null) return <Pts value={sd.value} kind="proj" />
    return (
      <span className={cx('flex flex-col leading-none', k === 'a' ? 'items-end' : 'items-start')} title={sd.toGo === 1 ? '1 starter left to play' : `${sd.toGo} starters left to play`}>
        <Pts value={sd.value} kind={sd.kind} className={sd.kind === 'proj' ? undefined : 'font-medium'} />
        <span className="mt-0.5 font-mono text-10 text-ff-muted">{sd.toGo ? `${sd.toGo} left` : 'done'}</span>
      </span>
    )
  }
  return (
    <div>
      <Th>
        <span className="w-full">wk {week}</span>
        <span className="shrink-0">{started ? 'pts' : 'proj'}</span>
        <span className="w-16 shrink-0 text-center">win</span>
        <span className="ff-wide-only shrink-0">{started ? 'pts' : 'proj'}</span>
      </Th>
      {next.map((g, i) => (
        <React.Fragment key={`${g.a}-${g.b}`}>
        {g.group && g.group !== next[i - 1]?.group && <div className="ff-label flex h-6 items-center border-b border-ff-line/60 bg-ff-sunken/40 px-3">{g.group}</div>}
        <Row active={sel.team === g.a || sel.team === g.b} className="ff-sb-row">
          <button onClick={() => select({ team: g.a })} className="ff-sb-a min-w-0 flex-1 text-start">
            <TeamTag id={g.a} plain />
          </button>
          <span className="ff-sb-sa num flex w-12 shrink-0 justify-end text-end text-ff-text" title={!started && unset[g.a] ? unsetNote(unset[g.a], fromSlate) : undefined}>
            {!started && unset[g.a] && <span className="text-ff-warn">*</span>}
            {score(g, 'a')}
          </span>
          <span className="ff-sb-odds flex w-16 shrink-0 items-center gap-1" title={`${analysis.teamById[g.a]?.name ?? 'First team'} ${odds(oddsOf(g))} to win`}>
            <span className="num w-7 text-end text-10.5 text-ff-text2">{odds(oddsOf(g)).replace('%', '')}</span>
            <WinBar p={oddsOf(g)} />
          </span>
          <span className="ff-sb-sb num flex w-12 shrink-0 text-ff-text" title={!started && unset[g.b] ? unsetNote(unset[g.b], fromSlate) : undefined}>
            {score(g, 'b')}
            {!started && unset[g.b] && <span className="text-ff-warn">*</span>}
          </span>
          <button onClick={() => select({ team: g.b })} className="ff-sb-b flex min-w-0 flex-1 justify-end text-end">
            <TeamTag id={g.b} plain />
          </button>
        </Row>
        </React.Fragment>
      ))}
      <div className="px-3 py-1.5 text-11 text-ff-muted">
        {started ? 'Points so far, starters left under each.' : fromSlate ? 'Projected with lineups as set.' : 'Projected with best lineups.'}
        {!started && Object.keys(unset).length > 0 && (
          <>
            {' '}
            <span className="text-ff-warn">*</span> Starts someone on a bye or out.
          </>
        )}
      </div>
    </div>
  )
}

/** Season simulation: projected wins, playoff, bye and title odds. */
const Odds = ({ sel, select }: WidgetProps) => {
  const { models, analysis } = useFantasy('models', 'analysis')
  const f = models.forecast
  const po = usePlayoffs()
  if (po.phase === 'playoffs' || po.phase === 'done') return <BracketOdds po={po} sel={sel} select={select} />
  if (!f) return <NoForecast />
  const rows = [...f.ratings].sort((a, b) => f.sim[b.rosterId].title - f.sim[a.rosterId].title || f.sim[b.rosterId].playoffs - f.sim[a.rosterId].playoffs)
  const maxTitle = Math.max(0.01, ...rows.map((r) => f.sim[r.rosterId].title))
  return (
    <div>
      <Th>
        <span className="flex-1">team</span>
        <span className="hidden w-9 text-end sm:inline">rec</span>
        <span className="ff-xs-hide w-12 text-end" title="Projected points per week">pts/wk</span>
        <span className="hidden w-9 text-end sm:inline" title="Projected wins at season’s end">wins</span>
        <span className="w-14 text-end">playoffs</span>
        <span className="hidden w-9 text-end sm:inline">bye</span>
        <span className="ff-odds-title w-[78px] text-end">title</span>
      </Th>
      {rows.map((r) => {
        const s = f.sim[r.rosterId]
        const season = analysis.seasonById[r.rosterId]
        return (
          <Row key={r.rosterId} onClick={() => select({ team: r.rosterId })} active={sel.team === r.rosterId} label={`Follow ${analysis.teamById[r.rosterId]?.name ?? 'team'}`}>
            <span className="min-w-0 flex-1">
              <TeamTag id={r.rosterId} />
            </span>
            <span className="num hidden w-9 text-end text-ff-text2 sm:inline">
              {season.wins}-{season.losses}
            </span>
            <span className="ff-xs-hide num w-12 text-end text-ff-text">{fmt(r.rating)}</span>
            <span className="num hidden w-9 text-end text-ff-text2 sm:inline">{fmt(s.wins)}</span>
            <span className={cx('num w-14 text-end', s.playoffs >= 0.5 ? 'text-ff-text' : 'text-ff-muted')}><PlayoffOddsLink rosterId={r.rosterId}>{simOdds(s, 'playoffs')}</PlayoffOddsLink></span>
            <span className="num hidden w-9 text-end text-ff-text2 sm:inline">{simOdds(s, 'bye')}</span>
            <span className="ff-odds-title flex w-[78px] items-center justify-end gap-1.5">
              <span className="ff-xs-hide inline-flex">
                <Bar value={s.title} max={maxTitle} width={30} />
              </span>
              <span className="num w-9 text-end text-ff-text">{simOdds(s, 'title')}</span>
            </span>
          </Row>
        )
      })}
    </div>
  )
}

/** Your playoff week without a game: a bye, out of it, or the season over. */
const PlayoffNoGame = ({ po }: { po: Playoffs }) => {
  const { go } = useFantasy('go')
  const m = po.mine
  const st = m.kind === 'in' || m.kind === 'missed' ? m.standing : null
  const name = po.winners?.rounds[st && st.kind !== 'won' && st.kind !== 'absent' ? st.round : po.round]?.name.toLowerCase() ?? 'playoffs'
  const title =
    po.phase === 'done' ? 'Season over' : st?.kind === 'alive' && st.bye ? 'Bye this week' : st?.kind === 'out' ? `Out in the ${name}` : m.kind === 'missed' ? 'Out of the playoffs' : 'No game this week'
  return (
    <Empty title={title}>
      <TextButton tone="quiet" onClick={() => go('playoffs', 'bracket')}>
        See the bracket
      </TextButton>
    </Empty>
  )
}

/** In the playoffs: everyone still in it, by title odds from the bracket as it stands; then the teams that are out. */
const BracketOdds = ({ po, sel, select }: { po: Playoffs } & Pick<WidgetProps, 'sel' | 'select'>) => {
  const { analysis } = useFantasy('analysis')
  const w = po.winners
  if (!w) return <NoForecast />
  const next = Math.min(po.round + 1, w.rounds.length - 1)
  const rows = Object.keys(w.seeds)
    .map(Number)
    .sort((a, b) => (po.title(b) ?? 0) - (po.title(a) ?? 0) || w.seeds[a] - w.seeds[b])
  const max = Math.max(0.01, ...rows.map((t) => po.title(t) ?? 0))
  return (
    <div>
      <Th>
        <span className="w-5 text-end">#</span>
        <span className="flex-1">team</span>
        {next > po.round && <span className="w-16 text-end">{w.rounds[next].name.replace('finals', 'f').replace('Quarterf', 'Quarters').replace('Semif', 'Semis').toLowerCase()}</span>}
        <span className="ff-odds-title w-[78px] text-end">title</span>
      </Th>
      {rows.map((t) => {
        const p = po.title(t) ?? 0
        const out = w.rounds.some((r) => r.games.some((g) => onPath(g) && g.loser === t))
        return (
          <Row key={t} onClick={() => select({ team: t })} active={sel.team === t} label={`Follow ${analysis.teamById[t]?.name ?? 'team'}`}>
            <span className="num w-5 text-end text-10.5 text-ff-muted">{w.seeds[t]}</span>
            <span className={cx('min-w-0 flex-1', out && 'opacity-60')}>
              <TeamTag id={t} />
            </span>
            {next > po.round && <span className={cx('num w-16 text-end', out ? 'text-ff-muted' : 'text-ff-text2')}>{out ? '–' : odds(po.odds?.reach[t]?.[next] ?? 0)}</span>}
            <span className="ff-odds-title flex w-[78px] items-center justify-end gap-1.5">
              <span className="ff-xs-hide inline-flex">
                <Bar value={p} max={max} width={30} />
              </span>
              <span className={cx('num w-9 text-end', out ? 'text-ff-muted' : 'text-ff-text')}>{w.champion != null ? (w.champion === t ? '100%' : '0%') : out ? '0%' : odds(p)}</span>
            </span>
          </Row>
        )
      })}
    </div>
  )
}

/** Next week's lineups, side by side, from the adjusted projections. */
const useWeekLineup = (rosterId: number | null, week: number | null) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  return useMemo(() => {
    if (rosterId == null || week == null) return null
    // Sleeper's projection for the week, the number shown as projected everywhere; the model's horizon if it has none.
    const pts = data.projectionsByWeek[week] ?? data.horizon.find((x) => x.week === week)?.pts
    if (!pts) return null
    const ev = makeLineupEval(analysis.slots, data.players, pts, analysis.horizonReplacement)
    const res = ev.assign(analysis.teamById[rosterId].players)
    return analysis.slots.map((slot, i) => {
      const p = res.assignments[i]
      return { slot: slot.name.replace('SUPER_FLEX', 'SF'), eligible: slot.eligible, id: p && !isWaiverFill(p.id) ? p.id : null, pts: p ? p.pts : 0 }
    })
  }, [rosterId, week, data, analysis])
}

/**
 * Your matchup: the same head-to-head as the Matchups page, denser. Once the week is on, Sleeper's lineups as set with
 * banked points and live odds; before, next week's best lineups from the adjusted projections.
 */
const Matchup = ({ select }: WidgetProps) => {
  const { models, analysis, data, openMatchup } = useFantasy('models', 'analysis', 'data', 'openMatchup')
  const f = models.forecast
  const me = analysis.myRosterId
  const { read, week: slateWeek, slate } = useMatchups()
  // In the playoffs the forecast has no regular-season week ahead: this week's game is the slate's (a bye or an
  // elimination leaves none).
  const onSlate = slate.matchups.find((m) => m.a.rosterId === me || m.b.rosterId === me)
  const playoffs = isPlayoffMode(data)
  // In playoff mode only this week's bracket game counts: a regular-season game the forecast still has is not it.
  const game =
    (playoffs ? undefined : f?.nextWeek.find((g) => g.a === me || g.b === me)) ??
    (onSlate && data.playoffWeeks.includes(slateWeek) ? { week: slateWeek, a: onSlate.a.rosterId, b: onSlate.b.rosterId, muA: onSlate.a.mu, muB: onSlate.b.mu, pA: onSlate.pA } : undefined)
  const po = usePlayoffs()
  const sigma = f?.sigma ?? models.forecastInput.sigmaFallback
  const flip = game && game.b === me
  const mine = game ? (flip ? game.b : game.a) : null
  const opp = game ? (flip ? game.a : game.b) : null
  const left = useWeekLineup(mine, game?.week ?? null)
  const right = useWeekLineup(opp, game?.week ?? null)
  const unset = useUnsetLineups(game?.week ?? null)
  if (!game || mine == null || opp == null) return playoffs || data.playoffWeeks.includes(slateWeek) ? <PlayoffNoGame po={po} /> : <NoForecast />
  const now = slateWeek === game.week ? read(mine, opp) : null
  // Without a slate for the week, the forecast stands in: the model's expectation, its best lineups at Sleeper's projections.
  const p = flip ? not(game.pA) : game.pA
  const side = (rosterId: number, mu: number): SlateSide => ({ rosterId, mu, sd: sigma, banked: 0, left: 0, starters: [] })
  const forecast: MatchupHead & SlotSource = {
    a: side(mine, flip ? game.muB : game.muA),
    b: side(opp, flip ? game.muA : game.muB),
    p,
    started: false,
    kindA: 'proj',
    kindB: 'proj',
    countA: { final: 0, live: 0, left: 0 },
    countB: { final: 0, live: 0, left: 0 },
    close: Math.abs(game.muA - game.muB) < Math.max(8, sigma * 0.5),
    rows: (left ?? []).map((s, i) => {
      const them = right?.[i]
      const proj = (pts: number) => ({ value: pts, kind: 'proj' as const, expect: pts, proj: pts })
      // A waiver-filled slot has only the model's estimate, so it shows no projection.
      return { slot: s.slot, a: s.id, b: them?.id ?? null, sa: s.id ? proj(s.pts) : null, sb: them?.id ? proj(them.pts) : null, edge: s.pts - (them?.pts ?? 0) }
    }),
  }
  // The slate whenever it covers the week: lineups as set at Sleeper's projections, and odds on those, the same
  // numbers as Gameday and the Matchups page. The forecast (the model's expectation) only when it does not.
  const m = now ?? forecast
  // A slot nobody holds shows the best pickup for it, before the week is set.
  const empty = (i: number, k: 'a' | 'b') => {
    const s = (k === 'a' ? left : right)?.[i]
    return now?.started || !s ? 'empty' : <FreeAgentName eligible={s.eligible} week={game.week} />
  }
  return (
    <div className="flex h-full flex-col">
      <LineupDuel
        m={m}
        variant="dense"
        empty={empty}
        onPlayer={(id) => select({ player: id })}
        between={[mine, opp].map((rid) =>
          unset[rid] && !m.started ? (
            <div key={rid} className="border-t border-ff-line px-3 py-1.5 text-11.5 leading-snug text-ff-text2">
              <span className="text-ff-warn">{rid === mine ? 'You start' : `${analysis.teamById[rid].name} starts`}</span> {unset[rid].names.join(', ')}, who can&apos;t score this week.
              {now ? null : (
                <>
                  {' '}
                  The {fmt(rid === mine ? m.a.mu : m.b.mu)} above assumes {rid === mine ? 'you swap' : 'they swap'}; as set it&apos;s <span className="num">{fmt(unset[rid].asSet)}</span>.
                </>
              )}
            </div>
          ) : null,
        )}
      />
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-ff-line px-3 py-1.5 font-mono text-10.5 text-ff-muted">
        <span>wk {game.week}</span>
        <button type="button" onClick={() => openMatchup(game.week, mine, opp)} className="text-ff-text2 hover:text-ff-text">
          <span className="inline-flex items-center gap-1">
            Open matchup
            <ChevronIcon dir="right" size={10} />
          </span>
        </button>
      </div>
    </div>
  )
}

const NO_IDEAS: TradeIdea[] = []

const TradeIdeas = () => {
  const { data, analysis, go, grades } = useFantasy('data', 'analysis', 'go', 'grades')
  // The search runs once the board has painted; until then the widget breathes like the loader's panels.
  const { ideas: found, failed } = useTradeSearch()
  const ideas = found ?? NO_IDEAS
  // One per partner, best for you first, leaving out what your grades ruled out; only those few get a full read.
  const top = useMemo(() => {
    const seen = new Set<number>()
    return [...ideas]
      .filter((i) => !ruledOutBy(i, grades.lessons))
      .sort((a, b) => b.myGain - a.myGain)
      .filter((i) => (seen.has(i.partnerId) ? false : (seen.add(i.partnerId), true)))
  }, [ideas, grades.lessons])
  const readOf = useTradeRead()
  const reads = useMemo(() => new Map(top.map((i) => [i, readOf(i)])), [top, readOf])
  const tw = useMemo(() => tradeWindow(data), [data])
  // Closed: one line (the board gives the widget two rows; DashboardView), with the way to the ideas as a link.
  if (tw.closed)
    return (
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-12.5">
        <span className="min-w-0 text-ff-text2">
          <span className="font-medium text-ff-text">Trades are closed</span>
          {tw.deadline != null ? <span className="text-ff-muted"> · deadline wk {tw.deadline}</span> : null}
        </span>
        <button type="button" onClick={() => go('trades')} className="inline-flex h-ctl-sm shrink-0 items-center gap-1 text-ff-accent underline underline-offset-2 hover:text-ff-text">
          See ideas anyway
          <ChevronIcon dir="right" size={10} />
        </button>
      </div>
    )
  if (failed) return <Empty title="Deals could not be worked out">Try the Trades page.</Empty>
  if (!found) return <div aria-busy className="ff-breathe h-full min-h-24 bg-ff-panel" />
  if (!ideas.length) return <Empty title="No deals clear the bar">Loosen the limits on the Trades page.</Empty>
  const name = (id: string) => lastName(data.players[id]?.name ?? id)
  return (
    <div>
      <Th>
        <span className="ff-ti-who w-[120px] shrink-0">partner</span>
        <span className="ff-wide-only flex-1">send → get</span>
        <span className="w-12 text-end">{YOU}</span>
        <span className="w-12 text-end">them</span>
        <span className="hidden w-[76px] text-end sm:inline">odds</span>
      </Th>
      {top.map((i) => {
        const read = reads.get(i)!
        return (
          <Row key={`${i.partnerId}-${i.give.join()}-${i.get.join()}`} onClick={() => go('trades')} label={`Open trades with ${analysis.teamById[i.partnerId]?.name ?? 'this team'}`} className="ff-ti-row">
            <span className="ff-ti-who w-[120px] shrink-0">
              <TeamTag id={i.partnerId} />
            </span>
            <span className="ff-ti-deal min-w-0 flex-1 truncate font-mono text-11.5">
              <span className="text-ff-text2">{i.give.map(name).join(' + ')}</span>
              <span className="px-1.5 text-ff-muted">→</span>
              <span className="text-ff-text">{i.get.map(name).join(' + ')}</span>
            </span>
            <Num value={i.myGain} signed className="w-12 text-end" />
            <Num value={i.theirGain} signed className="w-12 text-end" />
            <span className="hidden w-[76px] truncate text-end text-11.5 sm:inline" title={`${oddsTitle(read.index)}: ${read.reasons.join('; ')}`}>
              <OddsWord index={read.index} title={null} />
            </span>
          </Row>
        )
      })}
    </div>
  )
}

const Lineup = ({ sel, select }: WidgetProps) => {
  const { models, analysis, data } = useFantasy('models', 'analysis', 'data')
  const week = models.forecast?.nextWeek[0]?.week ?? data.horizon[0]?.week ?? null
  const best = useWeekLineup(analysis.myRosterId, week)
  // Playoff mode: the lineup likeliest to win this one game, where it differs from the one that projects the most.
  const one = useOneGame()
  // Its lineup is read from the slate's projections, so it is taken whole, slot by slot: no one shows twice.
  const ptsAt = week != null ? (data.projectionsByWeek[week] ?? data.horizon.find((x) => x.week === week)?.pts) : undefined
  const rows =
    best && one && one.week === week && one.calls.length
      ? best.map((r, i) => {
          const id = one.lineup[i] ?? null
          if (id === r.id) return r
          const c = one.calls.find((x) => x.slot === i && x.start === id)
          return { ...r, id, pts: id ? (best.find((x) => x.id === id)?.pts ?? ptsAt?.[id] ?? 0) : 0, lean: c?.kind }
        })
      : best
  if (!rows) return <NoForecast />
  return (
    <div>
      <Th>
        <span className="w-9">slot</span>
        <span className="flex-1">best lineup, wk {week}</span>
        <span className="w-12 text-end">proj</span>
        <span className="w-10 text-end" title="Chance he plays">plays</span>
      </Th>
      {rows.map((r, i) => (
        <Row key={i} onClick={r.id ? () => select({ player: r.id! }) : undefined} active={!!r.id && sel.player === r.id} label={r.id ? `Follow ${data.players[r.id]?.name ?? 'player'}` : undefined}>
          <span className="w-9 font-mono text-10.5 text-ff-muted">{r.slot}</span>
          <span className="min-w-0 flex-1">{r.id ? <PlayerName player={data.players[r.id]} id={r.id} size={18} avatar={false} sub={'lean' in r && r.lean ? `for the ${r.lean}` : undefined} /> : <FreeAgentPick eligible={r.eligible} week={week} size={18} avatar={false} />}</span>
          {/* A waiver-filled slot's number is the model's replacement estimate, not anyone's Sleeper projection. */}
          <span className="w-12 text-end">
            {r.id ? (
              <Pts value={r.pts} kind="proj" />
            ) : (
              <span className="num text-ff-muted" title="Estimate for the best waiver pickup here">
                {fmt(r.pts)} <span className="font-mono text-9.5">est</span>
              </span>
            )}
          </span>
          <span className="num w-10 text-end text-ff-text2">{r.id ? pct(data.context[r.id]?.play) : ''}</span>
        </Row>
      ))}
    </div>
  )
}

type PowerModel = 'forecast' | 'composite' | 'elo'
const Power = ({ sel, select }: WidgetProps) => {
  const { models, analysis } = useFantasy('models', 'analysis')
  const [m, setM] = useState<PowerModel>(models.forecast ? 'forecast' : 'composite')
  const rows = analysis.teams.map((t) => {
    const v = m === 'forecast' ? (models.forecast?.byId[t.rosterId]?.rating ?? 0) : m === 'elo' ? (models.eloRated[t.rosterId] ?? 1500) : analysis.powerById[t.rosterId].score
    return { id: t.rosterId, v }
  })
  rows.sort((a, b) => b.v - a.v)
  // Bars grow from the league average, so a gap reads at its true size instead of stretched end to end.
  const mid = m === 'composite' ? 50 : m === 'elo' ? 1500 : rows.reduce((a, r) => a + r.v, 0) / (rows.length || 1)
  const reach = Math.max(...rows.map((r) => Math.abs(r.v - mid)), m === 'composite' ? 25 : m === 'elo' ? 150 : 15)
  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-ff-line px-3 py-1.5">
        <Segmented<PowerModel>
          size="sm"
          label="Ranking model"
          value={m}
          onChange={setM}
          options={[
            ...(models.forecast ? [{ key: 'forecast' as const, label: 'Forecast', title: 'Projected points per week' }] : []),
            { key: 'composite', label: 'Composite', title: 'The Power Rank score: record, points and roster' },
            { key: 'elo', label: 'Elo', title: 'A rating from wins and losses alone' },
          ]}
        />
        <span className="font-mono text-10 text-ff-muted">{m === 'forecast' ? 'pts/wk' : m === 'elo' ? 'elo' : 'win % vs avg'}</span>
      </div>
      {rows.map((r, i) => (
        <Row key={r.id} onClick={() => select({ team: r.id })} active={sel.team === r.id} label={`Follow ${analysis.teamById[r.id]?.name ?? 'team'}`}>
          <span className="num w-5 text-ff-muted">{i + 1}</span>
          <span className="min-w-0 flex-1">
            <TeamTag id={r.id} />
          </span>
          <CenterMeter value={(r.v - mid) / reach} width={56} />
          <span className="num w-12 text-end text-ff-text">{m === 'elo' ? Math.round(r.v) : fmt(r.v, m === 'forecast' ? 1 : 0)}</span>
        </Row>
      ))}
    </div>
  )
}

const Standings = ({ sel, select }: WidgetProps) => {
  const { analysis, data, models } = useFantasy('analysis', 'data', 'models')
  const cut = Number(data.league.settings?.playoff_teams ?? 6)
  // Playoff order: by record, with each division's winner seeded first in a league with divisions.
  const divisions = models.forecastInput.divisions
  const rows = seedOrder(analysis.seasons, (s) => s.wins + s.ties / 2, (s) => s.pf, divisions ? (s) => divisions[s.rosterId] : undefined)
  // Once the bracket is set the streak is done with: each seed's place in the playoffs takes its column.
  const po = usePlayoffs()
  return (
    <div>
      <Th>
        <span className="w-5">#</span>
        <span className="flex-1">team</span>
        <span className="w-10 text-end">w-l</span>
        <span className="w-14 text-end">pf</span>
        <span className="hidden w-14 text-end sm:inline">pa</span>
        {po.set ? <span className="w-[76px] text-end">playoffs</span> : <span className="ff-xs-hide w-12 text-end">streak</span>}
      </Th>
      {rows.map((s, i) => (
        <Row key={s.rosterId} onClick={() => select({ team: s.rosterId })} active={sel.team === s.rosterId} label={`Follow ${analysis.teamById[s.rosterId]?.name ?? 'team'}`} className={cx(i === cut - 1 && 'border-b border-dashed border-b-ff-line2')}>
          <span className="num w-5 text-ff-muted">{i + 1}</span>
          <span className="min-w-0 flex-1">
            <TeamTag id={s.rosterId} />
          </span>
          <span className="num w-10 text-end text-ff-text">
            {s.wins}-{s.losses}
          </span>
          <span className="num w-14 text-end text-ff-text2">{fmt(s.pf, 0)}</span>
          <span className="num hidden w-14 text-end text-ff-muted sm:inline">{fmt(s.pa, 0)}</span>
          {po.set ? (
            <span className="w-[76px] truncate text-end text-11.5">
              <PlayoffStatus s={po.status(s.rosterId)} />
            </span>
          ) : (
            <span className={cx('ff-xs-hide num w-12 text-end text-11', s.streak.startsWith('W') ? 'text-ff-pos' : s.streak.startsWith('L') ? 'text-ff-neg' : 'text-ff-muted')}>{s.streak}</span>
          )}
        </Row>
      ))}
    </div>
  )
}

const NOTE_TONE: Record<string, string> = { good: 'text-ff-pos', bad: 'text-ff-neg', warn: 'text-ff-warn' }

const Injuries = ({ sel, select }: WidgetProps) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const [scope, setScope] = useState<'mine' | 'league'>('mine')
  const rows = useMemo(
    () =>
      Object.keys(analysis.rosteredBy)
        .filter((id) => (scope === 'mine' ? analysis.rosteredBy[id] === analysis.myRosterId : analysis.rosteredBy[id] !== analysis.myRosterId))
        .map((id) => ({ id, c: data.context[id] }))
        .filter((r) => r.c && (r.c.play < 0.9 || r.c.notes.some((n) => n.kind === 'status' || n.kind === 'bump' || n.kind === 'temporary')))
        .sort((a, b) => b.c.raw - a.c.raw)
        .slice(0, 30),
    [scope, data.context, analysis],
  )
  return (
    <div>
      <div className="flex items-center justify-between border-b border-ff-line px-3 py-1.5">
        <Segmented<'mine' | 'league'> size="sm" label="Scope" value={scope} onChange={setScope} options={[{ key: 'mine', label: 'Mine' }, { key: 'league', label: 'League' }]} />
        <span className="font-mono text-10 text-ff-muted">{rows.length} flagged</span>
      </div>
      {rows.length === 0 && <div className="px-3 py-6 text-center text-12 text-ff-muted">No injuries or status news.</div>}
      {rows.map(({ id, c }) => {
        const note = c.notes.find((n) => n.kind === 'status' || n.kind === 'temporary' || n.kind === 'bump') ?? c.notes[0]
        const d = note ? describeNote(note, data.players) : null
        return (
          <Row key={id} onClick={() => select({ player: id })} active={sel.player === id} label={`Follow ${data.players[id]?.name ?? 'player'}`}>
            {/* The status note rides on the team line, so a narrow widget keeps it instead of dropping a column. */}
            <span className="min-w-0 flex-1">
              <PlayerName
                player={data.players[id]}
                id={id}
                size={18}
                avatar={false}
                sub={
                  d ? (
                    <span className={cx('font-mono', NOTE_TONE[d.tone ?? ''])} title={d.title}>
                      {d.label}
                    </span>
                  ) : undefined
                }
              />
            </span>
            <span className={cx('num w-10 text-end', c.play < 0.8 ? 'text-ff-neg' : 'text-ff-text2')}>{pct(c.play)}</span>
          </Row>
        )
      })}
    </div>
  )
}

const Waivers = ({ sel, select }: WidgetProps) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const trending = useMemo(() => Object.fromEntries(data.trending.map((t) => [t.player_id, t.count])), [data.trending])
  const rows = useMemo(() => (me ? waiverTargets(data, analysis, { pool: 120, limit: 15 }) : []), [me, data, analysis])
  if (!rows.length) return <Empty title="Nobody on waivers helps">Your lineup beats every free agent at every slot.</Empty>
  return (
    <div>
      <Th>
        <span className="flex-1">{FREE_AGENT}</span>
        <span className="w-12 text-end" title="Points a week he adds to your best lineup">+pts/wk</span>
        <span className="w-14 text-end" title="Adds across Sleeper in the last day">trending</span>
      </Th>
      {rows.map((t) => (
        <Row key={t.id} onClick={() => select({ player: t.id })} active={sel.player === t.id} label={`Follow ${data.players[t.id]?.name ?? 'player'}`}>
          <span className="min-w-0 flex-1">
            <PlayerName player={data.players[t.id]} id={t.id} size={18} avatar={false} sub={t.slot ? `fills ${t.slot}` : undefined} />
          </span>
          <Num value={t.add} signed digits={2} className="w-12 text-end" />
          <span className="num w-14 text-end text-11 text-ff-muted">{trending[t.id] ? `↑${compact(trending[t.id])}` : ''}</span>
        </Row>
      ))}
    </div>
  )
}

/** A ruled block of the player widget: a mono label, a figure or note at its right, and what it measures. */
const CardSection = ({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) => (
  <section className={CARD_BLOCK}>
    <div className="mb-1.5 flex items-baseline justify-between gap-2">
      <span className="ff-label">{title}</span>
      {aside && <span className="num text-10.5 text-ff-muted">{aside}</span>}
    </div>
    {children}
  </section>
)
const CARD_BLOCK = 'border-b border-ff-line px-3 py-2.5 last:border-0'

const PlayerCard = ({ sel }: WidgetProps) => {
  const { data, analysis, openPlayer } = useFantasy('data', 'analysis', 'openPlayer')
  const { status } = useAvailability(data, analysis)
  const fallback = useMemo(() => {
    const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
    return me ? [...me.players].sort((a, b) => (analysis.market[b] ?? -99) - (analysis.market[a] ?? -99))[0] : Object.keys(analysis.market)[0]
  }, [analysis])
  const id = sel.player ?? fallback
  const ids = useMemo(() => (id ? [id] : []), [id])
  const story = useNews(ids, data.players)[id ?? '']?.[0]
  const p = id ? data.players[id] : undefined
  const marketRank = useMemo(() => {
    if (!p) return null
    const same = Object.keys(analysis.market).filter((x) => data.players[x]?.pos === p.pos).sort((a, b) => analysis.market[b] - analysis.market[a])
    return same.indexOf(id!) + 1 || null
  }, [p, id, analysis.market, data.players])
  if (!id || !p) return <Empty title="Pick a player">Select one in any widget on the same channel.</Empty>
  const c = data.context[id]
  const v = analysis.values[id]
  const ecr = data.consensus?.byId[id]
  const playoffs = c?.schedule.filter((s) => s.playoff).map((s) => s.week) ?? []
  const stats: [string, string, string][] = [
    ['proj/wk', fmt(analysis.horizon.perWeek[id]), 'Projected points a week, rest of season'],
    ['plays', pct(c?.play), 'Share of the games ahead we expect him to play'],
    ['value', fmtSigned(analysis.market[id]), 'Points a week over a waiver pickup'],
    ['our rank', marketRank ? `${p.pos}${marketRank}` : '–', 'His rank at the position by value'],
    ['experts', ecr?.posRank ? `${p.pos}${Math.round(ecr.posRank)}` : '–', 'Experts’ rank at his position, rest of season'],
    ['this wk', ecr?.weekRank ? `${p.pos}${Math.round(ecr.weekRank)}` : '–', 'Experts’ rank at his position, this week'],
  ]
  return (
    <div>
      <div className="relative flex items-center gap-2.5 border-b border-ff-line px-3 py-2.5 hover:bg-ff-raised">
        <RowCover label={`Open ${p.name}`} onClick={() => openPlayer(id)} />
        <PlayerAvatar id={id} player={p} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-15 font-medium leading-tight text-ff-text">{p.name}</div>
          <div className="mt-1 flex items-center gap-2">
            <PosTag pos={p.pos} />
            <span className="font-mono text-11 text-ff-muted">{p.team ?? 'FA'}</span>
            {p.injury && <InjuryTag status={p.injury} />}
            <span className={cx('min-w-0 truncate text-11.5', analysis.rosteredBy[id] === analysis.myRosterId ? 'text-ff-accent' : 'text-ff-muted')}>{ownerLabel(status(id), analysis.teamById)}</span>
          </div>
        </div>
        <ChevronIcon dir="right" size={10} className="shrink-0 text-ff-muted" />
      </div>
      <div className="grid grid-cols-3 gap-px border-b border-ff-line bg-ff-line">
        {stats.map(([label, val, title]) => (
          <div key={label} title={title} className="bg-ff-panel px-3 py-1.5">
            <div className="ff-label whitespace-nowrap">{label}</div>
            <div className="num text-14 text-ff-text">{val}</div>
          </div>
        ))}
      </div>
      {c?.notes.length ? (
        <div className={CARD_BLOCK}>
          <ContextNotes context={c} players={data.players} max={8} />
        </div>
      ) : null}
      <AdjustControl id={id} className={CARD_BLOCK} />
      {v && v.weekly.length > 0 && (
        <CardSection title="by week" aside={<>avg <span className="text-ff-text">{fmt(v.ppg)}</span></>}>
          <Sparkline fluid points={v.weekly.map((w) => w.pts)} projected={pastProjection(data, id, v.weekly.map((w) => w.week))} labels={v.weekly.map((w) => `Wk ${w.week}`)} width={220} height={36} />
        </CardSection>
      )}
      {c?.schedule && c.schedule.length > 0 && (
        <CardSection title="ahead" aside={playoffs.length ? <span className="text-ff-accent">playoffs {weekRange(playoffs)}</span> : undefined}>
          <ScheduleStrip schedule={c.schedule} />
        </CardSection>
      )}
      {story && (
        <CardSection title="news">
          <NewsBlurb key={story.id} item={story} lines={0} />
        </CardSection>
      )}
      {data.market?.byId[id] && (
        <div className={CARD_BLOCK}>
          <LinesBlock id={id} />
        </div>
      )}
    </div>
  )
}

const TeamCard = ({ sel, select }: WidgetProps) => {
  const { data, analysis, models } = useFantasy('data', 'analysis', 'models')
  const id = sel.team ?? analysis.myRosterId ?? analysis.teams[0].rosterId
  const team = analysis.teamById[id]
  const r = models.forecast?.byId[id]
  const s = models.forecast?.sim[id]
  const po = usePlayoffs()
  const ps = po.status(id)
  const roster = [...team.players].sort((a, b) => (analysis.horizon.perWeek[b] ?? 0) - (analysis.horizon.perWeek[a] ?? 0))
  return (
    <div className="flex h-full flex-col">
      <div className="ff-tc-head flex items-center gap-3 border-b border-ff-line px-3 py-2">
        <Avatar src={team.avatar} name={team.name} size={32} />
        <div className="min-w-0 flex-1">
          <div className={cx('truncate text-14 font-medium', id === analysis.myRosterId ? 'text-ff-accent' : 'text-ff-text')}>{team.name}</div>
          <div className="truncate font-mono text-10.5 text-ff-muted">
            {analysis.seasonById[id].wins}-{analysis.seasonById[id].losses} · {team.owner}
          </div>
        </div>
        {r && s && (
          <div className="ff-tc-stats grid grid-cols-3 gap-3 text-end">
            {(
              [
                ['pts/wk', fmt(r.rating)],
                ps ? ['playoffs', <PlayoffStatus s={ps} />] : ['playoffs', <PlayoffOddsLink rosterId={id}>{simOdds(s, 'playoffs')}</PlayoffOddsLink>],
                ['title', ps ? odds(ps.title, ps.kind === 'champion' ? 'in' : ps.title === 0 ? 'out' : null) : simOdds(s, 'title')],
              ] as [string, React.ReactNode][]
            ).map(([k, v]) => (
              <div key={k}>
                <div className="ff-label">{k}</div>
                <div className="num text-13 text-ff-text">{v}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      <Th>
        <span className="flex-1">player</span>
        <span className="w-12 text-end">proj</span>
        <span className="w-12 text-end">value</span>
      </Th>
      <div className="flex-1">
        {roster.map((pid) => (
          <Row key={pid} onClick={() => select({ player: pid })} active={sel.player === pid} label={`Follow ${data.players[pid]?.name ?? 'player'}`}>
            <span className="min-w-0 flex-1">
              <PlayerName player={data.players[pid]} id={pid} size={18} avatar={false} />
            </span>
            <span className="num w-12 text-end text-ff-text">{fmt(analysis.horizon.perWeek[pid])}</span>
            <Num value={analysis.market[pid]} digits={1} className="w-12 text-end text-ff-text2" />
          </Row>
        ))}
      </div>
    </div>
  )
}

/** Where the model and the expert consensus disagree most. */
const Consensus = ({ sel, select }: WidgetProps) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const [scope, setScope] = useState<'mine' | 'rostered' | 'fa'>('mine')
  const rows = useMemo(() => {
    if (!data.consensus) return []
    const ranked = Object.keys(analysis.market)
      .filter((id) => data.players[id])
      .sort((a, b) => analysis.market[b] - analysis.market[a])
    const modelRank: Record<string, number> = {}
    ranked.forEach((id, i) => (modelRank[id] = i + 1))
    return Object.keys(data.consensus.byId)
      .filter((id) => {
        // Kickers and defenses rank on a different basis in each list; their gaps are noise.
        if (data.players[id]?.pos === 'K' || data.players[id]?.pos === 'DEF') return false
        const owner = analysis.rosteredBy[id]
        return scope === 'mine' ? owner === analysis.myRosterId : scope === 'fa' ? owner === undefined : owner !== undefined
      })
      .map((id) => ({ id, ecr: data.consensus!.byId[id].rank, model: modelRank[id] }))
      .filter((r): r is { id: string; ecr: number; model: number } => r.ecr != null && r.model != null && Math.min(r.ecr, r.model) <= 150)
      .map((r) => ({ ...r, gap: r.ecr - r.model }))
      .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
      .slice(0, 25)
  }, [data, analysis, scope])
  if (!data.consensus) return <Empty title="No expert rankings">FantasyPros didn&apos;t load. Reload to try again.</Empty>
  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-ff-line px-3 py-1.5">
        <Segmented<'mine' | 'rostered' | 'fa'>
          size="sm"
          label="Scope"
          value={scope}
          onChange={setScope}
          options={[
            { key: 'mine', label: 'Mine' },
            { key: 'rostered', label: 'Rostered' },
            { key: 'fa', label: 'Free agents' },
          ]}
        />
        <span className="font-mono text-10 text-ff-muted">FantasyPros {data.consensus.date ?? ''}</span>
      </div>
      <Th>
        <span className="flex-1">player</span>
        <span className="w-10 text-end">ours</span>
        <span className="w-12 text-end">experts</span>
        <span className="w-16 text-end">
          <span className="sr-only">Buy or sell</span>
        </span>
      </Th>
      {rows.map((r) => (
        <Row key={r.id} onClick={() => select({ player: r.id })} active={sel.player === r.id} label={`Follow ${data.players[r.id]?.name ?? 'player'}`}>
          <span className="min-w-0 flex-1">
            <PlayerName player={data.players[r.id]} id={r.id} size={18} avatar={false} />
          </span>
          <span className="num w-10 text-end text-ff-text">{r.model}</span>
          <span className="num w-12 text-end text-ff-text2">{Math.round(r.ecr)}</span>
          <span className={cx('w-16 text-end font-mono text-10.5', r.gap > 0 ? 'text-ff-pos' : 'text-ff-neg')} title={r.gap > 0 ? 'We rank him above the experts: likely cheaper to get than he is worth.' : 'The experts rank him above us: likely worth more in a trade than in your lineup.'}>
            {r.gap > 0 ? `buy +${Math.round(r.gap)}` : `sell ${Math.round(r.gap)}`}
          </span>
        </Row>
      ))}
    </div>
  )
}

const Activity = () => {
  const { data, analysis, openPlayer } = useFantasy('data', 'analysis', 'openPlayer')
  const rows = useMemo(() => [...data.transactions].filter((t) => t.status === 'complete').sort((a, b) => b.created - a.created).slice(0, 40), [data.transactions])
  const phone = usePhone()
  if (!rows.length) return <Empty title="Quiet league">No moves yet this season.</Empty>
  const TAG: Record<string, string> = { trade: 'TRD', waiver: 'WVR', free_agent: 'ADD', commissioner: 'CMR' }
  return (
    <div>
      {rows.map((t, i) => {
        const adds = Object.entries(t.adds ?? {})
        const drops = Object.entries(t.drops ?? {})
        return (
          <div key={i} className="flex items-start gap-2 border-b border-ff-line/60 px-3 py-1.5 text-12 last:border-0">
            <span className="num w-7 shrink-0 pt-px text-10 text-ff-muted">{ago(t.created)}</span>
            <span className={cx('w-8 shrink-0 pt-px font-mono text-10', t.type === 'trade' ? 'text-ff-accent' : 'text-ff-text2')}>{TAG[t.type] ?? t.type.slice(0, 3).toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">
                {/* Phones: the team is plain text here, so the line of +Players under it can take the row's height
                    as their target (two stacked 40px targets do not fit a 46px row). Its page is a tap away in Teams. */}
                <TeamTag id={t.roster_ids[0]} plain={phone} />
              </span>
              {/* One line; each name truncates itself rather than the line clipping them all, so a name's target can
                  reach past the line without being cut off with it (the dashboard spreads it: useHitSpread). */}
              <span className="flex min-w-0 gap-x-1.5 whitespace-nowrap font-mono text-10.5">
                {[...adds.map(([pid]) => ['+', pid] as const), ...drops.map(([pid]) => ['−', pid] as const)].map(([sign, pid]) => {
                  const p = data.players[pid]
                  const tone = sign === '+' ? 'text-ff-pos' : 'text-ff-muted'
                  // A player the league data no longer carries has no sheet to open: his id, as text.
                  return p ? (
                    <button key={sign + pid} type="button" onClick={() => openPlayer(pid)} className={cx('ff-hit-spread flex min-w-0 hover:underline', tone)}>
                      <span className="truncate">
                        {sign}
                        {p.name}
                      </span>
                    </button>
                  ) : (
                    <span key={sign + pid} className={cx('min-w-0 truncate', tone)}>
                      {sign}
                      {pid}
                    </span>
                  )
                })}
                {t.type === 'trade' && t.roster_ids.length > 1 && <span className="min-w-0 truncate text-ff-muted">with {analysis.teamById[t.roster_ids[1]]?.name}</span>}
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** The week's prop board, read as fantasy points next to Sleeper's projection. */
const Props = ({ sel, select }: WidgetProps) => {
  const { data, analysis, models } = useFantasy('data', 'analysis', 'models')
  const [scope, setScope] = useState<'mine' | 'opp' | 'league'>('mine')
  const m = data.market
  const opp = useMemo(() => {
    const g = models.forecast?.nextWeek.find((x) => x.a === analysis.myRosterId || x.b === analysis.myRosterId)
    return g ? (g.a === analysis.myRosterId ? g.b : g.a) : null
  }, [models.forecast, analysis.myRosterId])
  const rows = useMemo(() => {
    if (!m) return []
    return Object.keys(m.byId)
      .filter((id) => {
        const owner = analysis.rosteredBy[id]
        // Gaps only mean something where Sleeper has the player playing; its zeros are left out of the blend too.
        if (scope === 'league' && !(m.byId[id].sleeper > 0)) return false
        return scope === 'mine' ? owner === analysis.myRosterId : scope === 'opp' ? owner === opp : true
      })
      .map((id) => ({ id, ...m.byId[id], gap: m.byId[id].pts - m.byId[id].sleeper }))
      .sort((a, b) => (scope === 'league' ? Math.abs(b.gap) - Math.abs(a.gap) : b.pts - a.pts))
      .slice(0, 40)
  }, [m, scope, analysis, opp])
  if (!m) return <Empty title="No lines yet">Betting lines arrive during the week, before kickoff.</Empty>
  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-ff-line px-3 py-1.5">
        <Segmented<'mine' | 'opp' | 'league'>
          size="sm"
          label="Scope"
          value={scope}
          onChange={setScope}
          options={[
            { key: 'mine', label: 'Mine' },
            ...(opp != null ? [{ key: 'opp' as const, label: 'Opponent' }] : []),
            { key: 'league', label: 'Biggest gaps' },
          ]}
        />
        <span className="font-mono text-10 text-ff-muted">
          {m.players} players, wk {m.week}
        </span>
      </div>
      <Th>
        <span className="flex-1">player</span>
        <span className="w-11 text-end" title="Fantasy points the betting lines imply, in your scoring">
          lines
        </span>
        <span className="w-11 text-end">sleeper</span>
        <span className="w-11 text-end">gap</span>
        <span className="hidden w-11 text-end sm:inline" title="Chance he scores a touchdown">
          td
        </span>
      </Th>
      {rows.length === 0 && <div className="px-3 py-6 text-center text-12 text-ff-muted">No lines for these players yet.</div>}
      {rows.map((r) => (
        <Row key={r.id} onClick={() => select({ player: r.id })} active={sel.player === r.id} label={`Follow ${data.players[r.id]?.name ?? 'player'}`}>
          <span className="min-w-0 flex-1">
            <PlayerName player={data.players[r.id]} id={r.id} size={18} avatar={false} />
          </span>
          <span className="num w-11 text-end text-ff-text">{fmt(r.pts)}</span>
          <span className="num w-11 text-end text-ff-muted">{fmt(r.sleeper)}</span>
          <Num value={r.gap} signed className="w-11 text-end" />
          <span className="num hidden w-11 text-end text-ff-text2 sm:inline">{r.anytimeTd != null ? pct(r.anytimeTd) : ''}</span>
        </Row>
      ))}
    </div>
  )
}

/** This week from the NFL side: your win odds, what a win is worth, and the key games. */
const Gameday = () => {
  const { data, analysis, openGame } = useFantasy('data', 'analysis', 'openGame')
  const { slate, live, read, now } = useMatchups()
  const me = analysis.myRosterId
  const mine = me != null ? slate.managers[me] : null
  const m = me != null && mine?.opponent != null ? read(me, mine.opponent) : null
  const po = usePlayoffs()
  if (po.set && (!mine || mine.opponent == null)) return <PlayoffNoGame po={po} />
  if (!live || !mine) return <Empty title="No matchup this week">Gameday runs during the NFL regular season.</Empty>
  const stake = po.set && me != null ? gameStakes(po, me, (t) => analysis.teamById[t]?.name ?? '?') : null
  const games = Object.fromEntries(slate.games.map((g) => [g.key, g]))
  const top = mine.games.slice(0, 5)
  const maxSwing = Math.max(0.05, top[0]?.swing ?? 0)
  const last = (id: string) => (data.players[id] ? lastName(data.players[id].name) : id)
  const gap = mine.stakes ? mine.stakes.win.playoffs - mine.stakes.loss.playoffs : null
  return (
    <div>
      {/* The app's stat tiles, two across in the widget's hairline grid. */}
      <div className="grid auto-rows-fr grid-cols-2 gap-px border-b border-ff-line bg-ff-line *:border-0">
        <Stat label="Win odds" value={m?.started ? pct(mine.win) : odds(mine.win)} tone={mine.win == null ? undefined : mine.win >= 0.6 ? 'pos' : mine.win <= 0.4 ? 'neg' : undefined} sub={`vs ${analysis.teamById[mine.opponent ?? -1]?.name ?? '–'}`} />
        {po.set ? (
          stake ? <Stat label={stake.label} value={stake.value} sub={stake.sub} /> : <Stat label="Title odds" value={odds(me != null ? po.title(me) : null)} />
        ) : (
          <Stat label="Playoff swing" value={gap == null ? '…' : <PlayoffOddsLink>{`${(gap * 100).toFixed(0)}%`}</PlayoffOddsLink>} hint="How much this game moves your playoff odds, between a win and a loss." />
        )}
      </div>
      {m?.started && (
        // Banked against still to play, both sides.
        <div className="flex items-center justify-between gap-2 border-b border-ff-line px-3 py-1.5 text-11.5">
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="ff-label">scored</span>
            <Pts value={m.a.banked} kind={m.kindA} className="font-medium" />
            <span className="text-ff-muted">–</span>
            <Pts value={m.b.banked} kind={m.kindB} className="font-medium" />
          </span>
          <span className="truncate font-mono text-10 text-ff-muted" title="Starters still to play or playing, yours then theirs">
            {m.countA.left + m.countA.live} left, they have {m.countB.left + m.countB.live}
          </span>
        </div>
      )}
      <Th>
        <span className="flex-1">key games</span>
        <span title="How far each game can move your win odds">±win %</span>
      </Th>
      {top.map((g) => {
        const game = games[g.key]
        return (
          <Row key={g.key} onClick={() => openGame(g.key)} label={`Open ${game.away} at ${game.home}`} className="h-auto py-1.5">
            <span className="w-[76px] shrink-0 font-mono text-11.5 font-semibold text-ff-text">
              {game.away} @ {game.home}
            </span>
            <span className="min-w-0 flex-1 truncate text-11.5 text-ff-text2">
              {g.mine.length > 0 && <span className="text-ff-accent">{g.mine.map(last).join(', ')}</span>}
              {g.mine.length > 0 && g.theirs.length > 0 && <span className="text-ff-muted"> vs </span>}
              {g.theirs.length > 0 && <span className="text-ff-neg">{g.theirs.map(last).join(', ')}</span>}
            </span>
            {game.final || game.live ? <ScoreState kind={game.final ? 'final' : 'live'} clock={now.clockOf(game)} /> : <Bar value={g.swing} max={maxSwing} width={36} />}
            <span className="num w-8 text-end text-11.5 text-ff-text">{game.final ? '–' : `±${((g.swing / 2) * 100).toFixed(0)}`}</span>
          </Row>
        )
      })}
    </div>
  )
}

/** The moves worth making on your roster, most urgent first. */
const Moves = () => {
  const { analysis, go } = useFantasy('analysis', 'go')
  const moves = useMoves(analysis.myRosterId, 8)
  if (analysis.myRosterId == null) return <Empty title="No team of yours">Pick a league you play in.</Empty>
  if (!moves.length) return <Empty title="Nothing to do">Your lineup is set and no pickup is worth it.</Empty>
  return (
    <div>
      <MoveList moves={moves} compact />
      <button type="button" onClick={() => go('me')} className="block w-full border-t border-ff-line px-3 py-1.5 text-start font-mono text-11 text-ff-muted hover:bg-ff-raised hover:text-ff-text">
        <span className="inline-flex items-center gap-1">
          My team
          <ChevronIcon dir="right" size={10} />
        </span>
      </button>
    </div>
  )
}

export const WIDGETS: Record<WidgetKind, Meta> = {
  moves: { title: 'Moves to make', blurb: 'Lineup fixes, injury cover and the best pickups.', w: 4, h: 9, Body: Moves },
  matchup: { title: 'My matchup', blurb: 'Both lineups side by side, with live scores and your win odds.', w: 4, h: 15, Body: Matchup },
  odds: { title: 'Playoff odds', poTitle: 'Title odds', blurb: 'Every team’s chance at the playoffs, a bye and the title.', w: 5, h: 11, Body: Odds },
  scoreboard: { title: 'Scoreboard', blurb: "This week's matchups with scores and win odds.", w: 6, h: 7, Body: Scoreboard },
  trades: { title: 'Trade ideas', blurb: 'The best deal with each team, and how likely it lands.', w: 7, h: 9, Body: TradeIdeas },
  lineup: { title: 'My lineup', blurb: "Your best lineup for the coming week.", w: 4, h: 9, Body: Lineup },
  power: { title: 'Power Rank', blurb: 'The league ranked three ways.', w: 4, h: 9, Body: Power },
  standings: { title: 'Standings', poTitle: 'Seeds', blurb: 'Record, points and the playoff line.', w: 6, h: 7, Body: Standings },
  injuries: { title: 'Injury watch', blurb: 'Injured and questionable players, and who picks up their work.', w: 4, h: 9, Body: Injuries },
  waivers: { title: 'Waiver wire', blurb: 'Free agents who would start for you.', w: 4, h: 9, Body: Waivers },
  player: { title: 'Player', blurb: 'One player in full. Follows the player picked on its channel.', w: 3, h: 11, Body: PlayerCard, reads: 'player' },
  team: { title: 'Team', blurb: 'One roster with its odds. Follows the team picked on its channel.', w: 5, h: 9, Body: TeamCard, reads: 'team' },
  consensus: { title: 'Us vs experts', blurb: 'Where we and FantasyPros disagree: who to buy and sell.', w: 4, h: 9, Body: Consensus },
  activity: { title: 'League activity', blurb: 'Trades, claims and pickups as they happen.', w: 4, h: 9, Body: Activity },
  gameday: { title: 'Gameday', blurb: 'Your win odds, what a win is worth and the key games.', w: 4, h: 9, Body: Gameday },
  props: { title: 'Prop board', blurb: 'Betting lines turned into fantasy points, beside Sleeper’s.', w: 4, h: 9, Body: Props },
}
