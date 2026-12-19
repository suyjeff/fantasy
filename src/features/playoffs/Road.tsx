// The playoffs' detail pieces, shared by the Dashboard head and the Playoffs page: each side's key players, your road
// to the title round by round, the title odds and how they moved, this round's games, the toilet bowl's stakes and the
// final standings.

import React, { useCallback } from 'react'
import { bowlName, onPath, type BGame, type Bracket } from '@/engine/bracket'
import { optimalLineup } from '@/engine/lineup'
import { lastName } from '@/shared/lib/names'
import { finishOf, shortRound } from '@/engine/playoffMode'
import { useFantasy } from '@/shared/store/fantasy'
import { useMatchups } from '@/shared/ui/matchup'
import { Crown } from '@/shared/ui/RevealBanner'
import { Avatar, Panel, PosTag, Pts, RowCover, WinBar, cx, fmt, odds } from '@/shared/ds'
import type { Playoffs } from '@/shared/hooks/usePlayoffs'
import { placeName } from '@/shared/ui/playoffs/BracketBoard'

const nameOf = (analysis: ReturnType<typeof useFantasy>['analysis'], t: number | null | undefined) => (t != null ? (analysis.teamById[t]?.name ?? '?') : 'To be decided')

// ---------- Key players ----------

export type KeyPlayer = { id: string; pos: string; pts: number; kind: 'proj' | 'live' | 'final' }

export type KeyOf = (team: number | null, week: number | null, n: number) => KeyPlayer[]

/**
 * A team's players who decide its week, most first: on this week's slate, the starters whose games swing the result
 * most; for a later week, its best lineup's top projections. One reader of the slate for a whole list of games.
 */
export const useKeyOf = (): KeyOf => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const { slate, week: slateWeek } = useMatchups()
  return useCallback<KeyOf>(
    (team, week, n) => {
      if (team == null || week == null || n <= 0) return []
      const side = slateWeek === week ? slate.matchups.flatMap((m) => [m.a, m.b]).find((s) => s.rosterId === team) : null
      if (side) {
        return side.starters
          .map((id) => slate.byId[id])
          .filter((p): p is NonNullable<typeof p> => !!p)
          .sort((a, b) => b.swing - a.swing || b.proj - a.proj)
          .slice(0, n)
          .map((p) => ({ id: p.id, pos: p.pos, pts: p.actual ?? p.live ?? p.expect, kind: p.actual != null ? ('final' as const) : p.live != null ? ('live' as const) : ('proj' as const) }))
      }
      const proj = data.projectionsByWeek[week] ?? data.horizon.find((h) => h.week === week)?.pts ?? {}
      const t = analysis.teamById[team]
      if (!t) return []
      const lu = optimalLineup(
        analysis.slots,
        t.players.map((id) => ({ id, fpos: data.players[id]?.fpos ?? [], pts: proj[id] ?? 0 })),
      )
      return lu.assignments
        .filter((a): a is NonNullable<typeof a> => !!a)
        .sort((a, b) => b.pts - a.pts)
        .slice(0, n)
        .map((a) => ({ id: a.id, pos: data.players[a.id]?.pos ?? '', pts: a.pts, kind: 'proj' as const }))
    },
    [slate, slateWeek, data, analysis],
  )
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

export type Leg = { round: number; name: string; weeks: number[]; reach: number; opp: number | null; share: number | null; mine: boolean }

