// Playoff mode's surfaces atop the Dashboard and Playoffs page (preview, your game, round recap, champion), drawn in
// the reveal's language (fantasy.css .ff-po).

import React, { useMemo } from 'react'
import { lastDoneRound, isUpset, onPath, type BGame, type Bracket } from '../../lib/bracket'
import { countdown } from '../../lib/gameTime'
import { firstKickoff } from '../../lib/kickoff'
import { useFantasy } from '../FantasyContext'
import { BracketIcon, ChevronIcon } from '../icons'
import { Crown } from '../RevealBanner'
import { useBroadcasts } from '../useBroadcasts'
import { useNow } from '../useReveal'
import { Avatar, Button, Pts, WinBar, cx, fmt, odds, simOdds } from '../ui'
import type { Playoffs } from '../usePlayoffs'
import { usePaths } from '../usePlayoffOdds'

/** The four corner ticks of a drafting sheet. */
export const Ticks = () => (
  <>
    <span aria-hidden className="ff-po-tick left-0 top-0 border-l border-t" />
    <span aria-hidden className="ff-po-tick right-0 top-0 border-r border-t" />
    <span aria-hidden className="ff-po-tick bottom-0 left-0 border-b border-l" />
    <span aria-hidden className="ff-po-tick bottom-0 right-0 border-b border-r" />
  </>
)

/** The bracket mark in its gold box: playoff mode's badge. */
export const PlayoffMark = ({ size = 40, crown }: { size?: number; crown?: boolean }) => (
  <span aria-hidden className="ff-po-mark relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
    {crown ? <Crown size={Math.round(size * 0.6)} /> : <BracketIcon size={Math.round(size * 0.45)} />}
  </span>
)

const PREVIEW_TTL = 3 * 3600_000

const KICK = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

