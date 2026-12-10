// The bracket's sheets: one game (both sides' projection, odds and likely lineups, or how it ended), and a round's
// recap in the reveal's look, to share.

import React, { useMemo, useState } from 'react'
import { isUpset, type BGame, type Bracket } from '../../lib/bracket'
import { optimalLineup } from '../../lib/lineup'
import { useFantasy } from '../FantasyContext'
import PlayerName from '../PlayerName'
import { SheetBody, SheetClose, SheetContent, SheetFooter, SheetHeader, SheetSection, useSheet } from '../Sheet'
import { Avatar, Button, Pts, ScoreState, WinBar, cx, fmt, odds } from '../ui'
import { usePlayoffs, type Playoffs } from '../usePlayoffs'
import { placeName } from './BracketBoard'
import { PlayoffMark, Ticks } from './PlayoffBanner'
import { shareRecap } from './recapCard'

const findGame = (p: Playoffs, side: 'winners' | 'losers', id: number) => {
  const b = side === 'winners' ? p.winners : p.losers
  const g = b?.rounds.flatMap((r) => r.games).find((x) => x.id === id) ?? null
  return { b, g, o: side === 'winners' ? p.odds : p.bowl }
}

/** A team's lineup for a week: the starters it played once the week is in, else its best by Sleeper's projection. */
const useLineup = (team: number | null, week: number | undefined, played: boolean) => {
  const { data, analysis } = useFantasy()
  return useMemo(() => {
    if (team == null || week == null) return null
    if (played) {
      const m = data.matchupsByWeek[week]?.find((x) => x.roster_id === team)
      if (m?.starters?.length) return m.starters.map((id, i) => ({ id: id && id !== '0' ? id : null, pts: m.starters_points?.[i] ?? m.players_points?.[id] ?? 0 }))
    }
    const proj = data.projectionsByWeek[week] ?? data.horizon.find((h) => h.week === week)?.pts ?? {}
    const t = analysis.teamById[team]
    if (!t) return null
    const lu = optimalLineup(
      analysis.slots,
      t.players.map((id) => ({ id, fpos: data.players[id]?.fpos ?? [], pts: proj[id] ?? 0 })),
    )
    return lu.assignments.map((a) => ({ id: a?.id ?? null, pts: a?.pts ?? 0 }))
  }, [team, week, played, data, analysis])
}

