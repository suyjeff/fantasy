// The playoffs' detail pieces, shared by the Dashboard head and the Playoffs page.

import { useCallback } from 'react'
import { bowlName, type BGame, type Bracket } from '@/engine/bracket'
import { lastName } from '@/shared/lib/names'
import { shortRound } from '@/engine/playoffMode'
import { useFantasy } from '@/shared/store/fantasy'
import { useMatchups } from '@/shared/ui/matchup'
import { Crown } from '@/shared/ui/RevealBanner'
import { Avatar, Panel, PosTag, Pts, RowCover, WinBar, cx, fmt, odds } from '@/shared/ds'
import type { Playoffs } from '@/engine/playoffsNow'
import { type KeyPlayer, keyPlayers, roadOf, sideName, titleRows, trailNow, gameFacts, roundGames, bowlRace, finalPlaces } from '@/engine/playoffRoad'

// ---------- Key players ----------

type KeyOf = (team: number | null, week: number | null, n: number) => KeyPlayer[]

/**
 * A team's players who decide its week, most first: on this week's slate, the starters whose games swing the result
 * most; for a later week, its best lineup's top projections. One reader of the slate for a whole list of games.
 */
export const useKeyOf = (): KeyOf => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const { slate, week: slateWeek } = useMatchups()
  return useCallback<KeyOf>((team, week, n) => keyPlayers(data, analysis, slateWeek === week ? slate : null, team, week, n), [slate, slateWeek, data, analysis])
}

/** A column of key players: position, surname, points; each opens his sheet. */
export const KeyPlayers = ({ players, right, className }: { players: KeyPlayer[]; right?: boolean; className?: string }) => {
  const { data, openPlayer } = useFantasy('data', 'openPlayer')
  if (!players.length) return null
  return (
    <ul className={cx('relative grid min-w-0 gap-1', className)}>
      {players.map((p) => (
        <li key={p.id}>
          <button type="button" onClick={() => openPlayer(p.id)} className={cx('flex h-6 w-full min-w-0 items-center gap-1.5 text-12 hover:text-ff-text', right ? 'flex-row-reverse text-end' : 'text-start')}>
            <PosTag pos={p.pos} className="h-4! w-[26px]! text-9!" />
            <span className="min-w-0 flex-1 truncate text-ff-text2">{lastName(data.players[p.id]?.name ?? p.id)}</span>
            <Pts value={p.pts} kind={p.kind} quiet className="shrink-0 text-11.5" />
          </button>
        </li>
      ))}
    </ul>
  )
}

// ---------- Your road ----------

/** Your road as a short ladder: each round ahead with your odds to reach it and your likeliest opponent there. */
export const Road = ({ p, me }: { p: Playoffs; me: number }) => {
  const { analysis } = useFantasy('analysis')
  const legs = roadOf(p, me)
  if (!legs.length) return null
  return (
    <ol aria-label="Your road to the title" className="grid min-w-0 content-start gap-1.5">
      {legs.map((l) => (
        <li key={l.round} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 text-12">
          <span className="min-w-0 truncate">
            <span className="font-mono text-10 uppercase tracking-[0.06em] text-ff-text2">{shortRound(l.name)}</span>
            {l.opp != null && (
              <span className="text-ff-muted">
                {' '}
                · {l.share === 1 ? 'vs' : 'likely'} <span className="text-ff-text2">{sideName(analysis, l.opp)}</span>
              </span>
            )}
          </span>
          <span className="num text-ff-text">{odds(l.reach, l.mine ? 'in' : null)}</span>
        </li>
      ))}
    </ol>
  )
}

// ---------- Title odds ----------

