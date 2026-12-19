// Playoff mode's surfaces atop the Dashboard and Playoffs page (preview, your game, round recap, champion), drawn in
// the reveal's language (fantasy.css .ff-po).

import React, { useMemo } from 'react'
import { bowlName, lastDoneRound, isUpset, onPath, type BGame, type Bracket } from '@/engine/bracket'
import { countdown } from '@/engine/gameTime'
import { firstKickoff } from './lib/kickoff'
import { useFantasy } from '@/shared/store/fantasy'
import { BracketIcon, ChevronIcon, Avatar, Button, Pts, WinBar, cx, fmt, odds, simOdds } from '@/shared/ds'
import { Crown } from '@/shared/ui/RevealBanner'
import { useBroadcasts } from '@/shared/hooks/useBroadcasts'
import { useNow } from '@/shared/hooks/useReveal'
import type { Playoffs } from '@/shared/hooks/usePlayoffs'
import { usePaths } from './usePlayoffOdds'
import { finishOf, shortRound } from '@/engine/playoffMode'
import { placeName } from '@/shared/ui/playoffs/BracketBoard'
import { GameCard, KeyPlayers, Road, useKeyOf } from './Road'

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

/** Before the playoffs: the countdown to the first playoff week's first kickoff (src/features/playoffs/lib/kickoff), your odds and your paths. */
export const PreviewCard = ({ p }: { p: Playoffs }) => {
  const { analysis, models, data, openPaths } = useFantasy('analysis', 'models', 'data', 'openPaths')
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
        <h2 className="text-balance text-15 font-medium sm:text-16">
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
        <p className="mt-1 font-mono text-11 text-ff-text2">
          wk {p.start}
        </p>
      </div>
      {s && (
        <div className="flex items-center gap-3 max-sm:w-full max-sm:justify-between">
          <p className="flex items-baseline gap-1.5 leading-none">
            <span className={cx('num text-24 font-medium tracking-[-0.02em]', s.clinch === 'out' ? 'text-ff-neg' : 'text-ff-text')}>{simOdds(s, 'playoffs')}</span>
            <span className="font-mono text-11 text-ff-text2">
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
  const { analysis } = useFantasy('analysis')
  const team = t != null ? analysis.teamById[t] : null
  const mine = t != null && t === analysis.myRosterId
  return (
    <div className={cx('flex min-w-0 flex-1 items-center gap-2', right && 'flex-row-reverse text-end')}>
      {/* The narrowest phones give the avatar's room to the name. */}
      <span className="shrink-0 max-[360px]:hidden">
        <Avatar src={team?.avatar ?? null} name={team?.name ?? '?'} size={28} />
      </span>
      <div className="min-w-0 leading-tight">
        <div className={cx('truncate text-13.5 font-medium', mine ? 'text-ff-accent' : 'text-ff-text')}>{mine ? 'You' : (team?.name ?? 'To be decided')}</div>
        <div className="num whitespace-nowrap text-10.5 text-ff-muted">{seed ? `#${seed} seed` : ''}</div>
      </div>
      <div className={cx('shrink-0 text-17 leading-none sm:text-20', right ? 'me-auto' : 'ms-auto', win === false && 'opacity-60')}>{pts != null && <Pts value={pts} kind={kind} quiet className={cx(win && 'font-medium')} />}</div>
    </div>
  )
}

/** Your game this round, as it stands: the two sides, the odds, and while it is on, what you need. */
const YourGame = ({ p, g, bowl }: { p: Playoffs; g: BGame; /** A toilet bowl game (its odds are the bowl's). */ bowl?: boolean }) => {
  const { analysis } = useFantasy('analysis')
  const me = analysis.myRosterId!
  const flip = g.b.team === me
  const [mine, theirs] = flip ? [g.b, g.a] : [g.a, g.b]
  // Game ids are per bracket: a bowl game reads the bowl's odds. There the side that goes on is the loser, so the bar
  // shows each side's odds to win the game.
  const odd = bowl ? p.bowl?.games[g.id] : p.odds?.games[g.id]
  const pOn = odd?.pA == null ? null : flip ? 1 - odd.pA : odd.pA
  const pMe = pOn != null && bowl && p.losers?.toilet ? 1 - pOn : pOn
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
        <span className="font-mono text-10 uppercase text-ff-muted">vs</span>
        <Side t={theirs.team} seed={theirs.seed} pts={ptsThem ?? null} kind={kind} win={g.state === 'final' ? g.winner === theirs.team : undefined} right />
      </div>
      {pMe != null && g.state !== 'final' && (
        <div className="flex items-center gap-2">
          <span className="num w-9 text-12 text-ff-text">{odds(pMe)}</span>
          <WinBar p={pMe} height="h-1" />
          <span className="num w-9 text-end text-12 text-ff-text2">{odds(1 - pMe)}</span>
        </div>
      )}
      {says && (
        <p className="min-w-0 text-12.5 text-ff-text2">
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
            bowl && p.losers?.toilet ? (
              g.winner === me ? 'Lost. You go on toward last place.' : 'Won. You are clear of last place.'
            ) : g.winner === me ? (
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
    // A bye whose next game is not linked to a game this round (a drawn or reseeded bracket, or one Sleeper has not
    // filled in yet): the next round's week, and whom you likely meet there.
    if (s.kind === 'alive' && s.bye) {
      const next = p.winners!.rounds[p.round + 1]
      const g = next?.games.find((x) => onPath(x) && (x.a.team === p.mineId || x.b.team === p.mineId))
      const likely = g ? p.odds?.games[g.id]?.likely : null
      const opp = likely ? (likely.a === p.mineId ? likely.b : likely.b === p.mineId ? likely.a : null) : null
      return next ? `Next: ${next.name.toLowerCase()}, wk ${next.weeks.join('–')}${opp != null ? `, likely against ${name(opp)}` : ''}.` : 'A bye this round.'
    }
  }
  if (m.kind === 'missed') {
    if (!p.losers) return 'You missed the playoffs.'
    const bowl = bowlName(p.losers).toLowerCase()
    return m.standing?.kind === 'alive' ? `A bye in the ${bowl} this week.` : `Your ${bowl} is over.`
  }
  return null
}

/** The game whose winner you meet next, while you rest on a bye. */
const feederOf = (p: Playoffs, me: number): BGame | null => {
  const w = p.winners
  const next = w?.rounds[p.round + 1]?.games.find((g) => onPath(g) && (g.a.team === me || g.b.team === me))
  const from = next ? (next.a.team === me ? next.b.from : next.a.from) : null
  return from ? (w!.rounds.flatMap((r) => r.games).find((g) => g.id === from.game) ?? null) : null
}

/**
 * Playoff mode's head, on the Dashboard and atop the Playoffs page: the round and week, your game (or where you are),
 * the players who decide it, your road to the title and the way to the matchup. Gold-ruled and gridded, so the mode
 * reads at a glance; on a wide screen its three parts sit side by side across the full width.
 */
export const PlayoffHome = ({ p, onBracket }: { p: Playoffs; onBracket?: () => void }) => {
  const { analysis, openMatchup, go } = useFantasy('analysis', 'openMatchup', 'go')
  const me = analysis.myRosterId
  const name = (t: number | null) => (t != null ? (analysis.teamById[t]?.name ?? '?') : '?')
  const w = p.winners
  const round = w?.rounds[p.round]
  const m = p.mine
  const st = me != null ? p.status(me) : null
  const standing = m.kind === 'in' || m.kind === 'missed' ? m.standing : null
  const game = standing && (standing.kind === 'alive' || standing.kind === 'out') ? standing.game : null
  const inBowl = m.kind === 'missed' && !!game
  const bye = st?.kind === 'bye'
  const alive = st?.kind === 'alive' || bye
  const feeder = bye && me != null ? feederOf(p, me) : null
  // Your game's matchup sheet, while its week is the one on; the next week's key players while you rest.
  const opp = game && me != null ? (game.a.team === me ? game.b.team : game.a.team) : null
  const week = game?.weeks.find((x) => x >= p.clock.week) ?? game?.weeks[game.weeks.length - 1] ?? (bye ? (w?.rounds[p.round + 1]?.weeks[0] ?? null) : null)
  const onNow = game && me != null && opp != null && game.weeks.includes(p.clock.week)
  const keyOf = useKeyOf()
  const mineKeys = keyOf(me, week ?? null, bye ? 6 : 3)
  const theirKeys = keyOf(game && game.state !== 'pending' ? opp : null, week ?? null, 3)
  if (!w) return null
  const where = whereText({ ...p, mineId: me }, name)
  const title = me != null && alive ? p.title(me) : null
  const last = inBowl && me != null && p.losers?.toilet ? (p.bowl?.title[me] ?? null) : null
  const heading = inBowl || (m.kind === 'missed' && p.losers)
    ? bowlName(p.losers)
    : game && game.place != null && game.place !== 1
      ? placeName(w, game.place)
      : bye
        ? 'Bye week'
        : (round?.name ?? 'Playoffs')
  const sub = inBowl ? (p.losers?.rounds[game!.round]?.name ?? '') : bye ? `${round?.name ?? ''}` : 'Playoffs'
  const live = game?.state === 'live'
  const final = round?.index === w.rounds.length - 1 && !inBowl && (!game || game.place == null || game.place === 1)
  // Who is favoured once you are out of the title race (and not in a game of note): the top three by title odds.
  const favs = !alive && !inBowl ? Object.keys(w.seeds).map(Number).filter((t) => (p.title(t) ?? 0) > 0).sort((a, b) => (p.title(b) ?? 0) - (p.title(a) ?? 0)).slice(0, 3) : []
  const side = me != null && alive && !final ? <Road p={p} me={me} /> : null
  // The bowl's race beside your game: for last place in a toilet bowl, for the win in a consolation.
  const lastList =
    inBowl && p.losers && p.bowl
      ? Object.keys(p.losers.seeds)
          .map(Number)
          .filter((t) => (p.bowl!.title[t] ?? 0) > 0)
          .sort((a, b) => (p.bowl!.title[b] ?? 0) - (p.bowl!.title[a] ?? 0))
          .slice(0, 4)
      : []
  const right =
    side ??
    (lastList.length ? (
      <MiniOdds label={p.losers?.toilet ? 'Last place' : 'To win it'} rows={lastList.map((t) => ({ t, p: p.bowl!.title[t] ?? 0 }))} me={me} />
    ) : favs.length ? (
      <MiniOdds label="Title favourites" rows={favs.map((t) => ({ t, p: p.title(t) ?? 0 }))} me={me} />
    ) : null)
  const keys = (mineKeys.length > 0 || theirKeys.length > 0) && (game || bye)
  return (
    <section
      aria-label="Playoffs"
      className={cx(
        'ff-po is-on relative grid grid-cols-1 gap-x-6 gap-y-3 px-3 pb-3 pt-3 sm:px-4',
        right ? 'lg:grid-cols-[minmax(0,1fr)_minmax(220px,300px)] xl:grid-cols-[minmax(0,6fr)_minmax(0,4fr)_minmax(240px,3fr)]' : keys ? 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : '',
        live && 'is-live',
        final && alive && 'is-final',
      )}
    >
      <Ticks />
      <div className={cx('flex min-w-0 items-center gap-3', 'lg:col-span-full')}>
        <PlayoffMark size={32} crown={final && alive} />
        <div className="min-w-0 flex-1 leading-tight">
          <h2 className="truncate text-15 font-medium">{heading}</h2>
          <p className="num mt-0.5 truncate font-mono text-10.5 text-ff-text2">
            {sub ? `${sub} · ` : ''}wk {(inBowl ? game!.weeks : round?.weeks)?.join('–')}
            {live ? ' · live' : ''}
          </p>
        </div>
        {title != null ? (
          <div className="text-end leading-none">
            <div className="num text-22 font-medium tracking-[-0.02em] text-ff-text">{odds(title)}</div>
            <div className="mt-1 text-11 text-ff-text2">title</div>
          </div>
        ) : last != null ? (
          <div className="text-end leading-none">
            <div className={cx('num text-22 font-medium tracking-[-0.02em]', last >= 0.35 ? 'text-ff-neg' : 'text-ff-text')}>{odds(last)}</div>
            <div className="mt-1 text-11 text-ff-text2">last place</div>
          </div>
        ) : null}
      </div>
      <div className="min-w-0 xl:col-start-1">
        {game && (game.a.team != null || game.b.team != null) ? (
          <YourGame p={p} g={game} bowl={inBowl} />
        ) : feeder ? (
          <div className="grid gap-1.5">
            <p className="text-12.5 text-ff-text2">
              Next: {w.rounds[p.round + 1]?.name.toLowerCase()}, wk {w.rounds[p.round + 1]?.weeks.join('–')}, against the winner of
            </p>
            <GameCard g={feeder} b={w} p={p} keys={0} />
          </div>
        ) : where ? (
          <p className="text-13 text-ff-text2">{where}</p>
        ) : null}
      </div>
      {keys && (
        <div className={cx('grid min-w-0 content-start gap-1.5 border-ff-line/70 max-xl:border-t max-xl:pt-2.5', right ? 'lg:col-start-1 xl:col-start-2 xl:row-start-2 xl:border-s xl:ps-6' : 'xl:col-start-2 xl:row-start-2 xl:border-s xl:ps-6')}>
          <div className="grid grid-cols-2 gap-x-4 font-mono text-10 uppercase tracking-[0.06em] text-ff-muted">
            <span>{bye ? `Your best, wk ${week ?? ''}` : 'Yours'}</span>
            {theirKeys.length > 0 && <span className="text-end">Theirs</span>}
          </div>
          <div className="grid grid-cols-2 gap-x-4 max-sm:[&_li:nth-child(3)]:hidden">
            <KeyPlayers players={bye ? mineKeys.slice(0, 3) : mineKeys} />
            {bye ? <KeyPlayers players={mineKeys.slice(3)} /> : theirKeys.length > 0 && <KeyPlayers players={theirKeys} right />}
          </div>
        </div>
      )}
      {right && (
        <div className="min-w-0 border-ff-line/70 max-lg:border-t max-lg:pt-2.5 lg:col-start-2 lg:row-span-2 lg:row-start-2 lg:border-s lg:ps-6 xl:col-start-3 xl:row-span-1">
          {right}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ff-line/70 pt-2 lg:col-span-full">
        {onNow && (
          <Button size="sm" variant="outline" onClick={() => openMatchup(p.clock.week, me!, opp!)}>
            Matchup
          </Button>
        )}
        {(onNow || bye) && (
          <Button size="sm" variant="ghost" onClick={() => go('me', 'lineup')} className="text-ff-text2! hover:text-ff-text!">
            Lineup
          </Button>
        )}
        {onBracket && (
          <Button size="sm" variant="ghost" onClick={onBracket} className="text-ff-text2! hover:text-ff-text!">
            Bracket
            <ChevronIcon dir="right" size={10} />
          </Button>
        )}
      </div>
    </section>
  )
}

/** A short ranked list of odds: the title favourites, or the bowl's race (for last place, or for the win). */
const MiniOdds = ({ label, rows, me }: { label: string; rows: { t: number; p: number }[]; me: number | null }) => {
  const { analysis } = useFantasy('analysis')
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <span className="font-mono text-10 uppercase tracking-[0.06em] text-ff-muted">{label}</span>
      <ol className="grid gap-1">
        {rows.map(({ t, p }) => (
          <li key={t} className="flex min-w-0 items-center gap-2 text-12">
            <Avatar src={analysis.teamById[t]?.avatar ?? null} name={analysis.teamById[t]?.name ?? '?'} size={16} />
            <span className={cx('min-w-0 flex-1 truncate', t === me ? 'text-ff-accent' : 'text-ff-text2')}>{t === me ? 'You' : analysis.teamById[t]?.name}</span>
            <span className="num text-ff-text">{odds(p)}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** The champion, crowned: their final, and where you finished. */
export const ChampionBanner = ({ p, onBracket }: { p: Playoffs; onBracket?: () => void }) => {
  const { analysis, data } = useFantasy('analysis', 'data')
  const w = p.winners
  if (!w || w.champion == null) return null
  const champ = analysis.teamById[w.champion]
  const final = w.rounds[w.rounds.length - 1].games.find((g) => g.place === 1)
  const won = final?.winner === final?.a.team ? final?.pa : final?.pb
  const lost = final?.winner === final?.a.team ? final?.pb : final?.pa
  const mine = analysis.myRosterId === w.champion
  // Each game the champion won on the way, the final last (the banner's line under the name says the final in full).
  const road = w.rounds
    .map((r) => {
      const g = r.games.find((x) => onPath(x) && x.winner === w.champion)
      if (!g) return null
      const a = g.winner === g.a.team
      return { round: r.index, name: r.name, opp: a ? g.b.team : g.a.team, score: `${fmt(a ? g.pa : g.pb)}–${fmt(a ? g.pb : g.pa)}` }
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .slice(0, -1)
  const finish = analysis.myRosterId != null ? finishOf(p, analysis.myRosterId) : null
  return (
    <section aria-label="Champion" className="ff-po is-crowned relative flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-4 sm:px-5">
      <Ticks />
      <PlayoffMark size={48} crown />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="font-mono text-10.5 uppercase tracking-widest text-ff-text2">{data.league.season} champion</p>
        <h2 className="mt-1 flex min-w-0 items-center gap-2 text-19 font-medium tracking-[-0.01em]">
          <Avatar src={champ?.avatar ?? null} name={champ?.name ?? '?'} size={26} />
          {/* The one name this banner is for: it wraps rather than being cut. */}
          <span className="min-w-0 text-balance wrap-anywhere">{mine ? 'You won the title' : champ?.name}</span>
        </h2>
        {final && won != null && lost != null && (
          <p className="mt-1 text-12.5 text-ff-text2">
            <span className="num text-ff-text">{fmt(won)}</span>–<span className="num">{fmt(lost)}</span> over {final.loser === analysis.myRosterId ? 'you' : (analysis.teamById[final.loser ?? -1]?.name ?? '?')}
            {!mine && finish ? <span className="text-ff-muted"> · you finished {finish}</span> : null}
          </p>
        )}
        {road.length > 1 && (
          <ol aria-label="The champion’s road" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-10.5 text-ff-text2">
            {road.map((x) => (
              <li key={x.round} className="whitespace-nowrap">
                <span className="uppercase tracking-[0.06em] text-ff-muted">{shortRound(x.name)}</span> {x.score} <span className="font-sans text-11.5">{x.opp === analysis.myRosterId ? 'you' : (analysis.teamById[x.opp ?? -1]?.name ?? '?')}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {onBracket && (
        // On a phone, a row of its own at the right, so the name has the width.
        <div className="flex justify-end self-end max-sm:-mt-2 max-sm:basis-full">
          <Button size="sm" variant="ghost" onClick={onBracket} className="text-ff-text2! hover:text-ff-text!">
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
  const { analysis } = useFantasy('analysis')
  const r = lastDoneRound(b)
  if (r < 0 || b.champion != null) return null
  const rd = b.rounds[r]
  const main = rd.games.filter((g) => g.place == null || g.place === 1)
  const upsets = main.filter(isUpset).length
  const me = analysis.myRosterId
  const my = main.find((g) => g.a.team === me || g.b.team === me)
  return (
    <button type="button" onClick={() => onOpen(r)} className="ff-po group relative flex w-full items-center gap-3 px-3 py-2.5 text-start sm:px-4">
      <span className="min-w-0 flex-1 truncate text-13">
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
  const { go, openRecap } = useFantasy('go', 'openRecap')
  const bracket = () => go('playoffs', 'bracket')
  if (p.phase === 'preview') return <PreviewCard p={p} />
  if (p.phase === 'done') return <ChampionBanner p={p} onBracket={bracket} />
  if (p.phase !== 'playoffs' || !p.winners) return null
  return (
    <div className="grid gap-(--ff-gl)">
      <PlayoffHome p={p} onBracket={bracket} />
      {openRecap && <RecapLine b={p.winners} onOpen={openRecap} />}
    </div>
  )
}
