import React, { useEffect, useMemo, useState } from 'react'
import { objectOf, pronouns } from '../../lib/pronoun'
import PlayoffOddsLink from '../PlayoffOddsLink'
import type { Analysis } from '../../lib/analysis'
import type { SlateGame, SlatePlayer } from '../../lib/slate'
import { providerName, type LeagueData } from '../../lib/useLeagueData'
import { Footnote } from '../Footnote'
import { BIGGEST_GAME } from '../../lib/labels'
import { contextReasons } from '../ContextNotes'
import { useFantasy } from '../FantasyContext'
import PlayerName from '../PlayerName'
import { MatchupScore, SlotTable, useMatchups } from '../matchup'
import MatchupsView from './MatchupsView'
import { usePlayoffs } from '../usePlayoffs'
import { gameStakes } from '../playoffs/Status'
import { boxScore, type WeekNow } from '../useWeekNow'
import { ManagerTag, RangeBar, dayOf, odds, pts } from '../slateBits'
import {
  Avatar,
  Chip,
  Empty,
  GridFill,
  Meter,
  PageHeader,
  Panel,
  Reasons,
  Segmented,
  Stat,
  StatGrid,
  Table,
  TabSection,
  type PageChange,
  Tabs,
  Pts,
  PtsKey,
  ScoreState,
  WeekScore,
  cx,
  fmt,
  fmtSigned,
  pct,
  usePhone,
  type Column,
  type Reason,
  BOX_LINE,
} from '../ui'

// Lineups is a page of its own on phones only; on wide screens its table sits under Your week.
type Sub = 'week' | 'lineups' | 'matchups' | 'games' | 'managers'
const SUBS: Sub[] = ['week', 'lineups', 'matchups', 'games', 'managers']

/** One NFL game as a tile: state, projected score, what it moves, and the league starters who matter most in it. */
const GameTile = ({ g, maxSwing, me, opp, isKey, now }: { g: SlateGame; maxSwing: number; me: number | null; opp: number | null; isKey?: boolean; now: WeekNow }) => {
  const { data, openGame } = useFantasy()
  const top = g.players.slice(0, 3)
  // From the away side, as the tile reads: away first.
  const score = g.final || g.live ? now.scoreFor(g.away) : null
  return (
    <button
      type="button"
      onClick={() => openGame(g.key)}
      className={cx(
        'transition-colors group flex min-w-0 flex-col gap-2 border bg-ff-panel px-3 py-2.5 text-left hover:border-ff-line2 hover:bg-ff-raised/40',
        isKey ? 'border-ff-accent/50' : 'border-ff-line',
      )}
    >
      <span className="flex w-full items-baseline justify-between gap-2">
        <span className="font-mono text-[13px] font-semibold text-ff-text">
          {g.away} <span className="font-normal text-ff-muted">@</span> {g.home}
        </span>
        {g.final || g.live ? (
          <ScoreState kind={g.final ? 'final' : 'live'} clock={now.clockOf(g)} />
        ) : (
          <span className="font-mono text-[10.5px] text-ff-muted">{dayOf(g.date).split(',')[0]}</span>
        )}
      </span>
      <span className="flex w-full items-center gap-2">
        {score && score.us != null && score.them != null ? (
          // Once it has started, the score itself, in ink, where the projection was.
          <span className="num text-[12px] font-medium text-ff-text" title={g.final ? 'Final score' : 'Score so far'}>
            {score.us}–{score.them}
          </span>
        ) : (
          <span className="num text-[11px] text-ff-muted" title="Projected score">
            {g.totals.away ? fmt(g.totals.away.pts) : '–'}–{g.totals.home ? fmt(g.totals.home.pts) : '–'}
          </span>
        )}
        <span className="h-1 flex-1 bg-ff-line" aria-hidden>
          <span className={cx('block h-full', g.final ? 'bg-ff-text2/40' : 'bg-ff-accent')} style={{ width: `${Math.min(100, (g.swing / maxSwing) * 100)}%` }} />
        </span>
        <span className="num w-8 text-right text-[11px] text-ff-text2" title={g.final ? 'Final' : 'How far it can move win odds across the league'}>
          {g.final ? '–' : `±${pts(g.swing / 2)}`}
        </span>
      </span>
      <span className="min-h-[2.9em] space-y-0.5 text-[11.5px] leading-[1.45]">
        {top.length ? (
          top.map((p) => (
            <span key={p.id} className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className={cx('h-1.5 w-1.5 shrink-0', p.owner === me ? 'bg-ff-accent' : p.owner === opp ? 'bg-ff-neg' : 'bg-ff-line2')} />
              <span className={cx('min-w-0 flex-1 truncate', p.owner === me ? 'text-ff-text' : 'text-ff-text2')}>{data.players[p.id]?.name}</span>
              {p.owner === me && <span className="sr-only">(yours)</span>}
              {p.owner === opp && <span className="sr-only">(your opponent&apos;s)</span>}
              {/* Once the game is on, what each has: the tile reads as a box score, not a preview. */}
              {(p.actual != null || p.live != null) && (
                <Pts value={p.actual ?? p.live} kind={p.actual != null ? 'final' : 'live'} className="shrink-0 font-medium" />
              )}
            </span>
          ))
        ) : (
          <span className="text-ff-muted">No starters in this league</span>
        )}
      </span>
      {isKey && <span className="font-mono text-[10px] text-ff-accent">your biggest game</span>}
    </button>
  )
}