/** Before the playoffs: the countdown to the first playoff week's first kickoff (lib/kickoff), your odds and your paths. */
export const PreviewCard = ({ p }: { p: Playoffs }) => {
  const { analysis, models, data, openPaths } = useFantasy()
  const me = analysis.myRosterId
  const s = me != null ? models.forecast?.sim[me] : undefined
  const status = s?.clinch === 'in' ? 'Clinched' : s?.clinch === 'out' ? 'Eliminated' : null
  const { paths } = usePaths(s && s.clinch === 'in' ? (models.forecast ?? undefined) : undefined, me)
  // A future week's networks and kickoffs barely move: cached for hours, not the live poll's seconds.
  const espn = useBroadcasts(data.league.season, p.start, 0, PREVIEW_TTL)
  const kick = useMemo(() => firstKickoff(p.start, espn, data.schedule?.games), [p.start, espn, data.schedule?.games])
  const now = useNow(60_000, kick != null && kick > Date.now(), true)
  const left = kick != null && kick > now ? countdown(kick - now) : null
  return (
    <section aria-label="Playoffs preview" className="ff-po is-preview relative flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-3 sm:flex-nowrap sm:px-4">
      <PlayoffMark />
      <div className="min-w-0 flex-1 leading-tight">
        <h2 className="text-balance text-[15px] font-medium sm:text-[16px]">
          {left ? (
            <>
              The playoffs begin in{' '}
              {/* The units a step back from the figures, and a mono space narrowed so the three read as one time. */}
              <time dateTime={left.iso} title={`Kickoff ${KICK.format(kick!)}`} className="num whitespace-nowrap [word-spacing:-0.25em]">
                {left.parts.map(([n, u], i) => (
                  <React.Fragment key={u}>
                    {i ? ' ' : ''}
                    {n}
                    <span className="text-ff-text2">{u}</span>
                  </React.Fragment>
                ))}
              </time>
            </>
          ) : (
            `The playoffs begin in week ${p.start}`
          )}
        </h2>
        <p className="mt-1 font-mono text-[11px] text-ff-text2">
          wk {p.start} · top {p.nPlayoff} of {analysis.teams.length}
        </p>
      </div>
      {s && (
        <div className="flex items-center gap-3 max-sm:w-full max-sm:justify-between">
          <p className="flex items-baseline gap-1.5 leading-none">
            <span className={cx('num text-[24px] font-medium tracking-[-0.02em]', s.clinch === 'out' ? 'text-ff-neg' : 'text-ff-text')}>{simOdds(s, 'playoffs')}</span>
            <span className="font-mono text-[11px] text-ff-text2">
              {status ?? 'odds'}
              {s.clinch === 'in' && paths?.seed ? `, likely #${paths.seed.seed}` : ''}
            </span>
          </p>
          {openPaths && (
            <Button variant="soft" onClick={openPaths}>
              Your paths
              <ChevronIcon dir="right" size={10} />
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

/** Your side and theirs in one row: avatar, name, seed, the score (live, final or projected). */
const Side = ({ t, seed, pts, kind, win, right }: { t: number | null; seed: number | null; pts: number | null; kind: 'proj' | 'live' | 'final'; win?: boolean; right?: boolean }) => {
  const { analysis } = useFantasy()
  const team = t != null ? analysis.teamById[t] : null
  const mine = t != null && t === analysis.myRosterId
  return (
    <div className={cx('flex min-w-0 flex-1 items-center gap-2', right && 'flex-row-reverse text-right')}>
      <Avatar src={team?.avatar ?? null} name={team?.name ?? '?'} size={28} />
      <div className="min-w-0 leading-tight">
        <div className={cx('truncate text-[13.5px] font-medium', mine ? 'text-ff-accent' : 'text-ff-text')}>{mine ? 'You' : (team?.name ?? 'To be decided')}</div>
        <div className="num text-[10.5px] text-ff-muted">{seed ? `#${seed} seed` : ''}</div>
      </div>
      <div className={cx('shrink-0 text-[17px] leading-none sm:text-[20px]', right ? 'mr-auto' : 'ml-auto', win === false && 'opacity-60')}>{pts != null && <Pts value={pts} kind={kind} quiet className={cx(win && 'font-medium')} />}</div>
    </div>
  )
}

/** Your game this round, as it stands: the two sides, the odds, and while it is on, what you need. */
const YourGame = ({ p, g }: { p: Playoffs; g: BGame }) => {
  const { analysis } = useFantasy()
  const me = analysis.myRosterId!
  const flip = g.b.team === me
  const [mine, theirs] = flip ? [g.b, g.a] : [g.a, g.b]
  const odd = p.odds?.games[g.id] ?? p.bowl?.games[g.id]
  const pMe = odd?.pA == null ? null : flip ? 1 - odd.pA : odd.pA
  const kind = g.state === 'final' ? 'final' : g.state === 'live' ? 'live' : 'proj'
  const ptsMe = g.state === 'upcoming' ? (flip ? odd?.muB : odd?.muA) : flip ? g.pb : g.pa
  const ptsThem = g.state === 'upcoming' ? (flip ? odd?.muA : odd?.muB) : flip ? g.pa : g.pb
  const live = p.live[me]
  const opp = theirs.team != null ? p.live[theirs.team] : undefined
  // What you need: their expected finish against your points now, and what your starters still to play project.
  const need = g.state === 'live' && live && opp ? Math.max(0, opp.mu - live.now) : null
  const left = live ? Math.max(0, live.mu - live.now) : null
  const says = (need != null && live) || g.state === 'final'
  return (
    <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <Side t={mine.team} seed={mine.seed} pts={ptsMe ?? null} kind={kind} win={g.state === 'final' ? g.winner === me : undefined} />
        <span className="font-mono text-[10px] uppercase text-ff-muted">vs</span>
        <Side t={theirs.team} seed={theirs.seed} pts={ptsThem ?? null} kind={kind} win={g.state === 'final' ? g.winner === theirs.team : undefined} right />
      </div>
      {pMe != null && g.state !== 'final' && (
        <div className="flex items-center gap-2">
          <span className="num w-9 text-[12px] text-ff-text">{odds(pMe)}</span>
          <WinBar p={pMe} height="h-1" />
          <span className="num w-9 text-right text-[12px] text-ff-text2">{odds(1 - pMe)}</span>
        </div>
      )}
      {says && (
        <p className="min-w-0 text-[12.5px] text-ff-text2">
          {need != null && live ? (
            <>
              {need <= 0.05 ? (
                'You are ahead of where they are heading.'
              ) : (
                <>
                  Need <span className="num text-ff-text">{fmt(need)}</span> more
                  {live.left > 0 ? (
                    <>
                      {' '}
                      · {live.left} {live.left === 1 ? 'starter' : 'starters'} left, projected <span className="num text-ff-text">{fmt(left)}</span>
                    </>
                  ) : (
                    ', with nobody left to play'
                  )}
                </>
              )}
            </>
          ) : g.state === 'final' ? (
            g.winner === me ? (
              'You go on.'
            ) : (
              'Your run ends here.'
            )
          ) : null}
        </p>
      )}
    </div>
  )
}

/** One line for where you are when there is no game of yours to show. */
const whereText = (p: Playoffs & { mineId: number | null }, name: (t: number | null) => string): string | null => {
  const m = p.mine
  if (m.kind === 'in') {
    const s = m.standing
    if (s.kind === 'won') return 'You won the title.'
    if (s.kind === 'out') return `Out in the ${p.winners!.rounds[s.round].name.toLowerCase()}${s.by != null ? `, to ${name(s.by)}` : ''}.`
    if (s.kind === 'alive' && s.bye) {
      const next = p.winners!.rounds[1]
      const g = next?.games.find((x) => x.place == null && (x.a.team === p.mineId || x.b.team === p.mineId))
      const likely = g ? p.odds?.games[g.id]?.likely : null
      const opp = likely ? (likely.a === p.mineId ? likely.b : likely.a) : null
      return `A bye this round. Week ${next?.weeks[0] ?? ''}${opp != null ? `, likely against ${name(opp)}` : ''}.`
    }
  }
  if (m.kind === 'missed') return p.losers ? null : 'You missed the playoffs.'
  return null
}

/**
 * Playoff mode's head on the Dashboard: the round and week, your game (or where you are), your title odds and the way
 * to the bracket. Gold-ruled and gridded, so the mode reads at a glance.
 */
export const PlayoffHome = ({ p, onBracket }: { p: Playoffs; onBracket: () => void }) => {
  const { analysis, openMatchup } = useFantasy()
  const me = analysis.myRosterId
  const name = (t: number | null) => (t != null ? (analysis.teamById[t]?.name ?? '?') : '?')
  const w = p.winners
  if (!w) return null
  const round = w.rounds[p.round]
  const m = p.mine
  const standing = m.kind === 'in' || m.kind === 'missed' ? m.standing : null
  const game = standing && (standing.kind === 'alive' || standing.kind === 'out') ? standing.game : null
  const inBowl = m.kind === 'missed' && !!game
  const where = whereText({ ...p, mineId: me }, name)
  const alive = m.kind === 'in' && m.standing.kind === 'alive'
  const title = me != null && alive ? p.title(me) : null
  const reach = me != null && alive && p.odds ? p.odds.reach[me] : null
  const fav = Object.entries(p.odds?.title ?? {}).sort((a, b) => b[1] - a[1])[0]
  // Your game's matchup sheet, while its week is the one on.
  const opp = game && me != null ? (game.a.team === me ? game.b.team : game.a.team) : null
  const week = game?.weeks[game.weeks.length - 1]
  const matchup = game && me != null && opp != null && week === p.clock.week ? () => openMatchup(week, me, opp) : null
  return (
    // One measure for every row (the game's two sides read as a pair up to 760px), so the odds and actions stay beside it.
    <section aria-label="Playoffs" className={cx('ff-po is-on relative grid grid-cols-[minmax(0,760px)] gap-3 px-3 pb-3 pt-3 sm:px-4', game?.state === 'live' && 'is-live')}>
      <Ticks />
      <div className="flex items-center gap-3">
        <PlayoffMark size={32} />
        <div className="min-w-0 flex-1 leading-tight">
          <h2 className="truncate text-[15px] font-medium">
            {inBowl ? (p.losers?.toilet ? 'Toilet bowl' : 'Consolation') : game && game.place != null && game.place !== 1 ? `${game.place === 3 ? '3rd' : `${game.place}th`} place game` : (round?.name ?? 'Playoffs')}
          </h2>
          <p className="num mt-0.5 font-mono text-[10.5px] text-ff-text2">
            Playoffs · wk {round?.weeks.join('–')}
            {game?.state === 'live' ? ' · live' : ''}
          </p>
        </div>
        {title != null ? (
          <div className="text-right leading-none">
            <div className="num text-[22px] font-medium tracking-[-0.02em] text-ff-text">{odds(title)}</div>
            <div className="mt-1 text-[11px] text-ff-text2">title</div>
          </div>
        ) : fav && !alive ? (
          <div className="min-w-0 text-right leading-tight max-sm:hidden">
            <div className="truncate text-[12.5px] text-ff-text2">{name(Number(fav[0]))}</div>
            <div className="num text-[11px] text-ff-muted">favourite, {odds(fav[1])}</div>
          </div>
        ) : null}
      </div>
      {game && (game.a.team != null || game.b.team != null) ? <YourGame p={p} g={game} /> : where ? <p className="text-[13px] text-ff-text2">{where}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ff-line/70 pt-2">
        {reach ? (
          <ol className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-ff-muted" aria-label="Your odds to reach each round">
            {w.rounds.map((r, i) =>
              i <= p.round ? null : (
                <li key={r.index} className="whitespace-nowrap">
                  {r.name} <span className="num text-ff-text">{odds(reach[i], r.games.some((g) => onPath(g) && (g.a.team === me || g.b.team === me)) ? 'in' : null)}</span>
                </li>
              ),
            )}
          </ol>
        ) : (
          <span />
        )}
        <span className="ml-auto flex items-center gap-2">
          {matchup && (
            <Button size="sm" variant="outline" onClick={matchup}>
              Matchup
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onBracket} className="!text-ff-text2 hover:!text-ff-text">
            Bracket
            <ChevronIcon dir="right" size={10} />
          </Button>
        </span>
      </div>
    </section>
  )
}

const nth = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/** Where you finished once the placement games are in: from the title and place games, or the bowl's. */
const myFinish = (p: Playoffs, me: number | null): string | null => {
  if (me == null) return null
  for (const b of [p.winners, p.losers]) {
    if (!b) continue
    const seeds = Object.values(b.seeds)
    for (const g of b.rounds.flatMap((r) => r.games)) {
      if (g.place == null || g.winner == null || (g.winner !== me && g.loser !== me)) continue
      const k = g.place + (g.winner === me ? 0 : 1)
      const place = b.kind === 'winners' ? k : b.toilet ? Math.max(...seeds) + 1 - k : Math.min(...seeds) - 1 + k
      return nth(place)
    }
  }
  return null
}

/** The champion, crowned: their final, and where you finished. */
export const ChampionBanner = ({ p, onBracket }: { p: Playoffs; onBracket?: () => void }) => {
  const { analysis, data } = useFantasy()
  const w = p.winners
  if (!w || w.champion == null) return null
  const champ = analysis.teamById[w.champion]
  const final = w.rounds[w.rounds.length - 1].games.find((g) => g.place === 1)
  const won = final?.winner === final?.a.team ? final?.pa : final?.pb
  const lost = final?.winner === final?.a.team ? final?.pb : final?.pa
  const mine = analysis.myRosterId === w.champion
  const finish = myFinish(p, analysis.myRosterId)
  return (
    <section aria-label="Champion" className="ff-po is-crowned relative flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-4 sm:px-5">
      <Ticks />
      <PlayoffMark size={48} crown />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ff-text2">{data.league.season} champion</p>
        <h2 className="mt-1 flex min-w-0 items-center gap-2 text-[19px] font-medium tracking-[-0.01em]">
          <Avatar src={champ?.avatar ?? null} name={champ?.name ?? '?'} size={26} />
          {/* The one name this banner is for: it wraps rather than being cut. */}
          <span className="min-w-0 text-balance [overflow-wrap:anywhere]">{mine ? 'You won the title' : champ?.name}</span>
        </h2>
        {final && won != null && lost != null && (
          <p className="mt-1 text-[12.5px] text-ff-text2">
            <span className="num text-ff-text">{fmt(won)}</span>–<span className="num">{fmt(lost)}</span> over {final.loser === analysis.myRosterId ? 'you' : (analysis.teamById[final.loser ?? -1]?.name ?? '?')}
            {!mine && finish ? <span className="text-ff-muted"> · you finished {finish}</span> : null}
          </p>
        )}
      </div>
      {onBracket && (
        // On a phone, a row of its own at the right, so the name has the width.
        <div className="flex justify-end self-end max-sm:-mt-2 max-sm:basis-full">
          <Button size="sm" variant="ghost" onClick={onBracket} className="!text-ff-text2 hover:!text-ff-text">
            Bracket
            <ChevronIcon dir="right" size={10} />
          </Button>
        </div>
      )}
    </section>
  )
}

/** A line when a round is in: how many upsets, how you did, and the recap to open. */
export const RecapLine = ({ b, onOpen }: { b: Bracket; onOpen: (round: number) => void }) => {
  const { analysis } = useFantasy()
  const r = lastDoneRound(b)
  if (r < 0 || b.champion != null) return null
  const rd = b.rounds[r]
  const main = rd.games.filter((g) => g.place == null || g.place === 1)
  const upsets = main.filter(isUpset).length
  const me = analysis.myRosterId
  const my = main.find((g) => g.a.team === me || g.b.team === me)
  return (
    <button type="button" onClick={() => onOpen(r)} className="ff-po group relative flex w-full items-center gap-3 px-3 py-2.5 text-left sm:px-4">
      <span className="min-w-0 flex-1 truncate text-[13px]">
        <span className="font-medium">{rd.name} recap</span>
        <span className="text-ff-text2">
          {my ? (my.winner === me ? ' · you advanced' : ' · you went out') : ''}
          {upsets ? ` · ${upsets} ${upsets === 1 ? 'upset' : 'upsets'}` : ''}
        </span>
      </span>
      <ChevronIcon dir="right" size={12} className="text-ff-text2" />
    </button>
  )
}

/** The Dashboard's top in each phase: the preview before the playoffs, playoff mode's head during, the champion after. */
export const DashboardPlayoffs = ({ p }: { p: Playoffs }) => {
  const { go, openRecap } = useFantasy()
  const bracket = () => go('playoffs', 'bracket')
  if (p.phase === 'preview') return <PreviewCard p={p} />
  if (p.phase === 'done') return <ChampionBanner p={p} onBracket={bracket} />
  if (p.phase !== 'playoffs' || !p.winners) return null
  return (
    <div className="grid gap-[var(--ff-gl)]">
      <PlayoffHome p={p} onBracket={bracket} />
      {openRecap && <RecapLine b={p.winners} onOpen={openRecap} />}
    </div>
  )
}