/** Every team by its title odds, each with how far they moved since the round before. */
export const TitleOdds = ({ p }: { p: Playoffs }) => {
  const { analysis, openTeam } = useFantasy('analysis', 'openTeam')
  const w = p.winners
  if (!w) return null
  const me = analysis.myRosterId
  const rows = titleRows(p)
  const max = Math.max(0.01, ...rows.map((r) => r.now))
  return (
    <ul className="rule-y rule-ff-line/60">
      {rows.map(({ t, now, was }) => {
        const out = now === 0
        const d = was != null ? now - was : null
        return (
          <li key={t}>
            <button type="button" onClick={() => openTeam(t)} className={cx('grid h-9 w-full grid-cols-[1.25rem_minmax(0,1fr)_minmax(40px,22%)_3rem_2.75rem] items-center gap-2 px-3 text-start text-12.5 hover:bg-ff-raised/60', out && 'text-ff-muted')}>
              <span className="num text-end text-10 text-ff-muted">{w.seeds[t]}</span>
              <span className={cx('flex min-w-0 items-center gap-1.5', out && 'opacity-60')}>
                <Avatar src={analysis.teamById[t]?.avatar ?? null} name={sideName(analysis, t)} size={18} />
                <span className={cx('truncate', t === me ? 'text-ff-accent' : out ? '' : 'text-ff-text')}>{sideName(analysis, t)}</span>
              </span>
              <span aria-hidden className="h-1.5 bg-ff-line/50">
                <span className={cx('block h-full', t === me ? 'bg-ff-accent' : 'bg-ff-text2')} style={{ width: `${(now / max) * 100}%` }} />
              </span>
              <span className={cx('num text-end', out ? '' : 'font-medium text-ff-text')}>{odds(now, w.champion != null || out ? (now ? 'in' : 'out') : null)}</span>
              <span className={cx('num text-end text-11', d == null || Math.abs(d) < 0.005 ? 'text-ff-muted' : d > 0 ? 'text-ff-pos' : 'text-ff-neg')}>
                {d == null ? '' : Math.abs(d) < 0.005 ? '–' : `${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}`}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Title odds at the start of each round, a line a team: yours in the accent, the leader in ink. */
export const TitleTrail = ({ p }: { p: Playoffs }) => {
  const { analysis } = useFantasy('analysis')
  const w = p.winners
  const trail = trailNow(p)
  if (!w || trail.length < 2) return null
  const me = analysis.myRosterId
  const teams = Object.keys(w.seeds).map(Number)
  const last = trail[trail.length - 1]
  const lead = [...teams].sort((a, b) => (last.title[b] ?? 0) - (last.title[a] ?? 0))[0]
  const W = 100
  const H = 40
  // Scaled to the highest odds on it, rounded up to a quarter, so the lines use the height.
  const top = Math.min(1, Math.ceil(Math.max(0.25, ...trail.flatMap((pt) => Object.values(pt.title))) * 4) / 4)
  const x = (i: number) => (i / (trail.length - 1)) * W
  const y = (v: number) => H - (v / top) * H
  const order = [...teams].sort((a, b) => Number(a === me || a === lead) - Number(b === me || b === lead))
  return (
    <figure className="min-w-0 px-3 pb-3 pt-2">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-36 w-full overflow-visible" aria-hidden>
          {[0.25, 0.5, 0.75].map((f) => top * f).map((g) => (
            <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} stroke="rgb(var(--ff-line))" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="2 3" />
          ))}
          {order.map((t) => {
            const pts = trail.map((pt, i) => `${x(i)},${y(pt.title[t] ?? 0)}`).join(' ')
            const hi = t === me || t === lead
            return (
              <polyline
                key={t}
                points={pts}
                fill="none"
                stroke={t === me ? 'rgb(var(--ff-accent))' : t === lead ? 'rgb(var(--ff-text))' : 'rgb(var(--ff-text2) / 0.35)'}
                strokeWidth={hi ? 2 : 1}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            )
          })}
        </svg>
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-9.5 uppercase tracking-[0.06em] text-ff-muted">
        {trail.map((pt) => (
          <span key={pt.round}>{shortRound(pt.label)}</span>
        ))}
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-11.5 text-ff-text2">
        {[lead, ...(me != null && me !== lead && w.seeds[me] != null ? [me] : [])].map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cx('h-0.5 w-3', t === me ? 'bg-ff-accent' : 'bg-ff-text')} />
            {t === me ? 'You' : sideName(analysis, t)}
            <span className="num text-ff-muted">{trail.map((pt) => odds(pt.title[t] ?? 0, pt.title[t] === 1 ? 'in' : pt.title[t] === 0 ? 'out' : null)).join(' → ')}</span>
          </span>
        ))}
      </figcaption>
    </figure>
  )
}

// ---------- This round ----------

/** A side of a game card: seed, team, points (projected, live or final), odds to go on, the key players beneath. */
const GameSide = ({ t, seed, pts, kind, p, won, keys }: { t: number | null; seed: number | null; pts: number | null; kind: 'proj' | 'live' | 'final'; p: number | null; won: boolean | null; keys: KeyPlayer[] }) => {
  const { analysis } = useFantasy('analysis')
  const me = analysis.myRosterId
  return (
    <div className="min-w-0">
      <div className={cx('flex h-8 min-w-0 items-center gap-2', won === false && 'text-ff-muted')}>
        <span className="num w-4 shrink-0 text-end text-10 text-ff-muted">{seed ?? ''}</span>
        <span className={cx(won === false && 'opacity-55')}>
          <Avatar src={t != null ? (analysis.teamById[t]?.avatar ?? null) : null} name={sideName(analysis, t)} size={20} />
        </span>
        <span className={cx('min-w-0 flex-1 truncate text-13', t === me ? 'text-ff-accent' : won === false ? '' : 'text-ff-text', won && 'font-medium')}>{sideName(analysis, t)}</span>
        {p != null && <span className="num shrink-0 text-11 text-ff-text2">{odds(p)}</span>}
        <span className="w-12 shrink-0 text-end text-14">{pts != null ? <Pts value={pts} kind={kind} quiet className={cx(won && 'font-medium')} /> : <span className="text-ff-muted">–</span>}</span>
      </div>
      {keys.length > 0 && <KeyPlayers players={keys} className="ps-6 pe-0" />}
    </div>
  )
}

/** One of this round's games as a card: both sides, the odds bar, an upset flag, the key players; opens its sheet. */
export const GameCard = ({ g, b, p, onOpen, keyOf, keys = 2 }: { g: BGame; b: Bracket; p: Playoffs; onOpen?: (g: BGame) => void; /** Each side's key players (useKeyOf), when the card shows them. */ keyOf?: KeyOf; keys?: number }) => {
  const { analysis } = useFantasy('analysis')
  const { week, kind, ptsA, ptsB, pA, watch, upset, label } = gameFacts(g, b, p, analysis)
  const ka = keyOf ? keyOf(g.a.team, week, keys) : []
  const kb = keyOf ? keyOf(g.b.team, week, keys) : []
  const mine = g.a.team === analysis.myRosterId || g.b.team === analysis.myRosterId
  const body = (
    <>
      <div className="flex h-6 items-center justify-between gap-2 border-b border-ff-line/60 px-3 font-mono text-9.5 uppercase tracking-[0.06em] text-ff-muted">
        <span className="truncate">{label}</span>
        <span className="flex shrink-0 items-center gap-2">
          {watch && <span className="text-ff-warn">Upset watch</span>}
          {upset && <span className="text-ff-warn">Upset</span>}
          {g.state === 'final' && g.pa != null && g.pb != null && <span>by {fmt(Math.abs(g.pa - g.pb))}</span>}
          {g.weeks.length > 0 && <span className="num normal-case">wk {g.weeks.join('–')}</span>}
        </span>
      </div>
      <div className="grid gap-1.5 px-3 py-2">
        <GameSide t={g.a.team} seed={g.a.seed} pts={ptsA} kind={kind} p={pA} won={g.state === 'final' ? g.winner === g.a.team : null} keys={ka} />
        {pA != null && <WinBar p={pA} height="h-[3px]" />}
        <GameSide t={g.b.team} seed={g.b.seed} pts={ptsB} kind={kind} p={pA == null ? null : 1 - pA} won={g.state === 'final' ? g.winner === g.b.team : null} keys={kb} />
      </div>
    </>
  )
  // The whole card opens the game; the key players above it open their own sheets (RowCover).
  return (
    <div className={cx('ff-po-card relative min-w-0 border bg-ff-panel text-start', mine ? 'border-ff-accent/50' : 'border-ff-line', g.state === 'live' && 'ff-bk-game is-live', onOpen && 'transition-colors hover:border-ff-line2')}>
      {onOpen && <RowCover label={`Open ${sideName(analysis, g.a.team)} vs ${sideName(analysis, g.b.team)}`} onClick={() => onOpen(g)} />}
      {body}
    </div>
  )
}

/** The round being played: its title games first, then the placement games, a card each. */
export const RoundGames = ({ p, onOpen }: { p: Playoffs; onOpen?: (side: 'winners' | 'losers', g: BGame) => void }) => {
  const keyOf = useKeyOf()
  const w = p.winners
  if (!w) return null
  const rd = w.rounds[p.round]
  if (!rd) return null
  const games = roundGames(rd)
  const byes = p.round === 0 ? w.byes : []
  return (
    <div className="grid gap-(--ff-gl)">
      <div className="ff-grid-gap grid grid-cols-1 md:grid-cols-2">
        {games.map((g) => (
          <GameCard key={g.id} g={g} b={w} p={p} keyOf={keyOf} onOpen={onOpen ? (x) => onOpen('winners', x) : undefined} />
        ))}
      </div>
      {byes.length > 0 && <ByeLine p={p} teams={byes} />}
    </div>
  )
}

/** The teams resting this round, and whom each likely meets next. */
const ByeLine = ({ p, teams }: { p: Playoffs; teams: number[] }) => {
  const { analysis } = useFantasy('analysis')
  return (
    <ul className="grid gap-px border border-ff-line bg-ff-line">
      {teams.map((t) => {
        const leg = roadOf(p, t)[0]
        return (
          <li key={t} className="flex min-w-0 items-center gap-2 bg-ff-panel px-3 py-2 text-12.5">
            <span className="num w-4 shrink-0 text-end text-10 text-ff-muted">{p.winners?.seeds[t]}</span>
            <Avatar src={analysis.teamById[t]?.avatar ?? null} name={sideName(analysis, t)} size={18} />
            <span className={cx('min-w-0 truncate', t === analysis.myRosterId ? 'text-ff-accent' : 'text-ff-text')}>{sideName(analysis, t)}</span>
            <span className="ff-po-nav shrink-0 font-mono text-10 uppercase tracking-[0.06em]">Bye</span>
            <span className="ms-auto min-w-0 truncate text-end text-11.5 text-ff-muted">
              {leg?.opp != null ? (
                <>
                  likely <span className="text-ff-text2">{sideName(analysis, leg.opp)}</span> <span className="num">{leg.share != null ? odds(leg.share) : ''}</span>
                </>
              ) : null}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// ---------- The toilet bowl ----------

/** Everyone in the bowl by their odds of finishing last (a toilet bowl) or of winning it (a consolation), and its games. */
export const BowlStakes = ({ p, onOpen }: { p: Playoffs; onOpen?: (g: BGame) => void }) => {
  const { analysis, openTeam } = useFantasy('analysis', 'openTeam')
  const b = p.losers
  if (!b) return null
  const me = analysis.myRosterId
  const done = b.champion != null
  const { games, rows } = bowlRace(p, b)
  return (
    <Panel title={bowlName(b)} pad={false} actions={<span>{b.toilet ? 'odds of last place' : 'odds to win it'}</span>}>
      <ul className="rule-y rule-ff-line/60">
        {rows.map(({ t, p: v }) => (
          <li key={t}>
            <button type="button" onClick={() => openTeam(t)} className="grid h-8 w-full grid-cols-[1.25rem_minmax(0,1fr)_3rem] items-center gap-2 px-3 text-start text-12.5 hover:bg-ff-raised/60">
              <span className="num text-end text-10 text-ff-muted">{b.seeds[t]}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <Avatar src={analysis.teamById[t]?.avatar ?? null} name={sideName(analysis, t)} size={18} />
                <span className={cx('truncate', t === me ? 'text-ff-accent' : v === 0 ? 'text-ff-muted' : 'text-ff-text')}>{sideName(analysis, t)}</span>
              </span>
              {/* Last place is bad news, in red; winning a consolation is not. */}
              <span className={cx('num text-end', b.toilet && v >= 0.35 ? 'font-medium text-ff-neg' : v === 0 ? 'text-ff-muted' : 'text-ff-text')}>{done ? (v ? (b.toilet ? 'Last' : 'Won') : '') : odds(v, v === 0 ? 'out' : null)}</span>
            </button>
          </li>
        ))}
      </ul>
      {games.length > 0 && (
        <div className="grid gap-2 border-t border-ff-line p-3">
          {games.map((g) => (
            <GameCard key={g.id} g={g} b={b} p={p} onOpen={onOpen} keys={0} />
          ))}
        </div>
      )}
    </Panel>
  )
}

// ---------- Once it is over ----------

/** Where everyone finished: the title bracket's places, then the bowl's, by place. */
export const FinalStandings = ({ p }: { p: Playoffs }) => {
  const { analysis, openTeam } = useFantasy('analysis', 'openTeam')
  const w = p.winners
  if (!w || w.champion == null) return null
  const me = analysis.myRosterId
  const rows = finalPlaces(p)
  return (
    <Panel title="Final standings" pad={false} actions={<span>seed</span>}>
      <ol className="rule-y rule-ff-line/60">
        {rows.map(({ t, f }) => (
          <li key={t}>
            <button type="button" onClick={() => openTeam(t)} className="grid h-8 w-full grid-cols-[2.25rem_minmax(0,1fr)_2rem] items-center gap-2 px-3 text-start text-12.5 hover:bg-ff-raised/60">
              <span className="num inline-flex items-center gap-1 text-ff-text2">{t === w.champion ? <Crown size={13} /> : (f ?? '–')}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <Avatar src={analysis.teamById[t]?.avatar ?? null} name={sideName(analysis, t)} size={18} />
                <span className={cx('truncate', t === me ? 'text-ff-accent' : 'text-ff-text', t === w.champion && 'font-medium')}>{sideName(analysis, t)}</span>
              </span>
              <span className="num text-end text-11 text-ff-muted">{p.order.indexOf(t) + 1}</span>
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
