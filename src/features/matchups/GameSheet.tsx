import React from 'react'
import type { SlateGame, SlatePlayer } from '@/engine/slate'
import { useFantasy } from '@/shared/store/fantasy'
import PlayerName from '@/shared/ui/PlayerName'
import {
  SheetBody,
  SheetClose,
  SheetContent,
  SheetEyebrow,
  SheetHeader,
  SheetSection,
  useSheet,
  BOX_LINE,
  Chip,
  Img,
  ScoreState,
  WeekScore,
  cx,
  fmt,
  Callout,
  ChevronIcon,
} from '@/shared/ds'
import { ManagerTag, RangeBar, dayOf, pts } from '@/shared/ui/slateBits'
import { BIGGEST_GAME } from '@/shared/lib/labels'
import { useSlate } from '@/shared/hooks/useSlate'
import { boxScore, type WeekNow, useWeekNow } from '@/shared/hooks/useWeekNow'
import { useBroadcasts } from '@/shared/hooks/useBroadcasts'
import { teamColor, teamLogo } from '@/data/nfl'

/** One league starter in the game: who has him, what he projects or scored, his range and what rides on him. */
const Row = ({ p, max, me, opp, now, head }: { p: SlatePlayer; max: number; me: number | null; opp: number | null; now: WeekNow; /** The state the sheet's header shows for the game. */ head: 'live' | 'final' | null }) => {
  const { data } = useFantasy('data')
  const w = now.of(p.id) ?? { kind: 'proj' as const, value: p.proj, proj: p.proj, line: null, game: null }
  const box = w.kind === 'proj' ? '' : boxScore(w.line, p.pos).join(' · ')
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-1.5">
      <span className="min-w-0">
        <PlayerName player={data.players[p.id]} id={p.id} size={22} sub={<ManagerTag id={p.owner} me={me} opp={opp} />} />
        {/* What he has done, once his game is on: the box score, on the name's edge. */}
        {box && <span className={cx('mt-0.5 block truncate ps-[30px]', BOX_LINE)} title={box}>{box}</span>}
      </span>
      {/* The game's state is said once, in the header; a row whose own read differs (the live feed ahead of or behind
          the slate) keeps its mark. */}
      <WeekScore s={w} short state={w.kind !== head} pre={`${fmt(p.low, 0)}–${fmt(p.high, 0)}`} className="text-13" />
      {/* Narrower on a small phone, so the name keeps room beside the score. */}
      <span className="flex w-[92px] flex-col items-end gap-0.5 max-[400px]:w-16">
        <RangeBar p={p} max={max} />
        <span className="num text-10.5 text-ff-text2" title={p.realized != null ? "What his game did to his team’s win odds" : "How far his game can move his team’s win odds"}>
          {p.realized != null ? pts(p.realized, true) : `±${pts(p.swing / 2)}`}%
        </span>
      </span>
    </li>
  )
}

/**
 * One NFL game, read for this league, over the page: its state and projected score, then every league starter in it
 * by team, with what each game moves. It summarises; Gameday holds the full breakdown.
 */