/** One NFL game: the league's starters in it, by how much they swing their managers' weeks. */
const GameCard = ({
  g,
  columns,
  expand,
  isKey,
  now,
}: {
  g: SlateGame
  columns: (max: number) => Column<SlatePlayer>[]
  expand: (p: SlatePlayer) => React.ReactNode
  /** The game that decides your week. */
  isKey?: boolean
  now: WeekNow
}) => {
  const [all, setAll] = useState(false)
  const { openGame } = useFantasy()
  const max = Math.max(10, ...g.players.map((p) => Math.max(p.high, p.actual ?? 0)))
  const rows = all ? g.players : g.players.slice(0, 6)
  // The score once the game has started (away, home); projected totals before.
  const board = g.final || g.live ? now.scoreFor(g.away) : null
  const score = board && board.us != null && board.them != null ? board : null
  const involved = isKey
  return (
    <Panel
      className={cx(involved && 'border-ff-accent/40')}
      pad={false}
      title={
        <span className="flex items-baseline gap-2 normal-case tracking-normal">
          <button type="button" onClick={() => openGame(g.key)} title="Open the game" className="font-mono text-[12px] font-semibold text-ff-text hover:underline">
            {g.away}
            {score ? <span className="num ml-1 text-ff-text">{score.us}</span> : g.totals.away && <span className="ml-1 font-normal text-ff-muted">{fmt(g.totals.away.pts)}</span>}
            <span className="mx-1.5 font-normal text-ff-muted">@</span>
            {g.home}
            {score ? <span className="num ml-1 text-ff-text">{score.them}</span> : g.totals.home && <span className="ml-1 font-normal text-ff-muted">{fmt(g.totals.home.pts)}</span>}
          </button>
        </span>
      }
      actions={
        <span className="flex items-center gap-2">
          {involved && <Chip tone="accent">{BIGGEST_GAME}</Chip>}
          {g.final || g.live ? <ScoreState kind={g.final ? 'final' : 'live'} clock={now.clockOf(g)} /> : <span>{dayOf(g.date)}</span>}
        </span>
      }
    >
      {g.players.length ? (
        <>
          <Table rows={rows} rowKey={(p) => p.id} columns={columns(max)} dense canExpand={() => true} expand={expand} />
          <div className="flex items-center justify-between gap-3 border-t border-ff-line px-3 py-1.5 text-[11px] text-ff-muted">
            <span>
              {g.final ? (
                'Final'
              ) : (
                <>
                  Can move win odds <span className="num text-ff-text2">±{pts(g.swing / 2)}%</span> across the league
                </>
              )}
            </span>
            {g.players.length > 6 && (
              <button type="button" onClick={() => setAll((x) => !x)} className="font-mono text-ff-accent hover:underline">
                {all ? 'Show fewer' : `Show all ${g.players.length}`}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="px-3 py-3 text-[12px] text-ff-muted">Nobody in this league starts a player in this game.</p>
      )}
    </Panel>
  )
}

const SlateView = ({ data, analysis, sub, onSub }: { data: LeagueData; analysis: Analysis; sub: string | null; onSub: PageChange }) => {
  const stacked = usePhone()
  const picked: Sub = SUBS.includes(sub as Sub) ? (sub as Sub) : 'week'
  const tab: Sub = picked === 'lineups' && !stacked ? 'week' : picked
  const players = data.players
  const me = analysis.myRosterId
  const { slate, live, week, proj, totals, read, now } = useMatchups()
  // Games as full cards or as a grid of tiles that open a sheet; remembered in this browser.
  const [view, setView] = useState<'list' | 'grid'>('list')
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('ff:slate:view')
      // Fifteen full cards is a long scroll on a phone: tiles unless he chose otherwise.
      if (saved === 'grid' || (saved !== 'list' && window.matchMedia('(max-width: 767px)').matches)) setView('grid')
    } catch {
      // Storage blocked: the list it is.
    }
  }, [])
  const pickView = (v: 'list' | 'grid') => {
    setView(v)
    try {
      window.localStorage.setItem('ff:slate:view', v)
    } catch {
      // Storage blocked: the choice lasts this visit.
    }
  }
  const gameByKey = useMemo(() => Object.fromEntries(slate.games.map((g) => [g.key, g])), [slate.games])
  const mine = me != null ? slate.managers[me] : null
  const opp = mine?.opponent ?? null
  const matchup = slate.matchups.find((m) => m.a.rosterId === me || m.b.rosterId === me)
  const mySide = matchup ? (matchup.a.rosterId === me ? matchup.a : matchup.b) : null
  const oppSide = matchup ? (matchup.a.rosterId === me ? matchup.b : matchup.a) : null
  const finals = slate.games.filter((g) => g.final).length
  const yours = me != null && opp != null ? read(me, opp) : null
  const name = (id: number | null) => (id == null ? '–' : (analysis.teamById[id]?.name ?? '–'))
  const label = (g: SlateGame) => `${g.away} @ ${g.home}`
  // Once the bracket is set a game is worth title odds, a place or last place, not playoff odds (components/playoffs/Status).
  const po = usePlayoffs()
  const { go } = useFantasy()
  const stakeOf = (t: number) => (po.set ? gameStakes(po, t, (x) => name(x)) : null)
  const myStake = me != null ? stakeOf(me) : null
  // No game of yours this week: in the playoffs, why (a bye, out, the season over); else a bye or unset matchups.
  const ps = po.set && me != null ? po.status(me) : null
  const noGame =
    ps && (ps.kind === 'bye' || ps.kind === 'out' || ps.kind === 'bowl' || ps.kind === 'champion' || po.winners?.champion != null) ? (
      <Empty title={ps.kind === 'bye' ? 'Bye this week' : po.winners?.champion != null ? 'The season is over' : 'Your season is over'}>
        {ps.kind === 'bye' ? 'You play again next round. ' : ''}
        <button type="button" onClick={() => go('playoffs', 'bracket')} className="text-ff-text2 underline-offset-2 hover:underline">
          See the bracket
        </button>
      </Empty>
    ) : (
      <Empty title="No matchup this week">You have a bye, or {providerName(data.provider)} hasn&apos;t set the week&apos;s matchups yet.</Empty>
    )

  if (!live || !slate.games.length) {
    // The league's pairings do not depend on the NFL slate: with matchups set and no games to read, the matchups
    // are the page (the tabs about games and your week's games have nothing to show).
    if (live && slate.matchups.length)
      return (
        <>
          <PageHeader title="Gameday" actions={<PtsKey className="hidden sm:inline-flex" />} />
          <div className="ff-page-body ff-stack">
            <MatchupsView />
          </div>
        </>
      )
    return (
      <>
        <PageHeader title="Gameday" />
        <div className="ff-page-body">
          {po.winners?.champion != null ? (
            <Empty title="The season is over">
              <button type="button" onClick={() => go('playoffs', 'bracket')} className="text-ff-text2 underline-offset-2 hover:underline">
                See the bracket
              </button>
            </Empty>
          ) : (
            <Empty title="No NFL games this week">Gameday returns with the regular season.</Empty>
          )}
        </div>
      </>
    )
  }

  // ---- Things to watch, for you: the few facts that decide your week, each as a sentence. ----
  const watch: Reason[] = []
  if (mine && mySide && oppSide) {
    const st = po.set ? null : mine.stakes
    if (myStake && ps && !stacked)
      watch.push({
        text:
          ps.kind === 'alive' ? (
            <>
              <b className="font-medium text-ff-text">Win and your title odds go to {myStake.value}.</b> A loss ends your season.
            </>
          ) : ps.kind === 'out' ? (
            <>
              <b className="font-medium text-ff-text">Playing for {myStake.value.toLowerCase()}.</b>
            </>
          ) : (
            <>
              <b className="font-medium text-ff-text">{myStake.value} to finish last.</b> A win keeps you out of it.
            </>
          ),
        tone: ps.kind === 'alive' ? 'warn' : 'neutral',
      })
    // The On the line tile says the same on a phone, where it sits just above.
    if (st && !stacked) {
      const gap = st.win.playoffs - st.loss.playoffs
      watch.push({
        text: (
          <>
            <b className="font-medium text-ff-text">
              A win takes your playoff odds to {odds(st.win.playoffs, st.win.clinch)}.
            </b>{' '}
            A loss leaves them at {odds(st.loss.playoffs, st.loss.clinch)}.
          </>
        ),
        tone: gap >= 0.12 ? 'warn' : 'neutral',
      })
    }
    const top = mine.games[0] && gameByKey[mine.games[0].key]
    if (top && mine.games[0].swing > 0.02) {
      const g = mine.games[0]
      watch.push({
        text: (
          <>
            <b className="font-medium text-ff-text">{label(top)} matters most.</b> It can move your win odds ±{pts(g.swing / 2)}%.{' '}
            {g.mine.length ? `Yours: ${g.mine.map((id) => players[id]?.name).join(', ')}. ` : ''}
            {g.theirs.length ? `Theirs: ${g.theirs.map((id) => players[id]?.name).join(', ')}.` : ''}
          </>
        ),
        tone: 'neutral',
      })
    }
    const myBest = mySide.starters
      .map((id) => slate.byId[id])
      .filter((p): p is SlatePlayer => !!p && p.actual == null)
      .sort((a, b) => b.swing - a.swing)[0]
    if (myBest)
      watch.push({
        text: (
          <>
            <b className="font-medium text-ff-text">{players[myBest.id]?.name} matters most for you.</b> Anywhere from {fmt(myBest.low)} to {fmt(myBest.high)} points, worth ±
            {pts(myBest.swing / 2)}% to your win odds.
          </>
        ),
        tone: 'neutral',
      })
    const theirBest = oppSide.starters
      .map((id) => slate.byId[id])
      .filter((p): p is SlatePlayer => !!p && p.actual == null)
      .sort((a, b) => b.swing - a.swing)[0]
    if (theirBest)
      watch.push({
        text: (
          <>
            <b className="font-medium text-ff-text">Their biggest threat is {players[theirBest.id]?.name}.</b> Projected {fmt(theirBest.proj)}, up to {fmt(theirBest.high)} on a good day.
          </>
        ),
        tone: 'warn',
      })
    // A starter projected for nothing: out, or on a bye the lineup missed.
    const empty = mySide.starters.filter((id) => !slate.byId[id] || (slate.byId[id].proj <= 0 && slate.byId[id].actual == null))
    if (empty.length)
      watch.push({
        text: (
          <>
            <b className="font-medium text-ff-text">{empty.map((id) => players[id]?.name).join(', ')} can&apos;t score this week.</b> Out or on a bye. Swap{' '}
            {empty.length === 1 ? objectOf(players[empty[0]]?.pos) : 'them'} out.
          </>
        ),
        tone: 'neg',
      })
    // Questionable starters, each with the bench player who would take his spot.
    const doubtful = mySide.starters.filter((id) => data.context[id]?.notes.some((n) => n.kind === 'status') && slate.byId[id]?.actual == null)
    if (doubtful.length) {
      const starting = new Set(mySide.starters)
      const bench = (analysis.teamById[me!]?.players ?? []).filter((id) => !starting.has(id) && (proj[id] ?? 0) > 0)
      const fallback = (id: string) => bench.filter((b) => players[b]?.pos === players[id]?.pos).sort((x, y) => (proj[y] ?? 0) - (proj[x] ?? 0))[0]
      watch.push({
        text: (
          <>
            <b className="font-medium text-ff-text">{doubtful.length === 1 ? `${players[doubtful[0]]?.name} is` : `${doubtful.length} starters are`} questionable.</b>{' '}
            {doubtful
              .map((id) => {
                const f = fallback(id)
                const last = players[id]?.name.split(' ').slice(-1)[0]
                return f ? `If ${last} sits, ${players[f]?.name} (${fmt(proj[f])}) is next up` : `${last} has no backup on your bench`
              })
              .join('; ')}
            .
          </>
        ),
        tone: 'neg',
      })
    }
    const shared = mine.games.filter((g) => g.mine.length && g.theirs.length)
    if (shared.length)
      watch.push({
        text: (
          <>
            <b className="font-medium text-ff-text">You both have starters in {shared.map((g) => label(gameByKey[g.key])).join(', ')}.</b>
          </>
        ),
        tone: 'neutral',
      })
    const finalsMine = mySide.starters.map((id) => slate.byId[id]).filter((p): p is SlatePlayer => !!p && p.realized != null && Math.abs(p.realized) >= 0.03)
    for (const p of finalsMine.sort((a, b) => Math.abs(b.realized!) - Math.abs(a.realized!)).slice(0, 2))
      watch.push({
        text: (
          <>
            <b className="font-medium text-ff-text">
              {players[p.id]?.name} scored {fmt(p.actual)}
            </b>
            , {fmtSigned(p.actual! - p.proj)} against {pronouns(p.pos).his} projection. Your win odds {p.realized! > 0 ? 'rose' : 'fell'} {pts(Math.abs(p.realized!))}%.
          </>
        ),
        tone: p.realized! > 0 ? 'pos' : 'neg',
      })
  }

  // ---- Player rows, shared by every game card. ----
  const playerCols = (max: number): Column<SlatePlayer>[] => [
    {
      key: 'p',
      label: 'Player',
      sticky: true,
      render: (p) => {
        const w = p.actual != null || p.live != null ? now.of(p.id) : null
        const box = w ? boxScore(w.line, p.pos).join(' · ') : ''
        return (
          <span className="block min-w-0">
            <PlayerName player={players[p.id]} id={p.id} size={22} sub={<ManagerTag id={p.owner} me={me} opp={opp} />} />
            {box && (
              <span className={cx('mt-0.5 block w-0 min-w-full truncate pl-[30px]', BOX_LINE)} title={box}>
                {box}
              </span>
            )}
          </span>
        )
      },
    },
    {
      key: 'proj',
      label: 'Pts',
      align: 'right',
      title: 'His score, or his projection with a likely range below',
      render: (p) => <WeekScore s={now.of(p.id) ?? { kind: 'proj', value: p.proj, proj: p.proj }} pre={`${fmt(p.low, 0)}–${fmt(p.high, 0)}`} short />,
    },
    { key: 'range', label: 'Range', hideBelow: 'sm', render: (p) => <RangeBar p={p} max={max} /> },
    {
      key: 'swing',
      label: 'Win odds',
      align: 'right',
      title: "How far his game can move his team's win odds. Once final, what it did.",
      sort: (p) => p.swing || Math.abs(p.realized ?? 0),
      render: (p) =>
        p.realized != null ? (
          <span className={cx(p.realized > 0.005 ? 'text-ff-pos' : p.realized < -0.005 ? 'text-ff-neg' : 'text-ff-muted')}>{pts(p.realized, true)}</span>
        ) : (
          <span className="text-ff-text">±{pts(p.swing / 2)}</span>
        ),
    },
    {
      key: 'standing',
      label: 'Playoffs',
      align: 'right',
      hideBelow: 'md',
      title: "How far his game can move his team's playoff odds",
      render: (p) =>
        p.standing == null ? (
          <span className="text-ff-muted">…</span>
        ) : (
          <span className="text-ff-text2">{p.realized != null ? pts(p.standing, true) : `±${pts(p.standing / 2)}`}</span>
        ),
    },
  ]
  const playerWhy = (p: SlatePlayer) => {
    const owner = name(p.owner)
    const st = slate.managers[p.owner]?.stakes
    const items: Reason[] = []
    const box = p.actual != null || p.live != null ? boxScore(now.of(p.id)?.line, p.pos).join(', ') : ''
    if (box) items.push({ text: `${p.actual != null ? `${pronouns(p.pos).His} game` : 'So far'}: ${box}`, tone: 'neutral' })
    if (p.actual != null)
      items.push({
        text: `Scored ${fmt(p.actual)}, projected ${fmt(p.proj)}. ${owner}'s win odds moved ${pts(p.realized ?? 0, true)}%`,
        tone: (p.realized ?? 0) > 0.005 ? 'pos' : (p.realized ?? 0) < -0.005 ? 'neg' : 'neutral',
      })
    else {
      items.push({ text: `Projected ${fmt(p.proj)}. A bad game is about ${fmt(p.low)}, a good one ${fmt(p.high)}`, tone: 'neutral' })
      items.push({ text: `That range moves ${owner}'s win odds ${pts(p.swing)}%`, tone: p.swing >= 0.15 ? 'warn' : 'neutral' })
    }
    if (st && p.standing != null)
      items.push({
        text: `About ${pts(Math.abs(p.standing))}% of ${owner}'s playoff odds ride on ${pronouns(p.pos).him}`,
        tone: 'neutral',
      })
    const tt = totals[p.team]
    if (tt)
      items.push({
        text: `${p.team} is projected to score ${fmt(tt.pts)}`,
        tone: tt.pts >= 26 ? 'pos' : tt.pts <= 18 ? 'neg' : 'neutral',
      })
    items.push(...contextReasons(data.context[p.id], players))
    return <Reasons items={items} />
  }

  const lineups = yours ? (
    <Panel title="Lineups" pad={false}>
      <SlotTable m={yours} />
    </Panel>
  ) : null

  // The games ranked by your win odds at stake. Beside Things to watch on wide screens; on a phone it leads the Games page.
  const decides = mine ? (
    <Panel title="Games that decide it" actions={<span>± your win odds</span>} pad={false}>
      <ul>
        {mine.games.slice(0, 6).map((g) => {
          const game = gameByKey[g.key]
          const maxSwing = Math.max(0.05, mine.games[0]?.swing ?? 0)
          return (
            <li key={g.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-ff-line/60 px-3 py-2 last:border-0">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="font-mono text-[12px] font-semibold text-ff-text">{label(game)}</span>
                {game.final || game.live ? (
                  <ScoreState kind={game.final ? 'final' : 'live'} clock={now.clockOf(game)} />
                ) : (
                  <span className="font-mono text-[10.5px] text-ff-muted">{dayOf(game.date)}</span>
                )}
              </span>
              <span className="flex items-center gap-2">
                <Meter value={g.swing} max={maxSwing} width={64} />
                <span className="num w-10 text-right text-[12px] text-ff-text">±{pts(g.swing / 2)}%</span>
              </span>
              <span className="col-span-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px]">
                {g.mine.length > 0 && (
                  <span className="text-ff-text2">
                    <span className="text-ff-accent">yours</span> {g.mine.map((id) => players[id]?.name.split(' ').slice(-1)[0]).join(', ')}
                  </span>
                )}
                {g.theirs.length > 0 && (
                  <span className="text-ff-text2">
                    <span className="text-ff-neg">theirs</span> {g.theirs.map((id) => players[id]?.name.split(' ').slice(-1)[0]).join(', ')}
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </Panel>
  ) : null

  // What the columns on the game cards mean: a line to read once (Footnote cuts it to two lines until opened).
  const legend = (
    <p>
      Win odds: how far a player&apos;s game can move his team&apos;s chances this week. Playoffs: the same for playoff odds. Once a game is final, both show what it did. Numbers
      beside teams are projected points.
    </p>
  )

  const maxSwing = Math.max(0.05, ...slate.games.map((g) => g.swing))
  const byDay = slate.games.reduce<Record<string, SlateGame[]>>((acc, g) => ((acc[g.final ? 'Final' : dayOf(g.date)] ??= []).push(g), acc), {})

  return (
    <>
      <PageHeader
        title="Gameday"
        meta={finals === 0 ? `Week ${week}` : finals === slate.games.length ? `Week ${week} · all games final` : `Week ${week} · ${slate.games.length - finals} game${slate.games.length - finals === 1 ? '' : 's'} left`}
        // Wide screens only: on a phone the action row would grow for it on one tab and the page under the tabs would jump.
        actions={tab === 'matchups' && !stacked ? <PtsKey /> : undefined}
        tabs={
          <Tabs<Sub>
            requested={sub}
            value={tab}
            onChange={onSub}
            stacked={stacked}
            items={[
              { key: 'week', label: 'Your week' },
              ...(stacked && yours ? [{ key: 'lineups' as const, label: 'Lineups' }] : []),
              // Every head-to-head this week (once a page of its own, Matchups).
              ...(slate.matchups.length ? [{ key: 'matchups' as const, label: 'Matchups', count: slate.matchups.length }] : []),
              { key: 'games', label: 'Games', count: slate.games.length },
              { key: 'managers', label: 'Every manager', count: slate.matchups.length * 2 },
            ]}
          />
        }
      />
      <div className="ff-page-body ff-stack">
        <TabSection id="week" active={tab === 'week'}>
          {mine && mySide && oppSide ? (
            <>
              {yours && (
                <section aria-label="Your matchup" className="border border-ff-line bg-ff-panel px-3 py-4 sm:px-5">
                  <MatchupScore m={yours} />
                </section>
              )}
              <StatGrid>
                {/* The score above carries the odds and points; without it, these two say them. */}
                {!yours && (
                  <Stat
                    label="Win odds"
                    value={odds(mine.win)}
                    meter={mine.win}
                    sub={`vs ${name(opp)}`}
                  />
                )}
                {po.set ? (
                  myStake && <Stat label={myStake.label} value={myStake.value} sub={myStake.sub} />
                ) : (
                <Stat
                  label="Playoff swing"
                  value={mine.stakes ? <PlayoffOddsLink>{`${pts(mine.stakes.win.playoffs - mine.stakes.loss.playoffs)}%`}</PlayoffOddsLink> : '…'}
                  sub={mine.stakes ? `win ${odds(mine.stakes.win.playoffs, mine.stakes.win.clinch)}, loss ${odds(mine.stakes.loss.playoffs, mine.stakes.loss.clinch)}` : 'Working it out'}
                  hint="How much this game moves your playoff odds: your odds with a win, then with a loss."
                />
                )}
                {!yours && <Stat label="Scored" value={fmt(mySide.banked)} unit="pts" vs={{ d: mySide.banked - oppSide.banked, ref: 'vs them', title: `They have ${fmt(oppSide.banked)}` }} hint={`${mySide.left} of your starters left to play.`} />}
                <Stat
                  label="Game to watch"
                  value={mine.games[0] ? label(gameByKey[mine.games[0].key]) : '–'}
                  sub={mine.games[0] ? `±${pts(mine.games[0].swing / 2)}% win odds` : 'Nothing left to play'}
                />
              </StatGrid>
              <div className="ff-grid-gap grid grid-cols-1 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                <Panel title="Things to watch" pad={false}>
                  {watch.length ? <Reasons items={watch} columns={1} /> : <p className="px-3 py-3 text-[12px] text-ff-muted">Nothing stands out yet.</p>}
                </Panel>
                {!stacked && decides}
              </div>
              {yours && !stacked && lineups}
            </>
          ) : (
            noGame
          )}
        </TabSection>

        <TabSection id="lineups" active={tab === 'lineups'}>
          {lineups ?? noGame}
        </TabSection>

        <TabSection id="matchups" active={tab === 'matchups'}>
          <MatchupsView />
        </TabSection>

        <TabSection id="games" active={tab === 'games'}>
          {stacked && decides}
          <div className="flex items-center justify-end gap-3">
            <Segmented<'list' | 'grid'>
              size="sm"
              label="Games view"
              value={view}
              onChange={pickView}
              options={[
                { key: 'list', label: 'List', title: 'Every starter in every game' },
                { key: 'grid', label: 'Grid', title: 'One tile per game' },
              ]}
            />
          </div>
          {Object.entries(byDay).map(([day, gs]) => (
            <div key={day} className="space-y-2">
              <h3 className="ff-label">{day}</h3>
              {view === 'grid' ? (
                <div className="ff-grid-gap grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                  {gs.map((g) => (
                    <GameTile key={g.key} g={g} maxSwing={maxSwing} me={me} opp={opp} isKey={mine?.games[0]?.key === g.key} now={now} />
                  ))}
                </div>
              ) : (
                <div className="ff-grid-gap grid grid-cols-1 items-start xl:grid-cols-2">
                  {gs.map((g) => (
                    <GameCard key={g.key} g={g} columns={playerCols} expand={playerWhy} isKey={mine?.games[0]?.key === g.key} now={now} />
                  ))}
                </div>
              )}
            </div>
          ))}
          <Footnote label="What the columns mean">{legend}</Footnote>
        </TabSection>

        <TabSection id="managers" active={tab === 'managers'}>
          <Panel title="Every manager's week" pad={false}>
            <div className="grid grid-cols-1 gap-px bg-ff-line/60 sm:grid-cols-2 xl:grid-cols-3">
              {Object.values(slate.managers)
                .sort(
                  (a, b) =>
                    Number(b.rosterId === me) - Number(a.rosterId === me) ||
                    (po.set
                      ? (stakeOf(b.rosterId)?.gap ?? 0) - (stakeOf(a.rosterId)?.gap ?? 0)
                      : (b.stakes ? b.stakes.win.playoffs - b.stakes.loss.playoffs : 0) - (a.stakes ? a.stakes.win.playoffs - a.stakes.loss.playoffs : 0)),
                )
                .map((m) => {
                  const key = m.games[0] ? gameByKey[m.games[0].key] : null
                  const rider = slate.matchups
                    .flatMap((x) => (x.a.rosterId === m.rosterId ? x.a.starters : x.b.rosterId === m.rosterId ? x.b.starters : []))
                    .map((id) => slate.byId[id])
                    .filter((p): p is SlatePlayer => !!p && p.actual == null)
                    .sort((a, b) => b.swing - a.swing)[0]
                  const gap = !po.set && m.stakes ? m.stakes.win.playoffs - m.stakes.loss.playoffs : null
                  const ms = stakeOf(m.rosterId)
                  return (
                    <div key={m.rosterId} className={cx('min-w-0 space-y-2 bg-ff-panel px-3 py-2.5', m.rosterId === me && 'shadow-[inset_2px_0_0_rgb(var(--ff-accent))]')}>
                      <div className="flex min-w-0 items-center justify-between gap-2 text-[13px]">
                        <ManagerTag id={m.rosterId} me={me} opp={opp} avatar />
                        <span className={cx('num shrink-0 text-[15px] font-medium', m.win >= 0.6 ? 'text-ff-pos' : m.win <= 0.4 ? 'text-ff-neg' : 'text-ff-text')}>
                          {odds(m.win)}
                        </span>
                      </div>
                      <div className="text-[11.5px] text-ff-muted">
                        vs <span className="text-ff-text2">{name(m.opponent)}</span>
                        {gap != null && (
                          <span className="block">
                            <span className={cx('num', gap >= 0.12 ? 'text-ff-warn' : 'text-ff-text2')}>{pts(gap)}%</span> playoff odds at stake
                          </span>
                        )}
                        {ms && (
                          <span className="block">
                            {ms.label === 'Title with a win' ? (
                              <>
                                <span className="num text-ff-text2">{ms.value}</span> title with a win
                              </>
                            ) : ms.label === 'Last place' ? (
                              <>
                                <span className="num text-ff-text2">{ms.value}</span> to finish last
                              </>
                            ) : (
                              <>For {ms.value.toLowerCase()}</>
                            )}
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5 text-[12px] leading-[1.45] text-ff-text2">
                        {key && (
                          <div>
                            <span className="text-ff-muted">Watch</span> <span className="font-mono text-[11.5px] text-ff-text">{label(key)}</span>{' '}
                            <span className="num text-ff-muted">±{pts(m.games[0].swing / 2)}%</span>
                          </div>
                        )}
                        {rider && (
                          <div>
                            <span className="text-ff-muted">Key player</span> {players[rider.id]?.name} <span className="num text-ff-muted">±{pts(rider.swing / 2)}%</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              <GridFill n={Object.keys(slate.managers).length} wide="xl" />
            </div>
          </Panel>
        </TabSection>
      </div>
    </>
  )
}

export default SlateView