/** The rounds still ahead of you: the odds you get there, and whom you would likely meet. */
export const roadOf = (p: Playoffs, me: number): Leg[] => {
  const w = p.winners
  const o = p.odds
  if (!w || !o) return []
  const all = w.rounds.flatMap((r) => r.games).filter(onPath)
  const byId = new Map(all.map((g) => [g.id, g]))
  // Every team that could come out of a game: its sides, or the games that feed them.
  const under = (id: number): number[] => {
    const g = byId.get(id)
    if (!g) return []
    return [g.a, g.b].flatMap((s) => (s.team != null ? [s.team] : s.from && s.from.take === 'w' ? under(s.from.game) : []))
  }
  // Your game in each round: the one you are in, else the one your last game feeds.
  let cur = all.find((g) => g.round === p.round && (g.a.team === me || g.b.team === me)) ?? all.find((g) => g.round === p.round + 1 && (g.a.team === me || g.b.team === me))
  const out: Leg[] = []
  for (const r of w.rounds.filter((x) => x.index > p.round)) {
    const g = cur?.round === r.index ? cur : r.games.find((x) => onPath(x) && [x.a, x.b].some((s) => (s.team === me) || (cur && s.from?.game === cur.id && s.from.take === 'w')))
    if (!g) break
    const mineA = g.a.team === me || (cur != null && g.a.from?.game === cur.id)
    const other = mineA ? g.b : g.a
    // The other side: a team already there, or the likeliest of the teams who could come out of its game.
    const pool = other.team != null ? [other.team] : other.from ? under(other.from.game) : []
    const best = [...pool].sort((x, y) => (o.reach[y]?.[r.index] ?? 0) - (o.reach[x]?.[r.index] ?? 0))[0] ?? null
    out.push({
      round: r.index,
      name: r.name,
      weeks: r.weeks,
      reach: o.reach[me]?.[r.index] ?? 0,
      opp: best,
      share: other.team != null ? 1 : best != null ? (o.reach[best]?.[r.index] ?? null) : null,
      mine: g.a.team === me || g.b.team === me,
    })
    cur = g
  }
  return out
}

/** Your road as a short ladder: each round ahead with your odds to reach it and your likeliest opponent there. */
export const Road = ({ p, me, className }: { p: Playoffs; me: number; className?: string }) => {
  const { analysis } = useFantasy('analysis')
  const legs = roadOf(p, me)
  if (!legs.length) return null
  return (
    <ol aria-label="Your road to the title" className={cx('grid min-w-0 content-start gap-1.5', className)}>
      {legs.map((l) => (
        <li key={l.round} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 text-12">
          <span className="min-w-0 truncate">
            <span className="font-mono text-10 uppercase tracking-[0.06em] text-ff-text2">{shortRound(l.name)}</span>
            {l.opp != null && (
              <span className="text-ff-muted">
                {' '}
                · {l.share === 1 ? 'vs' : 'likely'} <span className="text-ff-text2">{nameOf(analysis, l.opp)}</span>
              </span>
            )}
          </span>
          <span className="num text-ff-text">{odds(l.reach, l.mine ? 'in' : null)}</span>
        </li>
      ))}
      <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-ff-line/70 pt-1.5 text-12">
        <span className="font-mono text-10 uppercase tracking-[0.06em] text-ff-text2">Title</span>
        <span className="num font-medium text-ff-text">{odds(p.title(me))}</span>
      </li>
    </ol>
  )
}

// ---------- Title odds ----------

/**
 * Every team still alive by its title odds, each with how far its odds moved since the round before (once one has
 * been played); then the teams that are out, greyed.
 */