const GameSheet = ({ gameKey }: { gameKey: string }) => {
  const { data, analysis, core, go } = useFantasy('data', 'analysis', 'core', 'go')
  const { close, phone } = useSheet()
  const { slate, week, proj } = useSlate(data, core)
  const now = useWeekNow(slate, proj)
  const casts = useBroadcasts(data.league.season, week)
  const g: SlateGame | undefined = slate.games.find((x) => x.key === gameKey)
  if (!g)
    return (
      <SheetContent>
        <SheetHeader title={gameKey.split(':')[1]?.replace('@', ' @ ') ?? 'Game'} eyebrow={<span>not this week</span>} />
        <div className="border-t border-ff-line px-4 py-4">
          <Callout kind="instruction">This game isn&apos;t in the current week. This week&apos;s games are on Gameday.</Callout>
        </div>
      </SheetContent>
    )
  const me = analysis.myRosterId
  const mine = me != null ? slate.managers[me] : null
  const opp = mine?.opponent ?? null
  const forMe = mine?.games.find((x) => x.key === g.key)
  const max = Math.max(10, ...g.players.map((p) => Math.max(p.high, p.actual ?? 0)))
  const side = (team: string) => g.players.filter((p) => p.team === team)
  const total = (t: SlateGame['totals']['home']) => (t ? fmt(t.pts) : '–')
  const cast = casts[`${g.away}@${g.home}`]
  // ESPN's score only once ESPN itself has the game under way or over, and only for a game Sleeper agrees has started.
  // The score: ESPN's, or Sleeper's from each defense's points allowed when ESPN does not answer.
  const board = g.final || g.live ? now.scoreFor(g.away) : null
  const played = board?.us != null && board.them != null
  const source = g.totals.home?.source === 'market' || g.totals.away?.source === 'market' ? 'betting lines' : "Sleeper's projections"

  return (
    <SheetContent>
        <>
          {/* The two clubs' colors meet in a hairline across the top: edge to edge on a square sheet, inside the curve of
              a phone sheet's upper corners (and clear of its grabber) on a rounded one. */}
          <div aria-hidden className={cx('flex h-[3px] shrink-0', phone && 'mx-4 mt-1.5')}>
            <span className="flex-1" style={{ background: teamColor(g.away) }} />
            <span className="flex-1" style={{ background: teamColor(g.home) }} />
          </div>
          <header className="flex items-start gap-3 px-4 pb-3 pt-4">
            <div className="min-w-0 flex-1">
              <SheetEyebrow>
                {g.final || g.live ? <ScoreState kind={g.final ? 'final' : 'live'} clock={now.clockOf(g)} /> : <span>{dayOf(g.date)}</span>}
                {cast?.networks.length ? (
                  <>
                    <span aria-hidden>·</span>
                    <span className="text-ff-text2" title="Where to watch">
                      {cast.networks.join(' / ')}
                    </span>
                  </>
                ) : null}
                {mine?.games[0]?.key === g.key && <Chip tone="accent">{BIGGEST_GAME}</Chip>}
              </SheetEyebrow>
            </div>
            <SheetClose />
          </header>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 pb-4">
            {[g.away, g.home].map((t, i) => (
              <React.Fragment key={t}>
                {i === 1 && <span className="font-mono text-12 text-ff-muted">@</span>}
                <span className={cx('flex min-w-0 items-center gap-2.5', i === 1 && 'flex-row-reverse text-end')}>
                  <Img bare src={teamLogo(t)} alt="" size={40} />
                  <span className="min-w-0 leading-tight">
                    <span className="block font-mono text-20 font-semibold tracking-[-0.01em] text-ff-text">{t}</span>
                    {played ? (
                      <span className="num block text-15 text-ff-text">{i === 0 ? board!.us : board!.them}</span>
                    ) : (
                      <span className="num block text-11 text-ff-muted" title={`Projected, from ${source}`}>
                        {total(i === 0 ? g.totals.away : g.totals.home)} proj
                      </span>
                    )}
                  </span>
                </span>
              </React.Fragment>
            ))}
          </div>

          <SheetBody>
            {!g.final && forMe ? (
              <p className="border-t border-ff-line px-4 py-3 text-12.5 leading-normal text-ff-text2">
                This game can move your win odds <span className="num text-ff-text">±{pts(forMe.swing / 2)}%</span>.
              </p>
            ) : null}

            {g.players.length === 0 ? (
              <p className="border-t border-ff-line px-4 py-3 text-12.5 text-ff-muted">No one in this league starts a player in this game.</p>
            ) : (
              [g.away, g.home].map((team) =>
                side(team).length ? (
                  <SheetSection key={team} title={team} aside={`${side(team).length} ${side(team).length === 1 ? 'starter' : 'starters'}`}>
                    <ul className="divide-y divide-ff-line/60 border-s-2 ps-2.5" style={{ borderLeftColor: teamColor(team) }}>
                      {side(team).map((p) => (
                        <Row key={p.id} p={p} max={max} me={me} opp={opp} now={now} head={g.final ? 'final' : g.live ? 'live' : null} />
                      ))}
                    </ul>
                  </SheetSection>
                ) : null,
              )
            )}
          </SheetBody>

          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-ff-line px-4 py-2.5">
            <span className="min-w-0 truncate text-11.5 text-ff-muted">Bars show each starter&apos;s likely range.</span>
            <button
              type="button"
              onClick={() => {
                close()
                go('slate', 'week')
              }}
              className="inline-flex shrink-0 items-center gap-1 font-mono text-11 text-ff-text2 hover:text-ff-text"
            >
              Your week
              <ChevronIcon dir="right" size={10} />
            </button>
          </footer>
        </>
    </SheetContent>
  )
}

export default GameSheet