/** Both lineups slot by slot, the better of each pair in ink. */
const Lineups = ({ g, week }: { g: BGame; week: number }) => {
  const { data, analysis, openPlayer } = useFantasy()
  const { clock } = usePlayoffs()
  const { phone } = useSheet()
  const played = week < clock.week || (week === clock.week && clock.started)
  const A = useLineup(g.a.team, week, played)
  const B = useLineup(g.b.team, week, played)
  if (!A && !B) return null
  const kind = week < clock.week ? 'final' : played ? 'live' : 'proj'
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-[12px]">
      <colgroup>
        <col />
        <col className="w-10" />
        <col />
      </colgroup>
      <tbody>
        {analysis.slots.map((slot, i) => {
          const a = A?.[i]
          const b = B?.[i]
          const cell = (x: { id: string | null; pts: number } | undefined, right?: boolean, other?: number) =>
            x?.id ? (
              <button type="button" onClick={() => openPlayer(x.id!)} className={cx('flex w-full min-w-0 items-center gap-2', right && 'flex-row-reverse text-right')}>
                {/* Two names share the sheet's width: each takes a second line before it is cut, and on a phone the portrait
                    goes (his position stays in the line under his name), as in the matchup sheet. */}
                <span
                  className={cx(
                    'min-w-0 flex-1 overflow-hidden [&_*]:max-w-full [&_.ff-pn-name]:overflow-visible [&_.ff-pn-name]:whitespace-normal [&_.ff-pn-name]:[text-overflow:clip] [&_:has(>.ff-pn-name)]:flex-wrap [&_:has(>.ff-pn-name)]:gap-y-0',
                    phone && '[&_.ff-pn-av]:!hidden',
                  )}
                >
                  <PlayerName id={x.id} player={data.players[x.id]} size={20} reverse={right} />
                </span>
                <Pts value={x.pts} kind={kind} quiet className={cx('w-10 shrink-0', right ? 'text-left' : 'text-right', other != null && x.pts < other && '!text-ff-muted')} />
              </button>
            ) : (
              <span className="font-mono text-[10.5px] text-ff-muted">empty</span>
            )
          return (
            <tr key={i}>
              <td className="overflow-hidden border-b border-ff-line/60 py-1.5 pr-2">{cell(a, false, b?.pts)}</td>
              <td className="border-b border-ff-line/60 px-1 text-center font-mono text-[9.5px] uppercase text-ff-muted">{slot.name.replace('SUPER_FLEX', 'SF').replace('REC_FLEX', 'RF')}</td>
              <td className="overflow-hidden border-b border-ff-line/60 py-1.5 pl-2">{cell(b, true, a?.pts)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** One bracket game over the page. */
export const BracketGameSheet = ({ side, id }: { side: 'winners' | 'losers'; id: number }) => {
  const p = usePlayoffs()
  const { analysis, openMatchup, openTeam } = useFantasy()
  const { close } = useSheet()
  const { b, g, o } = findGame(p, side, id)
  const [wk, setWk] = useState<number | null>(null)
  if (!b || !g)
    return (
      <SheetContent>
        <SheetHeader title="Playoff game" />
        <SheetBody>
          <p className="px-4 pb-4 text-[13px] text-ff-text2">This game isn&apos;t in the bracket any more.</p>
        </SheetBody>
      </SheetContent>
    )
  const odd = o?.games[g.id]
  const rd = b.rounds[g.round]
  const label = g.place != null && g.place !== 1 ? placeName(b, g.place) : b.kind === 'losers' ? `${b.toilet ? 'Toilet bowl' : 'Consolation'} · ${rd.name}` : rd.name
  const name = (t: number | null) => (t != null ? (analysis.teamById[t]?.name ?? '?') : 'To be decided')
  const kind = g.state === 'final' ? 'final' : g.state === 'live' ? 'live' : 'proj'
  const sides = [
    { s: g.a, pts: g.state === 'upcoming' || g.state === 'pending' ? odd?.muA : g.pa, p: odd?.pA ?? null },
    { s: g.b, pts: g.state === 'upcoming' || g.state === 'pending' ? odd?.muB : g.pb, p: odd?.pA == null ? null : 1 - odd.pA },
  ]
  const weeks = g.weeks
  const week = wk ?? weeks.find((w) => w >= p.clock.week) ?? weeks[weeks.length - 1]
  const live = g.a.team != null && g.b.team != null && weeks.includes(p.clock.week)
  return (
    <SheetContent>
      <SheetHeader
        lead={
          <span aria-hidden className="flex items-center gap-1">
            <Avatar src={analysis.teamById[g.a.team ?? -1]?.avatar ?? null} name={name(g.a.team)} size={30} />
            <span className="font-mono text-[9px] uppercase text-ff-muted">vs</span>
            <Avatar src={analysis.teamById[g.b.team ?? -1]?.avatar ?? null} name={name(g.b.team)} size={30} />
          </span>
        }
        eyebrow={
          <>
            <span>{label}</span>
            {weeks.length > 0 && <span>wk {weeks.join('–')}</span>}
            <ScoreState kind={kind} />
          </>
        }
        title={
          <>
            {name(g.a.team)} <span className="text-ff-muted">vs</span> {name(g.b.team)}
          </>
        }
      />
      <SheetBody>
        <div className="grid grid-cols-2 gap-px border-y border-ff-line bg-ff-line">
          {sides.map(({ s, pts, p: pw }, i) => (
            <div key={i} className={cx('bg-ff-panel px-4 py-3', i === 1 && 'text-right')}>
              <div className="flex items-center gap-1.5 text-[12px] text-ff-text2" style={{ flexDirection: i === 1 ? 'row-reverse' : 'row' }}>
                <span className="num text-[10.5px] text-ff-muted">{s.seed ? `#${s.seed}` : ''}</span>
                {s.team != null ? (
                  <button type="button" onClick={() => openTeam(s.team!)} className="min-w-0 truncate hover:underline">
                    {name(s.team)}
                  </button>
                ) : (
                  <span className="min-w-0 truncate">To be decided</span>
                )}
              </div>
              <div className={cx('mt-1 text-[26px] leading-none', g.winner === s.team && g.state === 'final' && 'font-medium')}>{pts != null ? <Pts value={pts} kind={kind} quiet /> : <span className="text-ff-muted">–</span>}</div>
              <div className="num mt-1 text-[11.5px] text-ff-muted">{g.state === 'final' ? (g.winner === s.team ? (b.toilet ? 'goes on' : 'won') : '') : pw != null ? `${odds(pw)} to ${b.toilet ? 'go on' : 'win'}` : ''}</div>
            </div>
          ))}
        </div>
        {odd?.pA != null && g.state !== 'final' && (
          <div className="px-4 pt-2">
            <WinBar p={odd.pA} height="h-1" />
          </div>
        )}
        {(g.a.team == null || g.b.team == null) && odd?.likely && (
          <SheetSection title="Likeliest pairing">
            <p className="text-[12.5px] text-ff-text2">
              {name(odd.likely.a)} vs {name(odd.likely.b)}, <span className="num text-ff-text">{odds(odd.likely.share)}</span> of the time.
            </p>
          </SheetSection>
        )}
        {g.a.team != null && g.b.team != null && (
          <SheetSection
            title={week < p.clock.week || (week === p.clock.week && p.clock.started) ? 'Lineups' : 'Likely lineups'}
            aside={
              weeks.length > 1 ? (
                <span className="flex gap-1">
                  {weeks.map((w) => (
                    <button key={w} type="button" onClick={() => setWk(w)} className={cx('px-1', w === week ? 'text-ff-text underline' : 'hover:text-ff-text')}>
                      wk {w}
                    </button>
                  ))}
                </span>
              ) : (
                `wk ${week}`
              )
            }
          >
            <Lineups g={g} week={week} />
          </SheetSection>
        )}
      </SheetBody>
      {live && (
        <SheetFooter>
          <Button
            variant="outline"
            onClick={() => {
              close()
              window.setTimeout(() => openMatchup(p.clock.week, g.a.team!, g.b.team!), 0)
            }}
          >
            Open the matchup
          </Button>
        </SheetFooter>
      )}
    </SheetContent>
  )
}

/** A round's results in the reveal's look: who went on, by how much, the upsets, you, and who is left. */
export const RoundRecapSheet = ({ round }: { round: number }) => {
  const p = usePlayoffs()
  const { analysis, data } = useFantasy()
  const [busy, setBusy] = useState<string | null>(null)
  const b = p.winners
  const rd = b?.rounds[round]
  if (!b || !rd)
    return (
      <SheetContent>
        <SheetHeader title="Round recap" />
      </SheetContent>
    )
  const me = analysis.myRosterId
  const main = rd.games.filter((g) => g.state === 'final' && g.winner != null && g.a.team != null && g.b.team != null)
  const left = Object.keys(b.seeds)
    .map(Number)
    .filter((t) => (p.odds?.title[t] ?? 0) > 0 || b.champion === t)
    .sort((x, y) => (p.title(y) ?? 0) - (p.title(x) ?? 0))
  const name = (t: number | null) => (t != null ? (analysis.teamById[t]?.name ?? '?') : '?')
  const share = async () => {
    setBusy('Making the picture')
    const r = await shareRecap({ league: data.league.name, season: data.league.season, round: rd.name, weeks: rd.weeks, games: main, me, team: (t) => analysis.teamById[t], left: left.map((t) => ({ t, p: p.title(t) ?? 0 })), champion: b.champion, bracket: b })
    setBusy(r === 'shared' || r === 'cancelled' ? null : r === 'downloaded' ? 'Saved' : 'Opened')
    if (r !== 'shared' && r !== 'cancelled') window.setTimeout(() => setBusy(null), 2500)
  }
  return (
    <SheetContent>
      <SheetBody>
        <div className="ff-po is-recap relative mx-3 mt-3 px-4 pb-4 pt-4">
          <Ticks />
          <div className="flex items-center gap-3">
            <PlayoffMark size={36} crown={rd.index === b.rounds.length - 1} />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ff-text2">
                {data.league.season} playoffs · wk {rd.weeks.join('–')}
              </p>
              <h2 className="mt-1 text-[19px] font-medium tracking-[-0.01em]">{rd.name}</h2>
            </div>
            <span className="relative z-[2] -mr-2 -mt-2 self-start">
              <SheetClose />
            </span>
          </div>
          <ol className="mt-4 grid gap-2">
            {main.map((g, i) => (
              <RecapGame key={g.id} g={g} b={b} me={me} delay={i} />
            ))}
          </ol>
        </div>
        {b.champion == null && left.length > 0 && (
          <SheetSection title="Still standing" aside="title">
            <ul className="-my-1 divide-y divide-ff-line/60">
              {left.map((t) => (
                <li key={t} className="flex items-center gap-2 py-1.5 text-[12.5px]">
                  <span className="num w-5 text-right text-[10px] text-ff-muted">{b.seeds[t]}</span>
                  <Avatar src={analysis.teamById[t]?.avatar ?? null} name={name(t)} size={18} />
                  <span className={cx('min-w-0 flex-1 truncate', t === me ? 'text-ff-accent' : 'text-ff-text')}>{name(t)}</span>
                  <span className="num text-ff-text">{odds(p.title(t))}</span>
                </li>
              ))}
            </ul>
          </SheetSection>
        )}
      </SheetBody>
      <SheetFooter className="flex items-center gap-2">
        <Button variant="soft" onClick={share} disabled={!!busy && busy !== 'Saved' && busy !== 'Opened'}>
          {busy ?? 'Share'}
        </Button>
      </SheetFooter>
    </SheetContent>
  )
}

const RecapGame = ({ g, b, me, delay }: { g: BGame; b: Bracket; me: number | null; delay: number }) => {
  const { analysis } = useFantasy()
  const w = g.winner!
  const l = g.loser!
  const pw = w === g.a.team ? g.pa : g.pb
  const pl = w === g.a.team ? g.pb : g.pa
  const sw = w === g.a.team ? g.a.seed : g.b.seed
  const sl = w === g.a.team ? g.b.seed : g.a.seed
  const upset = isUpset(g)
  const row = (t: number, seed: number | null, pts: number | null, won: boolean) => (
    <div className={cx('flex h-8 items-center gap-2 px-2.5 text-[13px]', !won && 'text-ff-muted')}>
      <span className="num w-5 shrink-0 text-right text-[10px] text-ff-muted">{seed ?? ''}</span>
      <span className={cx(!won && 'opacity-55 grayscale-[0.6]')}>
        <Avatar src={analysis.teamById[t]?.avatar ?? null} name={analysis.teamById[t]?.name ?? '?'} size={20} />
      </span>
      <span className={cx('min-w-0 flex-1 truncate', won && 'font-medium text-ff-text', t === me && 'text-ff-accent')}>{analysis.teamById[t]?.name}</span>
      <span className={cx('num shrink-0', won ? 'font-medium text-ff-text' : '')}>{fmt(pts)}</span>
    </div>
  )
  return (
    <li className={cx('ff-po-card ff-rise border bg-ff-panel/80', g.a.team === me || g.b.team === me ? 'border-ff-accent/50' : 'border-ff-line')} style={{ animationDelay: `${80 + delay * 60}ms` }}>
      {row(w, sw, pw, true)}
      <div className="mx-2.5 h-px bg-ff-line/60" />
      {row(l, sl, pl, false)}
      <div className="flex h-5 items-center justify-between border-t border-ff-line/60 px-2.5 font-mono text-[9.5px] uppercase tracking-[0.05em] text-ff-muted">
        <span>{g.place != null && g.place !== 1 ? placeName(b, g.place) : `by ${fmt(Math.abs((pw ?? 0) - (pl ?? 0)))}`}</span>
        {upset && <span className="text-ff-warn">Upset</span>}
      </div>
    </li>
  )
}