export const TitleOdds = ({ p, limit }: { p: Playoffs; limit?: number }) => {
  const { analysis, openTeam } = useFantasy('analysis', 'openTeam')
  const w = p.winners
  const trail = p.trail()
  if (!w) return null
  const prev = trail.length >= 2 && w.champion == null ? trail[trail.length - 2] : null
  const me = analysis.myRosterId
  const rows = Object.keys(w.seeds)
    .map(Number)
    .map((t) => ({ t, now: w.champion != null ? (w.champion === t ? 1 : 0) : (p.title(t) ?? 0), was: prev?.title[t] ?? null }))
    .sort((a, b) => b.now - a.now || w.seeds[a.t] - w.seeds[b.t])
    .slice(0, limit)
  const max = Math.max(0.01, ...rows.map((r) => r.now))
  return (
    <ul className="divide-y divide-ff-line/60">
      {rows.map(({ t, now, was }) => {
        const out = now === 0
        const d = was != null ? now - was : null
        return (
          <li key={t}>
            <button type="button" onClick={() => openTeam(t)} className={cx('grid h-9 w-full grid-cols-[1.25rem_minmax(0,1fr)_minmax(40px,22%)_3rem_2.75rem] items-center gap-2 px-3 text-start text-12.5 hover:bg-ff-raised/60', out && 'text-ff-muted')}>
              <span className="num text-end text-10 text-ff-muted">{w.seeds[t]}</span>
              <span className={cx('flex min-w-0 items-center gap-1.5', out && 'opacity-60')}>
                <Avatar src={analysis.teamById[t]?.avatar ?? null} name={nameOf(analysis, t)} size={18} />
                <span className={cx('truncate', t === me ? 'text-ff-accent' : out ? '' : 'text-ff-text')}>{nameOf(analysis, t)}</span>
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

/**
 * Title odds round by round, a line a team: a step at the start of each round, ending at the champion. Yours in the
 * accent, the leader in ink, the rest in hairline grey; each line's end labelled with its odds now.
 */
export const TitleTrail = ({ p }: { p: Playoffs }) => {
  const { analysis } = useFantasy('analysis')
  const w = p.winners
  // The round being played as the rest of the page has it (live, lineups as set), not the trail's own read of it.
  const raw = p.trail()
  const trail = w && w.champion == null && raw.length ? [...raw.slice(0, -1), { ...raw[raw.length - 1], title: Object.fromEntries(Object.keys(w.seeds).map((t) => [t, p.title(Number(t)) ?? 0])) }] : raw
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
            {t === me ? 'You' : nameOf(analysis, t)}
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
          <Avatar src={t != null ? (analysis.teamById[t]?.avatar ?? null) : null} name={nameOf(analysis, t)} size={20} />
        </span>
        <span className={cx('min-w-0 flex-1 truncate text-13', t === me ? 'text-ff-accent' : won === false ? '' : 'text-ff-text', won && 'font-medium')}>{nameOf(analysis, t)}</span>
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
  const o = (b.kind === 'winners' ? p.odds : p.bowl)?.games[g.id]
  const week = g.weeks.find((w) => w >= p.clock.week) ?? g.weeks[g.weeks.length - 1] ?? null
  const ka = keyOf ? keyOf(g.a.team, week, keys) : []
  const kb = keyOf ? keyOf(g.b.team, week, keys) : []
  const kind = g.state === 'final' ? 'final' : g.state === 'live' ? 'live' : 'proj'
  const ptsA = g.state === 'upcoming' || g.state === 'pending' ? (o?.muA ?? null) : g.pa
  const ptsB = g.state === 'upcoming' || g.state === 'pending' ? (o?.muB ?? null) : g.pb
  // In a toilet bowl the side that goes on is the one that loses: the card shows each side's odds to win the game.
  const pOn = g.state !== 'final' ? (o?.pA ?? null) : null
  const pA = pOn != null && b.toilet ? 1 - pOn : pOn
  // The lower seed with a real chance: two or more seeds down and at 40% or better (in the bowl, nothing is an upset).
  const under = g.a.seed != null && g.b.seed != null ? (g.a.seed > g.b.seed ? 'a' : 'b') : null
  const pUnder = pA == null || !under ? null : under === 'a' ? pA : 1 - pA
  const watch = b.kind === 'winners' && onPath(g) && pUnder != null && pUnder >= 0.4 && Math.abs((g.a.seed ?? 0) - (g.b.seed ?? 0)) >= 2
  const upset = g.state === 'final' && g.winner != null && b.kind === 'winners' && onPath(g) && (g.winner === g.a.team ? (g.a.seed ?? 0) > (g.b.seed ?? 0) + 1 : (g.b.seed ?? 0) > (g.a.seed ?? 0) + 1)
  // What the game leads to: the place it decides, the bowl's round, or whom its winner meets next.
  const next = b.rounds[g.round + 1]?.games.find((x) => onPath(x) && [x.a, x.b].some((s) => s.from?.game === g.id && s.from.take === 'w'))
  const meets = next ? [next.a, next.b].find((s) => !(s.from?.game === g.id))?.team : null
  const label =
    g.place != null && g.place !== 1
      ? placeName(b, g.place)
      : b.kind === 'losers'
        ? `${bowlName(b)} · ${b.rounds[g.round].name}${b.toilet ? ' · loser goes on' : ''}`
        : meets != null
          ? `Winner meets ${nameOf(analysis, meets)}`
          : g.place === 1 || g.round === b.rounds.length - 1
            ? 'Title game'
            : next?.place === 1
              ? 'Winner to the final'
              : b.rounds[g.round].name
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
      {onOpen && <RowCover label={`Open ${nameOf(analysis, g.a.team)} vs ${nameOf(analysis, g.b.team)}`} onClick={() => onOpen(g)} />}
      {body}
    </div>
  )
}

/** The round being played: its title games first, then the placement games, a card each. */
export const RoundGames = ({ p, onOpen }: { p: Playoffs; onOpen?: (side: 'winners' | 'losers', g: BGame) => void }) => {
  const w = p.winners
  if (!w) return null
  const rd = w.rounds[p.round]
  if (!rd) return null
  const games = [...rd.games].sort((a, b) => (a.place ?? 0) - (b.place ?? 0)).filter((g) => g.a.team != null || g.b.team != null)
  const byes = p.round === 0 ? w.byes : []
  const keyOf = useKeyOf()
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
            <Avatar src={analysis.teamById[t]?.avatar ?? null} name={nameOf(analysis, t)} size={18} />
            <span className={cx('min-w-0 truncate', t === analysis.myRosterId ? 'text-ff-accent' : 'text-ff-text')}>{nameOf(analysis, t)}</span>
            <span className="ff-po-nav shrink-0 font-mono text-10 uppercase tracking-[0.06em]">Bye</span>
            <span className="ms-auto min-w-0 truncate text-end text-11.5 text-ff-muted">
              {leg?.opp != null ? (
                <>
                  likely <span className="text-ff-text2">{nameOf(analysis, leg.opp)}</span> <span className="num">{leg.share != null ? odds(leg.share) : ''}</span>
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

/**
 * The bowl's stakes: everyone in it by their odds of finishing last (a toilet bowl) or of winning it (a consolation),
 * and this round's bowl games.
 */
export const BowlStakes = ({ p, onOpen }: { p: Playoffs; onOpen?: (g: BGame) => void }) => {
  const { analysis, openTeam } = useFantasy('analysis', 'openTeam')
  const b = p.losers
  if (!b) return null
  const me = analysis.myRosterId
  const done = b.champion != null
  const r = Math.min(p.round, b.rounds.length - 1)
  const games = b.rounds[r]?.games.filter((g) => g.a.team != null && g.b.team != null && g.state !== 'final') ?? []
  const rows = Object.keys(b.seeds)
    .map(Number)
    .map((t) => ({ t, p: done ? (b.champion === t ? 1 : 0) : (p.bowl?.title[t] ?? 0) }))
    .sort((x, y) => y.p - x.p || (b.seeds[y.t] ?? 0) - (b.seeds[x.t] ?? 0))
  return (
    <Panel title={bowlName(b)} pad={false} actions={<span>{b.toilet ? 'odds of last place' : 'odds to win it'}</span>}>
      <ul className="divide-y divide-ff-line/60">
        {rows.map(({ t, p: v }) => (
          <li key={t}>
            <button type="button" onClick={() => openTeam(t)} className="grid h-8 w-full grid-cols-[1.25rem_minmax(0,1fr)_3rem] items-center gap-2 px-3 text-start text-12.5 hover:bg-ff-raised/60">
              <span className="num text-end text-10 text-ff-muted">{b.seeds[t]}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <Avatar src={analysis.teamById[t]?.avatar ?? null} name={nameOf(analysis, t)} size={18} />
                <span className={cx('truncate', t === me ? 'text-ff-accent' : v === 0 ? 'text-ff-muted' : 'text-ff-text')}>{nameOf(analysis, t)}</span>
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
  const place = (s: string | null) => (s ? parseInt(s, 10) : 99)
  const rows = p.order
    .map((t) => ({ t, f: finishOf(p, t) }))
    .sort((a, b) => place(a.f) - place(b.f) || p.order.indexOf(a.t) - p.order.indexOf(b.t))
  return (
    <Panel title="Final standings" pad={false} actions={<span>seed</span>}>
      <ol className="divide-y divide-ff-line/60">
        {rows.map(({ t, f }) => (
          <li key={t}>
            <button type="button" onClick={() => openTeam(t)} className="grid h-8 w-full grid-cols-[2.25rem_minmax(0,1fr)_2rem] items-center gap-2 px-3 text-start text-12.5 hover:bg-ff-raised/60">
              <span className="num inline-flex items-center gap-1 text-ff-text2">{t === w.champion ? <Crown size={13} /> : (f ?? '–')}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <Avatar src={analysis.teamById[t]?.avatar ?? null} name={nameOf(analysis, t)} size={18} />
                <span className={cx('truncate', t === me ? 'text-ff-accent' : 'text-ff-text', t === w.champion && 'font-medium')}>{nameOf(analysis, t)}</span>
              </span>
              <span className="num text-end text-11 text-ff-muted">{p.order.indexOf(t) + 1}</span>
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
